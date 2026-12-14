import { randomUUID } from "node:crypto";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["storageDomain", "typert"];

const noteSchema = z.object({
  id: z.string(),
  frame: z.number().int().min(0),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  text: z.string().trim().min(1).max(400),
  resolved: z.boolean(),
  createdAt: z.number(),
});

const timelineNotesSchema = z.object({
  notes: z.array(noteSchema).max(500),
});

const spec = defineDomain({
  name: "chatcut_frame_review",
  version: 1,
  tables: { timelines: domainTable(timelineNotesSchema) },
});

export class FrameReview extends TypertRemoteService {
  static inject = ["storageDomain", "typert"];

  constructor(private host: Context) {
    super(host, "frameReview");
  }

  private async updateNotes(
    timelineId: string,
    mutate: (
      current: z.infer<typeof noteSchema>[],
    ) => z.infer<typeof noteSchema>[],
  ) {
    const db = await this.host.storageDomain.open(spec);
    try {
      const existing = db.table("timelines").get(timelineId)?.notes ?? [];
      const next = mutate(existing).sort(
        (a, b) => a.frame - b.frame || a.createdAt - b.createdAt,
      );
      const parsed = timelineNotesSchema.parse({ notes: next });
      if (parsed.notes.length > 0) {
        await db.table("timelines").put(timelineId, parsed);
      } else {
        await db.table("timelines").delete(timelineId);
      }
      return parsed.notes;
    } finally {
      await db.close();
    }
  }

  @Remote async list(input: { timelineId: string }): Promise<{
    notes: {
      id: string;
      frame: number;
      x: number;
      y: number;
      text: string;
      resolved: boolean;
      createdAt: number;
    }[];
  }> {
    const db = await this.host.storageDomain.open(spec);
    try {
      const notes = db.table("timelines").get(input.timelineId)?.notes ?? [];
      return {
        notes: [...notes].sort(
          (a, b) => a.frame - b.frame || a.createdAt - b.createdAt,
        ),
      };
    } finally {
      await db.close();
    }
  }

  @Remote async add(input: {
    timelineId: string;
    frame: number;
    x: number;
    y: number;
    text: string;
  }): Promise<{
    notes: {
      id: string;
      frame: number;
      x: number;
      y: number;
      text: string;
      resolved: boolean;
      createdAt: number;
    }[];
  }> {
    const text = input.text.trim();
    if (!text) throw new Error("批注内容不能为空");
    const note = noteSchema.parse({
      id: randomUUID(),
      frame: Math.max(0, Math.round(input.frame)),
      x: Math.min(1, Math.max(0, input.x)),
      y: Math.min(1, Math.max(0, input.y)),
      text,
      resolved: false,
      createdAt: Date.now(),
    });
    const notes = await this.updateNotes(input.timelineId, (current) => [
      ...current,
      note,
    ]);
    return { notes };
  }

  @Remote async toggleResolved(input: {
    timelineId: string;
    id: string;
  }): Promise<{
    notes: {
      id: string;
      frame: number;
      x: number;
      y: number;
      text: string;
      resolved: boolean;
      createdAt: number;
    }[];
  }> {
    const notes = await this.updateNotes(input.timelineId, (current) =>
      current.map((note) =>
        note.id === input.id ? { ...note, resolved: !note.resolved } : note,
      ),
    );
    return { notes };
  }

  @Remote async deleteNote(input: { timelineId: string; id: string }): Promise<{
    notes: {
      id: string;
      frame: number;
      x: number;
      y: number;
      text: string;
      resolved: boolean;
      createdAt: number;
    }[];
  }> {
    const notes = await this.updateNotes(input.timelineId, (current) =>
      current.filter((note) => note.id !== input.id),
    );
    return { notes };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(FrameReview);
}
