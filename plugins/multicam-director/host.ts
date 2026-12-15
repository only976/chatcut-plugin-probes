import { randomUUID } from "node:crypto";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["project", "storageDomain", "typert"];

const cutSchema = z.object({
  frame: z.number().int().nonnegative(),
  trackId: z.string().min(1),
});
const stateSchema = z.object({ cuts: z.array(cutSchema) });
const spec = defineDomain({
  name: "chatcut_multicam_director",
  version: 1,
  tables: { timelines: domainTable(stateSchema) },
});

type AnyTimelineItem = MemoryProjectModel["timelines"][string]["items"][string];

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function toFps(frameRate: MemoryProjectModel["frameRate"]): number {
  const n = Number(frameRate);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function sortCuts(
  cuts: { frame: number; trackId: string }[],
): { frame: number; trackId: string }[] {
  const byFrame = new Map<number, string>();
  for (const cut of cuts) {
    byFrame.set(Math.max(0, Math.round(Number(cut.frame))), cut.trackId);
  }
  return [...byFrame.entries()]
    .map(([frame, trackId]) => ({ frame, trackId }))
    .sort((a, b) => a.frame - b.frame);
}

export class MulticamDirectorService extends TypertRemoteService {
  static inject = ["project", "storageDomain", "typert"];
  private readonly host: Context;
  private readonly project: NonNullable<PluginHostContext["project"]>;

  constructor(host: Context) {
    super(host, "multicamDirector");
    this.host = host;
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) {
      throw new Error("MulticamDirector requires project access");
    }
    this.project = hostCtx.project;
  }

  private async key(timelineId: string): Promise<string> {
    const { project } = await this.project.read();
    return `${project.projectId}:${timelineId}`;
  }

  @Remote async loadCuts(input: { timelineId: string }): Promise<{
    cuts: { frame: number; trackId: string }[];
  }> {
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const row = db.table("timelines").get(await this.key(input.timelineId));
      return { cuts: row?.cuts ?? [] };
    } finally {
      await db.close();
    }
  }

  @Remote async saveCuts(input: {
    timelineId: string;
    cuts: { frame: number; trackId: string }[];
  }): Promise<{ cuts: { frame: number; trackId: string }[] }> {
    const cuts = sortCuts(z.array(cutSchema).parse(input.cuts));
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      await db
        .table("timelines")
        .put(await this.key(input.timelineId), { cuts });
      return { cuts };
    } finally {
      await db.close();
    }
  }

  @Remote async buildCutTimeline(input: {
    timelineId: string;
    cameraTrackIds: string[];
    cuts: { frame: number; trackId: string }[];
    name?: string;
  }): Promise<{
    timelineId: string;
    name: string;
    segmentCount: number;
    totalFrames: number;
    revision: string;
  }> {
    const cameraTrackIds = [...new Set(input.cameraTrackIds)].filter(Boolean);
    if (cameraTrackIds.length < 2) {
      throw new Error("至少需要两个机位轨道才能生成切换剪辑");
    }
    const snapshot = await this.project.read();
    const fps = toFps(snapshot.project.frameRate);
    const newTimelineId = randomUUID();
    let resultName = "";
    let resultSegments = 0;
    let resultDuration = 0;

    const updated = await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft) => {
        const source = draft.timelines[input.timelineId];
        if (!source) throw new Error("时间线不存在");
        const cameraTracks = cameraTrackIds
          .map((id) => source.videoTracks.find((track) => track.id === id))
          .filter(
            (track): track is (typeof source.videoTracks)[number] =>
              Boolean(track),
          );
        if (cameraTracks.length < 2) {
          throw new Error("找不到足够的机位轨道，请确认轨道仍存在");
        }
        const trackIds = new Set(cameraTracks.map((track) => track.id));
        let duration = 0;
        for (const track of cameraTracks) {
          for (const itemId of track.items) {
            const item = source.items[itemId];
            if (!item) continue;
            const end = Number(item.startFrame) + Number(item.durationFrames);
            if (end > duration) duration = end;
          }
        }
        if (duration <= 0) throw new Error("机位轨道上没有视频片段");

        const cuts = sortCuts(
          input.cuts.map((cut) => ({
            frame: Math.max(0, Math.min(duration, Math.round(cut.frame))),
            trackId: cut.trackId,
          })).filter((cut) => trackIds.has(cut.trackId)),
        );

        const intervals: { start: number; end: number; trackId: string }[] = [];
        let cursor = 0;
        let currentTrackId =
          cuts.length > 0 && cuts[0]!.frame === 0
            ? cuts[0]!.trackId
            : cameraTracks[0]!.id;
        for (const cut of cuts) {
          if (cut.frame === 0) {
            currentTrackId = cut.trackId;
            continue;
          }
          if (cut.frame > cursor && trackIds.has(currentTrackId)) {
            intervals.push({ start: cursor, end: cut.frame, trackId: currentTrackId });
          }
          currentTrackId = cut.trackId;
          cursor = cut.frame;
        }
        if (cursor < duration && trackIds.has(currentTrackId)) {
          intervals.push({ start: cursor, end: duration, trackId: currentTrackId });
        }
        if (intervals.length === 0) {
          throw new Error("没有可生成的切换片段");
        }

        const items: Record<string, AnyTimelineItem> = {};
        const programItemIds: string[] = [];
        for (const interval of intervals) {
          const track = cameraTracks.find((t) => t.id === interval.trackId);
          if (!track) continue;
          for (const itemId of track.items) {
            const item = source.items[itemId];
            if (!item) continue;
            const itemStart = Number(item.startFrame);
            const itemEnd = itemStart + Number(item.durationFrames);
            const overlapStart = Math.max(interval.start, itemStart);
            const overlapEnd = Math.min(interval.end, itemEnd);
            if (overlapEnd <= overlapStart) continue;
            const durationFrames = overlapEnd - overlapStart;
            const offsetFrames = overlapStart - itemStart;
            const cloned: any = {
              ...cloneJson(item),
              id: randomUUID(),
              startFrame: overlapStart,
              durationFrames,
            };
            if (typeof (item as any).sourceIn === "number") {
              cloned.sourceIn =
                Number((item as any).sourceIn) +
                Math.round((offsetFrames / fps) * 1_000_000);
            }
            delete cloned.trackId;
            items[cloned.id] = cloned as AnyTimelineItem;
            programItemIds.push(cloned.id);
          }
        }
        if (programItemIds.length === 0) {
          throw new Error("切换区间内没有可用的视频片段");
        }

        // Preserve edited audio tracks (usually the synced mic track) unchanged.
        const audioTracks: typeof source.audioTracks = [];
        for (const track of source.audioTracks) {
          const clonedTrack = {
            ...cloneJson(track),
            items: [...track.items],
          };
          for (const itemId of track.items) {
            const item = source.items[itemId];
            if (item && !items[itemId]) {
              items[itemId] = cloneJson(item);
            }
          }
          audioTracks.push(clonedTrack);
        }

        const existingNames = new Set(
          Object.values(draft.timelines).map((t) => t.name),
        );
        const baseName = (input.name || "多机位切换").trim() || "多机位切换";
        let n = 1;
        while (existingNames.has(`${baseName} ${n}`)) n++;
        resultName = `${baseName} ${n}`;
        const maxOrder = Math.max(
          0,
          ...Object.values(draft.timelines).map((t) => Number(t.order) || 0),
        );
        const nextTimeline = {
          ...source,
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
              items: programItemIds,
              locked: false,
              muted: false,
              name: "切换剪辑",
              type: "video",
            },
          ],
          audioTracks,
          projectId: draft.projectId,
          originalAspectRatio:
            source.originalAspectRatio ??
            source.compositionWidth / source.compositionHeight,
          smoothAudioCuts: source.smoothAudioCuts ?? true,
        } as typeof source;
        delete (nextTimeline as { relations?: unknown }).relations;
        draft.timelines[newTimelineId] = nextTimeline;
        draft.state = {
          ...draft.state,
          timelineId: newTimelineId,
          selectedEffectIds: [],
          selectedItemIds: [],
          selectedTransitionId: null,
        };
        resultSegments = intervals.length;
        resultDuration = duration;
      },
    );

    return {
      timelineId: newTimelineId,
      name: resultName,
      segmentCount: resultSegments,
      totalFrames: resultDuration,
      revision: updated.revision,
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(MulticamDirectorService);
}
