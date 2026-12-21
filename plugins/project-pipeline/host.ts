import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";
import {
  type ProjectPipelineRecord,
  createDefaultRecord,
  isValidPlatform,
  isValidPriority,
  isValidStage,
  normalizeRecord,
} from "./shared";

export const inject = ["storageDomain", "typert"];

const checklistItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  done: z.boolean(),
  isDefault: z.boolean().optional(),
});

const metricsSchema = z.object({
  openCutReviews: z.number(),
  openAssetReviews: z.number(),
  assetCount: z.number(),
  durationSec: z.number(),
  width: z.number(),
  height: z.number(),
  fps: z.number(),
  syncedAt: z.string(),
});

const storedRecordSchema = z.object({
  projectId: z.string().optional(),
  stage: z.string().optional(),
  priority: z.string().optional(),
  client: z.string().optional(),
  platform: z.string().optional(),
  dueDate: z.string().optional(),
  tags: z.array(z.string()).optional(),
  notes: z.string().optional(),
  pinned: z.boolean().optional(),
  checklist: z.array(checklistItemSchema).optional(),
  metrics: metricsSchema.nullable().optional(),
  hasUserMeta: z.boolean().optional(),
  updatedAt: z.string().optional(),
});

const spec = defineDomain({
  name: "chatcut_project_pipeline",
  version: 1,
  tables: {
    projects: domainTable(storedRecordSchema),
  },
});

export class ProjectPipelineService extends TypertRemoteService {
  static inject = ["storageDomain", "typert"];
  private readonly host: Context;
  private storageTail: Promise<void> = Promise.resolve();

  constructor(host: Context) {
    super(host, "projectPipeline");
    this.host = host;
  }

  private withDb<T>(operation: (db: any) => Promise<T> | T): Promise<T> {
    const run = this.storageTail.then(async () => {
      const db = await (this.host as any).storageDomain.open(spec);
      try {
        return await operation(db);
      } finally {
        await db.close();
      }
    });
    this.storageTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  @Remote async listAll(): Promise<{
    records: Record<string, {
      projectId: string;
      stage: string;
      priority: string;
      client: string;
      platform: string;
      dueDate: string;
      tags: string[];
      notes: string;
      pinned: boolean;
      checklist: { id: string; label: string; done: boolean; isDefault?: boolean }[];
      metrics: {
        openCutReviews: number;
        openAssetReviews: number;
        assetCount: number;
        durationSec: number;
        width: number;
        height: number;
        fps: number;
        syncedAt: string;
      } | null;
      hasUserMeta: boolean;
      updatedAt: string;
    }>;
  }> {
    const records: Record<string, ProjectPipelineRecord> = {};
    await this.withDb((db) => {
      for (const [key, raw] of db.table("projects").entries()) {
        const id = String(key);
        if (!id) continue;
        records[id] = normalizeRecord(id, raw);
      }
    });
    return { records };
  }

  @Remote async getProject(input: {
    projectId: string;
  }): Promise<{
    record: {
      projectId: string;
      stage: string;
      priority: string;
      client: string;
      platform: string;
      dueDate: string;
      tags: string[];
      notes: string;
      pinned: boolean;
      checklist: { id: string; label: string; done: boolean; isDefault?: boolean }[];
      metrics: {
        openCutReviews: number;
        openAssetReviews: number;
        assetCount: number;
        durationSec: number;
        width: number;
        height: number;
        fps: number;
        syncedAt: string;
      } | null;
      hasUserMeta: boolean;
      updatedAt: string;
    } | null;
  }> {
    const id = input.projectId.trim();
    if (!id) return { record: null };
    const raw = await this.withDb((db) => db.table("projects").get(id));
    if (!raw) return { record: null };
    return { record: normalizeRecord(id, raw) };
  }

  @Remote async upsertProject(input: {
    projectId: string;
    stage?: string;
    priority?: string;
    client?: string;
    platform?: string;
    dueDate?: string;
    tags?: string[];
    notes?: string;
    pinned?: boolean;
    checklist?: { id: string; label: string; done: boolean; isDefault?: boolean }[];
  }): Promise<{
    record: {
      projectId: string;
      stage: string;
      priority: string;
      client: string;
      platform: string;
      dueDate: string;
      tags: string[];
      notes: string;
      pinned: boolean;
      checklist: { id: string; label: string; done: boolean; isDefault?: boolean }[];
      metrics: {
        openCutReviews: number;
        openAssetReviews: number;
        assetCount: number;
        durationSec: number;
        width: number;
        height: number;
        fps: number;
        syncedAt: string;
      } | null;
      hasUserMeta: boolean;
      updatedAt: string;
    };
  }> {
    const id = input.projectId.trim();
    if (!id) throw new Error("projectId is required");
    const record = await this.withDb(async (db) => {
      const prevRaw = db.table("projects").get(id);
      const base = prevRaw
        ? normalizeRecord(id, prevRaw)
        : createDefaultRecord(id);
      const next = normalizeRecord(id, {
        ...base,
        ...(isValidStage(input.stage) ? { stage: input.stage } : {}),
        ...(isValidPriority(input.priority) ? { priority: input.priority } : {}),
        ...(typeof input.client === "string" ? { client: input.client } : {}),
        ...(isValidPlatform(input.platform) ? { platform: input.platform } : {}),
        ...(typeof input.dueDate === "string" ? { dueDate: input.dueDate } : {}),
        ...(Array.isArray(input.tags) ? { tags: input.tags } : {}),
        ...(typeof input.notes === "string" ? { notes: input.notes } : {}),
        ...(typeof input.pinned === "boolean" ? { pinned: input.pinned } : {}),
        ...(Array.isArray(input.checklist)
          ? { checklist: input.checklist }
          : {}),
        hasUserMeta: true,
        updatedAt: new Date().toISOString(),
      });
      await db.table("projects").put(id, next);
      return next;
    });
    return { record };
  }

  @Remote async setStage(input: {
    projectId: string;
    stage: string;
  }): Promise<{
    record: {
      projectId: string;
      stage: string;
      priority: string;
      client: string;
      platform: string;
      dueDate: string;
      tags: string[];
      notes: string;
      pinned: boolean;
      checklist: { id: string; label: string; done: boolean; isDefault?: boolean }[];
      metrics: {
        openCutReviews: number;
        openAssetReviews: number;
        assetCount: number;
        durationSec: number;
        width: number;
        height: number;
        fps: number;
        syncedAt: string;
      } | null;
      hasUserMeta: boolean;
      updatedAt: string;
    };
  }> {
    if (!isValidStage(input.stage)) {
      throw new Error(`Invalid pipeline stage: ${input.stage}`);
    }
    return this.upsertProject({ projectId: input.projectId, stage: input.stage });
  }

  @Remote async togglePin(input: {
    projectId: string;
  }): Promise<{
    record: {
      projectId: string;
      stage: string;
      priority: string;
      client: string;
      platform: string;
      dueDate: string;
      tags: string[];
      notes: string;
      pinned: boolean;
      checklist: { id: string; label: string; done: boolean; isDefault?: boolean }[];
      metrics: {
        openCutReviews: number;
        openAssetReviews: number;
        assetCount: number;
        durationSec: number;
        width: number;
        height: number;
        fps: number;
        syncedAt: string;
      } | null;
      hasUserMeta: boolean;
      updatedAt: string;
    };
  }> {
    const id = input.projectId.trim();
    if (!id) throw new Error("projectId is required");
    const record = await this.withDb(async (db) => {
      const prevRaw = db.table("projects").get(id);
      const base = prevRaw
        ? normalizeRecord(id, prevRaw)
        : createDefaultRecord(id);
      const next = normalizeRecord(id, {
        ...base,
        pinned: !base.pinned,
        hasUserMeta: true,
        updatedAt: new Date().toISOString(),
      });
      await db.table("projects").put(id, next);
      return next;
    });
    return { record };
  }

  @Remote async toggleChecklistItem(input: {
    projectId: string;
    itemId: string;
  }): Promise<{
    record: {
      projectId: string;
      stage: string;
      priority: string;
      client: string;
      platform: string;
      dueDate: string;
      tags: string[];
      notes: string;
      pinned: boolean;
      checklist: { id: string; label: string; done: boolean; isDefault?: boolean }[];
      metrics: {
        openCutReviews: number;
        openAssetReviews: number;
        assetCount: number;
        durationSec: number;
        width: number;
        height: number;
        fps: number;
        syncedAt: string;
      } | null;
      hasUserMeta: boolean;
      updatedAt: string;
    };
  }> {
    const id = input.projectId.trim();
    const itemId = input.itemId.trim();
    if (!id || !itemId) {
      throw new Error("projectId and itemId are required");
    }
    const record = await this.withDb(async (db) => {
      const prevRaw = db.table("projects").get(id);
      const base = prevRaw
        ? normalizeRecord(id, prevRaw)
        : createDefaultRecord(id);
      const nextChecklist = base.checklist.map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item,
      );
      const next = normalizeRecord(id, {
        ...base,
        checklist: nextChecklist,
        hasUserMeta: true,
        updatedAt: new Date().toISOString(),
      });
      await db.table("projects").put(id, next);
      return next;
    });
    return { record };
  }

