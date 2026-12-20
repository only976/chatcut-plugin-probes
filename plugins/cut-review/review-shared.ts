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
export type ReviewArrow = { x1: number; y1: number; x2: number; y2: number };

export const REVIEW_TAGS = [
  "运镜/构图",
  "局部修改",
  "画面",
  "字幕",
  "声音",
  "节奏",
  "其他",
] as const;

const STATUS_TAIL = "状态更新=把“待处理”改成“已处理”，保留其余内容";
const BOX_DEF =
  "画面整帧左上角为原点，x向右/y向下，x/y/w/h按整帧宽高归一化到0~1；矩形框以(x,y)为左上角、w/h为宽高";
const PIN_DEF =
  "画面整帧左上角为原点，x向右/y向下，x/y按整帧宽高归一化到0~1";
const ARROW_DEF =
  "画面整帧左上角为原点，x向右/y向下，按整帧宽高归一化到0~1；箭头从起点(x1,y1)指向终点(x2,y2)";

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
  arrow?: ReviewArrow | null;
  durationFrames?: number;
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
  const dur = Math.max(0, Math.round(Number(input.durationFrames) || 0));
  if (dur > 0) {
    const startTc = formatTimelineTimecode(input.timelineFrame, input.fps);
    const endTc = formatTimelineTimecode(input.timelineFrame + dur, input.fps);
    parts.push(`区间=${startTc}-${endTc}(共${dur}帧)`);
  }
  if (input.anchor === "item") {
    parts.push(
      `锚点=跟随片段(itemId=${cleanInline(input.itemId, "未知")},名称=${cleanInline(input.itemLabel, "片段")}；片段移动/裁剪/分割时自动跟随，分割时可能复制到各片段，片段被删除时本批注会一并移除)`,
    );
  } else {
    parts.push(
      "锚点=时间点(时间线绝对帧；ripple/空隙编辑时由宿主自动平移，删除区间时可能被修剪或移除)",
    );
  }
  if (input.arrow) {
    const a = input.arrow;
    parts.push(
      `标注=箭头(x1=${clamp01(a.x1).toFixed(3)},y1=${clamp01(a.y1).toFixed(3)},x2=${clamp01(a.x2).toFixed(3)},y2=${clamp01(a.y2).toFixed(3)})`,
    );
    parts.push(`标注说明=${ARROW_DEF}`);
  } else if (input.box) {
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
  arrow: ReviewArrow | null;
} {
  if (value.startsWith("箭头")) {
    const m = value.match(
      /x1=([0-9.]+)\s*,\s*y1=([0-9.]+)\s*,\s*x2=([0-9.]+)\s*,\s*y2=([0-9.]+)/,
    );
    if (!m) return { pin: null, box: null, arrow: null };
    return {
      pin: null,
      box: null,
      arrow: {
        x1: clamp01(Number(m[1])),
        y1: clamp01(Number(m[2])),
        x2: clamp01(Number(m[3])),
        y2: clamp01(Number(m[4])),
      },
    };
  }
  if (value.startsWith("矩形框")) {
    const m = value.match(
      /x=([0-9.]+)\s*,\s*y=([0-9.]+)\s*,\s*w=([0-9.]+)\s*,\s*h=([0-9.]+)/,
    );
    if (!m) return { pin: null, box: null, arrow: null };
    return {
      pin: null,
      box: {
        x: clamp01(Number(m[1])),
        y: clamp01(Number(m[2])),
        w: clamp01(Number(m[3])),
        h: clamp01(Number(m[4])),
      },
      arrow: null,
    };
  }
  if (value.startsWith("点")) {
    const m = value.match(/x=([0-9.]+)\s*,\s*y=([0-9.]+)/);
    if (!m) return { pin: null, box: null, arrow: null };
    return {
      pin: { x: clamp01(Number(m[1])), y: clamp01(Number(m[2])) },
      box: null,
      arrow: null,
    };
  }
  return { pin: null, box: null, arrow: null };
}

