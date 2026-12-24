export type VaultMediaKind = "video" | "image" | "audio";
export type VaultAspect = "landscape" | "portrait" | "square" | "unknown";
export type VaultColorBucket =
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "teal"
  | "blue"
  | "purple"
  | "pink"
  | "neutral";
export type VaultBrightness = "dark" | "mid" | "bright";
export type VaultTemp = "warm" | "cool" | "neutral";
export type VaultTagFacet = "places" | "subjects" | "actions" | "moods" | "tags";

export type VaultFacetedTags = {
  places: string[];
  subjects: string[];
  actions: string[];
  moods: string[];
  tags: string[];
};

export type VaultSubclip = {
  id: string;
  startSec: number;
  endSec: number;
  label: string;
  tags: string[];
};

export type VaultFolder = {
  id: string;
  path: string;
  label: string;
  addedAt: string;
  lastScannedAt: string;
  itemCount: number;
};

export type VaultItem = {
  id: string;
  fingerprint: string;
  folderId: string;
  path: string;
  relativePath: string;
  fileName: string;
  kind: VaultMediaKind;
  ext: string;
  sizeBytes: number;
  mtimeMs: number;
  capturedAt: string;
  width: number;
  height: number;
  aspect: VaultAspect;
  fps: number;
  durationSec: number;
  hasAudio: boolean;
  codec: string;
  colorBucket: VaultColorBucket;
  brightness: VaultBrightness;
  temp: VaultTemp;
  avgHex: string;
  thumbCount: number;
  facets: VaultFacetedTags;
  note: string;
  rating: number;
  subclips: VaultSubclip[];
  missing: boolean;
  updatedAt: string;
};

export type VaultSearchFilter = {
  query: string;
  kind: "all" | VaultMediaKind;
  aspect: "" | VaultAspect;
  color: "" | VaultColorBucket;
  brightness: "" | VaultBrightness;
  duration: "" | "short" | "medium" | "long";
  highFpsOnly: boolean;
  hasAudioOnly: boolean;
  untaggedOnly: boolean;
  starredOnly: boolean;
  folderId: string;
  place: string;
  subject: string;
  action: string;
  mood: string;
  tag: string;
};

export const EMPTY_VAULT_FILTER: VaultSearchFilter = {
  query: "",
  kind: "all",
  aspect: "",
  color: "",
  brightness: "",
  duration: "",
  highFpsOnly: false,
  hasAudioOnly: false,
  untaggedOnly: false,
  starredOnly: false,
  folderId: "__all__",
  place: "__all__",
  subject: "__all__",
  action: "__all__",
  mood: "__all__",
  tag: "__all__",
};

export const FACET_KEYS: readonly VaultTagFacet[] = [
  "places",
  "subjects",
  "actions",
  "moods",
  "tags",
] as const;

export const FACET_STYLE: Record<
  VaultTagFacet,
  { color: string; bg: string; border: string }
> = {
  places: {
    color: "#0284c7",
    bg: "rgba(2,132,199,0.12)",
    border: "rgba(2,132,199,0.28)",
  },
  subjects: {
    color: "#7c3aed",
    bg: "rgba(124,58,237,0.12)",
    border: "rgba(124,58,237,0.28)",
  },
  actions: {
    color: "#ea580c",
    bg: "rgba(234,88,12,0.12)",
    border: "rgba(234,88,12,0.28)",
  },
  moods: {
    color: "#059669",
    bg: "rgba(16,185,129,0.12)",
    border: "rgba(16,185,129,0.28)",
  },
  tags: {
    color: "#475569",
    bg: "rgba(100,116,139,0.12)",
    border: "rgba(100,116,139,0.28)",
  },
};

export const QUICK_MOOD_PRESETS: readonly string[] = [
  "治愈",
  "孤独",
  "紧张",
  "高级感",
  "热闹",
  "搞笑",
  "开场Hook",
  "转场空镜",
  "产品展示",
  "常用音效",
] as const;

