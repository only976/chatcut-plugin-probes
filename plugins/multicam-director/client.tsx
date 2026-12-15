import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PluginClientContext,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

export const inject = ["project", "slots", "playback", "locale", "remote"];

type Cut = { frame: number; trackId: string };
type AnyItem = MemoryProjectModel["timelines"][string]["items"][string];

function toFps(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function formatTime(frame: number, fps: number): string {
  const totalSec = Math.max(0, frame / fps);
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  const f = Math.floor(frame % Math.round(fps));
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(f).padStart(2, "0")}`;
}

function buildAngleModel(
  snapshot: Readonly<MemoryProjectModel>,
  timelineId: string,
  trackId: string,
): MemoryProjectModel | null {
  const base = snapshot.timelines[timelineId];
  if (!base) return null;
  const track = base.videoTracks.find((item) => item.id === trackId);
  if (!track || track.items.length === 0) return null;
  let model: MemoryProjectModel;
  try {
    model = structuredClone(snapshot) as MemoryProjectModel;
  } catch {
    return null;
  }
  const active = model.timelines[timelineId];
  if (!active) return null;
  const angleTrack = active.videoTracks.find((item) => item.id === trackId);
  if (!angleTrack) return null;
  const itemIds = angleTrack.items.filter((id) => Boolean(active.items[id]));
  if (itemIds.length === 0) return null;
  const items: Record<string, AnyItem> = {};
  for (const id of itemIds) {
    const item = active.items[id];
    if (item) items[id] = item;
  }
  const previewId = `multicam-preview:${timelineId}:${trackId}`;
  const previewTimeline = {
    ...active,
    id: previewId,
    items,
    videoTracks: [
      {
        ...angleTrack,
        id: `${previewId}:track`,
        items: itemIds,
      },
    ],
    audioTracks: [],
    audioEffects: [],
    audioTransitions: [],
    pixelEffects: [],
    pixelTransitions: [],
    captionTracks: [],
    captionSettings: { enabled: false },
    markers: [],
  };
  model.readOnly = true;
  model.timelines = {
    [previewId]: previewTimeline as MemoryProjectModel["timelines"][string],
  };
  model.state = {
    ...model.state,
    activeCaptionCardId: null,
    activeCaptionTrackId: null,
    selectedEffectIds: [],
    selectedGap: null,
    selectedItemIds: [],
    selectedTransitionId: null,
    timelineId: previewId,
    zone: null,
  };
  return model;
}

function activeTrackAt(
  cuts: Cut[],
  frame: number,
  fallback: string,
): string {
  let trackId = fallback;
  for (const cut of cuts) {
    if (cut.frame > frame) break;
    trackId = cut.trackId;
  }
  return trackId;
}

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !locale) return;

  const zh = {
    标题: "多机位手动导播台",
    副标题: "同屏预览多个机位，边播边按数字键实时切换，切点一键生成可继续精修的剪辑时间线。",
    空标题: "需要至少两个机位轨道",
    空说明:
      "把多机位素材放到不同的视频轨道上（例如机位 1、机位 2、机位 3），打开本面板就可以同屏导播切换。",
    步骤1: "摆放两个以上机位轨道",
    步骤2: "按 1-4 实时切换机位",
    步骤3: "生成切换剪辑继续精修",
    机位: "机位",
    当前: "当前",
    切换: "切换",
    播放: "播放",
    暂停: "暂停",
    回到开头: "回到开头",
    切点: "切点",
    无切点: "播放时按数字键 1-4 切换机位，切点会实时记录在这里。",
    撤销上一切点: "撤销上一切点",
    清空切点: "清空",
    生成剪辑: "生成切换剪辑",
    生成中: "生成中…",
    已生成: "已生成切换剪辑",
    已生成说明: "，已切换到新时间线，可直接继续精修或撤销。",
    快捷键: "空格 播放/暂停 · 1-4 切换机位 · Z 撤销上一切点",
    机位不足提示: "当前时间线只有 1 条带素材的视频轨道，添加其他机位后即可开始。",
    保存失败: "保存切点失败",
    加载失败: "加载切点失败",
    无可用机位: "没有可用机位",
  };
  locale.register("chatcut.multicam-director", { en: zh, zh });
  const t = locale.bind("chatcut.multicam-director");

  const Player = playback.Player;

  function MulticamPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);
    const timelineId = snap.state.timelineId;
    const timeline = snap.timelines[timelineId];
    const fps = toFps(snap.frameRate);

    const clock = useMemo(() => playback!.createClock(), [playback]);
    const [clockSnap, setClockSnap] = useState(() => clock.getSnapshot());
    useEffect(() => {
      const sync = () => {
        try {
          setClockSnap(clock.getSnapshot());
        } catch {
          // scope may be disposing
        }
      };
      sync();
      return clock.subscribe(sync);
    }, [clock]);

    const cameraTracks = useMemo(
      () =>
        timeline
          ? timeline.videoTracks
              .filter((track) => track.items.length > 0)
              .slice(0, 4)
          : [],
      [timeline],
    );

    const cameraModels = useMemo(() => {
      return cameraTracks.map((track) => ({
        track,
        model: buildAngleModel(snap, timelineId, track.id),
      }));
    }, [snap, timelineId, cameraTracks]);

    const [cuts, setCuts] = useState<Cut[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [generating, setGenerating] = useState(false);
    const [created, setCreated] = useState<string | null>(null);

    useEffect(() => {
      setLoaded(false);
      setError(null);
      setStatus(null);
      setGenerating(false);
      setCreated(null);
      setCuts([]);
      void remote.multicamDirector
        .loadCuts({ timelineId })
        .then((res) => {
          if (!res.ok) throw res.error;
          setCuts(res.value.cuts);
          setLoaded(true);
        })
        .catch((err) => {
          setLoaded(true);
          setError(
            `${t("加载失败")}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }, [timelineId]);

    const firstTrackId = cameraTracks[0]?.id ?? "";
    const frame = clockSnap.frame;
    const activeTrackId = activeTrackAt(cuts, frame, firstTrackId);
    const cameraIndexByTrack = new Map(
      cameraTracks.map((track, idx) => [track.id, idx]),
    );

    function persist(next: Cut[]) {
      setCuts(next);
      setError(null);
      void remote.multicamDirector
        .saveCuts({ timelineId, cuts: next })
        .then((res) => {
          if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
        });
    }

    function switchToCamera(index: number) {
      const target = cameraTracks[index];
      if (!target || !loaded) return;
      const atFrame = Math.max(0, Math.min(clockSnap.durationFrames, Math.round(clockSnap.frame)));
      const current = activeTrackAt(cuts, atFrame, firstTrackId);
      if (current === target.id) return;
      const next = cuts.filter((cut) => cut.frame !== atFrame);
      next.push({ frame: atFrame, trackId: target.id });
      next.sort((a, b) => a.frame - b.frame);
      persist(next);
      setStatus(
        `机位 ${index + 1} 切换 @ ${formatTime(atFrame, fps)}（第 ${atFrame} 帧）`,
      );
    }

    function undoLastCut() {
      if (cuts.length === 0) return;
      const next = cuts.slice(0, -1);
      persist(next);
      setStatus("已撤销上一个切点");
    }

    function clearCuts() {
      if (cuts.length === 0) return;
      persist([]);
      setStatus("已清空切点");
    }

    async function generateCut() {
      if (generating || cameraTracks.length < 2) return;
      setGenerating(true);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.multicamDirector.buildCutTimeline({
          timelineId,
          cameraTrackIds: cameraTracks.map((track) => track.id),
          cuts,
          name: "多机位切换",
        });
        if (!res.ok) throw res.error;
        setCreated(
          `已生成「${res.value.name}」· ${res.value.segmentCount} 个切换区间 / ${Math.round(res.value.totalFrames / fps)} 秒，已切换到新时间线，可直接继续精修或撤销。`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setGenerating(false);
      }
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
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.key === " ") {
          event.preventDefault();
          if (clockSnap.playing) void clock.pause();
          else void clock.play();
          return;
        }
        if (event.key.toLowerCase() === "z") {
          event.preventDefault();
          undoLastCut();
          return;
        }
        if (/^[1-9]$/.test(event.key)) {
          const index = Number(event.key) - 1;
          if (index < cameraTracks.length) {
            event.preventDefault();
            switchToCamera(index);
          }
        }
      }
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    });

    if (created) {
      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 items-center justify-center overflow-y-auto p-6">
          <div className="border-divider bg-surface-overlay w-full max-w-md space-y-3 rounded-xl border p-6 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/15 text-lg text-emerald-500">
              ✓
            </div>
            <h2 className="text-ui-title font-medium">{t("已生成")}</h2>
            <p className="text-text-secondary text-ui-caption leading-relaxed">
              {created}
            </p>
          </div>
        </div>
      );
    }

    if (cameraTracks.length < 2) {
      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 items-center justify-center overflow-y-auto p-6">
          <div className="border-divider bg-surface-overlay w-full max-w-md space-y-4 rounded-xl border p-6 text-center">
            <div className="bg-surface-elevated text-text-secondary mx-auto flex h-12 w-12 items-center justify-center rounded-full text-lg">
              ▦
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
            <div className="text-text-tertiary text-[11px]">
              {t("机位不足提示")}
            </div>
          </div>
        </div>
      );
    }

    const maxFrame = Math.max(1, clockSnap.durationFrames - 1);

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-2.5 overflow-hidden p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-ui-body font-medium">{t("标题")}</h2>
            <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              disabled={cuts.length === 0 || generating}
              onClick={undoLastCut}
              size="compact"
              variant="ghost"
            >
              {t("撤销上一切点")}
            </Button>
            <Button
              disabled={cuts.length === 0 || generating}
              onClick={clearCuts}
              size="compact"
              variant="ghost"
            >
              {t("清空切点")}
            </Button>
            <Button
              disabled={generating}
              onClick={() => void generateCut()}
              size="compact"
              variant="default"
            >
              {generating ? t("生成中") : t("生成剪辑")}
            </Button>
          </div>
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
          <Button
            onClick={() => {
              if (clockSnap.playing) void clock.pause();
              else void clock.play();
            }}
            size="compact"
            variant="outline"
          >
            {clockSnap.playing ? t("暂停") : t("播放")}
          </Button>
          <Button
            onClick={() => void clock.seek(0)}
            size="compact"
            variant="ghost"
          >
            {t("回到开头")}
          </Button>
          <span className="text-text-secondary text-ui-caption tabular-nums">
            {formatTime(frame, fps)} / {formatTime(maxFrame, fps)}
          </span>
          <input
            aria-label="播放位置"
            className="min-w-[100px] flex-1"
            max={maxFrame}
            min={0}
            onChange={(event) => void clock.seek(Number(event.target.value))}
            type="range"
            value={Math.min(maxFrame, Math.max(0, Math.round(frame)))}
          />
          <span className="text-text-tertiary text-[11px]">
            {t("快捷键")}
          </span>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto">
          {cameraModels.map(({ track, model }, idx) => {
            const isActive = track.id === activeTrackId;
            return (
              <div
                className={
                  isActive
                    ? "border-2 border-emerald-500 bg-black relative flex min-h-[140px] flex-col overflow-hidden rounded-lg"
                    : "border-divider bg-black relative flex min-h-[140px] flex-col overflow-hidden rounded-lg border"
                }
                key={track.id}
              >
                <div className="bg-surface-overlay/90 flex items-center justify-between gap-2 px-2 py-1 text-[11px]">
                  <span className="flex items-center gap-1.5 font-medium">
                    <span
                      className={
                        isActive
                          ? "rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] text-white"
                          : "bg-surface-elevated text-text-secondary rounded px-1.5 py-0.5 text-[10px]"
                      }
                    >
                      {idx + 1}
                    </span>
                    {track.name || `${t("机位")} ${idx + 1}`}
                    {isActive && (
                      <span className="text-emerald-500">· {t("当前")}</span>
                    )}
                  </span>
                  <button
                    className="border-divider-strong bg-background text-text-secondary hover:text-text-primary rounded border px-1.5 py-0.5 text-[10px]"
                    onClick={() => switchToCamera(idx)}
                    type="button"
                  >
                    {t("切换")} ({idx + 1})
                  </button>
                </div>
                <div className="min-h-0 flex-1">
                  {model ? (
                    <Player
                      className="h-full w-full"
                      clock={clock}
                      key={`${track.id}:${timelineId}`}
                      model={model}
                    />
                  ) : (
                    <div className="text-text-tertiary flex h-full items-center justify-center text-[11px]">
                      {t("无可用机位")}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-divider bg-surface-overlay flex max-h-28 shrink-0 flex-col overflow-hidden rounded-lg border">
          <div className="border-divider flex items-center justify-between border-b px-2.5 py-1.5 text-xs">
            <span className="font-medium">
              {t("切点")}{" "}
              <span className="text-text-tertiary tabular-nums">
                ({cuts.length})
              </span>
            </span>
          </div>
          {cuts.length === 0 ? (
            <div className="text-text-tertiary p-3 text-center text-[11px]">
              {t("无切点")}
            </div>
          ) : (
            <div className="min-h-0 flex-1 flex flex-wrap gap-1 overflow-y-auto p-1.5">
              {cuts.map((cut, idx) => (
                <button
                  className="border-divider bg-background hover:bg-surface-elevated flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] tabular-nums transition-colors"
                  key={`${cut.frame}-${cut.trackId}`}
                  onClick={() => void clock.seek(cut.frame)}
                  type="button"
                >
                  <span className="text-text-tertiary">{idx + 1}.</span>
                  <span>{formatTime(cut.frame, fps)}</span>
                  <span className="text-text-secondary">
                    机位 {(cameraIndexByTrack.get(cut.trackId) ?? 0) + 1}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "multicam-director",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      MulticamPanel,
    ),
  );
}
