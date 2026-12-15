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
  currentOffsetMs: number;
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
      "用音频包络互相关估算多机位/独立录音之间的对齐偏移；可手动改偏移帧数，确认后一次性移动片段（可撤销）。",
    参考片段: "参考片段（对齐基准）",
    分析偏移: "分析波形偏移",
    分析中: "分析中…",
    最大搜索: "最大搜索偏移",
    秒: "秒",
    应用对齐: "应用对齐到参考",
    应用中: "应用中…",
    未分析: "选好参考片段后点击「分析波形偏移」。",
    无片段: "当前时间线没有音频或带音频的视频片段。",
    结果偏移: "估算偏移",
    手动偏移帧: "采用偏移（帧）",
    置信度: "置信度",
    低置信: "置信度偏低，请试听确认",
    无偏移: "无需移动",
    已选: "将移动",
    定位: "定位",
    失败: "失败",
    应用成功: "已移动",
    个片段: "个片段（支持 Cmd+Z 撤销）",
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
          .sort(
            (a, b) => Number(a.startFrame) - Number(b.startFrame),
          )
      : [];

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
      setResults([]);
      setOverrides({});
      setSelected({});
      setStatus(null);
      setError(null);
    }, [timelineId]);

    useEffect(() => {
      if (referenceId && candidates.some((item) => item.id === referenceId)) {
        return;
      }
      setReferenceId(candidates[0]?.id ?? "");
    }, [candidates, referenceId]);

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
        setResults(res.value.results);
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
          `已分析 ${okCount} 个片段（包络步长 ${res.value.stepMs}ms，建议确认置信度后再应用）`,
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
          `已移动 ${res.value.updatedCount} 个片段${lift > 0 ? `（其中参考片段与所选片段整体后移 ${lift} 帧以避免越过第 0 帧）` : ""}（支持 Cmd+Z 撤销）`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setApplying(false);
      }
    }

    const validResults = results.filter((row) => !row.error);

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
                setReferenceId(e.target.value);
                setResults([]);
                setStatus(null);
              }}
              value={referenceId}
            >
              {candidates.length === 0 ? (
                <option value="">{t("无片段")}</option>
              ) : (
                candidates.map((item, idx) => (
                  <option key={item.id} value={item.id}>
                    {snap.assets[item.assetId]?.name || `片段 ${idx + 1}`} · 第{" "}
                    {Number(item.startFrame)} 帧 · {Number(item.durationFrames)}{" "}
                    帧
                  </option>
                ))
              )}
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
            <div className="text-text-tertiary text-ui-caption">
              参考：{referenceName}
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

        {results.length === 0 ? (
          <div className="text-text-tertiary text-ui-caption py-6 text-center">
            {t("未分析")}
          </div>
        ) : (
          <div className="space-y-2">
            {results.map((row) => {
              if (row.error) {
                return (
                  <div
                    className="border-divider bg-surface-overlay rounded-lg border p-2.5 text-ui-caption"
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
                  className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5"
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
                      <span className="truncate text-ui-body font-medium">
                        {row.name}
                      </span>
                    </label>
                    <span className="text-text-tertiary text-ui-caption shrink-0 tabular-nums">
                      第 {row.startFrame} 帧 · {row.durationFrames} 帧
                    </span>
                  </div>

                  <div className="text-text-secondary text-ui-caption flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <span>
                      {t("结果偏移")}: {row.shiftMs >= 0 ? "+" : ""}
                      {row.shiftMs} ms / {row.shiftFrames >= 0 ? "+" : ""}
                      {row.shiftFrames} 帧
                    </span>
                    <span className="flex items-center gap-2">
                      <span>
                        {t("置信度")} {Math.round(row.confidence * 100)}%
                      </span>
                      <span className="border-divider bg-background inline-block h-1.5 w-16 overflow-hidden rounded-full border">
                        <span
                          className={
                            row.confidence >= 0.5
                              ? "bg-success block h-full"
                              : "block h-full bg-amber-500"
                          }
                          style={{
                            width: `${Math.max(4, Math.round(row.confidence * 100))}%`,
                          }}
                        />
                      </span>
                    </span>
                  </div>

                  {row.confidence < 0.35 && (
                    <div className="text-ui-caption text-amber-500">
                      {t("低置信")}
                    </div>
                  )}
                  {row.startFrame + overrideNum < 0 && (
                    <div className="text-text-tertiary text-[11px]">
                      需要前移超过片段起点：应用时会连同参考片段整体右移{" "}
                      {Math.abs(row.startFrame + overrideNum)} 帧
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-text-secondary text-ui-caption flex items-center gap-1.5">
                      {t("手动偏移帧")}
                      <input
                        className="border-divider-strong bg-background text-text-primary rounded-control h-7 w-24 border px-2 tabular-nums"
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
                    <div className="flex items-center gap-1.5">
                      <span
                        className={
                          overrideNum === 0
                            ? "text-text-tertiary text-ui-caption"
                            : selected[row.itemId]
                              ? "text-success text-ui-caption"
                              : "text-text-tertiary text-ui-caption"
                        }
                      >
                        {overrideNum === 0
                          ? t("无偏移")
                          : selected[row.itemId]
                            ? t("已选")
                            : "未勾选"}
                      </span>
                      <Button
                        onClick={() =>
                          void playback!.editor.seek(
                            Math.max(0, row.startFrame + overrideNum),
                          )
                        }
                        size="compact"
                        variant="ghost"
                      >
                        {t("定位")}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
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