export const COLOR_BUCKETS: readonly {
  id: VaultColorBucket;
  hex: string;
}[] = [
  { id: "red", hex: "#ef4444" },
  { id: "orange", hex: "#f97316" },
  { id: "yellow", hex: "#eab308" },
  { id: "green", hex: "#22c55e" },
  { id: "teal", hex: "#14b8a6" },
  { id: "blue", hex: "#3b82f6" },
  { id: "purple", hex: "#8b5cf6" },
  { id: "pink", hex: "#ec4899" },
  { id: "neutral", hex: "#94a3b8" },
] as const;

export function emptyFacets(): VaultFacetedTags {
  return {
    places: [],
    subjects: [],
    actions: [],
    moods: [],
    tags: [],
  };
}

export function cleanTagList(input: unknown, maxItems = 24): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const val = raw.trim().replace(/\s+/g, " ").slice(0, 32);
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeFacets(raw: unknown): VaultFacetedTags {
  if (!raw || typeof raw !== "object") return emptyFacets();
  const obj = raw as Record<string, unknown>;
  return {
    places: cleanTagList(obj.places),
    subjects: cleanTagList(obj.subjects),
    actions: cleanTagList(obj.actions),
    moods: cleanTagList(obj.moods),
    tags: cleanTagList(obj.tags),
  };
}

export function mergeFacetValues(
  base: readonly string[],
  add: readonly string[],
  remove: readonly string[] = [],
): string[] {
  const removeSet = new Set(remove.map((v) => v.trim().toLowerCase()).filter(Boolean));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...base, ...add]) {
    const val = item.trim().slice(0, 32);
    if (!val) continue;
    const key = val.toLowerCase();
    if (removeSet.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(val);
    if (out.length >= 24) break;
  }
  return out;
}

export function normalizeSubclips(raw: unknown): VaultSubclip[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: VaultSubclip[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const id =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim()
        : `sub-${out.length + 1}`;
    if (seen.has(id)) continue;
    const startSec = Math.max(0, Math.round((Number(obj.startSec) || 0) * 10) / 10);
    const endSec = Math.max(startSec, Math.round((Number(obj.endSec) || 0) * 10) / 10);
    const label =
      typeof obj.label === "string" ? obj.label.trim().slice(0, 120) : "";
    if (!label && endSec <= startSec) continue;
    seen.add(id);
    out.push({
      id,
      startSec,
      endSec,
      label,
      tags: cleanTagList(obj.tags, 10),
    });
    if (out.length >= 40) break;
  }
  return out.sort((a, b) => a.startSec - b.startSec);
}

export function hasAnyUserTag(item: VaultItem): boolean {
  if (item.note.trim()) return true;
  if (item.subclips.length > 0) return true;
  return FACET_KEYS.some((k) => item.facets[k].length > 0);
}

export function classifyAspect(width: number, height: number): VaultAspect {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return "unknown";
  }
  const ratio = width / height;
  if (ratio > 1.08) return "landscape";
  if (ratio < 0.92) return "portrait";
  return "square";
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

function toHex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");
}

