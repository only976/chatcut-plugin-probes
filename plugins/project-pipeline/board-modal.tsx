import { Button } from "@chatcut/ui/button";
import {
  type DragEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type BoardProjectEntry,
  type ChecklistItem,
  PIPELINE_STAGES,
  PRIORITY_LEVELS,
  type PipelineFilterMode,
  type PipelineStageId,
  type PriorityId,
  type ProjectPipelineRecord,
  TARGET_PLATFORMS,
  type TargetPlatformId,
  checklistProgress,
  classifyDeadline,
  createDefaultRecord,
  formatDurationShort,
  formatLocalDateOffset,
  formatPipelineCsv,
  formatPipelineMarkdownReport,
  getPriorityMeta,
  getStageMeta,
  matchesPipelineFilter,
  sortProjectsForSchedule,
  totalOpenReviews,
} from "./shared";

export type TranslatorFn = (
  key: string,
  params?: Record<string, string | number>,
) => string;

export function formatDeadlineLabel(
  dueDate: string,
  t: TranslatorFn,
  now?: Date,
): { text: string; bg: string; fg: string; border: string } | null {
  const dl = classifyDeadline(dueDate, now);
  if (dl.status === "none") return null;
  if (dl.status === "overdue") {
    return {
      text: t("已逾期 {n} 天", { n: Math.abs(dl.daysDelta) }),
      bg: "rgba(239,68,68,0.14)",
      fg: "rgb(220,38,38)",
      border: "rgba(239,68,68,0.34)",
    };
  }
  if (dl.status === "today") {
    return {
      text: t("今天到期"),
      bg: "rgba(245,158,11,0.18)",
      fg: "rgb(217,119,6)",
      border: "rgba(245,158,11,0.4)",
    };
  }
  if (dl.status === "soon") {
    return {
      text: t("剩 {n} 天", { n: dl.daysDelta }),
      bg: "rgba(245,158,11,0.12)",
      fg: "rgb(217,119,6)",
      border: "rgba(245,158,11,0.3)",
    };
  }
  return {
    text: dueDate.slice(5),
    bg: "rgba(100,116,139,0.1)",
    fg: "var(--text-secondary)",
    border: "var(--divider)",
  };
}

function localizedChecklistLabel(item: ChecklistItem, t: TranslatorFn): string {
  if (item.isDefault) {
    const key = `checklist.${item.id}`;
    const translated = t(key);
    if (translated !== key) return translated;
  }
  return item.label;
}

