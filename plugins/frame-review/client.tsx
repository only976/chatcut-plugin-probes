import "@chatcut/plugin/remote";
import type {
  PluginClientContext,
  TimelineRulerOverlayProps,
  ViewerOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { Input } from "@chatcut/ui/input";
import { useEffect, useState, useSyncExternalStore } from "react";

export const inject = ["project", "slots", "playback", "locale", "remote"];

type ReviewNote = {
  id: string;
  frame: number;
  x: number;
  y: number;
  text: string;
  resolved: boolean;
  createdAt: number;
};

type PendingPin = {
  frame: number;
  x: number;
  y: number;
};

type ReviewStoreState = {
  timelineId: string | null;
  notes: ReviewNote[];
  annotating: boolean;
  pendingPin: PendingPin | null;
  selectedId: string | null;
  loading: boolean;
  error: string | null;
};

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !locale) return;

  locale.register("chatcut.frame-review", {
    en: {
      标题: "Frame Review",
      副标题: "Click on the Viewer to pin frame-accurate review comments.",
      开启画面打标: "Pin on Viewer",
      退出画面打标: "Exit Pin Mode",
      当前帧打标: "Add at Playhead",
      画面打标提示: "Pin mode on: click anywhere in Viewer to add a note.",
      输入批注: "Enter review note...",
      保存: "Save",
      取消: "Cancel",
      全部: "All",
      未解决: "Open",
      已解决: "Resolved",
      标记已解决: "Resolve",
      重新打开: "Reopen",
      删除: "Delete",
      跳转: "Seek",
      暂无批注: "No review notes on this timeline yet.",
    },
    zh: {
      标题: "审片批注",
      副标题: "开启打标后直接在播放器画面点击画框位置，时间线标尺同步显示气泡。",
      开启画面打标: "开启画面打标",
      退出画面打标: "退出打标模式",
      当前帧打标: "当前帧加批注",
      画面打标提示: "打标模式已开启：请在播放器画面上点击要批注的位置。",
      输入批注: "输入修改意见（例如：标题字号偏小）...",
      保存: "保存批注",
      取消: "取消",
      全部: "全部",
      未解决: "未解决",
      已解决: "已解决",
      标记已解决: "已解决",
      重新打开: "重开",
      删除: "删除",
      跳转: "跳转",
      暂无批注: "当前时间线还没有审片批注。",
    },
  });
  const t = locale.bind("chatcut.frame-review");

  const listeners = new Set<() => void>();
  let storeState: ReviewStoreState = {
    timelineId: null,
    notes: [],
    annotating: false,
    pendingPin: null,
    selectedId: null,
    loading: false,
    error: null,
  };

  const subscribeStore = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  const setStore = (patch: Partial<ReviewStoreState>) => {
    storeState = { ...storeState, ...patch };
    for (const fn of listeners) fn();
  };

  async function loadNotes(timelineId: string) {
    setStore({ timelineId, loading: true, error: null });
    try {
      const res = await remote.frameReview.list({ timelineId });
      if (!res.ok) throw res.error;
      if (ctx.signal.aborted) return;
      setStore({ timelineId, notes: res.value.notes, loading: false });
    } catch (err) {
      setStore({
        loading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  function ReviewPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    );
    const playSnap = useSyncExternalStore(
      playback!.editor.subscribe,
      playback!.editor.getSnapshot,
    );
    const state = useSyncExternalStore(subscribeStore, () => storeState);
    const [draftText, setDraftText] = useState("");
    const [filter, setFilter] = useState<"all" | "open" | "resolved">("all");
    const [saving, setSaving] = useState(false);

    const timelineId = snap.state.timelineId;

    useEffect(() => {
      if (timelineId && state.timelineId !== timelineId) {
        setStore({ pendingPin: null, selectedId: null });
        void loadNotes(timelineId);
      }
    }, [timelineId, state.timelineId]);

    const visibleNotes = state.notes.filter((note) => {
      if (filter === "open") return !note.resolved;
      if (filter === "resolved") return note.resolved;
      return true;
    });

    async function handleSave() {
      if (!state.pendingPin || !draftText.trim() || saving) return;
      setSaving(true);
      setStore({ error: null });
      try {
        const res = await remote.frameReview.add({
          timelineId,
          frame: state.pendingPin.frame,
          x: state.pendingPin.x,
          y: state.pendingPin.y,
          text: draftText.trim(),
        });
        if (!res.ok) throw res.error;
        setDraftText("");
        setStore({
          notes: res.value.notes,
          pendingPin: null,
          annotating: false,
        });
      } catch (err) {
        setStore({ error: err instanceof Error ? err.message : String(err) });
      } finally {
        setSaving(false);
      }
    }

    async function handleToggle(id: string) {
      setStore({ error: null });
      const res = await remote.frameReview.toggleResolved({ timelineId, id });
      if (!res.ok) {
        setStore({ error: res.error.message });
        return;
      }
      setStore({ notes: res.value.notes });
    }

    async function handleRemove(id: string) {
      setStore({ error: null });
      const res = await remote.frameReview.deleteNote({ timelineId, id });
      if (!res.ok) {
        setStore({ error: res.error.message });
        return;
      }
      setStore({
        notes: res.value.notes,
        selectedId: state.selectedId === id ? null : state.selectedId,
      });
    }

    const openCount = state.notes.filter((n) => !n.resolved).length;

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-ui-body font-medium">{t("标题")}</h2>
            <span className="text-text-tertiary text-ui-caption tabular-nums">
              {openCount} / {state.notes.length}
            </span>
          </div>
          <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
        </div>

        <div className="border-divider bg-surface-overlay flex flex-wrap items-center gap-2 rounded-lg border p-2.5">
          <Button
            onClick={() =>
              setStore({
                annotating: !state.annotating,
                pendingPin: state.annotating ? null : state.pendingPin,
              })
            }
            size="compact"
            variant={state.annotating ? "default" : "secondary"}
          >
            {state.annotating ? t("退出画面打标") : t("开启画面打标")}
          </Button>
          <Button
            onClick={() =>
              setStore({
                pendingPin: { frame: playSnap.frame, x: 0.5, y: 0.5 },
              })
            }
            size="compact"
            variant="outline"
          >
            {t("当前帧打标")} (@{playSnap.frame}f)
          </Button>
        </div>

        {state.annotating && !state.pendingPin && (
          <div className="border-divider bg-surface-overlay text-text-secondary text-ui-caption rounded-md border p-2">
            {t("画面打标提示")}
          </div>
        )}

        {state.pendingPin && (
          <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
            <div className="text-text-secondary text-ui-caption tabular-nums">
              @{state.pendingPin.frame}f · (
              {Math.round(state.pendingPin.x * 100)}%,{" "}
              {Math.round(state.pendingPin.y * 100)}%)
            </div>
            <Input
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleSave();
              }}
              placeholder={t("输入批注")}
              value={draftText}
            />
            <div className="flex items-center gap-2">
              <Button
                disabled={saving || !draftText.trim()}
                onClick={() => void handleSave()}
                size="compact"
              >
                {t("保存")}
              </Button>
              <Button
                disabled={saving}
                onClick={() => {
                  setDraftText("");
                  setStore({ pendingPin: null });
                }}
                size="compact"
                variant="ghost"
              >
                {t("取消")}
              </Button>
            </div>
          </div>
        )}

        {state.error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive text-ui-caption rounded-md border p-2">
            {state.error}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {(["all", "open", "resolved"] as const).map((key) => (
            <Button
              key={key}
              onClick={() => setFilter(key)}
              size="compact"
              variant={filter === key ? "secondary" : "ghost"}
            >
              {key === "all"
                ? t("全部")
                : key === "open"
                  ? t("未解决")
                  : t("已解决")}
            </Button>
          ))}
        </div>

        {visibleNotes.length === 0 ? (
          <div className="text-text-tertiary text-ui-label py-8 text-center">
            {t("暂无批注")}
          </div>
        ) : (
          <div className="space-y-2">
            {visibleNotes.map((note, idx) => {
              const selected = state.selectedId === note.id;
              return (
                <div
                  className={
                    selected
                      ? "border-primary bg-surface-overlay space-y-2 rounded-lg border p-2.5"
                      : "border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5"
                  }
                  key={note.id}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="text-text-tertiary text-ui-caption flex items-center gap-2 tabular-nums">
                        <span className="font-medium">#{idx + 1}</span>
                        <span>@{note.frame}f</span>
                        <span>
                          ({Math.round(note.x * 100)}%,{" "}
                          {Math.round(note.y * 100)}%)
                        </span>
                      </div>
                      <p
                        className={
                          note.resolved
                            ? "text-text-tertiary text-ui-body line-through break-words"
                            : "text-text-primary text-ui-body break-words"
                        }
                      >
                        {note.text}
                      </p>
                    </div>
                    <span
                      className={
                        note.resolved
                          ? "text-success text-ui-caption shrink-0"
                          : "text-amber-500 text-ui-caption shrink-0"
                      }
                    >
                      {note.resolved ? t("已解决") : t("未解决")}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      onClick={() => {
                        setStore({ selectedId: note.id });
                        void playback!.editor.seek(note.frame);
                      }}
                      size="compact"
                      variant="secondary"
                    >
                      {t("跳转")}
                    </Button>
                    <Button
                      onClick={() => void handleToggle(note.id)}
                      size="compact"
                      variant="outline"
                    >
                      {note.resolved ? t("重新打开") : t("标记已解决")}
                    </Button>
                    <Button
                      onClick={() => void handleRemove(note.id)}
                      size="compact"
                      variant="ghost"
                    >
                      {t("删除")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  function ViewerAnnotationOverlay(props: ViewerOverlayProps) {
    const state = useSyncExternalStore(subscribeStore, () => storeState);
    const nearbyNotes = state.notes.filter(
      (note) => Math.abs(note.frame - props.frame) <= 15,
    );

    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: state.annotating ? "auto" : "none",
          cursor: state.annotating ? "crosshair" : "default",
          outline: state.annotating ? "2px dashed #f59e0b" : "none",
          outlineOffset: -4,
        }}
        onClick={(e) => {
          if (!state.annotating) return;
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          const x = Math.min(
            1,
            Math.max(0, (e.clientX - rect.left) / rect.width),
          );
          const y = Math.min(
            1,
            Math.max(0, (e.clientY - rect.top) / rect.height),
          );
          setStore({ pendingPin: { frame: props.frame, x, y } });
        }}
      >
        {state.pendingPin && (
          <div
            style={{
              position: "absolute",
              left: `${state.pendingPin.x * 100}%`,
              top: `${state.pendingPin.y * 100}%`,
              transform: "translate(-50%, -50%)",
              width: 24,
              height: 24,
              borderRadius: "9999px",
              border: "2px solid #ffffff",
              backgroundColor: "#f59e0b",
              boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
              pointerEvents: "none",
            }}
          />
        )}

        {nearbyNotes.map((note, idx) => {
          const exact = note.frame === props.frame;
          const selected = state.selectedId === note.id;
          return (
            <button
              key={note.id}
              onClick={(e) => {
                e.stopPropagation();
                setStore({ selectedId: note.id });
                void playback!.editor.seek(note.frame);
              }}
              style={{
                position: "absolute",
                left: `${note.x * 100}%`,
                top: `${note.y * 100}%`,
                transform: "translate(-50%, -50%)",
                pointerEvents: "auto",
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "3px 8px",
                borderRadius: "9999px",
                border: selected
                  ? "2px solid #ffffff"
                  : "1px solid rgba(255,255,255,0.8)",
                backgroundColor: note.resolved
                  ? "rgba(34, 197, 94, 0.9)"
                  : exact
                    ? "rgba(245, 158, 11, 0.95)"
                    : "rgba(245, 158, 11, 0.55)",
                color: "#111827",
                fontSize: 12,
                fontWeight: 600,
                boxShadow: "0 2px 8px rgba(0,0,0,0.35)",
                cursor: "pointer",
                maxWidth: 220,
              }}
              title={`@${note.frame}f: ${note.text}`}
              type="button"
            >
              <span>#{idx + 1}</span>
              {(exact || selected) && (
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {note.text}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  function RulerPinOverlay(props: TimelineRulerOverlayProps) {
    const state = useSyncExternalStore(subscribeStore, () => storeState);
    if (state.timelineId && state.timelineId !== props.timelineId) return null;

    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
        }}
      >
        {state.notes.map((note) => {
          const x = props.frameToX(note.frame);
          if (x < -8 || x > props.width + 8) return null;
          const selected = state.selectedId === note.id;
          return (
            <button
              key={note.id}
              onClick={(e) => {
                e.stopPropagation();
                setStore({ selectedId: note.id });
                void playback!.editor.seek(note.frame);
              }}
              style={{
                position: "absolute",
                left: x,
                bottom: 2,
                transform: "translateX(-50%)",
                width: selected ? 12 : 9,
                height: selected ? 12 : 9,
                borderRadius: "9999px",
                border: "1.5px solid #ffffff",
                backgroundColor: note.resolved ? "#22c55e" : "#f59e0b",
                pointerEvents: "auto",
                cursor: "pointer",
                padding: 0,
              }}
              title={`@${note.frame}f: ${note.text}`}
              type="button"
            />
          );
        })}
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "frame-review",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      ReviewPanel,
    ),
  );

  ctx.slots.inject("viewer.overlay", () =>
    ctx.slots.register(
      {
        id: "frame-review-viewer",
        name: "viewer.overlay",
      },
      ViewerAnnotationOverlay,
    ),
  );

  ctx.slots.inject("timeline.ruler.overlay", () =>
    ctx.slots.register(
      {
        id: "frame-review-ruler",
        name: "timeline.ruler.overlay",
      },
      RulerPinOverlay,
    ),
  );
}
