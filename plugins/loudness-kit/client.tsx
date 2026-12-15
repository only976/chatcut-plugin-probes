import "@chatcut/plugin/remote";
import type {
  PluginClientContext,
  TimelineRulerOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useState, useSyncExternalStore } from "react";

export const inject = [
  "project",
  "slots",
  "playback",
  "fileActions",
  "locale",
  "remote",
];

type LoudnessWarning = {
  startSec: number;
  endSec: number;
  kind: "high" | "low";
  peakLufs: number;
};

type LoudnessResult = {
  timelineId: string;
  timelineName: string;
  fps: number;
  durationFrames: number;
  durationSec: number;
  sampleRate: number;
  channels: number;
  integratedLufs: number;
  truePeakDb: number;
  targetLufs: number;
  truePeakLimitDb: number;
  integratedDeltaDb: number;
  integratedOk: boolean;
  truePeakOk: boolean;
  shortTermMaxLufs: number;
  shortTermMinLufs: number;
  recommendedGainDb: number;
  shortTerm: { timeSec: number; lufs: number }[];
  warnings: LoudnessWarning[];
};

type PresetKey = "youtube" | "podcast" | "broadcast" | "custom";

const PRESETS: Record<
  PresetKey,
  { label: string; lufs: number; peak: number }
> = {
  youtube: { label: "YouTube / 通用视频 (-14 LUFS)", lufs: -14, peak: -1 },
  podcast: { label: "播客 / Spotify (-16 LUFS)", lufs: -16, peak: -1 },
  broadcast: { label: "广播 EBU R128 (-23 LUFS)", lufs: -23, peak: -1 },
  custom: { label: "自定义标准", lufs: -14, peak: -1 },
};

