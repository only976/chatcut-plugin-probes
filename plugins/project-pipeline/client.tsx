import "@chatcut/plugin/remote";
import type {
  LibraryProject,
  PluginClientContext,
  ProjectLibraryView,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  PipelineBoardModal,
  ProjectDetailDrawer,
  formatDeadlineLabel,
} from "./board-modal";
import { CATALOGS } from "./i18n";
import {
  type BoardProjectEntry,
  type ChecklistItem,
  PIPELINE_STAGES,
  type PipelineFilterMode,
  type PipelineStageId,
  type PriorityId,
  type ProjectPipelineRecord,
  type TargetPlatformId,
  checklistProgress,
  classifyDeadline,
  createDefaultRecord,
  extractProjectMetrics,
  getStageMeta,
  matchesPipelineFilter,
  totalOpenReviews,
} from "./shared";

// Keep top-level inject strictly window-scoped so the plugin activates on Home / Projects page.
export const inject = ["slots", "projects", "locale", "remote"];

type StoreState = {
  records: Record<string, ProjectPipelineRecord>;
  projectsList: LibraryProject[];
  boardOpen: boolean;
  editingProjectId: string | null;
  editingFromEditor: boolean;
  editingFallbackName: string;
  filterMode: PipelineFilterMode;
};

export function apply(ctx: PluginClientContext) {
  const { locale, remote, slots, projects } = ctx;
  if (!locale || !slots) return;

  try {
    locale.register("chatcut.project-pipeline", CATALOGS);
  } catch {
    // Namespace may still be registered across rapid dual-scope reloads.
  }
  const t = locale.bind("chatcut.project-pipeline");

  let state: StoreState = {
    records: {},
    projectsList: [],
    boardOpen: false,
    editingProjectId: null,
    editingFromEditor: false,
    editingFallbackName: "",
    filterMode: "all",
  };

  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const setState = (patch: Partial<StoreState>) => {
    state = { ...state, ...patch };
    emit();
  };

  async function refreshRecords() {
    try {
      const res = await remote.projectPipeline.listAll();
      if (res.ok) {
        setState({ records: res.value.records as Record<string, ProjectPipelineRecord> });
      }
    } catch {
      // keep previous snapshot
    }
  }

  async function refreshProjects() {
    if (!projects) return;
    try {
      const list = await projects.list();
      setState({ projectsList: [...list] });
    } catch {
      // ignore
    }
  }

  void refreshRecords();
  void refreshProjects();

  if (projects) {
    const unsub = projects.subscribe(() => {
      void refreshProjects();
    });
    ctx.signal.addEventListener("abort", unsub, { once: true });
  }

  function existingClientsList(): string[] {
    const set = new Set<string>();
    for (const rec of Object.values(state.records)) {
      if (rec.client) set.add(rec.client);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  async function upsertRecord(
    projectId: string,
    patch: {
      stage?: PipelineStageId;
      priority?: PriorityId;
      client?: string;
      platform?: TargetPlatformId;
      dueDate?: string;
      tags?: string[];
      notes?: string;
      pinned?: boolean;
      checklist?: ChecklistItem[];
    },
  ) {
    const prev = state.records[projectId] ?? createDefaultRecord(projectId);
    const optimistic: ProjectPipelineRecord = {
      ...prev,
      ...patch,
      hasUserMeta: true,
      updatedAt: new Date().toISOString(),
    };
    setState({ records: { ...state.records, [projectId]: optimistic } });
    const res = await remote.projectPipeline.upsertProject({
      projectId,
      ...patch,
    });
    if (res.ok) {
      setState({
        records: {
          ...state.records,
          [projectId]: res.value.record as ProjectPipelineRecord,
        },
      });
    } else {
      void refreshRecords();
    }
  }

  async function setStage(projectId: string, stage: PipelineStageId) {
    await upsertRecord(projectId, { stage });
  }

  async function togglePin(projectId: string) {
    const prev = state.records[projectId] ?? createDefaultRecord(projectId);
    await upsertRecord(projectId, { pinned: !prev.pinned });
  }

  async function clearRecord(projectId: string) {
    const next = { ...state.records };
    delete next[projectId];
    setState({ records: next });
    const res = await remote.projectPipeline.removeProject({ projectId });
    if (!res.ok) {
      void refreshRecords();
    }
  }

  function openDetail(projectId: string, fallbackName = "", fromEditor = false) {
    setState({
      editingProjectId: projectId,
      editingFallbackName: fallbackName,
      editingFromEditor: fromEditor,
    });
  }

  function resolveProjectName(projectId: string, fallback: string): string {
    return (
      state.projectsList.find((p) => p.id === projectId)?.name ||
      fallback ||
      projectId.slice(0, 8)
    );
  }

  function ToolbarPipelineControls({ view }: { view: ProjectLibraryView }) {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(subscribe, () => state);

    useEffect(() => {
      if (snap.filterMode === "all") return;
      return view.setFilter((proj) =>
        matchesPipelineFilter(proj, snap.records[proj.id] ?? null, {
          mode: snap.filterMode,
          query: "",
          client: "__all__",
          platform: "__all__",
        }),
      );
    }, [snap.filterMode, snap.records, view]);

    const alertCount = useMemo(() => {
      let n = 0;
      for (const proj of snap.projectsList) {
        const rec = snap.records[proj.id];
        if (!rec) continue;
        const stage = rec.stage;
        if (stage !== "delivered" && rec.dueDate) {
          const dl = classifyDeadline(rec.dueDate);
          if (dl.status === "overdue" || dl.status === "today") n += 1;
        }
        n += totalOpenReviews(rec);
      }
      return n;
    }, [snap.projectsList, snap.records]);

    const entries: BoardProjectEntry[] = useMemo(
      () =>
        snap.projectsList.map((proj) => ({
          id: proj.id,
          name: proj.name,
          record: snap.records[proj.id] ?? null,
        })),
      [snap.projectsList, snap.records],
    );

    const clients = useMemo(() => existingClientsList(), [snap.records]);
    const showStandaloneDrawer =
      Boolean(snap.editingProjectId) && !snap.editingFromEditor;

    return (
      <div className="flex items-center gap-1.5">
        <select
          aria-label={t("筛选状态")}
          className="border-divider bg-surface-overlay text-text-primary hover:bg-surface-tint h-7 rounded-md border px-2 text-xs outline-none"
          onChange={(e) =>
            setState({ filterMode: e.target.value as PipelineFilterMode })
          }
          value={snap.filterMode}
        >
          <option value="all">{t("全部项目")}</option>
          {PIPELINE_STAGES.map((stage) => (
            <option key={stage.id} value={stage.id}>
              {t(`stage.${stage.id}`)}
            </option>
          ))}
          <option value="due_soon">{t("临期或逾期")}</option>
          <option value="open_reviews">{t("有待改审片")}</option>
          <option value="pinned">{t("星标项目")}</option>
          <option value="active_only">{t("隐藏已交付")}</option>
        </select>

        <Button
          onClick={() => {
            void refreshProjects();
            void refreshRecords();
            setState({ boardOpen: true });
          }}
          size="compact"
          variant={snap.boardOpen ? "secondary" : "outline"}
        >
          {t("看板")}
          {alertCount > 0 ? (
            <span
              className="ml-1 inline-flex items-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums"
              style={{
                backgroundColor: "rgba(239,68,68,0.16)",
                color: "#dc2626",
              }}
            >
              {alertCount}
            </span>
          ) : null}
        </Button>

        {snap.boardOpen ? (
          <PipelineBoardModal
            editingProjectId={snap.editingProjectId}
            entries={entries}
            onClose={() =>
              setState({ boardOpen: false, editingProjectId: null })
            }
            onOpenProject={(id) => {
              setState({ boardOpen: false, editingProjectId: null });
              void projects?.open(id);
            }}
            onSelectEdit={(id) =>
              setState({
                editingProjectId: id,
                editingFromEditor: false,
                editingFallbackName: id ? resolveProjectName(id, "") : "",
              })
            }
            onSetStage={setStage}
            onTogglePin={togglePin}
            onUpsert={upsertRecord}
            t={t}
          />
        ) : null}

        {showStandaloneDrawer && snap.editingProjectId ? (
          <ProjectDetailDrawer
            existingClients={clients}
            onClear={() => clearRecord(snap.editingProjectId!)}
            onClose={() => setState({ editingProjectId: null })}
            onOpenProject={
              projects
                ? () => void projects.open(snap.editingProjectId!)
                : undefined
            }
            onSave={(patch) => upsertRecord(snap.editingProjectId!, patch)}
            projectId={snap.editingProjectId}
            projectName={resolveProjectName(
              snap.editingProjectId,
              snap.editingFallbackName,
            )}
            record={snap.records[snap.editingProjectId] ?? null}
            showOpenButton={Boolean(projects)}
            t={t}
          />
        ) : null}
      </div>
    );
  }

  function ProjectPipelineBadges({ project }: { project: LibraryProject }) {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(subscribe, () => state);
    const rec = snap.records[project.id];
    if (!rec) return null;
    const openReviews = totalOpenReviews(rec);
    if (!rec.hasUserMeta && openReviews === 0) return null;

    const stage = getStageMeta(rec.stage);
    const dl = rec.dueDate ? formatDeadlineLabel(rec.dueDate, t) : null;
    const ck = checklistProgress(rec.checklist);

    return (
      <div
        className="mt-1 flex flex-wrap items-center gap-1"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openDetail(project.id, project.name, false);
        }}
        onPointerDown={(e) => e.stopPropagation()}
        style={{ cursor: "pointer" }}
        title={t("编辑项目进度")}
      >
        {rec.hasUserMeta ? (
          <span
            className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium leading-tight"
            style={{
              backgroundColor: stage.bg,
              borderColor: stage.border,
              color: stage.color,
            }}
          >
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: stage.color }}
            />
            {t(`stage.${stage.id}`)}
          </span>
        ) : null}
        {rec.client ? (
          <span className="bg-surface-overlay border-divider text-text-secondary rounded border px-1.5 py-0.5 text-[10px] leading-tight">
            {rec.client}
          </span>
        ) : null}
        {dl && rec.stage !== "delivered" ? (
          <span
            className="rounded border px-1.5 py-0.5 text-[10px] font-medium leading-tight tabular-nums"
            style={{
              backgroundColor: dl.bg,
              color: dl.fg,
              borderColor: dl.border,
            }}
          >
            {dl.text}
          </span>
        ) : null}
        {openReviews > 0 ? (
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-medium leading-tight tabular-nums"
            style={{
              backgroundColor: "rgba(245,158,11,0.16)",
              color: "#b45309",
            }}
          >
            {t("待改 {n}", { n: openReviews })}
          </span>
        ) : null}
        {rec.hasUserMeta && ck.done > 0 ? (
          <span className="bg-surface-overlay text-text-tertiary rounded px-1.5 py-0.5 text-[10px] leading-tight tabular-nums">
            {ck.done}/{ck.total}
          </span>
        ) : null}
      </div>
    );
  }

  function ProjectPipelineAction({ project }: { project: LibraryProject }) {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(subscribe, () => state);
    const rec = snap.records[project.id];
    const pinned = Boolean(rec?.pinned);
    return (
      <button
        aria-label={t("编辑项目进度")}
        className="text-text-tertiary hover:bg-surface-tint hover:text-text-primary inline-flex h-6 items-center justify-center rounded px-1.5 text-xs transition-colors"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openDetail(project.id, project.name, false);
        }}
        onPointerDown={(e) => e.stopPropagation()}
        style={{ color: pinned ? "#d97706" : undefined }}
        title={t("编辑项目进度")}
        type="button"
      >
        {pinned ? "★" : "✎"}
      </button>
    );
  }

  slots.inject("projects.toolbar.actions", () =>
    slots.register(
      { id: "project-pipeline-toolbar", name: "projects.toolbar.actions" },
      ToolbarPipelineControls,
    ),
  );
  slots.inject("projects.item.badges", () =>
    slots.register(
      { id: "project-pipeline-badges", name: "projects.item.badges" },
      ProjectPipelineBadges,
    ),
  );
  slots.inject("projects.item.actions", () =>
    slots.register(
      { id: "project-pipeline-action", name: "projects.item.actions" },
      ProjectPipelineAction,
    ),
  );

  // Progressive editor-scope enhancement: live status pill + debounced metrics sync.
  ctx.inject(["project"], (editor) => {
    function EditorPipelinePill() {
      useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
      const snap = useSyncExternalStore(subscribe, () => state);
      const proj = useSyncExternalStore(
        editor.project.subscribe,
        editor.project.getSnapshot,
      );
      const projectId = proj?.projectId || "";
      const projectName = resolveProjectName(
        projectId,
        (proj as any)?.name || projectId.slice(0, 8),
      );
      const fingerprintRef = useRef("");

      useEffect(() => {
        if (!projectId || !proj) return;
        const metrics = extractProjectMetrics(proj);
        if (!metrics) return;
        const fp = JSON.stringify({
          projectId,
          openCutReviews: metrics.openCutReviews,
          openAssetReviews: metrics.openAssetReviews,
          assetCount: metrics.assetCount,
          durationSec: metrics.durationSec,
          width: metrics.width,
          height: metrics.height,
          fps: metrics.fps,
        });
        if (fp === fingerprintRef.current) return;
        const timer = window.setTimeout(() => {
          fingerprintRef.current = fp;
          void remote.projectPipeline
            .syncProjectMetrics({ projectId, metrics })
            .then((res) => {
              if (res.ok && res.value.record) {
                setState({
                  records: {
                    ...state.records,
                    [projectId]: res.value.record as ProjectPipelineRecord,
                  },
                });
              }
            });
        }, 600);
        return () => window.clearTimeout(timer);
      }, [proj, projectId]);

      if (!projectId) return null;
      const rec = snap.records[projectId] ?? null;
      const stage = rec?.hasUserMeta ? getStageMeta(rec.stage) : null;
      const dl =
        rec?.dueDate && rec.stage !== "delivered"
          ? formatDeadlineLabel(rec.dueDate, t)
          : null;
      const clients = existingClientsList();
      const showDrawer =
        snap.editingFromEditor && snap.editingProjectId === projectId;

      return (
        <>
          <button
            className="border-divider bg-surface-overlay hover:bg-surface-tint inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors"
            onClick={() => openDetail(projectId, projectName, true)}
            title={t("编辑项目进度")}
            type="button"
          >
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{
                backgroundColor: stage ? stage.color : "var(--text-tertiary)",
              }}
            />
            <span
              className="font-medium"
              style={{ color: stage ? stage.color : "var(--text-secondary)" }}
            >
              {stage ? t(`stage.${stage.id}`) : t("项目状态")}
            </span>
            {dl && (dl.fg === "rgb(220,38,38)" || dl.fg === "rgb(217,119,6)") ? (
              <span
                className="rounded px-1 text-[10px] font-medium tabular-nums"
                style={{ backgroundColor: dl.bg, color: dl.fg }}
              >
                {dl.text}
              </span>
            ) : null}
          </button>

          {showDrawer ? (
            <ProjectDetailDrawer
              existingClients={clients}
              onClear={() => clearRecord(projectId)}
              onClose={() =>
                setState({ editingProjectId: null, editingFromEditor: false })
              }
              onSave={(patch) => upsertRecord(projectId, patch)}
              projectId={projectId}
              projectName={projectName}
              record={rec}
              showOpenButton={false}
              t={t}
            />
          ) : null}
        </>
      );
    }

    slots.inject("editor.header.actions", () =>
      slots.register(
        { id: "project-pipeline-header-pill", name: "editor.header.actions" },
        EditorPipelinePill,
      ),
    );
  });
}
