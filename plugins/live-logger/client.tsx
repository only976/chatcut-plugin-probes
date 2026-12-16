import "@chatcut/plugin/remote";
import type {
  PluginClientContext,
  TimelineRulerOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export const inject = [
  "project",
  "slots",
  "playback",
  "fileActions",
  "locale",
  "remote",
];

type LogTag = { id: string; label: string; color: string; hotkey: string };
type LogEvent = {
  id: string;
  frame: number;
  tagId: string;
  note: string;
  createdAt: number;
};

const COLORS = [
  "#10b981",
  "#f59e0b",
  "#3b82f6",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#64748b",
];

type OverlayState = {
  timelineId: string | null;
  events: LogEvent[];
  tags: LogTag[];
};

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

export function apply(ctx: PluginClientContext) {
  const { fileActions, locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !fileActions || !locale) return;

  const zh = {
    标题: "场记事件标记台",
    副标题:
      "边看边按热键打点，给每个事件补一句备注；事件自动同步到时间线标记，可点击跳回或导出 CSV 场记单。",
    播放: "播放",
    暂停: "暂停",
    上一帧: "上一帧",
    下一帧: "下一帧",
    记录标签: "记录当前帧",
    事件列表: "事件列表",
    无事件: "还没有事件。",
    步骤1: "点播放或拖动播放头",
    步骤2: "按数字键 1-4 给当前帧打标",
    步骤3: "点击事件可跳回并补备注",
    导出CSV: "导出 CSV",
    编辑标签: "编辑标签",
    完成编辑: "完成",
    添加标签: "＋ 添加标签",
    删除: "删除",
    已记录: "已记录",
    选中事件: "选中事件",
    备注占位: "补充这一帧的备注：发生了什么、为什么标记…（Enter 保存，Shift+Enter 换行）",
    备注已保存: "备注已保存",
    无备注: "＋ 添加备注（或按 N）",
    快捷键: "空格 播放/暂停 · 1-4 打标 · 点击事件跳转 · N 写备注",
    保存失败: "保存失败",
    同步失败: "同步时间线标记失败",
    导出成功: "导出成功",
    取消保存: "已取消保存",
    无导出事件: "还没有可导出的事件",
    加载失败: "读取场记数据失败",
    热键N: "+ 备注 (N)",
    标签备注: "备注",
  };
  locale.register("chatcut.live-logger", { en: zh, zh });
  const t = locale.bind("chatcut.live-logger");

  let overlay: OverlayState = { timelineId: null, events: [], tags: [] };
  const overlayListeners = new Set<() => void>();
  const subscribeOverlay = (fn: () => void) => {
    overlayListeners.add(fn);
    return () => {
      overlayListeners.delete(fn);
    };
  };
  const setOverlay = (next: OverlayState) => {
    overlay = next;
    for (const fn of overlayListeners) fn();
  };

  function LoggerRulerOverlay(props: TimelineRulerOverlayProps) {
    const state = useSyncExternalStore(subscribeOverlay, () => overlay);
    if (state.timelineId !== props.timelineId || state.events.length === 0) {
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
        {state.events.map((event, idx) => {
          const x = props.frameToX(event.frame);
          if (x < -10 || x > props.width + 10) return null;
          const tag = state.tags.find((item) => item.id === event.tagId);
          return (
            <button
              key={event.id}
              onClick={(clickEvent) => {
                clickEvent.stopPropagation();
                void playback!.editor.seek(event.frame);
              }}
              style={{
                position: "absolute",
                left: x,
                top: "50%",
                transform: "translate(-50%, -50%)",
                pointerEvents: "auto",
                width: 16,
                height: 16,
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.75)",
                padding: 0,
                cursor: "pointer",
                backgroundColor: tag?.color ?? "#f59e0b",
                color: "#ffffff",
                fontSize: 9,
                fontWeight: 700,
                lineHeight: "14px",
                textAlign: "center",
              }}
              title={`${tag?.label ?? "事件"} ${formatTime(event.frame, 30)}${event.note ? ` · ${event.note}` : ""}`}
              type="button"
            >
              {idx + 1}
            </button>
          );
        })}
      </div>
    );
  }

  function LiveLoggerPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);
    const editorSnap = useSyncExternalStore(
      playback!.editor.subscribe,
      playback!.editor.getSnapshot,
    );
    const timelineId = snap.state.timelineId;
    const fps = toFps(editorSnap.frameRate ?? snap.frameRate);

    const [tags, setTags] = useState<LogTag[]>([]);
    const [events, setEvents] = useState<LogEvent[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [noteDraft, setNoteDraft] = useState("");
    const [editingTags, setEditingTags] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [syncError, setSyncError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const noteRef = useRef<HTMLTextAreaElement | null>(null);

    useEffect(() => {
      setLoaded(false);
      setTags([]);
      setEvents([]);
      setSelectedId(null);
      setNoteDraft("");
      setEditingTags(false);
      setError(null);
      setSyncError(null);
      setStatus(null);
      void remote.liveLogger
        .loadState({ timelineId })
        .then((res) => {
          if (!res.ok) throw res.error;
          const normalized = res.value.events.map((event) => ({
            ...event,
            note: event.note ?? "",
          }));
          setTags(res.value.tags);
          setEvents(normalized);
          setSelectedId(normalized.length ? normalized[normalized.length - 1]!.id : null);
          setNoteDraft(normalized.length ? normalized[normalized.length - 1]!.note : "");
          setLoaded(true);
        })
        .catch((err) => {
          setLoaded(true);
          setError(
            `${t("加载失败")}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }, [timelineId]);

    useEffect(() => {
      setOverlay({ timelineId, events, tags });
    }, [timelineId, events, tags]);

    // Keep native timeline markers in sync with logger events (debounced).
    useEffect(() => {
      if (!loaded) return;
      const timer = setTimeout(() => {
        void remote.liveLogger
          .syncMarkers({ timelineId, events, tags })
          .then((res) => {
            if (!res.ok) setSyncError(`${t("同步失败")}: ${res.error.message}`);
            else setSyncError(null);
          })
          .catch((err) => {
            setSyncError(
              `${t("同步失败")}: ${err instanceof Error ? err.message : String(err)}`,
            );
          });
      }, 200);
      return () => clearTimeout(timer);
    }, [timelineId, events, tags, loaded]);

    function tagById(id: string): LogTag | undefined {
      return tags.find((tag) => tag.id === id);
    }

    function persistEvents(next: LogEvent[]) {
      setEvents(next);
      setError(null);
      void remote.liveLogger
        .saveEvents({ timelineId, events: next })
        .then((res) => {
          if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
        })
        .catch((err) => {
          setError(
            `${t("保存失败")}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }

    function selectEvent(event: LogEvent, seek: boolean) {
      setSelectedId(event.id);
      setNoteDraft(event.note ?? "");
      if (seek) void playback!.editor.seek(event.frame);
    }

    function addEvent(tag: LogTag) {
      if (!loaded) return;
      const frame = Math.max(0, Math.round(playback!.editor.getSnapshot().frame));
      const created: LogEvent = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        frame,
        tagId: tag.id,
        note: "",
        createdAt: Date.now(),
      };
      const next = [...events, created].sort(
        (a, b) => a.frame - b.frame || a.createdAt - b.createdAt,
      );
      persistEvents(next);
      setSelectedId(created.id);
      setNoteDraft("");
      setStatus(`${t("已记录")} ${tag.label} @ ${formatTime(frame, fps)}`);
    }

    function deleteEvent(id: string) {
      const next = events.filter((event) => event.id !== id);
      persistEvents(next);
      if (selectedId === id) {
        const fallback = next.length ? next[next.length - 1]! : null;
        setSelectedId(fallback?.id ?? null);
        setNoteDraft(fallback?.note ?? "");
      }
    }

    function saveNote() {
      if (!selectedId) return;
      const current = events.find((event) => event.id === selectedId);
      if (!current) return;
      const note = noteDraft.trim();
      if ((current.note ?? "") === note) {
        setNoteDraft(current.note ?? "");
        return;
      }
      const next = events.map((event) =>
        event.id === selectedId ? { ...event, note } : event,
      );
      persistEvents(next);
      setStatus(t("备注已保存"));
    }

    function updateTags(next: LogTag[]) {
      setTags(next);
      setError(null);
      void remote.liveLogger
        .saveTags({ timelineId, tags: next })
        .then((res) => {
          if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
          else setTags(res.value.tags);
        });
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
          if (editorSnap.playing) void playback!.editor.pause();
          else void playback!.editor.play();
          return;
        }
        if (event.key.toLowerCase() === "n") {
          event.preventDefault();
          if (!selectedId && events.length > 0) {
            const latest = events[events.length - 1]!;
            setSelectedId(latest.id);
            setNoteDraft(latest.note ?? "");
          }
          if (editorSnap.playing) void playback!.editor.pause();
          setTimeout(() => noteRef.current?.focus(), 0);
          return;
        }
        const matched = tags.find(
          (tag) => tag.hotkey.toLowerCase() === event.key.toLowerCase(),
        );
        if (matched) {
          event.preventDefault();
          addEvent(matched);
        }
      }
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    });

    async function exportCsv() {
      if (events.length === 0) {
        setError(t("无导出事件"));
        return;
      }
      const rows = [
        ["序号", "时间码", "帧", "标签", "备注", "记录时间"],
        ...events.map((item, idx) => [
          String(idx + 1),
          formatTime(item.frame, fps),
          String(item.frame),
          tagById(item.tagId)?.label ?? item.tagId,
          item.note ?? "",
          new Date(item.createdAt).toISOString(),
        ]),
      ];
      const csv = rows
        .map((row) =>
          row
            .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
            .join(","),
        )
        .join("\n");
      try {
        const saved = await fileActions!.save(
          {
            name: "场记事件.csv",
            mediaType: "text/csv",
            read: async () =>
              new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
          },
          "saveAs",
        );
        if (saved.status === "saved") setStatus(`${t("导出成功")}: ${saved.path}`);
        else if (saved.status === "cancelled") setStatus(t("取消保存"));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }

    const selectedEvent = events.find((event) => event.id === selectedId) ?? null;
    const selectedIndex = selectedEvent
      ? events.findIndex((event) => event.id === selectedEvent.id) + 1
      : 0;

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-2.5 overflow-hidden p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-ui-body font-medium">{t("标题")}</h2>
            <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Button onClick={() => void exportCsv()} size="compact" variant="outline">
              {t("导出CSV")}
            </Button>
            <Button
              onClick={() => setEditingTags((prev) => !prev)}
              size="compact"
              variant="ghost"
            >
              {editingTags ? t("完成编辑") : t("编辑标签")}
            </Button>
          </div>
        </div>

        {(error || status || syncError) && (
          <div
            className={
              error
                ? "border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-xs"
                : syncError
                  ? "border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-[11px]"
                  : "border-divider bg-surface-overlay text-text-secondary rounded-md border px-2.5 py-1.5 text-xs"
            }
          >
            {error ?? syncError ?? status}
          </div>
        )}

        <div className="border-divider bg-surface-overlay flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-2">
          <Button
            onClick={() => {
              if (editorSnap.playing) void playback!.editor.pause();
              else void playback!.editor.play();
            }}
            size="compact"
            variant="outline"
          >
            {editorSnap.playing ? t("暂停") : t("播放")}
          </Button>
          <Button
            onClick={() =>
              void playback!.editor.seek(Math.max(0, editorSnap.frame - 1))
            }
            size="compact"
            variant="ghost"
          >
            ‹
          </Button>
          <Button
            onClick={() =>
              void playback!.editor.seek(
                Math.min(
                  Math.max(0, editorSnap.durationFrames - 1),
                  editorSnap.frame + 1,
                ),
              )
            }
            size="compact"
            variant="ghost"
          >
            ›
          </Button>
          <span className="text-text-secondary text-ui-caption tabular-nums">
            {formatTime(editorSnap.frame, fps)} /{" "}
            {formatTime(Math.max(0, editorSnap.durationFrames - 1), fps)}
          </span>
          <span className="text-text-tertiary ml-auto text-[11px]">
            {t("快捷键")}
          </span>
        </div>

        {editingTags ? (
          <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
            {tags.map((tag, idx) => (
              <div className="flex items-center gap-1.5" key={tag.id}>
                <input
                  aria-label="标签名"
                  className="border-divider-strong bg-background text-text-primary rounded-control h-7 min-w-0 flex-1 border px-2 text-xs"
                  onChange={(event) => {
                    setTags(
                      tags.map((item) =>
                        item.id === tag.id
                          ? { ...item, label: event.target.value }
                          : item,
                      ),
                    );
                  }}
                  onBlur={(event) => {
                    updateTags(
                      tags.map((item) =>
                        item.id === tag.id
                          ? {
                              ...item,
                              label:
                                event.target.value.trim() || `标签 ${idx + 1}`,
                            }
                          : item,
                      ),
                    );
                  }}
                  value={tag.label}
                />
                <select
                  aria-label="热键"
                  className="border-divider-strong bg-background text-text-primary rounded-control h-7 w-16 border px-1.5 text-xs"
                  onChange={(event) =>
                    updateTags(
                      tags.map((item) =>
                        item.id === tag.id
                          ? { ...item, hotkey: event.target.value }
                          : item,
                      ),
                    )
                  }
                  value={tag.hotkey}
                >
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((key) => (
                    <option key={key} value={key}>
                      {key}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1">
                  {COLORS.map((color) => (
                    <button
                      aria-label={color}
                      className={
                        tag.color === color
                          ? "h-4 w-4 rounded-full ring-2 ring-white/70"
                          : "h-4 w-4 rounded-full opacity-60 hover:opacity-100"
                      }
                      key={color}
                      onClick={() =>
                        updateTags(
                          tags.map((item) =>
                            item.id === tag.id ? { ...item, color } : item,
                          ),
                        )
                      }
                      style={{ backgroundColor: color }}
                      type="button"
                    />
                  ))}
                </div>
                <button
                  className="text-text-tertiary hover:text-destructive px-1 text-xs"
                  onClick={() => updateTags(tags.filter((item) => item.id !== tag.id))}
                  title={t("删除")}
                  type="button"
                >
                  ×
                </button>
              </div>
            ))}
            {tags.length < 10 && (
              <Button
                onClick={() =>
                  updateTags([
                    ...tags,
                    {
                      id: `tag-${Date.now()}`,
                      label: `标签 ${tags.length + 1}`,
                      color: COLORS[tags.length % COLORS.length]!,
                      hotkey: String((tags.length + 1) % 10),
                    },
                  ])
                }
                size="compact"
                variant="ghost"
              >
                {t("添加标签")}
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <button
                className="border-divider bg-surface-overlay hover:bg-surface-elevated flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors"
                key={tag.id}
                onClick={() => addEvent(tag)}
                type="button"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: tag.color }}
                />
                <span className="font-medium">{tag.label}</span>
                <kbd className="border-divider-strong bg-background text-text-tertiary rounded border px-1.5 py-0.5 font-mono text-[10px]">
                  {tag.hotkey}
                </kbd>
              </button>
            ))}
          </div>
        )}

        {selectedEvent && !editingTags && (
          <div className="border-divider bg-surface-overlay space-y-1.5 rounded-lg border p-2.5">
            <div className="text-text-secondary flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2">
                <span className="text-text-tertiary tabular-nums">
                  {t("选中事件")} #{selectedIndex}
                </span>
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-medium text-white"
                  style={{
                    backgroundColor: tagById(selectedEvent.tagId)?.color ?? "#64748b",
                  }}
                >
                  {tagById(selectedEvent.tagId)?.label ?? selectedEvent.tagId}
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  {formatTime(selectedEvent.frame, fps)}
                </span>
              </span>
              <span className="text-text-tertiary text-[10px]">
                Enter 保存 · Shift+Enter 换行
              </span>
            </div>
            <textarea
              className="border-divider-strong bg-background text-text-primary rounded-control min-h-[64px] w-full resize-y border p-2 text-xs leading-relaxed outline-none focus:border-[var(--color-text-secondary)]"
              onBlur={() => saveNote()}
              onChange={(event) => setNoteDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  saveNote();
                  event.currentTarget.blur();
                } else if (event.key === "Escape") {
                  setNoteDraft(selectedEvent.note ?? "");
                  event.currentTarget.blur();
                }
              }}
              placeholder={t("备注占位")}
              ref={noteRef}
              value={noteDraft}
            />
          </div>
        )}

        <div className="border-divider flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border">
          <div className="border-divider bg-surface-overlay flex items-center justify-between border-b px-2.5 py-1.5 text-xs">
            <span className="font-medium">
              {t("事件列表")}{" "}
              <span className="text-text-tertiary tabular-nums">
                ({events.length})
              </span>
            </span>
            {events.length > 0 && !editingTags && (
              <button
                className="text-text-tertiary hover:text-text-primary text-[11px]"
                onClick={() => {
                  if (!selectedId && events.length > 0) {
                    const latest = events[events.length - 1]!;
                    setSelectedId(latest.id);
                    setNoteDraft(latest.note ?? "");
                  }
                  setTimeout(() => noteRef.current?.focus(), 0);
                }}
                type="button"
              >
                {t("热键N")}
              </button>
            )}
          </div>
          {events.length === 0 ? (
            <div className="text-text-tertiary flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs">
              <div className="text-base">◉</div>
              <div>{t("无事件")}</div>
              <div className="text-[11px] leading-relaxed opacity-80">
                1 {t("步骤1")} · 2 {t("步骤2")} · 3 {t("步骤3")}
              </div>
            </div>
          ) : (
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-1.5">
              {events.map((item, idx) => {
                const tag = tagById(item.tagId);
                const isSelected = item.id === selectedId;
                return (
                  <div
                    className={
                      isSelected
                        ? "border-divider-strong bg-surface-elevated group flex cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-xs transition-colors"
                        : "hover:bg-surface-elevated group flex cursor-pointer items-start gap-2 rounded-md border border-transparent px-2 py-1.5 text-xs transition-colors"
                    }
                    key={item.id}
                    onClick={() => selectEvent(item, true)}
                  >
                    <span className="text-text-tertiary mt-0.5 w-5 shrink-0 text-right text-[11px] tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] tabular-nums">
                          {formatTime(item.frame, fps)}
                        </span>
                        <span
                          className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium text-white"
                          style={{ backgroundColor: tag?.color ?? "#64748b" }}
                        >
                          {tag?.label ?? item.tagId}
                        </span>
                        <span className="text-text-tertiary text-[11px] tabular-nums">
                          第 {item.frame} 帧
                        </span>
                      </div>
                      <div
                        className={
                          item.note?.trim()
                            ? "text-text-secondary mt-1 line-clamp-2 text-[11px] leading-relaxed"
                            : "text-text-tertiary/70 mt-1 text-[11px] italic"
                        }
                      >
                        {item.note?.trim() ? item.note : t("无备注")}
                      </div>
                    </div>
                    <button
                      className="text-text-tertiary hover:text-destructive mt-0.5 px-1 text-xs opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={(event) => {
                        event.stopPropagation();
                        deleteEvent(item.id);
                      }}
                      title={t("删除")}
                      type="button"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "live-logger",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      LiveLoggerPanel,
    ),
  );

  ctx.slots.inject("timeline.ruler.overlay", () =>
    ctx.slots.register(
      {
        id: "live-logger-ruler",
        name: "timeline.ruler.overlay",
      },
      LoggerRulerOverlay,
    ),
  );
}
