export type PipelineStageId =
  | "backlog"
  | "ingest"
  | "editing"
  | "review"
  | "approved"
  | "delivered";

export type PriorityId = "urgent" | "high" | "normal" | "low";

export type TargetPlatformId =
  | ""
  | "douyin"
  | "xiaohongshu"
  | "bilibili"
  | "youtube"
  | "wechat"
  | "instagram"
  | "other";

export type ChecklistItem = {
  id: string;
  label: string;
  done: boolean;
  isDefault?: boolean;
};

export type ProjectMetricsSnapshot = {
  openCutReviews: number;
  openAssetReviews: number;
  assetCount: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  syncedAt: string;
};

export type ProjectPipelineRecord = {
  projectId: string;
  stage: PipelineStageId;
  priority: PriorityId;
  client: string;
  platform: TargetPlatformId;
  dueDate: string; // YYYY-MM-DD or ""
  tags: string[];
  notes: string;
  pinned: boolean;
  checklist: ChecklistItem[];
  metrics: ProjectMetricsSnapshot | null;
  hasUserMeta: boolean;
  updatedAt: string;
};

export type PipelineFilterMode =
  | "all"
  | PipelineStageId
  | "due_soon"
  | "open_reviews"
  | "pinned"
  | "active_only";

export type PipelineFilterState = {
  mode: PipelineFilterMode;
  query: string;
  client: string;
  platform: string;
};

export type BoardProjectEntry = {
  id: string;
  name: string;
  record: ProjectPipelineRecord | null;
};

export const PIPELINE_STAGES: readonly {
  id: PipelineStageId;
  label: string;
  color: string;
  bg: string;
  border: string;
}[] = [
  {
    id: "backlog",
    label: "待开始",
    color: "#64748b",
    bg: "rgba(100,116,139,0.14)",
    border: "rgba(100,116,139,0.3)",
  },
  {
    id: "ingest",
    label: "素材整理",
    color: "#0284c7",
    bg: "rgba(2,132,199,0.14)",
    border: "rgba(2,132,199,0.3)",
  },
  {
    id: "editing",
    label: "剪辑中",
    color: "#4f46e5",
    bg: "rgba(79,70,229,0.14)",
    border: "rgba(79,70,229,0.3)",
  },
  {
    id: "review",
    label: "审片改稿",
    color: "#d97706",
    bg: "rgba(245,158,11,0.16)",
    border: "rgba(245,158,11,0.35)",
  },
  {
    id: "approved",
    label: "已定稿",
    color: "#059669",
    bg: "rgba(16,185,129,0.14)",
    border: "rgba(16,185,129,0.32)",
  },
  {
    id: "delivered",
    label: "已交付",
    color: "#0d9488",
    bg: "rgba(13,148,136,0.14)",
    border: "rgba(13,148,136,0.3)",
  },
] as const;

export const PRIORITY_LEVELS: readonly {
  id: PriorityId;
  label: string;
  color: string;
  rank: number;
}[] = [
  { id: "urgent", label: "紧急", color: "#dc2626", rank: 0 },
  { id: "high", label: "高", color: "#ea580c", rank: 1 },
  { id: "normal", label: "普通", color: "#64748b", rank: 2 },
  { id: "low", label: "低", color: "#94a3b8", rank: 3 },
] as const;

export const TARGET_PLATFORMS: readonly {
  id: TargetPlatformId;
  label: string;
}[] = [
  { id: "", label: "未指定" },
  { id: "douyin", label: "抖音" },
  { id: "xiaohongshu", label: "小红书" },
  { id: "bilibili", label: "B站" },
  { id: "youtube", label: "YouTube" },
  { id: "wechat", label: "视频号" },
  { id: "instagram", label: "Reels" },
  { id: "other", label: "其他" },
] as const;

