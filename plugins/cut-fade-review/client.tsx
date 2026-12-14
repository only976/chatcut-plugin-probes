import "@chatcut/plugin/remote";
import type {
  PluginClientContext,
  TimelineItemOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useState, useSyncExternalStore } from "react";

export const inject = ["project", "slots", "playback", "locale", "remote"];

type CutAuditItem = {
  itemId: string;
  assetId: string;
  assetName: string;
  trackName: string;
  startFrame: number;
  durationFrames: number;
  fadeInFrames: number;
  fadeOutFrames: number;
  startEdgePeak: number;
  endEdgePeak: number;
  needsFadeIn: boolean;
  needsFadeOut: boolean;
  error?: string;
};

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !locale) return;

  locale.register("chatcut.cut-fade-review", {
    en: {
      标题: "Cut Pop Reviewer",
      副标题: "Scan audio cut edges for non-zero clicks and apply short fades.",
      扫描切口: "Scan cuts",
      扫描中: "Scanning...",
      应用淡入淡出: "Apply fades",
      全部加短淡入淡出: "Fade all",
      修复风险切口: "Fix risky cuts",
      清除淡入淡出: "Clear fades",
      淡入淡出帧数: "Fade frames",
      无音频片段: "No audio clips on the active timeline.",
      尚未扫描: "Click Scan cuts to inspect audio clip edges.",
      风险切口: "Pop risk",
      已保护: "Protected",
      读取失败: "Read error",
      入点: "In",
      出点: "Out",
      修复: "Fix",
    },
    zh: {
      标题: "切口爆音审核",
      副标题: "检测时间线音频片段入/出点电平跳变，批量加短淡入淡出防爆音。",
      扫描切口: "扫描切口",
      扫描中: "扫描中…",
      应用淡入淡出: "应用淡入淡出",
      全部加短淡入淡出: "全部加淡入淡出",
      修复风险切口: "一键修复风险",
      清除淡入淡出: "清除淡入淡出",
      淡入淡出帧数: "淡变帧数",
      无音频片段: "当前时间线没有音频片段。",
      尚未扫描: "点击「扫描切口」读取各音频片段首尾 10ms 波形峰值。",
      风险切口: "有爆音风险",
      已保护: "已有淡变/安全",
      读取失败: "读取失败",
      入点: "定位入点",
      出点: "定位出点",
      修复: "修复",
    },
  });
  const t = locale.bind("chatcut.cut-fade-review");

  const listeners = new Set<() => void>();
  let auditById = new Map<string, CutAuditItem>();
  let scannedTimelineId: string | null = null;
  const subscribeAudit = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  const setAudit = (timelineId: string | null, items: CutAuditItem[]) => {
    scannedTimelineId = timelineId;
    auditById = new Map(items.map((item) => [item.itemId, item]));
    for (const fn of listeners) fn();
  };

  function CutFadePanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    );
    const auditMap = useSyncExternalStore(subscribeAudit, () => auditById);
    const [fadeFrames, setFadeFrames] = useState<number>(2);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [statusNote, setStatusNote] = useState<string | null>(null);

    const timelineId = snap.state.timelineId;
    const timeline = snap.timelines[timelineId];
    const audioItems = timeline
      ? Object.values(timeline.items)
          .filter((item) => item.type === "audio")
          .sort((a, b) => Number(a.startFrame) - Number(b.startFrame))
      : [];

    useEffect(() => {
      if (scannedTimelineId && scannedTimelineId !== timelineId) {
        setAudit(null, []);
      }
    }, [timelineId]);

    const scannedItems =
      scannedTimelineId === timelineId
        ? audioItems
            .map((item) => auditMap.get(item.id))
            .filter((x): x is CutAuditItem => Boolean(x))
        : [];
    const riskyItems = scannedItems.filter(
      (item) => item.needsFadeIn || item.needsFadeOut,
    );

    async function runScan() {
      if (busy) return;
      setBusy(true);
      setError(null);
      setStatusNote(null);
      try {
        const res = await remote.cutFadeReview.scan({
          timelineId,
          peakThreshold: 0.05,
        });
        if (!res.ok) throw res.error;
        setAudit(res.value.timelineId, res.value.items);
        const risks = res.value.items.filter(
          (x) => x.needsFadeIn || x.needsFadeOut,
        ).length;
        setStatusNote(
          `已扫描 ${res.value.items.length} 段音频，发现 ${risks} 段存在切口跳变风险`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }

    async function runApply(
      mode: "risk-only" | "all" | "clear",
      targetIds?: string[],
    ) {
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        const ids = targetIds ?? audioItems.map((item) => item.id);
        const riskMap: Record<string, { in: boolean; out: boolean }> = {};
        for (const item of scannedItems) {
          riskMap[item.itemId] = {
            in: item.needsFadeIn,
            out: item.needsFadeOut,
          };
        }
        const res = await remote.cutFadeReview.applyFades({
          timelineId,
          itemIds: ids,
          fadeFrames: mode === "clear" ? 0 : fadeFrames,
          mode,
          riskMap,
        });
        if (!res.ok) throw res.error;
        setStatusNote(`已更新 ${res.value.updatedCount} 段音频（支持 Cmd+Z 撤销）`);
        const refreshed = await remote.cutFadeReview.scan({
          timelineId,
          peakThreshold: 0.05,
        });
        if (refreshed.ok) {
          setAudit(refreshed.value.timelineId, refreshed.value.items);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
        <div className="space-y-1">
          <h2 className="text-ui-body font-medium">{t("标题")}</h2>
          <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
        </div>

        <div className="border-divider bg-surface-overlay flex flex-wrap items-center gap-2 rounded-lg border p-2.5">
          <Button
            disabled={busy || audioItems.length === 0}
            onClick={() => void runScan()}
            size="compact"
          >
            {busy ? t("扫描中") : t("扫描切口")}
          </Button>
          <label className="text-text-secondary text-ui-caption flex items-center gap-1.5">
            {t("淡入淡出帧数")}
            <select
              className="border-divider-strong bg-background text-text-primary rounded-control h-7 border px-2"
              disabled={busy}
              onChange={(e) => setFadeFrames(Number(e.target.value))}
              value={fadeFrames}
            >
              {[1, 2, 3, 5].map((n) => (
                <option key={n} value={n}>
                  {n} f
                </option>
              ))}
            </select>
          </label>
          <Button
            disabled={busy || riskyItems.length === 0}
            onClick={() =>
              void runApply(
                "risk-only",
                riskyItems.map((x) => x.itemId),
              )
            }
            size="compact"
            variant="secondary"
          >
            {t("修复风险切口")}
          </Button>
          <Button
            disabled={busy || audioItems.length === 0}
            onClick={() => void runApply("all")}
            size="compact"
            variant="outline"
          >
            {t("全部加短淡入淡出")}
          </Button>
          <Button
            disabled={busy || audioItems.length === 0}
            onClick={() => void runApply("clear")}
            size="compact"
            variant="ghost"
          >
            {t("清除淡入淡出")}
          </Button>
        </div>

        {error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive text-ui-caption rounded-md border p-2">
            {error}
          </div>
        )}
        {statusNote && !error && (
          <div className="border-divider bg-surface-overlay text-text-secondary text-ui-caption rounded-md border p-2">
            {statusNote}
          </div>
        )}

        {audioItems.length === 0 ? (
          <div className="text-text-tertiary text-ui-label py-8 text-center">
            {t("无音频片段")}
          </div>
        ) : scannedItems.length === 0 ? (
          <div className="text-text-tertiary text-ui-label py-8 text-center">
            {t("尚未扫描")}
          </div>
        ) : (
          <div className="space-y-2">
            {scannedItems.map((item) => {
              const risky = item.needsFadeIn || item.needsFadeOut;
              return (
                <div
                  className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5"
                  key={item.itemId}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-ui-body truncate font-medium">
                        {item.assetName}
                      </div>
                      <div className="text-text-tertiary text-ui-caption tabular-nums">
                        {item.trackName} · @{item.startFrame}f (
                        {item.durationFrames}f) · fade {item.fadeInFrames}f /{" "}
                        {item.fadeOutFrames}f
                      </div>
                    </div>
                    <span
                      className={
                        item.error
                          ? "text-destructive text-ui-caption shrink-0"
                          : risky
                            ? "text-amber-500 text-ui-caption shrink-0 font-medium"
                            : "text-success text-ui-caption shrink-0"
                      }
                    >
                      {item.error
                        ? t("读取失败")
                        : risky
                          ? t("风险切口")
                          : t("已保护")}
                    </span>
                  </div>

                  <div className="text-text-secondary text-ui-caption flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <span>
                      入点峰值 {item.startEdgePeak.toFixed(3)}
                      {item.needsFadeIn ? " !" : ""} · 出点峰值{" "}
                      {item.endEdgePeak.toFixed(3)}
                      {item.needsFadeOut ? " !" : ""}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        onClick={() =>
                          void playback!.editor.seek(item.startFrame)
                        }
                        size="compact"
                        variant="ghost"
                      >
                        {t("入点")}
                      </Button>
                      <Button
                        onClick={() =>
                          void playback!.editor.seek(
                            Math.max(
                              item.startFrame,
                              item.startFrame + item.durationFrames - 1,
                            ),
                          )
                        }
                        size="compact"
                        variant="ghost"
                      >
                        {t("出点")}
                      </Button>
                      {risky && (
                        <Button
                          disabled={busy}
                          onClick={() =>
                            void runApply("risk-only", [item.itemId])
                          }
                          size="compact"
                          variant="secondary"
                        >
                          {t("修复")}
                        </Button>
                      )}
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

  function ItemEdgeOverlay(props: TimelineItemOverlayProps) {
    const auditMap = useSyncExternalStore(subscribeAudit, () => auditById);
    const info = auditMap.get(props.itemId);
    if (!info || (!info.needsFadeIn && !info.needsFadeOut)) return null;

    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          display: "flex",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            width: 3,
            height: "100%",
            backgroundColor: info.needsFadeIn ? "#f59e0b" : "transparent",
          }}
        />
        <div
          style={{
            width: 3,
            height: "100%",
            backgroundColor: info.needsFadeOut ? "#f59e0b" : "transparent",
          }}
        />
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "cut-fade-review",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      CutFadePanel,
    ),
  );

  ctx.slots.inject("timeline.item.overlay", () =>
    ctx.slots.register(
      {
        id: "cut-fade-review-overlay",
        name: "timeline.item.overlay",
      },
      ItemEdgeOverlay,
    ),
  );
}