export function classifyRgbStats(rgbBytes: Uint8Array): {
  avgHex: string;
  colorBucket: VaultColorBucket;
  brightness: VaultBrightness;
  temp: VaultTemp;
} {
  const pixelCount = Math.floor(rgbBytes.length / 3);
  if (pixelCount <= 0) {
    return {
      avgHex: "#64748b",
      colorBucket: "neutral",
      brightness: "mid",
      temp: "neutral",
    };
  }
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuma = 0;
  const bucketWeights: Record<VaultColorBucket, number> = {
    red: 0,
    orange: 0,
    yellow: 0,
    green: 0,
    teal: 0,
    blue: 0,
    purple: 0,
    pink: 0,
    neutral: 0,
  };
  let warmWeight = 0;
  let coolWeight = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const r = rgbBytes[i * 3]!;
    const g = rgbBytes[i * 3 + 1]!;
    const b = rgbBytes[i * 3 + 2]!;
    sumR += r;
    sumG += g;
    sumB += b;
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    sumLuma += 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;
    const [h, s, v] = rgbToHsv(rn, gn, bn);
    if (s < 0.16 || v < 0.12) {
      bucketWeights.neutral += 0.4;
      continue;
    }
    const w = s * Math.min(1, v * 1.15);
    if (h < 18 || h >= 342) {
      bucketWeights.red += w;
      warmWeight += w;
    } else if (h < 45) {
      bucketWeights.orange += w;
      warmWeight += w;
    } else if (h < 72) {
      bucketWeights.yellow += w;
      warmWeight += w * 0.85;
    } else if (h < 155) {
      bucketWeights.green += w;
      coolWeight += w * 0.35;
    } else if (h < 195) {
      bucketWeights.teal += w;
      coolWeight += w;
    } else if (h < 255) {
      bucketWeights.blue += w;
      coolWeight += w;
    } else if (h < 295) {
      bucketWeights.purple += w;
      coolWeight += w * 0.65;
    } else {
      bucketWeights.pink += w;
      warmWeight += w * 0.5;
    }
  }

  const avgR = sumR / pixelCount;
  const avgG = sumG / pixelCount;
  const avgB = sumB / pixelCount;
  const avgLuma = sumLuma / pixelCount;
  const avgHex = `#${toHex2(avgR)}${toHex2(avgG)}${toHex2(avgB)}`;

  let colorBucket: VaultColorBucket = "neutral";
  let bestWeight = bucketWeights.neutral;
  for (const key of [
    "red",
    "orange",
    "yellow",
    "green",
    "teal",
    "blue",
    "purple",
    "pink",
  ] as const) {
    if (bucketWeights[key] > bestWeight) {
      bestWeight = bucketWeights[key];
      colorBucket = key;
    }
  }

  const brightness: VaultBrightness =
    avgLuma < 0.32 ? "dark" : avgLuma > 0.68 ? "bright" : "mid";

  const tempDelta = warmWeight - coolWeight;
  const tempThreshold = pixelCount * 0.04;
  const temp: VaultTemp =
    tempDelta > tempThreshold
      ? "warm"
      : tempDelta < -tempThreshold
        ? "cool"
        : "neutral";

  return { avgHex, colorBucket, brightness, temp };
}

const NOISE_TOKEN_RE =
  /^(?:c|dsc|img|vid|mov|dji|gh|gp|gx|mvi|p|pxl|sam|gop|clip|shot|seq|rec|raw|proxy|export|final|copy|untitled|video|audio|image|photo|file|new|temp|tmp|broll|aroll|v\d+)[-_]?\d*$/i;
const PURE_NUMBER_OR_DATE_RE = /^\d{2,14}$|^\d{4}[-_.]\d{2}[-_.]\d{2}$/;

export function suggestPathTokens(relativePath: string, fileName: string): string[] {
  const parts = relativePath
    .replace(/\\/g, "/")
    .split("/")
    .slice(0, -1);
  const stem = fileName.replace(/\.[^.]+$/, "");
  const rawSegments = [...parts, stem];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const seg of rawSegments) {
    const pieces = seg
      .split(/[\s_\-–—·()\[\]{},，、]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const token of pieces) {
      if (token.length < 2 || token.length > 20) continue;
      if (PURE_NUMBER_OR_DATE_RE.test(token)) continue;
      if (NOISE_TOKEN_RE.test(token)) continue;
      if (/^[a-z]{1,4}\d{2,}$/i.test(token)) continue;
      if (/^\d{4}年?\d{0,2}月?$/.test(token)) continue;
      const key = token.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(token);
      if (out.length >= 8) return out;
    }
  }
  return out;
}

