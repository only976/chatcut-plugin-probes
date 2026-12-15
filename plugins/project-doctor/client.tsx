import "@chatcut/plugin/remote";
import type { PluginClientContext } from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useState, useSyncExternalStore } from "react";

export const inject = [
  "project",
  "slots",
  "fileActions",
  "locale",
  "remote",
];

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
};

type PackageResult = {
  outputDir: string;
  copiedFiles: number;
  copiedBytes: number;
  skipped: { name: string; reason: string }[];
  reportPath: string;
  manifestPath: string;
};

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

export function apply(ctx: PluginClientContext) {
  const { fileActions, locale, project, remote, slots } = ctx;
  if (!project || !slots || !fileActions || !locale) return;

  const zh = {
    标题: "工程体检",
    副标题: "检查工程素材是否完整、哪些没被使用、哪些依赖外部磁盘，并一键打包交接。",
    空标题: "检查工程能否安全交接",
    空说明:
      "一键找出缺失素材、未使用素材和外部磁盘依赖；确认后可以把使用中的素材复制到新目录，并生成体检报告。",
    检查项1: "缺失素材",
    检查项2: "未使用素材与引用关系",
    检查项3: "外部磁盘依赖",
    开始体检: "开始体检",
    体检中: "体检中…",
    重新体检: "重新体检",
    打包使用素材: "打包使用素材…",
    打包中: "复制中…大工程可能需要一会儿",
    选择打包目录: "选择打包输出目录",
    素材文件: "素材文件",
    实际使用: "实际使用",
    未使用: "未使用",
    缺失素材: "缺失素材",
    外部依赖: "外部依赖",
    可释放空间: "仅保留使用素材可释放",
    缺失标题: "缺失素材",
    未使用标题: "未使用素材",
    外部标题: "外部磁盘依赖",
    无问题: "工程很干净：没有缺失素材、未使用素材或外部磁盘依赖。",
    全部干净: "工程很干净，可以直接交接。",
    复制成功: "已复制",
    个文件: "个文件",
    跳过: "跳过",
    报告: "报告",
    打包提示: "打包只复制被时间线实际引用的本地素材，不会修改原工程。",
    打包说明: "生成目录包含 media/、manifest.json 和 工程体检报告.md。",
    无素材: "当前工程还没有素材。",
    失败: "失败",
    加载中: "正在读取工程…",
    个引用: "个引用",
    未使用标记: "未被任何时间线引用",
  };
  locale.register("chatcut.project-doctor", { en: zh, zh });
  const t = locale.bind("chatcut.project-doctor");

  function ProjectDoctorPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);

    const [result, setResult] = useState<ScanResult | null>(null);
    const [scanning, setScanning] = useState(false);
    const [packaging, setPackaging] = useState(false);
    const [packaged, setPackaged] = useState<PackageResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [showUnused, setShowUnused] = useState(false);

    useEffect(() => {
      setResult(null);
      setPackaged(null);
      setError(null);
      setStatus(null);
      setShowUnused(false);
    }, [snap.projectId]);

    async function runScan() {
      if (scanning) return;
      setScanning(true);
      setError(null);
      setStatus(null);
      setPackaged(null);
      try {
        const res = await remote.projectDoctor.scanProjectStatus();
        if (!res.ok) throw res.error;
        setResult(res.value);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setScanning(false);
      }
    }

    async function runPackage() {
      if (packaging || !result) return;
      setError(null);
      setStatus(null);
      try {
        const dir = await fileActions!.openDirectory();
        if (!dir) return;
        setPackaging(true);
        const res = await remote.projectDoctor.packageUsed({ outputDir: dir });
        if (!res.ok) throw res.error;
        setPackaged(res.value);
        setStatus(
          `已复制 ${res.value.copiedFiles} 个文件（${formatBytes(res.value.copiedBytes)}）到 ${res.value.outputDir}`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setPackaging(false);
      }
    }

    if (!result) {
      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 items-center justify-center overflow-y-auto p-6">
          <div className="border-divider bg-surface-overlay w-full max-w-md space-y-4 rounded-xl border p-6 text-center">
            <div className="bg-surface-elevated text-text-secondary mx-auto flex h-12 w-12 items-center justify-center rounded-full text-lg">
              ✚
            </div>
            <div className="space-y-1.5">
              <h2 className="text-ui-title font-medium">{t("空标题")}</h2>
              <p className="text-text-secondary text-ui-caption leading-relaxed">
                {t("空说明")}
              </p>
            </div>
            <div className="border-divider bg-background text-text-secondary space-y-1.5 rounded-lg border p-3 text-left text-xs">
              <div>· {t("检查项1")}</div>
              <div>· {t("检查项2")}</div>
              <div>· {t("检查项3")}</div>
            </div>
            {error && (
              <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-left text-xs">
                {error}
              </div>
            )}
            <Button
              disabled={scanning}
              onClick={() => void runScan()}
              size="compact"
              variant="default"
            >
              {scanning ? t("体检中") : t("开始体检")}
            </Button>
          </div>
        </div>
      );
    }

    const { summary, issues } = result;

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-2.5 overflow-hidden p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-ui-body font-medium">{t("标题")}</h2>
            <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              disabled={scanning || packaging}
              onClick={() => void runScan()}
              size="compact"
              variant="ghost"
            >
              {scanning ? t("体检中") : t("重新体检")}
            </Button>
            <Button
              disabled={scanning || packaging}
              onClick={() => void runPackage()}
              size="compact"
              variant="default"
            >
              {packaging ? t("打包中") : t("打包使用素材")}
            </Button>
          </div>
        </div>

        {(error || status) && (
          <div
            className={
              error
                ? "border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-xs"
                : "border-divider bg-surface-overlay text-text-secondary rounded-md border px-2.5 py-1.5 text-xs"
            }
          >
            {error ?? status}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="border-divider bg-surface-overlay rounded-lg border p-2.5">
            <div className="text-text-tertiary text-[11px]">{t("素材文件")}</div>
            <div className="text-ui-title mt-0.5 font-semibold tabular-nums">
              {summary.totalAssets}
            </div>
            <div className="text-text-tertiary text-[11px] tabular-nums">
              {formatBytes(summary.totalBytes)}
            </div>
          </div>
          <div className="border-divider bg-surface-overlay rounded-lg border p-2.5">
            <div className="text-text-tertiary text-[11px]">{t("实际使用")}</div>
            <div className="text-ui-title mt-0.5 font-semibold tabular-nums">
              {summary.usedAssets}
            </div>
            <div className="text-text-tertiary text-[11px] tabular-nums">
              {formatBytes(summary.usedBytes)}
            </div>
          </div>
          <div className="border-divider bg-surface-overlay rounded-lg border p-2.5">
            <div className="text-text-tertiary text-[11px]">{t("未使用")}</div>
            <div className="text-ui-title mt-0.5 font-semibold tabular-nums">
              {summary.unusedAssets}
            </div>
            <div className="text-text-tertiary text-[11px] tabular-nums">
              可释放 {formatBytes(summary.reclaimableBytes)}
            </div>
          </div>
          <div className="border-divider bg-surface-overlay rounded-lg border p-2.5">
            <div className="text-text-tertiary text-[11px]">{t("缺失素材")}</div>
            <div
              className={
                summary.missingAssets > 0
                  ? "text-ui-title text-destructive mt-0.5 font-semibold tabular-nums"
                  : "text-ui-title mt-0.5 font-semibold tabular-nums"
              }
            >
              {summary.missingAssets}
            </div>
            <div className="text-text-tertiary text-[11px] tabular-nums">
              {t("外部依赖")} {summary.externalAssets}
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
          {issues.missing.length === 0 &&
            issues.external.length === 0 &&
            issues.unused.length === 0 && (
              <div className="border-divider bg-surface-overlay rounded-lg border p-4 text-center text-xs text-emerald-500">
                ✓ {t("无问题")}
              </div>
            )}

          {issues.missing.length > 0 && (
            <div className="border-destructive/30 bg-destructive/5 rounded-lg border p-2.5">
              <div className="text-destructive mb-1.5 flex items-center justify-between text-xs font-medium">
                <span>{t("缺失标题")}</span>
                <span className="tabular-nums">{issues.missing.length}</span>
              </div>
              <div className="space-y-1">
                {issues.missing.map((asset) => (
                  <div
                    className="bg-surface-overlay flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs"
                    key={asset.assetId}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{asset.name}</div>
                      <div className="text-text-tertiary truncate text-[11px]">
                        {asset.detail || asset.path}
                      </div>
                    </div>
                    <span className="text-destructive shrink-0 text-[11px]">
                      缺失
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {issues.external.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-amber-500">
                <span>{t("外部标题")}</span>
                <span className="tabular-nums">{issues.external.length}</span>
              </div>
              <div className="text-text-tertiary mb-1.5 text-[11px]">
                这些素材在工程目录之外，换电脑或移动硬盘后可能脱机。
              </div>
              <div className="space-y-1">
                {issues.external.map((asset) => (
                  <div
                    className="bg-surface-overlay flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs"
                    key={asset.assetId}
                  >
                    <span className="min-w-0 truncate">{asset.name}</span>
                    <span
                      className="text-text-tertiary max-w-[55%] truncate text-[11px]"
                      title={asset.path}
                    >
                      {asset.path}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {issues.unused.length > 0 && (
            <div className="border-divider bg-surface-overlay rounded-lg border p-2.5">
              <button
                className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium"
                onClick={() => setShowUnused((prev) => !prev)}
                type="button"
              >
                <span>
                  {t("未使用标题")}{" "}
                  <span className="text-text-tertiary font-normal tabular-nums">
                    {issues.unused.length} 个 · 可释放{" "}
                    {formatBytes(summary.reclaimableBytes)}
                  </span>
                </span>
                <span className="text-text-tertiary">
                  {showUnused ? "收起" : "展开"}
                </span>
              </button>
              {showUnused && (
                <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                  {issues.unused.map((asset) => (
                    <div
                      className="border-divider flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs"
                      key={asset.assetId}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{asset.name}</div>
                        <div className="text-text-tertiary text-[11px]">
                          {asset.type} · {t("未使用标记")}
                        </div>
                      </div>
                      <span className="text-text-tertiary shrink-0 text-[11px] tabular-nums">
                        {formatBytes(asset.sizeBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="border-divider text-text-tertiary flex shrink-0 flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11px]">
          <span>{t("打包提示")}</span>
          {packaged && (
            <span className="text-text-secondary truncate">
              {t("报告")}: {packaged.reportPath}
            </span>
          )}
        </div>
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "project-doctor",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      ProjectDoctorPanel,
    ),
  );
}