export const DEFAULT_CHECKLIST_TEMPLATES: readonly {
  id: string;
  label: string;
}[] = [
  { id: "rough_cut", label: "粗剪定版" },
  { id: "subtitles", label: "字幕校对" },
  { id: "audio_mix", label: "配乐与音量" },
  { id: "safe_zone", label: "画面与安全区检查" },
  { id: "final_export", label: "成片导出交付" },
] as const;

const STAGE_IDS = new Set<string>(PIPELINE_STAGES.map((s) => s.id));
const PRIORITY_IDS = new Set<string>(PRIORITY_LEVELS.map((p) => p.id));
const PLATFORM_IDS = new Set<string>(TARGET_PLATFORMS.map((p) => p.id));

export function isValidStage(value: unknown): value is PipelineStageId {
  return typeof value === "string" && STAGE_IDS.has(value);
}

export function isValidPriority(value: unknown): value is PriorityId {
  return typeof value === "string" && PRIORITY_IDS.has(value);
}

export function isValidPlatform(value: unknown): value is TargetPlatformId {
  return typeof value === "string" && PLATFORM_IDS.has(value);
}

export function getStageMeta(stage: PipelineStageId | string | undefined) {
  return (
    PIPELINE_STAGES.find((item) => item.id === stage) ?? PIPELINE_STAGES[0]
  );
}

export function getPriorityMeta(priority: PriorityId | string | undefined) {
  return (
    PRIORITY_LEVELS.find((item) => item.id === priority) ?? PRIORITY_LEVELS[2]
  );
}

export function getPlatformMeta(platform: TargetPlatformId | string | undefined) {
  return (
    TARGET_PLATFORMS.find((item) => item.id === platform) ?? TARGET_PLATFORMS[0]
  );
}

export function defaultChecklist(): ChecklistItem[] {
  return DEFAULT_CHECKLIST_TEMPLATES.map((item) => ({
    id: item.id,
    label: item.label,
    done: false,
    isDefault: true,
  }));
}

export function createDefaultRecord(projectId: string): ProjectPipelineRecord {
  return {
    projectId,
    stage: "backlog",
    priority: "normal",
    client: "",
    platform: "",
    dueDate: "",
    tags: [],
    notes: "",
    pinned: false,
    checklist: defaultChecklist(),
    metrics: null,
    hasUserMeta: false,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeDateStr(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return "";
  const [y, m, d] = trimmed.split("-").map(Number);
  const dt = new Date(y!, m! - 1, d!);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() !== m! - 1 ||
    dt.getDate() !== d
  ) {
    return "";
  }
  return trimmed;
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const t = item.trim().slice(0, 24);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= 12) break;
  }
  return out;
}

function normalizeChecklist(value: unknown): ChecklistItem[] {
  if (!Array.isArray(value) || value.length === 0) {
    return defaultChecklist();
  }
  const seen = new Set<string>();
  const out: ChecklistItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const id = typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : "";
    const label =
      typeof rec.label === "string" ? rec.label.trim().slice(0, 80) : "";
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      label,
      done: Boolean(rec.done),
      ...(rec.isDefault ? { isDefault: true } : {}),
    });
    if (out.length >= 30) break;
  }
  return out.length > 0 ? out : defaultChecklist();
}

function normalizeMetrics(value: unknown): ProjectMetricsSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const rec = value as Record<string, unknown>;
  const openCutReviews = Math.max(0, Math.round(Number(rec.openCutReviews) || 0));
  const openAssetReviews = Math.max(
    0,
    Math.round(Number(rec.openAssetReviews) || 0),
  );
  const assetCount = Math.max(0, Math.round(Number(rec.assetCount) || 0));
  const durationSec = Math.max(0, Number(rec.durationSec) || 0);
  const width = Math.max(0, Math.round(Number(rec.width) || 0));
  const height = Math.max(0, Math.round(Number(rec.height) || 0));
  const fps = Math.max(0, Number(rec.fps) || 0);
  const syncedAt =
    typeof rec.syncedAt === "string" ? rec.syncedAt : new Date().toISOString();
  return {
    openCutReviews,
    openAssetReviews,
    assetCount,
    durationSec,
    width,
    height,
    fps,
    syncedAt,
  };
}

