import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["assets", "storageDomain", "typert"];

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
});
const spec = defineDomain({
  name: "chatcut_resource_library",
  version: 1,
  tables: {
    settings: domainTable(settingsSchema),
    imports: domainTable(importRecordSchema),
  },
});

type ProviderKind = "image" | "video" | "audio" | "icon";
type ProviderId = "openverse" | "pexels" | "pixabay" | "freesound" | "iconify";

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
    keyUrl: "https://api.openverse.org/",
    docsUrl: "https://docs.openverse.org/",
    accent: "#f97316",
    keyPlaceholder: "",
  },
  {
    id: "pexels",
    name: "Pexels",
    description: "高质量免费商用照片与视频",
    requiresKey: true,
    kinds: ["image", "video"],
    keyUrl: "https://www.pexels.com/api/",
    docsUrl: "https://www.pexels.com/api/documentation/",
    accent: "#10b981",
    keyPlaceholder: "Pexels API Key",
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
    if (!response.ok) {
      let detail = "";
      try {
        detail = (await response.text()).replace(/\s+/g, " ").slice(0, 220);
      } catch {
        // ignore body read failure
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error(`API Key 无效或无权限（HTTP ${response.status}）`);
      }
      if (response.status === 429) {
        throw new Error("请求过于频繁（HTTP 429），请稍后再试或检查额度");
      }
      throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
    }
    return await response.json();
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
): Promise<SearchOutput> {
  const params = new URLSearchParams({
    query,
    page: String(page),
    per_page: String(Math.min(perPage, 80)),
  });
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

async function pexelsSearchVideos(
  query: string,
  apiKey: string,
  page: number,
  perPage: number,
): Promise<SearchOutput> {
  const params = new URLSearchParams({
    query,
    page: String(page),
    per_page: String(Math.min(perPage, 80)),
  });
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
    const previewVariant =
      [...variants]
        .filter((variant) => variant.mime.includes("mp4"))
        .sort((a, b) => a.width - b.width)
        .find((variant) => variant.width >= 480) ??
      variants[0];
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

async function searchPexels(
  query: string,
  apiKey: string,
  kind: string,
  page: number,
  perPage: number,
): Promise<SearchOutput> {
  if (kind === "image") {
    return pexelsSearchPhotos(query, apiKey, page, perPage);
  }
  if (kind === "video") {
    return pexelsSearchVideos(query, apiKey, page, perPage);
  }
  if (kind === "all") {
    const each = Math.max(4, Math.ceil(perPage / 2));
    const [images, videos] = await Promise.all([
      pexelsSearchPhotos(query, apiKey, page, each),
      pexelsSearchVideos(query, apiKey, page, each),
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
    const previewVariant = variants.find((variant) => variant.width >= 640) ?? variants[0];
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
      thumbnailUrl: hit.picture_id ? `https://i.vimeocdn.com/video/${hit.picture_id}_640x360.jpg` : "",
      previewUrl: previewVariant?.url || "",
      license,
      width: Number(previewVariant?.width) || 0,
      height: Number(previewVariant?.height) || 0,
      durationMs: (Number(hit.duration) || 0) * 1000,
      format: previewVariant?.url ? extFromUrl(previewVariant.url) || "mp4" : "mp4",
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
): Promise<SearchOutput> {
  if (kind === "image") return pixabaySearchImages(query, apiKey, page, perPage);
  if (kind === "video") return pixabaySearchVideos(query, apiKey, page, perPage);
  if (kind === "all") {
    const each = Math.max(3, Math.ceil(perPage / 2));
    const [images, videos] = await Promise.all([
      pixabaySearchImages(query, apiKey, page, each),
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
}): string {
  const base =
    (input.title || `${input.provider}-${input.sourceId}`)
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60) || `${input.provider}-${input.sourceId}`;
  const ext =
    input.kind === "icon"
      ? "svg"
      : input.format || extFromUrl(input.title) || (input.kind === "audio" ? "mp3" : input.kind === "video" ? "mp4" : "jpg");
  return base.toLowerCase().endsWith(`.${ext.toLowerCase()}`) ? base : `${base}.${ext}`;
}

export class ResourceLibraryService extends TypertRemoteService {
  static inject = ["assets", "storageDomain", "typert"];
  private readonly host: Context;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;
  private readonly collectionCache = new Map<string, Promise<any>>();

  constructor(host: Context) {
    super(host, "resourceLibrary");
    this.host = host;
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.assets) {
      throw new Error("ResourceLibrary requires assets access");
    }
    this.assets = hostCtx.assets;
  }

  private async withDb<T>(operation: (db: any) => Promise<T> | T): Promise<T> {
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      return await operation(db);
    } finally {
      await db.close();
    }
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

  private async runSearch(input: {
    providerId: string;
    query: string;
    kind: string;
    commercialOnly: boolean;
    page: number;
    perPage: number;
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

    switch (provider.id) {
      case "openverse":
        if (kind === "all") {
          const each = Math.max(4, Math.ceil(perPage / 2));
          const [images, audio] = await Promise.all([
            searchOpenverse(query, "image", input.commercialOnly, page, each),
            searchOpenverse(query, "audio", input.commercialOnly, page, each),
          ]);
          return {
            results: interleave(images.results, audio.results),
            total: images.total + audio.total,
            hasMore: images.hasMore || audio.hasMore,
            notice: "",
          };
        }
        return searchOpenverse(query, kind, input.commercialOnly, page, perPage);
      case "pexels":
        return searchPexels(query, apiKey, kind, page, perPage);
      case "pixabay":
        return searchPixabay(query, apiKey, kind, page, perPage);
      case "freesound":
        if (kind !== "all" && kind !== "audio") {
          return { results: [], total: 0, hasMore: false, notice: "Freesound 仅支持音频检索" };
        }
        return searchFreesound(query, apiKey, input.commercialOnly, page, perPage);
      case "iconify":
        if (kind !== "all" && kind !== "icon") {
          return { results: [], total: 0, hasMore: false, notice: "Iconify 仅支持图标检索" };
        }
        return searchIconify(query, page, perPage, (prefix) => this.getCollection(prefix));
      default:
        throw new Error("未知的素材提供商");
    }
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

  @Remote async importAsset(input: {
    provider: string;
    sourceId: string;
    kind: string;
    title: string;
    creator: string;
    creatorUrl: string;
    sourcePageUrl: string;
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
  }): Promise<{ assetId: string }> {
    const url = input.url.trim();
    if (!/^https:\/\//i.test(url)) {
      throw new Error("仅支持 HTTPS 素材地址");
    }
    const name = safeImportName(input);
    let assetId = "";
    if (input.provider === "iconify") {
      const parsed = new URL(url);
      if (parsed.hostname !== "api.iconify.design") {
        throw new Error("图标地址不在 Iconify 允许的域名内");
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let svg = "";
      try {
        const response = await fetch(url, {
          headers: { "User-Agent": USER_AGENT, Accept: "image/svg+xml" },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`图标下载失败（HTTP ${response.status}）`);
        svg = await response.text();
      } finally {
        clearTimeout(timer);
      }
      if (!svg.includes("<svg")) throw new Error("图标内容不是有效 SVG");
      const path = join(tmpdir(), `chatcut-icon-${randomUUID()}.svg`);
      await writeFile(path, svg, "utf8");
      try {
        const imported = await this.assets.import({
          source: { type: "file", path },
          type: "svg",
          name,
        });
        assetId = imported.assetId;
      } finally {
        await unlink(path).catch(() => {});
      }
    } else {
      const type =
        input.kind === "video"
          ? "video"
          : input.kind === "audio"
            ? "audio"
            : input.kind === "icon"
              ? "svg"
              : "image";
      const imported = await this.assets.import({
        source: { type: "url", url },
        type,
        name,
      });
      assetId = imported.assetId;
    }
    await this.withDb((db) =>
      db.table("imports").put(assetId, {
        provider: input.provider,
        sourceId: input.sourceId,
        kind: input.kind,
        title: input.title,
        creator: input.creator,
        sourcePageUrl: input.sourcePageUrl,
        licenseId: input.licenseId,
        licenseName: input.licenseName,
        licenseUrl: input.licenseUrl,
        attributionRequired: input.attributionRequired,
        commercialUse: input.commercialUse,
        derivatives: input.derivatives,
        shareAlike: input.shareAlike,
        attributionText: input.attributionText,
        variantLabel: input.variantLabel,
        importedAt: new Date().toISOString(),
      }),
    );
    return { assetId };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(ResourceLibraryService);
}
