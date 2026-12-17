import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";
import {
  formatAssetLicenseNote,
  licenseBadgeTag,
  licenseMarkerColor,
  type LicenseMetaInput,
} from "./license-helpers";
import { mapColorForProvider } from "./search-helpers";

export const inject = ["project", "assets", "storageDomain", "typert"];

const providerConfigSchema = z.object({
  id: z.string(),
  enabled: z.boolean(),
  apiKey: z.string(),
});
const settingsSchema = z.object({
  providers: z.array(providerConfigSchema),
});
const importRecordSchema = z.object({
  provider: z.string(),
  sourceId: z.string(),
  kind: z.string(),
  title: z.string(),
  creator: z.string(),
  sourcePageUrl: z.string(),
  licenseId: z.string(),
  licenseName: z.string(),
  licenseUrl: z.string(),
  attributionRequired: z.boolean(),
  commercialUse: z.boolean(),
  derivatives: z.boolean(),
  shareAlike: z.boolean(),
  attributionText: z.string(),
  variantLabel: z.string(),
  importedAt: z.string(),
  projectId: z.string().optional(),
  assetId: z.string().optional(),
  cacheKey: z.string().optional(),
  thumbnailUrl: z.string().optional(),
  previewUrl: z.string().optional(),
  creatorUrl: z.string().optional(),
  mime: z.string().optional(),
});
const cacheEntrySchema = z.object({
  key: z.string(),
  contentSha256: z.string(),
  fileName: z.string(),
  size: z.number(),
  mime: z.string(),
  provider: z.string(),
  sourceId: z.string(),
  sourceUrl: z.string(),
  title: z.string(),
  updatedAt: z.string(),
});
const spec = defineDomain({
  name: "chatcut_resource_library",
  version: 1,
  tables: {
    settings: domainTable(settingsSchema),
    imports: domainTable(importRecordSchema),
    cache: domainTable(cacheEntrySchema),
  },
});

function cacheDirectory(): string {
  const override = process.env.CHATCUT_RESOURCE_CACHE_DIR?.trim();
  if (override) return override;
  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Caches", "ChatCut", "resource-library");
  }
  if (process.platform === "win32") {
    return join(
      process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"),
      "ChatCut",
      "resource-library-cache",
    );
  }
  return join(
    process.env.XDG_CACHE_HOME || join(homedir(), ".cache"),
    "chatcut",
    "resource-library",
  );
}

function cacheKeyFor(provider: string, sourceId: string, url: string): string {
  return createHash("sha256")
    .update(`${provider}
${sourceId}
${url}`)
    .digest("hex");
}

function cacheExtension(
  url: string,
  format: string,
  kind: string,
  contentType: string,
  provider: string,
): string {
  const allowed = new Set([
    "jpg",
    "jpeg",
    "png",
    "webp",
    "gif",
    "svg",
    "mp4",
    "webm",
    "mov",
    "m4v",
    "mp3",
    "wav",
    "ogg",
    "m4a",
    "aac",
    "flac",
  ]);
  const candidates: string[] = [];
  try {
    candidates.push(extname(new URL(url).pathname).slice(1).toLowerCase());
  } catch {
    // ignore invalid url segment
  }
  candidates.push(format.toLowerCase());
  const ct = contentType.split("/")[1]?.split(";")[0]?.trim().toLowerCase();
  if (ct) candidates.push(ct);
  for (const candidate of candidates) {
    if (allowed.has(candidate)) return candidate === "jpeg" ? "jpg" : candidate;
  }
  if (provider === "iconify" || kind === "icon") return "svg";
  return kind === "video" ? "mp4" : kind === "audio" ? "mp3" : "jpg";
}

type ProviderKind = "image" | "video" | "audio" | "icon";
type ProviderId = "openverse" | "pexels" | "pixabay" | "unsplash" | "freesound" | "iconify";

type ProviderMeta = {
  id: ProviderId;
  name: string;
  description: string;
  requiresKey: boolean;
  kinds: ProviderKind[];
  keyUrl: string;
  docsUrl: string;
  accent: string;
  keyPlaceholder: string;
};

const PROVIDERS: ProviderMeta[] = [
  {
    id: "openverse",
    name: "Openverse",
    description: "开放许可图片与音频聚合，免密钥直接检索",
    requiresKey: false,
    kinds: ["image", "audio"],
    keyUrl: "https://openverse.org/",
    docsUrl: "https://docs.openverse.org/",
    accent: "#f97316",
    keyPlaceholder: "",
  },
  {
    id: "pexels",
    name: "Pexels",
    description: "高质量免费商用照片与视频（官方已暂停发放新 Key，已有 Key 仍可用）",
    requiresKey: true,
    kinds: ["image", "video"],
    keyUrl: "https://www.pexels.com/api/",
    docsUrl: "https://www.pexels.com/api/documentation/",
    accent: "#10b981",
    keyPlaceholder: "已有 Pexels API Key",
  },
  {
    id: "unsplash",
    name: "Unsplash",
    description: "高质量免费照片（开发者 Access Key；Demo 50 次/小时，需遵守署名/热链条款）",
    requiresKey: true,
    kinds: ["image"],
    keyUrl: "https://unsplash.com/developers",
    docsUrl: "https://unsplash.com/documentation",
    accent: "#0f172a",
    keyPlaceholder: "Unsplash Access Key",
  },
  {
    id: "pixabay",
    name: "Pixabay",
    description: "免费图片与视频素材库",
    requiresKey: true,
    kinds: ["image", "video"],
    keyUrl: "https://pixabay.com/api/docs/",
    docsUrl: "https://pixabay.com/api/docs/",
    accent: "#22c55e",
    keyPlaceholder: "Pixabay API Key",
  },
  {
    id: "freesound",
    name: "Freesound",
    description: "CC 音效与环境声检索（导入高音质预览 MP3）",
    requiresKey: true,
    kinds: ["audio"],
    keyUrl: "https://freesound.org/apiv2/apply/",
    docsUrl: "https://freesound.org/docs/api/",
    accent: "#3b82f6",
    keyPlaceholder: "Freesound API Key",
  },
  {
    id: "iconify",
    name: "Iconify",
    description: "开源图标集 SVG，免密钥检索",
    requiresKey: false,
    kinds: ["icon"],
    keyUrl: "https://iconify.design/",
    docsUrl: "https://iconify.design/docs/api/",
    accent: "#8b5cf6",
    keyPlaceholder: "",
  },
];

const DEFAULT_PROVIDER_CONFIG: Record<ProviderId, { enabled: boolean; apiKey: string }> = {
  openverse: { enabled: true, apiKey: "" },
  iconify: { enabled: true, apiKey: "" },
  pexels: { enabled: false, apiKey: "" },
  pixabay: { enabled: false, apiKey: "" },
  unsplash: { enabled: false, apiKey: "" },
  freesound: { enabled: false, apiKey: "" },
};

type LicenseInfo = {
  id: string;
  name: string;
  url: string;
  attributionRequired: boolean;
  commercialUse: boolean;
  derivatives: boolean;
  shareAlike: boolean;
  attributionText: string;
};

type Variant = {
  label: string;
  url: string;
  width: number;
  height: number;
  fps: number;
  mime: string;
  fileSizeBytes: number;
};

type AssetResult = {
  provider: string;
  id: string;
  kind: string;
  title: string;
  description: string;
  tags: string[];
  creator: string;
  creatorUrl: string;
  sourcePageUrl: string;
  thumbnailUrl: string;
  previewUrl: string;
  license: LicenseInfo;
  width: number;
  height: number;
  durationMs: number;
  format: string;
  variants: Variant[];
  importNote: string;
};

type SearchOutput = {
  results: AssetResult[];
  total: number;
  hasMore: boolean;
  notice: string;
};

const USER_AGENT = "chatcut-plugin-probe-research/0.1";
const timeoutMs = 20000;

function looksLikeBotChallenge(text: string): boolean {
  const sample = text.slice(0, 6000).toLowerCase();
  return (
    sample.includes("just a moment") ||
    sample.includes("cf-mitigated") ||
    sample.includes("attention required") ||
    sample.includes("challenge-platform") ||
    sample.includes("cf-chl") ||
    sample.includes("enable javascript and cookies") ||
    (sample.includes("access denied") && sample.includes("cloudflare"))
  );
}

