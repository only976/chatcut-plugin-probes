/**
 * Review-note conventions for cut review (native timeline markers).
 *
 * v3 self-describing note example:
 *   【成片审阅·待处理】审阅v3｜对象=成片时间线(timelineId=...,名称=主线)
 *     ｜位置=时间线帧154(00:05.04@30fps)
 *     ｜锚点=跟随片段(itemId=...,名称=...)  (or 时间点(时间线绝对帧，ripple剪辑由宿主自动平移))
 *     ｜标注=矩形框(x=0.120,y=0.300,w=0.400,h=0.250)
 *     ｜标注说明=画面整帧左上角为原点，x向右/y向下，x/y/w/h按整帧宽高归一化到0~1；矩形框以(x,y)为左上角、w/h为宽高
 *     ｜分类=节奏｜内容=节奏太快｜状态更新=把“待处理”改成“已处理”，保留其余内容
 *
 * Legacy notes (`#pin=x,y`) are still parsed; status updates only rewrite the
 * status word in the prefix and preserve everything else.
 */

export type ReviewPin = { x: number; y: number };
export type ReviewBox = { x: number; y: number; w: number; h: number };

export const REVIEW_TAGS = ["画面", "字幕", "声音", "节奏", "其他"] as const;

const STATUS_TAIL = "状态更新=把“待处理”改成“已处理”，保留其余内容";
const BOX_DEF =
  "画面整帧左上角为原点，x向右/y向下，x/y/w/h按整帧宽高归一化到0~1；矩形框以(x,y)为左上角、w/h为宽高";
const PIN_DEF =
  "画面整帧左上角为原点，x向右/y向下，x/y按整帧宽高归一化到0~1";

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

export function formatCutReviewNote(input: {
  resolved: boolean;
  timelineId: string;
  timelineName?: string | null;
  fps: number;
  timelineFrame: number;
  anchor: "item" | "timeline";
  itemId?: string | null;
  itemLabel?: string | null;
  pin?: ReviewPin | null;
  box?: ReviewBox | null;
  category?: string | null;
  text: string;
}): string {
  const status = input.resolved ? "已处理" : "待处理";
  const parts: string[] = [];
  parts.push(
    `对象=成片时间线(timelineId=${cleanInline(input.timelineId, "未知")},名称=${cleanInline(input.timelineName, "未命名时间线")})`,
  );
  parts.push(
    "位置=时间线帧(动态：不写死帧号，实际位置以 manage_markers/preview_timeline 当前返回的 startFrame 为准；时间线被二次剪辑后可能已位移)",
  );
  if (input.anchor === "item") {
    parts.push(
      `锚点=跟随片段(itemId=${cleanInline(input.itemId, "未知")},名称=${cleanInline(input.itemLabel, "片段")}；片段移动/裁剪/分割时自动跟随，分割时可能复制到各片段，片段被删除时本批注会一并移除)`,
    );
  } else {
    parts.push(
      "锚点=时间点(时间线绝对帧；ripple/空隙编辑时由宿主自动平移，删除区间时可能被修剪或移除)",
    );
  }
  if (input.box) {
    const b = input.box;
    parts.push(
      `标注=矩形框(x=${clamp01(b.x).toFixed(3)},y=${clamp01(b.y).toFixed(3)},w=${clamp01(b.w).toFixed(3)},h=${clamp01(b.h).toFixed(3)})`,
    );
    parts.push(`标注说明=${BOX_DEF}`);
  } else if (input.pin) {
    const p = input.pin;
    parts.push(
      `标注=点(x=${clamp01(p.x).toFixed(3)},y=${clamp01(p.y).toFixed(3)})`,
    );
    parts.push(`标注说明=${PIN_DEF}`);
  }
  const tag = sanitizeTag(input.category);
  if (tag) parts.push(`分类=${tag}`);
  parts.push(`内容=${input.text.trim().replace(/｜/g, "|")}`);
  parts.push(STATUS_TAIL);
  return `【成片审阅·${status}】审阅v3｜${parts.join("｜")}`;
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

export type ParsedCutReviewNote = {
  resolved: boolean;
  pin: ReviewPin | null;
  box: ReviewBox | null;
  category: string | null;
  text: string;
  anchor: "item" | "timeline" | null;
  itemId: string | null;
  itemLabel: string | null;
};

export function parseCutReviewNote(note: unknown): ParsedCutReviewNote | null {
  if (typeof note !== "string") return null;
  const v3 = note.match(
    /^【成片审阅·(待处理|已处理)】\s*审阅v3[｜|]\s*([\s\S]*)$/,
  );
  if (v3) {
    const resolved = v3[1] === "已处理";
    const segments = v3[2].split("｜");
    let pin: ReviewPin | null = null;
    let box: ReviewBox | null = null;
    let category: string | null = null;
    let text = "";
    let anchor: "item" | "timeline" | null = null;
    let itemId: string | null = null;
    let itemLabel: string | null = null;
    for (const segment of segments) {
      if (segment.startsWith("锚点=")) {
        if (segment.includes("跟随片段")) {
          anchor = "item";
          const im = segment.match(/itemId=([^,；)]+)/);
          itemId = im?.[1]?.trim() || null;
          const nm = segment.match(/名称=([^,；)]*)/);
          itemLabel = nm?.[1]?.trim() || null;
        } else if (segment.includes("时间点")) {
          anchor = "timeline";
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
    return { resolved, pin, box, category, text, anchor, itemId, itemLabel };
  }
  // Legacy notes: 【成片审阅·待处理】#pin=x,y 正文
  const legacy = note.match(
    /^【成片审阅·(待处理|已处理)】\s*(?:#pin=([0-9.]+),([0-9.]+)\s*)?([\s\S]*)$/,
  );
  if (!legacy) return null;
  const pinX = legacy[2] !== undefined ? Number(legacy[2]) : NaN;
  const pinY = legacy[3] !== undefined ? Number(legacy[3]) : NaN;
  return {
    resolved: legacy[1] === "已处理",
    pin:
      Number.isFinite(pinX) && Number.isFinite(pinY)
        ? { x: clamp01(pinX), y: clamp01(pinY) }
        : null,
    box: null,
    category: null,
    text: (legacy[4] ?? "").trim(),
    anchor: null,
    itemId: null,
    itemLabel: null,
  };
}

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
        `【成片审阅·${status}】`,
      );
    }
    return `【成片审阅·${status}】${trimmed}`;
  }
  return `【成片审阅·${status}】${fallbackText}`;
}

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

