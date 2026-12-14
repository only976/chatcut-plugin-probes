import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["project", "storageDomain", "typert"];

const prefsSchema = z.object({
  duckDb: z.number().min(-40).max(0),
  fadeFrames: z.number().int().min(1).max(30),
});

const spec = defineDomain({
  name: "chatcut_quick_actions",
  version: 1,
  tables: { prefs: domainTable(prefsSchema) },
});

export class QuickActions extends TypertRemoteService {
  static inject = ["project", "storageDomain", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;

  constructor(private host: Context) {
    super(host, "quickActions");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("QuickActions requires project access");
    this.project = hostCtx.project;
  }

  @Remote async getPrefs(): Promise<{ duckDb: number; fadeFrames: number }> {
    const db = await this.host.storageDomain.open(spec);
    try {
      return (
        db.table("prefs").get("default") ?? { duckDb: -12, fadeFrames: 2 }
      );
    } finally {
      await db.close();
    }
  }

  @Remote async savePrefs(input: {
    duckDb: number;
    fadeFrames: number;
  }): Promise<{ duckDb: number; fadeFrames: number }> {
    const parsed = prefsSchema.parse(input);
    const db = await this.host.storageDomain.open(spec);
    try {
      await db.table("prefs").put("default", parsed);
      return parsed;
    } finally {
      await db.close();
    }
  }

  @Remote async runAction(input: {
    timelineId: string;
    itemIds: string[];
    action:
      | "mute-toggle"
      | "duck-bg"
      | "reset-volume"
      | "short-fades"
      | "align-playhead";
    playheadFrame?: number;
  }): Promise<{ updatedCount: number; message: string }> {
    if (!input.itemIds.length) {
      return { updatedCount: 0, message: "未选中任何片段" };
    }
    const prefs = await this.getPrefs();
    let updatedCount = 0;
    const snapshot = await this.project.read();
    await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft: MemoryProjectModel) => {
        const timeline = draft.timelines[input.timelineId];
        if (!timeline) throw new Error("Timeline no longer exists");
        const items = input.itemIds
          .map((id) => timeline.items[id])
          .filter((item): item is NonNullable<typeof item> => Boolean(item));
        if (!items.length) return;

        if (input.action === "align-playhead") {
          const playhead = Math.max(0, Math.round(input.playheadFrame ?? 0));
          const minStart = Math.min(
            ...items.map((item) => Number(item.startFrame)),
          );
          const delta = playhead - minStart;
          if (delta !== 0) {
            for (const item of items) {
              const nextStart = Math.max(0, Number(item.startFrame) + delta);
              item.startFrame = nextStart as typeof item.startFrame;
              updatedCount++;
            }
          }
          return;
        }

        for (const item of items) {
          if (item.type !== "audio") continue;
          if (input.action === "mute-toggle") {
            item.enabled = item.enabled === false ? true : false;
            updatedCount++;
          } else if (input.action === "duck-bg") {
            item.enabled = true;
            item.volume = { enabled: true, level: prefs.duckDb };
            updatedCount++;
          } else if (input.action === "reset-volume") {
            item.enabled = true;
            item.volume = { enabled: true, level: 0 };
            if (item.animation?.tracks?.decibelAdjustment) {
              delete item.animation.tracks.decibelAdjustment;
            }
            updatedCount++;
          } else if (input.action === "short-fades") {
            const fade = Math.min(
              prefs.fadeFrames,
              Math.floor(Number(item.durationFrames) / 2),
            );
            type FadeFrame = NonNullable<typeof item.fadeInDurationFrames>;
            item.fadeInDurationFrames = fade as FadeFrame;
            item.fadeOutDurationFrames = fade as FadeFrame;
            updatedCount++;
          }
        }
      },
    );

    return {
      updatedCount,
      message:
        updatedCount > 0
          ? `已处理 ${updatedCount} 个片段`
          : "选中的片段不适用于该动作（音频操作仅作用于音频轨片段）",
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(QuickActions);
}
