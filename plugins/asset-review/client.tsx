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
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  formatSourceTimecode,
  itemCoversFrame,
  normalizeFps,
  readAssetReviewMarker,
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
  general: boolean;
  pin: ReviewPin | null;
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
        general: view.general,
        pin: view.pin,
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
  const { locale, playback, project, remote, selection, sessions, slots } = ctx;
  if (!project || !slots || !playback || !selection || !sessions || !locale)
    return;

  const zh = {
    标题: "素材审阅",
    副标题: "逐帧看素材、在画面上标位置、写意见；绑定素材本身，AI 可读。",
    素材: "素材",
    选择素材: "选择素材…",
    来源素材池: "素材池选中",
    来源所选片段: "所选片段",
    来源播放头: "播放头片段",
    来源手动: "手动选择",
    输入意见: "写这一帧的意见…（Enter 提交，Shift+Enter 换行）",
    提交批注: "提交批注",
    提交整条: "添加到整条素材",
    记在当前帧: "标注当前帧",
    已添加: "已添加素材审阅",
    已添加整条: "已添加整条素材意见",
    全部: "全部",
    待处理: "待处理",
    已处理: "已处理",
    标记已处理: "标记已处理",
    重新打开: "重新打开",
    删除: "删除",
    暂无: "这条素材还没有审阅意见。点下方输入框写第一条。",
    无匹配: "没有匹配的意见。",
    无素材: "项目里还没有视频或音频素材，先在素材池导入一条吧。",
    无内容: "（无文字）",
    播放: "播放",
    暂停: "暂停",
    上一帧: "上一帧",
    下一帧: "下一帧",
    跳到该帧: "跳到该帧",
    上一条: "上一条意见 (↑)",
    下一条: "下一条意见 (↓)",
    操作失败: "操作失败",
    状态已更新: "状态已更新",
    已删除: "已删除",
    无法预览: "该素材暂时无法预览",
    音频素材: "音频素材",
    整条素材: "整条素材",
    当前帧: "当前帧",
    第几帧: "第",
    帧: "帧",
    在画面上点位置: "在画面上点位置",
    已标位置: "已标位置",
    重选位置: "重选位置",
    点击画面选择位置: "点击画面选择批注位置",
    整条意见: "整条素材意见（不绑定帧）",
    当前帧意见: "意见的帧以提交时的预览帧为准",
    搜索: "搜索意见…",
    快捷键: "空格 播放/暂停 · ←/→ 逐帧 · ↑/↓ 上/下一条意见 · N 写意见",
    未审: "未审",
    已清: "已清",
    存于时间线: "存于时间线",
    意见: "意见",
    序号: "#",
    含位置: "含位置",
    交给AI修改: "交给 AI 修改",
    发送给AI: "发送给 AI",
    发送中: "发送中…",
    取消: "取消",
    新建对话: "＋ 新建对话",
    目标对话: "目标对话",
    没有待处理标注: "当前素材没有待处理的标注",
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
    const [filter, setFilter] = useState<"all" | "open" | "resolved">("all");
    const [search, setSearch] = useState("");
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [manualAssetId, setManualAssetId] = useState<string | null>(null);
    const [thumbs, setThumbs] = useState<Record<string, string>>({});
    const requestedThumbs = useRef<Set<string>>(new Set());
    const playerRef = useRef<PlayerController | null>(null);
    const composerRef = useRef<HTMLTextAreaElement | null>(null);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const [panelSize, setPanelSize] = useState({ width: 0, height: 0 });
    const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
    const [general, setGeneral] = useState(false);
    const [pinMode, setPinMode] = useState(false);
    const [pendingPin, setPendingPin] = useState<ReviewPin | null>(null);
    const [playerState, setPlayerState] = useState({
      frame: 0,
      playing: false,
      status: "loading",
    });
    const [aiOpen, setAiOpen] = useState(false);
    const [aiChatId, setAiChatId] = useState("");
    const [aiBusy, setAiBusy] = useState(false);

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
      setSelectedNoteId(null);
      setGeneral(false);
      setPinMode(false);
      setPendingPin(null);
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
      setSelectedNoteId(null);
      setText("");
      setGeneral(false);
      setPinMode(false);
      setPendingPin(null);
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
    const pinsAtFrame = frameNotes.filter(
      (item) => item.pin && item.sourceFrame === previewFrame,
    );
    const panelWidth = panelSize.width;
    const panelHeight = panelSize.height;
    const threeCol = panelWidth >= 900 && panelHeight >= 440;
    const twoCol = !threeCol && panelWidth >= 620 && panelHeight >= 400;
    const compact = !threeCol && !twoCol;
    const baseTimeline =
      (snap.timelines as Record<string, { compositionWidth?: number; compositionHeight?: number } | undefined>)[
        snap.state.timelineId
      ] ?? Object.values(snap.timelines ?? {})[0];
    const compWidth = Number(baseTimeline?.compositionWidth) || 1920;
    const compHeight = Number(baseTimeline?.compositionHeight) || 1080;
    const compRatio = compWidth / compHeight;
    const innerWidth = Math.max(160, panelWidth - 16);
    const innerHeight = Math.max(200, panelHeight - 16);
    const viewerWidth = threeCol
      ? Math.max(180, innerWidth - 170 - 280 - 20)
      : twoCol
        ? Math.max(180, innerWidth - 260 - 10)
        : innerWidth;
    const maxStageByHeight = compact
      ? Math.max(104, innerHeight * 0.27)
      : innerHeight - 70;
    const stageHeight = Math.round(
      Math.max(104, Math.min(viewerWidth / compRatio, maxStageByHeight, 420)),
    );

    function seekPreview(frame: number) {
      const safe = Math.max(0, Math.min(currentFrames - 1, frame));
      void playerRef.current?.seek(safe);
    }

    function togglePlay() {
      if (!canPreview) return;
      if (playerState.playing) void playerRef.current?.pause();
      else void playerRef.current?.play();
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

    // Keyboard shortcuts: Space / ← → / ↑ ↓ / N.
    const liveRef = useRef({
      previewFrame: 0,
      currentFrames: 1,
      canPreview: false,
      frameNotes: [] as AssetReviewItem[],
      togglePlay: () => undefined as void,
      seek: (_f: number) => undefined as void,
      jump: (_d: -1 | 1) => undefined as void,
      composer: null as HTMLTextAreaElement | null,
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
    };
    useEffect(() => {
      const onKeyDown = (event: KeyboardEvent) => {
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
          if (!live.canPreview) return;
          event.preventDefault();
          live.togglePlay();
        } else if (event.key === "ArrowLeft") {
          if (!live.canPreview) return;
          event.preventDefault();
          live.seek(live.previewFrame - 1);
        } else if (event.key === "ArrowRight") {
          if (!live.canPreview) return;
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
          live.composer?.focus();
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, []);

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
          general,
          pin: general ? null : pendingPin,
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        setText("");
        setPendingPin(null);
        setPinMode(false);
        setSelectedNoteId(res.value.markerId);
        setStatus(
          res.value.general
            ? t("已添加整条")
            : `${t("已添加")} @${formatSourceTimecode(res.value.sourceFrame, fps)}`,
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

    function buildAssetReviewPrompt(items: AssetReviewItem[]): string {
      const asset = activeAsset;
      const lines: string[] = [
        "请根据「素材审阅」中的人工标注修改当前项目成片。",
        "",
      ];
      if (asset) {
        const meta = [
          TYPE_LABEL[String(asset.type)] ?? asset.type,
          asset.duration ? formatSeconds(Number(asset.duration)) : null,
          asset.width && asset.height ? `${asset.width}×${asset.height}` : null,
        ]
          .filter(Boolean)
          .join("，");
        lines.push(
          `审阅素材：${assetLabel(asset)}（assetId=${asset.id}${meta ? `，${meta}` : ""}，${fps}fps）`,
        );
        const clips = timeline?.items
          ? Object.values(timeline.items).filter(
              (item) => item.assetId === asset.id,
            )
          : [];
        if (clips.length > 0) {
          lines.push(
            `当前时间线「${timeline?.name || "当前时间线"}」引用该素材的片段：${clips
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
      lines.push("", `待处理标注共 ${items.length} 条：`);
      items.forEach((item, index) => {
        const parts: string[] = [`${index + 1}.`];
        if (item.general) {
          parts.push("[整条素材意见]");
        } else {
          parts.push(
            `[源素材 ${formatSourceTimecode(item.sourceFrame, fps)} / 源帧 ${item.sourceFrame}]`,
          );
          if (item.pin) {
            parts.push(
              `画面位置 pin=(${item.pin.x.toFixed(2)}, ${item.pin.y.toFixed(2)})（归一化坐标，左上角为原点）`,
            );
          }
        }
        parts.push(`内容：${item.text || "（无文字）"}`);
        parts.push(`markerId=${item.markerId}`);
        if (item.timelineId !== timelineId) {
          parts.push(`（该 marker 存于时间线 ${item.timelineName}）`);
        }
        lines.push(parts.join(" "));
      });
      lines.push(
        "",
        "执行要求：",
        "1. 先用原生工具查看当前时间线及引用该素材的片段，按源帧 ↔ 时间线帧换算定位到对应画面后再修改；同一素材被多处引用时逐处检查。",
        "2. 按每条标注修改；无法直接完成的要说明原因，不要静默跳过，也不要删除标注。",
        "3. 修改完成后用 manage_markers 更新对应 marker 的 note：把前缀「【素材审阅·待处理】」改为「【素材审阅·已处理】」，保留 @时间码、#pin=… 与正文不变；marker 颜色同步改为 green。若 marker 不在当前时间线而工具无法直接更新，请在对应片段所在时间线处理或明确说明。",
        "4. 完成后用中文逐条汇报处理结果。",
      );
      return lines.join("\n");
    }

    async function sendAssetReviewToAi() {
      if (aiBusy || !activeAssetId || !activeAsset || openItems.length === 0)
        return;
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
        const promptText = buildAssetReviewPrompt(openItems);
        const result = await sessions!.using(
          targetId,
          { source: "chatcut.asset-review", signal: ctx.signal },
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
          `已把 ${openItems.length} 条待处理标注发送给 AI，它修改后会回写「已处理」状态。`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setAiBusy(false);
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

    const renderAssetCard = (asset: AssetLike, vertical: boolean) => {
      const open = openReviewCount(snap, asset.id);
      const total = allItems.filter((item) => item.assetId === asset.id).length;
      const active = asset.id === activeAssetId;
      const thumb = thumbs[asset.id];
      const meta = [
        TYPE_LABEL[String(asset.type)] ?? asset.type,
        asset.duration ? formatSeconds(Number(asset.duration)) : null,
        open > 0
          ? `${t("待处理")} ${open}`
          : total > 0
            ? t("已清")
            : t("未审"),
      ]
        .filter(Boolean)
        .join(" · ");
      return (
        <button
          className={
            active
              ? `border-primary bg-surface-overlay rounded-md border text-left ${vertical ? "p-1.5" : "p-1"}`
              : `border-divider hover:bg-surface-overlay rounded-md border text-left ${vertical ? "p-1.5" : "p-1"}`
          }
          key={asset.id}
          onClick={() => setManualAssetId(asset.id)}
          title={assetLabel(asset)}
          type="button"
        >
          {vertical ? (
            <div className="flex items-center gap-2">
              <div className="bg-surface-elevated text-text-tertiary relative flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded text-[11px]">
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
              <div className="min-w-0 flex-1">
                <div className="text-text-primary truncate text-xs font-medium">
                  {assetLabel(asset)}
                </div>
                <div className="text-text-tertiary truncate text-[10px]">
                  {meta}
                </div>
              </div>
            </div>
          ) : (
            <div className={compact ? "w-[104px]" : "w-[112px]"}>
              <div
                className={`bg-surface-elevated text-text-tertiary relative flex w-full items-center justify-center overflow-hidden rounded text-[11px] ${compact ? "h-8" : "h-9"}`}
              >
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
              <div className="text-text-primary mt-0.5 truncate text-[10px] font-medium">
                {assetLabel(asset)}
              </div>
              {!compact && (
                <div className="text-text-tertiary truncate text-[9px]">
                  {meta}
                </div>
              )}
            </div>
          )}
        </button>
      );
    };

    const renderViewer = () => (
      <div className="border-divider bg-surface-overlay flex min-h-0 shrink-0 flex-col overflow-hidden rounded-lg border">
        {!compact && (
          <div className="border-divider flex items-center justify-between gap-2 border-b px-2 py-1">
            <div className="min-w-0 truncate text-xs font-medium">
              {assetLabel(activeAsset)}
            </div>
            <div className="text-text-tertiary shrink-0 text-[11px] tabular-nums">
              {sourceLabel ? `${sourceLabel} · ` : ""}
              {formatSourceTimecode(previewFrame, fps)} · {previewFrame}/
              {Math.max(0, currentFrames - 1)}
              {t("帧")}
            </div>
          </div>
        )}
        <div
          className="relative w-full shrink-0 bg-black"
          style={{ height: stageHeight }}
        >
          {previewModel ? (
            <Player
              className="h-full w-full"
              key={activeAssetId}
              model={previewModel}
              ref={playerRef}
            />
          ) : (
            <div className="text-text-tertiary flex h-full items-center justify-center px-4 text-center text-xs">
              {activeAsset
                ? t("无法预览")
                : "请选择上方视频或音频素材开始审阅"}
            </div>
          )}
          {activeAsset?.type === "audio" && (
            <div className="text-text-tertiary pointer-events-none absolute inset-0 flex items-center justify-center text-xs">
              ♪ {t("音频素材")}
            </div>
          )}
          {canPreview &&
            pinsAtFrame.map((note) => (
              <button
                aria-label={`${noteNumber.get(note.markerId) ?? ""} ${note.text}`}
                className="absolute z-10 flex h-5 min-w-5 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white px-1 text-[10px] font-bold text-black shadow"
                key={note.markerId}
                onClick={(event) => {
                  event.stopPropagation();
                  selectNote(note, false);
                }}
                style={{
                  left: `${(note.pin?.x ?? 0.5) * 100}%`,
                  top: `${(note.pin?.y ?? 0.5) * 100}%`,
                  backgroundColor: note.resolved ? "#10b981" : "#f59e0b",
                  outline:
                    selectedNoteId === note.markerId
                      ? "2px solid rgba(255,255,255,0.9)"
                      : "none",
                }}
                title={`${note.resolved ? t("已处理") : t("待处理")} · ${formatSourceTimecode(note.sourceFrame, fps)} · ${note.text}`}
                type="button"
              >
                {noteNumber.get(note.markerId)}
              </button>
            ))}
          {pendingPin && (
            <div
              className="pointer-events-none absolute z-10 flex h-5 min-w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white px-1 text-[10px] font-bold text-black shadow"
              style={{
                left: `${pendingPin.x * 100}%`,
                top: `${pendingPin.y * 100}%`,
                backgroundColor: "#3b82f6",
              }}
            >
              +
            </div>
          )}
          {pinMode && !general && canPreview && (
            <div
              className="absolute inset-0 z-20 cursor-crosshair"
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const x = Math.max(
                  0,
                  Math.min(1, (event.clientX - rect.left) / rect.width),
                );
                const y = Math.max(
                  0,
                  Math.min(1, (event.clientY - rect.top) / rect.height),
                );
                setPendingPin({
                  x: Math.round(x * 1000) / 1000,
                  y: Math.round(y * 1000) / 1000,
                });
                setPinMode(false);
                setTimeout(() => composerRef.current?.focus(), 0);
              }}
              title={t("点击画面选择位置")}
            />
          )}
          {pinMode && !general && canPreview && (
            <div className="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2 rounded bg-black/80 px-2 py-0.5 text-[11px] text-white">
              {t("点击画面选择位置")}
            </div>
          )}
        </div>
        <div className="shrink-0 space-y-1 px-2 py-1.5">
          <div className="flex items-center gap-1">
            <Button
              disabled={!canPreview}
              onClick={togglePlay}
              size="compact"
              variant="outline"
            >
              {playerState.playing ? `❚❚ ${t("暂停")}` : `▶ ${t("播放")}`}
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
              {formatSourceTimecode(previewFrame, fps)}
            </span>
            <span className="text-text-tertiary ml-auto flex items-center gap-1">
              <Button
                disabled={frameNotes.length === 0}
                onClick={() => jumpAdjacent(-1)}
                size="compact"
                title={t("上一条")}
                variant="ghost"
              >
                ↑
              </Button>
              <Button
                disabled={frameNotes.length === 0}
                onClick={() => jumpAdjacent(1)}
                size="compact"
                title={t("下一条")}
                variant="ghost"
              >
                ↓
              </Button>
            </span>
          </div>
          <div
            className="relative h-5 cursor-pointer touch-none select-none"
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
            onPointerDown={(event) => {
              if (!canPreview || event.button !== 0) return;
              const target = event.target as HTMLElement;
              if (target.closest("button")) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              const rect = event.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const ratio = Math.max(
                0,
                Math.min(1, (event.clientX - rect.left) / rect.width),
              );
              seekPreview(Math.round(ratio * (currentFrames - 1)));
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
              seekPreview(Math.round(ratio * (currentFrames - 1)));
            }}
            onPointerUp={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
            }}
            title={t("跳到该帧")}
          >
            <div className="bg-surface-elevated absolute top-2 right-0 left-0 h-1.5 rounded-full" />
            <div
              className="bg-text-primary absolute top-1 h-3 w-0.5 -translate-x-1/2"
              style={{ left: `${scrubPercent}%` }}
            />
            {frameNotes.map((note) => {
              const active = selectedNoteId === note.markerId;
              return (
                <button
                  aria-label={`${formatSourceTimecode(note.sourceFrame, fps)} ${note.text}`}
                  className="absolute top-1 h-3 w-1.5 -translate-x-1/2 cursor-pointer rounded-full border-0 p-0"
                  key={note.markerId}
                  onClick={(event) => {
                    event.stopPropagation();
                    selectNote(note);
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  style={{
                    left: `${Math.max(0, Math.min(100, (note.sourceFrame / Math.max(1, currentFrames - 1)) * 100))}%`,
                    backgroundColor: note.resolved ? "#10b981" : "#f59e0b",
                    outline: active ? "2px solid #3b82f6" : "none",
                    zIndex: active ? 2 : 1,
                  }}
                  title={`${noteNumber.get(note.markerId)} · ${note.resolved ? t("已处理") : t("待处理")} ${formatSourceTimecode(note.sourceFrame, fps)} · ${note.text}`}
                  type="button"
                />
              );
            })}
          </div>
        </div>
      </div>
    );

    const renderComposer = () => (
      <div className="border-divider bg-surface-overlay shrink-0 space-y-1 rounded-lg border p-1.5">
        <div className="flex items-end gap-1.5">
          <textarea
            className="border-divider-strong bg-background text-text-primary rounded-control max-h-20 min-h-8 w-full flex-1 resize-none border px-2 py-1 text-xs leading-relaxed outline-none"
            disabled={!activeAssetId}
            onChange={(event) => setText(event.target.value)}
            onFocus={() => {
              if (!general && playerState.playing) {
                void playerRef.current?.pause();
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
          <Button
            disabled={Boolean(busy) || !activeAssetId || !text.trim()}
            onClick={() => void handleAdd()}
            size="compact"
          >
            {general ? t("提交整条") : t("提交批注")}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="text-text-tertiary flex cursor-pointer items-center gap-1 text-[10px]">
            <input
              checked={general}
              onChange={(event) => {
                setGeneral(event.target.checked);
                if (event.target.checked) {
                  setPinMode(false);
                  setPendingPin(null);
                }
              }}
              type="checkbox"
            />
            {t("整条素材")}
          </label>
          <Button
            disabled={general || !canPreview}
            onClick={() => {
              if (pinMode || pendingPin) {
                setPinMode(false);
                setPendingPin(null);
              } else {
                setPinMode(true);
              }
            }}
            size="compact"
            variant={pinMode || pendingPin ? "secondary" : "ghost"}
          >
            {pendingPin
              ? `◎ ${t("已标位置")} · ${t("重选位置")}`
              : `◎ ${t("在画面上点位置")}`}
          </Button>
          <span className="text-text-tertiary ml-auto truncate text-[10px] tabular-nums">
            {general
              ? t("整条意见")
              : pinMode
                ? t("点击画面选择位置")
                : `${t("当前帧")} ${formatSourceTimecode(previewFrame, fps)} · ${previewFrame}${t("帧")}`}
          </span>
        </div>
      </div>
    );

    const renderCommentsColumn = () => {
      const filterButtons = (["all", "open", "resolved"] as const).map(
        (key) => (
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
        ),
      );
      const header = compact ? (
        <div className="border-divider flex shrink-0 items-center gap-1 border-b px-1.5 py-1">
          {filterButtons}
          <div className="min-w-0 flex-1">
            <Input
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("搜索")}
              value={search}
            />
          </div>
        </div>
      ) : (
        <div className="border-divider shrink-0 space-y-1 border-b px-2 py-1.5">
          <div className="flex items-center gap-1">
            {filterButtons}
            <span className="text-text-tertiary ml-auto text-[10px]">
              {t("意见")} {displayItems.length}
            </span>
          </div>
          <Input
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("搜索")}
            value={search}
          />
        </div>
      );
      const list = (
        <>
          {visibleItems.length === 0 ? (
            <div className="text-text-tertiary border-divider rounded-lg border border-dashed px-3 py-4 text-center text-xs">
              {displayItems.length === 0 ? t("暂无") : t("无匹配")}
            </div>
          ) : (
            visibleItems.map((item) => {
              const active = selectedNoteId === item.markerId;
              const ordinal = noteNumber.get(item.markerId);
              return (
                <div
                  className={
                    active
                      ? "border-primary bg-surface-overlay cursor-pointer space-y-1.5 rounded-lg border p-2.5"
                      : "border-divider bg-surface-overlay hover:border-divider-strong cursor-pointer space-y-1.5 rounded-lg border p-2.5"
                  }
                  key={item.markerId}
                  onClick={() => selectNote(item)}
                  style={{
                    borderLeft: `3px solid ${item.resolved ? "#10b981" : "#f59e0b"}`,
                  }}
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-text-tertiary flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                        {!item.general && ordinal !== undefined && (
                          <span className="bg-surface-elevated text-text-secondary rounded px-1 text-[10px] font-semibold">
                            #{ordinal}
                          </span>
                        )}
                        <span
                          style={{
                            color: item.resolved ? "#10b981" : "#f59e0b",
                          }}
                        >
                          ● {item.resolved ? t("已处理") : t("待处理")}
                        </span>
                        {item.general ? (
                          <span>{t("整条素材")}</span>
                        ) : (
                          <>
                            <span className="tabular-nums">
                              {formatSourceTimecode(item.sourceFrame, fps)}
                            </span>
                            <span className="tabular-nums">
                              {t("第几帧")} {item.sourceFrame} {t("帧")}
                            </span>
                          </>
                        )}
                        {item.pin && (
                          <span title={t("已标位置")}>
                            ◎ {t("已标位置")}
                          </span>
                        )}
                        {item.timelineId !== timelineId && (
                          <span title={t("存于时间线")}>
                            · {t("存于时间线")}
                          </span>
                        )}
                      </div>
                      <div className="text-text-primary text-xs leading-relaxed break-words whitespace-pre-wrap">
                        {item.text || t("无内容")}
                      </div>
                    </div>
                    <button
                      className="text-text-tertiary hover:text-destructive shrink-0 px-1 text-xs"
                      disabled={Boolean(busy)}
                      onClick={(event) => {
                        event.stopPropagation();
                        void handleDelete(item);
                      }}
                      title={t("删除")}
                      type="button"
                    >
                      ×
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {!item.general && (
                      <Button
                        disabled={!canPreview}
                        onClick={(event) => {
                          event.stopPropagation();
                          selectNote(item);
                        }}
                        size="compact"
                        variant="secondary"
                      >
                        {t("跳到该帧")}
                      </Button>
                    )}
                    <Button
                      disabled={Boolean(busy)}
                      onClick={(event) => {
                        event.stopPropagation();
                        void handleToggle(item);
                      }}
                      size="compact"
                      variant="outline"
                    >
                      {item.resolved ? t("重新打开") : t("标记已处理")}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </>
      );

      return (
        <div className="border-divider bg-surface-overlay/40 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border">
          {header}
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-1.5">
            {list}
          </div>
          <div className="border-divider shrink-0 border-t p-1.5">
            {renderComposer()}
          </div>
        </div>
      );
    };

    const showShortcuts = panelHeight >= 660 || threeCol || twoCol;

    return (
      <div
        className="bg-background text-text-primary relative flex h-full min-h-0 flex-col gap-1.5 overflow-hidden p-2"
        ref={rootRef}
      >
        {(error || status) && (
          <div
            className={
              error
                ? "border-destructive/40 bg-destructive/10 text-destructive pointer-events-none absolute top-1.5 left-1/2 z-50 max-w-[92%] -translate-x-1/2 rounded-md border px-2.5 py-1 text-xs shadow"
                : "border-divider bg-surface-overlay text-text-secondary pointer-events-none absolute top-1.5 left-1/2 z-50 max-w-[92%] -translate-x-1/2 rounded-md border px-2.5 py-1 text-xs shadow"
            }
          >
            {error ?? status}
          </div>
        )}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <h2 className="text-ui-body shrink-0 font-medium">{t("标题")}</h2>
          <div className="flex items-center gap-2">
            <div className="text-text-tertiary flex items-center gap-2 text-[11px] tabular-nums">
              <span style={{ color: counts.open > 0 ? "#f59e0b" : undefined }}>
                {t("待处理")} {counts.open}
              </span>
              <span
                style={{ color: counts.resolved > 0 ? "#10b981" : undefined }}
              >
                {t("已处理")} {counts.resolved}
              </span>
            </div>
            <Button
              disabled={counts.open === 0 || aiBusy}
              onClick={() => setAiOpen((prev) => !prev)}
              size="compact"
              title={
                counts.open === 0
                  ? t("没有待处理标注")
                  : "把当前素材的待处理标注发送给 AI 修改"
              }
              variant={aiOpen ? "secondary" : "outline"}
            >
              {t("交给AI修改")}
              {counts.open > 0 ? ` (${counts.open})` : ""}
            </Button>
          </div>
        </div>
        {aiOpen && counts.open > 0 ? (
          <div className="border-divider bg-surface-overlay flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px]">
            <span className="text-text-secondary min-w-0 flex-1 leading-snug">
              AI 将按「{assetLabel(activeAsset)}」的 {counts.open}{" "}
              条待处理标注修改，并把对应意见回写为已处理
            </span>
            <select
              aria-label={t("目标对话")}
              className="border-divider bg-background text-text-primary h-6 max-w-[150px] min-w-0 rounded border px-1 text-[11px]"
              onChange={(event) => setAiChatId(event.target.value)}
              value={
                aiChatId ||
                sessionsSnap.chats[0]?.chatId ||
                "__new__"
              }
            >
              {sessionsSnap.chats.map((chat, index) => (
                <option key={chat.chatId} value={chat.chatId}>
                  {chat.label?.trim() || `项目对话 #${index + 1}`}
                </option>
              ))}
              <option value="__new__">{t("新建对话")}</option>
            </select>
            <Button
              disabled={aiBusy || counts.open === 0}
              onClick={() => void sendAssetReviewToAi()}
              size="compact"
              variant="secondary"
            >
              {aiBusy ? t("发送中") : t("发送给AI")}
            </Button>
            <Button
              disabled={aiBusy}
              onClick={() => setAiOpen(false)}
              size="compact"
              variant="ghost"
            >
              {t("取消")}
            </Button>
          </div>
        ) : null}

        {threeCol ? (
          <div className="grid min-h-0 flex-1 grid-cols-[170px_minmax(0,1fr)_280px] gap-2 overflow-hidden">
            <div className="border-divider bg-surface-overlay/40 flex min-h-0 flex-col gap-1 overflow-y-auto rounded-lg border p-1">
              {mediaAssets.map((asset) => renderAssetCard(asset, true))}
            </div>
            <div className="min-h-0 min-w-0 overflow-y-auto">
              {renderViewer()}
            </div>
            {renderCommentsColumn()}
          </div>
        ) : twoCol ? (
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
            <div className="flex shrink-0 gap-1 overflow-x-auto pb-0.5">
              {mediaAssets.map((asset) => renderAssetCard(asset, false))}
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_260px] gap-2 overflow-hidden">
              <div className="min-h-0 min-w-0 overflow-y-auto">
                {renderViewer()}
              </div>
              {renderCommentsColumn()}
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
            <div className="flex shrink-0 gap-1 overflow-x-auto pb-0.5">
              {mediaAssets.map((asset) => renderAssetCard(asset, false))}
            </div>
            {renderViewer()}
            {renderCommentsColumn()}
          </div>
        )}
        {showShortcuts && (
          <div className="text-text-tertiary shrink-0 text-center text-[10px]">
            {t("快捷键")}
          </div>
        )}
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
