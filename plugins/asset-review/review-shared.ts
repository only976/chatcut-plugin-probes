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
export type ReviewArrow = { x1: number; y1: number; x2: number; y2: number };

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
const ARROW_DEF =
  "画面整帧左上角为原点，x向右/y向下，按整帧宽高归一化到0~1；箭头从起点(x1,y1)指向终点(x2,y2)";

export function formatAssetReviewNote(
  resolved: boolean,
  sourceFrame: number,
  fps: number,
  text: string,
  options: {
    general?: boolean;
    pin?: ReviewPin | null;
    box?: ReviewBox | null;
    arrow?: ReviewArrow | null;
    durationFrames?: number;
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
  const safeFps = normalizeFps(fps);
  const dur = Math.max(0, Math.round(Number(options.durationFrames) || 0));
  if (options.general) {
    parts.push("位置=整条素材(不绑定帧)");
  } else {
    parts.push(
      `位置=源帧${Math.max(0, Math.round(sourceFrame))}(${formatSourceTimecode(sourceFrame, safeFps)}@${safeFps}fps)`,
    );
    if (dur > 0) {
      parts.push(
        `区间=${formatSourceTimecode(sourceFrame, safeFps)}-${formatSourceTimecode(sourceFrame + dur, safeFps)}(共${dur}帧)`,
      );
    }
    if (options.arrow) {
      const a = options.arrow;
      parts.push(
        `标注=箭头(x1=${clamp01(a.x1).toFixed(3)},y1=${clamp01(a.y1).toFixed(3)},x2=${clamp01(a.x2).toFixed(3)},y2=${clamp01(a.y2).toFixed(3)})`,
      );
      parts.push(`标注说明=${ARROW_DEF}`);
    } else if (options.box) {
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

export function parseAssetReviewNote(note: unknown): {
  resolved: boolean;
  timecode: string | null;
  pin: ReviewPin | null;
  box: ReviewBox | null;
  arrow: ReviewArrow | null;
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
    let arrow: ReviewArrow | null = null;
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
        arrow = shape.arrow;
      } else if (segment.startsWith("分类=")) {
        category = sanitizeTag(segment.slice(3));
      } else if (segment.startsWith("内容=")) {
        text = segment.slice(3);
      }
    }
    if (!timecode && !general) general = false;
    return { resolved, timecode, pin, box, arrow, general, category, text };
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
    arrow: null,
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
  durationFrames: number;
  general: boolean;
  pin: ReviewPin | null;
  box: ReviewBox | null;
  arrow: ReviewArrow | null;
  category: string | null;
} | null {
  if (!isAssetReviewMarker(marker)) return null;
  const assetId = marker.target?.assetId ?? "";
  const parsed = parseAssetReviewNote(marker.note);
  const sourceFrame = Math.max(
    0,
    Math.round(Number(marker.startFrame) || 0),
  );
  const durationFrames = Math.max(
    0,
    Math.round(Number(marker.durationFrames) || 0),
  );
  if (parsed) {
    return {
      assetId,
      resolved: parsed.resolved,
      text: parsed.text,
      sourceFrame: parsed.general ? 0 : sourceFrame,
      durationFrames: parsed.general ? 0 : durationFrames,
      general: parsed.general,
      pin: parsed.pin,
      box: parsed.box,
      arrow: parsed.arrow,
      category: parsed.category,
    };
  }
  const text = typeof marker.note === "string" ? marker.note.trim() : "";
  return {
    assetId,
    resolved: marker.color === "green",
    text,
    sourceFrame,
    durationFrames,
    general: false,
    pin: null,
    box: null,
    arrow: null,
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

export function rewriteAssetReviewNoteContent(
  note: unknown,
  options: {
    text: string;
    category?: string | null;
    durationFrames?: number;
    fps?: number;
    sourceFrame?: number;
  },
): string {
  const safeText = options.text.trim().replace(/｜/g, "|");
  const tag = sanitizeTag(options.category);
  const fps = normalizeFps(options.fps);
  const dur = options.durationFrames !== undefined ? Math.max(0, Math.round(options.durationFrames)) : undefined;
  if (typeof note === "string" && /^【素材审阅·(待处理|已处理)】\s*审阅v3[｜|]/.test(note.trim())) {
    const trimmed = note.trim();
    const headerMatch = trimmed.match(/^(【素材审阅·(?:待处理|已处理)】\s*审阅v3[｜|])\s*([\s\S]*)$/);
    if (headerMatch) {
      const prefix = headerMatch[1];
      const segments = headerMatch[2].split("｜").filter((seg) => {
        if (seg.startsWith("分类=")) return false;
        if (seg.startsWith("内容=")) return false;
        if (dur !== undefined && seg.startsWith("区间=")) return false;
        if (seg === STATUS_TAIL) return false;
        return seg.trim().length > 0;
      });
      if (dur !== undefined && dur > 0 && options.sourceFrame !== undefined) {
        const rangeSeg = `区间=${formatSourceTimecode(options.sourceFrame, fps)}-${formatSourceTimecode(options.sourceFrame + dur, fps)}(共${dur}帧)`;
        const posIdx = segments.findIndex((s) => s.startsWith("位置="));
        segments.splice(posIdx >= 0 ? posIdx + 1 : 1, 0, rangeSeg);
      }
      if (tag) segments.push(`分类=${tag}`);
      segments.push(`内容=${safeText}`);
      segments.push(STATUS_TAIL);
      return `${prefix}${segments.join("｜")}`;
    }
  }
  const parsed = parseAssetReviewNote(note);
  const status = parsed?.resolved ? "已处理" : "待处理";
  return `【素材审阅·${status}】${tag ? `[${tag}] ` : ""}${safeText}`;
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
): string {
  const openCount = items.filter((i) => !i.resolved).length;
  const doneCount = items.length - openCount;
  const lines: string[] = [
    `# ${meta.title}`,
    "",
    `> ${meta.subtitle} ｜ 共 ${items.length} 条（待处理 ${openCount} · 已处理 ${doneCount}）`,
    "",
    "| # | 状态 | 时间码 | 位置类型 | 分类 | 画面标注 | 修改意见 |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const item of items) {
    const status = item.resolved ? "✅ 已处理" : "🔴 待处理";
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
): string {
  const header = ["序号", "状态", "入点时间码", "出点时间码", "源帧号", "区间帧数", "位置类型", "分类", "画面标注", "修改意见", "素材来源"];
  const rows = [header.map(csvCell).join(",")];
  for (const item of items) {
    rows.push(
      [
        item.index,
        item.resolved ? "已处理" : "待处理",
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
