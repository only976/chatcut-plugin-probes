/**
 * Review-note conventions for asset review (bound to source assets).
 *
 * Records are native project timeline markers targeting an asset:
 *   target: { kind: "asset", assetId }
 *   id:     asset-review:<assetId>:f<sourceFrame>:<uuid>
 *   note:   【素材审阅·待处理】@00:05.12 正文
 *           【素材审阅·已处理】@00:05.12 正文
 *   color:  yellow = open, green = resolved
 *   startFrame = source-asset frame (source clock), not a timeline frame.
 *
 * AI can read them via preview_timeline (kind "marker", scope "asset", with
 * assetId + note + startFrame) and manage_markers (note prefix and id carry
 * the review type and asset id).
 */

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

export function formatAssetReviewNote(
  resolved: boolean,
  sourceFrame: number,
  fps: number,
  text: string,
): string {
  const status = resolved ? "已处理" : "待处理";
  const tc = formatSourceTimecode(sourceFrame, fps);
  return `【素材审阅·${status}】@${tc} ${text.trim()}`;
}

export function parseAssetReviewNote(note: unknown): {
  resolved: boolean;
  timecode: string | null;
  text: string;
} | null {
  if (typeof note !== "string") return null;
  const match = note.match(
    /^【素材审阅·(待处理|已处理)】\s*(?:@(\d{2}:\d{2}(?:\.\d{1,2})?)\s+)?([\s\S]*)$/,
  );
  if (!match) return null;
  return {
    resolved: match[1] === "已处理",
    timecode: match[2] ?? null,
    text: match[3] ?? "",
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
      sourceFrame,
    };
  }
  const text = typeof marker.note === "string" ? marker.note.trim() : "";
  return {
    assetId,
    resolved: marker.color === "green",
    text,
    sourceFrame,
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
