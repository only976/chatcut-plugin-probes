import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";

export const inject = ["project", "assets", "typert"];

type MediaAsset = Extract<
  MemoryProjectModel["assets"][string],
  { type: "video" | "audio" | "image" | "gif" | "svg" | "motion-graphic" }
>;

const MEDIA_TYPES = new Set([
  "video",
  "audio",
  "image",
  "gif",
  "svg",
  "motion-graphic",
]);

function isMediaAsset(asset: MemoryProjectModel["assets"][string]): asset is MediaAsset {
  return MEDIA_TYPES.has(asset.type);
}

function assetName(asset: { name?: string; id: string }): string {
  return asset.name || asset.id;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

function collectReferences(project: MemoryProjectModel): Map<
  string,
  { count: number; timelines: Set<string> }
> {
  const refs = new Map<string, { count: number; timelines: Set<string> }>();
  const add = (assetId: unknown, timelineName: string) => {
    if (typeof assetId !== "string" || !assetId) return;
    const entry = refs.get(assetId) ?? { count: 0, timelines: new Set<string>() };
    entry.count++;
    entry.timelines.add(timelineName);
    refs.set(assetId, entry);
  };
  for (const timeline of Object.values(project.timelines)) {
    const tName = timeline.name || timeline.id;
    for (const item of Object.values(timeline.items)) {
      if ("assetId" in item) add((item as { assetId?: unknown }).assetId, tName);
    }
    for (const list of [
      timeline.audioEffects,
      timeline.pixelEffects,
      timeline.audioTransitions,
      timeline.pixelTransitions,
    ]) {
      for (const effect of list ?? []) {
        if (effect && typeof effect === "object" && "assetId" in effect) {
          add((effect as { assetId?: unknown }).assetId, tName);
        }
      }
    }
  }
  return refs;
}

type ScannedAsset = {
  assetId: string;
  name: string;
  type: string;
  fileName: string;
  path: string;
  status: string;
  detail: string;
  missing: boolean;
  external: boolean;
  used: boolean;
  refCount: number;
  timelines: string[];
  sizeBytes: number;
  localPath?: string;
  error?: string;
};

type ScanResult = {
  projectName: string;
  projectPath: string | null;
  scannedAt: string;
  summary: {
    totalAssets: number;
    usedAssets: number;
    unusedAssets: number;
    missingAssets: number;
    externalAssets: number;
    totalBytes: number;
    usedBytes: number;
    reclaimableBytes: number;
  };
  issues: {
    missing: ScannedAsset[];
    unused: ScannedAsset[];
    external: ScannedAsset[];
  };
  assets: ScannedAsset[];
};

async function projectBaseDirectory(projectPath?: string): Promise<string | null> {
  if (!projectPath) return null;
  try {
    const info = await stat(projectPath);
    return info.isDirectory() ? projectPath : dirname(projectPath);
  } catch {
    return dirname(projectPath);
  }
}

function isOutsideBase(filePath: string, baseDir: string | null): boolean {
  if (!baseDir) return false;
  const rel = relative(baseDir, filePath);
  return rel.startsWith("..") || isAbsolute(rel);
}

export class ProjectDoctorService extends TypertRemoteService {
  static inject = ["project", "assets", "typert"];
  private readonly host: Context;
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;

  constructor(host: Context) {
    super(host, "projectDoctor");
    this.host = host;
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("ProjectDoctor requires project access");
    if (!hostCtx.assets) throw new Error("ProjectDoctor requires assets access");
    this.project = hostCtx.project;
    this.assets = hostCtx.assets;
  }

  private async scan(): Promise<ScanResult> {
    const snapshot = await this.project.read();
    return this.scanProject(snapshot.project);
  }

  private async scanProject(project: MemoryProjectModel): Promise<ScanResult> {
    const hostCtx = this.host as PluginHostContext;
    const projectPath = hostCtx.projectPath ?? null;
    const baseDir = await projectBaseDirectory(projectPath ?? undefined);
    const refs = collectReferences(project);
    const mediaAssets = Object.values(project.assets).filter(isMediaAsset);

    const assets: ScannedAsset[] = [];
    for (const asset of mediaAssets) {
      const ref = refs.get(asset.id);
      const refCount = ref?.count ?? 0;
      const timelineNames = ref ? [...ref.timelines] : [];
      let status = "unknown";
      let detail = "";
      let localPath: string | undefined;
      let sizeBytes = 0;
      let missing = false;
      let external = false;
      let error: string | undefined;
      try {
        const resolved = await this.assets.resolve(asset.id);
        status = resolved.status;
        if (resolved.status === "ready") {
          if (resolved.source.type === "file") {
            localPath = resolved.source.path;
            detail = resolved.source.path;
            external = isOutsideBase(resolved.source.path, baseDir);
            try {
              const info = await stat(resolved.source.path);
              sizeBytes = info.isFile() ? info.size : 0;
            } catch {
              sizeBytes = 0;
            }
          } else {
            detail = `代码资源 (${resolved.source.code.length} 字符)`;
          }
        } else if (resolved.status === "failed") {
          missing = true;
          detail = resolved.errorMessage ?? "解析失败";
        } else if (
          resolved.status === "missing" ||
          resolved.status === "unavailable"
        ) {
          missing = true;
          detail = resolved.message || resolved.reason || "素材不可用";
        } else if (resolved.status === "preparing") {
          detail = "素材准备中";
        } else {
          detail = "已被替换/过期";
        }
      } catch (err) {
        status = "failed";
        missing = true;
        error = err instanceof Error ? err.message : String(err);
        detail = error;
      }
      assets.push({
        assetId: asset.id,
        name: assetName(asset),
        type: asset.type,
        fileName: asset.path || "",
        path: localPath ?? asset.path ?? "",
        status,
        detail,
        missing,
        external,
        used: refCount > 0,
        refCount,
        timelines: timelineNames,
        sizeBytes,
        ...(localPath ? { localPath } : {}),
        ...(error ? { error } : {}),
      });
    }

    const used = assets.filter((asset) => asset.used);
    const unused = assets.filter((asset) => !asset.used && !asset.missing);
    const missing = assets.filter((asset) => asset.missing);
    const external = assets.filter((asset) => asset.external);
    const totalBytes = assets.reduce((sum, asset) => sum + asset.sizeBytes, 0);
    const usedBytes = used.reduce((sum, asset) => sum + asset.sizeBytes, 0);
    const reclaimableBytes = unused.reduce(
      (sum, asset) => sum + asset.sizeBytes,
      0,
    );

    return {
      projectName: project.name || "Project",
      projectPath,
      scannedAt: new Date().toISOString(),
      summary: {
        totalAssets: assets.length,
        usedAssets: used.length,
        unusedAssets: unused.length,
        missingAssets: missing.length,
        externalAssets: external.length,
        totalBytes,
        usedBytes,
        reclaimableBytes,
      },
      issues: {
        missing: missing.sort((a, b) => a.name.localeCompare(b.name)),
        unused: unused.sort((a, b) => b.sizeBytes - a.sizeBytes),
        external: external.sort((a, b) => a.name.localeCompare(b.name)),
      },
      assets: assets.sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  @Remote async scanProjectStatus(): Promise<{
    projectName: string;
    projectPath: string | null;
    scannedAt: string;
    summary: {
      totalAssets: number;
      usedAssets: number;
      unusedAssets: number;
      missingAssets: number;
      externalAssets: number;
      totalBytes: number;
      usedBytes: number;
      reclaimableBytes: number;
    };
    issues: {
      missing: {
        assetId: string;
        name: string;
        type: string;
        path: string;
        detail: string;
      }[];
      unused: {
        assetId: string;
        name: string;
        type: string;
        sizeBytes: number;
        refCount: number;
      }[];
      external: {
        assetId: string;
        name: string;
        path: string;
      }[];
    };
  }> {
    const scan = await this.scan();
    return {
      projectName: scan.projectName,
      projectPath: scan.projectPath,
      scannedAt: scan.scannedAt,
      summary: scan.summary,
      issues: {
        missing: scan.issues.missing.map((a) => ({
          assetId: a.assetId,
          name: a.name,
          type: a.type,
          path: a.path,
          detail: a.detail,
        })),
        unused: scan.issues.unused.map((a) => ({
          assetId: a.assetId,
          name: a.name,
          type: a.type,
          sizeBytes: a.sizeBytes,
          refCount: a.refCount,
        })),
        external: scan.issues.external.map((a) => ({
          assetId: a.assetId,
          name: a.name,
          path: a.path,
        })),
      },
    };
  }

  @Remote async packageUsed(input: { outputDir: string }): Promise<{
    outputDir: string;
    copiedFiles: number;
    copiedBytes: number;
    skipped: { name: string; reason: string }[];
    reportPath: string;
    manifestPath: string;
  }> {
    const outputRoot = String(input.outputDir || "").trim();
    if (!outputRoot) throw new Error("请选择打包输出目录");
    const scan = await this.scan();
    const safeName =
      (scan.projectName || "project").trim().replace(/[^\w\u4e00-\u9fa5-]+/g, "_") ||
      "project";
    const destRoot = join(outputRoot, `chatcut-package-${safeName}`);
    const mediaDir = join(destRoot, "media");
    await mkdir(mediaDir, { recursive: true });

    let copiedFiles = 0;
    let copiedBytes = 0;
    const skipped: { name: string; reason: string }[] = [];
    const manifestAssets: {
      assetId: string;
      name: string;
      type: string;
      originalPath: string;
      packagedAs: string | null;
      sizeBytes: number;
      timelines: string[];
      refCount: number;
    }[] = [];
    const usedNames = new Map<string, string>();

    for (const asset of scan.assets) {
      if (!asset.used) continue;
      if (asset.missing || !asset.localPath) {
        skipped.push({
          name: asset.name,
          reason: asset.missing ? "素材缺失或不可用" : "没有本地文件路径（可能在云端）",
        });
        manifestAssets.push({
          assetId: asset.assetId,
          name: asset.name,
          type: asset.type,
          originalPath: asset.path,
          packagedAs: null,
          sizeBytes: asset.sizeBytes,
          timelines: asset.timelines,
          refCount: asset.refCount,
        });
        continue;
      }
      const originalBase = basename(asset.localPath);
      let targetName = originalBase;
      const conflict = usedNames.get(targetName.toLowerCase());
      if (conflict && conflict !== asset.localPath) {
        targetName = `${asset.assetId.slice(0, 8)}-${originalBase}`;
      }
      usedNames.set(targetName.toLowerCase(), asset.localPath);
      const targetPath = join(mediaDir, targetName);
      try {
        await copyFile(asset.localPath, targetPath);
        copiedFiles++;
        copiedBytes += asset.sizeBytes;
        manifestAssets.push({
          assetId: asset.assetId,
          name: asset.name,
          type: asset.type,
          originalPath: asset.localPath,
          packagedAs: `media/${targetName}`,
          sizeBytes: asset.sizeBytes,
          timelines: asset.timelines,
          refCount: asset.refCount,
        });
      } catch (err) {
        skipped.push({
          name: asset.name,
          reason: `复制失败: ${err instanceof Error ? err.message : String(err)}`,
        });
        manifestAssets.push({
          assetId: asset.assetId,
          name: asset.name,
          type: asset.type,
          originalPath: asset.localPath,
          packagedAs: null,
          sizeBytes: asset.sizeBytes,
          timelines: asset.timelines,
          refCount: asset.refCount,
        });
      }
    }

    const manifestPath = join(destRoot, "manifest.json");
    await writeFile(
      manifestPath,
      JSON.stringify(
        {
          projectName: scan.projectName,
          projectPath: scan.projectPath,
          packagedAt: new Date().toISOString(),
          summary: {
            ...scan.summary,
            copiedFiles,
            copiedBytes,
            skipped: skipped.length,
          },
          assets: manifestAssets,
        },
        null,
        2,
      ),
      "utf8",
    );

    const reportPath = join(destRoot, "工程体检报告.md");
    const lines = [
      `# 工程体检报告：${scan.projectName}`,
      "",
      `- 体检时间：${scan.scannedAt}`,
      `- 素材文件：${scan.summary.totalAssets} 个`,
      `- 实际使用：${scan.summary.usedAssets} 个（${formatBytes(scan.summary.usedBytes)}）`,
      `- 未使用：${scan.summary.unusedAssets} 个（可释放约 ${formatBytes(scan.summary.reclaimableBytes)}）`,
      `- 缺失素材：${scan.summary.missingAssets} 个`,
      `- 外部磁盘依赖：${scan.summary.externalAssets} 个`,
      `- 已打包使用中素材：${copiedFiles} 个（${formatBytes(copiedBytes)}）`,
      "",
      "## 缺失素材",
      ...(scan.issues.missing.length === 0
        ? ["无"]
        : scan.issues.missing.map(
            (a) => `- ${a.name}（${a.type}）：${a.detail || a.path}`,
          )),
      "",
      "## 外部磁盘依赖",
      ...(scan.issues.external.length === 0
        ? ["无"]
        : scan.issues.external.map((a) => `- ${a.name}：${a.path}`)),
      "",
      "## 未使用素材（按占用空间排序）",
      ...(scan.issues.unused.length === 0
        ? ["无"]
        : scan.issues.unused.map(
            (a) => `- ${a.name}（${a.type}，${formatBytes(a.sizeBytes)}）`,
          )),
      "",
      "## 跳过打包的文件",
      ...(skipped.length === 0
        ? ["无"]
        : skipped.map((s) => `- ${s.name}：${s.reason}`)),
      "",
    ];
    await writeFile(reportPath, lines.join("\n"), "utf8");

    return {
      outputDir: destRoot,
      copiedFiles,
      copiedBytes,
      skipped,
      reportPath,
      manifestPath,
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(ProjectDoctorService);
}
