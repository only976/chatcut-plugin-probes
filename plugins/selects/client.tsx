import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PlayerController,
  PluginClientContext,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

export const inject = [
  "project",
  "slots",
  "playback",
  "fileActions",
  "locale",
  "remote",
];

type SelStatus = "pending" | "picked" | "rejected";
type Selection = { status: SelStatus; inFrame: number; outFrame: number };
type FilterKey = "all" | "picked" | "pending" | "rejected";

type AnyAsset = MemoryProjectModel["assets"][string];
type VideoAsset = Extract<AnyAsset, { type: "video" }>;
type AnyItem = MemoryProjectModel["timelines"][string]["items"][string];

function toFps(frameRate: unknown): number {
  const n = Number(frameRate);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function assetFrames(asset: AnyAsset, fps: number): number {
  const duration = Number((asset as { duration?: unknown }).duration ?? 0);
  return Math.max(1, Math.floor((duration / 1_000_000) * fps));
}

function formatTime(frame: number, fps: number): string {
  const totalSec = Math.max(0, frame / fps);
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  const f = Math.floor(frame % Math.round(fps));
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(f).padStart(2, "0")}`;
}

function makePreviewModel(
  snapshot: Readonly<MemoryProjectModel>,
  assetId: string,
): MemoryProjectModel | null {
  const asset = snapshot.assets[assetId];
  if (!asset || asset.type !== "video") return null;
  const fps = toFps(snapshot.frameRate);
  const base =
    snapshot.timelines[snapshot.state.timelineId] ??
    Object.values(snapshot.timelines)[0];
  const compWidth = Number(base?.compositionWidth) || 1920;
  const compHeight = Number(base?.compositionHeight) || 1080;
  const durationFrames = assetFrames(asset, fps);
  const sourceWidth = Number(asset.width) || compWidth;
  const sourceHeight = Number(asset.height) || compHeight;
  const scale = Math.min(compWidth / sourceWidth, compHeight / sourceHeight);
  const displayWidth = sourceWidth * scale;
  const displayHeight = sourceHeight * scale;

  let model: MemoryProjectModel;
  try {
    model = structuredClone(snapshot) as MemoryProjectModel;
  } catch {
    return null;
  }
  const timelineId = `selects-preview:${asset.id}`;
  const videoId = `${timelineId}:video`;
  const audioId = `${timelineId}:audio`;
  const items: Record<string, AnyItem> = {};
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
  const audioTracks = [];
  if (asset.hasAudio) {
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
      type: "audio" as const,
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
    videoTracks: [
      {
        hidden: false,
        id: `${timelineId}:video-track`,
        items: [videoId],
        locked: false,
        muted: false,
        name: null,
        type: "video",
      },
    ],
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
    [timelineId]: previewTimeline as unknown as MemoryProjectModel["timelines"][string],
  };
  return model;
}

export function apply(ctx: PluginClientContext) {
  const { fileActions, locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !fileActions || !locale) return;

  const zh = {
    标题: "素材选片台",
    副标题: "快速过素材、标入出点与精选，再把精选片段直接拼成一条粗剪时间线。",
    全部: "全部",
    已选: "已选",
    待定: "待定",
    淘汰: "淘汰",
    创建粗剪: "创建粗剪",
    创建中: "创建中…",
    导入视频: "导入视频",
    导入中: "导入中…",
    空标题: "把要筛选的视频放进项目",
    空说明: "一次导入整批素材，逐条预览并标出入点、出点和是否采用。选完直接生成粗剪时间线，不用再回媒体池一个个拖。",
    步骤1: "导入视频",
    步骤2: "看片标记 I/O/F/X",
    步骤3: "一键生成粗剪",
    选中时长: "采用范围",
    入点: "入点",
    出点: "出点",
    设入点: "设入点 (I)",
    设出点: "设出点 (O)",
    播放: "播放",
    暂停: "暂停",
    上一帧: "上一帧",
    下一帧: "下一帧",
    状态: "当前判断",
    待定说明: "还没决定，按 F 收藏 / X 淘汰",
    精选说明: "会进入粗剪",
    淘汰说明: "不进入粗剪",
    快捷键: "快捷键：← → 切换素材 · 空格 播放/暂停 · I / O 标入出点 · F 收藏 · X 淘汰 · U 恢复待定",
    片段: "条已选片段",
    请先收藏: "按 F 收藏至少一条素材后即可生成粗剪",
    已创建: "已创建粗剪时间线",
    当前: "当前",
    自动保存: "标记自动保存",
    保存失败: "保存失败",
    读条失败: "读取素材缩略图失败",
  };
  locale.register("chatcut.selects", { en: zh, zh });
  const t = locale.bind("chatcut.selects");

  const Player = playback.Player;

  function SelectsPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);

    const fps = toFps(snap.frameRate);
    const videoAssets = useMemo(
      () =>
        Object.values(snap.assets).filter(
          (asset): asset is VideoAsset => asset.type === "video",
        ),
      [snap],
    );

    const [selections, setSelections] = useState<Record<string, Selection>>(
      {},
    );
    const [loaded, setLoaded] = useState(false);
    const [currentId, setCurrentId] = useState("");
    const [filter, setFilter] = useState<FilterKey>("all");
    const [inFrame, setInFrame] = useState(0);
    const [outFrame, setOutFrame] = useState(0);
    const [thumbs, setThumbs] = useState<Record<string, string>>({});
    const requestedThumbs = useRef<Set<string>>(new Set());
    const initFor = useRef<string | null>(null);
    const [playerState, setPlayerState] = useState({
      frame: 0,
      playing: false,
      status: "loading",
    });
    const playerRef = useRef<PlayerController | null>(null);
    const [busy, setBusy] = useState<"import" | "cut" | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);

    const projectId = snap.projectId;
    useEffect(() => {
      setLoaded(false);
      void remote.selects
        .loadSelections()
        .then((res) => {
          if (!res.ok) throw res.error;
          setSelections(res.value.selections);
          setLoaded(true);
        })
        .catch((err) => {
          setLoaded(true);
          setError(err instanceof Error ? err.message : String(err));
        });
    }, [projectId]);

    useEffect(() => {
      if (videoAssets.length === 0) {
        setCurrentId("");
        return;
      }
      if (!videoAssets.some((asset) => asset.id === currentId)) {
        setCurrentId(videoAssets[0]!.id);
      }
    }, [videoAssets, currentId]);

    const currentAsset =
      videoAssets.find((asset) => asset.id === currentId) ?? videoAssets[0];
    const currentFrames = currentAsset
      ? assetFrames(currentAsset, fps)
      : 1;

    useEffect(() => {
      if (!currentAsset || !loaded) return;
      if (initFor.current === currentAsset.id) return;
      initFor.current = currentAsset.id;
      const saved = selections[currentAsset.id];
      setInFrame(
        saved ? Math.min(saved.inFrame, currentFrames - 1) : 0,
      );
      setOutFrame(
        saved
          ? Math.min(Math.max(saved.outFrame, saved.inFrame), currentFrames - 1)
          : currentFrames - 1,
      );
      const savedStatus = saved?.status ?? "pending";
      if (savedStatus === "rejected" || savedStatus === "picked") {
        setFilter("all");
      }
    }, [currentAsset, currentFrames, loaded, selections]);

    const previewModel = useMemo(() => {
      if (!currentAsset) return null;
      return makePreviewModel(snap, currentAsset.id);
    }, [snap, currentAsset?.id]);

    useEffect(() => {
      const player = playerRef.current;
      if (!player) return;
      const sync = () => {
        try {
          const s = player.getSnapshot();
          setPlayerState({
            frame: s.frame,
            playing: s.playing,
            status: s.status,
          });
        } catch {
          // player may be between mounts
        }
      };
      sync();
      return player.subscribe(sync);
    }, [previewModel, currentAsset?.id]);

    const filteredAssets = useMemo(() => {
      if (filter === "all") return videoAssets;
      return videoAssets.filter(
        (asset) => (selections[asset.id]?.status ?? "pending") === filter,
      );
    }, [filter, selections, videoAssets]);

    const counts = useMemo(() => {
      const c = { all: videoAssets.length, picked: 0, pending: 0, rejected: 0 };
      for (const asset of videoAssets) {
        const s = selections[asset.id]?.status ?? "pending";
        c[s]++;
      }
      return c;
    }, [selections, videoAssets]);

    useEffect(() => {
      const missing = filteredAssets
        .filter(
          (asset) =>
            !thumbs[asset.id] && !requestedThumbs.current.has(asset.id),
        )
        .slice(0, 48)
        .map((asset) => asset.id);
      if (missing.length === 0) return;
      for (const id of missing) requestedThumbs.current.add(id);
      void remote.selects
        .readThumbs({ assetIds: missing })
        .then((res) => {
          if (!res.ok) return;
          setThumbs((prev) => {
            const next = { ...prev };
            for (const tItem of res.value.thumbs) {
              if (tItem.base64Png) next[tItem.assetId] = tItem.base64Png;
            }
            return next;
          });
        })
        .catch(() => undefined);
    }, [filteredAssets, thumbs]);

    const currentSelection: Selection = currentAsset
      ? {
          status:
            selections[currentAsset.id]?.status ??
            (loaded ? "pending" : "pending"),
          inFrame,
          outFrame,
        }
      : { status: "pending", inFrame: 0, outFrame: 0 };

    async function persist(
      assetId: string,
      status: SelStatus,
      nextIn: number,
      nextOut: number,
    ) {
      const safeIn = Math.max(0, Math.min(nextIn, currentFrames - 1));
      const safeOut = Math.max(safeIn, Math.min(nextOut, currentFrames - 1));
      setSelections((prev) => ({
        ...prev,
        [assetId]: { status, inFrame: safeIn, outFrame: safeOut },
      }));
      const res = await remote.selects.saveSelection({
        assetId,
        status,
        inFrame: safeIn,
        outFrame: safeOut,
      });
      if (!res.ok) {
        setError(`${t("保存失败")}: ${res.error.message}`);
      }
    }

    function setStatusForCurrent(next: SelStatus) {
      if (!currentAsset) return;
      void persist(currentAsset.id, next, inFrame, outFrame);
      setNote(null);
    }

    function markIn() {
      if (!currentAsset) return;
      const nextIn = Math.max(
        0,
        Math.min(playerState.frame, currentFrames - 1),
      );
      const nextOut = Math.max(nextIn, outFrame);
      setInFrame(nextIn);
      if (nextOut !== outFrame) setOutFrame(nextOut);
      void persist(currentAsset.id, currentSelection.status, nextIn, nextOut);
    }

    function markOut() {
      if (!currentAsset) return;
      const nextOut = Math.max(
        inFrame,
        Math.min(playerState.frame, currentFrames - 1),
      );
      setOutFrame(nextOut);
      void persist(currentAsset.id, currentSelection.status, inFrame, nextOut);
    }

    function switchAsset(delta: number) {
      if (videoAssets.length === 0) return;
      const list = filteredAssets.length > 0 ? filteredAssets : videoAssets;
      const idx = list.findIndex((asset) => asset.id === currentAsset?.id);
      const next = list[(idx + delta + list.length) % list.length];
      if (next) {
        setCurrentId(next.id);
        setError(null);
        setStatus(null);
        setNote(null);
      }
    }

    function switchToAsset(assetId: string) {
      if (assetId === currentAsset?.id) return;
      setCurrentId(assetId);
      setError(null);
      setStatus(null);
      setNote(null);
    }

    useEffect(() => {
      function onKeyDown(event: KeyboardEvent) {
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
        if (!currentAsset) return;
        if (event.key === " ") {
          event.preventDefault();
          if (playerState.playing) void playerRef.current?.pause();
          else void playerRef.current?.play();
        } else if (event.key === "i" || event.key === "I") {
          event.preventDefault();
          markIn();
        } else if (event.key === "o" || event.key === "O") {
          event.preventDefault();
          markOut();
        } else if (event.key === "f" || event.key === "F") {
          event.preventDefault();
          setStatusForCurrent("picked");
        } else if (event.key === "x" || event.key === "X") {
          event.preventDefault();
          setStatusForCurrent("rejected");
        } else if (event.key === "u" || event.key === "U") {
          event.preventDefault();
          setStatusForCurrent("pending");
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          switchAsset(-1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          switchAsset(1);
        }
      }
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    });

    async function importVideos() {
      if (busy) return;
      setBusy("import");
      setError(null);
      setStatus(null);
      try {
        const paths = await fileActions!.open({
          multiple: true,
          extensions: ["mp4", "mov", "m4v", "mkv", "webm", "avi"],
        });
        if (paths.length === 0) return;
        const res = await remote.selects.importVideos({ paths });
        if (!res.ok) throw res.error;
        if (res.value.imported.length > 0) {
          setCurrentId(res.value.imported[0]!);
          setStatus(
            `已导入 ${res.value.imported.length} 条视频${res.value.failed.length ? `，${res.value.failed.length} 条失败` : ""}`,
          );
        } else {
          setError(
            res.value.failed[0]?.error ?? "没有成功导入任何视频",
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    async function createRoughCut() {
      if (busy || videoAssets.length === 0) return;
      setBusy("cut");
      setError(null);
      setNote(null);
      try {
        const items = videoAssets
          .filter(
            (asset) => (selections[asset.id]?.status ?? "pending") === "picked",
          )
          .map((asset) => {
            const sel = selections[asset.id]!;
            return {
              assetId: asset.id,
              inFrame: sel.inFrame,
              outFrame: sel.outFrame,
            };
          });
        if (items.length === 0) {
          setNote(t("请先收藏"));
          return;
        }
        const res = await remote.selects.createRoughCut({
          items,
          name: "精选粗剪",
        });
        if (!res.ok) throw res.error;
        setStatus(
          `已创建粗剪时间线「${res.value.name}」· ${res.value.clipCount} 段 / ${Math.round(res.value.totalFrames / fps)} 秒`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    if (videoAssets.length === 0) {
      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 items-center justify-center overflow-y-auto p-6">
          <div className="border-divider bg-surface-overlay w-full max-w-md space-y-4 rounded-xl border p-6 text-center">
            <div className="bg-surface-elevated text-text-secondary mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xl">
              ▶
            </div>
            <div className="space-y-1.5">
              <h2 className="text-ui-title font-medium">{t("空标题")}</h2>
              <p className="text-text-secondary text-ui-caption leading-relaxed">
                {t("空说明")}
              </p>
            </div>
            <div className="text-text-tertiary text-ui-caption flex items-center justify-center gap-2">
              <span>1 {t("步骤1")}</span>
              <span>→</span>
              <span>2 {t("步骤2")}</span>
              <span>→</span>
              <span>3 {t("步骤3")}</span>
            </div>
            <Button
              disabled={busy !== null}
              onClick={() => void importVideos()}
              size="compact"
              variant="default"
            >
              {busy === "import" ? t("导入中") : t("导入视频")}
            </Button>
          </div>
        </div>
      );
    }

    const selectedCount = counts.picked;
    const currentDuration = Math.max(1, outFrame - inFrame + 1);
    const playheadPercent = Math.max(
      0,
      Math.min(100, (playerState.frame / Math.max(1, currentFrames - 1)) * 100),
    );
    const inPercent = (inFrame / Math.max(1, currentFrames - 1)) * 100;
    const outPercent = (outFrame / Math.max(1, currentFrames - 1)) * 100;

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-2.5 overflow-hidden p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-ui-body font-medium">{t("标题")}</h2>
            <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              disabled={busy !== null}
              onClick={() => void importVideos()}
              size="compact"
              variant="outline"
            >
              {busy === "import" ? t("导入中") : t("导入视频")}
            </Button>
            <Button
              disabled={busy !== null || selectedCount === 0}
              onClick={() => void createRoughCut()}
              size="compact"
              variant="default"
            >
              {busy === "cut" ? t("创建中") : `${t("创建粗剪")} (${selectedCount})`}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {(
              [
                ["all", "全部", counts.all],
                ["picked", "已选", counts.picked],
                ["pending", "待定", counts.pending],
                ["rejected", "淘汰", counts.rejected],
              ] as [FilterKey, string, number][]
            ).map(([key, labelKey, count]) => (
              <button
                className={
                  filter === key
                    ? "rounded-control bg-surface-overlay text-text-primary border border-divider px-2.5 py-1 text-xs font-medium"
                    : "rounded-control text-text-secondary hover:text-text-primary border border-transparent px-2.5 py-1 text-xs"
                }
                key={key}
                onClick={() => setFilter(key)}
                type="button"
              >
                {t(labelKey)}{" "}
                <span className="text-text-tertiary tabular-nums">{count}</span>
              </button>
            ))}
          </div>
          <div className="text-text-tertiary text-ui-caption flex items-center gap-2">
            {selectedCount > 0 ? (
              <span>
                {selectedCount} {t("片段")}
              </span>
            ) : (
              <span>{t("请先收藏")}</span>
            )}
          </div>
        </div>

        {(error || status || note) && (
          <div
            className={
              error
                ? "border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-xs"
                : "border-divider bg-surface-overlay text-text-secondary rounded-md border px-2.5 py-1.5 text-xs"
            }
          >
            {error ?? note ?? status}
          </div>
        )}

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_250px] gap-2.5">
          <div className="flex min-h-0 min-w-0 flex-col gap-2">
            <div className="border-divider bg-surface-overlay flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border">
              <div className="border-divider flex items-center justify-between gap-2 border-b px-2.5 py-1.5">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">
                    {currentAsset?.name || "视频"}
                  </div>
                  <div className="text-text-tertiary text-[11px] tabular-nums">
                    第 {videoAssets.findIndex((a) => a.id === currentAsset?.id) + 1} / {videoAssets.length} 条 · {Math.round(currentFrames / fps)} 秒
                  </div>
                </div>
                <span className="text-text-tertiary text-ui-caption shrink-0">
                  {t("自动保存")}
                </span>
              </div>
              <div className="relative min-h-[180px] flex-1 overflow-hidden bg-black">
                {previewModel ? (
                  <Player
                    className="h-full w-full"
                    key={currentAsset?.id}
                    model={previewModel}
                    ref={playerRef}
                  />
                ) : (
                  <div className="text-text-tertiary flex h-full items-center justify-center text-xs">
                    无法生成预览
                  </div>
                )}
              </div>
              <div className="space-y-2 px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <Button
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
                    onClick={() =>
                      void playerRef.current?.seek(
                        Math.max(0, playerState.frame - 1),
                      )
                    }
                    size="compact"
                    variant="ghost"
                  >
                    ‹
                  </Button>
                  <Button
                    onClick={() =>
                      void playerRef.current?.seek(
                        Math.min(currentFrames - 1, playerState.frame + 1),
                      )
                    }
                    size="compact"
                    variant="ghost"
                  >
                    ›
                  </Button>
                  <span className="text-text-secondary ml-1 text-ui-caption tabular-nums">
                    {formatTime(playerState.frame, fps)} /{" "}
                    {formatTime(currentFrames - 1, fps)}
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <Button
                      onClick={markIn}
                      size="compact"
                      variant="ghost"
                    >
                      {t("设入点")}
                    </Button>
                    <Button
                      onClick={markOut}
                      size="compact"
                      variant="ghost"
                    >
                      {t("设出点")}
                    </Button>
                  </div>
                </div>
                <div className="space-y-1">
                  <div
                    className="relative h-5 cursor-pointer select-none"
                    onClick={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0) return;
                      const ratio = Math.max(
                        0,
                        Math.min(1, (event.clientX - rect.left) / rect.width),
                      );
                      void playerRef.current?.seek(
                        Math.round(ratio * (currentFrames - 1)),
                      );
                    }}
                    title="点击跳转播放位置"
                  >
                    <div className="bg-surface-elevated absolute left-0 right-0 top-2 h-1 rounded-full" />
                    <div
                      className="absolute top-2 h-1 rounded-full bg-emerald-500/70"
                      style={{
                        left: `${inPercent}%`,
                        width: `${Math.max(1, outPercent - inPercent)}%`,
                      }}
                    />
                    <div
                      className="bg-text-primary absolute top-0.5 h-4 w-0.5 -translate-x-1/2"
                      style={{ left: `${playheadPercent}%` }}
                    />
                    <div
                      className="absolute top-1 h-3 w-1 -translate-x-1/2 rounded-sm bg-emerald-400"
                      style={{ left: `${inPercent}%` }}
                    />
                    <div
                      className="absolute top-1 h-3 w-1 -translate-x-1/2 rounded-sm bg-emerald-400"
                      style={{ left: `${outPercent}%` }}
                    />
                  </div>
                  <div className="text-text-tertiary flex items-center justify-between text-[11px] tabular-nums">
                    <span>
                      {t("入点")} {inFrame} · {t("出点")} {outFrame}
                    </span>
                    <span>
                      {t("选中时长")} {(currentDuration / fps).toFixed(1)}s
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="border-divider bg-surface-overlay flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border p-3">
            <div className="space-y-1.5">
              <div className="text-text-tertiary text-[11px] font-medium uppercase tracking-wide">
                {t("状态")}
              </div>
              <div className="space-y-1">
                {(
                  [
                    ["picked", "精选", "精选说明", "border-emerald-500/60 bg-emerald-500/10 text-emerald-500"],
                    ["pending", "待定", "待定说明", "border-divider bg-surface-elevated text-text-secondary"],
                    ["rejected", "淘汰", "淘汰说明", "border-divider bg-surface-elevated text-text-tertiary"],
                  ] as [SelStatus, string, string, string][]
                ).map(([key, labelKey, descKey, activeCls]) => (
                  <button
                    className={
                      currentSelection.status === key
                        ? `w-full rounded-md border px-2.5 py-2 text-left ${activeCls}`
                        : "border-divider text-text-secondary hover:text-text-primary w-full rounded-md border border-transparent px-2.5 py-2 text-left"
                    }
                    key={key}
                    onClick={() => setStatusForCurrent(key)}
                    type="button"
                  >
                    <div className="text-xs font-medium">
                      {key === "picked" ? "★ " : key === "rejected" ? "✕ " : "· "}
                      {t(labelKey)}
                    </div>
                    <div className="text-[11px] opacity-80">{t(descKey)}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="border-divider border-t pt-2.5">
              <div className="text-text-tertiary mb-1.5 text-[11px] font-medium uppercase tracking-wide">
                范围
              </div>
              <div className="text-text-secondary space-y-1 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span>{t("入点")}</span>
                  <span>{formatTime(inFrame, fps)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{t("出点")}</span>
                  <span>{formatTime(outFrame, fps)}</span>
                </div>
                <div className="text-text-primary flex justify-between font-medium">
                  <span>{t("选中时长")}</span>
                  <span>{(currentDuration / fps).toFixed(1)}s</span>
                </div>
              </div>
            </div>

            <div className="text-text-tertiary mt-auto text-[11px] leading-relaxed">
              {t("快捷键")}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 gap-1.5 overflow-x-auto pb-1">
          {filteredAssets.length === 0 ? (
            <div className="text-text-tertiary py-3 text-xs">
              这个分类下暂时没有素材。
            </div>
          ) : (
            filteredAssets.map((asset) => {
              const sel = selections[asset.id];
              const status = sel?.status ?? "pending";
              const isCurrent = asset.id === currentAsset?.id;
              const bg = thumbs[asset.id];
              return (
                <button
                  className={
                    isCurrent
                      ? "border-text-primary bg-surface-overlay w-[108px] shrink-0 rounded-md border p-1 text-left"
                      : "border-divider bg-surface-overlay/60 hover:bg-surface-overlay w-[108px] shrink-0 rounded-md border p-1 text-left"
                  }
                  key={asset.id}
                  onClick={() => switchToAsset(asset.id)}
                  type="button"
                >
                  <div className="relative mb-1 aspect-video overflow-hidden rounded bg-black">
                    {bg ? (
                      <img
                        alt=""
                        className="h-full w-full object-cover"
                        src={`data:image/png;base64,${bg}`}
                      />
                    ) : (
                      <div className="text-text-tertiary/40 flex h-full items-center justify-center text-[10px]">
                        预览
                      </div>
                    )}
                    {status !== "pending" && (
                      <span
                        className={
                          status === "picked"
                            ? "absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[10px] text-white"
                            : "absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-zinc-700 text-[10px] text-zinc-300"
                        }
                      >
                        {status === "picked" ? "★" : "✕"}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[11px]">
                    {asset.name || asset.id}
                  </div>
                  <div className="text-text-tertiary mt-0.5 flex items-center justify-between text-[10px] tabular-nums">
                    <span>{Math.round(assetFrames(asset, fps) / fps)}s</span>
                    {sel && sel.outFrame >= sel.inFrame && sel.outFrame !== assetFrames(asset, fps) - 1 ? (
                      <span>已标范围</span>
                    ) : null}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "selects",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      SelectsPanel,
    ),
  );
}
