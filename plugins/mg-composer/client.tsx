import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PlaybackController,
  PlayerController,
  PluginClientContext,
  PreparedDrag,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { Input } from "@chatcut/ui/input";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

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

const DEFAULT_PARAMS: DraftParams = {
  templateId: "lower-third",
  title: "主讲人 · 张三",
  subtitle: "ChatCut 插件架构分享",
  accentColor: "#f59e0b",
  durationSec: 4,
};

function buildPreviewModel(
  base: Readonly<MemoryProjectModel>,
  assetId: string,
  durationSec: number,
): MemoryProjectModel {
  const clone = structuredClone(base) as MemoryProjectModel;
  const activeId = clone.state.timelineId;
  const timeline = clone.timelines[activeId];
  const asset = clone.assets[assetId];
  if (!timeline || !asset || asset.type !== "motion-graphic") return clone;
  const fps = Math.max(1, Number(clone.frameRate) || 30);
  const durationFrames = Math.max(1, Math.round(durationSec * fps));
  const trackId = "mg-preview-track";
  const itemId = "mg-preview-item";
  timeline.audioTracks = [];
  timeline.audioEffects = [];
  timeline.audioTransitions = [];
  timeline.pixelEffects = [];
  timeline.pixelTransitions = [];
  timeline.markers = [];
  timeline.relations = [];
  timeline.videoTracks = [
    {
      id: trackId,
      type: "video",
      name: "Preview",
      items: [itemId],
      locked: false,
      muted: false,
      hidden: false,
    },
  ];
  type MgItem = Extract<
    MemoryProjectModel["timelines"][string]["items"][string],
    { type: "motion-graphic" }
  >;
  const previewItem: MgItem = {
    id: itemId,
    type: "motion-graphic",
    assetId,
    startFrame: 0 as MgItem["startFrame"],
    durationFrames: durationFrames as MgItem["durationFrames"],
    playbackRate: 1,
    attributeOverrides: null,
    propertyOverrides: null,
    keepAspectRatio: true,
    crop: { enabled: true, top: 0, right: 0, bottom: 0, left: 0 },
    composite: {
      enabled: true,
      opacity: 1,
      blendingMode: "normal",
      borderRadius: 0,
    },
    fadeInDurationFrames: 0 as MgItem["fadeInDurationFrames"],
    fadeOutDurationFrames: 0 as MgItem["fadeOutDurationFrames"],
    transform: {
      enabled: true,
      left: 0,
      top: 0,
      width: asset.width || 1920,
      height: asset.height || 1080,
      rotation: 0,
    },
  };
  timeline.items = { [itemId]: previewItem };
  return clone;
}

