import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";

export const inject = ["project", "assets", "typert"];

type AnyTimelineItem = MemoryProjectModel["timelines"][string]["items"][string];
type AudioBearingItem = Extract<AnyTimelineItem, { type: "audio" | "video" }>;

type BeatPoint = {
  frame: number;
  timeSec: number;
  strength: number;
  downbeat: boolean;
};

type CachedBeatGrid = {
  signature: string;
  bpm: number;
  periodSec: number;
  beatsSec: { timeSec: number; strength: number; downbeat: boolean }[];
};

function toFps(frameRate: MemoryProjectModel["frameRate"]): number {
  const n = Number(frameRate);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function isAudioBearing(item: AnyTimelineItem): item is AudioBearingItem {
  return item.type === "audio" || item.type === "video";
}

function detectBeatGrid(samples: Float32Array, sampleRate: number): {
  bpm: number;
  periodSec: number;
  beatsSec: { timeSec: number; strength: number; downbeat: boolean }[];
} {
  const hop = Math.max(1, Math.round(sampleRate * 0.01)); // 10ms
  const win = hop * 3; // 30ms energy window
  const frameCount = Math.floor((samples.length - win) / hop) + 1;
  if (frameCount < 120) throw new Error("音频片段太短（不足 1.2 秒），无法分析节拍");

  const energy = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    const offset = i * hop;
    let sum = 0;
    for (let j = 0; j < win; j++) {
      const v = samples[offset + j] ?? 0;
      sum += v * v;
    }
    energy[i] = sum / win;
  }

  // Positive log-energy flux is a lightweight onset envelope that works on
  // speech, percussive music and mixed tracks without external DSP libraries.
  const onset = new Float32Array(frameCount);
  for (let i = 1; i < frameCount; i++) {
    const a = Math.log(1e-7 + energy[i]!);
    const b = Math.log(1e-7 + energy[i - 1]!);
    onset[i] = Math.max(0, a - b);
  }
  const smoothed = new Float32Array(frameCount);
  for (let i = 1; i < frameCount - 1; i++) {
    smoothed[i] =
      onset[i - 1]! * 0.25 + onset[i]! * 0.5 + onset[i + 1]! * 0.25;
  }

  let sumSq = 0;
  for (let i = 0; i < frameCount; i++) sumSq += smoothed[i]! * smoothed[i]!;
  if (sumSq < 1e-9) throw new Error("音频过于安静或没有明显节奏，无法检测节拍");

  // Autocorrelation over 66-200 BPM (10ms frames -> 30..90 frames per beat).
  let bestLag = 50;
  let bestScore = -1;
  for (let lag = 30; lag <= 90; lag++) {
    let dot = 0;
    let aSq = 0;
    let bSq = 0;
    for (let i = lag; i < frameCount; i++) {
      const a = smoothed[i]!;
      const b = smoothed[i - lag]!;
      dot += a * b;
      aSq += a * a;
      bSq += b * b;
    }
    const denom = Math.sqrt(aSq * bSq);
    if (denom <= 1e-9) continue;
    const bpm = 6000 / lag;
    const prior = bpm >= 80 && bpm <= 160 ? 1.06 : 1;
    const score = (dot / denom) * prior;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  // Pick the grid phase with the strongest onset energy across the clip.
  let bestPhase = 0;
  let bestPhaseScore = -1;
  for (let phase = 0; phase < bestLag; phase++) {
    let score = 0;
    for (let i = phase; i < frameCount; i += bestLag) {
      score += smoothed[i]!;
    }
    if (score > bestPhaseScore) {
      bestPhaseScore = score;
      bestPhase = phase;
    }
  }

  const rawBeats: { index: number; strength: number }[] = [];
  const search = 2;
  for (let grid = bestPhase; grid < frameCount; grid += bestLag) {
    let peakIdx = grid;
    let peakVal = -1;
    for (
      let i = Math.max(0, grid - search);
      i <= Math.min(frameCount - 1, grid + search);
      i++
    ) {
      const v = smoothed[i]!;
      if (v > peakVal) {
        peakVal = v;
        peakIdx = i;
      }
    }
    rawBeats.push({ index: peakIdx, strength: peakVal });
  }

  // Downbeat phase: choose which of four beat positions carries most energy.
  let downbeatPhase = 0;
  let downbeatScore = -1;
  for (let phase = 0; phase < 4; phase++) {
    let score = 0;
    for (let k = phase; k < rawBeats.length; k += 4) {
      score += rawBeats[k]!.strength;
    }
    if (score > downbeatScore) {
      downbeatScore = score;
      downbeatPhase = phase;
    }
  }

  let maxStrength = 0;
  for (const beat of rawBeats) maxStrength = Math.max(maxStrength, beat.strength);

  const beatsSec = rawBeats.map((beat, k) => ({
    timeSec: round3((beat.index * hop) / sampleRate),
    strength:
      maxStrength > 0 ? round3(beat.strength / maxStrength) : 0,
    downbeat: k % 4 === downbeatPhase,
  }));

  const periodSec = (bestLag * hop) / sampleRate;
  return {
    bpm: Math.round((60 / periodSec) * 10) / 10,
    periodSec: round3(periodSec),
    beatsSec,
  };
}

export class BeatSyncService extends TypertRemoteService {
  static inject = ["project", "assets", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;
  private readonly cache = new Map<string, CachedBeatGrid>();

  constructor(host: Context) {
    super(host, "beatSync");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("BeatSync requires project access");
    if (!hostCtx.assets) throw new Error("BeatSync requires assets access");
    this.project = hostCtx.project;
    this.assets = hostCtx.assets;
  }

  private signature(item: AudioBearingItem, fps: number): string {
    return [
      item.assetId,
      String(item.startFrame),
      String(item.durationFrames),
      String((item as { sourceIn?: unknown }).sourceIn ?? 0),
      String(fps),
    ].join("|");
  }

  private async computeGrid(
    project: MemoryProjectModel,
    timelineId: string,
    itemId: string,
  ): Promise<{ grid: CachedBeatGrid; item: AudioBearingItem; fps: number }> {
    const timeline = project.timelines[timelineId];
    if (!timeline) throw new Error("时间线不存在");
    const item = timeline.items[itemId];
    if (!item || !isAudioBearing(item)) {
      throw new Error("请选择一个音频或带音频的视频片段作为节拍参考");
    }
    const fps = toFps(project.frameRate);
    const signature = this.signature(item, fps);
    const hit = this.cache.get(`${timelineId}:${itemId}`);
    if (hit && hit.signature === signature) {
      return { grid: hit, item, fps };
    }

    const sourceInMs = Math.max(
      0,
      Math.round(Number((item as { sourceIn?: unknown }).sourceIn ?? 0) / 1000),
    );
    const durationMs = Math.max(
      800,
      Math.round((Number(item.durationFrames) / fps) * 1000),
    );
    const audio = await this.assets.readAudio({
      assetId: item.assetId,
      startMs: sourceInMs,
      endMs: sourceInMs + durationMs,
      sampleRate: 16000,
      channels: 1,
    });
    const detected = detectBeatGrid(audio.data, audio.sampleRate);
    const grid: CachedBeatGrid = {
      signature,
      bpm: detected.bpm,
      periodSec: detected.periodSec,
      beatsSec: detected.beatsSec,
    };
    this.cache.set(`${timelineId}:${itemId}`, grid);
    return { grid, item, fps };
  }

  private toBeatPoints(
    grid: CachedBeatGrid,
    item: AudioBearingItem,
    fps: number,
  ): BeatPoint[] {
    const itemStart = Number(item.startFrame);
    const itemEnd = itemStart + Number(item.durationFrames);
    const points: BeatPoint[] = [];
    for (const beat of grid.beatsSec) {
      const frame = Math.round(itemStart + beat.timeSec * fps);
      if (frame < itemStart || frame > itemEnd) continue;
      points.push({
        frame,
        timeSec: beat.timeSec,
        strength: beat.strength,
        downbeat: beat.downbeat,
      });
    }
    return points;
  }

  @Remote async scanBeats(input: {
    timelineId: string;
    itemId: string;
  }): Promise<{
    timelineId: string;
    itemId: string;
    itemName: string;
    bpm: number;
    periodSec: number;
    fps: number;
    durationFrames: number;
    beats: {
      frame: number;
      timeSec: number;
      strength: number;
      downbeat: boolean;
    }[];
  }> {
    const { project } = await this.project.read();
    const { grid, item, fps } = await this.computeGrid(
      project,
      input.timelineId,
      input.itemId,
    );
    const timeline = project.timelines[input.timelineId]!;
    const asset = project.assets[item.assetId];
    const beats = this.toBeatPoints(grid, item, fps).map((b) => ({
      frame: b.frame,
      timeSec: b.timeSec,
      strength: b.strength,
      downbeat: b.downbeat,
    }));
    return {
      timelineId: input.timelineId,
      itemId: input.itemId,
      itemName: asset?.name || timeline.name || item.assetId,
      bpm: grid.bpm,
      periodSec: grid.periodSec,
      fps,
      durationFrames: Number(item.durationFrames),
      beats,
    };
  }

  @Remote async alignItems(input: {
    timelineId: string;
    referenceItemId: string;
    itemIds: string[];
    edge: "start" | "end";
    maxShiftFrames: number;
  }): Promise<{
    updatedCount: number;
    revision: string;
    moved: {
      itemId: string;
      fromFrame: number;
      toFrame: number;
      deltaFrames: number;
      beatFrame: number;
    }[];
  }> {
    const edge = input.edge === "end" ? "end" : "start";
    const maxShift = Math.max(
      1,
      Math.min(120, Math.round(input.maxShiftFrames || 12)),
    );
    const snapshot = await this.project.read();
    const { grid, item: reference, fps } = await this.computeGrid(
      snapshot.project,
      input.timelineId,
      input.referenceItemId,
    );
    const beatPoints = this.toBeatPoints(grid, reference, fps).map((b) => b.frame);
    if (!beatPoints.length) {
      throw new Error("没有检测到可用拍点，请换一段节奏更清晰的音乐");
    }

    const targetIds = [...new Set(input.itemIds)].filter(
      (id) => id !== input.referenceItemId,
    );
    const moved: {
      itemId: string;
      fromFrame: number;
      toFrame: number;
      deltaFrames: number;
      beatFrame: number;
    }[] = [];

    const res = await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft) => {
        const timeline = draft.timelines[input.timelineId];
        if (!timeline) throw new Error("时间线不存在");
        for (const itemId of targetIds) {
          const item = timeline.items[itemId];
          if (!item) continue;
          const start = Number(item.startFrame);
          const boundary =
            edge === "end" ? start + Number(item.durationFrames) : start;
          let bestBeat = beatPoints[0]!;
          let bestDist = Math.abs(bestBeat - boundary);
          for (const beat of beatPoints) {
            const dist = Math.abs(beat - boundary);
            if (dist < bestDist) {
              bestDist = dist;
              bestBeat = beat;
            }
          }
          if (bestDist > maxShift || bestDist === 0) continue;
          const nextStart = Math.max(0, start + (bestBeat - boundary));
          const delta = nextStart - start;
          if (delta === 0) continue;
          item.startFrame = nextStart as typeof item.startFrame;
          moved.push({
            itemId,
            fromFrame: start,
            toFrame: nextStart,
            deltaFrames: delta,
            beatFrame: bestBeat,
          });
        }
      },
    );

    return {
      updatedCount: moved.length,
      revision: res.revision,
      moved,
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(BeatSyncService);
}
