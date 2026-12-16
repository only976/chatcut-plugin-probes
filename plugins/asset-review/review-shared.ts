/**
 * Review-note conventions for asset review (bound to source assets).
 *
 * Records are native project timeline markers targeting an asset:
 *   target:     { kind: "asset", assetId }
 *   id:         asset-review:<assetId>:<f<sourceFrame> | g>:<uuid>
 *   startFrame: source-asset frame (source clock); 0 for general notes
 *   color:      yellow = open, green = resolved
 *
 * Note format v3 (self-describing, so a fresh Agent understands the target,
 * time base, geometry definition and status rule without extra context):
 *
 *   【素材审阅·待处理】审阅v3｜对象=素材(assetId=...,名称=...)｜位置=源帧154(00:05.04@30fps)
 *     ｜标注=矩形框(x=0.120,y=0.300,w=0.400,h=0.250)
 *     ｜标注说明=画面整帧左上角为原点，x向右/y向下，x/y/w/h按整帧宽高归一化到0~1；
 *       矩形框以(x,y)为左上角、w/h为宽高
 *     ｜分类=字幕｜内容=字幕挡住人脸｜状态更新=把“待处理”改成“已处理”，保留其余内容
 *
 * Legacy notes (`@00:05.12 #pin=x,y` / `#box=x,y,w,h`) are still parsed, and
 * status updates only rewrite the status word in the prefix.
 */

export type ReviewPin = { x: number; y: number };
export type ReviewBox = { x: number; y: number; w: number; h: number };

export type ReviewMarkerLike = {
  id: string;
  name?: string | null;
  note?: string | null;
  color?: string;
  startFrame: number;
  durationFrames: number;
  target?: {
    kind?: string;
    itemId?: string;
    assetId?: string;
    trackId?: string;
  };
};

export type ReviewMarkerItem = {
  id?: string;
  type?: string;
  startFrame: number;
  durationFrames: number;
  assetId?: string;
  enabled?: boolean;
};

export const REVIEW_TAGS = ["画面", "字幕", "声音", "节奏", "其他"] as const;

