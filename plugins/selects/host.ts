import { randomUUID } from "node:crypto";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["project", "assets", "storageDomain", "typert"];

const selectionSchema = z.object({
  status: z.enum(["pending", "picked", "rejected"]),
  inFrame: z.number().int().nonnegative(),
  outFrame: z.number().int().nonnegative(),
});
const stateSchema = z.object({
  selections: z.record(z.string(), selectionSchema),
});
const spec = defineDomain({
  name: "chatcut_selects",
  version: 1,
  tables: { projects: domainTable(stateSchema) },
});

type AnyTimelineItem = MemoryProjectModel["timelines"][string]["items"][string];

function toFps(frameRate: MemoryProjectModel["frameRate"]): number {
  const n = Number(frameRate);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function roundMicros(seconds: number): number {
  return Math.max(0, Math.round(seconds * 1_000_000));
}

export class SelectsService extends TypertRemoteService {
  static inject = ["project", "assets", "storageDomain", "typert"];
  private readonly host: Context;
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;

  constructor(host: Context) {
    super(host, "selects");
    this.host = host;
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("Selects requires project access");
    if (!hostCtx.assets) throw new Error("Selects requires assets access");
    this.project = hostCtx.project;
    this.assets = hostCtx.assets;
  }

  private async storeKey(): Promise<string> {
    const hostCtx = this.host as PluginHostContext;
    if (hostCtx.projectId) return hostCtx.projectId;
    const { project } = await this.project.read();
    return project.projectId;
  }

  @Remote async loadSelections(): Promise<{
    selections: Record<
      string,
      { status: "pending" | "picked" | "rejected"; inFrame: number; outFrame: number }
    >;
  }> {
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const key = await this.storeKey();
      const row = db.table("projects").get(key);
      return { selections: row?.selections ?? {} };
    } finally {
      await db.close();
    }
  }

  @Remote async saveSelection(input: {
    assetId: string;
    status: "pending" | "picked" | "rejected";
    inFrame: number;
    outFrame: number;
  }): Promise<{
    selections: Record<
      string,
      { status: "pending" | "picked" | "rejected"; inFrame: number; outFrame: number }
    >;
  }> {
    const assetId = String(input.assetId || "").trim();
    if (!assetId) throw new Error("缺少素材 ID");
    const parsed = selectionSchema.parse({
      status: input.status,
      inFrame: Math.max(0, Math.round(Number(input.inFrame) || 0)),
      outFrame: Math.max(0, Math.round(Number(input.outFrame) || 0)),
    });
    if (parsed.outFrame < parsed.inFrame) {
      throw new Error("出点不能早于入点");
    }
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const key = await this.storeKey();
      const prev = db.table("projects").get(key)?.selections ?? {};
      const next = { ...prev, [assetId]: parsed };
      await db.table("projects").put(key, { selections: next });
      return { selections: next };
    } finally {
      await db.close();
    }
  }

  @Remote async readThumbs(input: { assetIds: string[] }): Promise<{
    thumbs: { assetId: string; base64Png?: string; error?: string }[];
  }> {
    const ids = [...new Set(input.assetIds)].slice(0, 24);
    const thumbs: { assetId: string; base64Png?: string; error?: string }[] =
      [];
    for (const assetId of ids) {
      try {
        const frames = await this.assets.readFrames({
          assetId,
          timestamps: [0],
        });
        const first = frames[0];
        if (!first) throw new Error("没有画面帧");
        thumbs.push({
          assetId,
          base64Png: Buffer.from(first.data).toString("base64"),
        });
      } catch (err) {
        thumbs.push({
          assetId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return { thumbs };
  }

  @Remote async importVideos(input: { paths: string[] }): Promise<{
    imported: string[];
    failed: { path: string; error: string }[];
  }> {
    const paths = input.paths
      .map((p) => String(p || "").trim())
      .filter(Boolean)
      .slice(0, 200);
    const imported: string[] = [];
    const failed: { path: string; error: string }[] = [];
    for (const path of paths) {
      try {
        const res = await this.assets.import({
          source: { type: "file", path },
          type: "video",
          skipTranscription: true,
        });
        imported.push(res.assetId);
      } catch (err) {
        failed.push({
          path,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return { imported, failed };
  }

  @Remote async createRoughCut(input: {
    items: { assetId: string; inFrame: number; outFrame: number }[];
    name?: string;
  }): Promise<{
    timelineId: string;
    name: string;
    clipCount: number;
    totalFrames: number;
    revision: string;
  }> {
    const requested = input.items
      .map((item) => ({
        assetId: String(item.assetId || ""),
        inFrame: Math.max(0, Math.round(Number(item.inFrame) || 0)),
        outFrame: Math.max(0, Math.round(Number(item.outFrame) || 0)),
      }))
      .filter((item) => item.assetId);
    if (requested.length === 0) throw new Error("请先收藏至少一条素材");

    const snapshot = await this.project.read();
    const fps = toFps(snapshot.project.frameRate);
    const newTimelineId = randomUUID();
    let resultName = "";
    let resultClipCount = 0;
    let resultTotalFrames = 0;

    const updated = await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft) => {
        const base =
          draft.timelines[draft.state.timelineId] ??
          Object.values(draft.timelines)[0];
        if (!base) throw new Error("当前工程没有可用时间线作为模板");
        const compWidth = Number(base.compositionWidth) || 1920;
        const compHeight = Number(base.compositionHeight) || 1080;

        const existingNames = new Set(
          Object.values(draft.timelines).map((t) => t.name),
        );
        const baseName = (input.name || "精选粗剪").trim() || "精选粗剪";
        let n = 1;
        while (existingNames.has(`${baseName} ${n}`)) n++;
        resultName = `${baseName} ${n}`;

        const items: Record<string, AnyTimelineItem> = {};
        const videoItemIds: string[] = [];
        const audioItemIds: string[] = [];
        let cursor = 0;
        let clipCount = 0;

        for (const req of requested) {
          const asset = draft.assets[req.assetId];
          if (!asset || asset.type !== "video") continue;
          const sourceDurationMicros = Number(asset.duration || 0);
          const sourceFrames = Math.max(
            1,
            Math.floor((sourceDurationMicros / 1_000_000) * fps),
          );
          const inFrame = Math.max(0, Math.min(req.inFrame, sourceFrames - 1));
          const outFrame = Math.max(
            inFrame,
            Math.min(req.outFrame, sourceFrames - 1),
          );
          const durationFrames = Math.max(1, outFrame - inFrame + 1);
          const sourceIn = roundMicros(inFrame / fps);

          const sourceWidth = Number(asset.width) || compWidth;
          const sourceHeight = Number(asset.height) || compHeight;
          const scale = Math.min(
            compWidth / sourceWidth,
            compHeight / sourceHeight,
          );
          const displayWidth = sourceWidth * scale;
          const displayHeight = sourceHeight * scale;

          const videoId = randomUUID();
          const videoItem = {
            assetId: asset.id,
            composite: {
              blendingMode: "normal",
              borderRadius: 0,
              enabled: true,
              opacity: 1,
            },
            crop: { bottom: 0, enabled: true, left: 0, right: 0, top: 0 },
            durationFrames,
            fadeInDurationFrames: 0,
            fadeOutDurationFrames: 0,
            id: videoId,
            keepAspectRatio: true,
            sourceIn,
            startFrame: cursor,
            transform: {
              enabled: true,
              height: displayHeight,
              left: (compWidth - displayWidth) / 2,
              rotation: 0,
              top: (compHeight - displayHeight) / 2,
              width: displayWidth,
            },
            type: "video",
          };
          items[videoId] = videoItem as unknown as AnyTimelineItem;
          videoItemIds.push(videoId);

          if (asset.hasAudio) {
            const audioId = randomUUID();
            const audioItem = {
              assetId: asset.id,
              audioPitchMode: "preservePitch",
              durationFrames,
              fadeInDurationFrames: 0,
              fadeOutDurationFrames: 0,
              id: audioId,
              sourceIn,
              startFrame: cursor,
              type: "audio",
              volume: { enabled: true, level: 0 },
            };
            items[audioId] = audioItem as unknown as AnyTimelineItem;
            audioItemIds.push(audioId);
          }

          cursor += durationFrames;
          clipCount++;
        }

        if (clipCount === 0) {
          throw new Error("所选素材中没有可用的视频片段");
        }
        resultClipCount = clipCount;
        resultTotalFrames = cursor;

        const maxOrder = Math.max(
          0,
          ...Object.values(draft.timelines).map((t) => Number(t.order) || 0),
        );
        const nextTimeline = {
          ...base,
          id: newTimelineId,
          name: resultName,
          order: maxOrder + 1,
          hidden: false,
          items,
          markers: [],
          audioEffects: [],
          audioTransitions: [],
          pixelEffects: [],
          pixelTransitions: [],
          captionTracks: [],
          captionSettings: { enabled: false },
          videoTracks: [
            {
              hidden: false,
              id: randomUUID(),
              items: videoItemIds,
              locked: false,
              muted: false,
              name: null,
              type: "video",
            },
          ],
          audioTracks:
            audioItemIds.length > 0
              ? [
                  {
                    hidden: false,
                    id: randomUUID(),
                    items: audioItemIds,
                    locked: false,
                    muted: false,
                    name: null,
                    type: "audio",
                  },
                ]
              : [],
          projectId: draft.projectId,
          originalAspectRatio:
            base.originalAspectRatio ?? compWidth / compHeight,
          smoothAudioCuts: base.smoothAudioCuts ?? true,
        } as typeof base;
        delete (nextTimeline as { relations?: unknown }).relations;
        draft.timelines[newTimelineId] = nextTimeline;
        draft.state = {
          ...draft.state,
          timelineId: newTimelineId,
          selectedEffectIds: [],
          selectedItemIds: [],
          selectedTransitionId: null,
        };
      },
    );

    return {
      timelineId: newTimelineId,
      name: resultName,
      clipCount: resultClipCount,
      totalFrames: resultTotalFrames,
      revision: updated.revision,
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(SelectsService);
}