export type ParsedCutReviewNote = {
  resolved: boolean;
  pin: ReviewPin | null;
  box: ReviewBox | null;
  arrow: ReviewArrow | null;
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
    let arrow: ReviewArrow | null = null;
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
        arrow = shape.arrow;
      } else if (segment.startsWith("分类=")) {
        category = sanitizeTag(segment.slice(3));
      } else if (segment.startsWith("内容=")) {
        text = segment.slice(3);
      }
    }
    return { resolved, pin, box, arrow, category, text, anchor, itemId, itemLabel };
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
    arrow: null,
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
  arrow: ReviewArrow | null;
  durationFrames: number;
  category: string | null;
  anchor: "item" | "timeline" | null;
} | null {
  if (!isCutReviewMarker(marker)) return null;
  const durationFrames = Math.max(0, Math.round(Number(marker.durationFrames) || 0));
  const parsed = parseCutReviewNote(marker.note);
  if (parsed) {
    return {
      resolved: parsed.resolved,
      text: parsed.text,
      pin: parsed.pin,
      box: parsed.box,
      arrow: parsed.arrow,
      durationFrames,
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
    arrow: null,
    durationFrames,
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

export function rewriteCutReviewNoteContent(
  note: unknown,
  options: {
    text: string;
    category?: string | null;
    durationFrames?: number;
    fps?: number;
    timelineFrame?: number;
  },
): string {
  const safeText = options.text.trim().replace(/｜/g, "|");
  const tag = sanitizeTag(options.category);
  const fps = normalizeFps(options.fps);
  const dur = options.durationFrames !== undefined ? Math.max(0, Math.round(options.durationFrames)) : undefined;
  if (typeof note === "string" && /^【成片审阅·(待处理|已处理)】\s*审阅v3[｜|]/.test(note.trim())) {
    const trimmed = note.trim();
    const headerMatch = trimmed.match(/^(【成片审阅·(?:待处理|已处理)】\s*审阅v3[｜|])\s*([\s\S]*)$/);
    if (headerMatch) {
      const prefix = headerMatch[1];
      const segments = headerMatch[2].split("｜").filter((seg) => {
        if (seg.startsWith("分类=")) return false;
        if (seg.startsWith("内容=")) return false;
        if (dur !== undefined && seg.startsWith("区间=")) return false;
        if (seg === STATUS_TAIL) return false;
        return seg.trim().length > 0;
      });
      if (dur !== undefined && dur > 0 && options.timelineFrame !== undefined) {
        const rangeSeg = `区间=${formatTimelineTimecode(options.timelineFrame, fps)}-${formatTimelineTimecode(options.timelineFrame + dur, fps)}(共${dur}帧)`;
        const posIdx = segments.findIndex((s) => s.startsWith("位置="));
        segments.splice(posIdx >= 0 ? posIdx + 1 : 1, 0, rangeSeg);
      }
      if (tag) segments.push(`分类=${tag}`);
      segments.push(`内容=${safeText}`);
      segments.push(STATUS_TAIL);
      return `${prefix}${segments.join("｜")}`;
    }
  }
  const parsed = parseCutReviewNote(note);
  const status = parsed?.resolved ? "已处理" : "待处理";
  return `【成片审阅·${status}】${tag ? `[${tag}] ` : ""}${safeText}`;
}

export type ParsedBatchReviewLine = {
  startFrame: number;
  durationFrames: number;
  category: string | null;
  text: string;
  timecodeLabel: string;
};

function parseSingleTimecodeToFrames(token: string, fps: number): number | null {
  const clean = token.trim().replace(/^[\[\(【]/, "").replace(/[\]\)】]$/, "");
  // HH:MM:SS:FF (4 parts) or HH:MM:SS(.frac) or MM:SS(.frac) or MM:SS:FF
  const m4 = clean.match(/^(\d{1,2}):(\d{2}):(\d{2})[:.](\d{1,3})$/);
  if (m4) {
    const h = Number(m4[1]);
    const min = Number(m4[2]);
    const sec = Number(m4[3]);
    const tail = m4[4];
    const extraFrames = clean.includes(":") && tail.length <= 2 && clean.lastIndexOf(":") > 5
      ? Number(tail)
      : Math.round(Number(`0.${tail}`) * fps);
    return Math.max(0, Math.round((h * 3600 + min * 60 + sec) * fps + extraFrames));
  }
  const m3 = clean.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (m3) {
    const h = Number(m3[1]);
    const min = Number(m3[2]);
    const sec = Number(m3[3]);
    return Math.max(0, Math.round((h * 3600 + min * 60 + sec) * fps));
  }
  const m2f = clean.match(/^(\d{1,3}):(\d{2})\.(\d{1,2})$/);
  if (m2f) {
    const min = Number(m2f[1]);
    const sec = Number(m2f[2]);
    const frac = m2f[3];
    // Interpret .ff as frames if <= fps, else fractional seconds
    const num = Number(frac);
    const frames = frac.length === 2 && num < Math.ceil(fps) ? num : Math.round((num / Math.pow(10, frac.length)) * fps);
    return Math.max(0, Math.round((min * 60 + sec) * fps + frames));
  }
  const m2 = clean.match(/^(\d{1,3}):(\d{2})$/);
  if (m2) {
    const min = Number(m2[1]);
    const sec = Number(m2[2]);
    return Math.max(0, Math.round((min * 60 + sec) * fps));
  }
  return null;
}

export function parseTimecodeBatchImport(raw: string, fpsInput: number): ParsedBatchReviewLine[] {
  const fps = normalizeFps(fpsInput);
  const lines = raw.split(/\r?\n/);
  const out: ParsedBatchReviewLine[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    // Match optional leading bullet/index, optional bracketed timecode or range, optional [category], then comment text
    const m = line.match(
      /^(?:[-*•]\s*|\d+[.)、]\s*)?[\[\(【]?(\d{1,3}:\d{2}(?::\d{2})?(?:[:.]\d{1,3})?)(?:\s*[-~～—–]\s*(\d{1,3}:\d{2}(?::\d{2})?(?:[:.]\d{1,3})?))?[\]\)】]?\s*(?:[\[\(【]([^\]\)】]{1,12})[\]\)】]\s*)?[:：\-–—]?\s*(.+)$/,
    );
    if (!m) continue;
    const startFrame = parseSingleTimecodeToFrames(m[1]!, fps);
    if (startFrame === null) continue;
    const endFrame = m[2] ? parseSingleTimecodeToFrames(m[2], fps) : null;
    const durationFrames =
      endFrame !== null && endFrame > startFrame ? endFrame - startFrame : 0;
    const category = m[3] ? sanitizeTag(m[3]) : null;
    const text = (m[4] ?? "").trim();
    if (!text) continue;
    out.push({
      startFrame,
      durationFrames,
      category,
      text: text.slice(0, 1000),
      timecodeLabel: m[2] ? `${m[1]}-${m[2]}` : m[1]!,
    });
  }
  return out;
}

