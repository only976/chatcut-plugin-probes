import { CATALOGS } from "./i18n";
import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PluginClientContext,
  SelectionTarget,
  ViewerOverlayProps,
} from "@chatcut/plugin";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  buildCutReviewPrompt as buildCutReviewPromptShared,
  canFollowItemAtFrame,
  formatReviewCsv,
  formatReviewMarkdown,
  formatTimelineTimecode,
  hasStaticCutPositionNote,
  isItemMarkerVisibleInItem,
  itemCoversFrame,
  itemMarkerFrameToTimelineFrame,
  normalizeFps,
  parseTimecodeBatchImport,
  readCutReviewMarker,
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

type CutReviewItem = {
  markerId: string;
  timelineId: string;
  resolved: boolean;
  text: string;
  anchor: "item" | "timeline";
  frame: number;
  durationFrames: number;
  hidden: boolean;
  itemLabel: string;
  pin: ReviewPin | null;
  box: ReviewBox | null;
  arrow: ReviewArrow | null;
  category: string | null;
};

type CutPendingPin = ReviewPin & { frame: number };
type CutPendingBox = ReviewBox & { frame: number };
type CutPendingArrow = ReviewArrow & { frame: number };

type CutStoreState = {
  selectedId: string | null;
  pinMode: boolean;
  pendingPin: CutPendingPin | null;
  boxMode: boolean;
  pendingBox: CutPendingBox | null;
  arrowMode: boolean;
  pendingArrow: CutPendingArrow | null;
};

function timelineOf(
  snap: MemoryProjectModel,
  timelineId: string,
): TimelineLike | undefined {
  return (snap.timelines as Record<string, TimelineLike | undefined>)[
    timelineId
  ];
}

function pickItemAtFrame(
  timeline: TimelineLike,
  frame: number,
  includeAudio: boolean,
): { itemId: string; item: TimelineItem } | null {
  const tracks = [
    ...(timeline.videoTracks ?? []),
    ...(includeAudio ? (timeline.audioTracks ?? []) : []),
  ];
  for (const track of tracks) {
    for (const itemId of track.items ?? []) {
      const item = timeline.items?.[itemId];
      if (!item || item.enabled === false) continue;
      if (itemCoversFrame(item, frame)) return { itemId, item };
    }
  }
  return null;
}

function readCutItems(
  snap: MemoryProjectModel,
  timelineId: string,
  fps: number,
): CutReviewItem[] {
  const timeline = timelineOf(snap, timelineId);
  if (!timeline) return [];
  const items: CutReviewItem[] = [];
  for (const marker of timeline.markers ?? []) {
    const view = readCutReviewMarker(marker);
    if (!view) continue;
    const target = marker.target ?? { kind: "timeline" };
    const rawFrame = Number(marker.startFrame) || 0;
    if (target.kind === "item" && target.itemId) {
      const item = timeline.items?.[target.itemId];
      if (!item) continue;
      const asset = item.assetId
        ? (snap.assets as Record<string, { name?: string } | undefined>)[
            item.assetId
          ]
        : undefined;
      items.push({
        markerId: marker.id,
        timelineId,
        resolved: view.resolved,
        text: view.text,
        anchor: "item",
        frame: Math.max(
          0,
          Math.round(itemMarkerFrameToTimelineFrame(item, rawFrame, fps)),
        ),
        durationFrames: view.durationFrames,
        hidden: !isItemMarkerVisibleInItem(item, rawFrame, fps),
        itemLabel: asset?.name || item.type || "片段",
        pin: view.pin,
        box: view.box,
        arrow: view.arrow,
        category: view.category,
      });
    } else if (target.kind === "timeline") {
      items.push({
        markerId: marker.id,
        timelineId,
        resolved: view.resolved,
        text: view.text,
        anchor: "timeline",
        frame: Math.max(0, Math.round(rawFrame)),
        durationFrames: view.durationFrames,
        hidden: false,
        itemLabel: "",
        pin: view.pin,
        box: view.box,
        arrow: view.arrow,
        category: view.category,
      });
    }
  }
  items.sort(
    (a, b) => a.frame - b.frame || Number(a.resolved) - Number(b.resolved),
  );
  return items;
}


