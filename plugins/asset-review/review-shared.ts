/**
 * Review-note conventions for asset review (bound to source assets).
 *
 * Records are native project timeline markers targeting an asset:
 *   target:     { kind: "asset", assetId }
 *   id:         asset-review:<assetId>:<f<sourceFrame> | g>:<uuid>
 *   startFrame: source-asset frame (source clock); 0 for general notes
 *   note:       【素材审阅·待处理】@00:05.12 #pin=0.48,0.62 正文
 *               【素材审阅·已处理】@00:05.12 正文
 *               【素材审阅·待处理】正文                  (general note)
 *   color:      yellow = open, green = resolved
 *
 * The `@timecode` and optional `#pin=x,y` tokens are readable annotations for
 * the Agent; the plugin computes the authoritative timecode from startFrame.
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

export function formatAssetReviewNote(
  resolved: boolean,
  sourceFrame: number,
  fps: number,
  text: string,
  options: {
    general?: boolean;
    pin?: ReviewPin | null;
    box?: ReviewBox | null;
  } = {},
): string {
  const status = resolved ? "已处理" : "待处理";
  const prefix = `【素材审阅·${status}】`;
  if (options.general) return `${prefix}${text.trim()}`;
  const tc = formatSourceTimecode(sourceFrame, fps);
  const mark = options.box
    ? ` #box=${clamp01(options.box.x).toFixed(2)},${clamp01(options.box.y).toFixed(2)},${clamp01(options.box.w).toFixed(2)},${clamp01(options.box.h).toFixed(2)}`
    : options.pin
      ? ` #pin=${clamp01(options.pin.x).toFixed(2)},${clamp01(options.pin.y).toFixed(2)}`
      : "";
  return `${prefix}@${tc}${mark} ${text.trim()}`;
}

export function parseAssetReviewNote(note: unknown): {
  resolved: boolean;
  timecode: string | null;
  pin: ReviewPin | null;
  box: ReviewBox | null;
  general: boolean;
  text: string;
} | null {
  if (typeof note !== "string") return null;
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
  const box =
    [boxX, boxY, boxW, boxH].every(Number.isFinite)
      ? {
          x: clamp01(boxX),
          y: clamp01(boxY),
          w: clamp01(boxW),
          h: clamp01(boxH),
        }
      : null;
  return {
    resolved: match[1] === "已处理",
    timecode,
    pin,
    box,
    general: timecode === null,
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
  };
}

export function itemCoversFrame(
  item: ReviewMarkerItem,
  frame: number,
): boolean {
  const start = Number(item.startFrame);
  const end = start + Number(item.durationFrames);
  return frame >= start && frame < end;
}