export function normalizeRecord(
  projectId: string,
  raw: unknown,
): ProjectPipelineRecord {
  const base = createDefaultRecord(projectId);
  if (!raw || typeof raw !== "object") return base;
  const rec = raw as Record<string, unknown>;
  return {
    projectId,
    stage: isValidStage(rec.stage) ? rec.stage : base.stage,
    priority: isValidPriority(rec.priority) ? rec.priority : base.priority,
    client: typeof rec.client === "string" ? rec.client.trim().slice(0, 60) : "",
    platform: isValidPlatform(rec.platform) ? rec.platform : "",
    dueDate: normalizeDateStr(rec.dueDate),
    tags: normalizeTags(rec.tags),
    notes: typeof rec.notes === "string" ? rec.notes.slice(0, 2000) : "",
    pinned: Boolean(rec.pinned),
    checklist: normalizeChecklist(rec.checklist),
    metrics: normalizeMetrics(rec.metrics),
    hasUserMeta:
      typeof rec.hasUserMeta === "boolean" ? rec.hasUserMeta : true,
    updatedAt:
      typeof rec.updatedAt === "string" && rec.updatedAt
        ? rec.updatedAt
        : base.updatedAt,
  };
}

export type DeadlineStatus = "none" | "overdue" | "today" | "soon" | "upcoming";

export function classifyDeadline(
  dueDate: string,
  now: Date = new Date(),
): { status: DeadlineStatus; daysDelta: number } {
  const normalized = normalizeDateStr(dueDate);
  if (!normalized) return { status: "none", daysDelta: 0 };
  const [y, m, d] = normalized.split("-").map(Number);
  const targetMidnight = new Date(y!, m! - 1, d!).getTime();
  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const daysDelta = Math.round(
    (targetMidnight - todayMidnight) / (24 * 60 * 60 * 1000),
  );
  if (daysDelta < 0) return { status: "overdue", daysDelta };
  if (daysDelta === 0) return { status: "today", daysDelta };
  if (daysDelta <= 3) return { status: "soon", daysDelta };
  return { status: "upcoming", daysDelta };
}