const CUT_REVIEW_CSS = `
.cr-root { box-sizing: border-box; width: 100%; position: relative; display: flex; flex-direction: column; gap: 8px; height: 100%; min-height: 0; overflow: hidden; padding: 10px; background: var(--background); color: var(--text-primary); font-size: 12px; }
.cr-root.is-fullscreen, .cr-root.is-fullscreen:popover-open { position: fixed; inset: 40px 0 0 0; width: 100vw; height: calc(100vh - 40px); max-width: none; max-height: none; margin: 0; border: 0; border-top: 1px solid var(--divider); padding: 10px 12px; background: var(--background); color: var(--text-primary); z-index: 99900; overflow: hidden; box-sizing: border-box; }
.cr-topbar { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; }
.cr-topbar-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 28px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
.cr-topbar-row::-webkit-scrollbar { display: none; }
.cr-topbar-sub { display: flex; align-items: center; gap: 6px; height: 26px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
.cr-topbar-sub::-webkit-scrollbar { display: none; }
.cr-title { margin: 0; font-size: 13px; font-weight: 600; letter-spacing: 0.01em; color: var(--text-primary); white-space: nowrap; flex-shrink: 0; }
.cr-topmeta { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; justify-content: flex-end; flex-shrink: 0; }
.cr-count { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px; border: 1px solid var(--divider); background: var(--surface-raised); font-size: 10.5px; font-variant-numeric: tabular-nums; color: var(--text-secondary); white-space: nowrap; }
.cr-count.is-open { color: #b45309; background: color-mix(in oklab, #f59e0b 12%, var(--surface-raised)); border-color: color-mix(in oklab, #f59e0b 30%, transparent); }
.cr-count.is-done { color: #047857; background: color-mix(in oklab, #10b981 11%, var(--surface-raised)); border-color: color-mix(in oklab, #10b981 26%, transparent); }
.cr-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; height: 26px; padding: 0 9px; border-radius: 6px; border: 1px solid var(--divider); background: var(--surface-raised); color: var(--text-secondary); font: inherit; font-size: 11px; font-weight: 500; line-height: 1; cursor: pointer; white-space: nowrap; transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease; }
.cr-btn:hover:not(:disabled) { color: var(--text-primary); border-color: var(--divider-strong); background: var(--surface-overlay); }
.cr-btn:disabled { opacity: 0.42; cursor: default; }
.cr-btn.is-primary { background: var(--primary); border-color: var(--primary); color: var(--primary-foreground, #ffffff); }
.cr-btn.is-primary:hover:not(:disabled) { background: var(--primary); color: var(--primary-foreground, #ffffff); filter: brightness(0.95); }
.cr-btn.is-active { background: color-mix(in oklab, var(--primary) 12%, var(--surface-raised)); border-color: color-mix(in oklab, var(--primary) 46%, transparent); color: var(--text-primary); }
.cr-btn.is-ghost { background: transparent; border-color: transparent; }
.cr-btn.is-ghost:hover:not(:disabled) { background: var(--surface-overlay); border-color: var(--divider); }
.cr-btn.is-danger:hover:not(:disabled) { color: #dc2626; border-color: color-mix(in oklab, #ef4444 35%, transparent); background: color-mix(in oklab, #ef4444 8%, transparent); }
.cr-aibar { flex: 0 0 auto; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 7px 9px; border: 1px solid var(--divider); border-radius: 8px; background: var(--surface-raised); font-size: 11px; color: var(--text-secondary); }
.cr-aibar-text { flex: 1 1 200px; min-width: 0; line-height: 1.45; }
.cr-select { height: 26px; max-width: 170px; border: 1px solid var(--divider); border-radius: 6px; background: var(--background); color: var(--text-primary); font: inherit; font-size: 11px; padding: 0 6px; }
.cr-toast { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); z-index: 60; max-width: 86%; padding: 5px 10px; border-radius: 7px; border: 1px solid var(--divider); background: var(--surface-overlay); color: var(--text-secondary); font-size: 11px; line-height: 1.45; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.14); pointer-events: none; text-align: center; }
.cr-toast.is-error { border-color: color-mix(in oklab, #ef4444 35%, transparent); background: color-mix(in oklab, #ef4444 10%, var(--surface-overlay)); color: #dc2626; }
.cr-map { flex: 0 0 auto; display: flex; flex-direction: column; gap: 4px; padding: 7px 10px 8px; border: 1px solid var(--divider); border-radius: 10px; background: var(--surface-raised); }
.cr-map-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.cr-map-title { font-size: 11px; font-weight: 600; color: var(--text-secondary); white-space: nowrap; }
.cr-map-meta { font-size: 10px; color: var(--text-tertiary); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 400; }
.cr-map-track { position: relative; height: 24px; margin: 2px 6px 0; cursor: pointer; user-select: none; }
.cr-map-track::before { content: ""; position: absolute; left: 0; right: 0; top: 10px; height: 4px; border-radius: 999px; background: var(--surface-base); box-shadow: inset 0 0 0 1px var(--divider); }
.cr-map-run { position: absolute; left: 0; top: 10px; height: 4px; border-radius: 999px; background: color-mix(in oklab, var(--text-primary) 34%, transparent); pointer-events: none; }
.cr-map-head-line { position: absolute; top: 5px; width: 3px; height: 14px; border-radius: 2px; transform: translateX(-50%); background: var(--text-primary); pointer-events: none; z-index: 4; box-shadow: 0 0 0 1px var(--surface-raised); }
.cr-map-note { position: absolute; top: 2px; width: 18px; height: 18px; padding: 0; transform: translateX(-50%); border-radius: 999px; border: 1.5px solid #ffffff; display: flex; align-items: center; justify-content: center; color: #111111; font: inherit; font-size: 9px; font-weight: 700; line-height: 1; cursor: pointer; z-index: 5; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28); }
.cr-map-note:hover { filter: brightness(0.95); }
.cr-map-note.is-active { outline: 2px solid #3b82f6; outline-offset: 1px; z-index: 6; }
.cr-grid-wide { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) clamp(230px, 44%, 330px); gap: 8px; overflow: hidden; }
.cr-grid-wide .cr-comments-list { min-height: 88px; }
.cr-stack { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; overflow-x: hidden; padding-right: 2px; }
.cr-docked { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
.cr-docked .cr-comments { flex: 1 1 auto; min-height: 0; overflow: hidden; }
.cr-docked .cr-comments-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
.cr-fs-banner { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 11px; border-radius: 10px; border: 1px solid color-mix(in oklab, var(--primary) 34%, var(--divider)); border-left: 3px solid var(--primary); background: color-mix(in oklab, var(--primary) 9%, var(--surface-raised)); }
.cr-fs-banner-body { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.cr-fs-banner-title { font-size: 12px; font-weight: 600; color: var(--text-primary); line-height: 1.35; }
.cr-fs-badge { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 999px; font-size: 9.5px; font-weight: 600; background: color-mix(in oklab, var(--primary) 16%, transparent); color: var(--primary); margin-left: 6px; vertical-align: middle; }
.cr-fs-banner-desc { font-size: 10.5px; color: var(--text-secondary); line-height: 1.4; }
.cr-fs-banner .cr-btn { flex-shrink: 0; }
.cr-fs-banner-actions { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; }
.cr-column { min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
.cr-side { min-height: 0; min-width: 0; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; }
.cr-comments { min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--divider); border-radius: 10px; background: var(--surface-raised); }
.cr-stack .cr-comments { flex: 0 0 auto; min-height: auto; overflow: visible; }
.cr-stack .cr-comments-list { flex: 0 0 auto; min-height: 0; overflow: visible; }
.cr-comments-head { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; padding: 8px 9px; border-bottom: 1px solid var(--divider); }
.cr-pane-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; min-height: 24px; flex-wrap: nowrap; }
.cr-filter-row { display: flex; align-items: center; gap: 6px; }
.cr-filter-row .cr-search { flex: 1 1 auto; min-width: 0; }
.cr-seg { display: inline-flex; align-items: center; gap: 1px; padding: 2px; border-radius: 7px; background: var(--surface-base); font-variant-numeric: tabular-nums; flex-shrink: 0; }
.cr-seg button { border: 0; background: transparent; color: var(--text-tertiary); font: inherit; font-size: 10px; line-height: 1; padding: 4px 6px; border-radius: 5px; cursor: pointer; white-space: nowrap; }
.cr-seg button:hover { color: var(--text-primary); }
.cr-seg button.is-active { background: var(--surface-overlay); color: var(--text-primary); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1); }
.cr-search { width: 100%; height: 28px; padding: 0 8px; border: 1px solid var(--divider); border-radius: 6px; background: var(--background); color: var(--text-primary); font: inherit; font-size: 11px; outline: none; box-sizing: border-box; }
.cr-search:focus { border-color: var(--divider-strong); }
.cr-search::placeholder { color: var(--text-tertiary); }
.cr-comments-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 7px; display: flex; flex-direction: column; gap: 6px; }
.cr-empty-list { border: 1px dashed var(--divider); border-radius: 8px; padding: 18px 12px; text-align: center; color: var(--text-tertiary); font-size: 11px; line-height: 1.6; }
.cr-note { display: flex; flex-direction: column; gap: 5px; padding: 8px 9px; border: 1px solid var(--divider); border-left: 3px solid #ef4444; border-radius: 8px; background: var(--surface-overlay); cursor: pointer; transition: border-color 120ms ease, box-shadow 120ms ease; }
.cr-note:hover { border-color: var(--divider-strong); border-left-color: #ef4444; }
.cr-note.is-resolved { border-left-color: #10b981; }
.cr-note.is-resolved:hover { border-left-color: #10b981; }
.cr-note.is-active { border-color: color-mix(in oklab, var(--primary) 55%, transparent); border-left-color: var(--primary); box-shadow: 0 0 0 1px color-mix(in oklab, var(--primary) 24%, transparent); }
.cr-note.is-hidden { opacity: 0.66; }
.cr-note-head { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; min-width: 0; }
.cr-num { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 17px; padding: 0 4px; border-radius: 5px; background: var(--surface-base); color: var(--text-secondary); font-size: 9.5px; font-weight: 700; line-height: 1; }
.cr-chip { display: inline-flex; align-items: center; gap: 3px; padding: 2px 5px; border: 0; border-radius: 5px; background: var(--surface-base); color: var(--text-secondary); font: inherit; font-size: 9.5px; line-height: 1.25; font-variant-numeric: tabular-nums; white-space: nowrap; max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
.cr-chip.is-anchor { color: var(--text-tertiary); }
.cr-note-status { margin-left: auto; display: inline-flex; align-items: center; gap: 3px; font-size: 9.5px; font-weight: 600; line-height: 1.25; white-space: nowrap; }
.cr-note-status.is-open { color: #b45309; }
.cr-note-status.is-resolved { color: #047857; }
.cr-note-text { font-size: 12px; line-height: 1.55; color: var(--text-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
.cr-note-meta { font-size: 10px; color: var(--text-tertiary); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cr-note-actions { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.cr-note-actions .cr-btn { height: 22px; padding: 0 7px; font-size: 10px; border-radius: 5px; }
.cr-spacer { flex: 1 1 auto; }
.cr-composer { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; padding: 8px 9px 9px; border: 1px solid var(--divider); border-radius: 10px; background: var(--surface-raised); }
.cr-composer-meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
.cr-tc { font-size: 11px; color: var(--text-tertiary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.cr-tc strong { color: var(--text-primary); font-weight: 600; }
.cr-target { font-size: 10px; color: var(--text-tertiary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cr-input { width: 100%; min-height: 48px; max-height: 104px; resize: vertical; padding: 7px 8px; border: 1px solid var(--divider); border-radius: 8px; background: var(--background); color: var(--text-primary); font: inherit; font-size: 12px; line-height: 1.5; outline: none; box-sizing: border-box; }
.cr-input:focus { border-color: var(--divider-strong); }
.cr-input::placeholder { color: var(--text-tertiary); }
.cr-composer-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.cr-composer-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.cr-frame-hint { min-width: 0; flex: 1 1 auto; font-size: 10px; color: var(--text-tertiary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.cr-shortcuts { flex: 0 0 auto; text-align: center; font-size: 10px; color: var(--text-tertiary); line-height: 1.4; }
`;

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, selection, sessions, slots, fileActions } = ctx;
  if (!project || !slots || !playback || !selection || !sessions || !locale)
    return;

  locale.register("chatcut.cut-review", CATALOGS);
  const t = locale.bind("chatcut.cut-review");

  // Module-level store shared by the workspace panel and the Viewer overlay.
  let cutStore: CutStoreState = {
    selectedId: null,
    pinMode: false,
    pendingPin: null,
    boxMode: false,
    pendingBox: null,
    arrowMode: false,
    pendingArrow: null,
  };
  const storeListeners = new Set<() => void>();
  const subscribeStore = (listener: () => void) => {
    storeListeners.add(listener);
    return () => {
      storeListeners.delete(listener);
    };
  };
  const getStore = () => cutStore;
  const setStore = (patch: Partial<CutStoreState>) => {
    cutStore = { ...cutStore, ...patch };
    for (const listener of storeListeners) listener();
  };

  function CutReviewPanel() {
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
    const cut = useSyncExternalStore(subscribeStore, getStore);

    const timelineId = snap.state.timelineId;
    const timeline = timelineOf(snap, timelineId);
    const fps = normalizeFps(editorSnap.frameRate ?? snap.frameRate);
    const playFrame = Math.max(0, Math.round(Number(editorSnap.frame) || 0));

    const [text, setText] = useState("");
    const [category, setCategory] = useState("");
    const [anchor, setAnchor] = useState<"item" | "timeline">("item");
    const [filter, setFilter] = useState<"all" | "open" | "resolved">("all");
    const [search, setSearch] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("all");
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const composerRef = useRef<HTMLTextAreaElement | null>(null);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const seekTokenRef = useRef(0);
    const [panelWidth, setPanelWidth] = useState(0);
    const [panelHeight, setPanelHeight] = useState(0);
    const [fullscreen, setFullscreen] = useState(false);
    const [aiOpen, setAiOpen] = useState(false);
    const [aiChatId, setAiChatId] = useState("");
    const [aiBusy, setAiBusy] = useState(false);
    const aiAbortRef = useRef<AbortController | null>(null);
    useEffect(() => () => {
      aiAbortRef.current?.abort(new Error("unmount"));
    }, []);
    const [rangeInFrame, setRangeInFrame] = useState<number | null>(null);
    const [rangeOutFrame, setRangeOutFrame] = useState<number | null>(null);
    const [autoResumePlay, setAutoResumePlay] = useState(true);
    const [autoAdvanceResolved, setAutoAdvanceResolved] = useState<boolean>(() => {
      try {
        return localStorage.getItem("chatcut.cr.auto-advance.v1") !== "0";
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
      const rect = el.getBoundingClientRect();
      setPanelWidth(rect.width);
      setPanelHeight(rect.height);
      const observer = new ResizeObserver((entries) => {
        const nextRect = entries[0]?.contentRect;
        if (nextRect) {
          setPanelWidth(nextRect.width);
          setPanelHeight(nextRect.height);
        }
      });
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    useEffect(() => {
      setStatus(null);
      setError(null);
      setText("");
      setCategory("");
      setStore({
        selectedId: null,
        pinMode: false,
        pendingPin: null,
        boxMode: false,
        pendingBox: null,
        arrowMode: false,
        pendingArrow: null,
      });
      setRangeInFrame(null);
      setRangeOutFrame(null);
      setEditingId(null);
    }, [timelineId]);

    // Migrate older v0.4 notes that embedded a numeric timeline frame: after
    // ripple/split edits that number is stale, so switch them to the dynamic
    // position description once per timeline.
    const refreshRequestedRef = useRef(false);
    useEffect(() => {
      refreshRequestedRef.current = false;
    }, [timelineId]);
    useEffect(() => {
      if (refreshRequestedRef.current) return;
      const raw = timeline?.markers ?? [];
      if (!raw.some((marker) => hasStaticCutPositionNote(marker.note))) return;
      refreshRequestedRef.current = true;
      void remote.cutReview
        .refreshNotes({ timelineId })
        .catch(() => undefined);
    }, [timelineId, timeline?.markers]);

    // A pin belongs to the frame where it was placed; moving the playhead
    // invalidates it so the comment cannot mix two frames.
    useEffect(() => {
      if (cut.pendingPin && cut.pendingPin.frame !== playFrame) {
        setStore({ pendingPin: null });
      }
      if (cut.pendingBox && cut.pendingBox.frame !== playFrame) {
        setStore({ pendingBox: null });
      }
      if (cut.pendingArrow && cut.pendingArrow.frame !== playFrame) {
        setStore({ pendingArrow: null });
      }
    }, [playFrame, cut.pendingPin?.frame, cut.pendingBox?.frame, cut.pendingArrow?.frame]);

    useEffect(() => {
      if (cut.pendingPin || cut.pendingBox || cut.pendingArrow) {
        setTimeout(() => composerRef.current?.focus(), 0);
      }
    }, [
      cut.pendingPin?.frame,
      cut.pendingPin?.x,
      cut.pendingPin?.y,
      cut.pendingBox?.frame,
      cut.pendingBox?.x,
      cut.pendingBox?.y,
      cut.pendingBox?.w,
      cut.pendingBox?.h,
      cut.pendingArrow?.frame,
      cut.pendingArrow?.x1,
      cut.pendingArrow?.y1,
      cut.pendingArrow?.x2,
      cut.pendingArrow?.y2,
    ]);

    const items = readCutItems(snap, timelineId, fps);
    const noteNumber = new Map<string, number>();
    items.forEach((item, idx) => noteNumber.set(item.markerId, idx + 1));

    const counts = {
      all: items.length,
      open: items.filter((item) => !item.resolved).length,
      resolved: items.filter((item) => item.resolved).length,
    };
    const openItems = items
      .filter((item) => !item.resolved)
      .sort((a, b) => a.frame - b.frame);
    const query = search.trim().toLowerCase();
    const visibleItems = items.filter((item) => {
      if (filter === "open" && item.resolved) return false;
      if (filter === "resolved" && !item.resolved) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter) {
        return false;
      }
      if (query && !item.text.toLowerCase().includes(query)) return false;
      return true;
    });

    const selectedItemTarget = selectionSnap.find(
      (
        target,
      ): target is Extract<SelectionTarget, { kind: "item" }> =>
        target.kind === "item" && target.timelineId === timelineId,
    );
    const selectedItem = selectedItemTarget
      ? timeline?.items?.[selectedItemTarget.itemId]
      : undefined;
    const playItem = timeline
      ? pickItemAtFrame(timeline, playFrame, false)
      : null;
    let follow: { itemId: string; item: TimelineItem } | null = null;
    if (
      selectedItemTarget &&
      selectedItem &&
      canFollowItemAtFrame(selectedItem, playFrame, fps)
    ) {
      follow = { itemId: selectedItemTarget.itemId, item: selectedItem };
    } else if (
      playItem &&
      canFollowItemAtFrame(playItem.item, playFrame, fps)
    ) {
      follow = playItem;
    }
    const followName = follow
      ? (() => {
          const asset = follow.item.assetId
            ? (snap.assets as Record<string, { name?: string } | undefined>)[
                follow.item.assetId
              ]
            : undefined;
          return asset?.name || follow.item.type || t("片段");
        })()
      : null;

    function seekEditor(frame: number) {
      const safe = Math.max(0, Math.round(frame));
      const wasPlaying = Boolean(playback!.editor.getSnapshot().playing);
      const token = ++seekTokenRef.current;
      void (async () => {
        try {
          await playback!.editor.seek(safe as never);
          if (wasPlaying && seekTokenRef.current === token) {
            await playback!.editor.play();
          }
        } catch {
          // ignore if editor playback unavailable
        }
      })();
    }

    function selectItem(item: CutReviewItem, seek = true) {
      setStore({ selectedId: item.markerId, pinMode: false, boxMode: false });
      if (seek && !item.hidden) {
        seekEditor(item.frame);
      }
    }

    function jumpAdjacent(direction: -1 | 1) {
      if (items.length === 0) return;
      const target =
        direction < 0
          ? ([...items].reverse().find((n) => n.frame < playFrame) ??
            items[items.length - 1])
          : (items.find((n) => n.frame > playFrame) ?? items[0]);
      if (target) selectItem(target);
    }

    function jumpNextOpen(excludeMarkerId?: string): boolean {
      const openList = items
        .filter((item) => !item.resolved && item.markerId !== excludeMarkerId)
        .sort((a, b) => a.frame - b.frame);
      if (openList.length === 0) return false;
      const anchorFrame = (() => {
        if (excludeMarkerId) {
          const prev = items.find((i) => i.markerId === excludeMarkerId);
          if (prev) return prev.frame;
        }
        const selected = items.find((i) => i.markerId === cut.selectedId);
        return selected ? selected.frame : playFrame;
      })();
      const next =
        openList.find((item) => item.frame > anchorFrame) ?? openList[0]!;
      selectItem(next, true);
      return true;
    }

    async function handleClearResolved() {
      if (busy || counts.resolved === 0) return;
      if (
        !window.confirm(
          t("确认清理当前时间线上的 {n} 条已处理审阅批注？（待处理批注与其他标记不受影响）", { n: counts.resolved }),
        )
      ) {
        return;
      }
      setBusy("clear-resolved");
      setError(null);
      setStatus(null);
      try {
        const res = await remote.cutReview.clearResolved({ timelineId });
        if (!res.ok) setError(res.error.message);
        else setStatus(t("已清理 {n} 条已处理批注", { n: res.value.deleted }));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    useLayoutEffect(() => {
      const el = rootRef.current;
      if (!el) return;
      const doc = el.ownerDocument;
      const measure = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setPanelWidth(rect.width);
          setPanelHeight(rect.height);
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

    // Keyboard shortcuts: ↑/↓ jump between comments, N focuses composer, Esc exits fullscreen.
    const liveRef = useRef({
      items: [] as CutReviewItem[],
      jump: (_direction: -1 | 1) => undefined as void,
      composer: null as HTMLTextAreaElement | null,
      fullscreen: false,
      hasOverlayUi: false,
      enterFullscreen: () => undefined as void,
      exitFullscreen: () => undefined as void,
    });
    liveRef.current = {
      items,
      jump: jumpAdjacent,
      composer: composerRef.current,
      fullscreen,
      hasOverlayUi:
        cut.pinMode ||
        cut.boxMode ||
        cut.arrowMode ||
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
        if (event.key === "ArrowUp") {
          if (live.items.length === 0) return;
          event.preventDefault();
          live.jump(-1);
        } else if (event.key === "ArrowDown") {
          if (live.items.length === 0) return;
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

    function togglePinMode() {
      if (cut.pinMode || cut.pendingPin) {
        setStore({ pinMode: false, pendingPin: null });
        return;
      }
      seekTokenRef.current += 1;
      if (editorSnap.playing) void playback!.editor.pause();
      setStore({
        pinMode: true,
        pendingPin: null,
        boxMode: false,
        pendingBox: null,
        arrowMode: false,
        pendingArrow: null,
      });
      setStatus(null);
      setError(null);
    }

    function toggleBoxMode() {
      if (cut.boxMode || cut.pendingBox) {
        setStore({ boxMode: false, pendingBox: null });
        return;
      }
      seekTokenRef.current += 1;
      if (editorSnap.playing) void playback!.editor.pause();
      setStore({
        boxMode: true,
        pendingBox: null,
        pinMode: false,
        pendingPin: null,
        arrowMode: false,
        pendingArrow: null,
      });
      setStatus(null);
      setError(null);
    }

    function toggleArrowMode() {
      if (cut.arrowMode || cut.pendingArrow) {
        setStore({ arrowMode: false, pendingArrow: null });
        return;
      }
      seekTokenRef.current += 1;
      if (editorSnap.playing) void playback!.editor.pause();
      setStore({
        arrowMode: true,
        pendingArrow: null,
        pinMode: false,
        pendingPin: null,
        boxMode: false,
        pendingBox: null,
      });
      setStatus(null);
      setError(null);
    }

    const effectiveRange = (() => {
      if (rangeInFrame === null && rangeOutFrame === null) return null;
      const start = rangeInFrame ?? playFrame;
      const end = rangeOutFrame ?? playFrame;
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      return { startFrame: lo, durationFrames: Math.max(0, hi - lo) };
    })();

    async function handleAdd() {
      const trimmed = text.trim();
      if (!trimmed || busy) return;
      setBusy("add");
      setError(null);
      setStatus(null);
      const startFrame = effectiveRange ? effectiveRange.startFrame : playFrame;
      const durFrames = effectiveRange ? effectiveRange.durationFrames : 0;
      try {
        const res = await remote.cutReview.create({
          timelineId,
          frame: startFrame,
          durationFrames: durFrames,
          text: trimmed,
          anchor,
          itemId: anchor === "item" ? (follow?.itemId ?? null) : null,
          pin:
            cut.pendingBox || cut.pendingArrow || !cut.pendingPin
              ? null
              : { x: cut.pendingPin.x, y: cut.pendingPin.y },
          box:
            cut.pendingArrow || !cut.pendingBox
              ? null
              : {
                  x: cut.pendingBox.x,
                  y: cut.pendingBox.y,
                  w: cut.pendingBox.w,
                  h: cut.pendingBox.h,
                },
          arrow: cut.pendingArrow
            ? {
                x1: cut.pendingArrow.x1,
                y1: cut.pendingArrow.y1,
                x2: cut.pendingArrow.x2,
                y2: cut.pendingArrow.y2,
              }
            : null,
          category: category || null,
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        setText("");
        setCategory("");
        setRangeInFrame(null);
        setRangeOutFrame(null);
        setStore({
          pendingPin: null,
          pinMode: false,
          pendingBox: null,
          boxMode: false,
          pendingArrow: null,
          arrowMode: false,
          selectedId: res.value.markerId,
        });
        setStatus(
          res.value.anchorKind === "item"
            ? t("已添加跟随")
            : anchor === "item"
              ? t("回退时间点")
              : t("已添加时间点"),
        );
        if (autoResumePlay && wasPlayingOnFocusRef.current) {
          wasPlayingOnFocusRef.current = false;
          void playback!.editor.play();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    async function handleSaveEdit(item: CutReviewItem) {
      const trimmed = editText.trim();
      if (!trimmed || busy) return;
      setBusy(item.markerId);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.cutReview.updateNote({
          timelineId: item.timelineId,
          markerId: item.markerId,
          text: trimmed,
          category: editCategory || null,
        });
        if (!res.ok) setError(res.error.message);
        else {
          setEditingId(null);
          setStatus(t("批注已保存"));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    async function handleBatchImport() {
      const parsed = parseTimecodeBatchImport(importText, fps);
      if (parsed.length === 0 || busy) return;
      setBusy("import");
      setError(null);
      setStatus(null);
      try {
        const res = await remote.cutReview.batchImport({
          timelineId,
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
        setStatus(t("已批量导入 {n} 条审片意见", { n: res.value.added }));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    function buildExportRows(): ReviewExportItem[] {
      return items.map((item, idx) => ({
        index: idx + 1,
        resolved: item.resolved,
        timecode: formatTimelineTimecode(item.frame, fps),
        rangeEndTimecode:
          item.durationFrames > 0
            ? formatTimelineTimecode(item.frame + item.durationFrames, fps)
            : undefined,
        frame: item.frame,
        durationFrames: item.durationFrames,
        anchorLabel:
          item.anchor === "item"
            ? t("跟随片段({label})", { label: item.itemLabel || t("片段") })
            : t("时间点"),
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
        title: t("成片审阅清单 · {name}", { name: timeline?.name || t("未命名时间线") }),
        subtitle: `${fps}fps`,
      };
      const content =
        format === "md"
          ? formatReviewMarkdown(buildExportRows(), meta, t)
          : formatReviewCsv(buildExportRows(), meta, t);
      try {
        await navigator.clipboard.writeText(content);
        setStatus(format === "md" ? t("已复制 Markdown 审片单") : t("已复制 CSV 表格内容"));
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
        title: t("成片审阅清单 · {name}", { name: timeline?.name || t("未命名时间线") }),
        subtitle: `${fps}fps`,
      };
      const content =
        format === "md"
          ? formatReviewMarkdown(buildExportRows(), meta, t)
          : formatReviewCsv(buildExportRows(), meta, t);
      const ext = format === "md" ? "md" : "csv";
      const res = await fileActions.save(
        {
          name: `cut-review-${timeline?.name || "timeline"}.${ext}`,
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

    async function handleToggle(item: CutReviewItem) {
      if (busy) return;
      setBusy(item.markerId);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.cutReview.setResolved({
          timelineId: item.timelineId,
          markerId: item.markerId,
          resolved: !item.resolved,
        });
        if (!res.ok) setError(res.error.message);
        else {
          if (!item.resolved && autoAdvanceResolved) {
            const jumped = jumpNextOpen(item.markerId);
            setStatus(jumped ? t("已处理并跳转到下一条待处理") : t("已处理全部待处理批注"));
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

    async function handleMove(item: CutReviewItem) {
      if (busy) return;
      setBusy(item.markerId);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.cutReview.moveToFrame({
          timelineId: item.timelineId,
          markerId: item.markerId,
          frame: playFrame,
        });
        if (!res.ok) setError(res.error.message);
        else setStatus(t("已移到播放头"));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    async function handleDelete(item: CutReviewItem) {
      if (busy) return;
      setBusy(item.markerId);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.cutReview.deleteNote({
          timelineId: item.timelineId,
          markerId: item.markerId,
        });
        if (!res.ok) setError(res.error.message);
        else {
          setStatus(t("已删除"));
          if (cutStore.selectedId === item.markerId) {
            setStore({ selectedId: null });
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    function buildCutReviewPrompt(pending: CutReviewItem[]): string {
      return buildCutReviewPromptShared(pending, {
        timelineId,
        timelineName: timeline?.name,
        fps,
      });
    }

    async function sendCutReviewToAi() {
      if (aiBusy || openItems.length === 0) return;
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
        const promptText = buildCutReviewPrompt(openItems);
        const result = await sessions!.using(
          targetId,
          { source: "chatcut.cut-review", signal: ctrl.signal },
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
          t("已把 {n} 条待处理批注发送给 AI，它修改后会回写「已处理」状态。", { n: openItems.length }),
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

    async function copyCutReviewPrompt() {
      if (openItems.length === 0) return;
      try {
        await navigator.clipboard.writeText(buildCutReviewPrompt(openItems));
        setError(null);
        setStatus(t("已复制 {n} 条待处理批注指令，可直接粘贴到左侧 AI 对话框", { n: openItems.length }));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }

    const wide = panelWidth >= 540;
    const showShortcuts = panelHeight >= 560;
    const durationFrames = Math.max(
      1,
      Number(editorSnap.durationFrames) || 0,
      ...Object.values(timeline?.items ?? {}).map(
        (item) => Number(item.startFrame || 0) + Number(item.durationFrames || 0),
      ),
    );
    const mapPercent = Math.max(
      0,
      Math.min(100, (playFrame / Math.max(1, durationFrames - 1)) * 100),
    );

    const topbar = (
      <div className="cr-topbar">
        <div className="cr-topbar-row">
          <h2 className="cr-title">{t("标题")}</h2>
          <div className="cr-topmeta">
            <span className="cr-count is-open">
              {t("待处理")} {counts.open}
            </span>
            <span className="cr-count is-done">
              {t("已处理")} {counts.resolved}/{counts.all}
            </span>
            <button
              className={`cr-btn ${aiOpen ? "is-active" : ""}`}
              disabled={counts.open === 0 || aiBusy}
              onClick={() => setAiOpen((prev) => !prev)}
              style={{ fontVariantNumeric: "tabular-nums" }}
              title={
                counts.open === 0
                  ? t("没有待处理标注")
                  : t("把当前时间线的待处理批注发送给 AI 修改")
              }
              type="button"
            >
              ✦ {t("交给AI修改")} ({counts.open})
            </button>
            <button
              aria-pressed={fullscreen}
              className={`cr-btn ${fullscreen ? "is-active" : ""}`}
              onClick={() => setFullscreen((prev) => !prev)}
              title={`${fullscreen ? t("取消全屏") : t("全屏")} (Esc)`}
              type="button"
            >
              {fullscreen ? `⤡ ${t("取消全屏")}` : `⤢ ${t("全屏")}`}
            </button>
          </div>
        </div>
        <div className="cr-topbar-sub">
          <button
            className="cr-btn"
            disabled={counts.open === 0}
            onClick={() => jumpNextOpen()}
            title={t("按时间顺序跳转到下一条待处理批注")}
            type="button"
          >
            {t("下一条待处理")}
          </button>
          <button
            className={`cr-btn ${importOpen ? "is-active" : ""}`}
            onClick={() => {
              setImportOpen((p) => !p);
              setExportOpen(false);
            }}
            title={t("粘贴时间码批注一键导入")}
            type="button"
          >
            {t("导入意见")}
          </button>
          <button
            className={`cr-btn ${exportOpen ? "is-active" : ""}`}
            disabled={items.length === 0}
            onClick={() => {
              setExportOpen((p) => !p);
              setImportOpen(false);
            }}
            title={t("导出 Markdown / CSV 审片清单")}
            type="button"
          >
            {t("导出审片单")}
          </button>
        </div>
      </div>
    );

    const aiBar =
      aiOpen && counts.open > 0 ? (
        <div className="cr-aibar">
          <span className="cr-aibar-text">
            {t("AI 将按 {n} 条待处理批注修改当前时间线，并把对应批注回写为已处理", { n: counts.open })}
          </span>
          <select
            aria-label={t("目标对话")}
            className="cr-select"
            onChange={(event) => setAiChatId(event.target.value)}
            value={
              aiChatId ||
              sessionsSnap.chats[0]?.chatId ||
              "__new__"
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
            className="cr-btn"
            onClick={() => void copyCutReviewPrompt()}
            type="button"
          >
            {t("复制指令")}
          </button>
          <button
            className="cr-btn is-primary"
            disabled={aiBusy || counts.open === 0}
            onClick={() => void sendCutReviewToAi()}
            type="button"
          >
            {aiBusy ? t("发送中") : t("发送给AI")}
          </button>
          <button
            className="cr-btn is-ghost"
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
      ) : null;

    const alert = (error || status) && (
      <div className={`cr-toast ${error ? "is-error" : ""}`}>
        {error ?? status}
      </div>
    );

    const reviewMap = (
      <div className="cr-map">
        <div className="cr-map-head">
          <span className="cr-map-title">
            {t("批注地图")}{" "}
            <span className="cr-map-meta">
              {items.length} {t("意见")} ·{" "}
              {formatTimelineTimecode(playFrame, fps)} /{" "}
              {formatTimelineTimecode(Math.max(0, durationFrames - 1), fps)}
            </span>
          </span>
          <span className="cr-map-meta">{t("点击跳转")}</span>
        </div>
        <div
          className="cr-map-track"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            if (rect.width <= 0) return;
            const ratio = Math.max(
              0,
              Math.min(1, (event.clientX - rect.left) / rect.width),
            );
            seekEditor(Math.round(ratio * (durationFrames - 1)));
          }}
          title={t("点击时间线跳转")}
        >
          <div
            className="cr-map-run"
            style={{ width: `${mapPercent}%` }}
          />
          <div
            className="cr-map-head-line"
            style={{ left: `${mapPercent}%` }}
          />
          {items.map((item) => {
            if (item.durationFrames <= 0) return null;
            const leftPct = Math.max(0, Math.min(100, (item.frame / Math.max(1, durationFrames - 1)) * 100));
            const widthPct = Math.max(0.8, Math.min(100 - leftPct, (item.durationFrames / Math.max(1, durationFrames - 1)) * 100));
            return (
              <div
                key={`${item.markerId}:range`}
                style={{
                  position: "absolute",
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  top: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: item.resolved ? "rgba(16,185,129,0.45)" : "rgba(239,68,68,0.45)",
                  pointerEvents: "none",
                  zIndex: 3,
                }}
              />
            );
          })}
          {items.map((item) => {
            const active = cut.selectedId === item.markerId;
            return (
              <button
                aria-label={`${noteNumber.get(item.markerId) ?? ""} ${item.text}`}
                className={`cr-map-note ${active ? "is-active" : ""}`}
                key={item.markerId}
                onClick={(event) => {
                  event.stopPropagation();
                  selectItem(item);
                }}
                style={{
                  left: `${Math.max(0, Math.min(100, (item.frame / Math.max(1, durationFrames - 1)) * 100))}%`,
                  backgroundColor: item.resolved ? "#10b981" : "#ef4444",
                }}
                title={`#${noteNumber.get(item.markerId) ?? ""} · ${item.resolved ? t("已处理") : t("待处理")} ${formatTimelineTimecode(item.frame, fps)} · ${item.text}`}
                type="button"
              >
                {noteNumber.get(item.markerId)}
              </button>
            );
          })}
        </div>
      </div>
    );

    const composer = (
      <div className="cr-composer">
        <div className="cr-composer-meta">
          <span className="cr-tc">
            {t("当前帧")} <strong>{formatTimelineTimecode(playFrame, fps)}</strong>{" "}
            · {playFrame}
            {t("帧")}
          </span>
          <div className="cr-seg">
            <button
              className={anchor === "item" ? "is-active" : ""}
              onClick={() => setAnchor("item")}
              type="button"
            >
              {t("跟随片段")}
            </button>
            <button
              className={anchor === "timeline" ? "is-active" : ""}
              onClick={() => setAnchor("timeline")}
              type="button"
            >
              {t("时间点")}
            </button>
          </div>
        </div>
        <div className="cr-target">
          {anchor === "timeline"
            ? t("标在时间点")
            : follow
              ? `→ ${followName}`
              : t("无片段回退")}
        </div>
        <textarea
          className="cr-input"
          onFocus={() => {
            seekTokenRef.current += 1;
            if (editorSnap.playing) {
              wasPlayingOnFocusRef.current = true;
              void playback!.editor.pause();
            }
          }}
          onChange={(event) => setText(event.target.value)}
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
          placeholder={t("输入批注")}
          ref={composerRef}
          rows={2}
          value={text}
        />
        <div className="cr-composer-row">
          <button
            className={`cr-btn ${cut.pinMode || cut.pendingPin ? "is-active" : ""}`}
            onClick={togglePinMode}
            type="button"
          >
            {cut.pendingPin
              ? `◎ ${t("已标位置")} · ${t("重选位置")}`
              : `◎ ${t("在画面上点位置")}`}
          </button>
          <button
            className={`cr-btn ${cut.boxMode || cut.pendingBox ? "is-active" : ""}`}
            onClick={toggleBoxMode}
            type="button"
          >
            {cut.pendingBox
              ? `▭ ${t("已画框")} · ${t("重画框")}`
              : `▭ ${t("在画面上画框")}`}
          </button>
          <button
            className={`cr-btn ${cut.arrowMode || cut.pendingArrow ? "is-active" : ""}`}
            onClick={toggleArrowMode}
            type="button"
          >
            {cut.pendingArrow
              ? `↗ ${t("已画箭头")} · ${t("重画箭头")}`
              : `↗ ${t("在画面上画箭头")}`}
          </button>
          <button
            className={`cr-btn ${rangeInFrame !== null ? "is-active" : ""}`}
            onClick={() => setRangeInFrame(playFrame)}
            title={t("把当前播放头设为区间入点")}
            type="button"
          >
            {rangeInFrame !== null ? t("入 {tc}", { tc: formatTimelineTimecode(rangeInFrame, fps) }) : t("设入点")}
          </button>
          <button
            className={`cr-btn ${rangeOutFrame !== null ? "is-active" : ""}`}
            onClick={() => setRangeOutFrame(playFrame)}
            title={t("把当前播放头设为区间出点")}
            type="button"
          >
            {rangeOutFrame !== null ? t("出 {tc}", { tc: formatTimelineTimecode(rangeOutFrame, fps) }) : t("设出点")}
          </button>
          {(rangeInFrame !== null || rangeOutFrame !== null) ? (
            <button
              className="cr-btn is-ghost"
              onClick={() => {
                setRangeInFrame(null);
                setRangeOutFrame(null);
              }}
              type="button"
            >
              {t("清除区间")}
            </button>
          ) : null}
          <select
            aria-label={t("分类")}
            className="cr-select"
            onChange={(event) => setCategory(event.target.value)}
            value={category}
          >
            <option value="">{t("分类")}…</option>
            {REVIEW_TAGS.map((tag) => (
              <option key={tag} value={tag}>
                {t(tag)}
              </option>
            ))}
          </select>
        </div>
        <div className="cr-composer-foot">
          <span className="cr-frame-hint">
            {cut.pinMode
              ? t("点击画面选择位置")
              : cut.boxMode
                ? t("画框提示")
                : cut.arrowMode
                  ? t("箭头提示")
                  : effectiveRange && effectiveRange.durationFrames > 0
                    ? t("区间 {start} - {end} ({n}帧)", { start: formatTimelineTimecode(effectiveRange.startFrame, fps), end: formatTimelineTimecode(effectiveRange.startFrame + effectiveRange.durationFrames, fps), n: effectiveRange.durationFrames })
                    : cut.pendingArrow
                      ? t("已画箭头区域")
                      : cut.pendingPin
                        ? `${t("已标画面位置")} · ${formatTimelineTimecode(cut.pendingPin.frame, fps)}`
                        : cut.pendingBox
                          ? t("已框选区域")
                          : t("当前时间线")}
          </span>
          <label className="flex cursor-pointer items-center gap-1 text-[10px]" style={{ color: "var(--text-tertiary)" }}>
            <input
              checked={autoResumePlay}
              onChange={(e) => setAutoResumePlay(e.target.checked)}
              type="checkbox"
            />
            {t("提交后继续播放")}
          </label>
          <button
            className="cr-btn is-primary"
            disabled={Boolean(busy) || !text.trim()}
            onClick={() => void handleAdd()}
            type="button"
          >
            {t("添加审阅")}
          </button>
        </div>
      </div>
    );

    const filters = (
      <div className="cr-comments-head">
        <div className="cr-pane-head">
          <span className="cr-map-title">
            {t("意见")}{" "}
            <span className="cr-map-meta">
              {visibleItems.length}/{items.length}
            </span>
          </span>
          <div className="cr-seg">
            {(["all", "open", "resolved"] as const).map((key) => (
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
            ))}
          </div>
        </div>
        <div className="cr-filter-row">
          <input
            className="cr-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("搜索")}
            value={search}
          />
          <select
            aria-label={t("分类")}
            className="cr-select"
            onChange={(event) => setCategoryFilter(event.target.value)}
            value={categoryFilter}
          >
            <option value="all">
              {t("分类")}：{t("全部")}
            </option>
            {REVIEW_TAGS.map((tag) => (
              <option key={tag} value={tag}>
                {t(tag)}
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "nowrap", height: 24, fontSize: 10.5, color: "var(--text-secondary)" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", whiteSpace: "nowrap" }}>
            <input
              checked={autoAdvanceResolved}
              onChange={(event) => {
                const next = event.target.checked;
                setAutoAdvanceResolved(next);
                try {
                  localStorage.setItem("chatcut.cr.auto-advance.v1", next ? "1" : "0");
                } catch {}
              }}
              type="checkbox"
            />
            {t("处理后跳下一条")}
          </label>
          <button
            className="cr-btn"
            disabled={counts.resolved === 0 || busy !== null}
            onClick={() => void handleClearResolved()}
            style={{ fontSize: 10.5, height: 22, padding: "0 7px", fontVariantNumeric: "tabular-nums" }}
            type="button"
          >
            {t("清理已处理")} ({counts.resolved})
          </button>
        </div>
      </div>
    );

    const list = (
      <>
        {visibleItems.length === 0 ? (
          <div className="cr-empty-list">
            {items.length === 0
              ? fullscreen
                ? t("暂无")
                : t("暂无精简")
              : t("无匹配")}
          </div>
        ) : (
          visibleItems.map((item) => {
            const active = cut.selectedId === item.markerId;
            const ordinal = noteNumber.get(item.markerId);
            return (
              <div
                className={`cr-note ${item.resolved ? "is-resolved" : "is-open"} ${active ? "is-active" : ""} ${item.hidden ? "is-hidden" : ""}`}
                key={item.markerId}
                onClick={() => selectItem(item)}
              >
                <div className="cr-note-head">
                  <span className="cr-num">#{ordinal ?? "-"}</span>
                  {item.category ? (
                    <span className="cr-chip">{t(item.category)}</span>
                  ) : null}
                  {item.arrow ? (
                    <span className="cr-chip">↗ {t("已画箭头")}</span>
                  ) : item.box ? (
                    <span className="cr-chip">▭ {t("已画框")}</span>
                  ) : item.pin ? (
                    <span className="cr-chip">◎ {t("已标位置")}</span>
                  ) : null}
                  {item.durationFrames > 0 ? (
                    <span className="cr-chip">
                      ⏱ {formatTimelineTimecode(item.frame, fps)}–{formatTimelineTimecode(item.frame + item.durationFrames, fps)}
                    </span>
                  ) : null}
                  <span className="cr-chip is-anchor">
                    {item.anchor === "item"
                      ? `${t("跟随片段")}${item.itemLabel ? `：${item.itemLabel}` : ""}`
                      : t("时间点")}
                  </span>
                  <span
                    className={`cr-note-status ${item.resolved ? "is-resolved" : "is-open"}`}
                  >
                    ● {item.resolved ? t("已处理") : t("待处理")}
                  </span>
                </div>
                {editingId === item.markerId ? (
                  <div className="flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <textarea
                      className="cr-input"
                      onChange={(e) => setEditText(e.target.value)}
                      rows={2}
                      value={editText}
                    />
                    <div className="flex items-center gap-1.5">
                      <select
                        className="cr-select"
                        onChange={(e) => setEditCategory(e.target.value)}
                        value={editCategory}
                      >
                        <option value="">{t("分类")}…</option>
                        {REVIEW_TAGS.map((tag) => (
                          <option key={tag} value={tag}>{t(tag)}</option>
                        ))}
                      </select>
                      <button
                        className="cr-btn is-primary"
                        disabled={Boolean(busy) || !editText.trim()}
                        onClick={() => void handleSaveEdit(item)}
                        type="button"
                      >
                        {t("保存")}
                      </button>
                      <button
                        className="cr-btn is-ghost"
                        onClick={() => setEditingId(null)}
                        type="button"
                      >
                        {t("取消")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="cr-note-text">
                    {item.text || t("空内容")}
                  </div>
                )}
                <div className="cr-note-meta">
                  {formatTimelineTimecode(item.frame, fps)}
                  {item.durationFrames > 0
                    ? t(" – {end} ({n}帧)", { end: formatTimelineTimecode(item.frame + item.durationFrames, fps), n: item.durationFrames })
                    : ` · ${t("第几帧")} ${item.frame} ${t("帧")}`}
                  {item.hidden ? ` · ${t("当前裁剪后不可见")}` : ""}
                </div>
                <div className="cr-note-actions">
                  <button
                    className="cr-btn"
                    disabled={item.hidden}
                    onClick={(event) => {
                      event.stopPropagation();
                      selectItem(item);
                    }}
                    type="button"
                  >
                    {t("跳转")}
                  </button>
                  <button
                    className="cr-btn"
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
                  <button
                    className="cr-btn"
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
                    className="cr-btn is-ghost"
                    disabled={Boolean(busy)}
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleMove(item);
                    }}
                    type="button"
                  >
                    {t("移到播放头")}
                  </button>
                  <span className="cr-spacer" />
                  <button
                    className="cr-btn is-ghost is-danger"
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
              </div>
            );
          })
        )}
      </>
    );

    return (
      <div className={`cr-root ${fullscreen ? "is-fullscreen" : ""}`} ref={rootRef}>
        <style>{CUT_REVIEW_CSS}</style>
        {alert}
        {topbar}
        {importOpen ? (
          <div className="cr-aibar" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <strong style={{ fontSize: 11 }}>{t("粘贴时间码批注（支持 MM:SS / HH:MM:SS / 区间如 00:12-00:18 [分类] 内容）")}</strong>
              <button className="cr-btn is-ghost" onClick={() => setImportOpen(false)} type="button">{t("关闭")}</button>
            </div>
            <textarea
              className="cr-input"
              onChange={(e) => setImportText(e.target.value)}
              placeholder={t("示例：\n00:12 [画面] 右上角 Logo 稍微偏暗\n00:25-00:31 [字幕] 这一段字幕节奏偏快")}
              rows={3}
              value={importText}
            />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 10, color: "var(--text-tertiary)" }}>
                {t("已识别 {n} 条有效意见", { n: parseTimecodeBatchImport(importText, fps).length })}
              </span>
              <button
                className="cr-btn is-primary"
                disabled={Boolean(busy) || parseTimecodeBatchImport(importText, fps).length === 0}
                onClick={() => void handleBatchImport()}
                type="button"
              >
                {t("批量导入到时间线")}
              </button>
            </div>
          </div>
        ) : null}
        {exportOpen ? (
          <div className="cr-aibar">
            <span className="cr-aibar-text">{t("导出当前时间线 {n} 条审片单：", { n: items.length })}</span>
            <button className="cr-btn" onClick={() => void copyExport("md")} type="button">{t("复制Markdown")}</button>
            <button className="cr-btn" onClick={() => void copyExport("csv")} type="button">{t("复制CSV")}</button>
            {fileActions ? (
              <>
                <button className="cr-btn is-primary" onClick={() => void saveExportFile("md")} type="button">{t("保存 .md")}</button>
                <button className="cr-btn is-primary" onClick={() => void saveExportFile("csv")} type="button">{t("保存 .csv")}</button>
              </>
            ) : null}
            <button className="cr-btn is-ghost" onClick={() => setExportOpen(false)} type="button">{t("取消")}</button>
          </div>
        ) : null}
        {aiBar}
        {!fullscreen ? (
          <div className="cr-docked">
            <div className="cr-fs-banner">
              <div className="cr-fs-banner-body">
                <div className="cr-fs-banner-title">
                  ⤢ {t("全屏展开完整成片审片台")}
                  <span className="cr-fs-badge">{t("推荐全屏")}</span>
                </div>
                <div className="cr-fs-banner-desc">
                  {t("非全屏仅展示批注列表以节省空间；进入全屏查看时间线批注地图与左右分栏编辑")}
                </div>
              </div>
              <div className="cr-fs-banner-actions">
                <button
                  className="cr-btn is-primary"
                  onClick={() => setFullscreen(true)}
                  type="button"
                >
                  ⤢ {t("进入全屏审片")}
                </button>
              </div>
            </div>
            <div className="cr-comments">
              {filters}
              <div className="cr-comments-list">{list}</div>
            </div>
          </div>
        ) : (
          <>
            {reviewMap}
            {wide ? (
              <div className="cr-grid-wide">
                <div className="cr-column">
                  <div className="cr-comments">
                    {filters}
                    <div className="cr-comments-list">{list}</div>
                  </div>
                </div>
                <div className="cr-side">
                  {composer}
                  {showShortcuts ? <div className="cr-shortcuts">{t("快捷键")}</div> : null}
                </div>
              </div>
            ) : (
              <div className="cr-stack">
                {composer}
                <div className="cr-comments">
                  {filters}
                  <div className="cr-comments-list">{list}</div>
                </div>
                {showShortcuts ? <div className="cr-shortcuts">{t("快捷键")}</div> : null}
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  function CutReviewOverlay(props: ViewerOverlayProps) {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    ) as MemoryProjectModel;
    const cut = useSyncExternalStore(subscribeStore, getStore);
    const [boxDraft, setBoxDraft] = useState<ReviewBox | null>(null);
    const boxDragRef = useRef<{ sx: number; sy: number } | null>(null);
    const [arrowDraft, setArrowDraft] = useState<ReviewArrow | null>(null);
    const arrowDragRef = useRef<{ sx: number; sy: number } | null>(null);
    const timelineId = snap.state.timelineId;
    const fps = normalizeFps(snap.frameRate);
    const items = readCutItems(snap, timelineId, fps);
    const noteNumber = new Map<string, number>();
    items.forEach((item, idx) => noteNumber.set(item.markerId, idx + 1));

    const frame = Math.round(Number(props.frame) || 0);
    const overlays = items.filter(
      (item) =>
        (item.pin || item.box || item.arrow) &&
        !item.hidden &&
        frame >= item.frame &&
        frame <= item.frame + item.durationFrames,
    );
    const pendingPin =
      cut.pendingPin && cut.pendingPin.frame === frame ? cut.pendingPin : null;
    const pendingBox =
      cut.pendingBox && cut.pendingBox.frame === frame ? cut.pendingBox : null;
    const pendingArrow =
      cut.pendingArrow && cut.pendingArrow.frame === frame ? cut.pendingArrow : null;
    const vw = Math.max(100, Number(props.width) || 1920);
    const vh = Math.max(100, Number(props.height) || 1080);
    const u = Math.max(0.4, vw / 1920);
    const pinSize = 34 * u;
    const pinFont = 16 * u;
    const shapeColor = (resolved: boolean) =>
      resolved ? "#10b981" : "#ef4444";
    const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

    if (
      overlays.length === 0 &&
      !pendingPin &&
      !pendingBox &&
      !pendingArrow &&
      !cut.pinMode &&
      !cut.boxMode &&
      !cut.arrowMode &&
      !boxDraft &&
      !arrowDraft
    ) {
      return null;
    }

    function renderArrowSvg(
      a: ReviewArrow,
      color: string,
      dashed: boolean,
      key: string,
      badgeNum?: number,
      active?: boolean,
      onClick?: () => void,
    ) {
      const x1 = a.x1 * vw;
      const y1 = a.y1 * vh;
      const x2 = a.x2 * vw;
      const y2 = a.y2 * vh;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 22 * u;
      const p1x = x2 - headLen * Math.cos(angle - Math.PI / 6);
      const p1y = y2 - headLen * Math.sin(angle - Math.PI / 6);
      const p2x = x2 - headLen * Math.cos(angle + Math.PI / 6);
      const p2y = y2 - headLen * Math.sin(angle + Math.PI / 6);
      const shaftEndX = x2 - headLen * 0.72 * Math.cos(angle);
      const shaftEndY = y2 - headLen * 0.72 * Math.sin(angle);
      return (
        <g
          key={key}
          onClick={onClick ? (e) => { e.stopPropagation(); onClick(); } : undefined}
          style={{ pointerEvents: onClick ? "auto" : "none", cursor: onClick ? "pointer" : "default" }}
        >
          {active ? (
            <line
              stroke="rgba(59,130,246,0.5)"
              strokeLinecap="round"
              strokeWidth={11 * u}
              x1={x1}
              x2={shaftEndX}
              y1={y1}
              y2={shaftEndY}
            />
          ) : null}
          <line
            stroke={color}
            strokeDasharray={dashed ? `${8 * u} ${6 * u}` : undefined}
            strokeLinecap="round"
            strokeWidth={4.5 * u}
            x1={x1}
            x2={shaftEndX}
            y1={y1}
            y2={shaftEndY}
          />
          <polygon fill={color} points={`${x2},${y2} ${p1x},${p1y} ${p2x},${p2y}`} />
          {badgeNum !== undefined ? (
            <g>
              <circle cx={x1} cy={y1} fill={color} r={13 * u} stroke="#ffffff" strokeWidth={2 * u} />
              <text
                dominantBaseline="central"
                fill="#111111"
                fontSize={13 * u}
                fontWeight="800"
                textAnchor="middle"
                x={x1}
                y={y1}
              >
                {badgeNum}
              </text>
            </g>
          ) : null}
        </g>
      );
    }

    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          overflow: "hidden",
        }}
      >
        {overlays.map((item) => {
          if (item.arrow) return null;
          const active = cut.selectedId === item.markerId;
          const num = noteNumber.get(item.markerId);
          const color = shapeColor(item.resolved);
          if (item.box) {
            const b = item.box;
            return (
              <button
                aria-label={`${num ?? ""} ${item.text}`}
                key={item.markerId}
                onClick={(event) => {
                  event.stopPropagation();
                  setStore({ selectedId: item.markerId });
                }}
                style={{
                  position: "absolute",
                  left: `${b.x * 100}%`,
                  top: `${b.y * 100}%`,
                  width: `${b.w * 100}%`,
                  height: `${b.h * 100}%`,
                  padding: 0,
                  boxSizing: "border-box",
                  border: `${2.5 * u}px solid ${color}`,
                  backgroundColor: item.resolved
                    ? "rgba(16,185,129,0.12)"
                    : "rgba(239,68,68,0.12)",
                  borderRadius: 4 * u,
                  pointerEvents: "auto",
                  cursor: "pointer",
                  zIndex: 5,
                  boxShadow: active
                    ? `0 0 0 ${3 * u}px rgba(59,130,246,0.95)`
                    : `0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.25)`,
                  display: "block",
                  textAlign: "left",
                }}
                title={`${item.resolved ? t("已处理") : t("待处理")} · ${formatTimelineTimecode(item.frame, fps)} · ${item.text}`}
                type="button"
              >
                <span
                  style={{
                    position: "absolute",
                    left: -2.5 * u,
                    top: -2.5 * u,
                    minWidth: pinSize * 0.8,
                    height: pinSize * 0.8,
                    padding: `0 ${4 * u}px`,
                    borderRadius: 4 * u,
                    backgroundColor: color,
                    color: "#111111",
                    fontSize: pinFont * 0.85,
                    fontWeight: 800,
                    lineHeight: `${pinSize * 0.8}px`,
                    textAlign: "center",
                    boxShadow: `0 ${1 * u}px ${3 * u}px rgba(0,0,0,0.3)`,
                  }}
                >
                  {num}
                </span>
              </button>
            );
          }
          const p = item.pin!;
          return (
            <button
              aria-label={`${num ?? ""} ${item.text}`}
              key={item.markerId}
              onClick={(event) => {
                event.stopPropagation();
                setStore({ selectedId: item.markerId });
              }}
              style={{
                position: "absolute",
                left: `${p.x * 100}%`,
                top: `${p.y * 100}%`,
                transform: "translate(-50%, -50%)",
                width: pinSize,
                height: pinSize,
                padding: 0,
                borderRadius: 999,
                border: `${2 * u}px solid #ffffff`,
                backgroundColor: color,
                color: "#111111",
                fontSize: pinFont,
                fontWeight: 800,
                lineHeight: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "auto",
                cursor: "pointer",
                zIndex: 5,
                boxShadow: active
                  ? `0 0 0 ${3 * u}px rgba(59,130,246,0.95)`
                  : `0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.35)`,
              }}
              title={`${item.resolved ? t("已处理") : t("待处理")} · ${formatTimelineTimecode(item.frame, fps)} · ${item.text}`}
              type="button"
            >
              {num}
            </button>
          );
        })}
        {pendingPin && (
          <div
            style={{
              position: "absolute",
              left: `${pendingPin.x * 100}%`,
              top: `${pendingPin.y * 100}%`,
              transform: "translate(-50%, -50%)",
              width: pinSize,
              height: pinSize,
              borderRadius: 999,
              border: `${2 * u}px solid #ffffff`,
              backgroundColor: "#3b82f6",
              color: "#ffffff",
              fontSize: pinFont,
              fontWeight: 800,
              lineHeight: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              zIndex: 6,
              boxShadow: `0 0 0 ${3 * u}px rgba(59,130,246,0.45)`,
            }}
          >
            +
          </div>
        )}
        {(pendingBox || boxDraft) &&
          (() => {
            const b = pendingBox ?? boxDraft!;
            return (
              <div
                style={{
                  position: "absolute",
                  left: `${b.x * 100}%`,
                  top: `${b.y * 100}%`,
                  width: `${b.w * 100}%`,
                  height: `${b.h * 100}%`,
                  boxSizing: "border-box",
                  border: `${2.5 * u}px ${boxDraft ? "dashed" : "solid"} #3b82f6`,
                  backgroundColor: "rgba(59,130,246,0.14)",
                  borderRadius: 4 * u,
                  pointerEvents: "none",
                  zIndex: 6,
                  boxShadow: pendingBox
                    ? `0 0 0 ${3 * u}px rgba(59,130,246,0.35)`
                    : undefined,
                }}
              />
            );
          })()}
        {cut.pinMode && (
          <div
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              const x = clamp01((event.clientX - rect.left) / rect.width);
              const y = clamp01((event.clientY - rect.top) / rect.height);
              setStore({
                pendingPin: {
                  x: Math.round(x * 1000) / 1000,
                  y: Math.round(y * 1000) / 1000,
                  frame,
                },
                pinMode: false,
                pendingBox: null,
                boxMode: false,
                pendingArrow: null,
                arrowMode: false,
              });
            }}
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "auto",
              cursor: "crosshair",
              zIndex: 10,
            }}
            title={t("点击画面选择位置")}
          />
        )}
        {cut.boxMode && (
          <div
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              const rect = event.currentTarget.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              const sx = clamp01((event.clientX - rect.left) / rect.width);
              const sy = clamp01((event.clientY - rect.top) / rect.height);
              boxDragRef.current = { sx, sy };
              setBoxDraft({ x: sx, y: sy, w: 0, h: 0 });
            }}
            onPointerMove={(event) => {
              const drag = boxDragRef.current;
              if (!drag) return;
              const rect = event.currentTarget.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              const ex = clamp01((event.clientX - rect.left) / rect.width);
              const ey = clamp01((event.clientY - rect.top) / rect.height);
              setBoxDraft({
                x: Math.min(drag.sx, ex),
                y: Math.min(drag.sy, ey),
                w: Math.abs(ex - drag.sx),
                h: Math.abs(ey - drag.sy),
              });
            }}
            onPointerUp={(event) => {
              const drag = boxDragRef.current;
              if (!drag) return;
              const rect = event.currentTarget.getBoundingClientRect();
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
              boxDragRef.current = null;
              setBoxDraft(null);
              if (rect.width <= 0 || rect.height <= 0) return;
              const ex = clamp01((event.clientX - rect.left) / rect.width);
              const ey = clamp01((event.clientY - rect.top) / rect.height);
              const x = Math.min(drag.sx, ex);
              const y = Math.min(drag.sy, ey);
              const w = Math.abs(ex - drag.sx);
              const h = Math.abs(ey - drag.sy);
              if (w < 0.01 || h < 0.01) {
                setStore({ boxMode: false, pendingBox: null });
                return;
              }
              setStore({
                pendingBox: {
                  x: Math.round(x * 1000) / 1000,
                  y: Math.round(y * 1000) / 1000,
                  w: Math.round(w * 1000) / 1000,
                  h: Math.round(h * 1000) / 1000,
                  frame,
                },
                boxMode: false,
                pendingPin: null,
                pinMode: false,
                pendingArrow: null,
                arrowMode: false,
              });
            }}
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "auto",
              cursor: "crosshair",
              zIndex: 10,
              touchAction: "none",
            }}
            title={t("画框提示")}
          />
        )}
        {(overlays.some((item) => Boolean(item.arrow)) || pendingArrow || arrowDraft) ? (
          <svg
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              pointerEvents: "none",
              zIndex: 6,
            }}
            viewBox={`0 0 ${vw} ${vh}`}
          >
            {overlays.map((item) =>
              item.arrow
                ? renderArrowSvg(
                    item.arrow,
                    shapeColor(item.resolved),
                    false,
                    item.markerId,
                    noteNumber.get(item.markerId),
                    cut.selectedId === item.markerId,
                    () => setStore({ selectedId: item.markerId }),
                  )
                : null,
            )}
            {(pendingArrow || arrowDraft)
              ? renderArrowSvg(
                  pendingArrow ?? arrowDraft!,
                  "#3b82f6",
                  Boolean(arrowDraft),
                  "pending-arrow",
                )
              : null}
          </svg>
        ) : null}
        {cut.arrowMode && (
          <div
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              const rect = event.currentTarget.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              const sx = clamp01((event.clientX - rect.left) / rect.width);
              const sy = clamp01((event.clientY - rect.top) / rect.height);
              arrowDragRef.current = { sx, sy };
              setArrowDraft({ x1: sx, y1: sy, x2: sx, y2: sy });
            }}
            onPointerMove={(event) => {
              const drag = arrowDragRef.current;
              if (!drag) return;
              const rect = event.currentTarget.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              const ex = clamp01((event.clientX - rect.left) / rect.width);
              const ey = clamp01((event.clientY - rect.top) / rect.height);
              setArrowDraft({ x1: drag.sx, y1: drag.sy, x2: ex, y2: ey });
            }}
            onPointerUp={(event) => {
              const drag = arrowDragRef.current;
              if (!drag) return;
              const rect = event.currentTarget.getBoundingClientRect();
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
              arrowDragRef.current = null;
              setArrowDraft(null);
              if (rect.width <= 0 || rect.height <= 0) return;
              const ex = clamp01((event.clientX - rect.left) / rect.width);
              const ey = clamp01((event.clientY - rect.top) / rect.height);
              if (Math.hypot(ex - drag.sx, ey - drag.sy) < 0.02) {
                setStore({ arrowMode: false, pendingArrow: null });
                return;
              }
              setStore({
                pendingArrow: {
                  x1: Math.round(drag.sx * 1000) / 1000,
                  y1: Math.round(drag.sy * 1000) / 1000,
                  x2: Math.round(ex * 1000) / 1000,
                  y2: Math.round(ey * 1000) / 1000,
                  frame,
                },
                arrowMode: false,
                pendingPin: null,
                pinMode: false,
                pendingBox: null,
                boxMode: false,
              });
            }}
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "auto",
              cursor: "crosshair",
              zIndex: 10,
              touchAction: "none",
            }}
            title={t("箭头提示")}
          />
        )}
        {(cut.pinMode || cut.boxMode || cut.arrowMode) && (
          <div
            style={{
              position: "absolute",
              top: 18 * u,
              left: "50%",
              transform: "translateX(-50%)",
              pointerEvents: "none",
              zIndex: 11,
              backgroundColor: "rgba(0,0,0,0.78)",
              color: "#ffffff",
              fontSize: 22 * u,
              padding: `${8 * u}px ${18 * u}px`,
              borderRadius: 10 * u,
              whiteSpace: "nowrap",
            }}
          >
            {cut.pinMode
              ? t("点击画面选择位置")
              : cut.arrowMode
                ? t("箭头提示")
                : t("画框提示")}
          </div>
        )}
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "cut-review",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      CutReviewPanel,
    ),
  );

  ctx.slots.inject("viewer.overlay", () =>
    ctx.slots.register(
      {
        id: "cut-review-viewer",
        name: "viewer.overlay",
      },
      CutReviewOverlay,
    ),
  );
}
