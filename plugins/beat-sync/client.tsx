import "@chatcut/plugin/remote";
import type {
  PluginClientContext,
  SelectionTarget,
  TimelineRulerOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useState, useSyncExternalStore } from "react";

export const inject = [
  "project",
  "slots",
  "selection",
  "playback",
  "locale",
  "remote",
];

type BeatView = {
  frame: number;
  timeSec: number;
  strength: number;
  downbeat: boolean;
};

type BeatStore = {
  timelineId: string | null;
  itemId: string | null;
  bpm: number;
  beats: BeatView[];
};

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, selection, slots } = ctx;
  if (!project || !slots || !playback || !selection || !locale) return;

  const zh = {
    标题: "节拍卡点工作台",
    副标题:
      "分析音乐片段波形得到 BPM 和拍点，在标尺上标出拍点，一键把选中片段的起点或终点对齐拍点。",
    参考片段: "节拍参考（音乐/BGM 片段）",
    分析节拍: "分析节拍",
    分析中: "分析中…",
    未分析: "选择一段音乐后点击「分析节拍」。",
    拍点数量: "拍点",
    对齐起点: "选中片段起点对齐拍点",
    对齐终点: "选中片段终点对齐拍点",
    最大偏移: "最大偏移",
    帧: "帧",
    已选片段: "已选片段",
    无选中: "先在时间线上选中要对齐的片段（可多选）。",
    应用成功: "已对齐",
    个片段: "个片段（支持 Cmd+Z 撤销）",
    失败: "失败",
  };
  locale.register("chatcut.beat-sync", { en: zh, zh });
  const t = locale.bind("chatcut.beat-sync");

  let store: BeatStore = {
    timelineId: null,
    itemId: null,
    bpm: 0,
    beats: [],
  };
  const listeners = new Set<() => void>();
  const subscribeBeats = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  const setStore = (next: BeatStore) => {
    store = next;
    for (const fn of listeners) fn();
  };

  function BeatRulerOverlay(props: TimelineRulerOverlayProps) {
    const state = useSyncExternalStore(subscribeBeats, () => store);
    if (state.timelineId !== props.timelineId || !state.beats.length) {
      return null;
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
        {state.beats.map((beat, index) => {
          const x = props.frameToX(beat.frame);
          if (x < -4 || x > props.width + 4) return null;
          return (
            <div
              key={`${beat.frame}-${index}`}
              style={{
                position: "absolute",
                left: x,
                top: 0,
                bottom: 0,
                width: beat.downbeat ? 2 : 1,
                backgroundColor: beat.downbeat
                  ? "#f59e0b"
                  : "rgba(56, 189, 248, 0.75)",
                opacity: beat.downbeat
                  ? 0.95
                  : Math.max(0.35, 0.35 + beat.strength * 0.55),
              }}
            />
          );
        })}
      </div>
    );
  }

  function BeatSyncPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);
    const selected = useSyncExternalStore(
      selection!.subscribe,
      selection!.getSnapshot,
    );
    const beatState = useSyncExternalStore(subscribeBeats, () => store);

    const timelineId = snap.state.timelineId;
    const timeline = snap.timelines[timelineId];
    const audioItems = timeline
      ? Object.values(timeline.items)
          .filter((item) => item.type === "audio")
          .sort(
            (a, b) =>
              Number(b.durationFrames) - Number(a.durationFrames) ||
              Number(a.startFrame) - Number(b.startFrame),
          )
      : [];

    const [itemId, setItemId] = useState<string>("");
    const [busy, setBusy] = useState(false);
    const [aligning, setAligning] = useState<"start" | "end" | null>(null);
    const [maxShift, setMaxShift] = useState<number>(12);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);

    useEffect(() => {
      if (beatState.timelineId && beatState.timelineId !== timelineId) {
        setStore({ timelineId: null, itemId: null, bpm: 0, beats: [] });
      }
    }, [timelineId]);

    useEffect(() => {
      if (itemId && audioItems.some((item) => item.id === itemId)) return;
      setItemId(audioItems[0]?.id ?? "");
    }, [audioItems, itemId]);

    const selectedItemIds = selected
      .filter(
        (target): target is Extract<SelectionTarget, { kind: "item" }> =>
          target.kind === "item" && target.timelineId === timelineId,
      )
      .map((target) => target.itemId);
    const targetIds = [...new Set(selectedItemIds)];

    const currentBeats =
      beatState.timelineId === timelineId && beatState.itemId === itemId
        ? beatState.beats
        : [];

    async function runScan() {
      if (busy || !itemId) return;
      setBusy(true);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.beatSync.scanBeats({ timelineId, itemId });
        if (!res.ok) throw res.error;
        setStore({
          timelineId,
          itemId,
          bpm: res.value.bpm,
          beats: res.value.beats,
        });
        setStatus(
          `检测到 ${res.value.bpm} BPM，共 ${res.value.beats.length} 个拍点`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }

    async function runAlign(edge: "start" | "end") {
      if (aligning || !itemId || targetIds.length === 0) return;
      setAligning(edge);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.beatSync.alignItems({
          timelineId,
          referenceItemId: itemId,
          itemIds: targetIds,
          edge,
          maxShiftFrames: maxShift,
        });
        if (!res.ok) throw res.error;
        setStatus(
          `已对齐 ${res.value.updatedCount} 个片段（支持 Cmd+Z 撤销）`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setAligning(null);
      }
    }

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
        <div className="space-y-1">
          <h2 className="text-ui-body font-medium">{t("标题")}</h2>
          <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
        </div>

        <div className="border-divider bg-surface-overlay space-y-2.5 rounded-lg border p-2.5">
          <label className="text-text-secondary text-ui-caption block">
            {t("参考片段")}
            <select
              className="border-divider-strong bg-background text-text-primary rounded-control mt-1 h-7 w-full border px-2"
              disabled={busy}
              onChange={(e) => {
                setItemId(e.target.value);
                setStore({
                  timelineId: null,
                  itemId: null,
                  bpm: 0,
                  beats: [],
                });
                setStatus(null);
              }}
              value={itemId}
            >
              {audioItems.length === 0 ? (
                <option value="">当前时间线没有音频片段</option>
              ) : (
                audioItems.map((item, idx) => (
                  <option key={item.id} value={item.id}>
                    {snap.assets[item.assetId]?.name || `音频 ${idx + 1}`} ·{" "}
                    {Math.round(Number(item.durationFrames))} 帧
                  </option>
                ))
              )}
            </select>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={busy || !itemId}
              onClick={() => void runScan()}
              size="compact"
            >
              {busy ? t("分析中") : t("分析节拍")}
            </Button>
            {beatState.bpm > 0 && beatState.timelineId === timelineId && (
              <span className="text-text-secondary text-ui-caption tabular-nums">
                {beatState.bpm} BPM · {currentBeats.length} {t("拍点数量")}
              </span>
            )}
          </div>
        </div>

        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
          <div className="text-text-secondary text-ui-caption flex items-center justify-between gap-2">
            <span>
              {t("已选片段")}: {targetIds.length}
            </span>
            <label className="flex items-center gap-1.5">
              {t("最大偏移")}
              <select
                className="border-divider-strong bg-background text-text-primary rounded-control h-7 border px-2"
                disabled={aligning !== null}
                onChange={(e) => setMaxShift(Number(e.target.value))}
                value={maxShift}
              >
                {[6, 12, 24, 48, 90].map((n) => (
                  <option key={n} value={n}>
                    {n} {t("帧")}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-text-tertiary text-ui-caption">
            {targetIds.length === 0
              ? t("无选中")
              : "把选中片段的切点吸附到最近的拍点；建议同时选中链接的视频/音频片段一起对齐。"}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={
                aligning !== null ||
                !itemId ||
                currentBeats.length === 0 ||
                targetIds.length === 0
              }
              onClick={() => void runAlign("start")}
              size="compact"
              variant="secondary"
            >
              {t("对齐起点")}
            </Button>
            <Button
              disabled={
                aligning !== null ||
                !itemId ||
                currentBeats.length === 0 ||
                targetIds.length === 0
              }
              onClick={() => void runAlign("end")}
              size="compact"
              variant="outline"
            >
              {t("对齐终点")}
            </Button>
          </div>
        </div>

        {error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive text-ui-caption rounded-md border p-2">
            {error}
          </div>
        )}
        {status && !error && (
          <div className="border-divider bg-surface-overlay text-text-secondary text-ui-caption rounded-md border p-2">
            {status}
          </div>
        )}

        {currentBeats.length === 0 ? (
          <div className="text-text-tertiary text-ui-caption py-6 text-center">
            {t("未分析")}
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="text-text-secondary text-ui-caption">
              拍点列表（点击跳转播放头；橙色为小节重拍）
            </div>
            <div className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto">
              {currentBeats.map((beat, idx) => (
                <button
                  className={
                    beat.downbeat
                      ? "rounded-control border border-amber-500/60 bg-amber-500/10 px-2 py-1 text-[11px] tabular-nums text-amber-500"
                      : "rounded-control border border-divider bg-surface-overlay px-2 py-1 text-[11px] tabular-nums text-text-secondary"
                  }
                  key={`${beat.frame}-${idx}`}
                  onClick={() => void playback!.editor.seek(beat.frame)}
                  type="button"
                >
                  {beat.frame}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "beat-sync",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      BeatSyncPanel,
    ),
  );

  ctx.slots.inject("timeline.ruler.overlay", () =>
    ctx.slots.register(
      {
        id: "beat-sync-ruler",
        name: "timeline.ruler.overlay",
      },
      BeatRulerOverlay,
    ),
  );
}
