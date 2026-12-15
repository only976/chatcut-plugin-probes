import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["project", "storageDomain", "typert"];

const tagSchema = z.object({
  id: z.string(),
  label: z.string().min(1),
  color: z.string().min(1),
  hotkey: z.string().min(1).max(2),
});
const eventSchema = z.object({
  id: z.string(),
  frame: z.number().int().nonnegative(),
  tagId: z.string(),
  createdAt: z.number(),
});
const stateSchema = z.object({
  tags: z.array(tagSchema),
  events: z.array(eventSchema),
});
const spec = defineDomain({
  name: "chatcut_live_logger",
  version: 1,
  tables: { timelines: domainTable(stateSchema) },
});

const DEFAULT_TAGS = [
  { id: "great", label: "好镜头", color: "#10b981", hotkey: "1" },
  { id: "highlight", label: "高光", color: "#f59e0b", hotkey: "2" },
  { id: "review", label: "待复盘", color: "#3b82f6", hotkey: "3" },
  { id: "issue", label: "问题", color: "#ef4444", hotkey: "4" },
];

export class LiveLoggerService extends TypertRemoteService {
  static inject = ["project", "storageDomain", "typert"];
  private readonly host: Context;
  private readonly project: NonNullable<PluginHostContext["project"]>;

  constructor(host: Context) {
    super(host, "liveLogger");
    this.host = host;
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("LiveLogger requires project access");
    this.project = hostCtx.project;
  }

  private async key(timelineId: string): Promise<string> {
    const { project } = await this.project.read();
    return `${project.projectId}:${timelineId}`;
  }

  @Remote async loadState(input: { timelineId: string }): Promise<{
    tags: { id: string; label: string; color: string; hotkey: string }[];
    events: { id: string; frame: number; tagId: string; createdAt: number }[];
  }> {
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const key = await this.key(input.timelineId);
      const row = db.table("timelines").get(key);
      return {
        tags: row?.tags?.length ? row.tags : DEFAULT_TAGS,
        events: row?.events ?? [],
      };
    } finally {
      await db.close();
    }
  }

  @Remote async saveTags(input: {
    timelineId: string;
    tags: { id: string; label: string; color: string; hotkey: string }[];
  }): Promise<{
    tags: { id: string; label: string; color: string; hotkey: string }[];
    events: { id: string; frame: number; tagId: string; createdAt: number }[];
  }> {
    const tags = z.array(tagSchema).parse(input.tags).slice(0, 12);
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const key = await this.key(input.timelineId);
      const prev = db.table("timelines").get(key);
      const events = prev?.events ?? [];
      await db.table("timelines").put(key, { tags, events });
      return { tags, events };
    } finally {
      await db.close();
    }
  }

  @Remote async saveEvents(input: {
    timelineId: string;
    events: { id: string; frame: number; tagId: string; createdAt: number }[];
  }): Promise<{
    tags: { id: string; label: string; color: string; hotkey: string }[];
    events: { id: string; frame: number; tagId: string; createdAt: number }[];
  }> {
    const events = z
      .array(eventSchema)
      .parse(input.events)
      .sort((a, b) => a.frame - b.frame || a.createdAt - b.createdAt);
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const key = await this.key(input.timelineId);
      const prev = db.table("timelines").get(key);
      const tags = prev?.tags?.length ? prev.tags : DEFAULT_TAGS;
      await db.table("timelines").put(key, { tags, events });
      return { tags, events };
    } finally {
      await db.close();
    }
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(LiveLoggerService);
}
