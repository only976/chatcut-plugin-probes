import { type Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";

export const inject = ["project", "assets", "typert"];

type AudioTimelineItem = Extract<
  MemoryProjectModel["timelines"][string]["items"][string],
  { type: "audio" }
>;

type CutAuditItem = {
  itemId: string;
  assetId: string;
  assetName: string;
  trackName: string;
  startFrame: number;
  durationFrames: number;
  fadeInFrames: number;
  fadeOutFrames: number;
  startEdgePeak: number;
  endEdgePeak: number;
  needsFadeIn: boolean;
  needsFadeOut: boolean;
  error?: string;
};

function toFps(frameRate: MemoryProjectModel["frameRate"]): number {
  const n = Number(frameRate);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function edgePeak(samples: Float32Array, fromStart: boolean): number {
  if (samples.length === 0) return 0;
  const windowSize = Math.min(samples.length, 160); // ~10ms @ 16kHz
  let peak = 0;
  if (fromStart) {
    for (let i = 0; i < windowSize; i++) {
      const v = Math.abs(samples[i] ?? 0);
      if (v > peak) peak = v;
    }
  } else {
    const start = samples.length - windowSize;
    for (let i = start; i < samples.length; i++) {
      const v = Math.abs(samples[i] ?? 0);
      if (v > peak) peak = v;
    }
  }
  return Math.round(peak * 1000) / 1000;
}

export class CutFadeReview extends TypertRemoteService {
  static inject = ["project", "assets", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;

  constructor(ctx: Context) {
    super(ctx, "cutFadeReview");
    const host = ctx as PluginHostContext;
    if (!host.project) throw new Error("CutFadeReview requires project access");
    if (!host.assets) throw new Error("CutFadeReview requires assets access");
    this.project = host.project;
    this.assets = host.assets;
  }

  @Remote async scan(input: {
    timelineId: string;
    peakThreshold?: number;
  }): Promise<{
    timelineId: string;
    fps: number;
    revision: string;
    items: {
      itemId: string;
      assetId: string;
      assetName: string;
      trackName: string;
      startFrame: number;
      durationFrames: number;
      fadeInFrames: number;
      fadeOutFrames: number;
      startEdgePeak: number;
      endEdgePeak: number;
      needsFadeIn: boolean;
      needsFadeOut: boolean;
      error?: string;
    }[];
  }> {
    const threshold =
      typeof input.peakThreshold === "number" && input.peakThreshold >= 0
        ? input.peakThreshold
        : 0.05;
    const { project, revision } = await this.project.read();
    const timeline = project.timelines[input.timelineId];
    if (!timeline) throw new Error("Timeline no longer exists");

    const fps = toFps(project.frameRate);
    const trackNames = new Map<string, string>();
    for (const track of timeline.audioTracks) {
      for (const itemId of track.items) {
        trackNames.set(itemId, track.name || "Audio");
      }
    }

    const audioItems = Object.values(timeline.items)
      .filter((item): item is AudioTimelineItem => item.type === "audio")
      .sort((a, b) => Number(a.startFrame) - Number(b.startFrame));

    const results: CutAuditItem[] = [];
    for (const item of audioItems) {
      const asset = project.assets[item.assetId];
      const assetName = asset?.name || item.assetId;
      const trackName = trackNames.get(item.id) ?? "Audio";
      const startFrame = Number(item.startFrame);
      const durationFrames = Number(item.durationFrames);
      const fadeInFrames = Number(item.fadeInDurationFrames ?? 0);
      const fadeOutFrames = Number(item.fadeOutDurationFrames ?? 0);
      const sourceInMs = Math.max(0, Math.round(Number(item.sourceIn) / 1000));
      const clipMs = Math.max(10, Math.round((durationFrames / fps) * 1000));
      const windowMs = Math.min(30, clipMs);

      let startEdgePeak = 0;
      let endEdgePeak = 0;
      let error: string | undefined;

      try {
        const startSamples = await this.assets.readAudio({
          assetId: item.assetId,
          startMs: sourceInMs,
          endMs: sourceInMs + windowMs,
          sampleRate: 16000,
          channels: 1,
        });
        startEdgePeak = edgePeak(startSamples.data, true);

        const endStartMs = Math.max(sourceInMs, sourceInMs + clipMs - windowMs);
        const endSamples = await this.assets.readAudio({
          assetId: item.assetId,
          startMs: endStartMs,
          endMs: sourceInMs + clipMs,
          sampleRate: 16000,
          channels: 1,
        });
        endEdgePeak = edgePeak(endSamples.data, false);
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }

      results.push({
        itemId: item.id,
        assetId: item.assetId,
        assetName,
        trackName,
        startFrame,
        durationFrames,
        fadeInFrames,
        fadeOutFrames,
        startEdgePeak,
        endEdgePeak,
        needsFadeIn: !error && fadeInFrames === 0 && startEdgePeak >= threshold,
        needsFadeOut: !error && fadeOutFrames === 0 && endEdgePeak >= threshold,
        error,
      });
    }

    return {
      timelineId: input.timelineId,
      fps,
      revision,
      items: results,
    };
  }

  @Remote async applyFades(input: {
    timelineId: string;
    itemIds: string[];
    fadeFrames: number;
    mode: "risk-only" | "all" | "clear";
    riskMap?: Record<string, { in: boolean; out: boolean }>;
  }): Promise<{ updatedCount: number; revision: string }> {
    if (
      !Number.isInteger(input.fadeFrames) ||
      input.fadeFrames < 0 ||
      input.fadeFrames > 30
    ) {
      throw new Error("fadeFrames must be an integer between 0 and 30");
    }

    const targetIds = new Set(input.itemIds);
    let updatedCount = 0;
    const snapshot = await this.project.read();
    const res = await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft) => {
        const timeline = draft.timelines[input.timelineId];
        if (!timeline) throw new Error("Timeline no longer exists");
        for (const id of targetIds) {
          const item = timeline.items[id];
          if (!item || item.type !== "audio") continue;
          const maxFade = Math.floor(Number(item.durationFrames) / 2);
          const nextFade = Math.min(input.fadeFrames, maxFade);
          type FadeFrame = NonNullable<typeof item.fadeInDurationFrames>;

          if (input.mode === "clear") {
            if (
              Number(item.fadeInDurationFrames ?? 0) !== 0 ||
              Number(item.fadeOutDurationFrames ?? 0) !== 0
            ) {
              item.fadeInDurationFrames = 0 as FadeFrame;
              item.fadeOutDurationFrames = 0 as FadeFrame;
              updatedCount++;
            }
            continue;
          }

          if (input.mode === "all") {
            item.fadeInDurationFrames = nextFade as FadeFrame;
            item.fadeOutDurationFrames = nextFade as FadeFrame;
            updatedCount++;
            continue;
          }

          const risk = input.riskMap?.[id];
          let changed = false;
          if (risk?.in && Number(item.fadeInDurationFrames ?? 0) === 0) {
            item.fadeInDurationFrames = nextFade as FadeFrame;
            changed = true;
          }
          if (risk?.out && Number(item.fadeOutDurationFrames ?? 0) === 0) {
            item.fadeOutDurationFrames = nextFade as FadeFrame;
            changed = true;
          }
          if (changed) updatedCount++;
        }
      },
    );

    return {
      updatedCount,
      revision: res.revision,
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(CutFadeReview);
}
