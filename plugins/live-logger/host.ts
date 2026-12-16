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
  note: z.string().max(2000).optional().default(""),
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

type EventView = {
  id: string;
  frame: number;
  tagId: string;
  note: string;
  createdAt: number;
};

function normalizeEvent(event: Record<string, unknown>): EventView {
  return {
    id: String(event.id ?? ""),
    frame: Math.max(0, Math.round(Number(event.frame) || 0)),
    tagId: String(event.tagId ?? ""),
    note: typeof event.note === "string" ? event.note : "",
    createdAt: Number(event.createdAt) || 0,
  };
}

function markerColor(color: string): "red" | "green" | "blue" | "cyan" | "fuchsia" | "pink" | "purple" | "yellow" {
  switch (color.toLowerCase()) {
    case "#10b981":
      return "green";
    case "#f59e0b":
      return "yellow";
    case "#3b82f6":
      return "blue";
    case "#ef4444":
      return "red";
    case "#8b5cf6":
      return "purple";
    case "#ec4899":
      return "pink";
    case "#06b6d4":
      return "cyan";
    default:
      return "yellow";
  }
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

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
    events: { id: string; frame: number; tagId: string; note: string; createdAt: number }[];
  }> {
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const key = await this.key(input.timelineId);
      const row = db.table("timelines").get(key);
      return {
        tags: row?.tags?.length ? row.tags : DEFAULT_TAGS,
        events: (row?.events ?? []).map((event: Record<string, unknown>) =>
          normalizeEvent(event),
        ),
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
    events: { id: string; frame: number; tagId: string; note: string; createdAt: number }[];
  }> {
    const tags = z.array(tagSchema).parse(input.tags).slice(0, 12);
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const key = await this.key(input.timelineId);
      const prev = db.table("timelines").get(key);
      const events = (prev?.events ?? []).map((event: Record<string, unknown>) =>
        normalizeEvent(event),
      );
      await db.table("timelines").put(key, { tags, events });
      return { tags, events };
    } finally {
      await db.close();
    }
  }

  @Remote async saveEvents(input: {
    timelineId: string;
    events: { id: string; frame: number; tagId: string; note?: string; createdAt: number }[];
  }): Promise<{
    tags: { id: string; label: string; color: string; hotkey: string }[];
    events: { id: string; frame: number; tagId: string; note: string; createdAt: number }[];
  }> {
    const events = z
      .array(eventSchema)
      .parse(input.events)
      .map(normalizeEvent)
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

  @Remote async syncMarkers(input: {
    timelineId: string;
    events: { id: string; frame: number; tagId: string; note?: string; createdAt: number }[];
    tags: { id: string; label: string; color: string; hotkey: string }[];
  }): Promise<{ markerCount: number; revision: string }> {
    const events = z
      .array(eventSchema)
      .parse(input.events)
      .map(normalizeEvent);
    const tags = new Map(input.tags.map((tag) => [tag.id, tag]));
    const snapshot = await this.project.read();
    let markerCount = 0;
    const res = await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft) => {
        const timeline = draft.timelines[input.timelineId];
        if (!timeline) throw new Error("时间线不存在");
        const existing = (timeline.markers ?? []).filter(
          (marker) => !marker.id.startsWith("live-logger:"),
        );
        const managed = events.map((event) => {
          const tag = tags.get(event.tagId);
          return {
            id: `live-logger:${event.id}`,
            name: tag?.label ?? "事件",
            note: event.note?.trim() ? event.note.trim() : null,
            color: markerColor(tag?.color ?? "#f59e0b"),
            startFrame: event.frame,
            durationFrames: 0,
            target: { kind: "timeline" as const },
          };
        });
        markerCount = managed.length;
        timeline.markers = [
          ...cloneJson(existing),
          ...managed,
        ] as typeof timeline.markers;
      },
    );
    return { markerCount, revision: res.revision };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(LiveLoggerService);
}