export function formatLocalDateOffset(offsetDays: number, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function checklistProgress(checklist: readonly ChecklistItem[] | undefined): {
  done: number;
  total: number;
  ratio: number;
} {
  const list = Array.isArray(checklist) ? checklist : [];
  const total = list.length;
  const done = list.filter((item) => item.done).length;
  return {
    done,
    total,
    ratio: total > 0 ? done / total : 0,
  };
}

export function totalOpenReviews(
  record: ProjectPipelineRecord | null | undefined,
): number {
  if (!record?.metrics) return 0;
  return (
    Math.max(0, record.metrics.openCutReviews) +
    Math.max(0, record.metrics.openAssetReviews)
  );
}

export function formatDurationShort(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const rounded = Math.round(seconds);
  const h = Math.floor(rounded / 3600);
  const m = Math.floor((rounded % 3600) / 60);
  const s = rounded % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function extractProjectMetrics(
  project: any,
  nowIso: string = new Date().toISOString(),
): ProjectMetricsSnapshot | null {
  if (!project || typeof project !== "object") return null;
  const timelines = project.timelines;
  if (!timelines || typeof timelines !== "object") return null;
  const activeId = project.state?.timelineId;
  const timeline =
    (activeId && timelines[activeId]) || Object.values(timelines)[0];
  if (!timeline || typeof timeline !== "object") return null;

  const fps = Math.max(1, Number(project.frameRate) || 30);
  const width = Math.max(0, Math.round(Number(timeline.compositionWidth) || 0));
  const height = Math.max(
    0,
    Math.round(Number(timeline.compositionHeight) || 0),
  );
  const assetCount =
    project.assets && typeof project.assets === "object"
      ? Object.keys(project.assets).length
      : 0;

  let maxEndFrame = 0;
  const items = timeline.items;
  if (items && typeof items === "object") {
    for (const item of Object.values(items) as any[]) {
      if (!item || typeof item !== "object") continue;
      const start = Number(item.startFrame) || 0;
      const dur = Number(item.durationFrames) || 0;
      if (start + dur > maxEndFrame) maxEndFrame = start + dur;
    }
  }

  let openCutReviews = 0;
  let openAssetReviews = 0;
  const markers = Array.isArray(timeline.markers) ? timeline.markers : [];
  for (const marker of markers) {
    if (!marker || typeof marker !== "object") continue;
    const id = typeof marker.id === "string" ? marker.id : "";
    const name = typeof marker.name === "string" ? marker.name : "";
    const note = typeof marker.note === "string" ? marker.note : "";
    const color = typeof marker.color === "string" ? marker.color : "";
    if (id.startsWith("resource-license:") || name === "版权与署名") {
      continue;
    }
    const isResolved =
      note.includes("·已处理】") ||
      note.includes("已处理】") ||
      color === "green";
    if (isResolved) continue;

    const targetKind = marker.target?.kind;
    if (targetKind === "asset") {
      if (name.includes("素材审阅") || note.includes("【素材审阅")) {
        openAssetReviews += 1;
      }
    } else if (
      name.includes("审阅") ||
      note.includes("【成片审阅") ||
      note.includes("【审阅")
    ) {
      openCutReviews += 1;
    }
  }

  return {
    openCutReviews,
    openAssetReviews,
    assetCount,
    durationSec: Math.round((maxEndFrame / fps) * 10) / 10,
    width,
    height,
    fps,
    syncedAt: nowIso,
  };
}

export function matchesPipelineFilter(
  project: { id: string; name: string },
  record: ProjectPipelineRecord | null | undefined,
  filter: PipelineFilterState,
  now: Date = new Date(),
): boolean {
  const mode = filter.mode;
  const stage: PipelineStageId = record?.stage ?? "backlog";
  const openReviews = totalOpenReviews(record);

  if (mode === "due_soon") {
    if (!record || stage === "delivered") return false;
    const dl = classifyDeadline(record.dueDate, now);
    if (dl.status !== "overdue" && dl.status !== "today" && dl.status !== "soon") {
      return false;
    }
  } else if (mode === "open_reviews") {
    if (openReviews <= 0) return false;
  } else if (mode === "pinned") {
    if (!record?.pinned) return false;
  } else if (mode === "active_only") {
    if (stage === "delivered") return false;
  } else if (mode !== "all") {
    if (stage !== mode) return false;
  }

  if (filter.client && filter.client !== "__all__") {
    if ((record?.client ?? "") !== filter.client) return false;
  }

  if (filter.platform && filter.platform !== "__all__") {
    if ((record?.platform ?? "") !== filter.platform) return false;
  }

  const q = filter.query.trim().toLowerCase();
  if (q) {
    const haystack = [
      project.name,
      record?.client ?? "",
      record?.notes ?? "",
      ...(record?.tags ?? []),
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  return true;
}

export function sortProjectsForSchedule(
  entries: readonly BoardProjectEntry[],
  now: Date = new Date(),
): BoardProjectEntry[] {
  const statusRank: Record<DeadlineStatus, number> = {
    overdue: 0,
    today: 1,
    soon: 2,
    upcoming: 3,
    none: 4,
  };
  return [...entries].sort((a, b) => {
    const ap = a.record?.pinned ? 0 : 1;
    const bp = b.record?.pinned ? 0 : 1;
    if (ap !== bp) return ap - bp;

    const aDelivered = a.record?.stage === "delivered" ? 1 : 0;
    const bDelivered = b.record?.stage === "delivered" ? 1 : 0;
    if (aDelivered !== bDelivered) return aDelivered - bDelivered;

    const ad = classifyDeadline(a.record?.dueDate ?? "", now);
    const bd = classifyDeadline(b.record?.dueDate ?? "", now);
    if (statusRank[ad.status] !== statusRank[bd.status]) {
      return statusRank[ad.status] - statusRank[bd.status];
    }
    if (ad.status !== "none" && bd.status !== "none" && ad.daysDelta !== bd.daysDelta) {
      return ad.daysDelta - bd.daysDelta;
    }

    const ar = getPriorityMeta(a.record?.priority).rank;
    const br = getPriorityMeta(b.record?.priority).rank;
    if (ar !== br) return ar - br;

    return a.name.localeCompare(b.name);
  });
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

type TranslatorFn = (key: string, params?: Record<string, string | number>) => string;

export function formatPipelineMarkdownReport(
  entries: readonly BoardProjectEntry[],
  t?: TranslatorFn,
  now: Date = new Date(),
): string {
  const tr = (k: string, p?: Record<string, string | number>) =>
    t ? t(k, p) : k;
  const sorted = sortProjectsForSchedule(entries, now);
  const dateStr = formatLocalDateOffset(0, now);
  const lines: string[] = [
    `# ${tr("项目看板汇总")} (${dateStr})`,
    "",
    `| ${tr("项目")} | ${tr("阶段")} | ${tr("优先级")} | ${tr("客户/频道")} | ${tr("平台")} | ${tr("截止日期")} | ${tr("待改审片")} | ${tr("交付清单")} | ${tr("备注")} |`,
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];
  for (const entry of sorted) {
    const r = entry.record;
    const stageLabel = tr(`stage.${r?.stage ?? "backlog"}`);
    const priorityLabel = tr(`priority.${r?.priority ?? "normal"}`);
    const platformLabel = r?.platform ? tr(`platform.${r.platform}`) : "—";
    const open = totalOpenReviews(r);
    const ck = r ? checklistProgress(r.checklist) : { done: 0, total: DEFAULT_CHECKLIST_TEMPLATES.length };
    const safeName = entry.name.replace(/\|/g, "\\|");
    const safeClient = (r?.client || "—").replace(/\|/g, "\\|");
    const safeNotes = (r?.notes || "").replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
    lines.push(
      `| ${r?.pinned ? "★ " : ""}${safeName} | ${stageLabel} | ${priorityLabel} | ${safeClient} | ${platformLabel} | ${r?.dueDate || "—"} | ${open} | ${ck.done}/${ck.total} | ${safeNotes || "—"} |`,
    );
  }
  return lines.join("\n");
}

export function formatPipelineCsv(
  entries: readonly BoardProjectEntry[],
  t?: TranslatorFn,
): string {
  const tr = (k: string) => (t ? t(k) : k);
  const header = [
    tr("项目"),
    tr("阶段"),
    tr("优先级"),
    tr("客户/频道"),
    tr("平台"),
    tr("截止日期"),
    tr("标签"),
    tr("待改审片"),
    tr("交付清单"),
    tr("备注"),
  ];
  const rows: string[] = [header.map(escapeCsvCell).join(",")];
  for (const entry of entries) {
    const r = entry.record;
    const ck = r
      ? checklistProgress(r.checklist)
      : { done: 0, total: DEFAULT_CHECKLIST_TEMPLATES.length };
    const row = [
      entry.name,
      tr(`stage.${r?.stage ?? "backlog"}`),
      tr(`priority.${r?.priority ?? "normal"}`),
      r?.client ?? "",
      r?.platform ? tr(`platform.${r.platform}`) : "",
      r?.dueDate ?? "",
      (r?.tags ?? []).join(" "),
      String(totalOpenReviews(r)),
      `${ck.done}/${ck.total}`,
      (r?.notes ?? "").replace(/\r?\n/g, " "),
    ];
    rows.push(row.map(escapeCsvCell).join(","));
  }
  return rows.join("\n");
}