async function fetchJson(
  url: string,
  headers: Record<string, string> = {},
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
        ...headers,
      },
      signal: controller.signal,
    });
    let rawText = "";
    try {
      rawText = await response.text();
    } catch {
      // ignore body read failure
    }
    const compact = rawText.replace(/\s+/g, " ").trim();
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const challenge =
      looksLikeBotChallenge(compact) ||
      (!response.ok &&
        contentType.includes("text/html") &&
        !compact.startsWith("{"));
    if (!response.ok) {
      if (challenge) {
        const host = (() => {
          try {
            return new URL(url).hostname;
          } catch {
            return "来源站点";
          }
        })();
        throw new Error(
          `${host} 触发了 Cloudflare 人机验证/访问限制（HTTP ${response.status}），不是 API Key 问题；请稍后重试或切换网络`,
        );
      }
      if (/invalid (?:or missing )?api key/i.test(compact)) {
        throw new Error("API Key 无效或未填写，请检查后重试");
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error(`API Key 无效或无权限（HTTP ${response.status}）`);
      }
      if (response.status === 429) {
        throw new Error("请求过于频繁（HTTP 429），请稍后再试或检查额度");
      }
      const detail = compact.slice(0, 220);
      throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
    }
    if (challenge) {
      throw new Error(
        "来源站点返回了人机验证页面而不是 API 数据（可能被 Cloudflare 临时拦截），请稍后重试或切换网络",
      );
    }
    try {
      return JSON.parse(rawText);
    } catch {
      throw new Error(`来源返回了无法解析的内容（HTTP ${response.status}）`);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("请求超时，请检查网络后重试");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function cleanTags(values: unknown): string[] {
  const result: string[] = [];
  if (!Array.isArray(values)) return result;
  for (const value of values) {
    const text =
      typeof value === "string"
        ? value
        : value && typeof value === "object" && "name" in value
          ? String((value as { name?: unknown }).name ?? "")
          : "";
    const trimmed = text.trim();
    if (trimmed && !result.includes(trimmed)) result.push(trimmed);
    if (result.length >= 10) break;
  }
  return result;
}

function extFromUrl(url: string): string {
  try {
    const path = new URL(url).pathname;
    const match = /\.([a-z0-9]+)$/i.exec(path);
    return match ? match[1]!.toLowerCase() : "";
  } catch {
    return "";
  }
}

function mimeFromFormat(format: string, kind: ProviderKind): string {
  const f = format.toLowerCase();
  if (kind === "icon" || f === "svg") return "image/svg+xml";
  if (f === "mp3") return "audio/mpeg";
  if (f === "wav") return "audio/wav";
  if (f === "ogg") return "audio/ogg";
  if (f === "mp4") return "video/mp4";
  if (f === "webm") return "video/webm";
  if (f === "mov") return "video/quicktime";
  if (f === "png") return "image/png";
  if (f === "webp") return "image/webp";
  if (f === "gif") return "image/gif";
  if (f === "jpg" || f === "jpeg") return "image/jpeg";
  return kind === "image" ? "image/jpeg" : kind === "audio" ? "audio/mpeg" : kind === "video" ? "video/mp4" : "application/octet-stream";
}

function ccLicense(code: string, version: string, url: string): LicenseInfo {
  const c = code.toLowerCase().replace(/^cc-/, "");
  if (c === "cc0" || c === "zero") {
    return {
      id: "CC0-1.0",
      name: "CC0 1.0",
      url: url || "https://creativecommons.org/publicdomain/zero/1.0/",
      attributionRequired: false,
      commercialUse: true,
      derivatives: true,
      shareAlike: false,
      attributionText: "",
    };
  }
  if (c === "pdm" || c === "publicdomain") {
    return {
      id: "PDM-1.0",
      name: "Public Domain Mark",
      url: url || "https://creativecommons.org/publicdomain/mark/1.0/",
      attributionRequired: false,
      commercialUse: true,
      derivatives: true,
      shareAlike: false,
      attributionText: "",
    };
  }
  const base = c
    .split("-")
    .map((part) => part.toUpperCase())
    .join("-");
  const nc = c.includes("nc");
  const nd = c.includes("nd");
  const sa = c.includes("sa");
  const ver = version || "4.0";
  return {
    id: `CC-${base}-${ver}`,
    name: `CC ${base} ${ver}`,
    url: url || "https://creativecommons.org/licenses/",
    attributionRequired: true,
    commercialUse: !nc,
    derivatives: !nd,
    shareAlike: sa,
    attributionText: "",
  };
}

function freesoundLicense(url: string): LicenseInfo {
  const u = url.toLowerCase();
  if (u.includes("publicdomain/zero")) {
    return ccLicense("cc0", "1.0", url);
  }
  const nc = u.includes("-nc/") || u.includes("noncommercial");
  const base = nc ? "BY-NC" : "BY";
  const verMatch = /\/(\d+\.\d+)\//.exec(u);
  const version = verMatch?.[1] ?? "4.0";
  return ccLicense(base, version, url);
}

function pexelsLicense(): LicenseInfo {
  return {
    id: "pexels-license",
    name: "Pexels License",
    url: "https://www.pexels.com/license/",
    attributionRequired: false,
    commercialUse: true,
    derivatives: true,
    shareAlike: false,
    attributionText: "",
  };
}

function pixabayLicense(): LicenseInfo {
  return {
    id: "pixabay-content-license",
    name: "Pixabay Content License",
    url: "https://pixabay.com/service/license-summary/",
    attributionRequired: false,
    commercialUse: true,
    derivatives: true,
    shareAlike: false,
    attributionText: "",
  };
}

function normalizeOpenverse(item: any, kind: "image" | "audio"): AssetResult {
  const code = String(item.license ?? "");
  const version = String(item.license_version ?? "");
  const license = ccLicense(code, version, String(item.license_url ?? ""));
  const title = String(item.title || "未命名素材");
  const creator = String(item.creator || "");
  const url = String(item.url || "");
  const thumb = String(item.thumbnail || url);
  const filetype = String(item.filetype || extFromUrl(url) || (kind === "image" ? "jpg" : "mp3"));
  const mime = mimeFromFormat(filetype, kind);
  if (!license.attributionText) {
    license.attributionText = String(
      item.attribution ||
        `"${title}" by ${creator || "Unknown"} is licensed under ${license.name}. ${license.url}`,
    );
  }
  return {
    provider: "openverse",
    id: String(item.id ?? ""),
    kind,
    title,
    description: "",
    tags: cleanTags(item.tags),
    creator,
    creatorUrl: String(item.creator_url || ""),
    sourcePageUrl: String(item.foreign_landing_url || item.detail_url || ""),
    thumbnailUrl: thumb,
    previewUrl: kind === "audio" ? url : thumb || url,
    license,
    width: Number(item.width) || 0,
    height: Number(item.height) || 0,
    durationMs: Number(item.duration) || 0,
    format: filetype,
    variants: [
      {
        label:
          kind === "audio"
            ? `音频 ${filetype.toUpperCase()}`
            : `原图 ${item.width && item.height ? `${item.width}×${item.height}` : ""}`.trim(),
        url,
        width: Number(item.width) || 0,
        height: Number(item.height) || 0,
        fps: 0,
        mime,
        fileSizeBytes: Number(item.filesize) || 0,
      },
    ],
    importNote: "",
  };
}

async function searchOpenverse(
  query: string,
  kind: string,
  commercialOnly: boolean,
  page: number,
  perPage: number,
): Promise<SearchOutput> {
  const targetKind =
    kind === "audio" ? "audio" : kind === "image" || kind === "all" ? "image" : "";
  if (!targetKind) {
    return { results: [], total: 0, hasMore: false, notice: "Openverse 仅支持图片和音频检索" };
  }
  const params = new URLSearchParams({
    q: query,
    page: String(page),
    page_size: String(Math.min(perPage, 50)),
    mature: "false",
  });
  if (commercialOnly) params.set("license_type", "commercial");
  const json = await fetchJson(
    `https://api.openverse.org/v1/${targetKind === "image" ? "images" : "audio"}/?${params.toString()}`,
  );
  const raw = Array.isArray(json?.results) ? json.results : [];
  let results = raw
    .map((item: any) => normalizeOpenverse(item, targetKind))
    .filter((item: AssetResult) => item.variants[0]?.url);
  if (commercialOnly) results = results.filter((item: AssetResult) => item.license.commercialUse);
  const total = Number(json?.result_count) || results.length;
  const pages = Number(json?.page_count) || 0;
  return {
    results,
    total,
    hasMore: pages > 0 ? page < pages : results.length >= perPage,
    notice: "",
  };
}

async function pexelsSearchPhotos(
  query: string,
  apiKey: string,
  page: number,
  perPage: number,
  color?: string,
): Promise<SearchOutput> {
  const params = new URLSearchParams({
    query,
    page: String(page),
    per_page: String(Math.min(perPage, 80)),
  });
  const mappedColor = color ? mapColorForProvider(color, "pexels") : undefined;
  if (mappedColor) params.set("color", mappedColor);
  const json = await fetchJson(
    `https://api.pexels.com/v1/search?${params.toString()}`,
    { Authorization: apiKey },
  );
  const raw = Array.isArray(json?.photos) ? json.photos : [];
  const results: AssetResult[] = raw.map((photo: any) => {
    const src = photo.src ?? {};
    const variants: Variant[] = [];
    const add = (label: string, url: unknown, width = Number(photo.width) || 0, height = Number(photo.height) || 0) => {
      if (typeof url !== "string" || !url) return;
      if (variants.some((variant) => variant.url === url)) return;
      variants.push({
        label,
        url,
        width,
        height,
        fps: 0,
        mime: "image/jpeg",
        fileSizeBytes: 0,
      });
    };
    add("原图", src.original);
    add("Large 2x", src.large2x);
    add("Large", src.large);
    add("Medium", src.medium);
    const license = pexelsLicense();
    license.attributionText = `"${photo.alt || `Pexels photo ${photo.id}`}" by ${photo.photographer || "Pexels creator"} on Pexels`;
    return {
      provider: "pexels",
      id: String(photo.id ?? ""),
      kind: "image",
      title: String(photo.alt || `Pexels 图片 ${photo.id}`),
      description: String(photo.alt || ""),
      tags: [],
      creator: String(photo.photographer || ""),
      creatorUrl: String(photo.photographer_url || ""),
      sourcePageUrl: String(photo.url || ""),
      thumbnailUrl: String(src.medium || src.large || src.original || ""),
      previewUrl: String(src.large || src.medium || src.original || ""),
      license,
      width: Number(photo.width) || 0,
      height: Number(photo.height) || 0,
      durationMs: 0,
      format: extFromUrl(String(src.original || src.large || "")) || "jpeg",
      variants,
      importNote: "",
    };
  });
  const total = Number(json?.total_results) || results.length;
  return {
    results,
    total,
    hasMore: Boolean(json?.next_page) || page * perPage < total,
    notice: "",
  };
}

function variantLongEdge(variant: Variant): number {
  return Math.max(variant.width || 0, variant.height || 0);
}

// Pick a balanced streaming preview: the smallest variant whose long edge is at
// least `targetLongEdge` (about 720p), falling back to the largest available.
// Prefer MP4 so the preview plays in every Chromium build.
function pickPreviewVariant(
  variants: Variant[],
  targetLongEdge = 1280,
): Variant | undefined {
  if (variants.length === 0) return undefined;
  const mp4 = variants.filter((variant) => variant.mime.includes("mp4"));
  const pool = mp4.length > 0 ? mp4 : variants;
  const sized = pool.filter((variant) => variantLongEdge(variant) > 0);
  const sorted = [...(sized.length > 0 ? sized : pool)].sort(
    (a, b) =>
      variantLongEdge(a) - variantLongEdge(b) ||
      a.fileSizeBytes - b.fileSizeBytes,
  );
  return (
    sorted.find((variant) => variantLongEdge(variant) >= targetLongEdge) ??
    sorted[sorted.length - 1]
  );
}

async function pexelsSearchVideos(
  query: string,
  apiKey: string,
  page: number,
  perPage: number,
  color?: string,
): Promise<SearchOutput> {
  const params = new URLSearchParams({
    query,
    page: String(page),
    per_page: String(Math.min(perPage, 80)),
  });
  const mappedColor = color ? mapColorForProvider(color, "pexels") : undefined;
  if (mappedColor) params.set("color", mappedColor);
  const json = await fetchJson(
    `https://api.pexels.com/v1/videos/search?${params.toString()}`,
    { Authorization: apiKey },
  );
  const raw = Array.isArray(json?.videos) ? json.videos : [];
  const results: AssetResult[] = raw.map((video: any) => {
    const files = Array.isArray(video.video_files) ? video.video_files : [];
    const seen = new Set<string>();
    const variants: Variant[] = files
      .filter((file: any) => typeof file?.link === "string" && file.link)
      .map((file: any) => ({
        label: `${file.quality || "video"} · ${file.width || "?"}×${file.height || "?"}${file.fps ? ` @${Math.round(file.fps)}fps` : ""}`,
        url: String(file.link),
        width: Number(file.width) || 0,
        height: Number(file.height) || 0,
        fps: Number(file.fps) || 0,
        mime: String(file.file_type || "video/mp4"),
        fileSizeBytes: Number(file.file_size) || 0,
      }))
      .filter((variant: Variant) => {
        if (seen.has(variant.url)) return false;
        seen.add(variant.url);
        return true;
      })
      .sort((a: Variant, b: Variant) => {
        const mp4a = a.mime.includes("mp4") ? 0 : 1;
        const mp4b = b.mime.includes("mp4") ? 0 : 1;
        if (mp4a !== mp4b) return mp4a - mp4b;
        return Math.abs(a.width - 1920) - Math.abs(b.width - 1920);
      });
    const previewVariant = pickPreviewVariant(variants);
    const license = pexelsLicense();
    license.attributionText = `"${video.url || `Pexels video ${video.id}`}" by ${video.user?.name || "Pexels creator"} on Pexels`;
    return {
      provider: "pexels",
      id: String(video.id ?? ""),
      kind: "video",
      title: `Pexels 视频 ${video.id}`,
      description: "",
      tags: [],
      creator: String(video.user?.name || ""),
      creatorUrl: String(video.user?.url || ""),
      sourcePageUrl: String(video.url || ""),
      thumbnailUrl: String(video.image || video.video_pictures?.[0]?.picture || ""),
      previewUrl: previewVariant?.url || "",
      license,
      width: Number(video.width) || 0,
      height: Number(video.height) || 0,
      durationMs: (Number(video.duration) || 0) * 1000,
      format: "mp4",
      variants,
      importNote: "",
    };
  });
  const total = Number(json?.total_results) || results.length;
  return {
    results,
    total,
    hasMore: Boolean(json?.next_page) || page * perPage < total,
    notice: "",
  };
}

function unsplashLicense(): LicenseInfo {
  return {
    id: "unsplash-license",
    name: "Unsplash License",
    url: "https://unsplash.com/license",
    attributionRequired: true,
    commercialUse: true,
    derivatives: true,
    shareAlike: false,
    attributionText: "",
  };
}

async function searchUnsplash(
  query: string,
  apiKey: string,
  kind: string,
  page: number,
  perPage: number,
  color?: string,
): Promise<SearchOutput> {
  if (kind !== "all" && kind !== "image") {
    return { results: [], total: 0, hasMore: false, notice: "Unsplash 仅支持图片检索" };
  }
  const params = new URLSearchParams({
    query,
    page: String(page),
    per_page: String(Math.min(30, Math.max(3, perPage))),
    content_filter: "high",
  });
  const mappedColor = color ? mapColorForProvider(color, "unsplash") : undefined;
  if (mappedColor) params.set("color", mappedColor);
  const json = await fetchJson(
    `https://api.unsplash.com/search/photos?${params.toString()}`,
    {
      Authorization: `Client-ID ${apiKey}`,
      "Accept-Version": "v1",
    },
  );
  const raw = Array.isArray(json?.results) ? json.results : [];
  const results: AssetResult[] = raw.map((photo: any) => {
    const urls = photo.urls && typeof photo.urls === "object" ? photo.urls : {};
    const user = photo.user && typeof photo.user === "object" ? photo.user : {};
    const links = photo.links && typeof photo.links === "object" ? photo.links : {};
    const userLinks =
      user.links && typeof user.links === "object" ? user.links : {};
    const appendUtm = (value: unknown) => {
      const rawUrl = typeof value === "string" ? value : "";
      if (!rawUrl) return "";
      try {
        const parsed = new URL(rawUrl);
        if (!parsed.searchParams.has("utm_source")) {
          parsed.searchParams.set("utm_source", "chatcut_resource_library");
          parsed.searchParams.set("utm_medium", "referral");
        }
        return parsed.toString();
      } catch {
        return rawUrl;
      }
    };
    const width = Number(photo.width) || 0;
    const height = Number(photo.height) || 0;
    const variants: Variant[] = [];
    const add = (label: string, url: unknown) => {
      if (typeof url !== "string" || !url) return;
      if (variants.some((variant) => variant.url === url)) return;
      variants.push({
        label,
        url,
        width,
        height,
        fps: 0,
        mime: "image/jpeg",
        fileSizeBytes: 0,
      });
    };
    add("Full 原图", urls.full);
    add("Regular", urls.regular);
    add("Small", urls.small);
    const license = unsplashLicense();
    const authorName = String(user.name || user.username || "Unsplash creator");
    license.attributionText = `Photo by ${authorName} on Unsplash`;
    const tags: string[] = Array.isArray(photo.tags)
      ? photo.tags
          .map((tag: any) => String(tag?.title || tag?.slug || ""))
          .filter(Boolean)
          .slice(0, 8)
      : Array.isArray(photo.tags_preview)
        ? photo.tags_preview
            .map((tag: any) => String(tag?.title || ""))
            .filter(Boolean)
            .slice(0, 8)
        : [];
    return {
      provider: "unsplash",
      id: String(photo.id ?? ""),
      kind: "image",
      title: String(
        photo.description ||
          photo.alt_description ||
          `Unsplash photo ${photo.id}`,
      ),
      description: String(photo.alt_description || photo.description || ""),
      tags,
      creator: authorName,
      creatorUrl: appendUtm(userLinks.html),
      sourcePageUrl: appendUtm(links.html),
      thumbnailUrl: String(urls.small || urls.regular || urls.full || ""),
      previewUrl: String(urls.regular || urls.small || urls.full || ""),
      license,
      width,
      height,
      durationMs: 0,
      format: "jpeg",
      variants,
      importNote: "Unsplash 导入时会先调用官方 download_location 记录下载；请保留作者署名与来源链接。",
    };
  });
  const total = Number(json?.total) || results.length;
  const totalPages = Number(json?.total_pages) || 0;
  return {
    results,
    total,
    hasMore: totalPages > 0 ? page < totalPages : results.length >= perPage,
    notice: "",
  };
}

async function searchPexels(
  query: string,
  apiKey: string,
  kind: string,
  page: number,
  perPage: number,
  color?: string,
): Promise<SearchOutput> {
  if (kind === "image") {
    return pexelsSearchPhotos(query, apiKey, page, perPage, color);
  }
  if (kind === "video") {
    return pexelsSearchVideos(query, apiKey, page, perPage, color);
  }
  if (kind === "all") {
    const each = Math.max(4, Math.ceil(perPage / 2));
    const [images, videos] = await Promise.all([
      pexelsSearchPhotos(query, apiKey, page, each, color),
      pexelsSearchVideos(query, apiKey, page, each, color),
    ]);
    const merged: AssetResult[] = [];
    const max = Math.max(images.results.length, videos.results.length);
    for (let i = 0; i < max; i += 1) {
      if (images.results[i]) merged.push(images.results[i]!);
      if (videos.results[i]) merged.push(videos.results[i]!);
    }
    return {
      results: merged,
      total: images.total + videos.total,
      hasMore: images.hasMore || videos.hasMore,
      notice: "",
    };
  }
  return { results: [], total: 0, hasMore: false, notice: "Pexels 仅支持图片和视频检索" };
}

async function pixabaySearchImages(
  query: string,
  apiKey: string,
  page: number,
  perPage: number,
  color?: string,
): Promise<SearchOutput> {
  const params = new URLSearchParams({
    key: apiKey,
    q: query,
    page: String(page),
    per_page: String(Math.min(200, Math.max(3, perPage))),
    image_type: "photo",
    safesearch: "true",
    order: "popular",
  });
  const mappedColor = color ? mapColorForProvider(color, "pixabay") : undefined;
  if (mappedColor) params.set("colors", mappedColor);
  const json = await fetchJson(`https://pixabay.com/api/?${params.toString()}`);
  const raw = Array.isArray(json?.hits) ? json.hits : [];
  const results: AssetResult[] = raw.map((hit: any) => {
    const variants: Variant[] = [];
    const add = (label: string, url: unknown, width: unknown, height: unknown) => {
      if (typeof url !== "string" || !url) return;
      if (variants.some((variant) => variant.url === url)) return;
      variants.push({
        label,
        url,
        width: Number(width) || 0,
        height: Number(height) || 0,
        fps: 0,
        mime: "image/jpeg",
        fileSizeBytes: 0,
      });
    };
    add(`大图 ${hit.imageWidth || "?"}×${hit.imageHeight || "?"}`, hit.largeImageURL, hit.imageWidth, hit.imageHeight);
    add("Web 预览 640", hit.webformatURL, hit.webformatWidth, hit.webformatHeight);
    const title = String(hit.tags || `Pixabay 图片 ${hit.id}`);
    const license = pixabayLicense();
    license.attributionText = `"${title}" by ${hit.user || "Pixabay creator"} on Pixabay`;
    return {
      provider: "pixabay",
      id: String(hit.id ?? ""),
      kind: "image",
      title,
      description: String(hit.tags || ""),
      tags: String(hit.tags || "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 10),
      creator: String(hit.user || ""),
      creatorUrl: hit.user_id ? `https://pixabay.com/users/${hit.user_id}/` : "",
      sourcePageUrl: String(hit.pageURL || ""),
      thumbnailUrl: String(hit.previewURL || hit.webformatURL || ""),
      previewUrl: String(hit.webformatURL || hit.previewURL || ""),
      license,
      width: Number(hit.imageWidth) || 0,
      height: Number(hit.imageHeight) || 0,
      durationMs: 0,
      format: extFromUrl(String(hit.largeImageURL || hit.webformatURL || "")) || "jpg",
      variants,
      importNote: "",
    };
  });
  const total = Number(json?.totalHits) || results.length;
  return {
    results,
    total,
    hasMore: page * perPage < total,
    notice: "",
  };
}

async function pixabaySearchVideos(
  query: string,
  apiKey: string,
  page: number,
  perPage: number,
): Promise<SearchOutput> {
  const params = new URLSearchParams({
    key: apiKey,
    q: query,
    page: String(page),
    per_page: String(Math.min(200, Math.max(3, perPage))),
    video_type: "all",
    safesearch: "true",
    order: "popular",
  });
  const json = await fetchJson(`https://pixabay.com/api/videos/?${params.toString()}`);
  const raw = Array.isArray(json?.hits) ? json.hits : [];
  const results: AssetResult[] = raw.map((hit: any) => {
    const videoMap = hit.videos && typeof hit.videos === "object" ? hit.videos : {};
    const order = ["large", "medium", "small", "tiny"];
    const variants: Variant[] = [];
    for (const key of order) {
      const entry = videoMap[key];
      if (!entry || typeof entry.url !== "string" || !entry.url) continue;
      variants.push({
        label: `${key} · ${entry.width || "?"}×${entry.height || "?"}`,
        url: entry.url,
        width: Number(entry.width) || 0,
        height: Number(entry.height) || 0,
        fps: 0,
        mime: extFromUrl(entry.url) === "webm" ? "video/webm" : "video/mp4",
        fileSizeBytes: Number(entry.size) || 0,
      });
    }
    const previewVariant = pickPreviewVariant(variants);
    // Pixabay now exposes a dedicated still per variant (`videos.<size>.thumbnail`)
    // and no longer returns top-level `picture_id`. Prefer the smallest variant's
    // still for fast card loading; keep the old Vimeo picture_id as fallback.
    let thumbnailUrl = "";
    for (const key of ["tiny", "small", "medium", "large"]) {
      const entry = videoMap[key];
      if (entry && typeof entry.thumbnail === "string" && entry.thumbnail) {
        thumbnailUrl = entry.thumbnail;
        break;
      }
    }
    if (!thumbnailUrl && hit.picture_id) {
      thumbnailUrl = `https://i.vimeocdn.com/video/${hit.picture_id}_640x360.jpg`;
    }
    const sourceVariant = variants[0];
    const license = pixabayLicense();
    license.attributionText = `"${String(hit.tags || `Pixabay video ${hit.id}`)}" by ${hit.user || "Pixabay creator"} on Pixabay`;
    return {
      provider: "pixabay",
      id: String(hit.id ?? ""),
      kind: "video",
      title: String(hit.tags || `Pixabay 视频 ${hit.id}`),
      description: "",
      tags: String(hit.tags || "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 10),
      creator: String(hit.user || ""),
      creatorUrl: hit.user_id ? `https://pixabay.com/users/${hit.user_id}/` : "",
      sourcePageUrl: String(hit.pageURL || ""),
      thumbnailUrl,
      previewUrl: previewVariant?.url || "",
      license,
      width: Number(sourceVariant?.width) || 0,
      height: Number(sourceVariant?.height) || 0,
      durationMs: (Number(hit.duration) || 0) * 1000,
      format:
        extFromUrl(previewVariant?.url || sourceVariant?.url || "") || "mp4",
      variants,
      importNote: "",
    };
  });
  const total = Number(json?.totalHits) || results.length;
  return {
    results,
    total,
    hasMore: page * perPage < total,
    notice: "",
  };
}

async function searchPixabay(
  query: string,
  apiKey: string,
  kind: string,
  page: number,
  perPage: number,
  color?: string,
): Promise<SearchOutput> {
  if (kind === "image") return pixabaySearchImages(query, apiKey, page, perPage, color);
  if (kind === "video") return pixabaySearchVideos(query, apiKey, page, perPage);
  if (kind === "all") {
    const each = Math.max(3, Math.ceil(perPage / 2));
    const [images, videos] = await Promise.all([
      pixabaySearchImages(query, apiKey, page, each, color),
      pixabaySearchVideos(query, apiKey, page, each),
    ]);
    const merged: AssetResult[] = [];
    const max = Math.max(images.results.length, videos.results.length);
    for (let i = 0; i < max; i += 1) {
      if (images.results[i]) merged.push(images.results[i]!);
      if (videos.results[i]) merged.push(videos.results[i]!);
    }
    return {
      results: merged,
      total: images.total + videos.total,
      hasMore: images.hasMore || videos.hasMore,
      notice: "",
    };
  }
  return { results: [], total: 0, hasMore: false, notice: "Pixabay 仅支持图片和视频检索" };
}

async function searchFreesound(
  query: string,
  apiKey: string,
  commercialOnly: boolean,
  page: number,
  perPage: number,
): Promise<SearchOutput> {
  const params = new URLSearchParams({
    query,
    token: apiKey,
    page: String(page),
    page_size: String(Math.min(150, Math.max(5, perPage))),
    sort: "score",
    fields:
      "id,name,description,tags,license,username,duration,filesize,bitrate,samplerate,channels,previews,images,url,avg_rating,num_downloads",
  });
  const json = await fetchJson(`https://freesound.org/apiv2/search/?${params.toString()}`);
  const raw = Array.isArray(json?.results) ? json.results : [];
  let results: AssetResult[] = raw
    .map((sound: any) => {
      const previews = sound.previews && typeof sound.previews === "object" ? sound.previews : {};
      const previewUrl = String(
        previews["preview-hq-mp3"] ||
          previews["preview-lq-mp3"] ||
          previews["preview-hq-ogg"] ||
          previews["preview-lq-ogg"] ||
          "",
      );
      const username = String(sound.username || "");
      const license = freesoundLicense(String(sound.license || ""));
      license.attributionText = `"${sound.name || "Freesound sound"}" by ${username || "Freesound creator"} is licensed under ${license.name}. ${license.url}`;
      const durationMs = Math.round((Number(sound.duration) || 0) * 1000);
      const format = previewUrl.toLowerCase().endsWith(".ogg") ? "ogg" : "mp3";
      return {
        provider: "freesound",
        id: String(sound.id ?? ""),
        kind: "audio",
        title: String(sound.name || `Freesound ${sound.id}`),
        description: String(sound.description || "").replace(/\s+/g, " ").slice(0, 240),
        tags: cleanTags(sound.tags),
        creator: username,
        creatorUrl: username ? `https://freesound.org/people/${encodeURIComponent(username)}/` : "",
        sourcePageUrl: `https://freesound.org/people/${encodeURIComponent(username)}/sounds/${sound.id}/`,
        thumbnailUrl: "",
        previewUrl,
        license,
        width: 0,
        height: 0,
        durationMs,
        format,
        variants: previewUrl
          ? [
              {
                label: `高音质预览 ${format.toUpperCase()}`,
                url: previewUrl,
                width: 0,
                height: 0,
                fps: 0,
                mime: mimeFromFormat(format, "audio"),
                fileSizeBytes: 0,
              },
            ]
          : [],
        importNote: "Freesound 原始文件需 OAuth2 登录；这里导入高音质预览 MP3，请遵守署名/非商用等许可条款。",
      };
    })
    .filter((item: AssetResult) => item.variants[0]?.url);
  if (commercialOnly) results = results.filter((item) => item.license.commercialUse);
  const total = Number(json?.count) || results.length;
  return {
    results,
    total,
    hasMore: Boolean(json?.next) || page * perPage < total,
    notice: "Freesound 导入的是高音质预览文件（原始文件下载需要 OAuth2）。",
  };
}

function iconLicense(meta: any): LicenseInfo {
  const license = meta?.license || {};
  const spdx = String(license.spdx || "");
  const title = String(license.title || spdx || "Open Source");
  const text = `${spdx} ${title}`.toLowerCase();
  const nc = text.includes("nc") || text.includes("noncommercial");
  const nd = text.includes("-nd") || text.includes("noderiv");
  const attribution = text.includes("by") && !text.includes("cc0");
  const shareAlike =
    text.includes("-sa") || text.includes("share") || text.includes("gpl") || text.includes("cc-by-sa");
  return {
    id: spdx || title,
    name: title,
    url: String(license.url || ""),
    attributionRequired: attribution,
    commercialUse: !nc,
    derivatives: !nd,
    shareAlike,
    attributionText: `${meta?.name || "Icon set"} by ${meta?.author?.name || "Iconify contributor"} (${title})`,
  };
}

async function searchIconify(
  query: string,
  page: number,
  perPage: number,
  getCollection: (prefix: string) => Promise<any>,
): Promise<SearchOutput> {
  const params = new URLSearchParams({
    query,
    limit: String(Math.min(perPage, 60)),
    start: String((page - 1) * Math.min(perPage, 60)),
  });
  const json = await fetchJson(`https://api.iconify.design/search?${params.toString()}`);
  const icons: string[] = Array.isArray(json?.icons)
    ? json.icons.filter((icon: unknown): icon is string => typeof icon === "string")
    : [];
  const prefixes = [...new Set(icons.map((icon) => icon.split(":")[0] || ""))].filter(Boolean);
  const metaByPrefix = new Map<string, any>();
  await Promise.all(
    prefixes.map(async (prefix) => {
      try {
        metaByPrefix.set(prefix, await getCollection(prefix));
      } catch {
        metaByPrefix.set(prefix, null);
      }
    }),
  );
  const results: AssetResult[] = [];
  for (const fullId of icons) {
    const [prefix, name] = fullId.split(":");
    if (!prefix || !name) continue;
    const meta = metaByPrefix.get(prefix);
    const license = iconLicense(meta);
    const svgUrl = `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`;
    results.push({
      provider: "iconify",
      id: fullId,
      kind: "icon",
      title: `${name.replace(/-/g, " ")} · ${meta?.name || prefix}`,
      description: "",
      tags: [prefix, ...(Array.isArray(meta?.tags) ? meta.tags.slice(0, 4) : [])],
      creator: String(meta?.author?.name || ""),
      creatorUrl: String(meta?.author?.url || ""),
      sourcePageUrl: `https://icon-sets.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}/`,
      thumbnailUrl: svgUrl,
      previewUrl: svgUrl,
      license,
      width: Number(meta?.width) || 24,
      height: Number(meta?.height) || 24,
      durationMs: 0,
      format: "svg",
      variants: [
        {
          label: "SVG",
          url: svgUrl,
          width: Number(meta?.width) || 24,
          height: Number(meta?.height) || 24,
          fps: 0,
          mime: "image/svg+xml",
          fileSizeBytes: 0,
        },
      ],
      importNote: "导入为 SVG 矢量素材，请保留图标集许可信息。",
    });
  }
  const total = Number(json?.total) || results.length;
  const start = Math.max(0, (page - 1) * Math.min(perPage, 60));
  return {
    results,
    total,
    hasMore: total > start + results.length || (total === 0 && results.length >= perPage),
    notice: "",
  };
}

function interleave(a: AssetResult[], b: AssetResult[]): AssetResult[] {
  const out: AssetResult[] = [];
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i += 1) {
    if (a[i]) out.push(a[i]!);
    if (b[i]) out.push(b[i]!);
  }
  return out;
}

function safeImportName(input: {
  provider: string;
  sourceId: string;
  title: string;
  kind: string;
  format: string;
  mime: string;
  licenseTag?: string;
}): string {
  const ext =
    input.kind === "icon"
      ? "svg"
      : input.format || extFromUrl(input.title) || (input.kind === "audio" ? "mp3" : input.kind === "video" ? "mp4" : "jpg");
  const rawBase =
    (input.title || `${input.provider}-${input.sourceId}`)
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || `${input.provider}-${input.sourceId}`;
  const extSuffix = `.${ext}`;
  const baseWithoutExt = rawBase.toLowerCase().endsWith(extSuffix.toLowerCase())
    ? rawBase.slice(0, -extSuffix.length).trim()
    : rawBase;
  const stem = baseWithoutExt.slice(0, 56).trim() || `${input.provider}-${input.sourceId}`;
  const tag = (input.licenseTag || "").trim();
  const labeled = tag && !stem.includes(tag) ? `${stem} ${tag}` : stem;
  return `${labeled}${extSuffix}`;
}

type CachedFile = {
  path: string;
  fileName: string;
  contentSha256: string;
  size: number;
  mime: string;
  ext: string;
  cacheHit: boolean;
};

export class ResourceLibraryService extends TypertRemoteService {
  static inject = ["project", "assets", "storageDomain", "typert"];
  private readonly host: Context;
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;
  private readonly collectionCache = new Map<string, Promise<any>>();
  private readonly pendingDownloads = new Map<string, Promise<CachedFile>>();

  constructor(host: Context) {
    super(host, "resourceLibrary");
    this.host = host;
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.assets) {
      throw new Error("ResourceLibrary requires assets access");
    }
    if (!hostCtx.project) {
      throw new Error("ResourceLibrary requires project access");
    }
    this.assets = hostCtx.assets;
    this.project = hostCtx.project;
  }

  private storageTail: Promise<void> = Promise.resolve();

  private withDb<T>(operation: (db: any) => Promise<T> | T): Promise<T> {
    // storageDomain.open() rejects a second concurrent open of the same domain
    // ("domain ... is already open"), and multi-provider search / parallel
    // imports call remote methods concurrently. Serialize every open/close.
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

  private normalizeConfig(raw: unknown): { id: ProviderId; enabled: boolean; apiKey: string }[] {
    const saved =
      raw && typeof raw === "object" && Array.isArray((raw as any).providers)
        ? ((raw as any).providers as { id?: unknown; enabled?: unknown; apiKey?: unknown }[])
        : [];
    const byId = new Map(saved.map((entry) => [String(entry.id ?? ""), entry]));
    return PROVIDERS.map((provider) => {
      const entry = byId.get(provider.id);
      const defaults = DEFAULT_PROVIDER_CONFIG[provider.id];
      return {
        id: provider.id,
        enabled: typeof entry?.enabled === "boolean" ? entry.enabled : defaults.enabled,
        apiKey: typeof entry?.apiKey === "string" ? entry.apiKey : defaults.apiKey,
      };
    });
  }

  private async readConfig(): Promise<{ id: ProviderId; enabled: boolean; apiKey: string }[]> {
    const row = await this.withDb((db) => db.table("settings").get("global"));
    return this.normalizeConfig(row);
  }

  private async keyFor(id: ProviderId, override?: string): Promise<string> {
    const provider = PROVIDERS.find((item) => item.id === id);
    if (!provider) throw new Error("未知的素材提供商");
    const candidate = (override ?? "").trim();
    if (candidate) return candidate;
    const config = await this.readConfig();
    const key = config.find((item) => item.id === id)?.apiKey?.trim() ?? "";
    if (provider.requiresKey && !key) {
      throw new Error(`请先在「提供商设置」中填写 ${provider.name} API Key`);
    }
    return key;
  }

  private async currentProjectId(): Promise<string> {
    const hostCtx = this.host as PluginHostContext;
    if (hostCtx.projectId) return hostCtx.projectId;
    const snapshot = await this.project.read();
    return snapshot.project.projectId;
  }

  private async assetExists(assetId: string): Promise<boolean> {
    try {
      const snapshot = await this.project.read();
      return Boolean((snapshot.project as any).assets?.[assetId]);
    } catch {
      return false;
    }
  }

  private async ensureCached(input: {
    provider: string;
    sourceId: string;
    url: string;
    title: string;
    kind: string;
    format: string;
    mime: string;
  }): Promise<CachedFile> {
    const key = cacheKeyFor(input.provider, input.sourceId, input.url);
    const pending = this.pendingDownloads.get(key);
    if (pending) return pending;
    const work = this.downloadToCache(key, input).finally(() => {
      this.pendingDownloads.delete(key);
    });
    this.pendingDownloads.set(key, work);
    return work;
  }

  private async downloadToCache(
    key: string,
    input: {
      provider: string;
      sourceId: string;
      url: string;
      title: string;
      kind: string;
      format: string;
      mime: string;
    },
  ): Promise<CachedFile> {
    const dir = cacheDirectory();
    await mkdir(dir, { recursive: true });
    const existing = await this.withDb((db) => db.table("cache").get(key));
    if (existing?.fileName) {
      const existingPath = join(dir, existing.fileName);
      try {
        const info = await stat(existingPath);
        if (info.isFile() && info.size > 0) {
          return {
            path: existingPath,
            fileName: existing.fileName,
            contentSha256: existing.contentSha256,
            size: info.size,
            mime: existing.mime || input.mime,
            ext: extname(existing.fileName).slice(1) || "bin",
            cacheHit: true,
          };
        }
      } catch {
        // stale cache row; fall through and re-download
      }
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 300000);
    const tmpPath = join(dir, `download-${randomUUID()}.part`);
    try {
      let response: Response;
      try {
        response = await fetch(input.url, {
          method: "GET",
          headers: { "User-Agent": USER_AGENT, Accept: "*/*" },
          redirect: "follow",
          signal: controller.signal,
        });
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          throw new Error("素材下载超时，请检查网络后重试");
        }
        throw error;
      }
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error(`素材下载被拒绝（HTTP ${response.status}）`);
        }
        throw new Error(`素材下载失败（HTTP ${response.status}）`);
      }
      if (!response.body) throw new Error("素材下载响应为空");
      const contentType = response.headers.get("content-type") || "";
      const mime =
        input.mime ||
        contentType.split(";")[0]?.trim() ||
        "application/octet-stream";
      const ext = cacheExtension(
        input.url,
        input.format || "",
        input.kind,
        contentType,
        input.provider,
      );
      const hash = createHash("sha256");
      const hasher = new Transform({
        transform(chunk, _encoding, callback) {
          hash.update(chunk);
          callback(null, chunk);
        },
      });
      await pipeline(
        Readable.fromWeb(response.body as any),
        hasher,
        createWriteStream(tmpPath),
      );
      const digest = hash.digest("hex");
      const fileName = `${digest}.${ext}`;
      const finalPath = join(dir, fileName);
      try {
        await stat(finalPath);
        await unlink(tmpPath).catch(() => {});
      } catch {
        await rename(tmpPath, finalPath);
      }
      const info = await stat(finalPath);
      const now = new Date().toISOString();
      await this.withDb((db) =>
        db.table("cache").put(key, {
          key,
          contentSha256: digest,
          fileName,
          size: info.size,
          mime,
          provider: input.provider,
          sourceId: input.sourceId,
          sourceUrl: input.url,
          title: input.title,
          updatedAt: now,
        }),
      );
      await writeFile(
        join(dir, `${digest}.json`),
        JSON.stringify(
          {
            contentSha256: digest,
            mime,
            provider: input.provider,
            sourceId: input.sourceId,
            sourceUrl: input.url,
            title: input.title,
            cachedAt: now,
          },
          null,
          2,
        ),
        "utf8",
      ).catch(() => {});
      return {
        path: finalPath,
        fileName,
        contentSha256: digest,
        size: info.size,
        mime,
        ext,
        cacheHit: false,
      };
    } catch (error) {
      await unlink(tmpPath).catch(() => {});
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private async cacheStats(): Promise<{
    dir: string;
    fileCount: number;
    totalBytes: number;
  }> {
    const dir = cacheDirectory();
    await mkdir(dir, { recursive: true });
    let fileCount = 0;
    let totalBytes = 0;
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        if (entry.name.endsWith(".json") || entry.name.endsWith(".part")) continue;
        fileCount += 1;
        try {
          totalBytes += (await stat(join(dir, entry.name))).size;
        } catch {
          // ignore disappeared cache file
        }
      }
    } catch {
      // ignore unreadable cache directory
    }
    return { dir, fileCount, totalBytes };
  }

  @Remote async getCacheInfo(): Promise<{
    dir: string;
    fileCount: number;
    totalBytes: number;
  }> {
    return this.cacheStats();
  }

  @Remote async clearCache(): Promise<{
    dir: string;
    fileCount: number;
    totalBytes: number;
  }> {
    const dir = cacheDirectory();
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    await this.withDb(async (db) => {
      for (const [key] of db.table("cache").entries()) {
        await db.table("cache").delete(key);
      }
    });
    return this.cacheStats();
  }

  @Remote async listImports(): Promise<{
    projectId: string;
    imports: {
      assetId: string;
      provider: string;
      sourceId: string;
      kind: string;
      title: string;
      creator: string;
      creatorUrl: string;
      sourcePageUrl: string;
      thumbnailUrl: string;
      previewUrl: string;
      licenseId: string;
      licenseName: string;
      licenseUrl: string;
      attributionRequired: boolean;
      commercialUse: boolean;
      derivatives: boolean;
      shareAlike: boolean;
      attributionText: string;
      variantLabel: string;
      mime: string;
      importedAt: string;
    }[];
  }> {
    const projectId = await this.currentProjectId();
    const rows = await this.withDb(async (db) => {
      const result: any[] = [];
      for (const [, row] of db.table("imports").entries()) {
        if (!row || row.projectId !== projectId || !row.assetId) continue;
        result.push(row);
      }
      return result;
    });
    rows.sort((a, b) =>
      String(b.importedAt || "").localeCompare(String(a.importedAt || "")),
    );
    return {
      projectId,
      imports: rows.slice(0, 200).map((row) => ({
        assetId: String(row.assetId || ""),
        provider: String(row.provider || ""),
        sourceId: String(row.sourceId || ""),
        kind: String(row.kind || "image"),
        title: String(row.title || "未命名素材"),
        creator: String(row.creator || ""),
        creatorUrl: String(row.creatorUrl || ""),
        sourcePageUrl: String(row.sourcePageUrl || ""),
        thumbnailUrl: String(row.thumbnailUrl || ""),
        previewUrl: String(row.previewUrl || ""),
        licenseId: String(row.licenseId || ""),
        licenseName: String(row.licenseName || ""),
        licenseUrl: String(row.licenseUrl || ""),
        attributionRequired: Boolean(row.attributionRequired),
        commercialUse: row.commercialUse !== false,
        derivatives: row.derivatives !== false,
        shareAlike: Boolean(row.shareAlike),
        attributionText: String(row.attributionText || ""),
        variantLabel: String(row.variantLabel || ""),
        mime: String(row.mime || ""),
        importedAt: String(row.importedAt || ""),
      })),
    };
  }

  private async getCollection(prefix: string): Promise<any> {
    const cached = this.collectionCache.get(prefix);
    if (cached) return cached;
    const promise = fetchJson(
      `https://api.iconify.design/collections?prefix=${encodeURIComponent(prefix)}`,
    )
      .then((json) => json?.[prefix] ?? null)
      .catch((error) => {
        this.collectionCache.delete(prefix);
        throw error;
      });
    this.collectionCache.set(prefix, promise);
    return promise;
  }

  private filterOutput(
    output: SearchOutput,
    orientation: string,
    duration: string,
  ): SearchOutput {
    const wantedOrientation = ["landscape", "portrait", "square"].includes(orientation)
      ? orientation
      : "";
    const wantedDuration = ["short", "medium", "long"].includes(duration)
      ? duration
      : "";
    if (!wantedOrientation && !wantedDuration) return output;
    const results = output.results.filter((item) => {
      if (
        wantedOrientation &&
        (item.kind === "image" || item.kind === "video") &&
        item.width > 0 &&
        item.height > 0
      ) {
        const ratio = item.width / item.height;
        if (wantedOrientation === "landscape" && ratio < 1.08) return false;
        if (wantedOrientation === "portrait" && ratio > 0.92) return false;
        if (
          wantedOrientation === "square" &&
          (ratio < 0.92 || ratio > 1.08)
        )
          return false;
      }
      if (
        wantedDuration &&
        (item.kind === "audio" || item.kind === "video") &&
        item.durationMs > 0
      ) {
        if (wantedDuration === "short" && item.durationMs > 15000) return false;
        if (
          wantedDuration === "medium" &&
          (item.durationMs < 15000 || item.durationMs > 60000)
        )
          return false;
        if (wantedDuration === "long" && item.durationMs < 60000) return false;
      }
      return true;
    });
    return { ...output, results };
  }

  private async runSearch(input: {
    providerId: string;
    query: string;
    kind: string;
    commercialOnly: boolean;
    page: number;
    perPage: number;
    orientation?: string;
    duration?: string;
    color?: string;
  }): Promise<SearchOutput> {
    const provider = PROVIDERS.find((item) => item.id === input.providerId);
    if (!provider) throw new Error("未知的素材提供商");
    const query = input.query.trim();
    if (!query) throw new Error("请输入搜索关键词");
    const page = Math.max(1, Math.round(input.page));
    const perPage = Math.max(6, Math.min(48, Math.round(input.perPage)));
    const kind = ["image", "video", "audio", "icon"].includes(input.kind)
      ? input.kind
      : "all";
    const apiKey = await this.keyFor(provider.id);

    let output: SearchOutput;
    switch (provider.id) {
      case "openverse":
        if (kind === "all") {
          const each = Math.max(4, Math.ceil(perPage / 2));
          const [images, audio] = await Promise.all([
            searchOpenverse(query, "image", input.commercialOnly, page, each),
            searchOpenverse(query, "audio", input.commercialOnly, page, each),
          ]);
          output = {
            results: interleave(images.results, audio.results),
            total: images.total + audio.total,
            hasMore: images.hasMore || audio.hasMore,
            notice: "",
          };
        } else {
          output = await searchOpenverse(
            query,
            kind,
            input.commercialOnly,
            page,
            perPage,
          );
        }
        break;
      case "pexels":
        output = await searchPexels(query, apiKey, kind, page, perPage, input.color);
        break;
      case "pixabay":
        output = await searchPixabay(query, apiKey, kind, page, perPage, input.color);
        break;
      case "unsplash":
        output = await searchUnsplash(query, apiKey, kind, page, perPage, input.color);
        break;
      case "freesound":
        if (kind !== "all" && kind !== "audio") {
          output = {
            results: [],
            total: 0,
            hasMore: false,
            notice: "Freesound 仅支持音频检索",
          };
        } else {
          output = await searchFreesound(
            query,
            apiKey,
            input.commercialOnly,
            page,
            perPage,
          );
        }
        break;
      case "iconify":
        if (kind !== "all" && kind !== "icon") {
          output = {
            results: [],
            total: 0,
            hasMore: false,
            notice: "Iconify 仅支持图标检索",
          };
        } else {
          output = await searchIconify(query, page, perPage, (prefix) =>
            this.getCollection(prefix),
          );
        }
        break;
      default:
        throw new Error("未知的素材提供商");
    }
    return this.filterOutput(
      output,
      input.orientation ?? "",
      input.duration ?? "",
    );
  }

  @Remote async getSettings(): Promise<{
    providers: {
      id: string;
      name: string;
      description: string;
      requiresKey: boolean;
      kinds: string[];
      keyUrl: string;
      docsUrl: string;
      accent: string;
      keyPlaceholder: string;
      enabled: boolean;
      apiKey: string;
    }[];
  }> {
    const config = await this.readConfig();
    return {
      providers: PROVIDERS.map((provider) => {
        const entry = config.find((item) => item.id === provider.id);
        return {
          id: provider.id,
          name: provider.name,
          description: provider.description,
          requiresKey: provider.requiresKey,
          kinds: [...provider.kinds],
          keyUrl: provider.keyUrl,
          docsUrl: provider.docsUrl,
          accent: provider.accent,
          keyPlaceholder: provider.keyPlaceholder,
          enabled: entry?.enabled ?? false,
          apiKey: entry?.apiKey ?? "",
        };
      }),
    };
  }

  @Remote async saveSettings(input: {
    providers: { id: string; enabled: boolean; apiKey: string }[];
  }): Promise<{ savedAt: string }> {
    const normalized = PROVIDERS.map((provider) => {
      const incoming = input.providers.find((item) => item.id === provider.id);
      const defaults = DEFAULT_PROVIDER_CONFIG[provider.id];
      return {
        id: provider.id,
        enabled:
          typeof incoming?.enabled === "boolean" ? incoming.enabled : defaults.enabled,
        apiKey:
          typeof incoming?.apiKey === "string"
            ? incoming.apiKey.trim()
            : defaults.apiKey,
      };
    });
    await this.withDb((db) =>
      db.table("settings").put("global", { providers: normalized }),
    );
    return { savedAt: new Date().toISOString() };
  }

  @Remote async testProvider(input: {
    id: string;
    apiKey?: string;
  }): Promise<{ ok: boolean; message: string; latencyMs: number }> {
    const provider = PROVIDERS.find((item) => item.id === input.id);
    if (!provider) return { ok: false, message: "未知的素材提供商", latencyMs: 0 };
    const started = Date.now();
    try {
      const apiKey = await this.keyFor(provider.id, input.apiKey);
      if (provider.id === "openverse") {
        await fetchJson("https://api.openverse.org/v1/images/?q=cat&page_size=1");
      } else if (provider.id === "pexels") {
        await fetchJson("https://api.pexels.com/v1/search?query=nature&per_page=1", {
          Authorization: apiKey,
        });
      } else if (provider.id === "pixabay") {
        await fetchJson(
          `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=nature&per_page=3`,
        );
      } else if (provider.id === "unsplash") {
        await fetchJson("https://api.unsplash.com/photos?per_page=1", {
          Authorization: `Client-ID ${apiKey}`,
          "Accept-Version": "v1",
        });
      } else if (provider.id === "freesound") {
        await fetchJson(
          `https://freesound.org/apiv2/search/?query=cat&page_size=1&fields=id,name&token=${encodeURIComponent(apiKey)}`,
        );
      } else if (provider.id === "iconify") {
        await fetchJson("https://api.iconify.design/search?query=home&limit=1");
      }
      return {
        ok: true,
        message: "连接成功，密钥可用",
        latencyMs: Math.max(0, Date.now() - started),
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        latencyMs: Math.max(0, Date.now() - started),
      };
    }
  }

  @Remote async search(input: {
    providerId: string;
    query: string;
    kind: string;
    commercialOnly: boolean;
    page: number;
    perPage?: number;
    orientation?: string;
    duration?: string;
    color?: string;
  }): Promise<{
    providerId: string;
    page: number;
    hasMore: boolean;
    total: number;
    notice: string;
    results: {
      provider: string;
      id: string;
      kind: string;
      title: string;
      description: string;
      tags: string[];
      creator: string;
      creatorUrl: string;
      sourcePageUrl: string;
      thumbnailUrl: string;
      previewUrl: string;
      license: {
        id: string;
        name: string;
        url: string;
        attributionRequired: boolean;
        commercialUse: boolean;
        derivatives: boolean;
        shareAlike: boolean;
        attributionText: string;
      };
      width: number;
      height: number;
      durationMs: number;
      format: string;
      variants: {
        label: string;
        url: string;
        width: number;
        height: number;
        fps: number;
        mime: string;
        fileSizeBytes: number;
      }[];
      importNote: string;
    }[];
  }> {
    const page = Math.max(1, Math.round(input.page));
    const perPage = Math.max(6, Math.min(48, Math.round(input.perPage ?? 24)));
    const output = await this.runSearch({
      providerId: input.providerId,
      query: input.query,
      kind: input.kind,
      commercialOnly: input.commercialOnly,
      page,
      perPage,
      orientation: input.orientation,
      duration: input.duration,
      color: input.color,
    });
    return {
      providerId: input.providerId,
      page,
      hasMore: output.hasMore,
      total: output.total,
      notice: output.notice,
      results: output.results,
    };
  }

  private async upsertMarkersInProject(
    entries: { assetId: string; license: LicenseMetaInput }[],
  ): Promise<number> {
    if (entries.length === 0) return 0;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const snapshot = await this.project.read();
      let synced = 0;
      try {
        await this.project.update(
          { expectedRevision: snapshot.revision },
          (draft: MemoryProjectModel) => {
            const timeline =
              draft.timelines[draft.state.timelineId] ?? Object.values(draft.timelines)[0];
            if (!timeline) return;
            if (!Array.isArray(timeline.markers)) {
              timeline.markers = [];
            }
            type TimelineMarkerModel = MemoryProjectModel["timelines"][string]["markers"][number];
            type FrameUnit = TimelineMarkerModel["startFrame"];
            const zeroFrame = 0 as FrameUnit;

            for (const entry of entries) {
              if (!draft.assets[entry.assetId]) continue;
              const markerId = `resource-license:${entry.assetId}`;
              const nextMarker: TimelineMarkerModel = {
                id: markerId,
                startFrame: zeroFrame,
                durationFrames: zeroFrame,
                color: licenseMarkerColor(entry.license),
                name: "版权与署名",
                note: formatAssetLicenseNote(entry.license),
                target: { kind: "asset", assetId: entry.assetId },
              };
              const idx = timeline.markers.findIndex((m) => m.id === markerId);
              if (idx >= 0) {
                timeline.markers[idx] = nextMarker;
              } else {
                timeline.markers.push(nextMarker);
              }
              synced += 1;
            }
          },
        );
        return synced;
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        const name = (error as { name?: string } | null)?.name;
        if (
          (code === "project-conflict" || name === "PluginProjectConflictError") &&
          attempt < 3
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new Error("写入素材版权标记时工程发生并发冲突，请重试");
  }

  private async upsertLicenseMarker(assetId: string, license: LicenseMetaInput): Promise<void> {
    await this.upsertMarkersInProject([{ assetId, license }]);
  }

  @Remote async syncLicenseMarkers(): Promise<{ synced: number }> {
    const projectId = await this.currentProjectId();
    const rows = await this.withDb((db) =>
      [...(db.table("imports").entries() as Iterable<[string, z.infer<typeof importRecordSchema>]>)]
        .map(([, row]) => row)
        .filter((row) => row.projectId === projectId && Boolean(row.assetId)),
    );
    const deduped = new Map<string, z.infer<typeof importRecordSchema>>();
    for (const row of rows) {
      if (!row.assetId) continue;
      const prev = deduped.get(row.assetId);
      if (!prev || row.importedAt >= prev.importedAt) {
        deduped.set(row.assetId, row);
      }
    }
    const synced = await this.upsertMarkersInProject(
      [...deduped.values()].map((row) => ({
        assetId: row.assetId!,
        license: row,
      })),
    );
    return { synced };
  }

  @Remote async importAsset(input: {
    provider: string;
    sourceId: string;
    kind: string;
    title: string;
    creator: string;
    creatorUrl: string;
    sourcePageUrl: string;
    thumbnailUrl: string;
    previewUrl?: string;
    url: string;
    variantLabel: string;
    mime: string;
    format: string;
    licenseId: string;
    licenseName: string;
    licenseUrl: string;
    attributionRequired: boolean;
    commercialUse: boolean;
    derivatives: boolean;
    shareAlike: boolean;
    attributionText: string;
  }): Promise<{
    assetId: string;
    reused: boolean;
    cacheHit: boolean;
  }> {
    const url = input.url.trim();
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      throw new Error("素材地址格式无效");
    }
    if (parsedUrl.protocol !== "https:") {
      throw new Error("仅支持 HTTPS 素材地址");
    }
    if (input.provider === "iconify" && parsedUrl.hostname !== "api.iconify.design") {
      throw new Error("图标地址不在 Iconify 允许的域名内");
    }
    const projectId = await this.currentProjectId();
    const cacheKey = cacheKeyFor(input.provider, input.sourceId, url);
    const dedupeKey = `${projectId}:${cacheKey}`;
    const previous = await this.withDb((db) =>
      db.table("imports").get(dedupeKey),
    );
    if (previous?.assetId && (await this.assetExists(previous.assetId))) {
      await this.upsertLicenseMarker(previous.assetId, input);
      return { assetId: previous.assetId, reused: true, cacheHit: true };
    }
    if (input.provider === "unsplash") {
      try {
        const apiKey = await this.keyFor("unsplash");
        const detail = await fetchJson(
          `https://api.unsplash.com/photos/${encodeURIComponent(input.sourceId)}`,
          {
            Authorization: `Client-ID ${apiKey}`,
            "Accept-Version": "v1",
          },
        );
        const trackUrl = String(detail?.links?.download_location || "");
        if (trackUrl) {
          await fetchJson(trackUrl, {
            Authorization: `Client-ID ${apiKey}`,
            "Accept-Version": "v1",
          });
        }
      } catch {
        // Best-effort download tracking per Unsplash API guidelines.
      }
    }
    const cached = await this.ensureCached({
      provider: input.provider,
      sourceId: input.sourceId,
      url,
      title: input.title,
      kind: input.kind,
      format: input.format,
      mime: input.mime,
    });
    if (input.provider === "iconify") {
      const svg = await readFile(cached.path, "utf8");
      if (!svg.includes("<svg")) throw new Error("图标内容不是有效 SVG");
    }
    const name = safeImportName({
      provider: input.provider,
      sourceId: input.sourceId,
      title: input.title,
      kind: input.kind,
      format: cached.ext,
      mime: cached.mime,
      licenseTag: licenseBadgeTag(input),
    });
    const imported =
      input.provider === "iconify"
        ? await this.assets.import({
            source: { type: "file", path: cached.path },
            type: "svg",
            name,
          })
        : await this.assets.import({
            source: { type: "file", path: cached.path },
            name,
            ...(input.kind === "audio" ? { skipTranscription: true } : {}),
          });
    const assetId = imported.assetId;
    await this.withDb((db) =>
      db.table("imports").put(dedupeKey, {
        provider: input.provider,
        sourceId: input.sourceId,
        kind: input.kind,
        title: input.title,
        creator: input.creator,
        creatorUrl: input.creatorUrl,
        sourcePageUrl: input.sourcePageUrl,
        thumbnailUrl: input.thumbnailUrl,
        previewUrl: input.previewUrl || "",
        licenseId: input.licenseId,
        licenseName: input.licenseName,
        licenseUrl: input.licenseUrl,
        attributionRequired: input.attributionRequired,
        commercialUse: input.commercialUse,
        derivatives: input.derivatives,
        shareAlike: input.shareAlike,
        attributionText: input.attributionText,
        variantLabel: input.variantLabel,
        mime: cached.mime,
        importedAt: new Date().toISOString(),
        projectId,
        assetId,
        cacheKey,
      }),
    );
    await this.upsertLicenseMarker(assetId, input);
    return { assetId, reused: false, cacheHit: cached.cacheHit };
  }

  @Remote async insertAtPlayhead(input: {
    assetId?: string;
    timelineId?: string;
    frame: number;
    durationSec?: number;
    provider: string;
    sourceId: string;
    kind: string;
    title: string;
    creator: string;
    creatorUrl: string;
    sourcePageUrl: string;
    thumbnailUrl: string;
    previewUrl?: string;
    url: string;
    variantLabel: string;
    mime: string;
    format: string;
    licenseId: string;
    licenseName: string;
    licenseUrl: string;
    attributionRequired: boolean;
    commercialUse: boolean;
    derivatives: boolean;
    shareAlike: boolean;
    attributionText: string;
  }): Promise<{
    assetId: string;
    itemId: string;
    trackId: string;
    startFrame: number;
    durationFrames: number;
    reused: boolean;
    cacheHit: boolean;
  }> {
    let assetId = (input.assetId || "").trim();
    let reused = false;
    let cacheHit = false;
    if (assetId && (await this.assetExists(assetId))) {
      reused = true;
      cacheHit = true;
    } else {
      const imported = await this.importAsset({
        provider: input.provider,
        sourceId: input.sourceId,
        kind: input.kind,
        title: input.title,
        creator: input.creator,
        creatorUrl: input.creatorUrl,
        sourcePageUrl: input.sourcePageUrl,
        thumbnailUrl: input.thumbnailUrl,
        previewUrl: input.previewUrl,
        url: input.url,
        variantLabel: input.variantLabel,
        mime: input.mime,
        format: input.format,
        licenseId: input.licenseId,
        licenseName: input.licenseName,
        licenseUrl: input.licenseUrl,
        attributionRequired: input.attributionRequired,
        commercialUse: input.commercialUse,
        derivatives: input.derivatives,
        shareAlike: input.shareAlike,
        attributionText: input.attributionText,
      });
      assetId = imported.assetId;
      reused = imported.reused;
      cacheHit = imported.cacheHit;
    }

    const snapshot = await this.project.read();
    const fps = Math.max(1, Number(snapshot.project.frameRate) || 30);
    const startFrame = Math.max(0, Math.round(input.frame));
    const itemId = randomUUID();
    let resolvedTrackId = "";
    let resolvedDurationFrames = Math.max(1, Math.round((input.durationSec ?? 5) * fps));

    await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft: MemoryProjectModel) => {
        const targetTimelineId =
          input.timelineId && draft.timelines[input.timelineId]
            ? input.timelineId
            : draft.state.timelineId;
        const timeline =
          draft.timelines[targetTimelineId] ?? Object.values(draft.timelines)[0];
        if (!timeline) throw new Error("当前工程没有可用时间线");
        const asset = draft.assets[assetId];
        if (!asset) throw new Error("导入后的素材未在工程中找到");

        const compWidth = Number(timeline.compositionWidth) || 1920;
        const compHeight = Number(timeline.compositionHeight) || 1080;

        if ((asset.type === "video" || asset.type === "audio") && Number((asset as any).duration) > 0) {
          resolvedDurationFrames = Math.max(
            1,
            Math.round((Number((asset as any).duration) / 1_000_000) * fps),
          );
        }

        const isAudio = asset.type === "audio" || input.kind === "audio";
        const trackList = isAudio ? timeline.audioTracks : timeline.videoTracks;
        const endFrame = startFrame + resolvedDurationFrames;

        const hasOverlap = (track: (typeof trackList)[number]) =>
          track.items.some((id) => {
            const existing = timeline.items[id];
            if (!existing) return false;
            const s = Number(existing.startFrame) || 0;
            const d = Number(existing.durationFrames) || 0;
            return s < endFrame && s + d > startFrame;
          });

        let targetTrack = trackList.find((t) => !t.locked && !hasOverlap(t));
        if (!targetTrack) {
          targetTrack = {
            id: randomUUID(),
            type: isAudio ? "audio" : "video",
            name: isAudio ? "音效/配乐" : "素材轨",
            items: [],
            locked: false,
            muted: false,
            hidden: false,
          } as (typeof trackList)[number];
          trackList.push(targetTrack);
        }
        resolvedTrackId = targetTrack.id;

        type TimelineItem = MemoryProjectModel["timelines"][string]["items"][string];
        type FrameUnit = TimelineItem["startFrame"];
        type MicrosUnit = Extract<TimelineItem, { type: "audio" }>["sourceIn"];
        const startFrameBranded = startFrame as FrameUnit;
        const durationFramesBranded = resolvedDurationFrames as FrameUnit;
        const zeroFrame = 0 as FrameUnit;
        const zeroMicros = 0 as MicrosUnit;

        if (isAudio) {
          timeline.items[itemId] = {
            id: itemId,
            type: "audio",
            assetId,
            startFrame: startFrameBranded,
            durationFrames: durationFramesBranded,
            sourceIn: zeroMicros,
            fadeInDurationFrames: zeroFrame,
            fadeOutDurationFrames: zeroFrame,
            audioPitchMode: "preservePitch",
            volume: { enabled: true, level: 0 },
          };
        } else {
          const srcWidth = Number((asset as any).width) || compWidth;
          const srcHeight = Number((asset as any).height) || compHeight;
          const isIcon = asset.type === "svg" || input.kind === "icon";
          const scale = isIcon
            ? Math.min((compWidth * 0.25) / srcWidth, (compHeight * 0.25) / srcHeight)
            : Math.min(compWidth / srcWidth, compHeight / srcHeight);
          const displayWidth = Math.max(16, Math.round(srcWidth * scale));
          const displayHeight = Math.max(16, Math.round(srcHeight * scale));
          const transform = {
            enabled: true,
            left: Math.round((compWidth - displayWidth) / 2),
            top: Math.round((compHeight - displayHeight) / 2),
            width: displayWidth,
            height: displayHeight,
            rotation: 0,
          };
          const commonPixel = {
            id: itemId,
            assetId,
            startFrame: startFrameBranded,
            durationFrames: durationFramesBranded,
            keepAspectRatio: true,
            crop: { enabled: true, top: 0, right: 0, bottom: 0, left: 0 },
            composite: {
              enabled: true,
              opacity: 1,
              blendingMode: "normal" as const,
              borderRadius: 0,
            },
            fadeInDurationFrames: zeroFrame,
            fadeOutDurationFrames: zeroFrame,
            transform,
          };
          if (asset.type === "video") {
            timeline.items[itemId] = {
              ...commonPixel,
              type: "video",
              sourceIn: zeroMicros,
            };
          } else if (isIcon) {
            timeline.items[itemId] = {
              ...commonPixel,
              type: "svg",
            };
          } else {
            timeline.items[itemId] = {
              ...commonPixel,
              type: "image",
            };
          }
        }
        targetTrack.items.push(itemId);
      },
    );

    return {
      assetId,
      itemId,
      trackId: resolvedTrackId,
      startFrame,
      durationFrames: resolvedDurationFrames,
      reused,
      cacheHit,
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(ResourceLibraryService);
}