export function isCutReviewMarker(marker: ReviewMarkerLike): boolean {
  if (typeof marker.id === "string" && marker.id.startsWith("cut-review:")) {
    return true;
  }
  if (marker.name === "成片审阅") return true;
  return typeof marker.note === "string" && marker.note.trim().startsWith("【成片审阅·");
}

export function readCutReviewMarker(marker: ReviewMarkerLike): {
  resolved: boolean;
  text: string;
  pin: ReviewPin | null;
  box: ReviewBox | null;
  category: string | null;
  anchor: "item" | "timeline" | null;
} | null {
  if (!isCutReviewMarker(marker)) return null;
  const parsed = parseCutReviewNote(marker.note);
  if (parsed) {
    return {
      resolved: parsed.resolved,
      text: parsed.text,
      pin: parsed.pin,
      box: parsed.box,
      category: parsed.category,
      anchor: parsed.anchor,
    };
  }
  const text = typeof marker.note === "string" ? marker.note.trim() : "";
  return {
    resolved: marker.color === "green",
    text,
    pin: null,
    box: null,
    category: null,
    anchor: null,
  };
}

// ---------------------------------------------------------------------------
// Item-marker timing (constant-speed forward clips and clip-local items).
// ---------------------------------------------------------------------------

export type ReviewMarkerItem = {
  id?: string;
  type?: string;
  startFrame: number;
  durationFrames: number;
  sourceIn?: number;
  speed?: {
    mode?: string;
    rate?: number;
    enabled?: boolean;
  };
  direction?: string;
  enabled?: boolean;
};

const MICROSECONDS_PER_SECOND = 1_000_000;

