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
  name: string;
  templateId: TemplateId;
  title: string;
  subtitle: string;
  accentColor: string;
  durationSec: number;
};

type SavedTemplate = DraftParams & {
  id: string;
  createdAt: number;
};

type BuiltinPreset = DraftParams & {
  builtinId: string;
};

const TEMPLATE_TYPE_LABELS: Record<TemplateId, string> = {
  "lower-third": "人物条",
  "quote-card": "金句卡",
  "section-title": "章节标题",
};

const BUILTIN_PRESETS: BuiltinPreset[] = [
  {
    builtinId: "builtin:lower-third",
    name: "访谈人物条",
    templateId: "lower-third",
    title: "主讲人 · 张三",
    subtitle: "ChatCut 插件架构分享",
    accentColor: "#f59e0b",
    durationSec: 4,
  },
  {
    builtinId: "builtin:quote-card",
    name: "重点金句卡",
    templateId: "quote-card",
    title: "把定制需求交给插件，核心保持极简可靠。",
    subtitle: "产品设计备忘",
    accentColor: "#38bdf8",
    durationSec: 5,
  },
  {
    builtinId: "builtin:section-title",
    name: "章节开场大字",
    templateId: "section-title",
    title: "第一部分 · 架构拆解",
    subtitle: "CHAPTER 01",
    accentColor: "#a855f7",
    durationSec: 3,
  },
];