export type ReviewExportItem = {
  index: number;
  resolved: boolean;
  timecode: string;
  rangeEndTimecode?: string;
  frame: number;
  durationFrames: number;
  anchorLabel: string;
  category: string | null;
  shapeLabel: string;
  text: string;
};

export function formatReviewMarkdown(
  items: readonly ReviewExportItem[],
  meta: { title: string; subtitle: string },
  t?: (key: string, params?: Record<string, string | number>) => string,
): string {
  const openCount = items.filter((i) => !i.resolved).length;
  const doneCount = items.length - openCount;
  const summary = t
    ? t("export.summary", { total: items.length, open: openCount, done: doneCount })
    : `共 ${items.length} 条（待处理 ${openCount} · 已处理 ${doneCount}）`;
  const headerLine = t
    ? t("export.mdHeader")
    : "| # | 状态 | 时间码 | 锚点/位置 | 分类 | 画面标注 | 修改意见 |";
  const lines: string[] = [
    `# ${meta.title}`,
    "",
    `> ${meta.subtitle} ｜ ${summary}`,
    "",
    headerLine,
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const item of items) {
    const status = item.resolved
      ? `✅ ${t ? t("已处理") : "已处理"}`
      : `🔴 ${t ? t("待处理") : "待处理"}`;
    const tc = item.rangeEndTimecode
      ? `${item.timecode} - ${item.rangeEndTimecode}`
      : item.timecode;
    const safeText = item.text.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
    lines.push(
      `| ${item.index} | ${status} | \`${tc}\` | ${item.anchorLabel.replace(/\|/g, "/")} | ${item.category || "-"} | ${item.shapeLabel || "-"} | ${safeText} |`,
    );
  }
  return lines.join("\n");
}

