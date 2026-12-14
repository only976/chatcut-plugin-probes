import "@chatcut/plugin/remote";
import type { PluginClientContext, PreparedDrag } from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { Input } from "@chatcut/ui/input";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export const inject = [
  "project",
  "slots",
  "playback",
  "drag",
  "history",
  "locale",
  "remote",
];

type TemplateId = "lower-third" | "quote-card" | "section-title";

type DraftParams = {
  templateId: TemplateId;
  title: string;
  subtitle: string;
  accentColor: string;
  durationSec: number;
};

type SavedTemplate = DraftParams & {
  id: string;
  name: string;
  createdAt: number;
};

const DEFAULT_PARAMS: DraftParams = {
  templateId: "lower-third",
  title: "主讲人 · 张三",
  subtitle: "ChatCut 插件架构分享",
  accentColor: "#f59e0b",
  durationSec: 4,
};

function LiveStagePreview({
  params,
  timeSec,
}: {
  params: DraftParams;
  timeSec: number;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.22);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(w / 1920);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const enter = Math.min(1, Math.max(0, timeSec / 0.45));
  const exit = Math.min(1, Math.max(0, (params.durationSec - timeSec) / 0.35));
  const ease = 1 - Math.pow(1 - Math.min(enter, exit), 3);
  const title = params.title || "标题文案";
  const subtitle = params.subtitle || "副标题说明";
  const accent = params.accentColor || "#f59e0b";

  return (
    <div
      ref={stageRef}
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "16 / 9",
        overflow: "hidden",
        borderRadius: 8,
        backgroundColor: "#0f172a",
        backgroundImage:
          "linear-gradient(45deg, rgba(255,255,255,0.04) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.04) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.04) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.04) 75%)",
        backgroundSize: "20px 20px",
        backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: 1920,
          height: 1080,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          pointerEvents: "none",
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "PingFang SC", "Inter", sans-serif',
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            opacity: ease,
            transform: `translateY(${((1 - ease) * 28).toFixed(2)}px) scale(${(0.96 + ease * 0.04).toFixed(4)})`,
          }}
        >
          {params.templateId === "lower-third" && (
            <div
              style={{
                position: "absolute",
                left: 96,
                bottom: 110,
                display: "flex",
                alignItems: "stretch",
                gap: 18,
                padding: "20px 28px",
                borderRadius: 16,
                background: "rgba(15,23,42,0.92)",
                border: "1px solid rgba(255,255,255,0.18)",
                boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
              }}
            >
              <div
                style={{
                  width: 8,
                  borderRadius: 999,
                  background: accent,
                }}
              />
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    fontSize: 44,
                    fontWeight: 700,
                    color: "#ffffff",
                    letterSpacing: "-0.02em",
                  }}
                >
                  {title}
                </div>
                <div
                  style={{
                    fontSize: 24,
                    fontWeight: 500,
                    color: "rgba(226,232,240,0.88)",
                  }}
                >
                  {subtitle}
                </div>
              </div>
            </div>
          )}

          {params.templateId === "quote-card" && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 120,
              }}
            >
              <div
                style={{
                  maxWidth: 1180,
                  padding: "56px 68px",
                  borderRadius: 28,
                  background: "rgba(15,23,42,0.9)",
                  border: `2px solid ${accent}`,
                  boxShadow: "0 28px 80px rgba(0,0,0,0.5)",
                }}
              >
                <div
                  style={{
                    fontSize: 56,
                    lineHeight: 1.25,
                    fontWeight: 700,
                    color: "#ffffff",
                  }}
                >
                  “{title}”
                </div>
                <div
                  style={{
                    marginTop: 24,
                    fontSize: 28,
                    fontWeight: 500,
                    color: accent,
                  }}
                >
                  — {subtitle}
                </div>
              </div>
            </div>
          )}

          {params.templateId === "section-title" && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                gap: 18,
              }}
            >
              <div
                style={{
                  padding: "8px 20px",
                  borderRadius: 999,
                  background: accent,
                  color: "#111827",
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                {subtitle}
              </div>
              <div
                style={{
                  fontSize: 84,
                  fontWeight: 800,
                  color: "#ffffff",
                  textShadow: "0 12px 36px rgba(0,0,0,0.6)",
                }}
              >
                {title}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function apply(ctx: PluginClientContext) {
  const { drag, history, locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !drag || !history || !locale) return;

  locale.register("chatcut.mg-composer", {
    en: {
      标题: "MG Composer",
      副标题: "Live WYSIWYG Motion Graphic designer: preview styles instantly, save reusable templates, and insert or drag to timeline.",
      加入素材库: "Import to Media Pool",
      插入播放头: "Insert at Playhead",
      拖入时间线: "Drag MG to Timeline",
    },
    zh: {
      标题: "MG 字卡模板库",
      副标题: "实时所见即所得调样式（支持面板 Cmd+Z），可存为个人模板复用，一键插入时间线或拖拽落轨。",
      加入素材库: "生成素材并准备拖拽",
      插入播放头: "一键插入播放头",
      拖入时间线: "按住拖入时间线",
    },
  });
  const t = locale.bind("chatcut.mg-composer");

  function MgComposerPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    );

    const [past, setPast] = useState<DraftParams[]>([]);
    const [params, setParams] = useState<DraftParams>(DEFAULT_PARAMS);
    const [future, setFuture] = useState<DraftParams[]>([]);
    const [previewTime, setPreviewTime] = useState<number>(1.0);
    const [playing, setPlaying] = useState(false);

    const [templates, setTemplates] = useState<SavedTemplate[]>([]);
    const [templateName, setTemplateName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [asset, setAsset] = useState<{
      assetId: string;
      name: string;
      durationSec: number;
    } | null>(null);
    const preparedDragRef = useRef<PreparedDrag | null>(null);

    useEffect(() => {
      void remote.mgComposer.listTemplates().then((res) => {
        if (res.ok) setTemplates(res.value.templates);
      });
    }, []);

    useEffect(() => {
      if (!playing) return;
      let raf = 0;
      let start = performance.now();
      const step = (now: number) => {
        const elapsed = (now - start) / 1000;
        if (elapsed >= params.durationSec) {
          setPreviewTime(1.0);
          setPlaying(false);
          return;
        }
        setPreviewTime(elapsed);
        raf = requestAnimationFrame(step);
      };
      setPreviewTime(0);
      raf = requestAnimationFrame(step);
      return () => cancelAnimationFrame(raf);
    }, [playing, params.durationSec]);

    function commitParams(next: DraftParams) {
      setPast((prev) => [...prev.slice(-24), params]);
      setParams(next);
      setFuture([]);
      setAsset(null);
    }

    history!.useHandlers({
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      undo() {
        const previous = past[past.length - 1];
        if (!previous) return;
        setPast((p) => p.slice(0, -1));
        setFuture((f) => [params, ...f]);
        setParams(previous);
        setAsset(null);
      },
      redo() {
        const next = future[0];
        if (!next) return;
        setFuture((f) => f.slice(1));
        setPast((p) => [...p, params]);
        setParams(next);
        setAsset(null);
      },
    });

    useEffect(() => {
      if (!asset?.assetId) {
        preparedDragRef.current?.release();
        preparedDragRef.current = null;
        return;
      }
      const ac = new AbortController();
      void drag!.actions
        .prepare([{ kind: "asset", assetId: asset.assetId }], ac.signal)
        .then((prepared) => {
          if (ac.signal.aborted) {
            prepared.release();
            return;
          }
          preparedDragRef.current?.release();
          preparedDragRef.current = prepared;
        })
        .catch(() => {});
      return () => {
        ac.abort();
        preparedDragRef.current?.release();
        preparedDragRef.current = null;
      };
    }, [asset?.assetId]);

    async function ensureImported() {
      if (asset) return asset;
      const res = await remote.mgComposer.importTemplate(params);
      if (!res.ok) throw res.error;
      const created = {
        assetId: res.value.assetId,
        name: res.value.name,
        durationSec: params.durationSec,
      };
      setAsset(created);
      return created;
    }

    async function handleInsertAtPlayhead() {
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        const created = await ensureImported();
        const frame = playback!.editor.getSnapshot().frame;
        const res = await remote.mgComposer.insertAtPlayhead({
          timelineId: snap.state.timelineId,
          assetId: created.assetId,
          frame,
          durationSec: created.durationSec,
        });
        if (!res.ok) throw res.error;
        setNote(`已将「${created.name}」插入时间线 @${frame}f（可在 Viewer 查看画面）`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }

    async function handlePrepareDrag() {
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        const created = await ensureImported();
        setNote(`已生成素材「${created.name}」，现在可按住右侧虚线框拖入时间线`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }

    async function handleSaveTemplate() {
      const name = (templateName || params.title).trim();
      if (!name || busy) return;
      setBusy(true);
      setError(null);
      try {
        const res = await remote.mgComposer.saveTemplate({
          name,
          ...params,
        });
        if (!res.ok) throw res.error;
        setTemplates(res.value.templates);
        setTemplateName("");
        setNote(`已保存模板「${name}」`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }

    async function handleDeleteTemplate(id: string) {
      setError(null);
      const res = await remote.mgComposer.deleteTemplate({ id });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setTemplates(res.value.templates);
    }

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
        <div className="space-y-1">
          <h2 className="text-ui-body font-medium">{t("标题")}</h2>
          <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
        </div>

        {/* Live WYSIWYG preview right at the top */}
        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
          <LiveStagePreview params={params} timeSec={previewTime} />
          <div className="flex items-center gap-2 text-xs">
            <Button
              onClick={() => setPlaying((p) => !p)}
              size="compact"
              variant="secondary"
            >
              {playing ? "停止" : "播放动画"}
            </Button>
            <input
              className="flex-1"
              max={params.durationSec}
              min={0}
              onChange={(e) => {
                setPlaying(false);
                setPreviewTime(Number(e.target.value));
              }}
              step={0.05}
              type="range"
              value={Math.min(previewTime, params.durationSec)}
            />
            <span className="text-text-secondary w-12 text-right tabular-nums">
              {previewTime.toFixed(2)}s
            </span>
          </div>
        </div>

        {/* Parameter editor */}
        <div className="border-divider bg-surface-overlay space-y-2.5 rounded-lg border p-3 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["lower-third", "人物条"],
                ["quote-card", "金句卡"],
                ["section-title", "章节标题"],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                onClick={() => commitParams({ ...params, templateId: id })}
                size="compact"
                variant={params.templateId === id ? "secondary" : "ghost"}
              >
                {label}
              </Button>
            ))}
          </div>

          <div className="space-y-1">
            <label className="text-text-secondary block">主标题</label>
            <Input
              onChange={(e) =>
                commitParams({ ...params, title: e.target.value })
              }
              value={params.title}
            />
          </div>

          <div className="space-y-1">
            <label className="text-text-secondary block">副标题</label>
            <Input
              onChange={(e) =>
                commitParams({ ...params, subtitle: e.target.value })
              }
              value={params.subtitle}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="text-text-secondary flex items-center gap-1.5">
              强调色
              <input
                onChange={(e) =>
                  commitParams({ ...params, accentColor: e.target.value })
                }
                type="color"
                value={params.accentColor}
              />
            </label>
            <label className="text-text-secondary flex items-center gap-1.5">
              时长
              <select
                className="border-divider-strong bg-background text-text-primary rounded-control h-7 border px-2"
                onChange={(e) =>
                  commitParams({
                    ...params,
                    durationSec: Number(e.target.value),
                  })
                }
                value={params.durationSec}
              >
                {[2, 3, 4, 6, 8].map((s) => (
                  <option key={s} value={s}>
                    {s}s
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              disabled={busy}
              onClick={() => void handleInsertAtPlayhead()}
              size="compact"
            >
              {busy ? "处理中…" : t("插入播放头")}
            </Button>
            {!asset ? (
              <Button
                disabled={busy}
                onClick={() => void handlePrepareDrag()}
                size="compact"
                variant="outline"
              >
                {t("加入素材库")}
              </Button>
            ) : (
              <div
                className="border-divider-strong bg-background text-text-primary rounded-control cursor-grab border border-dashed px-2.5 py-1 text-xs select-none"
                draggable
                onDragStart={(e) => {
                  const prepared = preparedDragRef.current;
                  if (
                    !prepared ||
                    !prepared.start(e.dataTransfer, e.currentTarget)
                  ) {
                    e.preventDefault();
                    drag!.actions.reportFailure();
                  }
                }}
              >
                {t("拖入时间线")}
              </div>
            )}
          </div>
        </div>

        {/* Save & reuse templates */}
        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-3 text-xs">
          <div className="text-text-secondary font-medium">
            模板库（存为可复用预设）
          </div>
          <div className="flex items-center gap-2">
            <Input
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="输入模板名称（默认用主标题）..."
              value={templateName}
            />
            <Button
              disabled={busy || !(templateName || params.title).trim()}
              onClick={() => void handleSaveTemplate()}
              size="compact"
              variant="secondary"
            >
              存为模板
            </Button>
          </div>

          {templates.length === 0 ? (
            <div className="text-text-tertiary py-1">
              还没有保存的模板，调好样式后点「存为模板」即可复用。
            </div>
          ) : (
            <div className="space-y-1.5">
              {templates.map((tpl) => (
                <div
                  className="border-divider bg-background flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5"
                  key={tpl.id}
                >
                  <button
                    className="min-w-0 flex-1 cursor-pointer text-left"
                    onClick={() => {
                      commitParams({
                        templateId: tpl.templateId,
                        title: tpl.title,
                        subtitle: tpl.subtitle,
                        accentColor: tpl.accentColor,
                        durationSec: tpl.durationSec,
                      });
                      setNote(`已加载模板「${tpl.name}」`);
                    }}
                    type="button"
                  >
                    <div className="text-text-primary flex items-center gap-1.5 truncate font-medium">
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 999,
                          backgroundColor: tpl.accentColor,
                          display: "inline-block",
                          flexShrink: 0,
                        }}
                      />
                      <span className="truncate">{tpl.name}</span>
                    </div>
                    <div className="text-text-tertiary truncate">
                      {tpl.templateId} · {tpl.durationSec}s · {tpl.title}
                    </div>
                  </button>
                  <Button
                    onClick={() => void handleDeleteTemplate(tpl.id)}
                    size="compact"
                    variant="ghost"
                  >
                    删除
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive text-ui-caption rounded-md border p-2">
            {error}
          </div>
        )}
        {note && !error && (
          <div className="border-divider bg-surface-overlay text-text-secondary text-ui-caption rounded-md border p-2">
            {note}
          </div>
        )}
      </div>
    );
  }

  slots.inject("workspace.panels", () =>
    slots.register(
      {
        id: "mg-composer",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      MgComposerPanel,
    ),
  );
}
