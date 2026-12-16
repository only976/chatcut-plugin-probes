import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PluginClientContext,
  SelectionTarget,
  TimelineItemOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { Input } from "@chatcut/ui/input";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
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
};

const ASSET_TYPES = new Set([
  "video",
  "audio",
  "image",
  "gif",
  "svg",
  "motion-graphic",
]);

const TYPE_LABEL: Record<string, string> = {
  video: "视频",
  audio: "音频",
  image: "图片",
  gif: "GIF",
  svg: "SVG",
  "motion-graphic": "MG",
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
  return (
    asset.name?.trim() || asset.filename?.trim() || asset.id.slice(0, 8)
  );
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
      });
    }
  }
  return items;
}

function openReviewCount(
  snap: MemoryProjectModel,
  assetId: string,
): number {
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

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, selection, slots } = ctx;
  if (!project || !slots || !playback || !selection || !locale) return;

  const zh = {
    标题: "素材审阅",
    副标题: "审阅意见绑定到素材本身，AI 可读；同一素材多处使用也共用一份意见。",
    审阅素材: "审阅素材",
    选择素材: "选择素材…",
    来源素材池: "素材池选中",
    来源所选片段: "所选片段",
    来源播放头: "播放头片段",
    来源手动: "手动选择",
    输入意见: "写素材意见（例如：这条表演自然但收音有杂音）…",
    添加审阅: "添加审阅",
    已添加: "已添加素材审阅",
    全部: "全部",
    待处理: "待处理",
    已处理: "已处理",
    标记已处理: "标记已处理",
    重新打开: "重新打开",
    删除: "删除",
    暂无: "这个素材还没有审阅意见。",
    无素材: "请在素材池或时间线上选择一个素材。",
    无内容: "（无文字）",
    存于时间线: "存于时间线",
    操作失败: "操作失败",
    状态已更新: "状态已更新",
    已删除: "已删除",
    当前时间线: "当前时间线",
  };
  locale.register("chatcut.asset-review", { en: zh, zh });
  const t = locale.bind("chatcut.asset-review");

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
    }, [timelineId]);

    const allItems = readAssetReviewItems(snap);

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
    const asset = assetOf(snap, activeAssetId);
    const sourceLabel = !asset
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

    const candidates = Object.values(
      snap.assets as Record<string, AssetLike | undefined>,
    )
      .filter(
        (candidate): candidate is AssetLike =>
          Boolean(candidate) &&
          ASSET_TYPES.has(String(candidate!.type ?? "")) &&
          candidate!.hidden !== true,
      )
      .sort((a, b) =>
        assetLabel(a).localeCompare(assetLabel(b), "zh-CN"),
      );

    const assetItems = activeAssetId
      ? allItems.filter((item) => item.assetId === activeAssetId)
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
          text: trimmed,
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        setText("");
        setStatus(t("已添加"));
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

        <div className="border-divider bg-surface-overlay space-y-1.5 rounded-lg border px-2.5 py-2">
          <div className="flex items-center gap-2">
            <span className="text-text-secondary text-ui-caption shrink-0">
              {t("审阅素材")}
            </span>
            <select
              aria-label={t("审阅素材")}
              className="border-divider-strong bg-background text-text-primary rounded-control h-7 min-w-0 flex-1 border px-2 text-xs"
              onChange={(event) =>
                setManualAssetId(event.target.value || null)
              }
              value={activeAssetId ?? ""}
            >
              {activeAssetId && asset ? (
                <option value={activeAssetId}>{assetLabel(asset)}</option>
              ) : (
                <option value="">{t("选择素材")}</option>
              )}
              {candidates
                .filter((candidate) => candidate.id !== activeAssetId)
                .map((candidate) => {
                  const open = openReviewCount(snap, candidate.id);
                  return (
                    <option key={candidate.id} value={candidate.id}>
                      {assetLabel(candidate)}
                      {open > 0 ? ` · ${t("待处理")} ${open}` : ""}
                    </option>
                  );
                })}
            </select>
          </div>
          {asset && (
            <div className="text-text-tertiary flex flex-wrap items-center gap-x-1.5 text-[11px]">
              <span>{TYPE_LABEL[String(asset.type)] ?? asset.type}</span>
              {sourceLabel && <span>· {sourceLabel}</span>}
              {asset.duration !== undefined && asset.duration > 0 && (
                <span className="tabular-nums">
                  · {formatDuration(asset.duration, fps)}
                </span>
              )}
            </div>
          )}
        </div>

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
          {!asset ? (
            <div className="text-text-tertiary border-divider rounded-lg border border-dashed px-3 py-4 text-center text-xs">
              {t("无素材")}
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
                      <span>
                        ·{" "}
                        {item.timelineId === timelineId
                          ? t("当前时间线")
                          : `${t("存于时间线")}${item.timelineName ? `：${item.timelineName}` : ""}`}
                      </span>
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

function formatDuration(microseconds: number, fps: number): string {
  const seconds = microseconds / 1_000_000;
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const f = Math.floor((seconds % 1) * fps);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(f).padStart(2, "0")}`;
}