export function apply(ctx: PluginClientContext) {
  const { drag, history, locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !drag || !history || !locale) return;

  locale.register("chatcut.mg-composer", {
    en: {
      标题: "MG Composer",
      副标题: "Customize Motion Graphic templates, preview independently, and drag or insert onto timeline.",
      生成预览: "Generate & Preview",
      插入播放头: "Insert at Playhead",
      拖入时间线: "Drag MG to Timeline",
    },
    zh: {
      标题: "MG 字卡模板库",
      副标题: "参数化改字配色并在独立播放器预览（支持面板内 Cmd+Z 撤销参数修改），然后拖拽或一键落轨。",
      生成预览: "生成素材并预览",
      插入播放头: "插入到播放头",
      拖入时间线: "按住拖入时间线",
    },
  });
  const t = locale.bind("chatcut.mg-composer");
  const Player = playback.Player;

  function MgComposerPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    );

    const [past, setPast] = useState<DraftParams[]>([]);
    const [params, setParams] = useState<DraftParams>(DEFAULT_PARAMS);
    const [future, setFuture] = useState<DraftParams[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [asset, setAsset] = useState<{
      assetId: string;
      name: string;
      durationSec: number;
    } | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const preparedDragRef = useRef<PreparedDrag | null>(null);
    const playerRef = useRef<PlayerController | PlaybackController | null>(null);

    function commitParams(next: DraftParams) {
      setPast((prev) => [...prev.slice(-24), params]);
      setParams(next);
      setFuture([]);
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
      },
      redo() {
        const next = future[0];
        if (!next) return;
        setFuture((f) => f.slice(1));
        setPast((p) => [...p, params]);
        setParams(next);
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
        .catch(() => {
          // Ignore abort/prepare failures on unmount
        });
      return () => {
        ac.abort();
        preparedDragRef.current?.release();
        preparedDragRef.current = null;
      };
    }, [asset?.assetId]);

    const previewModel = useMemo(() => {
      if (!asset?.assetId || !snap.assets[asset.assetId]) return null;
      return buildPreviewModel(snap, asset.assetId, asset.durationSec);
    }, [snap, asset]);

    useEffect(() => {
      if (!previewModel) return;
      const timer = setTimeout(() => {
        void playerRef.current?.seek(20).catch(() => {});
      }, 150);
      return () => clearTimeout(timer);
    }, [previewModel]);

    async function handleGenerate() {
      if (busy) return;
      setBusy(true);
      setError(null);
      setNote(null);
      try {
        const res = await remote.mgComposer.importTemplate(params);
        if (!res.ok) throw res.error;
        setAsset({
          assetId: res.value.assetId,
          name: res.value.name,
          durationSec: params.durationSec,
        });
        setNote(`已生成 MG 素材「${res.value.name}」，可预览、拖拽或直接插入播放头`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    }

    async function handleInsert() {
      if (busy || !asset) return;
      setBusy(true);
      setError(null);
      try {
        const frame = playback!.editor.getSnapshot().frame;
        const res = await remote.mgComposer.insertAtPlayhead({
          timelineId: snap.state.timelineId,
          assetId: asset.assetId,
          frame,
          durationSec: asset.durationSec,
        });
        if (!res.ok) throw res.error;
        setNote(`已插入到时间线 @${frame}f`);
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

          <div className="space-y-1.5">
            <label className="text-text-secondary block">主标题</label>
            <Input
              onChange={(e) =>
                commitParams({ ...params, title: e.target.value })
              }
              value={params.title}
            />
          </div>

          <div className="space-y-1.5">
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
              onClick={() => void handleGenerate()}
              size="compact"
            >
              {busy ? "处理中…" : t("生成预览")}
            </Button>
            {asset && (
              <>
                <Button
                  disabled={busy}
                  onClick={() => void handleInsert()}
                  size="compact"
                  variant="secondary"
                >
                  {t("插入播放头")}
                </Button>
                <div
                  className="border-divider-strong bg-background text-text-primary rounded-control cursor-grab border border-dashed px-2.5 py-1 text-xs select-none"
                  draggable
                  onDragStart={(e) => {
                    const prepared = preparedDragRef.current;
                    if (!prepared || !prepared.start(e.dataTransfer, e.currentTarget)) {
                      e.preventDefault();
                      drag!.actions.reportFailure();
                    }
                  }}
                >
                  {t("拖入时间线")}
                </div>
              </>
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

        {previewModel && (
          <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-text-tertiary text-ui-caption">
                独立原生预览（ctx.playback.Player）
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  onClick={() => {
                    void playerRef.current?.seek(0).then(() => playerRef.current?.play());
                  }}
                  size="compact"
                  variant="secondary"
                >
                  从头播放
                </Button>
                <Button
                  onClick={() => void playerRef.current?.pause()}
                  size="compact"
                  variant="outline"
                >
                  暂停
                </Button>
                <Button
                  onClick={() => void playerRef.current?.seek(20)}
                  size="compact"
                  variant="ghost"
                >
                  看第 20 帧
                </Button>
              </div>
            </div>
            <div className="aspect-video w-full overflow-hidden rounded bg-black">
              <Player
                model={previewModel}
                ref={playerRef}
                style={{ width: "100%", height: "100%" }}
              />
            </div>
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