export function collectFacetVocabulary(
  items: readonly VaultItem[],
): Record<VaultTagFacet, string[]> {
  const counts: Record<VaultTagFacet, Map<string, { label: string; count: number }>> = {
    places: new Map(),
    subjects: new Map(),
    actions: new Map(),
    moods: new Map(),
    tags: new Map(),
  };

  for (const item of items) {
    for (const facet of FACET_KEYS) {
      for (const value of item.facets[facet]) {
        const key = value.toLowerCase();
        const prev = counts[facet].get(key);
        if (prev) prev.count += 1;
        else counts[facet].set(key, { label: value, count: 1 });
      }
    }
  }

  const out = emptyFacets();
  for (const facet of FACET_KEYS) {
    out[facet] = [...counts[facet].values()]
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .map((entry) => entry.label);
  }
  return out;
}

export function matchesVaultFilter(
  item: VaultItem,
  filter: VaultSearchFilter,
): boolean {
  if (filter.folderId && filter.folderId !== "__all__" && item.folderId !== filter.folderId) {
    return false;
  }
  if (filter.kind !== "all" && item.kind !== filter.kind) return false;
  if (filter.aspect && item.aspect !== filter.aspect) return false;
  if (filter.color && item.colorBucket !== filter.color) return false;
  if (filter.brightness && item.brightness !== filter.brightness) return false;
  if (filter.highFpsOnly && !(item.kind === "video" && item.fps >= 50)) {
    return false;
  }
  if (filter.hasAudioOnly && !item.hasAudio) return false;
  if (filter.starredOnly && item.rating <= 0) return false;
  if (filter.untaggedOnly && hasAnyUserTag(item)) return false;

  if (filter.duration) {
    if (item.kind === "image" || item.durationSec <= 0) return false;
    if (filter.duration === "short" && item.durationSec > 5) return false;
    if (
      filter.duration === "medium" &&
      (item.durationSec <= 5 || item.durationSec > 30)
    ) {
      return false;
    }
    if (filter.duration === "long" && item.durationSec <= 30) return false;
  }

  const checkFacet = (filterVal: string, list: readonly string[]) => {
    if (!filterVal || filterVal === "__all__") return true;
    const target = filterVal.toLowerCase();
    return list.some((v) => v.toLowerCase() === target);
  };
  if (!checkFacet(filter.place, item.facets.places)) return false;
  if (!checkFacet(filter.subject, item.facets.subjects)) return false;
  if (!checkFacet(filter.action, item.facets.actions)) return false;
  if (!checkFacet(filter.mood, item.facets.moods)) return false;
  if (!checkFacet(filter.tag, item.facets.tags)) return false;

  const q = filter.query.trim().toLowerCase();
  if (q) {
    const tokens = q.split(/\s+/).filter(Boolean);
    const haystack = [
      item.fileName,
      item.relativePath,
      item.note,
      ...item.facets.places,
      ...item.facets.subjects,
      ...item.facets.actions,
      ...item.facets.moods,
      ...item.facets.tags,
      ...item.subclips.flatMap((s) => [s.label, ...s.tags]),
    ]
      .join(" ")
      .toLowerCase();
    for (const token of tokens) {
      if (!haystack.includes(token)) return false;
    }
  }

  return true;
}

export type RelatedMatch = {
  item: VaultItem;
  score: number;
  reasons: string[];
};

const FACET_WEIGHTS: Record<VaultTagFacet, number> = {
  places: 4,
  subjects: 4,
  actions: 3.5,
  moods: 3,
  tags: 2,
};

const FACET_PREFIX_ZH: Record<VaultTagFacet, string> = {
  places: "地点",
  subjects: "主体",
  actions: "事件",
  moods: "情绪",
  tags: "标签",
};