export function apply(ctx: PluginClientContext) {
  const { fileActions, locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !fileActions || !locale) return;

  const zh = {
    标题: "响度合规台",
    副标题:
      "按目标平台测量整条混音的 BS.1770 综合响度、近似真峰值和短时波动；标出越限区间，一键应用推荐增益并导出报告。",
    标准: "交付标准",
    目标响度: "目标响度",
    峰值上限: "真峰值上限",
    测量: "测量响度",
    测量中: "分块测量中…",
    未测量: "选择平台标准后点击「测量响度」。",
    综合响度: "综合响度",
    真峰值: "真峰值(≈)",
    推荐修正: "推荐增益修正",
    应用修正: "应用到全部音频片段",
    应用中: "应用中…",
    导出报告: "导出测量报告",
    响度达标: "响度达标",
    响度偏高: "响度偏高",
    响度偏低: "响度偏低",
    峰值达标: "峰值达标",
    峰值超限: "峰值超限",
    短时波动: "短时响度 (3s)",
    越限区间: "越限区间（点击定位）",
    偏高: "偏高",
    偏低: "偏低",
    无越限: "未发现明显短时响度越限。",
    应用成功: "已应用",
    个音频片段: "个音频片段（支持 Cmd+Z 撤销，建议重新测量验证）",
    报告已保存: "报告已保存",
    取消保存: "已取消保存",
    失败: "失败",
  };
  locale.register("chatcut.loudness-kit", { en: zh, zh });
  const t = locale.bind("chatcut.loudness-kit");

  let overlayWarnings: LoudnessWarning[] = [];
  let overlayTimelineId: string | null = null;
  let overlayFps = 30;
  const overlayListeners = new Set<() => void>();
  const subscribeOverlay = (fn: () => void) => {
    overlayListeners.add(fn);
    return () => {
      overlayListeners.delete(fn);
    };
  };
  const setOverlay = (
    timelineId: string | null,
    warnings: LoudnessWarning[],
    fps = 30,
  ) => {
    overlayTimelineId = timelineId;
    overlayWarnings = warnings;
    overlayFps = fps;
    for (const fn of overlayListeners) fn();
  };

  function LoudnessRulerOverlay(props: TimelineRulerOverlayProps) {
    const state = useSyncExternalStore(subscribeOverlay, () => ({
      timelineId: overlayTimelineId,
      warnings: overlayWarnings,
      fps: overlayFps,
    }));
    if (state.timelineId !== props.timelineId || !state.warnings.length) {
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
        {state.warnings.map((warn, idx) => {
          const x1 = props.frameToX(Math.round(warn.startSec * state.fps));
          const x2 = props.frameToX(Math.max(1, Math.round(warn.endSec * state.fps)));
          if (x2 < 0 || x1 > props.width) return null;
          return (
            <div
              key={`${warn.startSec}-${warn.endSec}-${idx}`}
              style={{
                position: "absolute",
                left: Math.max(0, x1),
                width: Math.max(2, Math.min(props.width, x2) - Math.max(0, x1)),
                top: 0,
                bottom: 0,
                backgroundColor:
                  warn.kind === "high"
                    ? "rgba(239, 68, 68, 0.55)"
                    : "rgba(59, 130, 246, 0.5)",
              }}
            />
          );
        })}
      </div>
    );
  }

  function LoudnessPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);

    const timelineId = snap.state.timelineId;
    const timeline = snap.timelines[timelineId];

    const [preset, setPreset] = useState<PresetKey>("youtube");
    const [targetLufs, setTargetLufs] = useState<number>(-14);
    const [truePeakDb, setTruePeakDb] = useState<number>(-1);
    const [result, setResult] = useState<LoudnessResult | null>(null);
    const [busy, setBusy] = useState(false);
    const [applying, setApplying] = useState(false);
    const [savingReport, setSavingReport] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);

    useEffect(() => {
      setResult(null);
      setOverlay(null, []);
      setStatus(null);
      setError(null);
    }, [timelineId]);

    function handlePreset(next: PresetKey) {
      setPreset(next);
      if (next !== "custom") {
        setTargetLufs(PRESETS[next].lufs);
        setTruePeakDb(PRESETS[next].peak);
      }
    }

    async function runMeasure() {
      if (busy) return;
      setBusy(true);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.loudnessKit.measureLoudness({
          timelineId,
          targetLufs,
          truePeakDb,
        });
        if (!res.ok) throw res.error;
        setResult(res.value);
        setOverlay(timelineId, res.value.warnings, res.value.fps);
        setStatus(
          `测量完成：${res.value.durationSec}s 混音 · ${res.value.sampleRate}Hz / ${res.value.channels}ch`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }

    async function runApplyGain() {
      if (applying || !result) return;
      setApplying(true);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.loudnessKit.applyGainCorrection({
          timelineId,
          gainDb: result.recommendedGainDb,
        });
        if (!res.ok) throw res.error;
        setStatus(
          `已应用 ${res.value.appliedGainDb >= 0 ? "+" : ""}${res.value.appliedGainDb} dB 到 ${res.value.updatedCount} 个音频片段（支持 Cmd+Z 撤销，建议重新测量验证）`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setApplying(false);
      }
    }

    async function exportReport() {
      if (savingReport || !result) return;
      setSavingReport(true);
      setError(null);
      try {
        const lines = [
          `# 响度测量报告`,
          ``,
          `- 时间线：${result.timelineName}`,
          `- 时长：${result.durationSec}s（${result.durationFrames} 帧 @ ${result.fps}fps）`,
          `- 标准：目标 ${result.targetLufs} LUFS，真峰值上限 ${result.truePeakLimitDb} dBTP`,
          `- 综合响度（BS.1770）：${result.integratedLufs} LUFS（相对目标 ${result.integratedDeltaDb >= 0 ? "+" : ""}${result.integratedDeltaDb} dB，${result.integratedOk ? "达标" : "未达标"}）`,
          `- 近似真峰值：${result.truePeakDb} dBTP（${result.truePeakOk ? "达标" : "超限"}）`,
          `- 短时响度范围：${result.shortTermMinLufs} ~ ${result.shortTermMaxLufs} LUFS`,
          `- 推荐增益修正：${result.recommendedGainDb >= 0 ? "+" : ""}${result.recommendedGainDb} dB`,
          ``,
          `## 越限区间`,
          ...(result.warnings.length === 0
            ? ["无"]
            : result.warnings.map(
                (w) =>
                  `- ${w.startSec}s - ${w.endSec}s ${w.kind === "high" ? "偏高" : "偏低"}（峰值 ${w.peakLufs} LUFS）`,
              )),
          ``,
          `> 近似真峰值由 4x Catmull-Rom 过采样估算，不替代专业硬件/认证表计。`,
          ``,
          `生成时间：${new Date().toISOString()}`,
        ];
        const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
        const saved = await fileActions!.save(
          {
            name: `loudness-${result.timelineName.replace(/[^\w\u4e00-\u9fa5-]+/g, "_")}.md`,
            mediaType: "text/markdown",
            read: async () => blob,
          },
          "saveAs",
        );
        if (saved.status === "saved") {
          setStatus(`报告已保存：${saved.path}`);
        } else if (saved.status === "cancelled") {
          setStatus("已取消保存");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setSavingReport(false);
      }
    }

    const loudnessBadge = result
      ? result.integratedOk
        ? { text: t("响度达标"), cls: "text-success" }
        : result.integratedDeltaDb > 0
          ? { text: t("响度偏高"), cls: "text-amber-500" }
          : { text: t("响度偏低"), cls: "text-amber-500" }
      : null;
    const peakBadge = result
      ? result.truePeakOk
        ? { text: t("峰值达标"), cls: "text-success" }
        : { text: t("峰值超限"), cls: "text-destructive" }
      : null;
    const chartMin = (result?.targetLufs ?? -14) - 18;
    const chartMax = (result?.targetLufs ?? -14) + 6;
    const chartRange = Math.max(1, chartMax - chartMin);

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
        <div className="space-y-1">
          <h2 className="text-ui-body font-medium">{t("标题")}</h2>
          <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
        </div>

        <div className="border-divider bg-surface-overlay space-y-2.5 rounded-lg border p-2.5">
          <label className="text-text-secondary text-ui-caption block">
            {t("标准")}
            <select
              className="border-divider-strong bg-background text-text-primary rounded-control mt-1 h-7 w-full border px-2"
              disabled={busy}
              onChange={(e) => handlePreset(e.target.value as PresetKey)}
              value={preset}
            >
              {(Object.keys(PRESETS) as PresetKey[]).map((key) => (
                <option key={key} value={key}>
                  {PRESETS[key].label}
                </option>
              ))}
            </select>
          </label>
          <div className="text-text-secondary text-ui-caption flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5">
              {t("目标响度")}
              <input
                className="border-divider-strong bg-background text-text-primary rounded-control h-7 w-20 border px-2 tabular-nums"
                disabled={busy}
                max={-5}
                min={-36}
                onChange={(e) => {
                  setTargetLufs(Number(e.target.value));
                  setPreset("custom");
                }}
                step={0.5}
                type="number"
                value={targetLufs}
              />
              LUFS
            </label>
            <label className="flex items-center gap-1.5">
              {t("峰值上限")}
              <input
                className="border-divider-strong bg-background text-text-primary rounded-control h-7 w-20 border px-2 tabular-nums"
                disabled={busy}
                max={0}
                min={-6}
                onChange={(e) => {
                  setTruePeakDb(Number(e.target.value));
                  setPreset("custom");
                }}
                step={0.1}
                type="number"
                value={truePeakDb}
              />
              dBTP
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={busy}
              onClick={() => void runMeasure()}
              size="compact"
            >
              {busy ? t("测量中") : t("测量")}
            </Button>
            {result && (
              <Button
                disabled={applying || result.recommendedGainDb === 0}
                onClick={() => void runApplyGain()}
                size="compact"
                variant="secondary"
              >
                {applying ? t("应用中") : t("应用修正")}
              </Button>
            )}
            {result && (
              <Button
                disabled={savingReport}
                onClick={() => void exportReport()}
                size="compact"
                variant="outline"
              >
                {t("导出报告")}
              </Button>
            )}
          </div>
          {timeline && (
            <div className="text-text-tertiary text-ui-caption">
              当前时间线：{timeline.name || timelineId}
            </div>
          )}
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

        {!result ? (
          <div className="text-text-tertiary text-ui-caption py-6 text-center">
            {t("未测量")}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="border-divider bg-surface-overlay rounded-lg border p-2.5">
                <div className="text-text-tertiary text-ui-caption">
                  {t("综合响度")}
                </div>
                <div className="text-ui-title font-semibold tabular-nums">
                  {result.integratedLufs}
                  <span className="text-text-tertiary text-ui-caption font-normal">
                    {" "}
                    LUFS
                  </span>
                </div>
                <div
                  className={`text-ui-caption mt-1 ${loudnessBadge?.cls ?? ""}`}
                >
                  {loudnessBadge?.text} · 目标 {result.targetLufs} (
                  {result.integratedDeltaDb >= 0 ? "+" : ""}
                  {result.integratedDeltaDb} dB)
                </div>
              </div>
              <div className="border-divider bg-surface-overlay rounded-lg border p-2.5">
                <div className="text-text-tertiary text-ui-caption">
                  {t("真峰值")}
                </div>
                <div className="text-ui-title font-semibold tabular-nums">
                  {result.truePeakDb}
                  <span className="text-text-tertiary text-ui-caption font-normal">
                    {" "}
                    dBTP
                  </span>
                </div>
                <div
                  className={`text-ui-caption mt-1 ${peakBadge?.cls ?? ""}`}
                >
                  {peakBadge?.text} · 上限 {result.truePeakLimitDb}
                </div>
              </div>
              <div className="border-divider bg-surface-overlay rounded-lg border p-2.5">
                <div className="text-text-tertiary text-ui-caption">
                  {t("推荐修正")}
                </div>
                <div className="text-ui-title font-semibold tabular-nums">
                  {result.recommendedGainDb >= 0 ? "+" : ""}
                  {result.recommendedGainDb}
                  <span className="text-text-tertiary text-ui-caption font-normal">
                    {" "}
                    dB
                  </span>
                </div>
                <div className="text-text-tertiary text-ui-caption mt-1 tabular-nums">
                  短时 {result.shortTermMinLufs} ~ {result.shortTermMaxLufs} LUFS
                </div>
              </div>
            </div>

            <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
              <div className="text-text-secondary text-ui-caption flex items-center justify-between">
                <span>{t("短时波动")}</span>
                <span className="text-text-tertiary tabular-nums">
                  {result.durationSec}s
                </span>
              </div>
              {result.shortTerm.length === 0 ? (
                <div className="text-text-tertiary text-ui-caption py-4 text-center">
                  时间线不足 3 秒，无短时响度曲线
                </div>
              ) : (
                <div className="relative">
                  <div
                    className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-amber-500/60"
                    style={{
                      bottom: `${Math.max(0, Math.min(100, ((result.targetLufs - chartMin) / chartRange) * 100))}%`,
                    }}
                  />
                  <div className="flex h-24 items-end gap-[2px] overflow-x-auto">
                    {result.shortTerm.map((point, idx) => {
                      const ratio = Math.max(
                        0,
                        Math.min(1, (point.lufs - chartMin) / chartRange),
                      );
                      const kind =
                        point.lufs > result.targetLufs + 1.5
                          ? "high"
                          : point.lufs < result.targetLufs - 2.5
                            ? "low"
                            : "ok";
                      return (
                        <button
                          className={
                            kind === "high"
                              ? "min-w-[5px] shrink-0 rounded-t-sm bg-destructive/70"
                              : kind === "low"
                                ? "min-w-[5px] shrink-0 rounded-t-sm bg-blue-500/70"
                                : "min-w-[5px] shrink-0 rounded-t-sm bg-emerald-500/70"
                          }
                          key={`${point.timeSec}-${idx}`}
                          onClick={() =>
                            void playback!.editor.seek(
                              Math.round(point.timeSec * result.fps),
                            )
                          }
                          style={{ height: `${Math.max(4, ratio * 100)}%` }}
                          title={`${point.timeSec}s · ${point.lufs} LUFS`}
                          type="button"
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-text-secondary text-ui-caption">
                {t("越限区间")}
              </div>
              {result.warnings.length === 0 ? (
                <div className="text-text-tertiary text-ui-caption">
                  {t("无越限")}
                </div>
              ) : (
                <div className="space-y-1">
                  {result.warnings.map((warn, idx) => (
                    <button
                      className="border-divider bg-surface-overlay hover:bg-surface-hover flex w-full items-center justify-between gap-2 rounded-md border p-2 text-left text-ui-caption transition-colors"
                      key={`${warn.startSec}-${warn.endSec}-${idx}`}
                      onClick={() =>
                        void playback!.editor.seek(
                          Math.round(warn.startSec * result.fps),
                        )
                      }
                      type="button"
                    >
                      <span className="tabular-nums">
                        {warn.startSec}s – {warn.endSec}s
                      </span>
                      <span
                        className={
                          warn.kind === "high"
                            ? "text-destructive tabular-nums"
                            : "text-blue-500 tabular-nums"
                        }
                      >
                        {warn.kind === "high" ? t("偏高") : t("偏低")}{" "}
                        {warn.peakLufs} LUFS
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "loudness-kit",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      LoudnessPanel,
    ),
  );

  ctx.slots.inject("timeline.ruler.overlay", () =>
    ctx.slots.register(
      {
        id: "loudness-kit-ruler",
        name: "timeline.ruler.overlay",
      },
      LoudnessRulerOverlay,
    ),
  );
}