export function normalizeFps(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

export function formatTimelineTimecode(frame: number, fps: number): string {
  const f = normalizeFps(fps);
  const safe = Math.max(0, Math.round(frame));
  const totalSec = safe / f;
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  const ff = Math.floor(safe % Math.max(1, Math.round(f)));
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ff).padStart(2, "0")}`;
}

function isTimedItem(item: ReviewMarkerItem): boolean {
  return item.type === "audio" || item.type === "video" || item.type === "gif";
}

function isCurveSpeed(item: ReviewMarkerItem): boolean {
  return item.speed?.mode === "curve" && item.speed?.enabled !== false;
}

function constantSpeedRate(item: ReviewMarkerItem): number {
  if (
    item.speed?.mode === "constant" &&
    item.speed?.enabled !== false &&
    typeof item.speed?.rate === "number" &&
    Number.isFinite(item.speed.rate) &&
    item.speed.rate > 0
  ) {
    return item.speed.rate;
  }
  return 1;
}

export function itemCoversFrame(
  item: ReviewMarkerItem,
  frame: number,
): boolean {
  const start = Number(item.startFrame);
  const end = start + Number(item.durationFrames);
  return frame >= start && frame < end;
}

export function canFollowItemAtFrame(
  item: ReviewMarkerItem,
  frame: number,
  _fps?: number,
): boolean {
  if (item.enabled === false) return false;
  if (!itemCoversFrame(item, frame)) return false;
  if (!isTimedItem(item)) return true;
  if (item.direction === "reverse") return false;
  if (isCurveSpeed(item)) return false;
  return true;
}

export function timelineFrameToItemMarkerFrame(
  item: ReviewMarkerItem,
  timelineFrame: number,
  fps: number,
): number {
  const local = Math.round(timelineFrame - Number(item.startFrame));
  if (!isTimedItem(item)) return local;
  const usPerFrame = MICROSECONDS_PER_SECOND / normalizeFps(fps);
  const localUs = Math.round(local * usPerFrame);
  const sourceUs =
    Number(item.sourceIn ?? 0) + localUs * constantSpeedRate(item);
  return Math.round(sourceUs / usPerFrame);
}

export function itemMarkerFrameToTimelineFrame(
  item: ReviewMarkerItem,
  markerFrame: number,
  fps: number,
): number {
  if (!isTimedItem(item)) {
    return Number(item.startFrame) + markerFrame;
  }
  const usPerFrame = MICROSECONDS_PER_SECOND / normalizeFps(fps);
  const rate = constantSpeedRate(item);
  const boundary =
    item.direction === "reverse" ? markerFrame + 1 : markerFrame;
  const boundaryUs = Math.round(boundary * usPerFrame);
  const outputUs = (boundaryUs - Number(item.sourceIn ?? 0)) / rate;
  return Number(item.startFrame) + Math.round(outputUs / usPerFrame);
}

export function isItemMarkerVisibleInItem(
  item: ReviewMarkerItem,
  markerFrame: number,
  fps: number,
): boolean {
  if (!isTimedItem(item)) {
    return markerFrame >= 0 && markerFrame < Number(item.durationFrames);
  }
  const usPerFrame = MICROSECONDS_PER_SECOND / normalizeFps(fps);
  const rate = constantSpeedRate(item);
  const sourceIn = Number(item.sourceIn ?? 0);
  const startFrame = Math.round(sourceIn / usPerFrame);
  const endFrame = Math.round(
    (sourceIn + Number(item.durationFrames) * usPerFrame * rate) / usPerFrame,
  );
  return markerFrame >= startFrame && markerFrame < endFrame;
}

export const CUT_DYNAMIC_POSITION_FIELD =
  "位置=时间线帧(动态：不写死帧号，实际位置以 manage_markers/preview_timeline 当前返回的 startFrame 为准；时间线被二次剪辑后可能已位移)";

/** Old v0.4 notes embedded a numeric timeline frame that goes stale after edits. */
export function hasStaticCutPositionNote(note: unknown): boolean {
  return (
    typeof note === "string" &&
    note.startsWith("【成片审阅·") &&
    note.includes("审阅v3｜") &&
    /位置=时间线帧\d+\s*\(/.test(note)
  );
}
