import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PluginClientContext,
  SelectionTarget,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { Input } from "@chatcut/ui/input";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  canFollowItemAtFrame,
  isItemMarkerVisibleInItem,
  itemCoversFrame,
  itemMarkerFrameToTimelineFrame,
  normalizeFps,
  readCutReviewMarker,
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
  hidden: boolean;
  itemLabel: string;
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

function formatTime(frame: number, fps: number): string {
  const safe = Math.max(0, Math.round(frame));
  const totalSec = safe / fps;
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  const f = Math.floor(safe % Math.max(1, Math.round(fps)));
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(f).padStart(2, "0")}`;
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
        hidden: !isItemMarkerVisibleInItem(item, rawFrame, fps),
        itemLabel: asset?.name || item.type || "片段",
      });
    } else if (target.kind === "timeline") {
      items.push({
        markerId: marker.id,
        timelineId,
        resolved: view.resolved,
        text: view.text,
        anchor: "timeline",
        frame: Math.max(0, Math.round(rawFrame)),
        hidden: false,
        itemLabel: "",
      });
    }
  }
  items.sort(
    (a, b) => a.frame - b.frame || Number(a.resolved) - Number(b.resolved),
  );
  return items;
}

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, selection, slots } = ctx;
  if (!project || !slots || !playback || !selection || !locale) return;

  const zh = {
    标题: "成片审阅",
    副标题: "意见写进时间线原生 marker，AI 可读；跟随片段的批注随二次剪辑自动移动。",
    跟随片段: "跟随片段",
    时间点: "时间点",
    标在时间点: "标在播放头位置",
    无片段回退: "此处无片段，将标在时间点",
    输入批注: "写审片意见（例如：这里节奏太快、字幕挡住人脸）…",
    添加审阅: "添加审阅",
    已添加跟随: "已添加（跟随片段）",
    已添加时间点: "已添加（标在时间点）",
    回退时间点: "已添加（此处无法跟随片段，已标在时间点）",
    全部: "全部",
    待处理: "待处理",
    已处理: "已处理",
    标记已处理: "标记已处理",
    重新打开: "重新打开",
    跳转: "跳转",
    移到播放头: "移到播放头",
    删除: "删除",
    暂无: "当前时间线还没有成片审阅意见。",
    当前裁剪后不可见: "当前裁剪后不可见",
    空内容: "（无文字）",
    操作失败: "操作失败",
    已移到播放头: "已移到播放头",
    状态已更新: "状态已更新",
    已删除: "已删除",
    片段: "片段",
  };
  locale.register("chatcut.cut-review", { en: zh, zh });
  const t = locale.bind("chatcut.cut-review");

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

    const timelineId = snap.state.timelineId;
    const timeline = timelineOf(snap, timelineId);
    const fps = normalizeFps(editorSnap.frameRate ?? snap.frameRate);
    const playFrame = Math.max(0, Math.round(Number(editorSnap.frame) || 0));

    const [text, setText] = useState("");
    const [anchor, setAnchor] = useState<"item" | "timeline">("item");
    const [filter, setFilter] = useState<"all" | "open" | "resolved">("all");
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);

    useEffect(() => {
      setStatus(null);
      setError(null);
    }, [timelineId]);

    const items = readCutItems(snap, timelineId, fps);

    const selectedItemTarget = selectionSnap.find(
      (
        target,
      ): target is Extract<SelectionTarget, { kind: "item" }> =>
        target.kind === "item" && target.timelineId === timelineId,
    );
    const selectedItem = selectedItemTarget
      ? timeline?.items?.[selectedItemTarget.itemId]
      : undefined;
    const playItem = timeline ? pickItemAtFrame(timeline, playFrame, false) : null;
    let follow: { itemId: string; item: TimelineItem } | null = null;
    if (
      selectedItemTarget &&
      selectedItem &&
      canFollowItemAtFrame(selectedItem, playFrame)
    ) {
      follow = { itemId: selectedItemTarget.itemId, item: selectedItem };
    } else if (playItem && canFollowItemAtFrame(playItem.item, playFrame)) {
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

    const counts = {
      all: items.length,
      open: items.filter((item) => !item.resolved).length,
      resolved: items.filter((item) => item.resolved).length,
    };
    const visibleItems = items.filter((item) =>
      filter === "all"
        ? true
        : filter === "open"
          ? !item.resolved
          : item.resolved,
    );

    async function handleAdd() {
      const trimmed = text.trim();
      if (!trimmed || busy) return;
      setBusy("add");
      setError(null);
      setStatus(null);
      try {
        const res = await remote.cutReview.create({
          timelineId,
          frame: playFrame,
          text: trimmed,
          anchor,
          itemId: anchor === "item" ? (follow?.itemId ?? null) : null,
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        setText("");
        setStatus(
          res.value.anchorKind === "item"
            ? t("已添加跟随")
            : anchor === "item"
              ? t("回退时间点")
              : t("已添加时间点"),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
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
        else setStatus(t("状态已更新"));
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
        else setStatus(t("已删除"));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    }

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-2.5 overflow-hidden p-3">
        <div className="min-w-0 space-y-0.5">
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

        <div className="border-divider bg-surface-overlay flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-2">
          <span className="text-text-secondary text-ui-caption tabular-nums">
            {formatTime(playFrame, fps)}
          </span>
          <div className="flex gap-1">
            <Button
              onClick={() => setAnchor("item")}
              size="compact"
              variant={anchor === "item" ? "secondary" : "ghost"}
            >
              {t("跟随片段")}
            </Button>
            <Button
              onClick={() => setAnchor("timeline")}
              size="compact"
              variant={anchor === "timeline" ? "secondary" : "ghost"}
            >
              {t("时间点")}
            </Button>
          </div>
          <span className="text-text-tertiary min-w-0 flex-1 truncate text-[11px]">
            {anchor === "timeline"
              ? t("标在时间点")
              : follow
                ? `→ ${followName}`
                : t("无片段回退")}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Input
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                void handleAdd();
              }
            }}
            placeholder={t("输入批注")}
            value={text}
          />
          <Button
            disabled={Boolean(busy) || !text.trim()}
            onClick={() => void handleAdd()}
            size="compact"
          >
            {t("添加审阅")}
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
          {visibleItems.length === 0 ? (
            <div className="text-text-tertiary border-divider rounded-lg border border-dashed px-3 py-4 text-center text-xs">
              {t("暂无")}
            </div>
          ) : (
            visibleItems.map((item) => (
              <div
                className="border-divider bg-surface-overlay space-y-1.5 rounded-lg border p-2.5"
                key={item.markerId}
                style={{
                  borderLeft: `3px solid ${item.resolved ? "#10b981" : "#ef4444"}`,
                  opacity: item.hidden ? 0.65 : 1,
                }}
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-text-primary text-xs leading-relaxed break-words whitespace-pre-wrap">
                      {item.text || t("空内容")}
                    </div>
                    <div className="text-text-tertiary flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                      <span
                        style={{
                          color: item.resolved ? "#10b981" : "#ef4444",
                        }}
                      >
                        ● {item.resolved ? t("已处理") : t("待处理")}
                      </span>
                      <span className="tabular-nums">
                        {formatTime(item.frame, fps)}
                      </span>
                      <span>
                        ·{" "}
                        {item.anchor === "item"
                          ? `${t("跟随片段")}${item.itemLabel ? `：${item.itemLabel}` : ""}`
                          : t("时间点")}
                      </span>
                      {item.hidden && <span>· {t("当前裁剪后不可见")}</span>}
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
                    disabled={Boolean(busy) || item.hidden}
                    onClick={() =>
                      void playback!.editor.seek(item.frame as never)
                    }
                    size="compact"
                    variant="secondary"
                  >
                    {t("跳转")}
                  </Button>
                  <Button
                    disabled={Boolean(busy)}
                    onClick={() => void handleToggle(item)}
                    size="compact"
                    variant="outline"
                  >
                    {item.resolved ? t("重新打开") : t("标记已处理")}
                  </Button>
                  <Button
                    disabled={Boolean(busy)}
                    onClick={() => void handleMove(item)}
                    size="compact"
                    variant="ghost"
                  >
                    {t("移到播放头")}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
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
}