export function ProjectDetailDrawer({
  projectId,
  projectName,
  record,
  existingClients,
  showOpenButton,
  onClose,
  onSave,
  onClear,
  onOpenProject,
  t,
}: {
  projectId: string;
  projectName: string;
  record: ProjectPipelineRecord | null;
  existingClients: readonly string[];
  showOpenButton: boolean;
  onClose: () => void;
  onSave: (patch: {
    stage: PipelineStageId;
    priority: PriorityId;
    client: string;
    platform: TargetPlatformId;
    dueDate: string;
    tags: string[];
    notes: string;
    pinned: boolean;
    checklist: ChecklistItem[];
  }) => Promise<void>;
  onClear: () => Promise<void>;
  onOpenProject?: () => void;
  t: TranslatorFn;
}) {
  const initial = useMemo(
    () => record ?? createDefaultRecord(projectId),
    [projectId, record],
  );
  const [stage, setStage] = useState<PipelineStageId>(initial.stage);
  const [priority, setPriority] = useState<PriorityId>(initial.priority);
  const [client, setClient] = useState(initial.client);
  const [platform, setPlatform] = useState<TargetPlatformId>(initial.platform);
  const [dueDate, setDueDate] = useState(initial.dueDate);
  const [tags, setTags] = useState<string[]>(initial.tags);
  const [tagDraft, setTagDraft] = useState("");
  const [notes, setNotes] = useState(initial.notes);
  const [pinned, setPinned] = useState(initial.pinned);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(initial.checklist);
  const [checkDraft, setCheckDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const src = record ?? createDefaultRecord(projectId);
    setStage(src.stage);
    setPriority(src.priority);
    setClient(src.client);
    setPlatform(src.platform);
    setDueDate(src.dueDate);
    setTags(src.tags);
    setNotes(src.notes);
    setPinned(src.pinned);
    setChecklist(src.checklist);
  }, [projectId, record?.updatedAt]);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || typeof el.showPopover !== "function") return;
    el.setAttribute("popover", "manual");
    try {
      el.showPopover();
    } catch {
      // already open
    }
    return () => {
      try {
        el.hidePopover?.();
      } catch {
        // ignore
      }
      el.removeAttribute("popover");
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const dl = formatDeadlineLabel(dueDate, t);
  const ck = checklistProgress(checklist);
  const metrics = record?.metrics ?? null;
  const openCount = totalOpenReviews(record);

  async function handleSave() {
    setSaving(true);
    try {
      const pendingTag = tagDraft.trim().slice(0, 24);
      const nextTags =
        pendingTag && !tags.includes(pendingTag)
          ? [...tags, pendingTag].slice(0, 12)
          : tags;
      await onSave({
        stage,
        priority,
        client: client.trim(),
        platform,
        dueDate,
        tags: nextTags,
        notes,
        pinned,
        checklist,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function addTag() {
    const next = tagDraft.trim().slice(0, 24);
    if (!next || tags.includes(next)) {
      setTagDraft("");
      return;
    }
    setTags((prev) => [...prev, next].slice(0, 12));
    setTagDraft("");
  }

  function addChecklistItem() {
    const label = checkDraft.trim().slice(0, 80);
    if (!label) return;
    setChecklist((prev) => [
      ...prev,
      { id: `custom-${Date.now().toString(36)}-${prev.length}`, label, done: false },
    ]);
    setCheckDraft("");
  }

  const clientListId = `pp-clients-${projectId.slice(0, 8)}`;

  return (
    <div
      className="fixed inset-0 z-[99950] flex justify-end"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      ref={rootRef}
      style={{
        position: "fixed",
        inset: "40px 0 0 0",
        width: "100vw",
        height: "calc(100vh - 40px)",
        maxWidth: "none",
        maxHeight: "none",
        margin: 0,
        padding: 0,
        border: 0,
        display: "flex",
        justifyContent: "flex-end",
        alignItems: "stretch",
        background: "rgba(0,0,0,0.34)",
        color: "var(--text-primary)",
        boxSizing: "border-box",
        zIndex: 99950,
      }}
    >
      <div
        className="bg-background border-divider flex h-full flex-col border-l shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 440,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "var(--background)",
          borderLeft: "1px solid var(--divider)",
          boxSizing: "border-box",
        }}
      >
        {/* Header */}
        <div className="border-divider flex shrink-0 items-center gap-2 border-b px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-text-tertiary text-[10px] font-medium uppercase tracking-wide">
              {t("项目看板")}
            </div>
            <div className="truncate text-sm font-semibold" title={projectName}>
              {projectName}
            </div>
          </div>
          <button
            className="border-divider hover:bg-surface-tint rounded-control border px-2 py-1 text-xs"
            onClick={() => setPinned((v) => !v)}
            style={{
              color: pinned ? "#d97706" : "var(--text-secondary)",
              borderColor: pinned ? "rgba(245,158,11,0.45)" : undefined,
              backgroundColor: pinned ? "rgba(245,158,11,0.12)" : undefined,
            }}
            title={pinned ? t("取消置顶") : t("星标置顶")}
            type="button"
          >
            {pinned ? "★" : "☆"}
          </button>
          <button
            aria-label={t("关闭")}
            className="text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded-control px-2 py-1 text-sm"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        {/* Single scrollable body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
          {/* Stage */}
          <div className="space-y-1.5">
            <label className="text-text-secondary block text-[11px] font-medium">
              {t("阶段")}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {PIPELINE_STAGES.map((s) => {
                const active = stage === s.id;
                return (
                  <button
                    className="flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors"
                    key={s.id}
                    onClick={() => setStage(s.id)}
                    style={{
                      backgroundColor: active ? s.bg : "var(--surface-overlay)",
                      borderColor: active ? s.color : "var(--divider)",
                      color: active ? s.color : "var(--text-secondary)",
                    }}
                    type="button"
                  >
                    <span
                      className="inline-block h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="truncate">{t(`stage.${s.id}`)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Priority */}
          <div className="space-y-1.5">
            <label className="text-text-secondary block text-[11px] font-medium">
              {t("优先级")}
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {PRIORITY_LEVELS.map((p) => {
                const active = priority === p.id;
                return (
                  <button
                    className="rounded-md border px-2 py-1 text-[11px] font-medium transition-colors"
                    key={p.id}
                    onClick={() => setPriority(p.id)}
                    style={{
                      backgroundColor: active
                        ? `${p.color}20`
                        : "var(--surface-overlay)",
                      borderColor: active ? p.color : "var(--divider)",
                      color: active ? p.color : "var(--text-secondary)",
                    }}
                    type="button"
                  >
                    {t(`priority.${p.id}`)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Client & Platform */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-text-secondary block text-[11px] font-medium">
                {t("客户/频道")}
              </label>
              <input
                className="border-divider bg-surface-overlay text-text-primary focus:border-primary w-full rounded-md border px-2 py-1.5 text-xs outline-none"
                list={clientListId}
                onChange={(e) => setClient(e.target.value)}
                placeholder={t("例如：某品牌 / 日更频道")}
                type="text"
                value={client}
              />
              <datalist id={clientListId}>
                {existingClients.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1">
              <label className="text-text-secondary block text-[11px] font-medium">
                {t("平台")}
              </label>
              <select
                className="border-divider bg-surface-overlay text-text-primary focus:border-primary w-full rounded-md border px-2 py-1.5 text-xs outline-none"
                onChange={(e) => setPlatform(e.target.value as TargetPlatformId)}
                value={platform}
              >
                {TARGET_PLATFORMS.map((pl) => (
                  <option key={pl.id || "none"} value={pl.id}>
                    {t(pl.id ? `platform.${pl.id}` : "platform.none")}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Due date */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-text-secondary text-[11px] font-medium">
                {t("截止日期")}
              </label>
              {dl ? (
                <span
                  className="rounded-full border px-1.5 py-0.5 text-[10px] font-medium"
                  style={{
                    backgroundColor: dl.bg,
                    color: dl.fg,
                    borderColor: dl.border,
                  }}
                >
                  {dl.text}
                </span>
              ) : null}
            </div>
            <input
              className="border-divider bg-surface-overlay text-text-primary focus:border-primary w-full rounded-md border px-2 py-1.5 text-xs outline-none"
              onChange={(e) => setDueDate(e.target.value)}
              type="date"
              value={dueDate}
            />
            <div className="flex flex-wrap gap-1">
              {[
                { label: t("今天"), offset: 0 },
                { label: t("明天"), offset: 1 },
                { label: t("+3天"), offset: 3 },
                { label: t("+7天"), offset: 7 },
              ].map((preset) => (
                <button
                  className="border-divider bg-surface-overlay text-text-secondary hover:text-text-primary hover:bg-surface-tint rounded border px-2 py-0.5 text-[10px]"
                  key={preset.offset}
                  onClick={() => setDueDate(formatLocalDateOffset(preset.offset))}
                  type="button"
                >
                  {preset.label}
                </button>
              ))}
              {dueDate ? (
                <button
                  className="border-divider text-text-tertiary hover:text-text-primary rounded border px-2 py-0.5 text-[10px]"
                  onClick={() => setDueDate("")}
                  type="button"
                >
                  {t("清除")}
                </button>
              ) : null}
            </div>
          </div>

          {/* Tags */}
          <div className="space-y-1.5">
            <label className="text-text-secondary block text-[11px] font-medium">
              {t("标签")}
            </label>
            <div className="flex flex-wrap gap-1">
              {tags.map((tag) => (
                <span
                  className="bg-surface-elevated border-divider text-text-secondary inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px]"
                  key={tag}
                >
                  #{tag}
                  <button
                    className="text-text-tertiary hover:text-text-primary"
                    onClick={() =>
                      setTags((prev) => prev.filter((item) => item !== tag))
                    }
                    type="button"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                className="border-divider bg-surface-overlay text-text-primary focus:border-primary min-w-0 flex-1 rounded-md border px-2 py-1 text-xs outline-none"
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder={t("输入标签回车添加")}
                type="text"
                value={tagDraft}
              />
              <Button onClick={addTag} size="compact" variant="secondary">
                {t("添加")}
              </Button>
            </div>
          </div>

          {/* Checklist */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-text-secondary text-[11px] font-medium">
                {t("交付清单")}
              </label>
              <span className="text-text-tertiary text-[10px] tabular-nums">
                {ck.done}/{ck.total}
              </span>
            </div>
            <div className="bg-surface-elevated h-1.5 overflow-hidden rounded-full">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.round(ck.ratio * 100)}%`,
                  backgroundColor: ck.done === ck.total && ck.total > 0 ? "#059669" : "#4f46e5",
                }}
              />
            </div>
            <div className="space-y-1">
              {checklist.map((item) => (
                <div
                  className="bg-surface-overlay border-divider flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs"
                  key={item.id}
                >
                  <input
                    checked={item.done}
                    className="h-3.5 w-3.5 accent-emerald-600"
                    onChange={() =>
                      setChecklist((prev) =>
                        prev.map((row) =>
                          row.id === item.id ? { ...row, done: !row.done } : row,
                        ),
                      )
                    }
                    type="checkbox"
                  />
                  <span
                    className={`min-w-0 flex-1 truncate ${item.done ? "text-text-tertiary line-through" : "text-text-primary"}`}
                  >
                    {localizedChecklistLabel(item, t)}
                  </span>
                  {!item.isDefault ? (
                    <button
                      aria-label={t("删除检查项")}
                      className="text-text-tertiary hover:text-text-primary px-1 text-xs"
                      onClick={() =>
                        setChecklist((prev) =>
                          prev.filter((row) => row.id !== item.id),
                        )
                      }
                      type="button"
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                className="border-divider bg-surface-overlay text-text-primary focus:border-primary min-w-0 flex-1 rounded-md border px-2 py-1 text-xs outline-none"
                onChange={(e) => setCheckDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addChecklistItem();
                  }
                }}
                placeholder={t("添加交付项…")}
                type="text"
                value={checkDraft}
              />
              <Button onClick={addChecklistItem} size="compact" variant="secondary">
                {t("添加")}
              </Button>
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label className="text-text-secondary block text-[11px] font-medium">
              {t("备注")}
            </label>
            <textarea
              className="border-divider bg-surface-overlay text-text-primary focus:border-primary w-full resize-y rounded-md border px-2.5 py-2 text-xs leading-relaxed outline-none"
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("记录需求、修改要点、交付要求或链接…")}
              rows={3}
              value={notes}
            />
          </div>

          {/* Synced metrics */}
          <div className="border-divider bg-surface-overlay rounded-lg border p-2.5">
            <div className="text-text-secondary mb-1 text-[11px] font-medium">
              {t("工程摘要")}
            </div>
            {metrics ? (
              <div className="text-text-tertiary flex flex-wrap gap-1.5 text-[10px]">
                <span className="bg-surface-elevated rounded px-1.5 py-0.5 tabular-nums">
                  {t("时长 {dur}", { dur: formatDurationShort(metrics.durationSec) })}
                </span>
                {metrics.width > 0 && metrics.height > 0 ? (
                  <span className="bg-surface-elevated rounded px-1.5 py-0.5 tabular-nums">
                    {metrics.width}×{metrics.height}
                  </span>
                ) : null}
                <span className="bg-surface-elevated rounded px-1.5 py-0.5 tabular-nums">
                  {t("{n} 个素材", { n: metrics.assetCount })}
                </span>
                <span
                  className="rounded px-1.5 py-0.5 tabular-nums"
                  style={{
                    backgroundColor:
                      metrics.openCutReviews > 0
                        ? "rgba(245,158,11,0.16)"
                        : "var(--surface-elevated)",
                    color: metrics.openCutReviews > 0 ? "#d97706" : undefined,
                  }}
                >
                  {t("成片审阅 {n}", { n: metrics.openCutReviews })}
                </span>
                <span
                  className="rounded px-1.5 py-0.5 tabular-nums"
                  style={{
                    backgroundColor:
                      metrics.openAssetReviews > 0
                        ? "rgba(245,158,11,0.16)"
                        : "var(--surface-elevated)",
                    color: metrics.openAssetReviews > 0 ? "#d97706" : undefined,
                  }}
                >
                  {t("素材审阅 {n}", { n: metrics.openAssetReviews })}
                </span>
                {openCount > 0 ? (
                  <span
                    className="rounded px-1.5 py-0.5 font-medium"
                    style={{
                      backgroundColor: "rgba(245,158,11,0.18)",
                      color: "#b45309",
                    }}
                  >
                    {t("待改 {n}", { n: openCount })}
                  </span>
                ) : null}
              </div>
            ) : (
              <div className="text-text-tertiary text-[11px]">
                {t("打开项目后自动同步时长与审片数")}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-divider bg-background flex shrink-0 items-center justify-between gap-2 border-t px-4 py-2.5">
          <div>
            {record?.hasUserMeta ? (
              <button
                className="text-text-tertiary hover:text-red-500 text-[11px]"
                onClick={() => {
                  if (
                    window.confirm(
                      t("确认清除该项目的看板状态、标签与备注？（不会删除项目本身）"),
                    )
                  ) {
                    void onClear().then(() => onClose());
                  }
                }}
                type="button"
              >
                {t("清除状态")}
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {showOpenButton && onOpenProject ? (
              <Button
                onClick={() => {
                  onOpenProject();
                  onClose();
                }}
                size="compact"
                variant="secondary"
              >
                {t("打开项目")}
              </Button>
            ) : null}
            <Button
              disabled={saving}
              onClick={() => void handleSave()}
              size="compact"
              variant="default"
            >
              {t("保存")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PipelineBoardModal({
  entries,
  editingProjectId,
  onSelectEdit,
  onClose,
  onOpenProject,
  onSetStage,
  onUpsert,
  onTogglePin,
  t,
}: {
  entries: readonly BoardProjectEntry[];
  editingProjectId: string | null;
  onSelectEdit: (projectId: string | null) => void;
  onClose: () => void;
  onOpenProject: (projectId: string) => void;
  onSetStage: (projectId: string, stage: PipelineStageId) => Promise<void>;
  onUpsert: (
    projectId: string,
    patch: { priority?: PriorityId },
  ) => Promise<void>;
  onTogglePin: (projectId: string) => Promise<void>;
  t: TranslatorFn;
}) {
  const [viewMode, setViewMode] = useState<"kanban" | "schedule">("kanban");
  const [query, setQuery] = useState("");
  const [quickMode, setQuickMode] = useState<PipelineFilterMode>("all");
  const [clientFilter, setClientFilter] = useState("__all__");
  const [platformFilter, setPlatformFilter] = useState("__all__");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<PipelineStageId | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = overlayRef.current;
    if (!el || typeof el.showPopover !== "function") return;
    el.setAttribute("popover", "manual");
    try {
      el.showPopover();
    } catch {
      // already open
    }
    return () => {
      try {
        el.hidePopover?.();
      } catch {
        // ignore
      }
      el.removeAttribute("popover");
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== "Escape") return;
      if (editingProjectId) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingProjectId, onClose]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const clients = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.record?.client) set.add(e.record.client);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const filtered = useMemo(
    () =>
      entries.filter((entry) =>
        matchesPipelineFilter(entry, entry.record, {
          mode: quickMode,
          query,
          client: clientFilter,
          platform: platformFilter,
        }),
      ),
    [clientFilter, entries, platformFilter, query, quickMode],
  );

  const scheduleRows = useMemo(
    () => sortProjectsForSchedule(filtered),
    [filtered],
  );

  const kpis = useMemo(() => {
    let active = 0;
    let inReview = 0;
    let urgentDue = 0;
    let openReviews = 0;
    for (const e of entries) {
      const stage = e.record?.stage ?? "backlog";
      if (stage === "ingest" || stage === "editing" || stage === "review") {
        active += 1;
      }
      if (stage === "review") inReview += 1;
      if (stage !== "delivered" && e.record?.dueDate) {
        const dl = classifyDeadline(e.record.dueDate);
        if (dl.status === "overdue" || dl.status === "today") {
          urgentDue += 1;
        }
      }
      openReviews += totalOpenReviews(e.record);
    }
    return {
      total: entries.length,
      active,
      inReview,
      urgentDue,
      openReviews,
    };
  }, [entries]);

  const hasFilters =
    Boolean(query.trim()) ||
    quickMode !== "all" ||
    clientFilter !== "__all__" ||
    platformFilter !== "__all__";

  async function copyExport(kind: "md" | "csv") {
    const text =
      kind === "md"
        ? formatPipelineMarkdownReport(filtered, t)
        : formatPipelineCsv(filtered, t);
    try {
      await navigator.clipboard.writeText(text);
      setToast(
        kind === "md"
          ? t("已复制 Markdown 汇总")
          : t("已复制 CSV 表格"),
      );
    } catch {
      setToast(t("复制失败"));
    }
  }

  function handleDrop(stage: PipelineStageId, event: DragEvent) {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain") || dragId;
    setDragOverStage(null);
    setDragId(null);
    if (!id) return;
    void onSetStage(id, stage);
  }

  return (
    <div
      className="bg-background text-text-primary flex flex-col overflow-hidden"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      ref={overlayRef}
      style={{
        position: "fixed",
        inset: "40px 0 0 0",
        width: "100vw",
        height: "calc(100vh - 40px)",
        maxWidth: "none",
        maxHeight: "none",
        margin: 0,
        padding: 0,
        border: 0,
        display: "flex",
        flexDirection: "column",
        borderTop: "1px solid var(--divider)",
        zIndex: 99900,
        boxSizing: "border-box",
      }}
    >
      {/* Header */}
      <div className="border-divider bg-background flex shrink-0 flex-wrap items-center gap-3 border-b px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{t("项目看板")}</span>
          <span className="text-text-tertiary text-[10px]">v0.1.1</span>
        </div>

        {/* KPI pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="bg-surface-overlay border-divider text-text-secondary rounded-md border px-2 py-0.5 tabular-nums">
            {t("总项目")} {kpis.total}
          </span>
          <span className="bg-surface-overlay border-divider text-text-secondary rounded-md border px-2 py-0.5 tabular-nums">
            {t("进行中")} {kpis.active}
          </span>
          <span
            className="rounded-md border px-2 py-0.5 tabular-nums"
            style={{
              backgroundColor:
                kpis.inReview > 0
                  ? "rgba(245,158,11,0.14)"
                  : "var(--surface-overlay)",
              borderColor:
                kpis.inReview > 0 ? "rgba(245,158,11,0.34)" : "var(--divider)",
              color: kpis.inReview > 0 ? "#d97706" : "var(--text-secondary)",
            }}
          >
            {t("审片中")} {kpis.inReview}
          </span>
          <span
            className="rounded-md border px-2 py-0.5 tabular-nums"
            style={{
              backgroundColor:
                kpis.urgentDue > 0
                  ? "rgba(239,68,68,0.14)"
                  : "var(--surface-overlay)",
              borderColor:
                kpis.urgentDue > 0 ? "rgba(239,68,68,0.34)" : "var(--divider)",
              color: kpis.urgentDue > 0 ? "#dc2626" : "var(--text-secondary)",
            }}
          >
            {t("逾期/今日")} {kpis.urgentDue}
          </span>
          {kpis.openReviews > 0 ? (
            <span
              className="rounded-md border px-2 py-0.5 font-medium tabular-nums"
              style={{
                backgroundColor: "rgba(245,158,11,0.16)",
                borderColor: "rgba(245,158,11,0.36)",
                color: "#b45309",
              }}
            >
              {t("待改审片")} {kpis.openReviews}
            </span>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <div className="border-divider bg-surface-overlay inline-flex rounded-md border p-0.5">
            <button
              className={
                viewMode === "kanban"
                  ? "bg-surface-elevated text-text-primary rounded px-2.5 py-1 text-[11px] font-medium shadow-sm"
                  : "text-text-secondary hover:text-text-primary rounded px-2.5 py-1 text-[11px]"
              }
              onClick={() => setViewMode("kanban")}
              type="button"
            >
              {t("看板视图")}
            </button>
            <button
              className={
                viewMode === "schedule"
                  ? "bg-surface-elevated text-text-primary rounded px-2.5 py-1 text-[11px] font-medium shadow-sm"
                  : "text-text-secondary hover:text-text-primary rounded px-2.5 py-1 text-[11px]"
              }
              onClick={() => setViewMode("schedule")}
              type="button"
            >
              {t("排期表")}
            </button>
          </div>
          <Button
            onClick={() => void copyExport("md")}
            size="compact"
            variant="secondary"
          >
            {t("导出Markdown")}
          </Button>
          <Button
            onClick={() => void copyExport("csv")}
            size="compact"
            variant="secondary"
          >
            {t("导出CSV")}
          </Button>
          <Button onClick={onClose} size="compact" variant="ghost">
            {t("关闭")} (Esc)
          </Button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="border-divider bg-surface-overlay flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
        <input
          className="border-divider bg-background text-text-primary focus:border-primary rounded-md border px-2.5 py-1 text-xs outline-none"
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("搜索项目名、客户、标签或备注…")}
          style={{ width: 280, maxWidth: "100%" }}
          type="text"
          value={query}
        />
        <select
          className="border-divider bg-background text-text-primary rounded-md border px-2 py-1 text-xs outline-none"
          onChange={(e) => setClientFilter(e.target.value)}
          value={clientFilter}
        >
          <option value="__all__">{t("全部客户")}</option>
          {clients.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          className="border-divider bg-background text-text-primary rounded-md border px-2 py-1 text-xs outline-none"
          onChange={(e) => setPlatformFilter(e.target.value)}
          value={platformFilter}
        >
          <option value="__all__">{t("全部平台")}</option>
          {TARGET_PLATFORMS.filter((p) => p.id).map((pl) => (
            <option key={pl.id} value={pl.id}>
              {t(`platform.${pl.id}`)}
            </option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: "due_soon", label: t("临期或逾期") },
              { id: "open_reviews", label: t("有待改审片") },
              { id: "pinned", label: t("星标项目") },
              { id: "active_only", label: t("隐藏已交付") },
            ] as const
          ).map((chip) => {
            const active = quickMode === chip.id;
            return (
              <button
                className={
                  active
                    ? "border-primary bg-primary/15 text-primary rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                    : "border-divider bg-background text-text-secondary hover:text-text-primary rounded-full border px-2.5 py-0.5 text-[11px]"
                }
                key={chip.id}
                onClick={() =>
                  setQuickMode((prev) => (prev === chip.id ? "all" : chip.id))
                }
                type="button"
              >
                {chip.label}
              </button>
            );
          })}
          {hasFilters ? (
            <button
              className="text-text-tertiary hover:text-text-primary px-1.5 text-[11px] underline"
              onClick={() => {
                setQuery("");
                setQuickMode("all");
                setClientFilter("__all__");
                setPlatformFilter("__all__");
              }}
              type="button"
            >
              {t("重置筛选")}
            </button>
          ) : null}
        </div>

        <span className="text-text-tertiary ml-auto text-[11px]">
          {viewMode === "kanban" ? t("拖拽卡片跨列调整阶段") : ""}
        </span>
      </div>

      {/* Main content area */}
      {viewMode === "kanban" ? (
        <div className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden p-3">
          <div className="flex h-full min-w-max gap-3">
            {PIPELINE_STAGES.map((stage) => {
              const items = filtered
                .filter((e) => (e.record?.stage ?? "backlog") === stage.id)
                .sort((a, b) => {
                  const ap = a.record?.pinned ? 0 : 1;
                  const bp = b.record?.pinned ? 0 : 1;
                  if (ap !== bp) return ap - bp;
                  return (
                    getPriorityMeta(a.record?.priority).rank -
                    getPriorityMeta(b.record?.priority).rank
                  );
                });
              const isDropTarget = dragOverStage === stage.id;
              return (
                <div
                  className="border-divider bg-surface-overlay flex h-full w-[264px] shrink-0 flex-col rounded-xl border transition-colors"
                  key={stage.id}
                  onDragLeave={() => {
                    if (dragOverStage === stage.id) setDragOverStage(null);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverStage !== stage.id) setDragOverStage(stage.id);
                  }}
                  onDrop={(e) => handleDrop(stage.id, e)}
                  style={{
                    borderColor: isDropTarget ? stage.color : undefined,
                    backgroundColor: isDropTarget ? stage.bg : undefined,
                  }}
                >
                  <div className="border-divider flex shrink-0 items-center justify-between border-b px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: stage.color }}
                      />
                      <span className="text-xs font-semibold">
                        {t(`stage.${stage.id}`)}
                      </span>
                    </div>
                    <span className="bg-background text-text-tertiary rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums">
                      {items.length}
                    </span>
                  </div>

                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
                    {items.length === 0 ? (
                      <div className="text-text-tertiary py-8 text-center text-[11px]">
                        {t("暂无项目")}
                      </div>
                    ) : (
                      items.map((entry) => {
                        const r = entry.record;
                        const prio = getPriorityMeta(r?.priority);
                        const dl = r?.dueDate
                          ? formatDeadlineLabel(r.dueDate, t)
                          : null;
                        const open = totalOpenReviews(r);
                        const ck = r ? checklistProgress(r.checklist) : null;
                        return (
                          <div
                            className="border-divider bg-background hover:border-primary/40 cursor-grab rounded-lg border p-2.5 shadow-sm transition-shadow hover:shadow active:cursor-grabbing"
                            draggable
                            key={entry.id}
                            onDragEnd={() => {
                              setDragId(null);
                              setDragOverStage(null);
                            }}
                            onDragStart={(e) => {
                              setDragId(entry.id);
                              e.dataTransfer.setData("text/plain", entry.id);
                              e.dataTransfer.effectAllowed = "move";
                            }}
                          >
                            <div className="mb-1.5 flex items-start gap-1.5">
                              <button
                                className="text-text-primary hover:text-primary min-w-0 flex-1 text-left text-xs font-medium leading-snug"
                                onClick={() => onOpenProject(entry.id)}
                                title={t("打开项目")}
                                type="button"
                              >
                                <span className="line-clamp-2">{entry.name}</span>
                              </button>
                              <button
                                className="text-text-tertiary hover:text-amber-500 shrink-0 text-xs"
                                onClick={() => void onTogglePin(entry.id)}
                                style={{
                                  color: r?.pinned ? "#d97706" : undefined,
                                }}
                                title={r?.pinned ? t("取消置顶") : t("星标置顶")}
                                type="button"
                              >
                                {r?.pinned ? "★" : "☆"}
                              </button>
                            </div>

                            <div className="mb-2 flex flex-wrap gap-1 text-[10px]">
                              {r?.priority && r.priority !== "normal" ? (
                                <span
                                  className="rounded px-1.5 py-0.5 font-medium"
                                  style={{
                                    backgroundColor: `${prio.color}1e`,
                                    color: prio.color,
                                  }}
                                >
                                  {t(`priority.${prio.id}`)}
                                </span>
                              ) : null}
                              {r?.client ? (
                                <span className="bg-surface-elevated text-text-secondary rounded px-1.5 py-0.5">
                                  {r.client}
                                </span>
                              ) : null}
                              {r?.platform ? (
                                <span className="bg-surface-elevated text-text-secondary rounded px-1.5 py-0.5">
                                  {t(`platform.${r.platform}`)}
                                </span>
                              ) : null}
                              {dl ? (
                                <span
                                  className="rounded border px-1.5 py-0.5 font-medium"
                                  style={{
                                    backgroundColor: dl.bg,
                                    color: dl.fg,
                                    borderColor: dl.border,
                                  }}
                                >
                                  {dl.text}
                                </span>
                              ) : null}
                              {open > 0 ? (
                                <span
                                  className="rounded px-1.5 py-0.5 font-medium"
                                  style={{
                                    backgroundColor: "rgba(245,158,11,0.18)",
                                    color: "#b45309",
                                  }}
                                >
                                  {t("待改 {n}", { n: open })}
                                </span>
                              ) : null}
                            </div>

                            {r?.tags?.length ? (
                              <div className="mb-2 flex flex-wrap gap-1">
                                {r.tags.slice(0, 3).map((tag) => (
                                  <span
                                    className="text-text-tertiary text-[10px]"
                                    key={tag}
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            ) : null}

                            {r?.notes ? (
                              <div className="text-text-tertiary mb-2 line-clamp-2 text-[10px] leading-relaxed">
                                {r.notes}
                              </div>
                            ) : null}

                            {ck && ck.done > 0 ? (
                              <div className="mb-2 flex items-center gap-1.5">
                                <div className="bg-surface-elevated h-1 flex-1 overflow-hidden rounded-full">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${Math.round(ck.ratio * 100)}%`,
                                      backgroundColor:
                                        ck.done === ck.total ? "#059669" : "#4f46e5",
                                    }}
                                  />
                                </div>
                                <span className="text-text-tertiary text-[10px] tabular-nums">
                                  {ck.done}/{ck.total}
                                </span>
                              </div>
                            ) : null}

                            <div className="border-divider flex items-center justify-between border-t pt-1.5">
                              <span className="text-text-tertiary text-[10px] tabular-nums">
                                {r?.metrics
                                  ? formatDurationShort(r.metrics.durationSec)
                                  : ""}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  className="text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded px-1.5 py-0.5 text-[10px]"
                                  onClick={() => onSelectEdit(entry.id)}
                                  type="button"
                                >
                                  {t("编辑")}
                                </button>
                                <button
                                  className="text-primary hover:bg-primary/10 rounded px-1.5 py-0.5 text-[10px] font-medium"
                                  onClick={() => onOpenProject(entry.id)}
                                  type="button"
                                >
                                  {t("打开")}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {scheduleRows.length === 0 ? (
            <div className="border-divider bg-surface-overlay text-text-tertiary rounded-xl border py-12 text-center text-xs">
              {t("没有匹配筛选条件的项目")}
            </div>
          ) : (
            <div className="border-divider bg-background overflow-x-auto rounded-xl border">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-divider bg-surface-overlay text-text-secondary border-b text-[11px]">
                    <th className="px-3 py-2 font-medium">{t("项目")}</th>
                    <th className="px-3 py-2 font-medium">{t("阶段")}</th>
                    <th className="px-3 py-2 font-medium">{t("优先级")}</th>
                    <th className="px-3 py-2 font-medium">{t("客户/频道")}</th>
                    <th className="px-3 py-2 font-medium">{t("平台")}</th>
                    <th className="px-3 py-2 font-medium">{t("截止日期")}</th>
                    <th className="px-3 py-2 font-medium">{t("待改审片")}</th>
                    <th className="px-3 py-2 font-medium">{t("交付清单")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("操作")}</th>
                  </tr>
                </thead>
                <tbody>
                  {scheduleRows.map((entry) => {
                    const r = entry.record;
                    const stageMeta = getStageMeta(r?.stage);
                    const prioMeta = getPriorityMeta(r?.priority);
                    const dl = r?.dueDate ? formatDeadlineLabel(r.dueDate, t) : null;
                    const open = totalOpenReviews(r);
                    const ck = r ? checklistProgress(r.checklist) : null;
                    return (
                      <tr
                        className="border-divider hover:bg-surface-overlay border-b last:border-b-0"
                        key={entry.id}
                      >
                        <td className="max-w-[260px] px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              className="text-text-tertiary hover:text-amber-500 text-xs"
                              onClick={() => void onTogglePin(entry.id)}
                              style={{ color: r?.pinned ? "#d97706" : undefined }}
                              type="button"
                            >
                              {r?.pinned ? "★" : "☆"}
                            </button>
                            <button
                              className="text-text-primary hover:text-primary truncate font-medium"
                              onClick={() => onOpenProject(entry.id)}
                              type="button"
                            >
                              {entry.name}
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            className="rounded border px-1.5 py-0.5 text-[11px] font-medium outline-none"
                            onChange={(e) =>
                              void onSetStage(
                                entry.id,
                                e.target.value as PipelineStageId,
                              )
                            }
                            style={{
                              backgroundColor: stageMeta.bg,
                              borderColor: stageMeta.border,
                              color: stageMeta.color,
                            }}
                            value={r?.stage ?? "backlog"}
                          >
                            {PIPELINE_STAGES.map((s) => (
                              <option key={s.id} value={s.id}>
                                {t(`stage.${s.id}`)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            className="border-divider bg-surface-overlay rounded border px-1.5 py-0.5 text-[11px] outline-none"
                            onChange={(e) =>
                              void onUpsert(entry.id, {
                                priority: e.target.value as PriorityId,
                              })
                            }
                            style={{ color: prioMeta.color }}
                            value={r?.priority ?? "normal"}
                          >
                            {PRIORITY_LEVELS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {t(`priority.${p.id}`)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="text-text-secondary px-3 py-2">
                          {r?.client || "—"}
                        </td>
                        <td className="text-text-secondary px-3 py-2">
                          {r?.platform ? t(`platform.${r.platform}`) : "—"}
                        </td>
                        <td className="px-3 py-2">
                          {dl ? (
                            <div className="flex items-center gap-1.5">
                              <span
                                className="rounded-full border px-1.5 py-0.5 text-[10px] font-medium"
                                style={{
                                  backgroundColor: dl.bg,
                                  color: dl.fg,
                                  borderColor: dl.border,
                                }}
                              >
                                {dl.text}
                              </span>
                              <span className="text-text-tertiary text-[10px] tabular-nums">
                                {r?.dueDate}
                              </span>
                            </div>
                          ) : (
                            <span className="text-text-tertiary">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {open > 0 ? (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                              style={{
                                backgroundColor: "rgba(245,158,11,0.16)",
                                color: "#b45309",
                              }}
                            >
                              {open}
                            </span>
                          ) : (
                            <span className="text-text-tertiary">0</span>
                          )}
                        </td>
                        <td className="text-text-secondary px-3 py-2 tabular-nums">
                          {ck ? `${ck.done}/${ck.total}` : "—"}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              className="text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded px-2 py-0.5 text-[11px]"
                              onClick={() => onSelectEdit(entry.id)}
                              type="button"
                            >
                              {t("编辑")}
                            </button>
                            <button
                              className="text-primary hover:bg-primary/10 rounded px-2 py-0.5 text-[11px] font-medium"
                              onClick={() => onOpenProject(entry.id)}
                              type="button"
                            >
                              {t("打开")}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {toast ? (
        <div
          className="bg-surface-elevated border-divider text-text-primary fixed bottom-5 left-1/2 -translate-x-1/2 rounded-full border px-3.5 py-1.5 text-xs shadow-lg"
          style={{ zIndex: 99980 }}
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