  @Remote async syncProjectMetrics(input: {
    projectId: string;
    metrics: {
      openCutReviews: number;
      openAssetReviews: number;
      assetCount: number;
      durationSec: number;
      width: number;
      height: number;
      fps: number;
      syncedAt: string;
    };
  }): Promise<{
    record: {
      projectId: string;
      stage: string;
      priority: string;
      client: string;
      platform: string;
      dueDate: string;
      tags: string[];
      notes: string;
      pinned: boolean;
      checklist: { id: string; label: string; done: boolean; isDefault?: boolean }[];
      metrics: {
        openCutReviews: number;
        openAssetReviews: number;
        assetCount: number;
        durationSec: number;
        width: number;
        height: number;
        fps: number;
        syncedAt: string;
      } | null;
      hasUserMeta: boolean;
      updatedAt: string;
    } | null;
  }> {
    const id = input.projectId.trim();
    if (!id) return { record: null };
    const openCount =
      Math.max(0, Math.round(input.metrics.openCutReviews || 0)) +
      Math.max(0, Math.round(input.metrics.openAssetReviews || 0));
    const record = await this.withDb(async (db) => {
      const prevRaw = db.table("projects").get(id);
      if (!prevRaw && openCount === 0) {
        return null;
      }
      const base = prevRaw
        ? normalizeRecord(id, prevRaw)
        : createDefaultRecord(id);
      const next = normalizeRecord(id, {
        ...base,
        metrics: {
          ...input.metrics,
          syncedAt: input.metrics.syncedAt || new Date().toISOString(),
        },
        hasUserMeta: prevRaw ? base.hasUserMeta : false,
        updatedAt: new Date().toISOString(),
      });
      await db.table("projects").put(id, next);
      return next;
    });
    return { record };
  }

  @Remote async removeProject(input: {
    projectId: string;
  }): Promise<{ ok: boolean }> {
    const id = input.projectId.trim();
    if (!id) return { ok: false };
    await this.withDb(async (db) => {
      await db.table("projects").delete(id);
    });
    return { ok: true };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(ProjectPipelineService);
}
