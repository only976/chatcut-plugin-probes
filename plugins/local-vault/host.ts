import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  access,
  copyFile,
  mkdir,
  open,
  readFile,
  readdir,
  stat,
} from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, join, relative } from "node:path";
import { promisify } from "node:util";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";
import {
  FACET_KEYS,
  type VaultBrightness,
  type VaultColorBucket,
  type VaultFolder,
  type VaultItem,
  type VaultMediaKind,
  type VaultTemp,
  classifyAspect,
  classifyRgbStats,
  emptyFacets,
  mergeFacetValues,
  normalizeFacets,
  normalizeSubclips,
} from "./shared";

const execFileAsync = promisify(execFile);

export const inject = ["storageDomain", "typert", "assets", "project"];

const VIDEO_EXTS = new Set([".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi", ".mts"]);
const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".heic"]);
const AUDIO_EXTS = new Set([".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus"]);
const SKIP_DIRS = new Set([".git", "node_modules", ".DS_Store", "__MACOSX", "$RECYCLE.BIN"]);
const MAX_SCAN_DEPTH = 5;
const MAX_SCAN_FILES = 1500;

const folderSchema = z.object({
  id: z.string(),
  path: z.string(),
  label: z.string(),
  addedAt: z.string(),
  lastScannedAt: z.string(),
  itemCount: z.number(),
});

const facetsSchema = z.object({
  places: z.array(z.string()).optional(),
  subjects: z.array(z.string()).optional(),
  actions: z.array(z.string()).optional(),
  moods: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
});

const subclipSchema = z.object({
  id: z.string(),
  startSec: z.number(),
  endSec: z.number(),
  label: z.string(),
  tags: z.array(z.string()).optional(),
});

const itemSchema = z.object({
  id: z.string(),
  fingerprint: z.string(),
  folderId: z.string(),
  path: z.string(),
  relativePath: z.string(),
  fileName: z.string(),
  kind: z.string(),
  ext: z.string(),
  sizeBytes: z.number(),
  mtimeMs: z.number(),
  capturedAt: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  aspect: z.string().optional(),
  fps: z.number().optional(),
  durationSec: z.number().optional(),
  hasAudio: z.boolean().optional(),
  codec: z.string().optional(),
  colorBucket: z.string().optional(),
  brightness: z.string().optional(),
  temp: z.string().optional(),
  avgHex: z.string().optional(),
  thumbCount: z.number().optional(),
  facets: facetsSchema.optional(),
  note: z.string().optional(),
  rating: z.number().optional(),
  subclips: z.array(subclipSchema).optional(),
  missing: z.boolean().optional(),
  updatedAt: z.string().optional(),
});

const importLinkSchema = z.object({
  assetId: z.string(),
  importedAt: z.string(),
});

const spec = defineDomain({
  name: "chatcut_local_vault",
  version: 1,
  tables: {
    folders: domainTable(folderSchema),
    items: domainTable(itemSchema),
    imports: domainTable(importLinkSchema),
  },
});

function thumbsCacheDir(): string {
  const override = process.env.CHATCUT_LOCAL_VAULT_CACHE_DIR?.trim();
  if (override) return override;
  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Caches", "ChatCut", "local-vault-thumbs");
  }
  if (process.platform === "win32") {
    return join(
      process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"),
      "ChatCut",
      "local-vault-thumbs",
    );
  }
  return join(
    process.env.XDG_CACHE_HOME || join(homedir(), ".cache"),
    "chatcut",
    "local-vault-thumbs",
  );
}

function mediaKindForExt(ext: string): VaultMediaKind | null {
  if (VIDEO_EXTS.has(ext)) return "video";
  if (IMAGE_EXTS.has(ext)) return "image";
  if (AUDIO_EXTS.has(ext)) return "audio";
  return null;
}

function mimeForExt(ext: string, kind: VaultMediaKind): string {
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".aac") return "audio/aac";
  if (ext === ".flac") return "audio/flac";
  if (ext === ".ogg" || ext === ".opus") return "audio/ogg";
  if (ext === ".mp3") return "audio/mpeg";
  return kind === "audio" ? "audio/mpeg" : "image/jpeg";
}

