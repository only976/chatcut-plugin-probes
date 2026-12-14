import "@chatcut/plugin/remote";
import type { PluginClientContext } from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useState, useSyncExternalStore } from "react";

export const inject = [
  "project",
  "slots",
  "playback",
  "sessions",
  "locale",
  "remote",
];

type AuditItem = {
  assetId: string;
  name: string;
  type: string;
  status: string;
  detail: string;
};

type CapturedFrameItem = {
  frame: number;
  sizeBytes: number;
  base64Png: string;
  isLikelyBlank: boolean;
};

type SilentRange = {
  startSec: number;
  endSec: number;
};

const STATUS_LABEL: Record<string, string> = {
  ready: "就绪",
  preparing: "准备中",
  failed: "失败",
  missing: "缺失",
  unavailable: "不可用",
  superseded: "已替换",
};

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, sessions, slots } = ctx;
  if (!project || !slots || !playback || !sessions || !locale) return;

  const zh = {
    标题: "成片质检与派单",
    副标题:
      "验证 assets.resolve / assets.readFrames / capture.readFrames / capture.readAudio 与 ctx.sessions 一键派单给 AI。",
    检查素材: "检查素材就绪状态",
    质检时间线: "扫描合成画面与混音",
    派单当前对话: "发送到当前选中对话",
    新建对话派单: "新建对话并派单 AI",
    暂无问题: "暂未发现明显黑场或长静音段，可随时抽检。",
  };
  locale.register("chatcut.qc-dispatch", { en: zh, zh });
  const t = locale.bind("chatcut.qc-dispatch");

  function QcDispatchPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    );
    const sessionsSnap = useSyncExternalStore(
      sessions!.list.subscribe,
      sessions!.list.getSnapshot,
    );

    const [auditLoading, setAuditLoading] = useState(false);
    const [auditResult, setAuditResult] = useState<{
      total: number;
      readyCount: number;
      missingCount: number;
      items: AuditItem[];
    } | null>(null);
    const [assetThumb, setAssetThumb] = useState<{
      assetId: string;
      base64Png: string;
    } | null>(null);

    const [scanLoading, setScanLoading] = useState(false);
    const [scanResult, setScanResult] = useState<{
      durationFrames: number;
      fps: number;
      frames: CapturedFrameItem[];
      peakDb: number;
      rmsDb: number;
      silentRanges: SilentRange[];
    } | null>(null);

    const [selectedChatId, setSelectedChatId] = useState("");
    const [dispatching, setDispatching] = useState(false);
    const [dispatchNote, setDispatchNote] = useState("");
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
      if (!selectedChatId && sessionsSnap.chats.length > 0) {
        setSelectedChatId(sessionsSnap.chats[0]!.chatId);
      }
    }, [selectedChatId, sessionsSnap.chats]);

    async function handleAuditAssets() {
      setAuditLoading(true);
      setError(null);
      try {
        const res = await remote.qcDispatch.auditAssets();
        if (!res.ok) throw res.error;
        setAuditResult(res.value);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setAuditLoading(false);
      }
    }

    async function handlePreviewAsset(assetId: string) {
      setError(null);
      try {
        const res = await remote.qcDispatch.previewAssetFrame({ assetId });
        if (!res.ok) throw res.error;
        setAssetThumb({ assetId, base64Png: res.value.base64Png });
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }

    async function handleScanTimeline() {
      setScanLoading(true);
      setError(null);
      try {
        const res = await remote.qcDispatch.scanTimeline({
          timelineId: snap.state.timelineId,
          sampleCount: 6,
        });
        if (!res.ok) throw res.error;
        setScanResult(res.value);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setScanLoading(false);
      }
    }

    function buildPromptText(): string {
      const lines = [
        `请根据「成片质检与派单」插件扫描结果协助检查当前项目时间线：`,
      ];
      if (auditResult) {
        lines.push(
          `- 素材健康度：共 ${auditResult.total} 个，就绪 ${auditResult.readyCount} 个，异常/缺失 ${auditResult.missingCount} 个。`,
        );
        const bad = auditResult.items.filter((i) => i.status !== "ready");
        if (bad.length > 0) {
          lines.push(
            `  异常素材：${bad.map((b) => `${b.name}(${b.status})`).join("、")}`,
          );
        }
      }
      if (scanResult) {
        const blanks = scanResult.frames.filter((f) => f.isLikelyBlank);
        lines.push(
          `- 合成混音：峰值 ${scanResult.peakDb} dB，均方根 ${scanResult.rmsDb} dB。`,
        );
        if (blanks.length > 0) {
          lines.push(
            `- 疑似纯黑/空白抽样帧：${blanks.map((b) => `第 ${b.frame} 帧`).join("、")}，请检查是否漏放画面或存在黑场间隙。`,
          );
        }
        if (scanResult.silentRanges.length > 0) {
          lines.push(
            `- 疑似静音段（前30秒内）：${scanResult.silentRanges.map((s) => `${s.startSec}s~${s.endSec}s`).join("、")}。`,
          );
        }
      }
      if (!auditResult && !scanResult) {
        lines.push(`请帮我检查当前时间线是否存在黑场空隙、异常静音或素材脱机问题。`);
      }
      lines.push(`请逐项排查并给出修改建议，必要时可直接帮我调整。`);
      return lines.join("\n");
    }

    async function handleDispatch(createNew: boolean) {
      setDispatching(true);
      setError(null);
      setDispatchNote("");
      try {
        const targetId = createNew
          ? await sessions!.create()
          : selectedChatId || (await sessions!.create());
        setSelectedChatId(targetId);
        const promptText = buildPromptText();
        const result = await sessions!.using(
          targetId,
          { source: "chatcut.qc-dispatch", signal: ctx.signal },
          async (reference) => {
            const binding = await reference.ready;
            return binding.session.prompt(
              [{ type: "text", text: promptText }],
              "queue",
            );
          },
        );
        if (!result.ok) throw result.error;
        setDispatchNote(
          createNew
            ? "已新建 AI 对话并发送质检报告，可在左侧聊天列表查看。"
            : "已把质检报告发送到所选 AI 对话队列。",
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setDispatching(false);
      }
    }

    return (
      <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
        <div>
          <div className="text-sm font-medium">{t("标题")}</div>
          <div className="text-muted-foreground mt-0.5 text-[11px]">
            {t("副标题")}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            disabled={auditLoading}
            onClick={handleAuditAssets}
            size="sm"
            variant="outline"
          >
            {auditLoading ? "检查中..." : t("检查素材")}
          </Button>
          <Button
            disabled={scanLoading}
            onClick={handleScanTimeline}
            size="sm"
            variant="default"
          >
            {scanLoading ? "扫描合成中..." : t("质检时间线")}
          </Button>
        </div>

        {error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive rounded border px-2 py-1.5 text-[11px]">
            {error}
          </div>
        )}

        {auditResult && (
          <div className="border-border flex flex-col gap-2 rounded border p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium">
                素材就绪状态（抽检 {auditResult.items.length}/
                {auditResult.total}）
              </span>
              <span className="text-muted-foreground">
                就绪 {auditResult.readyCount} / 异常 {auditResult.missingCount}
              </span>
            </div>
            {assetThumb && (
              <div className="border-border flex items-center gap-2 rounded border p-1.5">
                <img
                  alt="素材首帧"
                  className="h-12 w-20 rounded bg-black object-contain"
                  src={`data:image/png;base64,${assetThumb.base64Png}`}
                />
                <div className="text-muted-foreground text-[11px]">
                  已通过 `assets.readFrames` 读取首帧预览
                </div>
              </div>
            )}
            <div className="flex max-h-36 flex-col gap-1 overflow-y-auto">
              {auditResult.items.length === 0 ? (
                <div className="text-muted-foreground">项目暂无素材</div>
              ) : (
                auditResult.items.map((item) => (
                  <div
                    key={item.assetId}
                    className="border-border flex items-center justify-between gap-2 rounded border px-2 py-1"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {item.name}（{item.type}）
                      </div>
                      <div className="text-muted-foreground truncate text-[10px]">
                        {item.detail}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                        item.status === "ready"
                          ? "bg-emerald-500/15 text-emerald-600"
                          : "bg-amber-500/15 text-amber-600"
                      }`}
                    >
                      {STATUS_LABEL[item.status] ?? item.status}
                    </span>
                    {(item.type === "video" || item.type === "image") &&
                      item.status === "ready" && (
                        <Button
                          onClick={() => handlePreviewAsset(item.assetId)}
                          size="compact"
                          variant="ghost"
                        >
                          首帧
                        </Button>
                      )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {scanResult && (
          <div className="border-border flex flex-col gap-2 rounded border p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium">
                合成画质与混音扫描（{scanResult.durationFrames} 帧）
              </span>
              <span className="text-muted-foreground">
                峰值 {scanResult.peakDb} dB · RMS {scanResult.rmsDb} dB
              </span>
            </div>

            {scanResult.frames.length > 0 && (
              <div className="grid grid-cols-3 gap-1.5">
                {scanResult.frames.map((frame) => (
                  <button
                    key={frame.frame}
                    className={`border-border hover:border-primary flex flex-col overflow-hidden rounded border text-left ${
                      frame.isLikelyBlank ? "border-amber-500" : ""
                    }`}
                    onClick={() => void playback!.editor.seek(frame.frame)}
                    type="button"
                  >
                    <img
                      alt={`第 ${frame.frame} 帧`}
                      className="h-14 w-full bg-black object-cover"
                      src={`data:image/png;base64,${frame.base64Png}`}
                    />
                    <div className="flex items-center justify-between px-1 py-0.5 text-[10px]">
                      <span>{frame.frame}f</span>
                      <span
                        className={
                          frame.isLikelyBlank
                            ? "text-amber-600"
                            : "text-muted-foreground"
                        }
                      >
                        {frame.isLikelyBlank
                          ? "疑黑场"
                          : `${Math.round(frame.sizeBytes / 1024)}KB`}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-1">
              <div className="font-medium">静音段检查（前 30 秒内）：</div>
              {scanResult.silentRanges.length === 0 ? (
                <div className="text-muted-foreground">{t("暂无问题")}</div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {scanResult.silentRanges.map((r) => (
                    <Button
                      key={`${r.startSec}-${r.endSec}`}
                      onClick={() =>
                        void playback!.editor.seek(
                          Math.round(r.startSec * scanResult.fps),
                        )
                      }
                      size="compact"
                      variant="outline"
                    >
                      {r.startSec}s - {r.endSec}s
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="border-border flex flex-col gap-2 rounded border p-2.5">
          <div className="font-medium">一键派单给 ChatCut AI（ctx.sessions）</div>
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground shrink-0">目标对话</span>
            <select
              className="border-border bg-background h-7 min-w-0 flex-1 rounded border px-2 text-xs"
              onChange={(e) => setSelectedChatId(e.target.value)}
              value={selectedChatId}
            >
              {sessionsSnap.chats.length === 0 && (
                <option value="">暂无历史对话（将自动新建）</option>
              )}
              {sessionsSnap.chats.map((chat, idx) => (
                <option key={chat.chatId} value={chat.chatId}>
                  {chat.label?.trim() || `项目对话 #${idx + 1}`}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={dispatching}
              onClick={() => handleDispatch(false)}
              size="sm"
              variant="outline"
            >
              {dispatching ? "发送中..." : t("派单当前对话")}
            </Button>
            <Button
              disabled={dispatching}
              onClick={() => handleDispatch(true)}
              size="sm"
              variant="default"
            >
              {dispatching ? "发送中..." : t("新建对话并派单 AI")}
            </Button>
          </div>
          {dispatchNote && (
            <div className="rounded bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-600">
              {dispatchNote}
            </div>
          )}
        </div>
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "qc-dispatch",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      QcDispatchPanel,
    ),
  );
}
