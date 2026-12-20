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

export const REVIEW_TAGS = [
  "运镜/构图",
  "局部修改",
  "画面",
  "字幕",
  "声音",
  "节奏",
  "其他",
] as const;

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
  t?: (key: string, params?: Record<string, string | number>) => string,
): string {
  const openCount = items.filter((i) => !i.resolved).length;
  const doneCount = items.length - openCount;
  const summary = t
    ? t("export.summary", { total: items.length, open: openCount, done: doneCount })
    : `共 ${items.length} 条（待处理 ${openCount} · 已处理 ${doneCount}）`;
  const headerLine = t
    ? t("export.mdHeader")
    : "| # | 状态 | 时间码 | 位置类型 | 分类 | 画面标注 | 修改意见 |";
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
    : ["序号", "状态", "入点时间码", "出点时间码", "源帧号", "区间帧数", "位置类型", "分类", "画面标注", "修改意见", "素材来源"];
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

export type AssetReviewPromptItem = {
  markerId: string;
  general: boolean;
  sourceFrame: number;
  durationFrames: number;
  pin?: ReviewPin | null;
  box?: ReviewBox | null;
  arrow?: ReviewArrow | null;
  category?: string | null;
  text: string;
  timelineId: string;
  timelineName: string;
};

export type AssetReviewPromptMeta = {
  asset?: {
    id: string;
    label: string;
    meta?: string | null;
  } | null;
  timelineId: string;
  timelineName?: string | null;
  fps: number;
  clips?: ReadonlyArray<{
    id?: string | null;
    startFrame: number;
    durationFrames: number;
  }>;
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

export function buildAssetReviewPrompt(
  items: readonly AssetReviewPromptItem[],
  meta: AssetReviewPromptMeta,
): string {
  const safeFps = normalizeFps(meta.fps);
  const lines: string[] = [
    "请根据「素材审阅」中的人工标注修改当前项目成片。",
    "",
  ];
  if (meta.asset) {
    lines.push(
      `审阅素材：${meta.asset.label}（assetId=${meta.asset.id}${meta.asset.meta ? `，${meta.asset.meta}` : ""}，${safeFps}fps）`,
    );
    const clips = meta.clips ?? [];
    if (clips.length > 0) {
      lines.push(
        `当前时间线「${meta.timelineName || "当前时间线"}」引用该素材的片段：${clips
          .map(
            (item) =>
              `${item.id ?? "?"}（时间线第 ${item.startFrame} 帧起，持续 ${item.durationFrames} 帧）`,
          )
          .join("；")}`,
      );
    } else {
      lines.push("当前时间线暂未引用该素材（如已放入时间线请在修改前自行确认）。");
    }
  }
  const timedItems = items.filter((item) => !item.general);
  const hasShapes = timedItems.some(
    (item) => Boolean(item.box || item.pin || item.arrow),
  );
  lines.push("", `待处理标注共 ${items.length} 条：`);
  if (hasShapes) lines.push(COORD_LEGEND_LINE);
  items.forEach((item, index) => {
    const parts: string[] = [`${index + 1}.`];
    if (item.general) {
      parts.push("[整条素材意见]");
    } else {
      parts.push(
        item.durationFrames > 0
          ? `[源素材 ${formatSourceTimecode(item.sourceFrame, safeFps)}-${formatSourceTimecode(item.sourceFrame + item.durationFrames, safeFps)} / 源帧 ${item.sourceFrame} 起共 ${item.durationFrames} 帧]`
          : `[源素材 ${formatSourceTimecode(item.sourceFrame, safeFps)} / 源帧 ${item.sourceFrame}]`,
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
    }
    if (item.category) parts.push(`分类：${item.category}`);
    parts.push(`内容：${item.text || "（无文字）"}`);
    parts.push(`markerId=${item.markerId}`);
    if (item.timelineId !== meta.timelineId) {
      parts.push(`（该 marker 存于时间线 ${item.timelineName}）`);
    }
    lines.push(parts.join(" "));
  });
  const requirements: string[] = [
    "先用原生工具查看当前时间线及引用该素材的片段，按源帧 ↔ 时间线帧换算定位到对应画面后再修改；同一素材被多处引用时逐处检查。",
    "按每条标注修改；无法直接完成的要说明原因，不要静默跳过，也不要删除标注。",
  ];
  const sequenceRule = buildMultiNoteGuidance(timedItems);
  if (sequenceRule) requirements.push(sequenceRule);
  requirements.push(
    "批注 marker 的 note 是自描述结构：「【素材审阅·待处理】审阅v3｜对象=素材(...)｜位置=源帧f(时间码@fps)｜[标注=点/矩形框(...)｜标注说明=坐标定义]｜[分类=...]｜内容=...｜状态更新=...」；旧批注可能仍是「@时间码 #pin=… / #box=x,y,w,h」格式。修改完成后用 manage_markers update 只把前缀中的「待处理」改为「已处理」（即【素材审阅·已处理】），其余字段（对象/位置/标注/标注说明/分类/内容，或旧格式的 @时间码/#pin/#box/正文）保持原样，marker 颜色同步改为 green。若 marker 不在当前时间线而工具无法直接更新，请在对应片段所在时间线处理或明确说明。",
    "完成后用中文逐条汇报处理结果。",
  );
  lines.push("", "执行要求：");
  requirements.forEach((rule, idx) => lines.push(`${idx + 1}. ${rule}`));
  return lines.join("\n");
}
