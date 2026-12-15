import "@chatcut/plugin/remote";
import type { PluginClientContext } from "@chatcut/plugin";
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

type LogTag = { id: string; label: string; color: string; hotkey: string };
type LogEvent = { id: string; frame: number; tagId: string; createdAt: number };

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
    副标题: "边看边按热键给当前帧打标签；事件自动记录，点击可跳回。",
    播放: "播放",
    暂停: "暂停",
    上一帧: "上一帧",
    下一帧: "下一帧",
    记录标签: "按数字键或点击标签记录",
    事件列表: "事件",
    无事件: "播放素材，按数字键或点击上方标签给当前帧打标。",
    步骤1: "点播放或拖动播放头",
    步骤2: "按标签对应数字键记录当前帧",
    步骤3: "点击事件跳回对应画面",
    导出CSV: "导出 CSV",
    编辑标签: "编辑标签",
    完成编辑: "完成",
    添加标签: "＋ 添加标签",
    标签名: "标签名",
    热键: "热键",
    删除: "删除",
    已记录: "已记录",
    保存失败: "保存失败",
    导出成功: "导出成功",
    取消保存: "已取消保存",
    无导出事件: "还没有可导出的事件",
  };
  locale.register("chatcut.live-logger", { en: zh, zh });
  const t = locale.bind("chatcut.live-logger");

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
    const [editingTags, setEditingTags] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);

    useEffect(() => {
      setLoaded(false);
      setError(null);
      setStatus(null);
      setEditingTags(false);
      void remote.liveLogger
        .loadState({ timelineId })
        .then((res) => {
          if (!res.ok) throw res.error;
          setTags(res.value.tags);
          setEvents(res.value.events);
          setLoaded(true);
        })
        .catch((err) => {
          setLoaded(true);
          setError(err instanceof Error ? err.message : String(err));
        });
    }, [timelineId]);

    function tagById(id: string): LogTag | undefined {
      return tags.find((tag) => tag.id === id);
    }

    function recordEvent(tag: LogTag) {
      if (!loaded) return;
      const frame = Math.max(0, Math.round(playback!.editor.getSnapshot().frame));
      const next: LogEvent[] = [
        ...events,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          frame,
          tagId: tag.id,
          createdAt: Date.now(),
        },
      ].sort((a, b) => a.frame - b.frame || a.createdAt - b.createdAt);
      setEvents(next);
      setStatus(`${t("已记录")} ${tag.label} @ ${formatTime(frame, fps)}`);
      setError(null);
      void remote.liveLogger
        .saveEvents({ timelineId, events: next })
        .then((res) => {
          if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
        });
    }

    function deleteEvent(id: string) {
      const next = events.filter((event) => event.id !== id);
      setEvents(next);
      void remote.liveLogger
        .saveEvents({ timelineId, events: next })
        .then((res) => {
          if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
        });
    }

    function updateTags(next: LogTag[]) {
      setTags(next);
      setError(null);
      void remote.liveLogger
        .saveTags({ timelineId, tags: next })
        .then((res) => {
          if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
          else {
            setTags(res.value.tags);
            setEvents(res.value.events);
          }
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
        const matched = tags.find(
          (tag) => tag.hotkey.toLowerCase() === event.key.toLowerCase(),
        );
        if (matched) {
          event.preventDefault();
          recordEvent(matched);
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
        ["序号", "时间码", "帧", "标签", "记录时间"],
        ...events.map((item, idx) => [
          String(idx + 1),
          formatTime(item.frame, fps),
          String(item.frame),
          tagById(item.tagId)?.label ?? item.tagId,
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

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-2.5 overflow-hidden p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-ui-body font-medium">{t("标题")}</h2>
            <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Button
              onClick={() => void exportCsv()}
              size="compact"
              variant="outline"
            >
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

        {(error || status) && (
          <div
            className={
              error
                ? "border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-xs"
                : "border-divider bg-surface-overlay text-text-secondary rounded-md border px-2.5 py-1.5 text-xs"
            }
          >
            {error ?? status}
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
            {t("记录标签")}
          </span>
        </div>

        {editingTags ? (
          <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
            {tags.map((tag, idx) => (
              <div className="flex items-center gap-1.5" key={tag.id}>
                <input
                  aria-label={t("标签名")}
                  className="border-divider-strong bg-background text-text-primary rounded-control h-7 min-w-0 flex-1 border px-2 text-xs"
                  onChange={(event) => {
                    const next = tags.map((item) =>
                      item.id === tag.id
                        ? { ...item, label: event.target.value }
                        : item,
                    );
                    setTags(next);
                  }}
                  onBlur={(event) => {
                    const next = tags.map((item) =>
                      item.id === tag.id
                        ? {
                            ...item,
                            label:
                              event.target.value.trim() || `标签 ${idx + 1}`,
                          }
                        : item,
                    );
                    updateTags(next);
                  }}
                  value={tag.label}
                />
                <select
                  aria-label={t("热键")}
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
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map(
                    (key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ),
                  )}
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
                  onClick={() =>
                    updateTags(tags.filter((item) => item.id !== tag.id))
                  }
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
                      hotkey: String(tags.length + 1),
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
                onClick={() => recordEvent(tag)}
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

        <div className="border-divider flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border">
          <div className="border-divider bg-surface-overlay flex items-center justify-between border-b px-2.5 py-1.5 text-xs">
            <span className="font-medium">
              {t("事件列表")}{" "}
              <span className="text-text-tertiary tabular-nums">
                ({events.length})
              </span>
            </span>
            {events.length > 0 && (
              <span className="text-text-tertiary text-[11px]">
                点击任意事件跳回当前帧
              </span>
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
                return (
                  <div
                    className="group hover:bg-surface-elevated flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors"
                    key={item.id}
                    onClick={() => void playback!.editor.seek(item.frame)}
                  >
                    <span className="text-text-tertiary w-5 shrink-0 text-right text-[11px] tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="w-16 shrink-0 font-mono text-[11px] tabular-nums">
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
                    <button
                      className="text-text-tertiary hover:text-destructive ml-auto px-1 text-xs opacity-0 transition-opacity group-hover:opacity-100"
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
}
