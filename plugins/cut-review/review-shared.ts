/**
 * Shared review-note conventions for the review plugins.
 *
 * Records are native project timeline markers so the built-in Agent can read
 * and edit them with its own marker tools:
 * - cut review: markers targeted at the timeline or at a clip item.
 * - asset review: markers targeted at an asset (id carries the asset id).
 *
 * Human-visible status and optional on-frame pin are encoded in the marker
 * note prefix:
 *   【成片审阅·待处理】正文
 *   【成片审阅·待处理】#pin=0.48,0.62 正文
 *   【素材审阅·已处理】@00:05.12 正文
 * The marker color mirrors the status for native UI (red/yellow -> open,
 * green -> resolved). Marker ids are prefixed so the plugin can still find
 * its records after the note is edited by the Agent.
 */

export type ReviewCategory = "asset" | "cut";
export type ReviewPin = { x: number; y: number };

export const REVIEW_CATEGORY_LABEL: Record<ReviewCategory, string> = {
  asset: "素材审阅",
  cut: "成片审阅",
};

export const REVIEW_OPEN_LABEL = "待处理";
export const REVIEW_RESOLVED_LABEL = "已处理";

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function formatReviewNote(
  category: ReviewCategory,
  resolved: boolean,
  text: string,
  pin?: ReviewPin | null,
): string {
  const label = REVIEW_CATEGORY_LABEL[category];
  const status = resolved ? REVIEW_RESOLVED_LABEL : REVIEW_OPEN_LABEL;
  const pinToken = pin
    ? `#pin=${clamp01(pin.x).toFixed(2)},${clamp01(pin.y).toFixed(2)} `
    : "";
  return `【${label}·${status}】${pinToken}${text.trim()}`;
}

export type ParsedReviewNote = {
  category: ReviewCategory;
  resolved: boolean;
  text: string;
  pin: ReviewPin | null;
};

export function parseReviewNote(note: unknown): ParsedReviewNote | null {
  if (typeof note !== "string") return null;
  const match = note.match(
    /^【(素材审阅|成片审阅)·(待处理|已处理)】\s*(?:#pin=([0-9.]+),([0-9.]+)\s*)?([\s\S]*)$/,
  );
  if (!match) return null;
  const pinX = match[3] !== undefined ? Number(match[3]) : NaN;
  const pinY = match[4] !== undefined ? Number(match[4]) : NaN;
  return {
    category: match[1] === "素材审阅" ? "asset" : "cut",
    resolved: match[2] === "已处理",
    text: match[5] ?? "",
    pin:
      Number.isFinite(pinX) && Number.isFinite(pinY)
        ? { x: clamp01(pinX), y: clamp01(pinY) }
        : null,
  };
}

export function reviewMarkerOpenColor(category: ReviewCategory): string {
  return category === "asset" ? "yellow" : "red";
}

export function reviewMarkerResolvedColor(): string {
  return "green";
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
  if (marker.name === REVIEW_CATEGORY_LABEL.cut) return true;
  return parseReviewNote(marker.note)?.category === "cut";
}

export function readCutReviewMarker(marker: ReviewMarkerLike): {
  resolved: boolean;
  text: string;
  pin: ReviewPin | null;
} | null {
  if (!isCutReviewMarker(marker)) return null;
  const parsed = parseReviewNote(marker.note);
  if (parsed?.category === "cut") {
    return { resolved: parsed.resolved, text: parsed.text, pin: parsed.pin };
  }
  const text = typeof marker.note === "string" ? marker.note.trim() : "";
  return {
    resolved: marker.color === "green",
    text,
    pin: null,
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
  if (marker.name === REVIEW_CATEGORY_LABEL.asset) return true;
  return parseReviewNote(marker.note)?.category === "asset";
}

export function readAssetReviewMarker(marker: ReviewMarkerLike): {
  assetId: string;
  resolved: boolean;
  text: string;
} | null {
  if (!isAssetReviewMarker(marker)) return null;
  const assetId = marker.target?.assetId ?? "";
  const parsed = parseReviewNote(marker.note);
  if (parsed?.category === "asset") {
    return { assetId, resolved: parsed.resolved, text: parsed.text };
  }
  const text = typeof marker.note === "string" ? marker.note.trim() : "";
  return {
    assetId,
    resolved: marker.color === "green",
    text,
  };
}

// ---------------------------------------------------------------------------
// Item-marker timing (constant-speed forward clips and clip-local items).
// Mirrors the host's marker timing semantics closely enough for display and
// jump. Curve-speed or reversed clips fall back to timeline markers on create.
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

/** Whether a clip can carry an item marker at this exact timeline frame. */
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

/** Timeline frame -> marker startFrame in the clip's own marker clock. */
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

/** Marker startFrame -> timeline frame for display and jump. */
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

/** Whether the clip's current trim still shows this item marker. */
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