export function findRelatedVaultItems(
  target: VaultItem,
  items: readonly VaultItem[],
  limit = 8,
): RelatedMatch[] {
  const results: RelatedMatch[] = [];
  for (const candidate of items) {
    if (candidate.id === target.id || candidate.missing) continue;
    let score = 0;
    const reasons: string[] = [];

    for (const facet of FACET_KEYS) {
      const targetSet = new Set(target.facets[facet].map((s) => s.toLowerCase()));
      if (targetSet.size === 0) continue;
      for (const value of candidate.facets[facet]) {
        if (targetSet.has(value.toLowerCase())) {
          score += FACET_WEIGHTS[facet];
          if (reasons.length < 4) {
            reasons.push(`${FACET_PREFIX_ZH[facet]}: ${value}`);
          }
        }
      }
    }

    if (
      target.colorBucket !== "neutral" &&
      candidate.colorBucket === target.colorBucket
    ) {
      score += 2;
      if (reasons.length < 4) reasons.push("同色系");
    }
    if (candidate.brightness === target.brightness && target.kind !== "audio" && candidate.kind !== "audio") {
      score += 1;
    }
    if (
      target.aspect !== "unknown" &&
      candidate.aspect === target.aspect
    ) {
      score += 1.5;
      if (reasons.length < 4) reasons.push("同画幅");
    }
    if (candidate.kind === target.kind) {
      score += 1;
    }

    if (score >= 2.5) {
      results.push({ item: candidate, score, reasons });
    }
  }
  return results
    .sort((a, b) => b.score - a.score || b.item.rating - a.item.rating)
    .slice(0, limit);
}

export function formatTimecodeShort(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const rounded = Math.round(seconds);
  const h = Math.floor(rounded / 3600);
  const m = Math.floor((rounded % 3600) / 60);
  const s = rounded % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatBytesShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function buildVaultAgentHandoffPrompt(
  entries: readonly { item: VaultItem; assetId?: string }[],
  mode: "use" | "tag",
): string {
  if (entries.length === 0) return "";
  const lines: string[] = [];
  if (mode === "tag") {
    lines.push(
      `请查看以下已导入当前工程的本地素材，帮我识别画面/内容并给出结构化的内容标签建议（地点、人物/主体、事件/动作、情绪/用途、一句适合剪辑检索的内容寓意备注）：`,
    );
  } else {
    lines.push(
      `我从「本地素材库」挑选了 ${entries.length} 条素材并附上了内容标签与寓意备注，请在后续剪辑编排中优先参考使用：`,
    );
  }
  lines.push("");
  for (const { item, assetId } of entries) {
    const specs: string[] = [item.kind];
    if (item.width > 0 && item.height > 0) specs.push(`${item.width}×${item.height}`);
    if (item.fps > 0) specs.push(`${Math.round(item.fps)}fps`);
    if (item.durationSec > 0) specs.push(formatTimecodeShort(item.durationSec));
    lines.push(
      `- **${item.fileName}**${assetId ? ` (assetId: \`${assetId}\`)` : " (尚未导入素材池)"} · ${specs.join(" · ")}`,
    );
    const facetParts: string[] = [];
    if (item.facets.places.length) facetParts.push(`地点: ${item.facets.places.join("/")}`);
    if (item.facets.subjects.length) facetParts.push(`人物主体: ${item.facets.subjects.join("/")}`);
    if (item.facets.actions.length) facetParts.push(`事件动作: ${item.facets.actions.join("/")}`);
    if (item.facets.moods.length) facetParts.push(`情绪用途: ${item.facets.moods.join("/")}`);
    if (item.facets.tags.length) facetParts.push(`标签: ${item.facets.tags.join("/")}`);
    if (facetParts.length) lines.push(`  - 标签：${facetParts.join("；")}`);
    if (item.note.trim()) lines.push(`  - 内容/寓意：${item.note.trim()}`);
    if (item.subclips.length) {
      for (const sub of item.subclips) {
        lines.push(
          `  - 子片段 \`${formatTimecodeShort(sub.startSec)}–${formatTimecodeShort(sub.endSec)}\`：${sub.label}${sub.tags.length ? ` (${sub.tags.join(", ")})` : ""}`,
        );
      }
    }
  }
  return lines.join("\n");
}
