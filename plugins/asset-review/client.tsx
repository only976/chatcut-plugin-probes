import { CATALOGS } from "./i18n";
import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PlaybackController,
  PluginClientContext,
  SelectionTarget,
  TimelineItemOverlayProps,
} from "@chatcut/plugin";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  buildAssetReviewPrompt as buildAssetReviewPromptShared,
  formatReviewCsv,
  formatReviewMarkdown,
  formatSourceTimecode,
  itemCoversFrame,
  normalizeFps,
  parseTimecodeBatchImport,
  readAssetReviewMarker,
  REVIEW_TAGS,
  type ReviewArrow,
  type ReviewBox,
  type ReviewExportItem,
  type ReviewMarkerItem,
  type ReviewMarkerLike,
  type ReviewPin,
} from "./review-shared";

export const inject = [
  "project",
  "slots",
  "playback",
  "selection",
  "sessions",
  "locale",
  "remote",
  "fileActions",
];

type AssetLike = {
  id: string;
  name?: string;
  filename?: string;
  type?: string;
  hidden?: boolean;
  duration?: number;
  hasAudio?: boolean;
  width?: number;
  height?: number;
  sortOrder?: number;
};

type TimelineItem = ReviewMarkerItem & {
  assetId?: string;
  trackId?: string;
};

type TimelineLike = {
  id: string;
  name?: string;
  markers?: ReviewMarkerLike[];
  items?: Record<string, TimelineItem>;
  videoTracks?: { id?: string; items?: string[] }[];
  audioTracks?: { id?: string; items?: string[] }[];
};

type AssetReviewItem = {
  markerId: string;
  timelineId: string;
  timelineName: string;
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
};

type AnyAsset = MemoryProjectModel["assets"][string];
type AnyItem = MemoryProjectModel["timelines"][string]["items"][string];

const MEDIA_TYPES = new Set(["video", "audio"]);

function isReviewableAsset(asset: AssetLike | undefined): asset is AssetLike {
  return (
    Boolean(asset) &&
    MEDIA_TYPES.has(String(asset!.type ?? "")) &&
    asset!.hidden !== true
  );
}

const TYPE_LABEL: Record<string, string> = {
  video: "视频",
  audio: "音频",
};

function timelinesOf(snap: MemoryProjectModel): TimelineLike[] {
  return Object.values(
    (snap.timelines ?? {}) as Record<string, TimelineLike | undefined>,
  ).filter((timeline): timeline is TimelineLike => Boolean(timeline));
}

function assetOf(
  snap: MemoryProjectModel,
  assetId: string | undefined,
): AssetLike | undefined {
  if (!assetId) return undefined;
  return (snap.assets as Record<string, AssetLike | undefined>)[assetId];
}

function assetLabel(asset: AssetLike | undefined): string {
  if (!asset) return "";
  return asset.name?.trim() || asset.filename?.trim() || asset.id.slice(0, 8);
}

function assetFrames(asset: AssetLike, fps: number): number {
  const durationUs = Number(asset.duration ?? 0);
  if (!Number.isFinite(durationUs) || durationUs <= 0) return 1;
  return Math.max(1, Math.floor((durationUs / 1_000_000) * fps));
}

