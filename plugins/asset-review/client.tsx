import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PlayerController,
  PluginClientContext,
  SelectionTarget,
  TimelineItemOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { Input } from "@chatcut/ui/input";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  formatSourceTimecode,
  itemCoversFrame,
  normalizeFps,
  readAssetReviewMarker,
  type ReviewMarkerItem,
  type ReviewMarkerLike,
} from "./review-shared";

export const inject = [
  "project",
  "slots",
  "playback",
  "selection",
  "locale",
  "remote",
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
};

type AnyAsset = MemoryProjectModel["assets"][string];
type AnyItem = MemoryProjectModel["timelines"][string]["items"][string];

const MEDIA_TYPES = new Set(["video", "audio"]);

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
  const compWidth = Number(base?.compositionWidth) || 1920;
  const compHeight = Number(base?.compositionHeight) || 1080;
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
    const sourceWidth = Number(asset.width) || compWidth;
    const sourceHeight = Number(asset.height) || compHeight;
    const scale = Math.min(compWidth / sourceWidth, compHeight / sourceHeight);
    const displayWidth = sourceWidth * scale;
    const displayHeight = sourceHeight * scale;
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
        left: (compWidth - displayWidth) / 2,
        rotation: 0,
        top: (compHeight - displayHeight) / 2,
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

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, selection, slots } = ctx;
  if (!project || !slots || !playback || !selection || !locale) return;

  const zh = {
    标题: "素材审阅",
    副标题: "在预览里逐帧写素材意见，绑定素材本身，AI 可读。",
    选择素材: "选择素材…",
    来源素材池: "素材池选中",
    来源所选片段: "所选片段",
    来源播放头: "播放头片段",
    来源手动: "手动选择",
    输入意见: "写这一帧的素材意见（如：这里表演自然、这里有杂音）…",
    记在当前帧: "标注当前帧",
    已添加: "已添加素材审阅",
    全部: "全部",
    待处理: "待处理",
    已处理: "已处理",
    标记已处理: "标记已处理",
    重新打开: "重新打开",
    删除: "删除",
    暂无: "这条素材还没有审阅意见。",
    无素材: "项目里还没有视频或音频素材，先在素材池导入一条吧。",
    无内容: "（无文字）",
    播放: "播放",
    暂停: "暂停",
    上一帧: "上一帧",
    下一帧: "下一帧",
    跳到该帧: "跳到该帧",
    操作失败: "操作失败",
    状态已更新: "状态已更新",
    已删除: "已删除",
    无法预览: "该素材暂时无法预览",
    音频素材: "音频素材",
    没有意见: "无意见",
    存于时间线: "存于时间线",
  };
  locale.register("chatcut.asset-review", { en: zh, zh });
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

    const timelineId = snap.state.timelineId;
    const timeline = (snap.timelines as Record<string, TimelineLike | undefined>)[
      timelineId
    ];
    const fps = normalizeFps(editorSnap.frameRate ?? snap.frameRate);
    const playFrame = Math.max(0, Math.round(Number(editorSnap.frame) || 0));

    const [text, setText] = useState("");
    const [filter, setFilter] = useState<"all" | "open" | "resolved">("all");
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [manualAssetId, setManualAssetId] = useState<string | null>(null);
    const [thumbs, setThumbs] = useState<Record<string, string>>({});
    const requestedThumbs = useRef<Set<string>>(new Set());
    const playerRef = useRef<PlayerController | null>(null);
    const [playerState, setPlayerState] = useState({
      frame: 0,
      playing: false,
      status: "loading",
    });

    const mediaAssets = useMemo(
      () =>
        Object.values(
          snap.assets as Record<string, AssetLike | undefined>,
        )
          .filter(
            (asset): asset is AssetLike =>
              Boolean(asset) &&
              MEDIA_TYPES.has(String(asset!.type ?? "")) &&
              asset!.hidden !== true,
          )
          .sort(
            (a, b) =>
              Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0) ||
              assetLabel(a).localeCompare(assetLabel(b), "zh-CN"),
          ),
      [snap.assets],
    );

    const selectionKey = selectionSnap
      .map((target) =>
        target.kind === "asset"
          ? `asset:${target.assetId}`
          : target.kind === "item"
            ? `item:${target.timelineId}:${target.itemId}`
            : target.kind,
      )
      .join("|");
    useEffect(() => {
      setManualAssetId(null);
    }, [selectionKey, timelineId]);

    useEffect(() => {
      setStatus(null);
      setError(null);
      setText("");
    }, [manualAssetId, timelineId]);

    let autoAssetId: string | undefined;
    let autoSource: "pool" | "item" | "playhead" | null = null;
    for (const target of selectionSnap) {
      if (target.kind === "asset" && assetOf(snap, target.assetId)) {
        autoAssetId = target.assetId;
        autoSource = "pool";
        break;
      }
      if (target.kind === "item" && target.timelineId === timelineId) {
        const item = timeline?.items?.[target.itemId];
        if (item?.assetId && assetOf(snap, item.assetId)) {
          autoAssetId = item.assetId;
          autoSource = "item";
          break;
        }
      }
    }
    if (!autoAssetId && timeline) {
      const playItem = pickItemAtFrame(timeline, playFrame);
      const playAssetId = playItem?.item.assetId;
      if (playAssetId && assetOf(snap, playAssetId)) {
        autoAssetId = playAssetId;
        autoSource = "playhead";
      }
    }
    const activeAssetId =
      manualAssetId && assetOf(snap, manualAssetId)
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
      const player = playerRef.current;
      if (!player) return;
      const sync = () => {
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
      return player.subscribe(sync);
    }, [previewModel, activeAssetId]);

    const missingThumbIds = mediaAssets
      .filter(
        (asset) =>
          !thumbs[asset.id] && !requestedThumbs.current.has(asset.id),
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
      ? allItems
          .filter((item) => item.assetId === activeAssetId)
          .sort(
            (a, b) =>
              a.sourceFrame - b.sourceFrame ||
              Number(a.resolved) - Number(b.resolved),
          )
      : [];
    const counts = {
      all: assetItems.length,
      open: assetItems.filter((item) => !item.resolved).length,
      resolved: assetItems.filter((item) => item.resolved).length,
    };
    const visibleItems = assetItems.filter((item) =>
      filter === "all"
        ? true
        : filter === "open"
          ? !item.resolved
          : item.resolved,
    );

    const currentFrames = activeAsset ? assetFrames(activeAsset, fps) : 1;
    const previewFrame = Math.max(
      0,
      Math.min(currentFrames - 1, Math.round(playerState.frame)),
    );
    const canPreview =
      Boolean(activeAsset) &&
      (activeAsset?.type === "video" || activeAsset?.type === "audio") &&
      Boolean(previewModel);

    function seekPreview(frame: number) {
      const safe = Math.max(0, Math.min(currentFrames - 1, frame));
      void playerRef.current?.seek(safe);
    }

    async function handleAdd() {
      const trimmed = text.trim();
      if (!trimmed || busy || !activeAssetId) return;
      setBusy("add");
      setError(null);
      setStatus(null);
      try {
        const res = await remote.assetReview.add({
          timelineId,
          assetId: activeAssetId,
          frame: previewFrame,
          text: trimmed,
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        setText("");
        setStatus(
          `${t("已添加")} @${formatSourceTimecode(res.value.sourceFrame, fps)}`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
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
        else setStatus(t("状态已更新"));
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

    if (mediaAssets.length === 0) {
      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 items-center justify-center p-6">
          <div className="border-divider bg-surface-overlay text-text-secondary w-full max-w-sm rounded-lg border px-4 py-5 text-center text-xs">
            {t("无素材")}
          </div>
        </div>
      );
    }

    const scrubPercent =
      (previewFrame / Math.max(1, currentFrames - 1)) * 100;

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-2 overflow-hidden p-3">
        <div className="min-w-0">
          <h2 className="text-ui-body font-medium">{t("标题")}</h2>
          <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
        </div>

        {(error || status) && (
          <div
            className={
              error
                ? "border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-xs"
                : "border-divider bg-surface-overlay text-text-secondary rounded-md border px-2.5 py-1.5 text-xs"
            }
          >
            {error ?? status}
          </div>
        )}

        {/* 素材选择条 */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {mediaAssets.map((asset) => {
            const open = openReviewCount(snap, asset.id);
            const active = asset.id === activeAssetId;
            const thumb = thumbs[asset.id];
            return (
              <button
                className={
                  active
                    ? "border-primary bg-surface-overlay w-[92px] shrink-0 rounded-md border p-1 text-left"
                    : "border-divider hover:bg-surface-overlay w-[92px] shrink-0 rounded-md border p-1 text-left"
                }
                key={asset.id}
                onClick={() => setManualAssetId(asset.id)}
                title={assetLabel(asset)}
                type="button"
              >
                <div className="bg-surface-elevated text-text-tertiary relative flex h-10 w-full items-center justify-center overflow-hidden rounded text-[11px]">
                  {thumb ? (
                    <img
                      alt=""
                      className="h-full w-full object-cover"
                      src={`data:image/png;base64,${thumb}`}
                    />
                  ) : (
                    <span>{asset.type === "audio" ? "♪" : "…"}</span>
                  )}
                  {open > 0 && (
                    <span
                      className="absolute top-0.5 right-0.5 rounded px-1 text-[9px] leading-3 font-bold text-black"
                      style={{ backgroundColor: "#f59e0b" }}
                    >
                      {open}
                    </span>
                  )}
                </div>
                <div className="text-text-secondary mt-0.5 truncate text-[10px] leading-3">
                  {assetLabel(asset)}
                </div>
              </button>
            );
          })}
        </div>

        {/* 预览 + 当前素材信息 */}
        {activeAsset && (
          <div className="border-divider bg-surface-overlay overflow-hidden rounded-lg border">
            <div className="border-divider flex items-center justify-between gap-2 border-b px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="truncate text-xs font-medium">
                  {assetLabel(activeAsset)}
                </div>
                <div className="text-text-tertiary text-[11px]">
                  {TYPE_LABEL[String(activeAsset.type)] ?? activeAsset.type}
                  {sourceLabel ? ` · ${sourceLabel}` : ""}
                  {activeAsset.duration
                    ? ` · ${formatSeconds(Number(activeAsset.duration))}`
                    : ""}
                </div>
              </div>
            </div>
            <div className="relative h-[168px] w-full bg-black">
              {previewModel ? (
                <Player
                  className="h-full w-full"
                  key={activeAsset.id}
                  model={previewModel}
                  ref={playerRef}
                />
              ) : (
                <div className="text-text-tertiary flex h-full items-center justify-center text-xs">
                  {t("无法预览")}
                </div>
              )}
              {activeAsset.type === "audio" && (
                <div className="text-text-tertiary pointer-events-none absolute inset-0 flex items-center justify-center text-xs">
                  ♪ {t("音频素材")}
                </div>
              )}
            </div>
            <div className="space-y-1.5 px-2.5 py-2">
              <div className="flex items-center gap-1.5">
                <Button
                  disabled={!canPreview}
                  onClick={() => {
                    if (playerState.playing) void playerRef.current?.pause();
                    else void playerRef.current?.play();
                  }}
                  size="compact"
                  variant="outline"
                >
                  {playerState.playing ? t("暂停") : t("播放")}
                </Button>
                <Button
                  disabled={!canPreview}
                  onClick={() => seekPreview(previewFrame - 1)}
                  size="compact"
                  title={t("上一帧")}
                  variant="ghost"
                >
                  ‹
                </Button>
                <Button
                  disabled={!canPreview}
                  onClick={() => seekPreview(previewFrame + 1)}
                  size="compact"
                  title={t("下一帧")}
                  variant="ghost"
                >
                  ›
                </Button>
                <span className="text-text-secondary text-ui-caption tabular-nums">
                  {formatSourceTimecode(previewFrame, fps)} ·{" "}
                  {Math.round(previewFrame)}/{Math.max(0, currentFrames - 1)}f
                </span>
              </div>
              <div
                className="relative h-4 cursor-pointer select-none"
                onClick={(event) => {
                  if (!canPreview) return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  if (rect.width <= 0) return;
                  const ratio = Math.max(
                    0,
                    Math.min(1, (event.clientX - rect.left) / rect.width),
                  );
                  seekPreview(Math.round(ratio * (currentFrames - 1)));
                }}
                title={t("跳到该帧")}
              >
                <div className="bg-surface-elevated absolute top-1.5 right-0 left-0 h-1 rounded-full" />
                <div
                  className="bg-text-primary absolute top-0 h-4 w-0.5 -translate-x-1/2"
                  style={{ left: `${scrubPercent}%` }}
                />
                {assetItems.map((item) => (
                  <button
                    aria-label={`${formatSourceTimecode(item.sourceFrame, fps)} ${item.text}`}
                    className="absolute top-0.5 h-3 w-1.5 -translate-x-1/2 cursor-pointer rounded-full border-0 p-0"
                    key={item.markerId}
                    onClick={(event) => {
                      event.stopPropagation();
                      seekPreview(item.sourceFrame);
                    }}
                    style={{
                      left: `${Math.max(0, Math.min(100, (item.sourceFrame / Math.max(1, currentFrames - 1)) * 100))}%`,
                      backgroundColor: item.resolved ? "#10b981" : "#f59e0b",
                    }}
                    title={`${item.resolved ? t("已处理") : t("待处理")} ${formatSourceTimecode(item.sourceFrame, fps)} · ${item.text}`}
                    type="button"
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <Input
            disabled={!activeAssetId}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                void handleAdd();
              }
            }}
            placeholder={activeAssetId ? t("输入意见") : t("无素材")}
            value={text}
          />
          <Button
            disabled={Boolean(busy) || !activeAssetId || !text.trim()}
            onClick={() => void handleAdd()}
            size="compact"
          >
            {t("记在当前帧")}
          </Button>
        </div>

        <div className="flex items-center gap-1">
          {(["all", "open", "resolved"] as const).map((key) => (
            <Button
              key={key}
              onClick={() => setFilter(key)}
              size="compact"
              variant={filter === key ? "secondary" : "ghost"}
            >
              {key === "all"
                ? t("全部")
                : key === "open"
                  ? t("待处理")
                  : t("已处理")}{" "}
              {counts[key]}
            </Button>
          ))}
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
          {!activeAsset ? (
            <div className="text-text-tertiary border-divider rounded-lg border border-dashed px-3 py-4 text-center text-xs">
              {t("选择素材")}
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="text-text-tertiary border-divider rounded-lg border border-dashed px-3 py-4 text-center text-xs">
              {t("暂无")}
            </div>
          ) : (
            visibleItems.map((item) => (
              <div
                className="border-divider bg-surface-overlay space-y-1.5 rounded-lg border p-2.5"
                key={item.markerId}
                style={{
                  borderLeft: `3px solid ${item.resolved ? "#10b981" : "#f59e0b"}`,
                }}
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-text-primary text-xs leading-relaxed break-words whitespace-pre-wrap">
                      {item.text || t("无内容")}
                    </div>
                    <div className="text-text-tertiary flex flex-wrap items-center gap-x-1.5 text-[11px]">
                      <span
                        style={{
                          color: item.resolved ? "#10b981" : "#f59e0b",
                        }}
                      >
                        ● {item.resolved ? t("已处理") : t("待处理")}
                      </span>
                      <span className="tabular-nums">
                        {formatSourceTimecode(item.sourceFrame, fps)}
                      </span>
                      <span className="tabular-nums">
                        第 {item.sourceFrame} 帧
                      </span>
                      {item.timelineId !== timelineId && (
                        <span title={t("存于时间线")}>
                          ·{" "}
                          {item.timelineName
                            ? `${t("存于时间线")}：${item.timelineName}`
                            : t("存于时间线")}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    className="text-text-tertiary hover:text-destructive shrink-0 px-1 text-xs"
                    disabled={Boolean(busy)}
                    onClick={() => void handleDelete(item)}
                    title={t("删除")}
                    type="button"
                  >
                    ×
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    disabled={!canPreview}
                    onClick={() => seekPreview(item.sourceFrame)}
                    size="compact"
                    variant="secondary"
                  >
                    {t("跳到该帧")}
                  </Button>
                  <Button
                    disabled={Boolean(busy)}
                    onClick={() => void handleToggle(item)}
                    size="compact"
                    variant="outline"
                  >
                    {item.resolved ? t("重新打开") : t("标记已处理")}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  function AssetReviewItemOverlay(props: TimelineItemOverlayProps) {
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
        素审 {count}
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