function normalizeItem(raw: z.infer<typeof itemSchema>): VaultItem {
  const kind: VaultMediaKind =
    raw.kind === "video" || raw.kind === "image" || raw.kind === "audio"
      ? raw.kind
      : "video";
  const width = Math.max(0, Math.round(Number(raw.width) || 0));
  const height = Math.max(0, Math.round(Number(raw.height) || 0));
  const aspect =
    raw.aspect === "landscape" ||
    raw.aspect === "portrait" ||
    raw.aspect === "square" ||
    raw.aspect === "unknown"
      ? raw.aspect
      : classifyAspect(width, height);
  const colorBucket = (
    [
      "red",
      "orange",
      "yellow",
      "green",
      "teal",
      "blue",
      "purple",
      "pink",
      "neutral",
    ].includes(raw.colorBucket ?? "")
      ? raw.colorBucket
      : "neutral"
  ) as VaultColorBucket;
  const brightness = (
    ["dark", "mid", "bright"].includes(raw.brightness ?? "")
      ? raw.brightness
      : "mid"
  ) as VaultBrightness;
  const temp = (
    ["warm", "cool", "neutral"].includes(raw.temp ?? "")
      ? raw.temp
      : "neutral"
  ) as VaultTemp;

  return {
    id: raw.id,
    fingerprint: raw.fingerprint,
    folderId: raw.folderId,
    path: raw.path,
    relativePath: raw.relativePath,
    fileName: raw.fileName,
    kind,
    ext: raw.ext,
    sizeBytes: raw.sizeBytes,
    mtimeMs: raw.mtimeMs,
    capturedAt: raw.capturedAt || "",
    width,
    height,
    aspect,
    fps: Math.max(0, Number(raw.fps) || 0),
    durationSec: Math.max(0, Number(raw.durationSec) || 0),
    hasAudio: Boolean(raw.hasAudio),
    codec: raw.codec || "",
    colorBucket,
    brightness,
    temp,
    avgHex: raw.avgHex || "#64748b",
    thumbCount: Math.max(0, Math.round(Number(raw.thumbCount) || 0)),
    facets: normalizeFacets(raw.facets),
    note: raw.note || "",
    rating: Math.max(0, Math.min(5, Math.round(Number(raw.rating) || 0))),
    subclips: normalizeSubclips(raw.subclips),
    missing: Boolean(raw.missing),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

function parseFrameRate(raw: unknown): number {
  if (typeof raw !== "string" || !raw) return 0;
  const parts = raw.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

const binaryCache = new Map<string, string | null>();

async function resolveMediaBinary(
  name: "ffmpeg" | "ffprobe",
): Promise<string | null> {
  if (binaryCache.has(name)) return binaryCache.get(name) ?? null;
  const envPath =
    name === "ffmpeg"
      ? process.env.CHATCUT_FFMPEG_PATH?.trim()
      : process.env.CHATCUT_FFPROBE_PATH?.trim();
  const candidates = [
    ...(envPath ? [envPath] : []),
    join(homedir(), "bin", name),
    `/opt/homebrew/bin/${name}`,
    `/usr/local/bin/${name}`,
    `/usr/bin/${name}`,
    name,
  ];
  for (const candidate of candidates) {
    try {
      if (candidate !== name) {
        await access(candidate);
      }
      await execFileAsync(candidate, ["-version"], { timeout: 3000 });
      binaryCache.set(name, candidate);
      return candidate;
    } catch {
      // try next candidate
    }
  }
  binaryCache.set(name, null);
  return null;
}

async function computeQuickFingerprint(
  filePath: string,
  sizeBytes: number,
): Promise<string> {
  const hash = createHash("sha256");
  hash.update(`size:${sizeBytes}\n`);
  const chunkSize = 16 * 1024;
  const fh = await open(filePath, "r");
  try {
    const headLen = Math.min(chunkSize, sizeBytes);
    if (headLen > 0) {
      const head = Buffer.alloc(headLen);
      const { bytesRead } = await fh.read(head, 0, headLen, 0);
      hash.update(head.subarray(0, bytesRead));
    }
    if (sizeBytes > chunkSize) {
      const tailOffset = Math.max(chunkSize, sizeBytes - chunkSize);
      const tailLen = sizeBytes - tailOffset;
      const tail = Buffer.alloc(tailLen);
      const { bytesRead } = await fh.read(tail, 0, tailLen, tailOffset);
      hash.update(tail.subarray(0, bytesRead));
    }
  } finally {
    await fh.close();
  }
  return hash.digest("hex").slice(0, 32);
}

async function collectMediaFiles(
  rootDir: string,
): Promise<{ fullPath: string; relPath: string; ext: string; kind: VaultMediaKind }[]> {
  const results: {
    fullPath: string;
    relPath: string;
    ext: string;
    kind: VaultMediaKind;
  }[] = [];

  async function walk(dir: string, depth: number) {
    if (depth > MAX_SCAN_DEPTH || results.length >= MAX_SCAN_FILES) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= MAX_SCAN_FILES) return;
      if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const ext = extname(entry.name).toLowerCase();
        const kind = mediaKindForExt(ext);
        if (!kind) continue;
        results.push({
          fullPath,
          relPath: relative(rootDir, fullPath).replace(/\\/g, "/"),
          ext,
          kind,
        });
      }
    }
  }

  await walk(rootDir, 0);
  return results;
}