function LiveStagePreview({
  params,
  timeSec,
}: {
  params: Pick<
    DraftParams,
    "templateId" | "title" | "subtitle" | "accentColor" | "durationSec"
  >;
  timeSec: number;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.2);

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

  const zh = {
    标题: "MG 字卡模板库",
    副标题: "从模板库挑选样式，点进去自由编辑保存，或一键丝滑应用到当前时间线播放头。",
  };
  locale.register("chatcut.mg-composer", { en: zh, zh });
  const t = locale.bind("chatcut.mg-composer");

  function MgComposerPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    );

    const [view, setView] = useState<"list" | "edit">("list");
    const [editingId, setEditingId] = useState<string | null>(null);
    const [past, setPast] = useState<DraftParams[]>([]);
    const [params, setParams] = useState<DraftParams>(BUILTIN_PRESETS[0]);
    const [future, setFuture] = useState<DraftParams[]>([]);
    const [previewTime, setPreviewTime] = useState<number>(1.0);
    const [playing, setPlaying] = useState(false);

    const [templates, setTemplates] = useState<SavedTemplate[]>([]);
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [dragAssetId, setDragAssetId] = useState<string | null>(null);
    const preparedDragRef = useRef<PreparedDrag | null>(null);

    useEffect(() => {
      void remote.mgComposer.listTemplates().then((res) => {
        if (res.ok) setTemplates(res.value.templates);
      });
    }, []);

    useEffect(() => {
      if (!playing) return;
      let raf = 0;
      const start = performance.now();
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
      setDragAssetId(null);
    }

    history!.useHandlers({
      canUndo: view === "edit" && past.length > 0,
      canRedo: view === "edit" && future.length > 0,
      undo() {
        const previous = past[past.length - 1];
        if (!previous) return;
        setPast((p) => p.slice(0, -1));
        setFuture((f) => [params, ...f]);
        setParams(previous);
        setDragAssetId(null);
      },
      redo() {
        const next = future[0];
        if (!next) return;
        setFuture((f) => f.slice(1));
        setPast((p) => [...p, params]);
        setParams(next);
        setDragAssetId(null);
      },
    });

    useEffect(() => {
      if (!dragAssetId) {
        preparedDragRef.current?.release();
        preparedDragRef.current = null;
        return;
      }
      const ac = new AbortController();
      void drag!.actions
        .prepare([{ kind: "asset", assetId: dragAssetId }], ac.signal)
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
    }, [dragAssetId]);

    function openEditor(source: DraftParams, savedId: string | null) {
      setEditingId(savedId);
      setParams({ ...source });
      setPast([]);
      setFuture([]);
      setPreviewTime(1.0);
      setPlaying(false);
      setDragAssetId(null);
      setError(null);
      setNote(null);
      setView("edit");
    }

    async function handleApplyOneClick(
      target: DraftParams,
      key: string,
    ) {
      if (busyKey) return;
      setBusyKey(key);
      setError(null);
      try {
        const frame = playback!.editor.getSnapshot().frame;
        const res = await remote.mgComposer.applyToTimeline({
          timelineId: snap.state.timelineId,
          frame,
          templateId: target.templateId,
          title: target.title,
          subtitle: target.subtitle,
          accentColor: target.accentColor,
          durationSec: target.durationSec,
          label: target.name,
        });
        if (!res.ok) throw res.error;
        setNote(`已将「${target.name}」应用到时间线第 ${frame} 帧`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyKey(null);
      }
    }

    async function handleSaveOrUpdate(asNew: boolean) {
      const name = (params.name || params.title || "未命名模板").trim();
      if (!name || busyKey) return;
      setBusyKey("save");
      setError(null);
      try {
        if (!asNew && editingId) {
          const res = await remote.mgComposer.updateTemplate({
            id: editingId,
            name,
            templateId: params.templateId,
            title: params.title,
            subtitle: params.subtitle,
            accentColor: params.accentColor,
            durationSec: params.durationSec,
          });
          if (!res.ok) throw res.error;
          setTemplates(res.value.templates);
          setParams((p) => ({ ...p, name }));
          setNote(`已保存对「${name}」的修改`);
        } else {
          const saveName = asNew && editingId ? `${name} 副本` : name;
          const res = await remote.mgComposer.saveTemplate({
            name: saveName,
            templateId: params.templateId,
            title: params.title,
            subtitle: params.subtitle,
            accentColor: params.accentColor,
            durationSec: params.durationSec,
          });
          if (!res.ok) throw res.error;
          setTemplates(res.value.templates);
          setEditingId(res.value.savedId);
          setParams((p) => ({ ...p, name: saveName }));
          setNote(`已存入我的模板「${saveName}」`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyKey(null);
      }
    }

    async function handleDelete(id: string, name: string) {
      if (busyKey) return;
      setBusyKey(`del:${id}`);
      setError(null);
      try {
        const res = await remote.mgComposer.deleteTemplate({ id });
        if (!res.ok) throw res.error;
        setTemplates(res.value.templates);
        setNote(`已删除模板「${name}」`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyKey(null);
      }
    }

    async function handlePrepareDrag() {
      if (busyKey) return;
      setBusyKey("drag");
      setError(null);
      try {
        const res = await remote.mgComposer.importTemplate({
          templateId: params.templateId,
          title: params.title,
          subtitle: params.subtitle,
          accentColor: params.accentColor,
          durationSec: params.durationSec,
          label: params.name,
        });
        if (!res.ok) throw res.error;
        setDragAssetId(res.value.assetId);
        setNote(`已生成拖拽素材「${res.value.name}」，可拖到时间线任意位置`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyKey(null);
      }
    }

    if (view === "list") {
      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <h2 className="text-ui-body font-medium">{t("标题")}</h2>
              <p className="text-text-secondary text-ui-caption">
                {t("副标题")}
              </p>
            </div>
            <Button
              onClick={() =>
                openEditor(
                  {
                    name: "新字卡模板",
                    templateId: "lower-third",
                    title: "主讲人 · 李四",
                    subtitle: "自定义副标题",
                    accentColor: "#f59e0b",
                    durationSec: 4,
                  },
                  null,
                )
              }
              size="compact"
            >
              + 新建模板
            </Button>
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

          {templates.length > 0 && (
            <div className="space-y-2">
              <div className="text-text-secondary text-ui-caption font-medium">
                我的模板（{templates.length}）
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {templates.map((tpl) => (
                  <div
                    className="border-divider bg-surface-overlay flex flex-col gap-2 rounded-lg border p-2.5"
                    key={tpl.id}
                  >
                    <button
                      className="cursor-pointer text-left"
                      onClick={() => openEditor(tpl, tpl.id)}
                      type="button"
                    >
                      <LiveStagePreview params={tpl} timeSec={1.0} />
                    </button>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        className="min-w-0 flex-1 cursor-pointer text-left"
                        onClick={() => openEditor(tpl, tpl.id)}
                        type="button"
                      >
                        <div className="text-ui-body truncate font-medium">
                          {tpl.name}
                        </div>
                        <div className="text-text-tertiary text-ui-caption truncate">
                          {TEMPLATE_TYPE_LABELS[tpl.templateId]} ·{" "}
                          {tpl.durationSec} 秒
                        </div>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          void handleApplyOneClick(tpl, `apply:${tpl.id}`)
                        }
                        size="compact"
                      >
                        {busyKey === `apply:${tpl.id}`
                          ? "应用中…"
                          : "应用到时间线"}
                      </Button>
                      <Button
                        disabled={Boolean(busyKey)}
                        onClick={() => openEditor(tpl, tpl.id)}
                        size="compact"
                        variant="secondary"
                      >
                        编辑
                      </Button>
                      <Button
                        disabled={Boolean(busyKey)}
                        onClick={() => void handleDelete(tpl.id, tpl.name)}
                        size="compact"
                        variant="ghost"
                      >
                        删除
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-text-secondary text-ui-caption font-medium">
              内置预设模板（点击可预览编辑并保存为自己的模板）
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {BUILTIN_PRESETS.map((preset) => (
                <div
                  className="border-divider bg-surface-overlay flex flex-col gap-2 rounded-lg border p-2.5"
                  key={preset.builtinId}
                >
                  <button
                    className="cursor-pointer text-left"
                    onClick={() => openEditor(preset, null)}
                    type="button"
                  >
                    <LiveStagePreview params={preset} timeSec={1.0} />
                  </button>
                  <button
                    className="cursor-pointer text-left"
                    onClick={() => openEditor(preset, null)}
                    type="button"
                  >
                    <div className="text-ui-body truncate font-medium">
                      {preset.name}
                    </div>
                    <div className="text-text-tertiary text-ui-caption truncate">
                      {TEMPLATE_TYPE_LABELS[preset.templateId]} ·{" "}
                      {preset.durationSec} 秒 · 内置预设
                    </div>
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void handleApplyOneClick(
                          preset,
                          `apply:${preset.builtinId}`,
                        )
                      }
                      size="compact"
                    >
                      {busyKey === `apply:${preset.builtinId}`
                        ? "应用中…"
                        : "应用到时间线"}
                    </Button>
                    <Button
                      disabled={Boolean(busyKey)}
                      onClick={() => openEditor(preset, null)}
                      size="compact"
                      variant="secondary"
                    >
                      编辑并另存
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
        <div className="flex items-center justify-between gap-2">
          <Button
            onClick={() => {
              setView("list");
              setError(null);
            }}
            size="compact"
            variant="ghost"
          >
            ← 返回模板库
          </Button>
          <span className="text-text-tertiary text-ui-caption">
            {editingId ? "正在编辑已保存模板" : "正在创建/定制新模板"}
          </span>
        </div>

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
              {previewTime.toFixed(2)}秒
            </span>
          </div>
        </div>

        <div className="border-divider bg-surface-overlay space-y-2.5 rounded-lg border p-3 text-xs">
          <div className="space-y-1">
            <label className="text-text-secondary block">模板名称</label>
            <Input
              onChange={(e) =>
                commitParams({ ...params, name: e.target.value })
              }
              placeholder="输入模板名称..."
              value={params.name}
            />
          </div>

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
                    {s} 秒
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="border-divider flex flex-wrap items-center gap-2 border-t pt-2.5">
            <Button
              disabled={Boolean(busyKey)}
              onClick={() => void handleApplyOneClick(params, "apply-editor")}
              size="compact"
            >
              {busyKey === "apply-editor" ? "应用中…" : "应用到时间线"}
            </Button>
            <Button
              disabled={Boolean(busyKey)}
              onClick={() => void handleSaveOrUpdate(false)}
              size="compact"
              variant="secondary"
            >
              {editingId ? "保存修改" : "存为模板"}
            </Button>
            {editingId && (
              <Button
                disabled={Boolean(busyKey)}
                onClick={() => void handleSaveOrUpdate(true)}
                size="compact"
                variant="outline"
              >
                另存为新模板
              </Button>
            )}
            {!dragAssetId ? (
              <Button
                disabled={Boolean(busyKey)}
                onClick={() => void handlePrepareDrag()}
                size="compact"
                variant="ghost"
              >
                准备拖拽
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
                按住拖入时间线
              </div>
            )}
          </div>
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