function csvCell(value: unknown): string {
  const s = String(value ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

export function formatReviewCsv(
  items: readonly ReviewExportItem[],
  meta: { title: string; subtitle: string },
  t?: (key: string, params?: Record<string, string | number>) => string,
): string {
  const header = t
    ? t("export.csvHeader").split(",")
    : ["序号", "状态", "入点时间码", "出点时间码", "帧号", "区间帧数", "锚点", "分类", "画面标注", "修改意见", "工程来源"];
  const rows = [header.map(csvCell).join(",")];
  for (const item of items) {
    rows.push(
      [
        item.index,
        item.resolved ? (t ? t("已处理") : "已处理") : (t ? t("待处理") : "待处理"),
        item.timecode,
        item.rangeEndTimecode || "",
        item.frame,
        item.durationFrames,
        item.anchorLabel,
        item.category || "",
        item.shapeLabel || "",
        item.text,
        `${meta.title} (${meta.subtitle})`,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `\uFEFF${rows.join("\n")}`;
}

export type CutReviewPromptItem = {
  markerId: string;
  anchor: "item" | "timeline";
  itemLabel?: string | null;
  frame: number;
  durationFrames: number;
  pin?: ReviewPin | null;
  box?: ReviewBox | null;
  arrow?: ReviewArrow | null;
  hidden?: boolean;
  category?: string | null;
  text: string;
};

export type CutReviewPromptMeta = {
  timelineId: string;
  timelineName?: string | null;
  fps: number;
};

const COORD_LEGEND_LINE =
  "坐标说明：整帧归一化坐标 0~1，左上角为原点，x 向右、y 向下；box=(x,y,w,h) 以 (x,y) 为左上角、w/h 为宽高；pin=(x,y) 为画面点；arrow=(x1,y1 -> x2,y2) 从起点指向目标。矩形框默认不限定为局部蒙版，请按分类与文字意图决定是运镜/构图还是局部处理。";

function formatPromptBox(box: ReviewBox, category?: string | null): string {
  const coords = `box=(x=${box.x.toFixed(2)}, y=${box.y.toFixed(2)}, w=${box.w.toFixed(2)}, h=${box.h.toFixed(2)})`;
  if (category === "运镜/构图") {
    return `镜头构图框 ${coords}（目标取景构图范围，可缩放/平移整幅画面对齐该框）`;
  }
  if (category === "局部修改") {
    return `局部修改框 ${coords}（仅作用于该框内区域的局部处理，避免误伤框外）`;
  }
  return `画面矩形框 ${coords}（以批注文字为准，可能是镜头构图框或局部关注区）`;
}

function buildMultiNoteGuidance(
  timedItems: ReadonlyArray<{
    box?: ReviewBox | null;
    category?: string | null;
  }>,
): string | null {
  const framingItems = timedItems.filter(
    (item) => item.category === "运镜/构图",
  );
  if (framingItems.length >= 2) {
    return "运镜/构图序列：同属「运镜/构图」分类的标注已按时间顺序排列，请视为同一组连续镜头关键帧——带框标注作为该时间点的目标构图框，相邻关键帧之间平滑过渡（默认缓入缓出 ease-in-out；若文字注明匀速、跳切或其他缓动则以文字为准）；同序列中的无框标注（如恢复全景/全画幅）表示平滑回到全画幅（scale=1、居中）。";
  }
  if (timedItems.length >= 2 && timedItems.some((item) => Boolean(item.box))) {
    return "多条标注关系：以上按时间顺序排列的标注若针对同一镜头/主体的连续变化（如推拉摇移、构图切换、缩放关键帧），请按时间顺序作为连续关键帧平滑过渡（默认缓入缓出 ease-in-out，若文字另有指定则以文字为准），其中无框标注若意图恢复全景则回到全画幅；若各条标注彼此独立，则逐条分别处理。";
  }
  return null;
}

export function buildCutReviewPrompt(
  pending: readonly CutReviewPromptItem[],
  meta: CutReviewPromptMeta,
): string {
  const safeFps = normalizeFps(meta.fps);
  const hasShapes = pending.some(
    (item) => Boolean(item.box || item.pin || item.arrow),
  );
  const lines: string[] = [
    "请根据「成片审阅」中的人工批注修改当前时间线成片。",
    "",
    `时间线：${meta.timelineName || "当前时间线"}（timelineId=${meta.timelineId}，${safeFps}fps）`,
    `待处理批注共 ${pending.length} 条：`,
  ];
  if (hasShapes) lines.push(COORD_LEGEND_LINE);
  pending.forEach((item, index) => {
    const parts = [`${index + 1}.`];
    if (item.anchor === "item") {
      parts.push(`[跟随片段${item.itemLabel ? `：${item.itemLabel}` : ""}]`);
    } else {
      parts.push("[时间点]");
    }
    parts.push(
      item.durationFrames > 0
        ? `时间线 ${formatTimelineTimecode(item.frame, safeFps)} - ${formatTimelineTimecode(item.frame + item.durationFrames, safeFps)}（第 ${item.frame} 帧起，共 ${item.durationFrames} 帧）`
        : `时间线 ${formatTimelineTimecode(item.frame, safeFps)}（第 ${item.frame} 帧）`,
    );
    if (item.arrow) {
      parts.push(
        `画面箭头 arrow=(x1=${item.arrow.x1.toFixed(2)}, y1=${item.arrow.y1.toFixed(2)} -> x2=${item.arrow.x2.toFixed(2)}, y2=${item.arrow.y2.toFixed(2)})`,
      );
    }
    if (item.pin) {
      parts.push(
        `画面位置点 pin=(x=${item.pin.x.toFixed(2)}, y=${item.pin.y.toFixed(2)})`,
      );
    }
    if (item.box) {
      parts.push(formatPromptBox(item.box, item.category));
    }
    if (item.hidden) parts.push("（当前片段裁剪/变速后该批注位置不可见）");
    if (item.category) parts.push(`分类：${item.category}`);
    parts.push(`内容：${item.text || "（无文字）"}`);
    parts.push(`markerId=${item.markerId}`);
    lines.push(parts.join(" "));
  });
  const requirements: string[] = [
    "先用 manage_markers list / preview_timeline 读取当前时间线的最新 markers 与每条批注当前的 startFrame、itemId 后再定位画面；不要沿用任何旧帧号。跟随片段(item)批注挂在片段上，片段移动/裁剪/分割时会自动跟随（分割可能复制出新的 marker id，片段被删除则批注消失）；时间点(timeline)批注会随 ripple 编辑平移或移除。",
    "按每条批注修改；无法直接完成的要说明原因，不要静默跳过，也不要删除 marker。每次对时间线做了会改变时长的编辑后，重新读一次 markers 确认批注位置/归属是否变化。",
  ];
  const sequenceRule = buildMultiNoteGuidance(pending);
  if (sequenceRule) requirements.push(sequenceRule);
  requirements.push(
    "每条批注的 marker note 是自描述结构：「【成片审阅·待处理】审阅v3｜对象=成片时间线(timelineId,名称)｜位置=时间线帧(动态：实际位置以工具当前返回的 startFrame 为准)｜锚点=跟随片段(itemId,名称,...) 或 时间点(时间线绝对帧,...)｜[标注=点/矩形框(...)｜标注说明=坐标定义]｜[分类=...]｜内容=...｜状态更新=...」；旧批注可能仍是「#pin=x,y」格式。修改完成后用 manage_markers update 只把前缀中的「待处理」改为「已处理」（即【成片审阅·已处理】），其余字段（对象/位置/锚点/标注/标注说明/分类/内容，或旧格式的 #pin 与正文）保持原样，marker 颜色同步改为 green。",
    "如果编辑过程中某条待处理批注被宿主随片段/区间删除或移动，请在汇报中说明；完成后用中文逐条汇报处理结果。",
  );
  lines.push("", "执行要求：");
  requirements.forEach((rule, idx) => lines.push(`${idx + 1}. ${rule}`));
  return lines.join("\n");
}
