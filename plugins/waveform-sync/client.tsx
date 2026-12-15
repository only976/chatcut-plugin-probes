import "@chatcut/plugin/remote";
import type { PluginClientContext } from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useState, useSyncExternalStore } from "react";

export const inject = ["project", "slots", "playback", "locale", "remote"];

type OffsetResult = {
  itemId: string;
  name: string;
  type: string;
  startFrame: number;
  durationFrames: number;
  shiftMs: number;
  shiftFrames: number;
  confidence: number;
  error?: string;
};

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !locale) return;

  const zh = {
    标题: "波形同步对齐",
    副标题:
      "自动选择最合适的参考片段并一键对齐所有带音频的片段；需要时再展开高级选项手动调整。",
    一键对齐: "一键自动对齐",
    对齐中: "分析并移动中…",
    空标题: "把需要同步的素材放到时间线",
    空说明:
      "至少需要两个带音频的片段（例如多机位视频 + 独立麦克风录音）。把它们放到不同轨道、起点大致对齐，再回来一键自动对齐。",
    步骤1: "放入两个以上带音频的片段",
    步骤2: "点击一键自动对齐",
    步骤3: "按需微调或 Cmd+Z 撤销",
    自动说明:
      "会自动选择波形起点最晚的片段作为参考，其余片段向后对齐到同一时间点；全程一次 Cmd+Z 可撤销。",
    参考片段: "自动参考",
    波形起点: "波形起点约",
    已对齐: "已对齐",
    个片段: "个片段（支持 Cmd+Z 撤销）",
    高级: "高级：手动选择参考片段 / 微调偏移",
    收起高级: "收起高级选项",
    手动参考: "手动选择参考片段（对齐基准）",
    最大搜索: "最大搜索偏移",
    秒: "秒",
    分析偏移: "分析波形偏移",
    分析中: "分析中…",
    应用对齐: "应用对齐到参考",
    应用中: "应用中…",
    未分析: "选好参考片段后点击「分析波形偏移」。",
    无片段: "当前时间线没有音频或带音频的视频片段。",
    结果偏移: "估算偏移",
    手动偏移帧: "采用偏移（帧）",
    置信度: "置信度",
    低置信: "置信度偏低，请试听确认",
    无偏移: "无需偏移",
    已选: "将移动",
    定位: "定位",
    应用成功: "已移动",
    失败: "失败",
    保存失败: "对齐失败",
  };
  locale.register("chatcut.waveform-sync", { en: zh, zh });
  const t = locale.bind("chatcut.waveform-sync");

  function WaveformSyncPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);

    const timelineId = snap.state.timelineId;
    const timeline = snap.timelines[timelineId];
    const candidates = timeline
      ? Object.values(timeline.items)
          .filter((item) => item.type === "audio" || item.type === "video")
          .sort((a, b) => Number(a.startFrame) - Number(b.startFrame))
      : [];

    const [advanced, setAdvanced] = useState(false);
    const [autoBusy, setAutoBusy] = useState(false);
    const [autoResults, setAutoResults] = useState<OffsetResult[]>([]);
    const [autoReference, setAutoReference] = useState<{
      name: string;
      onsetSec: number;
    } | null>(null);

    const [referenceId, setReferenceId] = useState("");
    const [maxShiftSeconds, setMaxShiftSeconds] = useState(30);
    const [results, setResults] = useState<OffsetResult[]>([]);
    const [referenceName, setReferenceName] = useState("");
    const [overrides, setOverrides] = useState<Record<string, string>>({});
    const [selected, setSelected] = useState<Record<string, boolean>>({});
    const [busy, setBusy] = useState(false);
    const [applying, setApplying] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);

    useEffect(() => {
      setAutoResults([]);
      setAutoReference(null);
      setResults([]);
      setOverrides({});
      setSelected({});
      setStatus(null);
      setError(null);
      setAdvanced(false);
    }, [timelineId]);

    useEffect(() => {
      if (referenceId && candidates.some((item) => item.id === referenceId)) {
        return;
      }
      setReferenceId(candidates[0]?.id ?? "");
    }, [candidates, referenceId]);

    async function runAutoAlign() {
      if (autoBusy) return;
      setAutoBusy(true);
      setError(null);
      setStatus(null);
      setAutoResults([]);
      setAutoReference(null);
      try {
        const res = await remote.waveformSync.autoAlign({ timelineId });
        if (!res.ok) throw res.error;
        setAutoReference({
          name: res.value.reference.name,
          onsetSec: res.value.reference.onsetSec,
        });
        setAutoResults(res.value.results as OffsetResult[]);
        setStatus(
          `已对齐 ${res.value.updatedCount} 个片段${res.value.liftFrames > 0 ? `（整体后移 ${res.value.liftFrames} 帧避开第 0 帧）` : ""}（支持 Cmd+Z 撤销）`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setAutoBusy(false);
      }
    }

    async function runAnalyze() {
      if (busy || !referenceId) return;
      setBusy(true);
      setError(null);
      setStatus(null);
      try {
        const res = await remote.waveformSync.scanOffsets({
          timelineId,
          referenceItemId: referenceId,
          maxShiftSeconds,
        });
        if (!res.ok) throw res.error;
        setReferenceName(res.value.reference.name);
        setResults(res.value.results as OffsetResult[]);
        const nextOverrides: Record<string, string> = {};
        const nextSelected: Record<string, boolean> = {};
        for (const row of res.value.results) {
          if (row.error) continue;
          nextOverrides[row.itemId] = String(row.shiftFrames);
          nextSelected[row.itemId] = row.shiftFrames !== 0;
        }
        setOverrides(nextOverrides);
        setSelected(nextSelected);
        const okCount = res.value.results.filter((r) => !r.error).length;
        setStatus(
          `已分析 ${okCount} 个片段（包络步长 ${res.value.stepMs}ms，确认后可应用）`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }

    async function runApply() {
      if (applying) return;
      setApplying(true);
      setError(null);
      setStatus(null);
      try {
        const shifts = results
          .filter(
            (row) =>
              !row.error &&
              selected[row.itemId] &&
              overrides[row.itemId] !== undefined,
          )
          .map((row) => ({
            itemId: row.itemId,
            shiftFrames: Number.parseInt(overrides[row.itemId] ?? "0", 10) || 0,
          }))
          .filter((row) => row.shiftFrames !== 0);
        if (shifts.length === 0) {
          setStatus("没有需要移动的片段");
          return;
        }
        const res = await remote.waveformSync.applyOffsets({
          timelineId,
          referenceItemId: referenceId,
          shifts,
        });
        if (!res.ok) throw res.error;
        const lift = res.value.liftFrames ?? 0;
        setStatus(
          `已移动 ${res.value.updatedCount} 个片段${lift > 0 ? `（参考片段与所选片段整体后移 ${lift} 帧）` : ""}（支持 Cmd+Z 撤销）`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setApplying(false);
      }
    }

    const validResults = results.filter((row) => !row.error);

    if (candidates.length < 2) {
      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 items-center justify-center overflow-y-auto p-6">
          <div className="border-divider bg-surface-overlay w-full max-w-md space-y-4 rounded-xl border p-6 text-center">
            <div className="bg-surface-elevated text-text-secondary mx-auto flex h-12 w-12 items-center justify-center rounded-full text-lg">
              ∿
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
          </div>
        </div>
      );
    }

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto p-3">
        <div className="space-y-0.5">
          <h2 className="text-ui-body font-medium">{t("标题")}</h2>
          <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
        </div>

        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-3">
          <p className="text-text-secondary text-ui-caption leading-relaxed">
            {t("自动说明")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={autoBusy}
              onClick={() => void runAutoAlign()}
              size="compact"
              variant="default"
            >
              {autoBusy ? t("对齐中") : t("一键对齐")}
            </Button>
            <span className="text-text-tertiary text-[11px]">
              共 {candidates.length} 个带音频片段
            </span>
          </div>
        </div>

        {error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive text-ui-caption rounded-md border px-2.5 py-1.5">
            {error}
          </div>
        )}
        {status && !error && (
          <div className="border-divider bg-surface-overlay text-text-secondary text-ui-caption rounded-md border px-2.5 py-1.5">
            {status}
          </div>
        )}

        {autoReference && (
          <div className="space-y-2">
            <div className="border-divider bg-surface-overlay text-text-secondary flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs">
              <span>
                {t("参考片段")}：{autoReference.name}
              </span>
              <span className="text-text-tertiary text-[11px] tabular-nums">
                {t("波形起点")} {autoReference.onsetSec.toFixed(2)}s
              </span>
            </div>
            <div className="space-y-1.5">
              {autoResults.map((row) => (
                <div
                  className="border-divider bg-surface-overlay rounded-lg border p-2.5 text-xs"
                  key={row.itemId}
                >
                  {row.error ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{row.name}</span>
                        <span className="text-destructive shrink-0 text-[11px]">无法对齐</span>
                      </div>
                      <div className="text-text-tertiary mt-1 text-[11px]">{row.error}</div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-medium">{row.name}</span>
                      <span className="text-text-secondary shrink-0 tabular-nums">
                        {row.shiftMs >= 0 ? "+" : ""}
                        {row.shiftMs} ms / {row.shiftFrames >= 0 ? "+" : ""}
                        {row.shiftFrames} 帧
                      </span>
                      <span className="text-text-tertiary flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums">
                        {t("置信度")} {Math.round(row.confidence * 100)}%
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-auto space-y-2 pt-1">
          <button
            className="text-text-tertiary hover:text-text-secondary text-[11px] underline-offset-2 hover:underline"
            onClick={() => setAdvanced((prev) => !prev)}
            type="button"
          >
            {advanced ? t("收起高级") : t("高级")}
          </button>

          {advanced && (
            <div className="border-divider bg-surface-overlay space-y-2.5 rounded-lg border p-2.5">
              <label className="text-text-secondary text-ui-caption block">
                {t("手动参考")}
                <select
                  className="border-divider-strong bg-background text-text-primary rounded-control mt-1 h-7 w-full border px-2"
                  disabled={busy}
                  onChange={(e) => {
                    setReferenceId(e.target.value);
                    setResults([]);
                    setStatus(null);
                  }}
                  value={referenceId}
                >
                  {candidates.map((item, idx) => (
                    <option key={item.id} value={item.id}>
                      {snap.assets[item.assetId]?.name || `片段 ${idx + 1}`} · 第{" "}
                      {Number(item.startFrame)} 帧 · {Number(item.durationFrames)} 帧
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-text-secondary text-ui-caption flex items-center gap-1.5">
                  {t("最大搜索")}
                  <select
                    className="border-divider-strong bg-background text-text-primary rounded-control h-7 border px-2"
                    disabled={busy}
                    onChange={(e) => setMaxShiftSeconds(Number(e.target.value))}
                    value={maxShiftSeconds}
                  >
                    {[10, 30, 60, 120].map((n) => (
                      <option key={n} value={n}>
                        ±{n} {t("秒")}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  disabled={busy || !referenceId}
                  onClick={() => void runAnalyze()}
                  size="compact"
                  variant="outline"
                >
                  {busy ? t("分析中") : t("分析偏移")}
                </Button>
                <Button
                  disabled={applying || validResults.length === 0}
                  onClick={() => void runApply()}
                  size="compact"
                  variant="secondary"
                >
                  {applying ? t("应用中") : t("应用对齐")}
                </Button>
              </div>
              {referenceName && (
                <div className="text-text-tertiary text-[11px]">
                  参考：{referenceName}
                </div>
              )}
              {results.length === 0 ? (
                <div className="text-text-tertiary text-ui-caption py-3 text-center">
                  {t("未分析")}
                </div>
              ) : (
                <div className="space-y-2">
                  {results.map((row) => {
                    if (row.error) {
                      return (
                        <div
                          className="border-divider bg-background rounded-md border p-2 text-[11px]"
                          key={row.itemId}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium">{row.name}</span>
                            <span className="text-destructive shrink-0">无法对齐</span>
                          </div>
                          <div className="text-text-tertiary mt-1">{row.error}</div>
                        </div>
                      );
                    }
                    const override = overrides[row.itemId] ?? String(row.shiftFrames);
                    const overrideNum = Number.parseInt(override, 10) || 0;
                    return (
                      <div
                        className="border-divider bg-background space-y-2 rounded-md border p-2 text-xs"
                        key={row.itemId}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex min-w-0 items-center gap-2">
                            <input
                              checked={Boolean(selected[row.itemId])}
                              disabled={overrideNum === 0}
                              onChange={(e) =>
                                setSelected((prev) => ({
                                  ...prev,
                                  [row.itemId]: e.target.checked,
                                }))
                              }
                              type="checkbox"
                            />
                            <span className="truncate font-medium">{row.name}</span>
                          </label>
                          <span className="text-text-tertiary shrink-0 text-[11px] tabular-nums">
                            第 {row.startFrame} 帧
                          </span>
                        </div>
                        <div className="text-text-secondary flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                          <span>
                            {row.shiftMs >= 0 ? "+" : ""}
                            {row.shiftMs} ms / {row.shiftFrames >= 0 ? "+" : ""}
                            {row.shiftFrames} 帧
                          </span>
                          <span className="text-text-tertiary">
                            {t("置信度")} {Math.round(row.confidence * 100)}%
                          </span>
                        </div>
                        {row.startFrame + overrideNum < 0 && (
                          <div className="text-text-tertiary text-[11px]">
                            需要前移超过片段起点：应用时会连同参考片段整体右移{" "}
                            {Math.abs(row.startFrame + overrideNum)} 帧
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-text-secondary text-[11px] flex items-center gap-1.5">
                            {t("手动偏移帧")}
                            <input
                              className="border-divider-strong bg-background text-text-primary rounded-control h-7 w-20 border px-2 tabular-nums"
                              onChange={(e) => {
                                const value = e.target.value;
                                setOverrides((prev) => ({
                                  ...prev,
                                  [row.itemId]: value,
                                }));
                                const parsed = Number.parseInt(value, 10) || 0;
                                setSelected((prev) => ({
                                  ...prev,
                                  [row.itemId]: parsed !== 0,
                                }));
                              }}
                              type="number"
                              value={override}
                            />
                          </label>
                          <span className="text-text-tertiary text-[11px]">
                            {overrideNum === 0
                              ? t("无偏移")
                              : selected[row.itemId]
                                ? t("已选")
                                : "未勾选"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "waveform-sync",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      WaveformSyncPanel,
    ),
  );
}