export function normalizeFps(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

export function formatSourceTimecode(frame: number, fps: number): string {
  const f = normalizeFps(fps);
  const safe = Math.max(0, Math.round(frame));
  const totalSec = safe / f;
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  const ff = Math.floor(safe % Math.max(1, Math.round(f)));
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ff).padStart(2, "0")}`;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function cleanInline(value: unknown, fallback = ""): string {
  const raw = typeof value === "string" ? value : fallback;
  return raw.replace(/[｜|]/g, "/").replace(/\s+/g, " ").trim() || fallback;
}

export function sanitizeTag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const tag = value.trim().slice(0, 12);
  return tag ? tag.replace(/[｜|]/g, "/") : null;
}

const STATUS_TAIL = "状态更新=把“待处理”改成“已处理”，保留其余内容";
const BOX_DEF =
  "画面整帧左上角为原点，x向右/y向下，x/y/w/h按整帧宽高归一化到0~1；矩形框以(x,y)为左上角、w/h为宽高";
const PIN_DEF =
  "画面整帧左上角为原点，x向右/y向下，x/y按整帧宽高归一化到0~1";

export function formatAssetReviewNote(
  resolved: boolean,
  sourceFrame: number,
  fps: number,
  text: string,
  options: {
    general?: boolean;
    pin?: ReviewPin | null;
    box?: ReviewBox | null;
    assetId?: string;
    assetName?: string;
    category?: string | null;
  } = {},
): string {
  const status = resolved ? "已处理" : "待处理";
  const parts: string[] = [];
  parts.push(
    `对象=素材(assetId=${cleanInline(options.assetId, "未知")},名称=${cleanInline(options.assetName, "未命名素材")})`,
  );
  if (options.general) {
    parts.push("位置=整条素材(不绑定帧)");
  } else {
    parts.push(
      `位置=源帧${Math.max(0, Math.round(sourceFrame))}(${formatSourceTimecode(sourceFrame, normalizeFps(fps))}@${normalizeFps(fps)}fps)`,
    );
    if (options.box) {
      const b = options.box;
      parts.push(
        `标注=矩形框(x=${clamp01(b.x).toFixed(3)},y=${clamp01(b.y).toFixed(3)},w=${clamp01(b.w).toFixed(3)},h=${clamp01(b.h).toFixed(3)})`,
      );
      parts.push(`标注说明=${BOX_DEF}`);
    } else if (options.pin) {
      const p = options.pin;
      parts.push(
        `标注=点(x=${clamp01(p.x).toFixed(3)},y=${clamp01(p.y).toFixed(3)})`,
      );
      parts.push(`标注说明=${PIN_DEF}`);
    }
  }
  const tag = sanitizeTag(options.category);
  if (tag) parts.push(`分类=${tag}`);
  parts.push(`内容=${text.trim().replace(/｜/g, "|")}`);
  parts.push(STATUS_TAIL);
  return `【素材审阅·${status}】审阅v3｜${parts.join("｜")}`;
}

function parseShapeToken(value: string): {
  pin: ReviewPin | null;
  box: ReviewBox | null;
} {
  if (value.startsWith("矩形框")) {
    const m = value.match(
      /x=([0-9.]+)\s*,\s*y=([0-9.]+)\s*,\s*w=([0-9.]+)\s*,\s*h=([0-9.]+)/,
    );
    if (!m) return { pin: null, box: null };
    return {
      pin: null,
      box: {
        x: clamp01(Number(m[1])),
        y: clamp01(Number(m[2])),
        w: clamp01(Number(m[3])),
        h: clamp01(Number(m[4])),
      },
    };
  }
  if (value.startsWith("点")) {
    const m = value.match(/x=([0-9.]+)\s*,\s*y=([0-9.]+)/);
    if (!m) return { pin: null, box: null };
    return {
      pin: { x: clamp01(Number(m[1])), y: clamp01(Number(m[2])) },
      box: null,
    };
  }
  return { pin: null, box: null };
}

export function parseAssetReviewNote(note: unknown): {
  resolved: boolean;
  timecode: string | null;
  pin: ReviewPin | null;
  box: ReviewBox | null;
  general: boolean;
  category: string | null;
  text: string;
} | null {
  if (typeof note !== "string") return null;

  // v3 structured note
  const v3 = note.match(
    /^【素材审阅·(待处理|已处理)】\s*审阅v3[｜|]\s*([\s\S]*)$/,
  );
  if (v3) {
    const resolved = v3[1] === "已处理";
    const segments = v3[2].split("｜");
    let general = false;
    let timecode: string | null = null;
    let pin: ReviewPin | null = null;
    let box: ReviewBox | null = null;
    let category: string | null = null;
    let text = "";
    for (const segment of segments) {
      if (segment.startsWith("位置=")) {
        if (segment.includes("整条素材")) {
          general = true;
        } else {
          const tm = segment.match(/\((\d{2}:\d{2}(?:\.\d{1,2})?)@/);
          if (tm) timecode = tm[1] ?? null;
        }
      } else if (segment.startsWith("标注=")) {
        const shape = parseShapeToken(segment.slice(3));
        pin = shape.pin;
        box = shape.box;
      } else if (segment.startsWith("分类=")) {
        category = sanitizeTag(segment.slice(3));
      } else if (segment.startsWith("内容=")) {
        text = segment.slice(3);
      }
    }
    if (!timecode && !general) general = false;
    return { resolved, timecode, pin, box, general, category, text };
  }

  // Legacy v1/v2 note
  const match = note.match(
    /^【素材审阅·(待处理|已处理)】\s*(?:@(\d{2}:\d{2}(?:\.\d{1,2})?)\s*)?(?:#pin=([0-9.]+),([0-9.]+)\s*)?(?:#box=([0-9.]+),([0-9.]+),([0-9.]+),([0-9.]+)\s*)?([\s\S]*)$/,
  );
  if (!match) return null;
  const timecode = match[2] ?? null;
  const pinX = match[3] !== undefined ? Number(match[3]) : NaN;
  const pinY = match[4] !== undefined ? Number(match[4]) : NaN;
  const pin =
    Number.isFinite(pinX) && Number.isFinite(pinY)
      ? { x: clamp01(pinX), y: clamp01(pinY) }
      : null;
  const boxX = match[5] !== undefined ? Number(match[5]) : NaN;
  const boxY = match[6] !== undefined ? Number(match[6]) : NaN;
  const boxW = match[7] !== undefined ? Number(match[7]) : NaN;
  const boxH = match[8] !== undefined ? Number(match[8]) : NaN;
  const box = [boxX, boxY, boxW, boxH].every(Number.isFinite)
    ? { x: clamp01(boxX), y: clamp01(boxY), w: clamp01(boxW), h: clamp01(boxH) }
    : null;
  return {
    resolved: match[1] === "已处理",
    timecode,
    pin,
    box,
    general: timecode === null,
    category: null,
    text: match[9] ?? "",
  };
}

export function isAssetReviewMarker(marker: ReviewMarkerLike): boolean {
  if (marker.target?.kind !== "asset" || !marker.target.assetId) return false;
  if (
    typeof marker.id === "string" &&
    marker.id.startsWith("asset-review:")
  ) {
    return true;
  }
  if (marker.name === "素材审阅") return true;
  return parseAssetReviewNote(marker.note) !== null;
}

export function readAssetReviewMarker(marker: ReviewMarkerLike): {
  assetId: string;
  resolved: boolean;
  text: string;
  sourceFrame: number;
  general: boolean;
  pin: ReviewPin | null;
  box: ReviewBox | null;
  category: string | null;
} | null {
  if (!isAssetReviewMarker(marker)) return null;
  const assetId = marker.target?.assetId ?? "";
  const parsed = parseAssetReviewNote(marker.note);
  const sourceFrame = Math.max(
    0,
    Math.round(Number(marker.startFrame) || 0),
  );
  if (parsed) {
    return {
      assetId,
      resolved: parsed.resolved,
      text: parsed.text,
      sourceFrame: parsed.general ? 0 : sourceFrame,
      general: parsed.general,
      pin: parsed.pin,
      box: parsed.box,
      category: parsed.category,
    };
  }
  const text = typeof marker.note === "string" ? marker.note.trim() : "";
  return {
    assetId,
    resolved: marker.color === "green",
    text,
    sourceFrame,
    general: false,
    pin: null,
    box: null,
    category: null,
  };
}

/** Flip only the status word; keeps the rest of v3 / legacy structure intact. */
export function rewriteReviewNoteStatus(
  note: unknown,
  resolved: boolean,
  fallbackText = "",
): string {
  const status = resolved ? "已处理" : "待处理";
  if (typeof note === "string" && note.trim().length > 0) {
    const trimmed = note.trim();
    if (/^【(素材审阅|成片审阅)·(待处理|已处理)】/.test(trimmed)) {
      return trimmed.replace(
        /^【(素材审阅|成片审阅)·(待处理|已处理)】/,
        `【素材审阅·${status}】`,
      );
    }
    return `【素材审阅·${status}】${trimmed}`;
  }
  return `【素材审阅·${status}】${fallbackText}`;
}

export function itemCoversFrame(
  item: ReviewMarkerItem,
  frame: number,
): boolean {
  const start = Number(item.startFrame);
  const end = start + Number(item.durationFrames);
  return frame >= start && frame < end;
}