export class LocalVaultService extends TypertRemoteService {
  static inject = ["storageDomain", "typert", "assets", "project"];
  private readonly host: Context;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private storageTail: Promise<void> = Promise.resolve();

  constructor(host: Context) {
    super(host, "localVault");
    this.host = host;
    const h = host as PluginHostContext;
    if (!h.assets) throw new Error("LocalVault requires assets access");
    if (!h.project) throw new Error("LocalVault requires project access");
    this.assets = h.assets;
    this.project = h.project;
  }

  private withDb<T>(operation: (db: any) => Promise<T> | T): Promise<T> {
    const run = this.storageTail.then(async () => {
      const db = await (this.host as any).storageDomain.open(spec);
      try {
        return await operation(db);
      } finally {
        await db.close();
      }
    });
    this.storageTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async currentProjectId(): Promise<string> {
    const h = this.host as PluginHostContext;
    if (h.projectId) return h.projectId;
    const snap = await this.project.read();
    return snap.project.projectId;
  }

  private async probeFile(
    ffprobe: string | null,
    filePath: string,
    kind: VaultMediaKind,
  ): Promise<{
    width: number;
    height: number;
    fps: number;
    durationSec: number;
    hasAudio: boolean;
    codec: string;
    capturedAt: string;
  }> {
    if (!ffprobe) {
      return {
        width: 0,
        height: 0,
        fps: 0,
        durationSec: 0,
        hasAudio: kind === "audio",
        codec: "",
        capturedAt: "",
      };
    }
    try {
      const { stdout } = await execFileAsync(
        ffprobe,
        [
          "-v",
          "quiet",
          "-print_format",
          "json",
          "-show_format",
          "-show_streams",
          filePath,
        ],
        { timeout: 8000, maxBuffer: 2 * 1024 * 1024 },
      );
      const data = JSON.parse(stdout) as {
        streams?: any[];
        format?: { duration?: string; tags?: Record<string, string> };
      };
      const streams = Array.isArray(data.streams) ? data.streams : [];
      const vStream = streams.find((s) => s.codec_type === "video");
      const aStream = streams.find((s) => s.codec_type === "audio");
      let width = Number(vStream?.width) || 0;
      let height = Number(vStream?.height) || 0;
      // Handle rotation metadata on vertical phone clips
      const rotationTag = Number(
        vStream?.tags?.rotate ??
          vStream?.side_data_list?.find((d: any) => typeof d.rotation === "number")
            ?.rotation ??
          0,
      );
      if (Math.abs(rotationTag) === 90 || Math.abs(rotationTag) === 270) {
        [width, height] = [height, width];
      }
      const fps =
        kind === "video"
          ? parseFrameRate(vStream?.avg_frame_rate) ||
            parseFrameRate(vStream?.r_frame_rate)
          : 0;
      const durationSec = Math.max(
        0,
        Math.round(
          (Number(data.format?.duration ?? vStream?.duration ?? aStream?.duration) ||
            0) * 10,
        ) / 10,
      );
      const capturedAt =
        data.format?.tags?.creation_time ||
        vStream?.tags?.creation_time ||
        "";
      return {
        width,
        height,
        fps,
        durationSec,
        hasAudio: Boolean(aStream),
        codec: String(vStream?.codec_name || aStream?.codec_name || ""),
        capturedAt: typeof capturedAt === "string" ? capturedAt : "",
      };
    } catch {
      return {
        width: 0,
        height: 0,
        fps: 0,
        durationSec: 0,
        hasAudio: kind === "audio",
        codec: "",
        capturedAt: "",
      };
    }
  }

  private async extractThumbsAndColor(
    ffmpeg: string | null,
    filePath: string,
    kind: VaultMediaKind,
    ext: string,
    sizeBytes: number,
    durationSec: number,
    fingerprint: string,
  ): Promise<{
    thumbCount: number;
    avgHex: string;
    colorBucket: VaultColorBucket;
    brightness: VaultBrightness;
    temp: VaultTemp;
  }> {
    if (kind === "audio") {
      return {
        thumbCount: 0,
        avgHex: "#3b82f6",
        colorBucket: "neutral",
        brightness: "mid",
        temp: "neutral",
      };
    }
    const dir = join(thumbsCacheDir(), fingerprint);
    await mkdir(dir, { recursive: true });
    let thumbCount = 0;

    if (ffmpeg) {
      const timestamps =
        kind === "video" && durationSec >= 1.2
          ? [0.12, 0.37, 0.62, 0.85].map((p) =>
              Math.max(0, Math.round(durationSec * p * 100) / 100),
            )
          : [0];

      for (let i = 0; i < timestamps.length; i += 1) {
        const outPath = join(dir, `thumb_${i}.jpg`);
        try {
          await access(outPath);
          thumbCount += 1;
          continue;
        } catch {
          // generate
        }
        try {
          await execFileAsync(
            ffmpeg,
            [
              "-y",
              "-v",
              "error",
              ...(kind === "video" ? ["-ss", String(timestamps[i])] : []),
              "-i",
              filePath,
              "-frames:v",
              "1",
              "-vf",
              "scale=240:-2",
              "-q:v",
              "6",
              outPath,
            ],
            { timeout: 8000 },
          );
          await access(outPath);
          thumbCount += 1;
        } catch {
          // ignore frame extraction failure
        }
      }

      try {
        const seekSec = kind === "video" && durationSec >= 1 ? durationSec * 0.35 : 0;
        const { stdout } = await execFileAsync(
          ffmpeg,
          [
            "-v",
            "error",
            ...(kind === "video" ? ["-ss", String(Math.round(seekSec * 100) / 100)] : []),
            "-i",
            filePath,
            "-frames:v",
            "1",
            "-vf",
            "scale=16:9",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "pipe:1",
          ],
          { encoding: "buffer", timeout: 8000, maxBuffer: 64 * 1024 },
        );
        const stats = classifyRgbStats(new Uint8Array(stdout as unknown as Buffer));
        return { thumbCount, ...stats };
      } catch {
        // fall through to neutral stats
      }
    } else if (
      kind === "image" &&
      sizeBytes <= 1.5 * 1024 * 1024 &&
      [".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(ext)
    ) {
      const outPath = join(dir, "thumb_0.jpg");
      try {
        await access(outPath);
        thumbCount = 1;
      } catch {
        await copyFile(filePath, outPath).catch(() => {});
        thumbCount = 1;
      }
    }

    return {
      thumbCount,
      avgHex: "#64748b",
      colorBucket: "neutral",
      brightness: "mid",
      temp: "neutral",
    };
  }

  private async runScanForFolder(folder: VaultFolder): Promise<{
    scanned: number;
    added: number;
    relinked: number;
    missing: number;
    folder: VaultFolder;
  }> {
    const ffmpeg = await resolveMediaBinary("ffmpeg");
    const ffprobe = await resolveMediaBinary("ffprobe");
    const files = await collectMediaFiles(folder.path);

    const existingRows = await this.withDb((db) => {
      const out: VaultItem[] = [];
      for (const [, raw] of db.table("items").entries()) {
        out.push(normalizeItem(raw as z.infer<typeof itemSchema>));
      }
      return out;
    });

    const byPath = new Map<string, VaultItem>();
    const byFingerprint = new Map<string, VaultItem>();
    for (const item of existingRows) {
      byPath.set(item.path, item);
      if (!byFingerprint.has(item.fingerprint)) {
        byFingerprint.set(item.fingerprint, item);
      }
    }

    const seenPaths = new Set<string>();
    const seenIds = new Set<string>();
    const toPut: VaultItem[] = [];
    let added = 0;
    let relinked = 0;

    for (const file of files) {
      seenPaths.add(file.fullPath);
      let info;
      try {
        info = await stat(file.fullPath);
      } catch {
        continue;
      }
      const existingByPath = byPath.get(file.fullPath);
      if (
        existingByPath &&
        existingByPath.sizeBytes === info.size &&
        Math.abs(existingByPath.mtimeMs - info.mtimeMs) < 2 &&
        !existingByPath.missing
      ) {
        seenIds.add(existingByPath.id);
        continue;
      }

      const fingerprint = await computeQuickFingerprint(
        file.fullPath,
        info.size,
      );
      const matched =
        existingByPath ??
        (() => {
          const fpMatch = byFingerprint.get(fingerprint);
          if (fpMatch && !seenIds.has(fpMatch.id)) return fpMatch;
          return undefined;
        })();

      const probed = await this.probeFile(ffprobe, file.fullPath, file.kind);
      const visual = await this.extractThumbsAndColor(
        ffmpeg,
        file.fullPath,
        file.kind,
        file.ext,
        info.size,
        probed.durationSec,
        fingerprint,
      );

      const nowIso = new Date().toISOString();
      const next: VaultItem = {
        id: matched ? matched.id : randomUUID(),
        fingerprint,
        folderId: folder.id,
        path: file.fullPath,
        relativePath: file.relPath,
        fileName: basename(file.fullPath),
        kind: file.kind,
        ext: file.ext,
        sizeBytes: info.size,
        mtimeMs: info.mtimeMs,
        capturedAt: probed.capturedAt || matched?.capturedAt || "",
        width: probed.width,
        height: probed.height,
        aspect: classifyAspect(probed.width, probed.height),
        fps: probed.fps,
        durationSec: probed.durationSec,
        hasAudio: probed.hasAudio,
        codec: probed.codec,
        colorBucket: visual.colorBucket,
        brightness: visual.brightness,
        temp: visual.temp,
        avgHex: visual.avgHex,
        thumbCount: visual.thumbCount,
        facets: matched ? matched.facets : emptyFacets(),
        note: matched ? matched.note : "",
        rating: matched ? matched.rating : 0,
        subclips: matched ? matched.subclips : [],
        missing: false,
        updatedAt: nowIso,
      };
      toPut.push(next);
      seenIds.add(next.id);
      if (!matched) added += 1;
      else if (matched.path !== file.fullPath) relinked += 1;
    }

    let missing = 0;
    for (const item of existingRows) {
      if (item.folderId !== folder.id) continue;
      if (seenIds.has(item.id) || seenPaths.has(item.path)) continue;
      if (!item.missing) {
        toPut.push({
          ...item,
          missing: true,
          updatedAt: new Date().toISOString(),
        });
      }
      missing += 1;
    }

    const updatedFolder: VaultFolder = {
      ...folder,
      lastScannedAt: new Date().toISOString(),
      itemCount: files.length,
    };

    await this.withDb(async (db) => {
      for (const item of toPut) {
        await db.table("items").put(item.id, item);
      }
      await db.table("folders").put(updatedFolder.id, updatedFolder);
    });

    return {
      scanned: files.length,
      added,
      relinked,
      missing,
      folder: updatedFolder,
    };
  }

  @Remote async listState(): Promise<{
    folders: {
      id: string;
      path: string;
      label: string;
      addedAt: string;
      lastScannedAt: string;
      itemCount: number;
    }[];
    items: {
      id: string;
      fingerprint: string;
      folderId: string;
      path: string;
      relativePath: string;
      fileName: string;
      kind: string;
      ext: string;
      sizeBytes: number;
      mtimeMs: number;
      capturedAt: string;
      width: number;
      height: number;
      aspect: string;
      fps: number;
      durationSec: number;
      hasAudio: boolean;
      codec: string;
      colorBucket: string;
      brightness: string;
      temp: string;
      avgHex: string;
      thumbCount: number;
      facets: {
        places: string[];
        subjects: string[];
        actions: string[];
        moods: string[];
        tags: string[];
      };
      note: string;
      rating: number;
      subclips: {
        id: string;
        startSec: number;
        endSec: number;
        label: string;
        tags: string[];
      }[];
      missing: boolean;
      updatedAt: string;
    }[];
    importedByItemId: Record<string, string>;
    hasFfmpeg: boolean;
    hasFfprobe: boolean;
  }> {
    const projectId = await this.currentProjectId();
    const projectSnap = await this.project.read();
    const existingAssets = (projectSnap.project as any)?.assets ?? {};
    const prefix = `${projectId}:`;

    const { folders, items, importedByItemId } = await this.withDb((db) => {
      const fList: VaultFolder[] = [];
      for (const [, raw] of db.table("folders").entries()) {
        fList.push(raw as VaultFolder);
      }
      const iList: VaultItem[] = [];
      for (const [, raw] of db.table("items").entries()) {
        iList.push(normalizeItem(raw as z.infer<typeof itemSchema>));
      }
      const impMap: Record<string, string> = {};
      for (const [k, raw] of db.table("imports").entries()) {
        const key = String(k);
        if (!key.startsWith(prefix)) continue;
        const itemId = key.slice(prefix.length);
        const assetId = (raw as { assetId?: string })?.assetId;
        if (assetId && existingAssets[assetId]) {
          impMap[itemId] = assetId;
        }
      }
      return {
        folders: fList.sort((a, b) => a.addedAt.localeCompare(b.addedAt)),
        items: iList.sort((a, b) => b.mtimeMs - a.mtimeMs),
        importedByItemId: impMap,
      };
    });

    const [ffmpeg, ffprobe] = await Promise.all([
      resolveMediaBinary("ffmpeg"),
      resolveMediaBinary("ffprobe"),
    ]);

    return {
      folders,
      items,
      importedByItemId,
      hasFfmpeg: Boolean(ffmpeg),
      hasFfprobe: Boolean(ffprobe),
    };
  }

  @Remote async addFolder(input: {
    path: string;
    label?: string;
  }): Promise<{
    folder: {
      id: string;
      path: string;
      label: string;
      addedAt: string;
      lastScannedAt: string;
      itemCount: number;
    };
    scanned: number;
    added: number;
    relinked: number;
    missing: number;
  }> {
    const dirPath = input.path.trim();
    if (!dirPath) throw new Error("请输入有效的本地目录路径");
    const info = await stat(dirPath).catch(() => null);
    if (!info || !info.isDirectory()) {
      throw new Error("目录不存在或无法访问");
    }

    const existing = await this.withDb((db) => {
      for (const [, raw] of db.table("folders").entries()) {
        const f = raw as VaultFolder;
        if (f.path === dirPath) return f;
      }
      return null;
    });

    const folder: VaultFolder = existing ?? {
      id: randomUUID(),
      path: dirPath,
      label: (input.label || "").trim() || basename(dirPath) || dirPath,
      addedAt: new Date().toISOString(),
      lastScannedAt: "",
      itemCount: 0,
    };
    const res = await this.runScanForFolder(folder);
    return {
      folder: res.folder,
      scanned: res.scanned,
      added: res.added,
      relinked: res.relinked,
      missing: res.missing,
    };
  }

  @Remote async removeFolder(input: {
    folderId: string;
    keepItems?: boolean;
  }): Promise<{ ok: boolean }> {
    const folderId = input.folderId.trim();
    if (!folderId) return { ok: false };
    await this.withDb(async (db) => {
      await db.table("folders").delete(folderId);
      if (!input.keepItems) {
        const toDelete: string[] = [];
        for (const [k, raw] of db.table("items").entries()) {
          if ((raw as VaultItem)?.folderId === folderId) {
            toDelete.push(String(k));
          }
        }
        for (const id of toDelete) {
          await db.table("items").delete(id);
        }
      }
    });
    return { ok: true };
  }

  @Remote async scanFolder(input: {
    folderId?: string;
  }): Promise<{
    scanned: number;
    added: number;
    relinked: number;
    missing: number;
  }> {
    const targetFolders = await this.withDb((db) => {
      const out: VaultFolder[] = [];
      for (const [, raw] of db.table("folders").entries()) {
        const f = raw as VaultFolder;
        if (!input.folderId || f.id === input.folderId) {
          out.push(f);
        }
      }
      return out;
    });
    let scanned = 0;
    let added = 0;
    let relinked = 0;
    let missing = 0;
    for (const folder of targetFolders) {
      const r = await this.runScanForFolder(folder);
      scanned += r.scanned;
      added += r.added;
      relinked += r.relinked;
      missing += r.missing;
    }
    return { scanned, added, relinked, missing };
  }

  @Remote async updateItemMeta(input: {
    itemId: string;
    facets?: {
      places?: string[];
      subjects?: string[];
      actions?: string[];
      moods?: string[];
      tags?: string[];
    };
    note?: string;
    rating?: number;
    subclips?: {
      id: string;
      startSec: number;
      endSec: number;
      label: string;
      tags?: string[];
    }[];
  }): Promise<{
    item: {
      id: string;
      fingerprint: string;
      folderId: string;
      path: string;
      relativePath: string;
      fileName: string;
      kind: string;
      ext: string;
      sizeBytes: number;
      mtimeMs: number;
      capturedAt: string;
      width: number;
      height: number;
      aspect: string;
      fps: number;
      durationSec: number;
      hasAudio: boolean;
      codec: string;
      colorBucket: string;
      brightness: string;
      temp: string;
      avgHex: string;
      thumbCount: number;
      facets: {
        places: string[];
        subjects: string[];
        actions: string[];
        moods: string[];
        tags: string[];
      };
      note: string;
      rating: number;
      subclips: {
        id: string;
        startSec: number;
        endSec: number;
        label: string;
        tags: string[];
      }[];
      missing: boolean;
      updatedAt: string;
    };
  }> {
    const id = input.itemId.trim();
    const updated = await this.withDb(async (db) => {
      const raw = db.table("items").get(id);
      if (!raw) throw new Error("未找到该本地素材记录");
      const current = normalizeItem(raw as z.infer<typeof itemSchema>);
      const next: VaultItem = {
        ...current,
        facets: input.facets
          ? normalizeFacets({ ...current.facets, ...input.facets })
          : current.facets,
        note: typeof input.note === "string" ? input.note.slice(0, 2000) : current.note,
        rating:
          typeof input.rating === "number"
            ? Math.max(0, Math.min(5, Math.round(input.rating)))
            : current.rating,
        subclips: Array.isArray(input.subclips)
          ? normalizeSubclips(input.subclips)
          : current.subclips,
        updatedAt: new Date().toISOString(),
      };
      await db.table("items").put(id, next);
      return next;
    });
    return { item: updated };
  }

  @Remote async batchTagItems(input: {
    itemIds: string[];
    addFacets?: {
      places?: string[];
      subjects?: string[];
      actions?: string[];
      moods?: string[];
      tags?: string[];
    };
    removeFacets?: {
      places?: string[];
      subjects?: string[];
      actions?: string[];
      moods?: string[];
      tags?: string[];
    };
    rating?: number;
  }): Promise<{ updated: number }> {
    const ids = [...new Set(input.itemIds.filter(Boolean))];
    if (ids.length === 0) return { updated: 0 };
    const updated = await this.withDb(async (db) => {
      let count = 0;
      const nowIso = new Date().toISOString();
      for (const id of ids) {
        const raw = db.table("items").get(id);
        if (!raw) continue;
        const current = normalizeItem(raw as z.infer<typeof itemSchema>);
        const nextFacets = { ...current.facets };
        for (const facet of FACET_KEYS) {
          const toAdd = input.addFacets?.[facet] ?? [];
          const toRemove = input.removeFacets?.[facet] ?? [];
          if (toAdd.length > 0 || toRemove.length > 0) {
            nextFacets[facet] = mergeFacetValues(
              current.facets[facet],
              toAdd,
              toRemove,
            );
          }
        }
        const next: VaultItem = {
          ...current,
          facets: nextFacets,
          rating:
            typeof input.rating === "number"
              ? Math.max(0, Math.min(5, Math.round(input.rating)))
              : current.rating,
          updatedAt: nowIso,
        };
        await db.table("items").put(id, next);
        count += 1;
      }
      return count;
    });
    return { updated };
  }

  @Remote async getThumbnails(input: {
    fingerprints: string[];
  }): Promise<{ thumbnails: Record<string, string[]> }> {
    const list = [...new Set(input.fingerprints.filter(Boolean))].slice(0, 40);
    const out: Record<string, string[]> = {};
    const baseDir = thumbsCacheDir();
    for (const fp of list) {
      if (!/^[a-f0-9]{16,64}$/i.test(fp)) continue;
      const dir = join(baseDir, fp);
      const frames: string[] = [];
      for (let i = 0; i < 4; i += 1) {
        const p = join(dir, `thumb_${i}.jpg`);
        try {
          const buf = await readFile(p);
          if (buf.length > 0) {
            frames.push(`data:image/jpeg;base64,${buf.toString("base64")}`);
          }
        } catch {
          break;
        }
      }
      if (frames.length > 0) {
        out[fp] = frames;
      }
    }
    return { thumbnails: out };
  }

  @Remote async getPreviewDataUrl(input: {
    itemId: string;
  }): Promise<{ dataUrl: string | null; reason: string }> {
    const raw = await this.withDb((db) => db.table("items").get(input.itemId));
    if (!raw) return { dataUrl: null, reason: "not-found" };
    const item = normalizeItem(raw as z.infer<typeof itemSchema>);
    if (item.kind === "video") {
      return { dataUrl: null, reason: "video-filmstrip" };
    }
    const maxBytes = item.kind === "audio" ? 15 * 1024 * 1024 : 8 * 1024 * 1024;
    try {
      const info = await stat(item.path);
      if (info.size > maxBytes) {
        return { dataUrl: null, reason: "too-large" };
      }
      const buf = await readFile(item.path);
      const mime = mimeForExt(item.ext, item.kind);
      return {
        dataUrl: `data:${mime};base64,${buf.toString("base64")}`,
        reason: "ok",
      };
    } catch {
      return { dataUrl: null, reason: "read-error" };
    }
  }

  @Remote async importToProject(input: {
    itemId: string;
  }): Promise<{ assetId: string; reused: boolean }> {
    const id = input.itemId.trim();
    if (!id) throw new Error("itemId is required");
    const projectId = await this.currentProjectId();
    const linkKey = `${projectId}:${id}`;
    const raw = await this.withDb((db) => db.table("items").get(id));
    if (!raw) throw new Error("未找到该本地素材记录");
    const item = normalizeItem(raw as z.infer<typeof itemSchema>);

    const prevLink = await this.withDb((db) => db.table("imports").get(linkKey));
    if (prevLink?.assetId) {
      const snap = await this.project.read();
      if ((snap.project as any)?.assets?.[prevLink.assetId]) {
        return { assetId: prevLink.assetId, reused: true };
      }
    }

    const fileInfo = await stat(item.path).catch(() => null);
    if (!fileInfo || !fileInfo.isFile()) {
      throw new Error("磁盘原文件不存在或已移动，请先重新扫描目录");
    }

    const imported = await this.assets.import({
      source: { type: "file", path: item.path },
      name: item.fileName,
      ...(item.kind === "audio" ? { skipTranscription: true } : {}),
    });

    await this.withDb((db) =>
      db.table("imports").put(linkKey, {
        assetId: imported.assetId,
        importedAt: new Date().toISOString(),
      }),
    );
    return { assetId: imported.assetId, reused: false };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(LocalVaultService);
}