function formatSeconds(microseconds: number): string {
  const seconds = microseconds / 1_000_000;
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function readAssetReviewItems(snap: MemoryProjectModel): AssetReviewItem[] {
  const items: AssetReviewItem[] = [];
  for (const timeline of timelinesOf(snap)) {
    for (const marker of timeline.markers ?? []) {
      const view = readAssetReviewMarker(marker);
      if (!view) continue;
      if (!assetOf(snap, view.assetId)) continue;
      items.push({
        markerId: marker.id,
        timelineId: timeline.id,
        timelineName: timeline.name?.trim() || "",
        assetId: view.assetId,
        resolved: view.resolved,
        text: view.text,
        sourceFrame: view.sourceFrame,
        durationFrames: view.durationFrames,
        general: view.general,
        pin: view.pin,
        box: view.box,
        arrow: view.arrow,
        category: view.category,
      });
    }
  }
  return items;
}

function openReviewCount(snap: MemoryProjectModel, assetId: string): number {
  let count = 0;
  for (const timeline of timelinesOf(snap)) {
    for (const marker of timeline.markers ?? []) {
      const view = readAssetReviewMarker(marker);
      if (view && view.assetId === assetId && !view.resolved) count += 1;
    }
  }
  return count;
}

function pickItemAtFrame(
  timeline: TimelineLike,
  frame: number,
): { itemId: string; item: TimelineItem } | null {
  for (const track of [
    ...(timeline.videoTracks ?? []),
    ...(timeline.audioTracks ?? []),
  ]) {
    for (const itemId of track.items ?? []) {
      const item = timeline.items?.[itemId];
      if (!item || item.enabled === false || !item.assetId) continue;
      if (itemCoversFrame(item, frame)) return { itemId, item };
    }
  }
  return null;
}

/** Minimal single-asset draft model for the independent preview Player. */
function makeAssetPreviewModel(
  snapshot: Readonly<MemoryProjectModel>,
  assetId: string,
): MemoryProjectModel | null {
  const asset = snapshot.assets[assetId] as
    | (AnyAsset & { hasAudio?: boolean; width?: number; height?: number })
    | undefined;
  if (!asset || (asset.type !== "video" && asset.type !== "audio")) return null;
  const fps = normalizeFps(snapshot.frameRate);
  const base =
    snapshot.timelines[snapshot.state.timelineId] ??
    Object.values(snapshot.timelines)[0];
  const baseCompWidth = Number(base?.compositionWidth) || 1920;
  const baseCompHeight = Number(base?.compositionHeight) || 1080;
  const rawWidth = Number(asset.width) || 0;
  const rawHeight = Number(asset.height) || 0;
  let compWidth = baseCompWidth;
  let compHeight = baseCompHeight;
  if (asset.type === "video" && rawWidth > 0 && rawHeight > 0) {
    // Match the preview composition to the clip's own aspect ratio so the
    // stage shows the full frame without letterboxing and annotation pins map
    // 1:1 onto the visible picture. Keep coordinates bounded to ~1920.
    const fit = Math.min(1, 1920 / rawWidth, 1920 / rawHeight);
    compWidth = Math.max(1, Math.round(rawWidth * fit));
    compHeight = Math.max(1, Math.round(rawHeight * fit));
  }
  const durationFrames = assetFrames(asset as AssetLike, fps);

  let model: MemoryProjectModel;
  try {
    model = structuredClone(snapshot) as MemoryProjectModel;
  } catch {
    return null;
  }

  const timelineId = `asset-review-preview:${asset.id}`;
  const items: Record<string, AnyItem> = {};
  const videoTracks: unknown[] = [];
  const audioTracks: unknown[] = [];

  if (asset.type === "video") {
    const videoId = `${timelineId}:video`;
    const displayWidth = compWidth;
    const displayHeight = compHeight;
    const videoItem = {
      assetId: asset.id,
      composite: {
        blendingMode: "normal",
        borderRadius: 0,
        enabled: true,
        opacity: 1,
      },
      crop: { bottom: 0, enabled: true, left: 0, right: 0, top: 0 },
      durationFrames,
      fadeInDurationFrames: 0,
      fadeOutDurationFrames: 0,
      id: videoId,
      keepAspectRatio: true,
      sourceIn: 0,
      startFrame: 0,
      transform: {
        enabled: true,
        height: displayHeight,
        left: 0,
        rotation: 0,
        top: 0,
        width: displayWidth,
      },
      type: "video",
    };
    items[videoId] = videoItem as unknown as AnyItem;
    videoTracks.push({
      hidden: false,
      id: `${timelineId}:video-track`,
      items: [videoId],
      locked: false,
      muted: false,
      name: null,
      type: "video",
    });
  }

  if (asset.type === "audio" || asset.hasAudio) {
    const audioId = `${timelineId}:audio`;
    const audioItem = {
      assetId: asset.id,
      audioPitchMode: "preservePitch",
      durationFrames,
      fadeInDurationFrames: 0,
      fadeOutDurationFrames: 0,
      id: audioId,
      sourceIn: 0,
      startFrame: 0,
      type: "audio",
      volume: { enabled: true, level: 0 },
    };
    items[audioId] = audioItem as unknown as AnyItem;
    audioTracks.push({
      hidden: false,
      id: `${timelineId}:audio-track`,
      items: [audioId],
      locked: false,
      muted: false,
      name: null,
      type: "audio",
    });
  }

  const previewTimeline = {
    audioEffects: [],
    audioTracks,
    audioTransitions: [],
    captionSettings: { enabled: false },
    captionTracks: [],
    compositionHeight: compHeight,
    compositionWidth: compWidth,
    hidden: true,
    id: timelineId,
    items,
    markers: [],
    name: asset.name || asset.id,
    order: 0,
    originalAspectRatio: compWidth / compHeight,
    pixelEffects: [],
    pixelTransitions: [],
    projectId: snapshot.projectId,
    smoothAudioCuts: true,
    type: "timeline",
    videoTracks,
  };
  model.readOnly = true;
  model.state = {
    ...model.state,
    activeCaptionCardId: null,
    activeCaptionTrackId: null,
    selectedEffectIds: [],
    selectedGap: null,
    selectedItemIds: [],
    selectedTransitionId: null,
    timelineId,
    zone: null,
  };
  model.timelines = {
    [timelineId]:
      previewTimeline as unknown as MemoryProjectModel["timelines"][string],
  };
  return model;
}


const ASSET_REVIEW_CSS = `
.ar-root { box-sizing: border-box; width: 100%; position: relative; display: flex; flex-direction: column; gap: 8px; height: 100%; min-height: 0; overflow: hidden; padding: 10px; background: var(--background); color: var(--text-primary); font-size: 12px; }
.ar-root.is-fullscreen, .ar-root.is-fullscreen:popover-open { position: fixed; inset: 40px 0 0 0; width: 100vw; height: calc(100vh - 40px); max-width: none; max-height: none; margin: 0; border: 0; border-top: 1px solid var(--divider); padding: 10px 12px; background: var(--background); color: var(--text-primary); z-index: 99900; overflow: hidden; box-sizing: border-box; }
.ar-topbar { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; }
.ar-topbar-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 28px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
.ar-topbar-row::-webkit-scrollbar { display: none; }
.ar-topbar-sub { display: flex; align-items: center; gap: 6px; height: 26px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
.ar-topbar-sub::-webkit-scrollbar { display: none; }
.ar-title { margin: 0; font-size: 13px; font-weight: 600; letter-spacing: 0.01em; color: var(--text-primary); white-space: nowrap; flex-shrink: 0; }
.ar-topmeta { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; justify-content: flex-end; flex-shrink: 0; }
.ar-count { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px; border: 1px solid var(--divider); background: var(--surface-raised); font-size: 10.5px; font-variant-numeric: tabular-nums; color: var(--text-secondary); white-space: nowrap; }
.ar-count.is-open { color: #b45309; background: color-mix(in oklab, #f59e0b 12%, var(--surface-raised)); border-color: color-mix(in oklab, #f59e0b 30%, transparent); }
.ar-count.is-done { color: #047857; background: color-mix(in oklab, #10b981 11%, var(--surface-raised)); border-color: color-mix(in oklab, #10b981 26%, transparent); }
.ar-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; height: 26px; padding: 0 9px; border-radius: 6px; border: 1px solid var(--divider); background: var(--surface-raised); color: var(--text-secondary); font: inherit; font-size: 11px; font-weight: 500; line-height: 1; cursor: pointer; white-space: nowrap; transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease; }
.ar-btn:hover:not(:disabled) { color: var(--text-primary); border-color: var(--divider-strong); background: var(--surface-overlay); }
.ar-btn:disabled { opacity: 0.42; cursor: default; }
.ar-btn.is-primary { background: var(--primary); border-color: var(--primary); color: var(--primary-foreground, #ffffff); }
.ar-btn.is-primary:hover:not(:disabled) { background: var(--primary); color: var(--primary-foreground, #ffffff); filter: brightness(0.95); }
.ar-btn.is-active { background: color-mix(in oklab, var(--primary) 12%, var(--surface-raised)); border-color: color-mix(in oklab, var(--primary) 46%, transparent); color: var(--text-primary); }
.ar-btn.is-ghost { background: transparent; border-color: transparent; }
.ar-btn.is-ghost:hover:not(:disabled) { background: var(--surface-overlay); border-color: var(--divider); }
.ar-btn.is-danger:hover:not(:disabled) { color: #dc2626; border-color: color-mix(in oklab, #ef4444 35%, transparent); background: color-mix(in oklab, #ef4444 8%, transparent); }
.ar-btn.is-icon { width: 26px; padding: 0; font-size: 13px; }
.ar-aibar { flex: 0 0 auto; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 7px 9px; border: 1px solid var(--divider); border-radius: 8px; background: var(--surface-raised); font-size: 11px; color: var(--text-secondary); }
.ar-aibar-text { flex: 1 1 220px; min-width: 0; line-height: 1.45; }
.ar-select { height: 26px; max-width: 170px; border: 1px solid var(--divider); border-radius: 6px; background: var(--background); color: var(--text-primary); font: inherit; font-size: 11px; padding: 0 6px; }
.ar-toast { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); z-index: 60; max-width: 86%; padding: 5px 10px; border-radius: 7px; border: 1px solid var(--divider); background: var(--surface-overlay); color: var(--text-secondary); font-size: 11px; line-height: 1.45; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.14); pointer-events: none; text-align: center; }
.ar-toast.is-error { border-color: color-mix(in oklab, #ef4444 35%, transparent); background: color-mix(in oklab, #ef4444 10%, var(--surface-overlay)); color: #dc2626; }
.ar-grid-wide { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: 196px minmax(0, 1fr) clamp(260px, 32%, 340px); gap: 8px; overflow: hidden; }
.ar-grid-two { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) clamp(230px, 40%, 330px); gap: 8px; overflow: hidden; }
.ar-two { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; overflow: hidden; }
.ar-compact { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; overflow-x: hidden; padding-right: 2px; }
.ar-docked { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
.ar-docked .ar-comments { flex: 1 1 auto; min-height: 0; overflow: hidden; }
.ar-docked .ar-comments-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
.ar-fs-banner { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 11px; border-radius: 10px; border: 1px solid color-mix(in oklab, var(--primary) 34%, var(--divider)); border-left: 3px solid var(--primary); background: color-mix(in oklab, var(--primary) 9%, var(--surface-raised)); }
.ar-fs-banner-body { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.ar-fs-banner-title { font-size: 12px; font-weight: 600; color: var(--text-primary); line-height: 1.35; }
.ar-fs-badge { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 999px; font-size: 9.5px; font-weight: 600; background: color-mix(in oklab, var(--primary) 16%, transparent); color: var(--primary); margin-left: 6px; vertical-align: middle; }
.ar-fs-banner-desc { font-size: 10.5px; color: var(--text-secondary); line-height: 1.4; }
.ar-fs-banner .ar-btn { flex-shrink: 0; }
.ar-center { min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
.ar-compact .ar-center { flex: 0 0 auto; overflow: visible; }
.ar-compact .ar-comments { flex: 0 0 auto; min-height: auto; overflow: visible; }
.ar-compact .ar-comments-list { flex: 0 0 auto; min-height: 0; overflow: visible; }
.ar-comments.is-short { overflow-y: auto; }
.ar-comments.is-short .ar-comments-list { flex: 0 0 auto; min-height: 0; overflow: visible; }
.ar-grid-wide .ar-comments:not(.is-short) .ar-comments-list, .ar-grid-two .ar-comments:not(.is-short) .ar-comments-list { min-height: 88px; }
.ar-assets, .ar-comments, .ar-viewer { border: 1px solid var(--divider); border-radius: 10px; background: var(--surface-raised); overflow: hidden; }
.ar-assets { min-height: 0; display: flex; flex-direction: column; }
.ar-pane-head { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--divider); font-size: 11px; font-weight: 600; color: var(--text-secondary); }
.ar-pane-count { font-weight: 500; font-size: 10.5px; color: var(--text-tertiary); font-variant-numeric: tabular-nums; }
.ar-assets-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 6px; display: flex; flex-direction: column; gap: 4px; }
.ar-strip { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; min-height: 46px; overflow-x: auto; padding: 1px 1px 3px; }
.ar-strip .ar-asset { flex: 0 0 168px; width: 168px; flex-direction: row; align-items: center; padding: 4px 6px; gap: 6px; }
.ar-strip .ar-asset-thumb { flex: 0 0 56px; width: 56px; height: 32px; aspect-ratio: auto; }
.ar-strip .ar-asset-dur { display: none; }
.ar-strip .ar-asset-body { flex: 1 1 auto; min-width: 0; gap: 2px; padding: 0; }
.ar-strip .ar-asset-name { -webkit-line-clamp: 1; font-size: 10.5px; line-height: 1.25; }
.ar-asset { display: flex; flex-direction: column; gap: 5px; width: 100%; padding: 6px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background-color 120ms ease, border-color 120ms ease; }
.ar-asset:hover { background: var(--surface-overlay); }
.ar-asset.is-active { background: color-mix(in oklab, var(--primary) 9%, var(--surface-overlay)); border-color: color-mix(in oklab, var(--primary) 46%, transparent); }
.ar-asset-thumb { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 6px; overflow: hidden; background: var(--surface-base); border: 1px solid var(--divider); display: flex; align-items: center; justify-content: center; color: var(--text-tertiary); font-size: 13px; }
.ar-asset-thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.ar-asset-badge { position: absolute; top: 4px; right: 4px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: #f59e0b; color: #1c1917; font-size: 9.5px; font-weight: 700; line-height: 16px; text-align: center; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2); }
.ar-asset-dur { position: absolute; right: 4px; bottom: 4px; padding: 1px 4px; border-radius: 4px; background: rgba(10, 10, 12, 0.74); color: #ffffff; font-size: 9px; line-height: 1.35; font-variant-numeric: tabular-nums; }
.ar-asset-body { min-width: 0; display: flex; flex-direction: column; gap: 3px; padding: 0 1px 1px; }
.ar-asset-name { font-size: 11px; font-weight: 500; line-height: 1.35; color: var(--text-primary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.ar-asset-meta { display: flex; align-items: center; justify-content: space-between; gap: 4px; min-width: 0; font-size: 9.5px; color: var(--text-tertiary); white-space: nowrap; }
.ar-status { display: inline-flex; align-items: center; padding: 1px 5px; border-radius: 999px; font-size: 9px; font-weight: 600; line-height: 1.35; white-space: nowrap; }
.ar-status.is-open { background: color-mix(in oklab, #f59e0b 16%, transparent); color: #b45309; }
.ar-status.is-done { background: color-mix(in oklab, #10b981 14%, transparent); color: #047857; }
.ar-status.is-idle { background: var(--surface-base); color: var(--text-tertiary); font-weight: 500; }
.ar-viewer { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.ar-compact .ar-viewer { flex: 0 0 auto; }
.ar-viewer-head { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 32px; padding: 5px 9px; border-bottom: 1px solid var(--divider); }
.ar-file { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.ar-file-name { font-size: 12px; font-weight: 600; line-height: 1.3; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ar-file-meta { font-size: 10px; line-height: 1.3; color: var(--text-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ar-file-right { flex: 0 0 auto; font-size: 10.5px; color: var(--text-tertiary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ar-stage { position: relative; flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; background: #0b0c0e; }
.ar-canvas { position: relative; flex: 0 0 auto; overflow: hidden; background: #000000; }
.ar-audio-overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: rgba(255, 255, 255, 0.55); font-size: 12px; pointer-events: none; }
.ar-empty { padding: 0 16px; text-align: center; color: var(--text-tertiary); font-size: 12px; line-height: 1.6; }
.ar-pin { position: absolute; z-index: 5; width: 22px; height: 22px; padding: 0; transform: translate(-50%, -50%); border-radius: 999px; border: 1.5px solid #ffffff; display: flex; align-items: center; justify-content: center; font: inherit; font-size: 10px; font-weight: 700; line-height: 1; color: #111111; cursor: pointer; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4); }
.ar-pin.is-active { outline: 2px solid #3b82f6; outline-offset: 1px; }
.ar-pin.is-pending { pointer-events: none; border-width: 2px; background: #3b82f6; color: #ffffff; }
.ar-pin-layer { position: absolute; inset: 0; z-index: 20; cursor: crosshair; }
.ar-draw-layer { position: absolute; inset: 0; z-index: 20; cursor: crosshair; touch-action: none; }
.ar-box { position: absolute; z-index: 5; padding: 0; border-radius: 3px; border: 2px solid #f59e0b; background: rgba(245, 158, 11, 0.12); cursor: pointer; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.22); }
.ar-box.is-active { outline: 2px solid #3b82f6; outline-offset: 1px; z-index: 7; }
.ar-box.is-pending { z-index: 6; pointer-events: none; border-style: dashed; border-color: #3b82f6; background: rgba(59, 130, 246, 0.16); }
.ar-box.is-draft { z-index: 21; pointer-events: none; border-color: #3b82f6; background: rgba(59, 130, 246, 0.14); }
.ar-box-tag { position: absolute; top: -9px; left: -9px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 999px; border: 1.5px solid #ffffff; display: flex; align-items: center; justify-content: center; color: #111111; font: inherit; font-size: 9.5px; font-weight: 700; line-height: 1; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35); }
.ar-stage-hint { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); z-index: 30; padding: 3px 9px; border-radius: 6px; background: rgba(0, 0, 0, 0.78); color: #ffffff; font-size: 11px; white-space: nowrap; pointer-events: none; }
.ar-transport { flex: 0 0 auto; display: flex; flex-direction: column; gap: 4px; padding: 6px 9px 7px; border-top: 1px solid var(--divider); background: var(--surface-raised); }
.ar-transport-row { display: flex; align-items: center; gap: 5px; min-width: 0; }
.ar-transport-spacer { flex: 1 1 auto; }
.ar-tc { margin-left: 4px; font-size: 11px; color: var(--text-tertiary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ar-tc strong { color: var(--text-primary); font-weight: 600; }
.ar-scrubber { position: relative; height: 30px; cursor: pointer; touch-action: none; user-select: none; margin-top: 2px; }
.ar-scrubber-track { position: absolute; left: 0; right: 0; top: 12px; height: 5px; border-radius: 999px; background: var(--surface-base); box-shadow: inset 0 0 0 1px var(--divider); }
.ar-scrubber-fill { position: absolute; left: 0; top: 0; height: 100%; border-radius: 999px; background: color-mix(in oklab, var(--text-primary) 36%, transparent); pointer-events: none; }
.ar-scrubber-head { position: absolute; top: 7px; width: 3px; height: 15px; border-radius: 2px; transform: translateX(-50%); background: var(--text-primary); pointer-events: none; z-index: 4; box-shadow: 0 0 0 1px var(--surface-raised); }
.ar-scrubber-note { position: absolute; top: 3px; width: 18px; height: 18px; padding: 0; transform: translateX(-50%); border-radius: 999px; border: 1.5px solid #ffffff; display: flex; align-items: center; justify-content: center; color: #111111; font: inherit; font-size: 9px; font-weight: 700; line-height: 1; cursor: pointer; z-index: 5; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28); }
.ar-scrubber-note:hover { filter: brightness(0.96); }
.ar-scrubber-note.is-active { outline: 2px solid #3b82f6; outline-offset: 1px; z-index: 6; }
.ar-comments { min-height: 0; display: flex; flex-direction: column; }
.ar-comments-head { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; padding: 8px 9px; border-bottom: 1px solid var(--divider); }
.ar-comments-title-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: nowrap; min-height: 24px; }
.ar-comments-title { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; color: var(--text-secondary); white-space: nowrap; }
.ar-seg { display: inline-flex; align-items: center; gap: 1px; padding: 2px; border-radius: 7px; background: var(--surface-base); font-variant-numeric: tabular-nums; flex-shrink: 0; }
.ar-seg button { border: 0; background: transparent; color: var(--text-tertiary); font: inherit; font-size: 10px; line-height: 1; padding: 4px 6px; border-radius: 5px; cursor: pointer; white-space: nowrap; }
.ar-seg button:hover { color: var(--text-primary); }
.ar-seg button.is-active { background: var(--surface-overlay); color: var(--text-primary); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1); }
.ar-search { width: 100%; height: 28px; padding: 0 8px; border: 1px solid var(--divider); border-radius: 6px; background: var(--background); color: var(--text-primary); font: inherit; font-size: 11px; outline: none; box-sizing: border-box; }
.ar-search:focus { border-color: var(--divider-strong); }
.ar-search::placeholder { color: var(--text-tertiary); }
.ar-comments-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 7px; display: flex; flex-direction: column; gap: 6px; }
.ar-empty-list { border: 1px dashed var(--divider); border-radius: 8px; padding: 18px 12px; text-align: center; color: var(--text-tertiary); font-size: 11px; line-height: 1.6; }
.ar-note { display: flex; flex-direction: column; gap: 5px; padding: 8px 9px; border: 1px solid var(--divider); border-left: 3px solid #f59e0b; border-radius: 8px; background: var(--surface-overlay); cursor: pointer; transition: border-color 120ms ease, box-shadow 120ms ease; }
.ar-note:hover { border-color: var(--divider-strong); border-left-color: #f59e0b; }
.ar-note.is-resolved { border-left-color: #10b981; }
.ar-note.is-resolved:hover { border-left-color: #10b981; }
.ar-note.is-active { border-color: color-mix(in oklab, var(--primary) 55%, transparent); border-left-color: var(--primary); box-shadow: 0 0 0 1px color-mix(in oklab, var(--primary) 24%, transparent); }
.ar-note-head { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; min-width: 0; }
.ar-num { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 17px; padding: 0 4px; border-radius: 5px; background: var(--surface-base); color: var(--text-secondary); font-size: 9.5px; font-weight: 700; line-height: 1; }
.ar-chip { display: inline-flex; align-items: center; gap: 3px; padding: 2px 5px; border: 0; border-radius: 5px; background: var(--surface-base); color: var(--text-secondary); font: inherit; font-size: 9.5px; line-height: 1.25; font-variant-numeric: tabular-nums; white-space: nowrap; }
button.ar-chip { cursor: pointer; }
button.ar-chip:hover { background: var(--surface-overlay); color: var(--text-primary); }
.ar-note-status { margin-left: auto; display: inline-flex; align-items: center; gap: 3px; font-size: 9.5px; font-weight: 600; line-height: 1.25; white-space: nowrap; }
.ar-note-status.is-open { color: #b45309; }
.ar-note-status.is-resolved { color: #047857; }
.ar-note-text { font-size: 12px; line-height: 1.55; color: var(--text-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
.ar-note-actions { display: flex; align-items: center; gap: 4px; }
.ar-spacer { flex: 1 1 auto; }
.ar-note-actions .ar-btn { height: 22px; padding: 0 7px; font-size: 10px; border-radius: 5px; }
.ar-composer { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; padding: 8px 9px 9px; border-top: 1px solid var(--divider); background: var(--surface-raised); }
.ar-input { width: 100%; min-height: 52px; max-height: 108px; resize: vertical; padding: 7px 8px; border: 1px solid var(--divider); border-radius: 8px; background: var(--background); color: var(--text-primary); font: inherit; font-size: 12px; line-height: 1.5; outline: none; box-sizing: border-box; }
.ar-input:focus { border-color: var(--divider-strong); }
.ar-input::placeholder { color: var(--text-tertiary); }
.ar-composer-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.ar-check { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; color: var(--text-secondary); cursor: pointer; white-space: nowrap; }
.ar-composer-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ar-frame-hint { min-width: 0; font-size: 10px; color: var(--text-tertiary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.ar-shortcuts { flex: 0 0 auto; text-align: center; font-size: 10px; color: var(--text-tertiary); }
`;

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, selection, sessions, slots, fileActions } = ctx;
  if (!project || !slots || !playback || !selection || !sessions || !locale)
    return;

  locale.register("chatcut.asset-review", CATALOGS);
  const t = locale.bind("chatcut.asset-review");
  const Player = playback.Player;

  function AssetReviewPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    ) as MemoryProjectModel;
    const editorSnap = useSyncExternalStore(
      playback!.editor.subscribe,
      playback!.editor.getSnapshot,
    );
    const selectionSnap = useSyncExternalStore(
      selection!.subscribe,
      selection!.getSnapshot,
    ) as readonly SelectionTarget[];
    const sessionsSnap = useSyncExternalStore(
      sessions!.list.subscribe,
      sessions!.list.getSnapshot,
    );

    const timelineId = snap.state.timelineId;
    const timeline = (snap.timelines as Record<string, TimelineLike | undefined>)[
      timelineId
    ];
    const fps = normalizeFps(editorSnap.frameRate ?? snap.frameRate);
    const playFrame = Math.max(0, Math.round(Number(editorSnap.frame) || 0));

    const [text, setText] = useState("");
    const [category, setCategory] = useState("");
    const [filter, setFilter] = useState<"all" | "open" | "resolved">("all");
    const [search, setSearch] = useState("");
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [manualAssetId, setManualAssetId] = useState<string | null>(null);
    const [thumbs, setThumbs] = useState<Record<string, string>>({});
    const requestedThumbs = useRef<Set<string>>(new Set());
    const [playerNode, setPlayerNode] = useState<PlaybackController | null>(null);
    const composerRef = useRef<HTMLTextAreaElement | null>(null);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const seekTokenRef = useRef(0);
    const scrubResumeRef = useRef(false);
    const [panelSize, setPanelSize] = useState({ width: 0, height: 0 });
    const [fullscreen, setFullscreen] = useState(false);
    const [stageNode, setStageNode] = useState<HTMLDivElement | null>(null);
    const [stageBox, setStageBox] = useState({ width: 0, height: 0 });
    const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
    const [general, setGeneral] = useState(false);
    const [pinMode, setPinMode] = useState(false);
    const [pendingPin, setPendingPin] = useState<ReviewPin | null>(null);
    const [boxMode, setBoxMode] = useState(false);
    const [pendingBox, setPendingBox] = useState<ReviewBox | null>(null);
    const [boxDraft, setBoxDraft] = useState<{
      x: number;
      y: number;
      w: number;
      h: number;
    } | null>(null);
    const boxDragRef = useRef<{ sx: number; sy: number } | null>(null);
    const [playerState, setPlayerState] = useState({
      frame: 0,
      playing: false,
      status: "loading",
    });
    const [aiOpen, setAiOpen] = useState(false);
    const [aiChatId, setAiChatId] = useState("");
    const [aiBusy, setAiBusy] = useState(false);
    const aiAbortRef = useRef<AbortController | null>(null);
    useEffect(() => () => {
      aiAbortRef.current?.abort(new Error("unmount"));
    }, []);
    const [arrowMode, setArrowMode] = useState(false);
    const [pendingArrow, setPendingArrow] = useState<ReviewArrow | null>(null);
    const [arrowDraft, setArrowDraft] = useState<ReviewArrow | null>(null);
    const arrowDragRef = useRef<{ sx: number; sy: number } | null>(null);
    const [rangeInFrame, setRangeInFrame] = useState<number | null>(null);
    const [rangeOutFrame, setRangeOutFrame] = useState<number | null>(null);
    const [autoResumePlay, setAutoResumePlay] = useState(true);
    const [autoAdvanceResolved, setAutoAdvanceResolved] = useState<boolean>(() => {
      try {
        return localStorage.getItem("chatcut.ar.auto-advance.v1") !== "0";
      } catch {
        return true;
      }
    });
    const wasPlayingOnFocusRef = useRef(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editText, setEditText] = useState("");
    const [editCategory, setEditCategory] = useState("");
    const [importOpen, setImportOpen] = useState(false);
    const [importText, setImportText] = useState("");
    const [exportOpen, setExportOpen] = useState(false);

    useEffect(() => {
      if (aiChatId) return;
      if (sessionsSnap.chats.length > 0) {
        setAiChatId(sessionsSnap.chats[0]!.chatId);
      }
    }, [aiChatId, sessionsSnap.chats]);

    useEffect(() => {
      const el = rootRef.current;
      if (!el) return;
      const sync = (width: number, height: number) => {
        if (!Number.isFinite(width) || !Number.isFinite(height)) return;
        setPanelSize((prev) =>
          Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
            ? prev
            : { width, height },
        );
      };
      const rect = el.getBoundingClientRect();
      sync(rect.width, rect.height);
      const observer = new ResizeObserver((entries) => {
        const box = entries[0]?.contentRect;
        if (box) sync(box.width, box.height);
      });
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    useEffect(() => {
      if (!stageNode) return;
      const sync = () => {
        const rect = stageNode.getBoundingClientRect();
        setStageBox((prev) =>
          Math.abs(prev.width - rect.width) < 1 &&
          Math.abs(prev.height - rect.height) < 1
            ? prev
            : { width: rect.width, height: rect.height },
        );
      };
      sync();
      const observer = new ResizeObserver(sync);
      observer.observe(stageNode);
      return () => observer.disconnect();
    }, [stageNode]);

    const mediaAssets = useMemo(
      () =>
        Object.values(snap.assets as Record<string, AssetLike | undefined>)
          .filter((asset): asset is AssetLike => isReviewableAsset(asset))
          .sort(
            (a, b) =>
              Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0) ||
              assetLabel(a).localeCompare(assetLabel(b), "zh-CN"),
          ),
      [snap.assets],
    );

    const selectionKey = selectionSnap
      .map((target) => {
        if (target.kind === "asset") {
          return isReviewableAsset(assetOf(snap, target.assetId))
            ? `asset:${target.assetId}`
            : null;
        }
        if (target.kind === "item") {
          const item = (snap.timelines as Record<string, TimelineLike | undefined>)[
            target.timelineId
          ]?.items?.[target.itemId];
          return isReviewableAsset(assetOf(snap, item?.assetId))
            ? `item:${target.timelineId}:${target.itemId}`
            : null;
        }
        return target.kind;
      })
      .filter(Boolean)
      .join("|");
    useEffect(() => {
      setManualAssetId(null);
    }, [selectionKey, timelineId]);

    useEffect(() => {
      setStatus(null);
      setError(null);
      setText("");
      setCategory("");
      setSelectedNoteId(null);
      setGeneral(false);
      setPinMode(false);
      setPendingPin(null);
      setBoxMode(false);
      setPendingBox(null);
      setBoxDraft(null);
      boxDragRef.current = null;
      setArrowMode(false);
      setPendingArrow(null);
      setArrowDraft(null);
      arrowDragRef.current = null;
      setRangeInFrame(null);
      setRangeOutFrame(null);
      setEditingId(null);
    }, [manualAssetId, timelineId]);

    let autoAssetId: string | undefined;
    let autoSource: "pool" | "item" | "playhead" | null = null;
    for (const target of selectionSnap) {
      if (
        target.kind === "asset" &&
        isReviewableAsset(assetOf(snap, target.assetId))
      ) {
        autoAssetId = target.assetId;
        autoSource = "pool";
        break;
      }
      if (target.kind === "item" && target.timelineId === timelineId) {
        const item = timeline?.items?.[target.itemId];
        if (item?.assetId && isReviewableAsset(assetOf(snap, item.assetId))) {
          autoAssetId = item.assetId;
          autoSource = "item";
          break;
        }
      }
    }
    if (!autoAssetId && timeline) {
      const playItem = pickItemAtFrame(timeline, playFrame);
      const playAssetId = playItem?.item.assetId;
      if (playAssetId && isReviewableAsset(assetOf(snap, playAssetId))) {
        autoAssetId = playAssetId;
        autoSource = "playhead";
      }
    }
    const activeAssetId =
      manualAssetId && isReviewableAsset(assetOf(snap, manualAssetId))
        ? manualAssetId
        : autoAssetId;
    const activeAsset = assetOf(snap, activeAssetId);
    const sourceLabel = !activeAsset
      ? ""
      : manualAssetId && assetOf(snap, manualAssetId)
        ? t("来源手动")
        : autoSource === "pool"
          ? t("来源素材池")
          : autoSource === "item"
            ? t("来源所选片段")
            : autoSource === "playhead"
              ? t("来源播放头")
              : "";

    useEffect(() => {
      seekTokenRef.current += 1;
      scrubResumeRef.current = false;
      setSelectedNoteId(null);
      setText("");
      setCategory("");
      setGeneral(false);
      setPinMode(false);
      setPendingPin(null);
      setBoxMode(false);
      setPendingBox(null);
      setBoxDraft(null);
      boxDragRef.current = null;
      setArrowMode(false);
      setPendingArrow(null);
      setArrowDraft(null);
      arrowDragRef.current = null;
      setRangeInFrame(null);
      setRangeOutFrame(null);
      setEditingId(null);
    }, [activeAssetId]);

    // Stable draft preview model: only rebuild when the reviewed asset changes,
    // so adding review markers does not reset the preview position.
    const previewModel = useMemo(
      () => (activeAssetId ? makeAssetPreviewModel(snap, activeAssetId) : null),
      [activeAssetId],
    );

    useEffect(() => {
      setPlayerState({ frame: 0, playing: false, status: "loading" });
    }, [activeAssetId]);

    useEffect(() => {
      // The Player only mounts once the stage is measured; depend on the
      // mounted controller (not just the model) or playing/frame state stays
      // frozen at 0 after the first layout pass.
      const player = playerNode;
      if (!player) return;
      let active = true;
      const sync = () => {
        if (!active) return;
        try {
          const s = player.getSnapshot();
          setPlayerState({
            frame: Number(s.frame) || 0,
            playing: Boolean(s.playing),
            status: String(s.status ?? ""),
          });
        } catch {
          // player may be between mounts
        }
      };
      sync();
      const unsubscribe = player.subscribe(sync);
      return () => {
        active = false;
        unsubscribe();
      };
    }, [playerNode, previewModel, activeAssetId]);

    const missingThumbIds = mediaAssets
      .filter(
        (asset) => !thumbs[asset.id] && !requestedThumbs.current.has(asset.id),
      )
      .slice(0, 48)
      .map((asset) => asset.id);
    useEffect(() => {
      if (missingThumbIds.length === 0) return;
      for (const id of missingThumbIds) requestedThumbs.current.add(id);
      void remote.assetReview
        .readThumbs({ assetIds: missingThumbIds })
        .then((res) => {
          if (!res.ok) return;
          setThumbs((prev) => {
            const next = { ...prev };
            for (const thumb of res.value.thumbs) {
              if (thumb.base64Png) next[thumb.assetId] = thumb.base64Png;
            }
            return next;
          });
        })
        .catch(() => undefined);
    }, [missingThumbIds.join("|")]);

    const allItems = readAssetReviewItems(snap);
    const assetItems = activeAssetId
      ? allItems.filter((item) => item.assetId === activeAssetId)
      : [];
    const frameNotes = assetItems
      .filter((item) => !item.general)
      .sort(
        (a, b) =>
          a.sourceFrame - b.sourceFrame ||
          Number(a.resolved) - Number(b.resolved),
      );
    const displayItems = [...assetItems].sort(
      (a, b) =>
        Number(b.general) - Number(a.general) ||
        a.sourceFrame - b.sourceFrame ||
        Number(a.resolved) - Number(b.resolved),
    );
    const noteNumber = new Map<string, number>();
    frameNotes.forEach((item, idx) => noteNumber.set(item.markerId, idx + 1));

    const counts = {
      all: assetItems.length,
      open: assetItems.filter((item) => !item.resolved).length,
      resolved: assetItems.filter((item) => item.resolved).length,
    };
    const openItems = assetItems
      .filter((item) => !item.resolved)
      .sort(
        (a, b) =>
          Number(b.general) - Number(a.general) ||
          a.sourceFrame - b.sourceFrame,
      );
    const query = search.trim().toLowerCase();
    const visibleItems = displayItems.filter((item) => {
      if (filter === "open" && item.resolved) return false;
      if (filter === "resolved" && !item.resolved) return false;
      if (query && !item.text.toLowerCase().includes(query)) return false;
      return true;
    });

    const currentFrames = activeAsset ? assetFrames(activeAsset, fps) : 1;
    const previewFrame = Math.max(
      0,
      Math.min(currentFrames - 1, Math.round(playerState.frame)),
    );
    const canPreview =
      Boolean(activeAsset) &&
      (activeAsset?.type === "video" || activeAsset?.type === "audio") &&
      Boolean(previewModel);
    const marksAtFrame = frameNotes.filter(
      (item) =>
        (item.pin || item.box || item.arrow) &&
        previewFrame >= item.sourceFrame &&
        previewFrame <= item.sourceFrame + item.durationFrames,
    );
    const panelWidth = panelSize.width;
    const panelHeight = panelSize.height;
    const wide = panelWidth >= 960;
    const twoCol = !wide && panelWidth >= 500;
    const compact = !wide && !twoCol;
    const shortPane = panelHeight > 0 && panelHeight < 360;
    const baseTimeline =
      (snap.timelines as Record<string, { compositionWidth?: number; compositionHeight?: number } | undefined>)[
        snap.state.timelineId
      ] ?? Object.values(snap.timelines ?? {})[0];
    const baseCompWidth = Number(baseTimeline?.compositionWidth) || 1920;
    const baseCompHeight = Number(baseTimeline?.compositionHeight) || 1080;
    const sourceWidth = Number(activeAsset?.width) || 0;
    const sourceHeight = Number(activeAsset?.height) || 0;
    const isVideoAsset =
      activeAsset?.type === "video" && sourceWidth > 0 && sourceHeight > 0;
    const compWidth = isVideoAsset ? sourceWidth : baseCompWidth;
    const compHeight = isVideoAsset ? sourceHeight : baseCompHeight;
    const compRatio = compWidth / Math.max(1, compHeight);
    const compactStageHeight = Math.round(
      Math.max(
        112,
        Math.min(
          Math.max(160, panelWidth - 22) / compRatio,
          Math.max(112, panelHeight * 0.28),
        ),
      ),
    );
    const canvasWidth =
      stageBox.width > 1 && stageBox.height > 1
        ? Math.max(1, Math.min(stageBox.width, stageBox.height * compRatio))
        : 0;
    const canvasHeight = canvasWidth > 0 ? canvasWidth / compRatio : 0;

    function seekPreview(
      frame: number,
      options?: { preservePlaying?: boolean },
    ) {
      const safe = Math.max(0, Math.min(currentFrames - 1, Math.round(frame)));
      setPlayerState((prev) =>
        prev.frame === safe ? prev : { ...prev, frame: safe },
      );
      if (!playerNode) return;
      const shouldResume =
        options?.preservePlaying !== false &&
        Boolean(playerNode.getSnapshot().playing);
      const token = ++seekTokenRef.current;
      void (async () => {
        try {
          await playerNode.seek(safe);
          if (shouldResume && seekTokenRef.current === token) {
            await playerNode.play();
          }
        } catch {
          // player may have unmounted or switched asset
        }
      })();
    }

    function togglePlay() {
      if (!canPreview || !playerNode) return;
      seekTokenRef.current += 1;
      scrubResumeRef.current = false;
      if (playerState.playing) void playerNode.pause();
      else void playerNode.play();
    }

    function selectNote(item: AssetReviewItem, seek = true) {
      setSelectedNoteId(item.markerId);
      if (seek && !item.general && canPreview) seekPreview(item.sourceFrame);
    }

    function jumpAdjacent(direction: -1 | 1) {
      if (frameNotes.length === 0) return;
      const target =
        direction < 0
          ? ([...frameNotes].reverse().find((n) => n.sourceFrame < previewFrame) ??
            frameNotes[frameNotes.length - 1])
          : (frameNotes.find((n) => n.sourceFrame > previewFrame) ??
            frameNotes[0]);
      if (!target) return;
      selectNote(target);
    }

    function jumpNextOpen(excludeMarkerId?: string): boolean {
      const openList = [...frameNotes, ...displayItems.filter((i) => i.general)]
        .filter((item) => !item.resolved && item.markerId !== excludeMarkerId);
      if (openList.length === 0) return false;
      const openFrames = openList
        .filter((i) => !i.general)
        .sort((a, b) => a.sourceFrame - b.sourceFrame);
      if (openFrames.length > 0) {
        const anchorFrame = (() => {
          if (excludeMarkerId) {
            const prev = displayItems.find((i) => i.markerId === excludeMarkerId);
            if (prev && !prev.general) return prev.sourceFrame;
          }
          const sel = displayItems.find((i) => i.markerId === selectedNoteId);
          return sel && !sel.general ? sel.sourceFrame : previewFrame;
        })();
        const next =
          openFrames.find((i) => i.sourceFrame > anchorFrame) ?? openFrames[0]!;
        selectNote(next, true);
        return true;
      }
      selectNote(openList[0]!, false);
      return true;
    }

    async function handleClearResolved() {
      if (busy || !activeAssetId || counts.resolved === 0) return;
      if (
        !window.confirm(
          t("确认清理当前素材的 {n} 条已处理审阅意见？（待处理意见与其他标记不受影响）", { n: counts.resolved }),
        )
      ) {
        return;
      }
      setBusy("clear-resolved");
      setError(null);
      setStatus(null);
      try {
        const res = await remote.assetReview.clearResolved({ assetId: activeAssetId });
        if (!res.ok) setError(res.error.message);
        else setStatus(t("已清理 {n} 条已处理意见", { n: res.value.deleted }));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    useEffect(() => {
      if (!fullscreen) {
        seekTokenRef.current += 1;
        scrubResumeRef.current = false;
        void playerNode?.pause();
      }
    }, [fullscreen, playerNode]);

    useLayoutEffect(() => {
      const el = rootRef.current;
      if (!el) return;
      const doc = el.ownerDocument;
      const measure = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setPanelSize({ width: rect.width, height: rect.height });
        }
      };
      if (fullscreen) {
        if (typeof el.showPopover === "function") {
          el.setAttribute("popover", "manual");
          try {
            el.showPopover();
          } catch {
            // already open or unsupported
          }
        } else {
          try {
            void el.requestFullscreen?.();
          } catch {
            // ignore
          }
        }
      }
      const raf = requestAnimationFrame(measure);
      return () => {
        cancelAnimationFrame(raf);
        if (fullscreen) {
          try {
            el.hidePopover?.();
          } catch {
            // ignore
          }
          el.removeAttribute("popover");
          if (doc.fullscreenElement === el) {
            void doc.exitFullscreen?.().catch(() => undefined);
          }
        }
      };
    }, [fullscreen]);

    // Keyboard shortcuts: Space / ← → / ↑ ↓ / N / Esc.
    const liveRef = useRef({
      previewFrame: 0,
      currentFrames: 1,
      canPreview: false,
      frameNotes: [] as AssetReviewItem[],
      togglePlay: () => undefined as void,
      seek: (_f: number) => undefined as void,
      jump: (_d: -1 | 1) => undefined as void,
      composer: null as HTMLTextAreaElement | null,
      fullscreen: false,
      hasOverlayUi: false,
      enterFullscreen: () => undefined as void,
      exitFullscreen: () => undefined as void,
    });
    liveRef.current = {
      previewFrame,
      currentFrames,
      canPreview,
      frameNotes,
      togglePlay,
      seek: seekPreview,
      jump: jumpAdjacent,
      composer: composerRef.current,
      fullscreen,
      hasOverlayUi:
        pinMode ||
        boxMode ||
        arrowMode ||
        Boolean(editingId) ||
        importOpen ||
        exportOpen ||
        aiOpen,
      enterFullscreen: () => setFullscreen(true),
      exitFullscreen: () => setFullscreen(false),
    };
    useEffect(() => {
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.isComposing || event.keyCode === 229) return;
        const root = rootRef.current;
        if (!root || !root.isConnected || root.closest("[hidden],[inert]")) return;
        const rect = root.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const active = document.activeElement;
        if (
          active &&
          active !== document.body &&
          !root.contains(active) &&
          active.closest("[data-project-plugin-panel], .dv-content-container")
        ) {
          return;
        }
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
        ) {
          return;
        }
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        const live = liveRef.current;
        if (event.key === " ") {
          if (!live.fullscreen || !live.canPreview) return;
          event.preventDefault();
          live.togglePlay();
        } else if (event.key === "ArrowLeft") {
          if (!live.fullscreen || !live.canPreview) return;
          event.preventDefault();
          live.seek(live.previewFrame - 1);
        } else if (event.key === "ArrowRight") {
          if (!live.fullscreen || !live.canPreview) return;
          event.preventDefault();
          live.seek(live.previewFrame + 1);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          live.jump(-1);
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          live.jump(1);
        } else if (event.key.toLowerCase() === "n") {
          event.preventDefault();
          if (!live.fullscreen) {
            live.enterFullscreen();
            setTimeout(() => liveRef.current.composer?.focus(), 0);
          } else {
            live.composer?.focus();
          }
        } else if (event.key === "Escape" && live.fullscreen && !live.hasOverlayUi) {
          event.preventDefault();
          live.exitFullscreen();
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, []);

    const effectiveRange = (() => {
      if (general || (rangeInFrame === null && rangeOutFrame === null)) return null;
      const start = rangeInFrame ?? previewFrame;
      const end = rangeOutFrame ?? previewFrame;
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      return { startFrame: lo, durationFrames: Math.max(0, hi - lo) };
    })();

    async function handleAdd() {
      const trimmed = text.trim();
      if (!trimmed || busy || !activeAssetId) return;
      setBusy("add");
      setError(null);
      setStatus(null);
      const targetFrame = effectiveRange ? effectiveRange.startFrame : previewFrame;
      const durFrames = effectiveRange ? effectiveRange.durationFrames : 0;
      try {
        const res = await remote.assetReview.add({
          timelineId,
          assetId: activeAssetId,
          frame: targetFrame,
          durationFrames: durFrames,
          text: trimmed,
          general,
          pin: general || pendingBox || pendingArrow ? null : pendingPin,
          box: general || pendingArrow ? null : pendingBox,
          arrow: general ? null : pendingArrow,
          category: category || null,
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        setText("");
        setCategory("");
        setPendingPin(null);
        setPinMode(false);
        setPendingBox(null);
        setBoxMode(false);
        setBoxDraft(null);
        boxDragRef.current = null;
        setPendingArrow(null);
        setArrowMode(false);
        setArrowDraft(null);
        arrowDragRef.current = null;
        setRangeInFrame(null);
        setRangeOutFrame(null);
        setSelectedNoteId(res.value.markerId);
        setStatus(
          res.value.general
            ? t("已添加整条")
            : `${t("已添加")} @${formatSourceTimecode(res.value.sourceFrame, fps)}`,
        );
        if (autoResumePlay && wasPlayingOnFocusRef.current && !general) {
          wasPlayingOnFocusRef.current = false;
          void playerNode?.play();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    async function handleSaveEdit(item: AssetReviewItem) {
      const trimmed = editText.trim();
      if (!trimmed || busy) return;
      setBusy(item.markerId);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.assetReview.updateNote({
          timelineId: item.timelineId,
          markerId: item.markerId,
          text: trimmed,
          category: editCategory || null,
        });
        if (!res.ok) setError(res.error.message);
        else {
          setEditingId(null);
          setStatus(t("意见已保存"));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    async function handleBatchImport() {
      const parsed = parseTimecodeBatchImport(importText, fps);
      if (parsed.length === 0 || busy || !activeAssetId) return;
      setBusy("import");
      setError(null);
      setStatus(null);
      try {
        const res = await remote.assetReview.batchImport({
          timelineId,
          assetId: activeAssetId,
          items: parsed.map((p) => ({
            startFrame: p.startFrame,
            durationFrames: p.durationFrames,
            text: p.text,
            category: p.category,
          })),
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        setImportOpen(false);
        setImportText("");
        setStatus(t("已批量导入 {n} 条素材审阅意见", { n: res.value.added }));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    function buildExportRows(): ReviewExportItem[] {
      return displayItems.map((item, idx) => ({
        index: idx + 1,
        resolved: item.resolved,
        timecode: item.general ? t("整条素材") : formatSourceTimecode(item.sourceFrame, fps),
        rangeEndTimecode:
          !item.general && item.durationFrames > 0
            ? formatSourceTimecode(item.sourceFrame + item.durationFrames, fps)
            : undefined,
        frame: item.sourceFrame,
        durationFrames: item.durationFrames,
        anchorLabel: item.general ? t("整条素材") : t("源帧位置"),
        category: item.category,
        shapeLabel: item.arrow
          ? t("箭头({x1}%,{y1}%→{x2}%,{y2}%)", { x1: Math.round(item.arrow.x1 * 100), y1: Math.round(item.arrow.y1 * 100), x2: Math.round(item.arrow.x2 * 100), y2: Math.round(item.arrow.y2 * 100) })
          : item.box
            ? t("矩形框({x}%,{y}%)", { x: Math.round(item.box.x * 100), y: Math.round(item.box.y * 100) })
            : item.pin
              ? t("点({x}%,{y}%)", { x: Math.round(item.pin.x * 100), y: Math.round(item.pin.y * 100) })
              : "",
        text: item.text,
      }));
    }

    async function copyExport(format: "md" | "csv") {
      const meta = {
        title: t("素材审阅清单 · {name}", { name: assetLabel(activeAsset) }),
        subtitle: `${fps}fps`,
      };
      const content =
        format === "md"
          ? formatReviewMarkdown(buildExportRows(), meta, t)
          : formatReviewCsv(buildExportRows(), meta, t);
      try {
        await navigator.clipboard.writeText(content);
        setStatus(format === "md" ? t("已复制 Markdown 审阅清单") : t("已复制 CSV 表格内容"));
        setExportOpen(false);
      } catch {
        setError(t("剪贴板复制失败"));
      }
    }

    async function saveExportFile(format: "md" | "csv") {
      if (!fileActions) {
        await copyExport(format);
        return;
      }
      const meta = {
        title: t("素材审阅清单 · {name}", { name: assetLabel(activeAsset) }),
        subtitle: `${fps}fps`,
      };
      const content =
        format === "md"
          ? formatReviewMarkdown(buildExportRows(), meta, t)
          : formatReviewCsv(buildExportRows(), meta, t);
      const ext = format === "md" ? "md" : "csv";
      const res = await fileActions.save(
        {
          name: `asset-review-${activeAsset?.id || "asset"}.${ext}`,
          mediaType: format === "md" ? "text/markdown" : "text/csv",
          read: async () =>
            new Blob([content], {
              type:
                format === "md"
                  ? "text/markdown;charset=utf-8"
                  : "text/csv;charset=utf-8",
            }),
        },
        "saveAs",
      );
      if (res.status === "saved") {
        setStatus(t("已导出 {ext} 文件", { ext: ext.toUpperCase() }));
        setExportOpen(false);
      }
    }

    async function handleToggle(item: AssetReviewItem) {
      if (busy) return;
      setBusy(item.markerId);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.assetReview.setResolved({
          timelineId: item.timelineId,
          markerId: item.markerId,
          resolved: !item.resolved,
        });
        if (!res.ok) setError(res.error.message);
        else {
          if (!item.resolved && autoAdvanceResolved) {
            const jumped = jumpNextOpen(item.markerId);
            setStatus(jumped ? t("已处理并跳转到下一条待处理") : t("已处理全部待处理意见"));
          } else {
            setStatus(t("状态已更新"));
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    async function handleDelete(item: AssetReviewItem) {
      if (busy) return;
      setBusy(item.markerId);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.assetReview.deleteNote({
          timelineId: item.timelineId,
          markerId: item.markerId,
        });
        if (!res.ok) setError(res.error.message);
        else setStatus(t("已删除"));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    function buildAssetReviewPrompt(items: AssetReviewItem[]): string {
      const asset = activeAsset;
      const assetMeta = asset
        ? [
            TYPE_LABEL[String(asset.type)] ?? asset.type,
            asset.duration ? formatSeconds(Number(asset.duration)) : null,
            asset.width && asset.height ? `${asset.width}×${asset.height}` : null,
          ]
            .filter(Boolean)
            .join("，")
        : null;
      const clips =
        asset && timeline?.items
          ? Object.values(timeline.items).filter(
              (item) => item.assetId === asset.id,
            )
          : [];
      return buildAssetReviewPromptShared(items, {
        asset: asset
          ? {
              id: asset.id,
              label: assetLabel(asset),
              meta: assetMeta,
            }
          : null,
        timelineId,
        timelineName: timeline?.name,
        fps,
        clips,
      });
    }

    async function sendAssetReviewToAi() {
      if (aiBusy || !activeAssetId || !activeAsset || openItems.length === 0)
        return;
      aiAbortRef.current?.abort(new Error("cancel"));
      const ctrl = new AbortController();
      aiAbortRef.current = ctrl;
      const onHostAbort = () => ctrl.abort(ctx.signal.reason ?? new Error("cancel"));
      if (ctx.signal.aborted) {
        onHostAbort();
      } else {
        ctx.signal.addEventListener("abort", onHostAbort, { once: true });
      }
      const timeoutId = setTimeout(() => {
        ctrl.abort(new Error("timeout"));
      }, 12_000);
      setAiBusy(true);
      setError(null);
      setStatus(null);
      try {
        let targetId =
          aiChatId || sessionsSnap.chats[0]?.chatId || "__new__";
        if (targetId === "__new__") {
          targetId = await sessions!.create();
          setAiChatId(targetId);
        }
        if (ctrl.signal.aborted) throw ctrl.signal.reason ?? new Error("cancel");
        const promptText = buildAssetReviewPrompt(openItems);
        const result = await sessions!.using(
          targetId,
          { source: "chatcut.asset-review", signal: ctrl.signal },
          async (reference) => {
            const binding = await reference.ready;
            return binding.session.prompt(
              [{ type: "text", text: promptText }],
              "queue",
            );
          },
        );
        if (!result.ok) throw result.error;
        setAiOpen(false);
        setStatus(
          t("已把 {n} 条待处理标注发送给 AI，它修改后会回写「已处理」状态。", { n: openItems.length }),
        );
      } catch (err) {
        if (ctrl.signal.aborted) {
          const reason = ctrl.signal.reason;
          if (reason instanceof Error && reason.message === "timeout") {
            setError(t("发送超时：当前聊天窗口未连接到插件会话（可点右侧「复制指令」手动粘贴给 AI）"));
          } else if (!(reason instanceof Error && reason.message === "unmount")) {
            setStatus(t("已取消发送"));
          }
        } else {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        clearTimeout(timeoutId);
        ctx.signal.removeEventListener("abort", onHostAbort);
        if (aiAbortRef.current === ctrl) {
          aiAbortRef.current = null;
        }
        setAiBusy(false);
      }
    }

    async function copyAssetReviewPrompt() {
      if (!activeAssetId || !activeAsset || openItems.length === 0) return;
      try {
        await navigator.clipboard.writeText(buildAssetReviewPrompt(openItems));
        setError(null);
        setStatus(t("已复制 {n} 条待处理标注指令，可直接粘贴到左侧 AI 对话框", { n: openItems.length }));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }

    if (mediaAssets.length === 0) {
      return (
        <div
          className="bg-background text-text-primary flex h-full min-h-0 items-center justify-center p-6"
          ref={rootRef}
        >
          <div className="border-divider bg-surface-overlay text-text-secondary w-full max-w-sm rounded-lg border px-4 py-5 text-center text-xs">
            {t("无素材")}
          </div>
        </div>
      );
    }

    const scrubPercent =
      (previewFrame / Math.max(1, currentFrames - 1)) * 100;
    const showShortcuts = fullscreen && panelHeight >= 560;
    const stageStyle = compact
      ? { flex: "0 0 auto", height: compactStageHeight }
      : undefined;

    const renderAssetCard = (asset: AssetLike, layout: "rail" | "strip") => {
      const open = openReviewCount(snap, asset.id);
      const total = allItems.filter((item) => item.assetId === asset.id).length;
      const active = asset.id === activeAssetId;
      const thumb = thumbs[asset.id];
      const typeLabel =
        asset.type === "video"
          ? t("视频")
          : asset.type === "audio"
            ? t("音频")
            : (TYPE_LABEL[String(asset.type)] ?? asset.type ?? "");
      const duration = asset.duration ? formatSeconds(Number(asset.duration)) : "";
      const status =
        open > 0
          ? { cls: "is-open", label: `${t("待处理")} ${open}` }
          : total > 0
            ? { cls: "is-done", label: t("已清") }
            : { cls: "is-idle", label: t("未审") };
      return (
        <button
          aria-pressed={active}
          className={`ar-asset ${active ? "is-active" : ""}`}
          key={asset.id}
          onClick={() => setManualAssetId(asset.id)}
          title={`${assetLabel(asset)} · ${typeLabel}${duration ? ` · ${duration}` : ""} · ${status.label}`}
          type="button"
        >
          <div className="ar-asset-thumb">
            {thumb ? (
              <img alt="" src={`data:image/png;base64,${thumb}`} />
            ) : (
              <span>{asset.type === "audio" ? "♪" : "▶"}</span>
            )}
            {open > 0 ? <span className="ar-asset-badge">{open}</span> : null}
            {duration ? <span className="ar-asset-dur">{duration}</span> : null}
          </div>
          <div className="ar-asset-body">
            <div className="ar-asset-name">{assetLabel(asset)}</div>
            <div className="ar-asset-meta">
              <span>{typeLabel}</span>
              <span className={`ar-status ${status.cls}`}>{status.label}</span>
            </div>
          </div>
        </button>
      );
    };

    const renderViewer = () => {
      const assetMeta = activeAsset
        ? [
            activeAsset.type === "video"
              ? t("视频")
              : activeAsset.type === "audio"
                ? t("音频")
                : (TYPE_LABEL[String(activeAsset.type)] ?? activeAsset.type),
            activeAsset.duration
              ? formatSeconds(Number(activeAsset.duration))
              : null,
            activeAsset.width && activeAsset.height
              ? `${activeAsset.width}×${activeAsset.height}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : "";
      return (
        <div className="ar-viewer">
          <div className="ar-viewer-head">
            <div className="ar-file">
              <div className="ar-file-name">
                {activeAsset ? assetLabel(activeAsset) : t("未选择素材")}
              </div>
              {assetMeta || sourceLabel ? (
                <div className="ar-file-meta">
                  {assetMeta}
                  {assetMeta && sourceLabel ? " · " : ""}
                  {sourceLabel}
                </div>
              ) : null}
            </div>
            <div className="ar-file-right">
              {canPreview
                ? `${formatSourceTimecode(previewFrame, fps)} · ${previewFrame}/${Math.max(0, currentFrames - 1)} ${t("帧")}`
                : ""}
            </div>
          </div>
          <div className="ar-stage" ref={setStageNode} style={stageStyle}>
            {previewModel && canvasWidth > 0 ? (
              <div
                className="ar-canvas"
                style={{ width: canvasWidth, height: canvasHeight }}
              >
                <Player
                  className="h-full w-full"
                  key={activeAssetId}
                  model={previewModel}
                  ref={setPlayerNode}
                />
                {activeAsset?.type === "audio" ? (
                  <div className="ar-audio-overlay">♪ {t("音频素材")}</div>
                ) : null}
                {canPreview &&
                  marksAtFrame.map((note) => {
                    const active = selectedNoteId === note.markerId;
                    const badge = noteNumber.get(note.markerId);
                    if (note.box) {
                      return (
                        <button
                          aria-label={`${badge ?? ""} ${note.text}`}
                          className={`ar-box ${active ? "is-active" : ""}`}
                          key={note.markerId}
                          onClick={(event) => {
                            event.stopPropagation();
                            selectNote(note, false);
                          }}
                          style={{
                            left: `${note.box.x * 100}%`,
                            top: `${note.box.y * 100}%`,
                            width: `${note.box.w * 100}%`,
                            height: `${note.box.h * 100}%`,
                            borderColor: note.resolved ? "#10b981" : "#f59e0b",
                            backgroundColor: note.resolved
                              ? "rgba(16, 185, 129, 0.12)"
                              : "rgba(245, 158, 11, 0.12)",
                          }}
                          title={`${note.resolved ? t("已处理") : t("待处理")} · ${formatSourceTimecode(note.sourceFrame, fps)} · ${note.text}`}
                          type="button"
                        >
                          <span
                            className="ar-box-tag"
                            style={{
                              backgroundColor: note.resolved
                                ? "#10b981"
                                : "#f59e0b",
                            }}
                          >
                            {badge}
                          </span>
                        </button>
                      );
                    }
                    if (note.arrow) return null;
                    if (!note.pin) return null;
                    return (
                      <button
                        aria-label={`${badge ?? ""} ${note.text}`}
                        className={`ar-pin ${active ? "is-active" : ""}`}
                        key={note.markerId}
                        onClick={(event) => {
                          event.stopPropagation();
                          selectNote(note, false);
                        }}
                        style={{
                          left: `${note.pin.x * 100}%`,
                          top: `${note.pin.y * 100}%`,
                          backgroundColor: note.resolved ? "#10b981" : "#f59e0b",
                        }}
                        title={`${note.resolved ? t("已处理") : t("待处理")} · ${formatSourceTimecode(note.sourceFrame, fps)} · ${note.text}`}
                        type="button"
                      >
                        {badge}
                      </button>
                    );
                  })}
                {pendingPin ? (
                  <div
                    className="ar-pin is-pending"
                    style={{
                      left: `${pendingPin.x * 100}%`,
                      top: `${pendingPin.y * 100}%`,
                    }}
                  >
                    +
                  </div>
                ) : null}
                {pendingBox && !general ? (
                  <div
                    className="ar-box is-pending"
                    style={{
                      left: `${pendingBox.x * 100}%`,
                      top: `${pendingBox.y * 100}%`,
                      width: `${pendingBox.w * 100}%`,
                      height: `${pendingBox.h * 100}%`,
                    }}
                  >
                    <span className="ar-box-tag" style={{ backgroundColor: "#3b82f6", color: "#ffffff" }}>
                      +
                    </span>
                  </div>
                ) : null}
                {boxDraft ? (
                  <div
                    className="ar-box is-draft"
                    style={{
                      left: `${boxDraft.x * 100}%`,
                      top: `${boxDraft.y * 100}%`,
                      width: `${boxDraft.w * 100}%`,
                      height: `${boxDraft.h * 100}%`,
                    }}
                  />
                ) : null}
                {(marksAtFrame.some((m) => Boolean(m.arrow)) || (pendingArrow && !general) || arrowDraft) ? (
                  <svg
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      pointerEvents: "none",
                      zIndex: 6,
                    }}
                    viewBox={`0 0 ${Math.max(100, canvasWidth)} ${Math.max(100, canvasHeight)}`}
                  >
                    {marksAtFrame.map((note) => {
                      if (!note.arrow) return null;
                      const vw = Math.max(100, canvasWidth);
                      const vh = Math.max(100, canvasHeight);
                      const u = Math.max(0.5, vw / 640);
                      const a = note.arrow;
                      const x1 = a.x1 * vw;
                      const y1 = a.y1 * vh;
                      const x2 = a.x2 * vw;
                      const y2 = a.y2 * vh;
                      const angle = Math.atan2(y2 - y1, x2 - x1);
                      const headLen = 14 * u;
                      const p1x = x2 - headLen * Math.cos(angle - Math.PI / 6);
                      const p1y = y2 - headLen * Math.sin(angle - Math.PI / 6);
                      const p2x = x2 - headLen * Math.cos(angle + Math.PI / 6);
                      const p2y = y2 - headLen * Math.sin(angle + Math.PI / 6);
                      const shaftX = x2 - headLen * 0.72 * Math.cos(angle);
                      const shaftY = y2 - headLen * 0.72 * Math.sin(angle);
                      const color = note.resolved ? "#10b981" : "#f59e0b";
                      const badge = noteNumber.get(note.markerId);
                      const active = selectedNoteId === note.markerId;
                      return (
                        <g
                          key={note.markerId}
                          onClick={(e) => {
                            e.stopPropagation();
                            selectNote(note, false);
                          }}
                          style={{ pointerEvents: "auto", cursor: "pointer" }}
                        >
                          {active ? (
                            <line
                              stroke="rgba(59,130,246,0.5)"
                              strokeLinecap="round"
                              strokeWidth={7 * u}
                              x1={x1}
                              x2={shaftX}
                              y1={y1}
                              y2={shaftY}
                            />
                          ) : null}
                          <line
                            stroke={color}
                            strokeLinecap="round"
                            strokeWidth={2.8 * u}
                            x1={x1}
                            x2={shaftX}
                            y1={y1}
                            y2={shaftY}
                          />
                          <polygon fill={color} points={`${x2},${y2} ${p1x},${p1y} ${p2x},${p2y}`} />
                          {badge !== undefined ? (
                            <g>
                              <circle cx={x1} cy={y1} fill={color} r={8.5 * u} stroke="#ffffff" strokeWidth={1.5 * u} />
                              <text
                                dominantBaseline="central"
                                fill="#111111"
                                fontSize={8.5 * u}
                                fontWeight="800"
                                textAnchor="middle"
                                x={x1}
                                y={y1}
                              >
                                {badge}
                              </text>
                            </g>
                          ) : null}
                        </g>
                      );
                    })}
                    {(arrowDraft || (pendingArrow && !general)) ? (() => {
                      const a = arrowDraft ?? pendingArrow!;
                      const vw = Math.max(100, canvasWidth);
                      const vh = Math.max(100, canvasHeight);
                      const u = Math.max(0.5, vw / 640);
                      const x1 = a.x1 * vw;
                      const y1 = a.y1 * vh;
                      const x2 = a.x2 * vw;
                      const y2 = a.y2 * vh;
                      const angle = Math.atan2(y2 - y1, x2 - x1);
                      const headLen = 14 * u;
                      const p1x = x2 - headLen * Math.cos(angle - Math.PI / 6);
                      const p1y = y2 - headLen * Math.sin(angle - Math.PI / 6);
                      const p2x = x2 - headLen * Math.cos(angle + Math.PI / 6);
                      const p2y = y2 - headLen * Math.sin(angle + Math.PI / 6);
                      const shaftX = x2 - headLen * 0.72 * Math.cos(angle);
                      const shaftY = y2 - headLen * 0.72 * Math.sin(angle);
                      return (
                        <g style={{ pointerEvents: "none" }}>
                          <line
                            stroke="#3b82f6"
                            strokeDasharray={arrowDraft ? `${5 * u} ${4 * u}` : undefined}
                            strokeLinecap="round"
                            strokeWidth={2.8 * u}
                            x1={x1}
                            x2={shaftX}
                            y1={y1}
                            y2={shaftY}
                          />
                          <polygon fill="#3b82f6" points={`${x2},${y2} ${p1x},${p1y} ${p2x},${p2y}`} />
                        </g>
                      );
                    })() : null}
                  </svg>
                ) : null}
                {arrowMode && !general && canPreview ? (
                  <div
                    className="ar-draw-layer"
                    onPointerCancel={(event) => {
                      arrowDragRef.current = null;
                      setArrowDraft(null);
                      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        event.currentTarget.releasePointerCapture(event.pointerId);
                      }
                    }}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      const sx = clamp01((event.clientX - rect.left) / rect.width);
                      const sy = clamp01((event.clientY - rect.top) / rect.height);
                      arrowDragRef.current = { sx, sy };
                      setArrowDraft({ x1: sx, y1: sy, x2: sx, y2: sy });
                    }}
                    onPointerMove={(event) => {
                      const start = arrowDragRef.current;
                      if (!start) return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      const cx = clamp01((event.clientX - rect.left) / rect.width);
                      const cy = clamp01((event.clientY - rect.top) / rect.height);
                      setArrowDraft({ x1: start.sx, y1: start.sy, x2: cx, y2: cy });
                    }}
                    onPointerUp={(event) => {
                      const start = arrowDragRef.current;
                      arrowDragRef.current = null;
                      setArrowDraft(null);
                      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        event.currentTarget.releasePointerCapture(event.pointerId);
                      }
                      if (!start) return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      const cx = clamp01((event.clientX - rect.left) / rect.width);
                      const cy = clamp01((event.clientY - rect.top) / rect.height);
                      if (Math.hypot(cx - start.sx, cy - start.sy) < 0.02) return;
                      setPendingArrow({
                        x1: round3(start.sx),
                        y1: round3(start.sy),
                        x2: round3(cx),
                        y2: round3(cy),
                      });
                      setArrowMode(false);
                      setPendingPin(null);
                      setPinMode(false);
                      setPendingBox(null);
                      setBoxMode(false);
                      setTimeout(() => composerRef.current?.focus(), 0);
                    }}
                    title={t("在画面上按住拖拽画箭头")}
                  />
                ) : null}
                {pinMode && !general && canPreview ? (
                  <div
                    className="ar-pin-layer"
                    onClick={(event) => {
                      event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      const x = clamp01((event.clientX - rect.left) / rect.width);
                      const y = clamp01((event.clientY - rect.top) / rect.height);
                      setPendingPin({ x: round3(x), y: round3(y) });
                      setPinMode(false);
                      setTimeout(() => composerRef.current?.focus(), 0);
                    }}
                    title={t("点击画面选择位置")}
                  />
                ) : null}
                {boxMode && !general && canPreview ? (
                  <div
                    className="ar-draw-layer"
                    onPointerCancel={(event) => {
                      boxDragRef.current = null;
                      setBoxDraft(null);
                      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        event.currentTarget.releasePointerCapture(event.pointerId);
                      }
                    }}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      const sx = clamp01((event.clientX - rect.left) / rect.width);
                      const sy = clamp01((event.clientY - rect.top) / rect.height);
                      boxDragRef.current = { sx, sy };
                      setBoxDraft({ x: sx, y: sy, w: 0, h: 0 });
                    }}
                    onPointerMove={(event) => {
                      const start = boxDragRef.current;
                      if (!start) return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      const cx = clamp01((event.clientX - rect.left) / rect.width);
                      const cy = clamp01((event.clientY - rect.top) / rect.height);
                      setBoxDraft({
                        x: Math.min(start.sx, cx),
                        y: Math.min(start.sy, cy),
                        w: Math.abs(cx - start.sx),
                        h: Math.abs(cy - start.sy),
                      });
                    }}
                    onPointerUp={(event) => {
                      const start = boxDragRef.current;
                      boxDragRef.current = null;
                      setBoxDraft(null);
                      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        event.currentTarget.releasePointerCapture(event.pointerId);
                      }
                      if (!start) return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      const cx = clamp01((event.clientX - rect.left) / rect.width);
                      const cy = clamp01((event.clientY - rect.top) / rect.height);
                      const x = Math.min(start.sx, cx);
                      const y = Math.min(start.sy, cy);
                      const w = Math.abs(cx - start.sx);
                      const h = Math.abs(cy - start.sy);
                      if (w < 0.02 || h < 0.02) return;
                      setPendingBox({
                        x: round3(x),
                        y: round3(y),
                        w: round3(w),
                        h: round3(h),
                      });
                      setBoxMode(false);
                      setTimeout(() => composerRef.current?.focus(), 0);
                    }}
                    title={t("在画面上按住拖拽画框")}
                  />
                ) : null}
              </div>
            ) : (
              <div className="ar-empty">
                {activeAsset
                  ? t("无法预览")
                  : t("请选择上方视频或音频素材开始审阅")}
              </div>
            )}
            {pinMode && !general && canPreview ? (
              <div className="ar-stage-hint">
                ◎ {t("点击画面选择位置")}
              </div>
            ) : null}
            {boxMode && !general && canPreview ? (
              <div className="ar-stage-hint">
                ▭ {t("在画面上按住拖拽画框")}
              </div>
            ) : null}
            {arrowMode && !general && canPreview ? (
              <div className="ar-stage-hint">
                {t("↗ 在画面上按住拖拽画箭头指向问题区域")}
              </div>
            ) : null}
          </div>
          <div className="ar-transport">
            <div className="ar-transport-row">
              <button
                className="ar-btn is-primary"
                disabled={!canPreview}
                onClick={togglePlay}
                type="button"
              >
                {playerState.playing ? `❚❚ ${t("暂停")}` : `▶ ${t("播放")}`}
              </button>
              <button
                aria-label={t("上一帧")}
                className="ar-btn is-icon"
                disabled={!canPreview}
                onClick={() => seekPreview(previewFrame - 1)}
                title={t("上一帧")}
                type="button"
              >
                ‹
              </button>
              <button
                aria-label={t("下一帧")}
                className="ar-btn is-icon"
                disabled={!canPreview}
                onClick={() => seekPreview(previewFrame + 1)}
                title={t("下一帧")}
                type="button"
              >
                ›
              </button>
              <span className="ar-tc">
                <strong>{formatSourceTimecode(previewFrame, fps)}</strong> /{" "}
                {formatSourceTimecode(Math.max(0, currentFrames - 1), fps)}
              </span>
              <span className="ar-transport-spacer" />
              <button
                aria-label={t("上一条")}
                className="ar-btn is-ghost is-icon"
                disabled={frameNotes.length === 0}
                onClick={() => jumpAdjacent(-1)}
                title={t("上一条")}
                type="button"
              >
                ↑
              </button>
              <button
                aria-label={t("下一条")}
                className="ar-btn is-ghost is-icon"
                disabled={frameNotes.length === 0}
                onClick={() => jumpAdjacent(1)}
                title={t("下一条")}
                type="button"
              >
                ↓
              </button>
            </div>
            <div
              className="ar-scrubber"
              title={t("跳到该帧")}
              onPointerDown={(event) => {
                if (!canPreview || event.button !== 0) return;
                const target = event.target as HTMLElement;
                if (target.closest("button")) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                scrubResumeRef.current = Boolean(
                  playerNode?.getSnapshot().playing,
                );
                const rect = event.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const ratio = Math.max(
                  0,
                  Math.min(1, (event.clientX - rect.left) / rect.width),
                );
                seekPreview(Math.round(ratio * (currentFrames - 1)), {
                  preservePlaying: false,
                });
              }}
              onPointerMove={(event) => {
                if (!canPreview) return;
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
                  return;
                }
                const rect = event.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const ratio = Math.max(
                  0,
                  Math.min(1, (event.clientX - rect.left) / rect.width),
                );
                seekPreview(Math.round(ratio * (currentFrames - 1)), {
                  preservePlaying: false,
                });
              }}
              onPointerUp={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
                const resume = scrubResumeRef.current;
                scrubResumeRef.current = false;
                if (!canPreview || !playerNode) return;
                const rect = event.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const ratio = Math.max(
                  0,
                  Math.min(1, (event.clientX - rect.left) / rect.width),
                );
                const safe = Math.max(
                  0,
                  Math.min(
                    currentFrames - 1,
                    Math.round(ratio * (currentFrames - 1)),
                  ),
                );
                if (resume) {
                  setPlayerState((prev) =>
                    prev.frame === safe ? prev : { ...prev, frame: safe },
                  );
                  const token = ++seekTokenRef.current;
                  void (async () => {
                    try {
                      await playerNode.seek(safe);
                      if (seekTokenRef.current === token) {
                        await playerNode.play();
                      }
                    } catch {
                      // player may have unmounted or switched asset
                    }
                  })();
                } else {
                  seekPreview(safe, { preservePlaying: false });
                }
              }}
              onPointerCancel={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
                const resume = scrubResumeRef.current;
                scrubResumeRef.current = false;
                if (resume && playerNode) {
                  const token = ++seekTokenRef.current;
                  void (async () => {
                    try {
                      if (seekTokenRef.current === token) {
                        await playerNode.play();
                      }
                    } catch {
                      // ignore
                    }
                  })();
                }
              }}
            >
              <div className="ar-scrubber-track">
                <div
                  className="ar-scrubber-fill"
                  style={{ width: `${scrubPercent}%` }}
                />
              </div>
              <div
                className="ar-scrubber-head"
                style={{ left: `${scrubPercent}%` }}
              />
              {frameNotes.map((note) => {
                if (note.durationFrames <= 0) return null;
                const leftPct = Math.max(0, Math.min(100, (note.sourceFrame / Math.max(1, currentFrames - 1)) * 100));
                const widthPct = Math.max(0.8, Math.min(100 - leftPct, (note.durationFrames / Math.max(1, currentFrames - 1)) * 100));
                return (
                  <div
                    key={`${note.markerId}:range`}
                    style={{
                      position: "absolute",
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      top: 6,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: note.resolved ? "rgba(16,185,129,0.45)" : "rgba(245,158,11,0.45)",
                      pointerEvents: "none",
                      zIndex: 2,
                    }}
                  />
                );
              })}
              {frameNotes.map((note) => {
                const active = selectedNoteId === note.markerId;
                return (
                  <button
                    aria-label={`${formatSourceTimecode(note.sourceFrame, fps)} ${note.text}`}
                    className={`ar-scrubber-note ${active ? "is-active" : ""}`}
                    key={note.markerId}
                    onClick={(event) => {
                      event.stopPropagation();
                      selectNote(note);
                    }}
                    onPointerDown={(event) => event.stopPropagation()}
                    style={{
                      left: `${Math.max(0, Math.min(100, (note.sourceFrame / Math.max(1, currentFrames - 1)) * 100))}%`,
                      backgroundColor: note.resolved ? "#10b981" : "#f59e0b",
                    }}
                    title={`${noteNumber.get(note.markerId)} · ${note.resolved ? t("已处理") : t("待处理")} ${formatSourceTimecode(note.sourceFrame, fps)} · ${note.text}`}
                    type="button"
                  >
                    {noteNumber.get(note.markerId)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    };

    const renderComposer = () => (
      <div className="ar-composer">
        <textarea
          className="ar-input"
          disabled={!activeAssetId}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => {
            if (!general && playerState.playing) {
              seekTokenRef.current += 1;
              scrubResumeRef.current = false;
              wasPlayingOnFocusRef.current = true;
              void playerNode?.pause();
            }
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              void handleAdd();
            }
          }}
          placeholder={activeAssetId ? t("输入意见") : t("无素材")}
          ref={composerRef}
          rows={2}
          value={text}
        />
        <div className="ar-composer-row">
          <label className="ar-check">
            <input
              checked={general}
              onChange={(event) => {
                setGeneral(event.target.checked);
                if (event.target.checked) {
                  setPinMode(false);
                  setPendingPin(null);
                  setBoxMode(false);
                  setPendingBox(null);
                  setBoxDraft(null);
                  boxDragRef.current = null;
                  setArrowMode(false);
                  setPendingArrow(null);
                  setArrowDraft(null);
                  arrowDragRef.current = null;
                  setRangeInFrame(null);
                  setRangeOutFrame(null);
                }
              }}
              type="checkbox"
            />
            {t("整条素材")}
          </label>
          <button
            className={`ar-btn ${pinMode || pendingPin ? "is-active" : ""}`}
            disabled={general || !canPreview}
            onClick={() => {
              if (pinMode || pendingPin) {
                setPinMode(false);
                setPendingPin(null);
              } else {
                setPinMode(true);
                setBoxMode(false);
                setPendingBox(null);
                setBoxDraft(null);
                boxDragRef.current = null;
                setArrowMode(false);
                setPendingArrow(null);
                if (!fullscreen) setFullscreen(true);
              }
            }}
            type="button"
          >
            {pendingPin
              ? `◎ ${t("已标位置")} · ${t("重选位置")}`
              : `◎ ${t("在画面上点位置")}`}
          </button>
          <button
            className={`ar-btn ${boxMode || pendingBox ? "is-active" : ""}`}
            disabled={general || !canPreview}
            onClick={() => {
              if (boxMode || pendingBox) {
                setBoxMode(false);
                setPendingBox(null);
                setBoxDraft(null);
                boxDragRef.current = null;
              } else {
                setBoxMode(true);
                setPinMode(false);
                setPendingPin(null);
                setArrowMode(false);
                setPendingArrow(null);
                if (!fullscreen) setFullscreen(true);
              }
            }}
            type="button"
          >
            {pendingBox
              ? `▭ ${t("已画框 · 重画框")}`
              : `▭ ${t("在画面上画框")}`}
          </button>
          <button
            className={`ar-btn ${arrowMode || pendingArrow ? "is-active" : ""}`}
            disabled={general || !canPreview}
            onClick={() => {
              if (arrowMode || pendingArrow) {
                setArrowMode(false);
                setPendingArrow(null);
                setArrowDraft(null);
                arrowDragRef.current = null;
              } else {
                setArrowMode(true);
                setPinMode(false);
                setPendingPin(null);
                setBoxMode(false);
                setPendingBox(null);
                setBoxDraft(null);
                boxDragRef.current = null;
                if (!fullscreen) setFullscreen(true);
              }
            }}
            type="button"
          >
            {pendingArrow ? `↗ ${t("已画箭头 · 重画")}` : `↗ ${t("画箭头")}`}
          </button>
          {!general ? (
            <>
              <button
                className={`ar-btn ${rangeInFrame !== null ? "is-active" : ""}`}
                onClick={() => setRangeInFrame(previewFrame)}
                title={t("把当前帧设为区间入点")}
                type="button"
              >
                {rangeInFrame !== null ? `${t("设入点")} ${formatSourceTimecode(rangeInFrame, fps)}` : t("设入点")}
              </button>
              <button
                className={`ar-btn ${rangeOutFrame !== null ? "is-active" : ""}`}
                onClick={() => setRangeOutFrame(previewFrame)}
                title={t("把当前帧设为区间出点")}
                type="button"
              >
                {rangeOutFrame !== null ? `${t("设出点")} ${formatSourceTimecode(rangeOutFrame, fps)}` : t("设出点")}
              </button>
              {(rangeInFrame !== null || rangeOutFrame !== null) ? (
                <button
                  className="ar-btn"
                  onClick={() => {
                    setRangeInFrame(null);
                    setRangeOutFrame(null);
                  }}
                  type="button"
                >
                  {t("清除区间")}
                </button>
              ) : null}
            </>
          ) : null}
          <select
            aria-label={t("分类")}
            className="ar-btn"
            onChange={(event) => setCategory(event.target.value)}
            value={category}
          >
            <option value="">{t("分类…")}</option>
            {REVIEW_TAGS.map((tag) => (
              <option key={tag} value={tag}>
                {t(tag)}
              </option>
            ))}
          </select>
        </div>
        <div className="ar-composer-foot">
          <span className="ar-frame-hint">
            {general
              ? t("整条意见")
              : pinMode
                ? t("点击画面选择位置")
                : boxMode
                  ? t("在画面上按住拖拽画框")
                  : arrowMode
                    ? t("在画面上按住拖拽画箭头")
                    : effectiveRange && effectiveRange.durationFrames > 0
                      ? t("区间 {start}-{end}", { start: formatSourceTimecode(effectiveRange.startFrame, fps), end: formatSourceTimecode(effectiveRange.startFrame + effectiveRange.durationFrames, fps) })
                      : pendingArrow
                        ? t("已画箭头 · 写意见后提交")
                        : pendingBox
                          ? t("已框选区域 · 写意见后提交")
                          : `${t("当前帧")} ${formatSourceTimecode(previewFrame, fps)} · ${previewFrame}${t("帧")}`}
          </span>
          <label className="ar-check">
            <input
              checked={autoResumePlay}
              onChange={(e) => setAutoResumePlay(e.target.checked)}
              type="checkbox"
            />
            {t("提交续播")}
          </label>
          <button
            className="ar-btn is-primary"
            disabled={Boolean(busy) || !activeAssetId || !text.trim()}
            onClick={() => void handleAdd()}
            type="button"
          >
            {general ? t("提交整条") : t("提交批注")}
          </button>
        </div>
      </div>
    );

    const renderCommentsColumn = (options?: { hideComposer?: boolean }) => {
      const filterButtons = (["all", "open", "resolved"] as const).map(
        (key) => (
          <button
            className={filter === key ? "is-active" : ""}
            key={key}
            onClick={() => setFilter(key)}
            type="button"
          >
            {key === "all"
              ? t("全部")
              : key === "open"
                ? t("待处理")
                : t("已处理")}{" "}
            {counts[key]}
          </button>
        ),
      );
      return (
        <aside className={`ar-comments ${fullscreen && shortPane && !compact ? "is-short" : ""}`}>
          <div className="ar-comments-head">
            <div className="ar-comments-title-row">
              <span className="ar-comments-title">
                {t("意见")}{" "}
                <span className="ar-pane-count">{displayItems.length}</span>
              </span>
              <div className="ar-seg">{filterButtons}</div>
            </div>
            <input
              className="ar-search"
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("搜索")}
              value={search}
            />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "nowrap", height: 24, fontSize: 10.5, color: "var(--text-secondary)" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", whiteSpace: "nowrap" }}>
                <input
                  checked={autoAdvanceResolved}
                  onChange={(event) => {
                    const next = event.target.checked;
                    setAutoAdvanceResolved(next);
                    try {
                      localStorage.setItem("chatcut.ar.auto-advance.v1", next ? "1" : "0");
                    } catch {}
                  }}
                  type="checkbox"
                />
                {t("处理后跳下一条")}
              </label>
              <button
                className="ar-btn"
                disabled={counts.resolved === 0 || busy !== null}
                onClick={() => void handleClearResolved()}
                style={{ fontSize: 10.5, height: 22, padding: "0 7px", fontVariantNumeric: "tabular-nums" }}
                type="button"
              >
                {t("清理已处理")} ({counts.resolved})
              </button>
            </div>
          </div>
          <div className="ar-comments-list">
            {visibleItems.length === 0 ? (
              <div className="ar-empty-list">
                {displayItems.length === 0
                  ? fullscreen
                    ? t("暂无")
                    : t("暂无精简")
                  : t("无匹配")}
              </div>
            ) : (
              visibleItems.map((item) => {
                const active = selectedNoteId === item.markerId;
                const ordinal = noteNumber.get(item.markerId);
                return (
                  <div
                    className={`ar-note ${item.resolved ? "is-resolved" : "is-open"} ${active ? "is-active" : ""}`}
                    key={item.markerId}
                    onClick={() => selectNote(item)}
                  >
                    <div className="ar-note-head">
                      <span className="ar-num">
                        {!item.general && ordinal !== undefined
                          ? `#${ordinal}`
                          : t("全")}
                      </span>
                      {item.general ? (
                        <span className="ar-chip">{t("整条素材")}</span>
                      ) : (
                        <button
                          className="ar-chip"
                          onClick={(event) => {
                            event.stopPropagation();
                            selectNote(item);
                          }}
                          title={t("跳到该帧")}
                          type="button"
                        >
                          {formatSourceTimecode(item.sourceFrame, fps)}
                        </button>
                      )}
                      {item.category ? (
                        <span className="ar-chip" title={t("分类…")}>
                          {t(item.category)}
                        </span>
                      ) : null}
                      {item.arrow ? (
                        <span className="ar-chip" title={t("已画箭头")}>
                          ↗ {t("已画箭头")}
                        </span>
                      ) : item.box ? (
                        <span className="ar-chip" title={t("已画框")}>
                          ▭ {t("已画框")}
                        </span>
                      ) : item.pin ? (
                        <span className="ar-chip" title={t("已标位置")}>
                          ◎ {t("已标位置")}
                        </span>
                      ) : null}
                      {!item.general && item.durationFrames > 0 ? (
                        <span className="ar-chip" title={t("区间标记")}>
                          ⏱ {formatSourceTimecode(item.sourceFrame, fps)}–{formatSourceTimecode(item.sourceFrame + item.durationFrames, fps)}
                        </span>
                      ) : null}
                      {item.timelineId !== timelineId ? (
                        <span className="ar-chip" title={t("存于时间线")}>
                          {t("存于时间线")}
                        </span>
                      ) : null}
                      <span
                        className={`ar-note-status ${item.resolved ? "is-resolved" : "is-open"}`}
                      >
                        ● {item.resolved ? t("已处理") : t("待处理")}
                      </span>
                    </div>
                    {editingId === item.markerId ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }} onClick={(e) => e.stopPropagation()}>
                        <textarea
                          className="ar-input"
                          onChange={(e) => setEditText(e.target.value)}
                          rows={2}
                          value={editText}
                        />
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <select
                            className="ar-select"
                            onChange={(e) => setEditCategory(e.target.value)}
                            value={editCategory}
                          >
                            <option value="">{t("分类…")}</option>
                            {REVIEW_TAGS.map((tag) => (
                              <option key={tag} value={tag}>{t(tag)}</option>
                            ))}
                          </select>
                          <button
                            className="ar-btn is-primary"
                            disabled={Boolean(busy) || !editText.trim()}
                            onClick={() => void handleSaveEdit(item)}
                            type="button"
                          >
                            {t("保存")}
                          </button>
                          <button
                            className="ar-btn is-ghost"
                            onClick={() => setEditingId(null)}
                            type="button"
                          >
                            {t("取消")}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="ar-note-text">
                        {item.text || t("无内容")}
                      </div>
                    )}
                    <div className="ar-note-actions">
                      <button
                        className="ar-btn"
                        disabled={Boolean(busy)}
                        onClick={(event) => {
                          event.stopPropagation();
                          void handleToggle(item);
                        }}
                        type="button"
                      >
                        {item.resolved ? t("重新打开") : t("标记已处理")}
                      </button>
                      <button
                        className="ar-btn is-ghost"
                        disabled={Boolean(busy)}
                        onClick={(event) => {
                          event.stopPropagation();
                          setEditingId(item.markerId);
                          setEditText(item.text);
                          setEditCategory(item.category ?? "");
                        }}
                        type="button"
                      >
                        {t("编辑")}
                      </button>
                      <span className="ar-spacer" />
                      <button
                        className="ar-btn is-ghost is-danger"
                        disabled={Boolean(busy)}
                        onClick={(event) => {
                          event.stopPropagation();
                          void handleDelete(item);
                        }}
                        title={t("删除")}
                        type="button"
                      >
                        {t("删除")}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {options?.hideComposer ? null : renderComposer()}
        </aside>
      );
    };

    return (
      <div className={`ar-root ${fullscreen ? "is-fullscreen" : ""}`} ref={rootRef}>
        <style>{ASSET_REVIEW_CSS}</style>
        {error || status ? (
          <div className={`ar-toast ${error ? "is-error" : ""}`}>
            {error ?? status}
          </div>
        ) : null}
        <div className="ar-topbar">
          <div className="ar-topbar-row">
            <h2 className="ar-title">{t("标题")}</h2>
            <div className="ar-topmeta">
              <span className="ar-count is-open">
                ● {t("待处理")} {counts.open}
              </span>
              <span className="ar-count is-done">
                ● {t("已处理")} {counts.resolved}
              </span>
              <button
                className={`ar-btn ${aiOpen ? "is-active" : ""}`}
                disabled={counts.open === 0 || aiBusy}
                onClick={() => setAiOpen((prev) => !prev)}
                style={{ fontVariantNumeric: "tabular-nums" }}
                title={
                  counts.open === 0
                    ? t("没有待处理标注")
                    : t("把当前素材的待处理标注发送给 AI 修改")
                }
                type="button"
              >
                ✦ {t("交给AI修改")} ({counts.open})
              </button>
              <button
                aria-pressed={fullscreen}
                className={`ar-btn ${fullscreen ? "is-active" : ""}`}
                onClick={() => setFullscreen((prev) => !prev)}
                title={`${fullscreen ? t("取消全屏") : t("全屏")} (Esc)`}
                type="button"
              >
                {fullscreen ? `⤡ ${t("取消全屏")}` : `⤢ ${t("全屏")}`}
              </button>
            </div>
          </div>
          <div className="ar-topbar-sub">
            <button
              className="ar-btn"
              disabled={counts.open === 0}
              onClick={() => jumpNextOpen()}
              title={t("跳转到下一条待处理的素材意见")}
              type="button"
            >
              {t("下一条待处理")}
            </button>
            <button
              className={`ar-btn ${importOpen ? "is-active" : ""}`}
              disabled={!activeAssetId}
              onClick={() => {
                setImportOpen((p) => !p);
                setExportOpen(false);
              }}
              title={t("粘贴时间码批注批量导入")}
              type="button"
            >
              {t("导入意见")}
            </button>
            <button
              className={`ar-btn ${exportOpen ? "is-active" : ""}`}
              disabled={displayItems.length === 0}
              onClick={() => {
                setExportOpen((p) => !p);
                setImportOpen(false);
              }}
              title={t("导出 Markdown / CSV 审阅清单")}
              type="button"
            >
              {t("导出")}
            </button>
          </div>
        </div>
        {importOpen && activeAssetId ? (
          <div className="ar-aibar" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <strong style={{ fontSize: 11 }}>{t("粘贴源素材时间码意见（支持 MM:SS / HH:MM:SS / 区间 00:12-00:18 [分类] 内容）")}</strong>
              <button className="ar-btn is-ghost" onClick={() => setImportOpen(false)} type="button">{t("关闭")}</button>
            </div>
            <textarea
              className="ar-input"
              onChange={(e) => setImportText(e.target.value)}
              placeholder={t("示例：\n00:08 [画面] 这个机位曝光略暗\n00:15-00:22 [声音] 背景电流声明显")}
              rows={3}
              value={importText}
            />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 10, color: "var(--text-tertiary)" }}>
                {t("已识别 {n} 条有效意见", { n: parseTimecodeBatchImport(importText, fps).length })}
              </span>
              <button
                className="ar-btn is-primary"
                disabled={Boolean(busy) || parseTimecodeBatchImport(importText, fps).length === 0}
                onClick={() => void handleBatchImport()}
                type="button"
              >
                {t("批量导入到素材")}
              </button>
            </div>
          </div>
        ) : null}
        {exportOpen ? (
          <div className="ar-aibar">
            <span className="ar-aibar-text">{t("导出「{name}」的 {n} 条审阅清单：", { name: assetLabel(activeAsset), n: displayItems.length })}</span>
            <button className="ar-btn" onClick={() => void copyExport("md")} type="button">{t("复制Markdown")}</button>
            <button className="ar-btn" onClick={() => void copyExport("csv")} type="button">{t("复制CSV")}</button>
            {fileActions ? (
              <>
                <button className="ar-btn is-primary" onClick={() => void saveExportFile("md")} type="button">{t("保存 .md")}</button>
                <button className="ar-btn is-primary" onClick={() => void saveExportFile("csv")} type="button">{t("保存 .csv")}</button>
              </>
            ) : null}
            <button className="ar-btn is-ghost" onClick={() => setExportOpen(false)} type="button">{t("取消")}</button>
          </div>
        ) : null}
        {aiOpen && counts.open > 0 ? (
          <div className="ar-aibar">
            <span className="ar-aibar-text">
              {t("AI 将按「{name}」的 {n} 条待处理标注修改，并把对应意见回写为已处理", { name: assetLabel(activeAsset), n: counts.open })}
            </span>
            <select
              aria-label={t("目标对话")}
              className="ar-select"
              onChange={(event) => setAiChatId(event.target.value)}
              value={
                aiChatId || sessionsSnap.chats[0]?.chatId || "__new__"
              }
            >
              {sessionsSnap.chats.map((chat, index) => (
                <option key={chat.chatId} value={chat.chatId}>
                  {chat.label?.trim() || t("项目对话 #{n}", { n: index + 1 })}
                </option>
              ))}
              <option value="__new__">{t("新建对话")}</option>
            </select>
            <button
              className="ar-btn"
              onClick={() => void copyAssetReviewPrompt()}
              type="button"
            >
              {t("复制指令")}
            </button>
            <button
              className="ar-btn is-primary"
              disabled={aiBusy}
              onClick={() => void sendAssetReviewToAi()}
              type="button"
            >
              {aiBusy ? t("发送中") : t("发送给AI")}
            </button>
            <button
              className="ar-btn is-ghost"
              onClick={() => {
                if (aiBusy) {
                  aiAbortRef.current?.abort(new Error("cancel"));
                } else {
                  setAiOpen(false);
                }
              }}
              type="button"
            >
              {t("取消")}
            </button>
          </div>
        ) : null}
        {!fullscreen ? (
          <div className="ar-docked">
            <div className="ar-strip">
              {mediaAssets.map((asset) => renderAssetCard(asset, "strip"))}
            </div>
            <div className="ar-fs-banner">
              <div className="ar-fs-banner-body">
                <div className="ar-fs-banner-title">
                  ⤢ {t("全屏查看画面与标注")}
                  <span className="ar-fs-badge">{t("推荐全屏")}</span>
                </div>
                <div className="ar-fs-banner-desc">
                  {t("非全屏精简提示")}
                </div>
              </div>
              <button
                className="ar-btn is-primary"
                onClick={() => setFullscreen(true)}
                type="button"
              >
                ⤢ {t("进入全屏审阅")}
              </button>
            </div>
            {renderCommentsColumn({ hideComposer: true })}
          </div>
        ) : wide ? (
          <div className="ar-grid-wide">
            <aside className="ar-assets">
              <div className="ar-pane-head">
                <span>{t("素材")}</span>
                <span className="ar-pane-count">{mediaAssets.length}</span>
              </div>
              <div className="ar-assets-list">
                {mediaAssets.map((asset) => renderAssetCard(asset, "rail"))}
              </div>
            </aside>
            <div className="ar-center">{renderViewer()}</div>
            {renderCommentsColumn()}
          </div>
        ) : twoCol ? (
          <div className="ar-two">
            <div className="ar-strip">
              {mediaAssets.map((asset) => renderAssetCard(asset, "strip"))}
            </div>
            <div className="ar-grid-two">
              <div className="ar-center">{renderViewer()}</div>
              {renderCommentsColumn()}
            </div>
          </div>
        ) : (
          <div className="ar-compact">
            <div className="ar-strip">
              {mediaAssets.map((asset) => renderAssetCard(asset, "strip"))}
            </div>
            <div className="ar-center">{renderViewer()}</div>
            {renderCommentsColumn()}
          </div>
        )}
        {showShortcuts ? (
          <div className="ar-shortcuts">{t("快捷键")}</div>
        ) : null}
      </div>
    );
  }

  function AssetReviewItemOverlay(props: TimelineItemOverlayProps) {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    ) as MemoryProjectModel;
    const timeline = (
      snap.timelines as Record<string, TimelineLike | undefined>
    )[props.timelineId];
    const assetId = timeline?.items?.[props.itemId]?.assetId;
    if (!assetId) return null;
    const count = openReviewCount(snap, assetId);
    if (count <= 0) return null;
    return (
      <div
        style={{
          position: "absolute",
          left: 4,
          top: 2,
          pointerEvents: "none",
          padding: "1px 4px",
          borderRadius: 4,
          backgroundColor: "rgba(245, 158, 11, 0.92)",
          color: "#1c1917",
          fontSize: 9,
          fontWeight: 700,
          lineHeight: "12px",
          whiteSpace: "nowrap",
        }}
      >
        {t("素审 {n}", { n: count })}
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "asset-review",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      AssetReviewPanel,
    ),
  );

  ctx.slots.inject("timeline.item.overlay", () =>
    ctx.slots.register(
      {
        id: "asset-review-item-overlay",
        name: "timeline.item.overlay",
      },
      AssetReviewItemOverlay,
    ),
  );
}
