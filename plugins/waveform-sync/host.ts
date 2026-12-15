import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";

export const inject = ["project", "assets", "typert"];

type AnyTimelineItem = MemoryProjectModel["timelines"][string]["items"][string];
type AudioBearingItem = Extract<AnyTimelineItem, { type: "audio" | "video" }>;

const ENVELOPE_STEP_SEC = 0.02; // 20ms, 50 Hz envelope
const MAX_ENVELOPE_SECONDS = 180;
const MIN_OVERLAP_SECONDS = 2.5;

type Envelope = {
  values: Float32Array;
  stepSec: number;
  durationSec: number;
  energy: number;
  onsetSec: number;
};

function toFps(frameRate: MemoryProjectModel["frameRate"]): number {
  const n = Number(frameRate);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function isAudioBearing(item: AnyTimelineItem): item is AudioBearingItem {
  return item.type === "audio" || item.type === "video";
}

function normalizeEnvelope(raw: Float32Array): Float32Array {
  let mean = 0;
  for (let i = 0; i < raw.length; i++) mean += raw[i]!;
  mean /= Math.max(1, raw.length);
  const out = new Float32Array(raw.length);
  let sumSq = 0;
  for (let i = 0; i < raw.length; i++) {
    const centered = raw[i]! - mean;
    out[i] = centered;
    sumSq += centered * centered;
  }
  const norm = Math.sqrt(sumSq);
  if (norm <= 1e-9) return new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = out[i]! / norm;
  return out;
}

function correlation(
  ref: Float32Array,
  target: Float32Array,
  startIndex: number,
): { corr: number; overlap: number; refSq: number; targetSq: number } {
  const nr = ref.length;
  const nx = target.length;
  const jStart = Math.max(0, -startIndex);
  const jEnd = Math.min(nx, nr - startIndex);
  const overlap = jEnd - jStart;
  if (overlap <= 0) return { corr: 0, overlap: 0, refSq: 1, targetSq: 1 };
  let dot = 0;
  let refSq = 0;
  let targetSq = 0;
  for (let j = jStart; j < jEnd; j++) {
    const r = ref[startIndex + j]!;
    const x = target[j]!;
    dot += r * x;
    refSq += r * r;
    targetSq += x * x;
  }
  const denom = Math.sqrt(refSq * targetSq);
  return {
    corr: denom > 1e-9 ? dot / denom : 0,
    overlap,
    refSq,
    targetSq,
  };
}

export class WaveformSyncService extends TypertRemoteService {
  static inject = ["project", "assets", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;

  constructor(host: Context) {
    super(host, "waveformSync");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) {
      throw new Error("WaveformSync requires project access");
    }
    if (!hostCtx.assets) {
      throw new Error("WaveformSync requires assets access");
    }
    this.project = hostCtx.project;
    this.assets = hostCtx.assets;
  }

  private async readEnvelope(
    project: MemoryProjectModel,
    item: AudioBearingItem,
    fps: number,
  ): Promise<Envelope> {
    const sourceInMs = Math.max(
      0,
      Math.round(Number((item as { sourceIn?: unknown }).sourceIn ?? 0) / 1000),
    );
    const fullDurationSec = Number(item.durationFrames) / fps;
    const durationSec = Math.min(
      Math.max(0.2, fullDurationSec),
      MAX_ENVELOPE_SECONDS,
    );
    const durationMs = Math.max(200, Math.round(durationSec * 1000));
    const audio = await this.assets.readAudio({
      assetId: item.assetId,
      startMs: sourceInMs,
      endMs: sourceInMs + durationMs,
      sampleRate: 8000,
      channels: 1,
    });
    const samples = audio.data;
    const sr = audio.sampleRate;
    const step = Math.max(1, Math.round(sr * ENVELOPE_STEP_SEC));
    const count = Math.floor(samples.length / step);
    if (count < 50) {
      throw new Error("音频太短（不足 1 秒），无法做波形对齐");
    }
    const raw = new Float32Array(count);
    let maxEnergy = 0;
    for (let i = 0; i < count; i++) {
      const offset = i * step;
      let sum = 0;
      for (let j = 0; j < step; j++) {
        const v = samples[offset + j] ?? 0;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / step);
      raw[i] = Math.sqrt(rms); // compress dynamics slightly
      if (raw[i]! > maxEnergy) maxEnergy = raw[i]!;
    }
    if (maxEnergy < 0.01) {
      throw new Error("音频能量过低或无音轨，无法做波形对齐");
    }
    const stepSec = step / sr;
    const onsetThreshold = maxEnergy * 0.15;
    let onsetIndex = 0;
    for (let i = 0; i < count; i++) {
      if (raw[i]! >= onsetThreshold) {
        onsetIndex = i;
        break;
      }
    }
    return {
      values: normalizeEnvelope(raw),
      stepSec,
      durationSec: (count * step) / sr,
      energy: maxEnergy,
      onsetSec: onsetIndex * stepSec,
    };
  }

  @Remote async scanOffsets(input: {
    timelineId: string;
    referenceItemId: string;
    maxShiftSeconds: number;
  }): Promise<{
    timelineId: string;
    reference: {
      itemId: string;
      name: string;
      startFrame: number;
      durationFrames: number;
      durationSec: number;
    };
    fps: number;
    stepMs: number;
    results: {
      itemId: string;
      name: string;
      type: string;
      startFrame: number;
      durationFrames: number;
      currentOffsetMs: number;
      shiftMs: number;
      shiftFrames: number;
      confidence: number;
      error?: string;
    }[];
  }> {
    const { project } = await this.project.read();
    const timeline = project.timelines[input.timelineId];
    if (!timeline) throw new Error("时间线不存在");
    const fps = toFps(project.frameRate);
    const referenceItem = timeline.items[input.referenceItemId];
    if (!referenceItem || !isAudioBearing(referenceItem)) {
      throw new Error("请选择一个音频或带音频的视频片段作为参考");
    }
    const maxShift = Math.max(
      1,
      Math.min(120, Math.round(input.maxShiftSeconds || 30)),
    );

    const refEnvelope = await this.readEnvelope(project, referenceItem, fps);
    const refStartFrame = Number(referenceItem.startFrame);
    const targets = Object.values(timeline.items)
      .filter(
        (item): item is AudioBearingItem =>
          item.id !== referenceItem.id && isAudioBearing(item),
      )
      .sort((a, b) => Number(a.startFrame) - Number(b.startFrame));

    const results: {
      itemId: string;
      name: string;
      type: string;
      startFrame: number;
      durationFrames: number;
      currentOffsetMs: number;
      shiftMs: number;
      shiftFrames: number;
      confidence: number;
      error?: string;
    }[] = [];

    for (const target of targets) {
      const base = {
        itemId: target.id,
        name: project.assets[target.assetId]?.name || target.id,
        type: target.type,
        startFrame: Number(target.startFrame),
        durationFrames: Number(target.durationFrames),
        currentOffsetMs:
          Math.round(((Number(target.startFrame) - refStartFrame) / fps) * 1000),
      };
      try {
        const targetEnvelope = await this.readEnvelope(project, target, fps);
        const stepSec = refEnvelope.stepSec;
        const relativeStartSec =
          (Number(target.startFrame) - refStartFrame) / fps;
        const maxShiftSteps = Math.floor(maxShift / stepSec);
        const baseIndex = Math.round(relativeStartSec / stepSec);
        const minOverlapSteps = Math.max(
          25,
          Math.floor(
            Math.min(
              MIN_OVERLAP_SECONDS / stepSec,
              0.25 *
                Math.min(
                  refEnvelope.values.length,
                  targetEnvelope.values.length,
                ),
            ),
          ),
        );

        let bestShiftSteps = 0;
        let bestCorr = -Infinity;
        let anyValid = false;
        for (
          let shiftSteps = -maxShiftSteps;
          shiftSteps <= maxShiftSteps;
          shiftSteps++
        ) {
          const startIndex = baseIndex + shiftSteps;
          const c = correlation(
            refEnvelope.values,
            targetEnvelope.values,
            startIndex,
          );
          if (c.overlap < minOverlapSteps) continue;
          anyValid = true;
          // Prefer slight bias toward smaller shifts when correlations tie.
          const score = c.corr - Math.abs(shiftSteps) * 1e-6;
          if (score > bestCorr) {
            bestCorr = score;
            bestShiftSteps = shiftSteps;
          }
        }
        if (!anyValid || bestCorr === -Infinity) {
          throw new Error(
            `重叠时长不足（至少需要约 ${MIN_OVERLAP_SECONDS} 秒重叠音频）`,
          );
        }
        const shiftSec = bestShiftSteps * stepSec;
        const shiftFrames = Math.round(shiftSec * fps);
        const confidence =
          Math.round(Math.max(0, Math.min(1, bestCorr)) * 100) / 100;
        results.push({
          ...base,
          shiftMs: Math.round(shiftSec * 1000),
          shiftFrames,
          confidence,
        });
      } catch (err) {
        results.push({
          ...base,
          shiftMs: 0,
          shiftFrames: 0,
          confidence: 0,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return {
      timelineId: input.timelineId,
      reference: {
        itemId: referenceItem.id,
        name: project.assets[referenceItem.assetId]?.name || referenceItem.id,
        startFrame: refStartFrame,
        durationFrames: Number(referenceItem.durationFrames),
        durationSec: Math.round(refEnvelope.durationSec * 100) / 100,
      },
      fps,
      stepMs: Math.round(refEnvelope.stepSec * 1000),
      results,
    };
  }

  @Remote async autoAlign(input: {
    timelineId: string;
    maxShiftSeconds?: number;
  }): Promise<{
    timelineId: string;
    fps: number;
    stepMs: number;
    reference: {
      itemId: string;
      name: string;
      startFrame: number;
      durationFrames: number;
      onsetSec: number;
    };
    liftFrames: number;
    updatedCount: number;
    revision: string;
    results: {
      itemId: string;
      name: string;
      type: string;
      startFrame: number;
      durationFrames: number;
      shiftMs: number;
      shiftFrames: number;
      confidence: number;
      error?: string;
    }[];
    moved: { itemId: string; fromFrame: number; toFrame: number }[];
  }> {
    const { project } = await this.project.read();
    const timeline = project.timelines[input.timelineId];
    if (!timeline) throw new Error("时间线不存在");
    const fps = toFps(project.frameRate);
    const maxShift = Math.max(
      1,
      Math.min(
        120,
        Math.round(Number(input.maxShiftSeconds) > 0 ? Number(input.maxShiftSeconds) : 30),
      ),
    );
    const candidates = Object.values(timeline.items)
      .filter((item): item is AudioBearingItem => isAudioBearing(item))
      .sort(
        (a, b) =>
          Number(a.startFrame) - Number(b.startFrame) ||
          a.id.localeCompare(b.id),
      );
    if (candidates.length < 2) {
      throw new Error("至少需要两个带音频的片段才能自动对齐");
    }

    const envelopes = new Map<string, Envelope>();
    const readErrors = new Map<string, string>();
    for (const item of candidates) {
      try {
        envelopes.set(item.id, await this.readEnvelope(project, item, fps));
      } catch (err) {
        readErrors.set(
          item.id,
          err instanceof Error ? err.message : String(err),
        );
      }
    }
    if (envelopes.size < 2) {
      throw new Error("至少需要两个可读取音频的片段才能自动对齐");
    }

    // Pick the clip whose waveform event starts latest on the timeline as the
    // anchor. Every other clip then shifts forward (right), avoiding frame-0
    // clamping without moving the anchor.
    let referenceItem: AudioBearingItem | null = null;
    let referenceEnvelope: Envelope | null = null;
    let latestOnset = -Infinity;
    for (const item of candidates) {
      const env = envelopes.get(item.id);
      if (!env) continue;
      const onsetAt = Number(item.startFrame) / fps + env.onsetSec;
      if (onsetAt > latestOnset) {
        latestOnset = onsetAt;
        referenceItem = item;
        referenceEnvelope = env;
      }
    }
    if (!referenceItem || !referenceEnvelope) {
      throw new Error("找不到可用的参考片段");
    }
    const refItem = referenceItem;
    const refEnv = referenceEnvelope;
    const refStartFrame = Number(refItem.startFrame);
    const stepSec = refEnv.stepSec;

    const results: {
      itemId: string;
      name: string;
      type: string;
      startFrame: number;
      durationFrames: number;
      shiftMs: number;
      shiftFrames: number;
      confidence: number;
      error?: string;
    }[] = [];

    for (const target of candidates) {
      if (target.id === refItem.id) continue;
      const base = {
        itemId: target.id,
        name: project.assets[target.assetId]?.name || target.id,
        type: target.type,
        startFrame: Number(target.startFrame),
        durationFrames: Number(target.durationFrames),
      };
      const readErr = readErrors.get(target.id);
      if (readErr) {
        results.push({ ...base, shiftMs: 0, shiftFrames: 0, confidence: 0, error: readErr });
        continue;
      }
      try {
        const targetEnv = envelopes.get(target.id)!;
        const relativeStartSec =
          (Number(target.startFrame) - refStartFrame) / fps;
        const maxShiftSteps = Math.floor(maxShift / stepSec);
        const baseIndex = Math.round(relativeStartSec / stepSec);
        const minOverlapSteps = Math.max(
          25,
          Math.floor(
            Math.min(
              MIN_OVERLAP_SECONDS / stepSec,
              0.25 *
                Math.min(refEnv.values.length, targetEnv.values.length),
            ),
          ),
        );
        let bestShiftSteps = 0;
        let bestCorr = -Infinity;
        let anyValid = false;
        for (
          let shiftSteps = -maxShiftSteps;
          shiftSteps <= maxShiftSteps;
          shiftSteps++
        ) {
          const startIndex = baseIndex + shiftSteps;
          const c = correlation(
            refEnv.values,
            targetEnv.values,
            startIndex,
          );
          if (c.overlap < minOverlapSteps) continue;
          anyValid = true;
          const score = c.corr - Math.abs(shiftSteps) * 1e-6;
          if (score > bestCorr) {
            bestCorr = score;
            bestShiftSteps = shiftSteps;
          }
        }
        if (!anyValid || bestCorr === -Infinity) {
          throw new Error(
            `重叠时长不足（至少需要约 ${MIN_OVERLAP_SECONDS} 秒重叠音频）`,
          );
        }
        const shiftSec = bestShiftSteps * stepSec;
        results.push({
          ...base,
          shiftMs: Math.round(shiftSec * 1000),
          shiftFrames: Math.round(shiftSec * fps),
          confidence:
            Math.round(Math.max(0, Math.min(1, bestCorr)) * 100) / 100,
        });
      } catch (err) {
        results.push({
          ...base,
          shiftMs: 0,
          shiftFrames: 0,
          confidence: 0,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const validShifts = results
      .filter((r) => !r.error && r.shiftFrames !== 0)
      .map((r) => ({ itemId: r.itemId, shiftFrames: r.shiftFrames }));
    const snapshot = await this.project.read();
    const moved: { itemId: string; fromFrame: number; toFrame: number }[] = [];
    let lifted = 0;
    const res = await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft) => {
        const draftTimeline = draft.timelines[input.timelineId];
        if (!draftTimeline) throw new Error("时间线不存在");
        const targetIds = new Set(validShifts.map((s) => s.itemId));
        let lift = 0;
        for (const shift of validShifts) {
          const item = draftTimeline.items[shift.itemId];
          if (!item) continue;
          const desired = Number(item.startFrame) + shift.shiftFrames;
          if (desired < 0) lift = Math.max(lift, -desired);
        }
        lifted = lift;
        const moveItem = (itemId: string, delta: number) => {
          const item = draftTimeline.items[itemId];
          if (!item) return;
          const from = Number(item.startFrame);
          const to = Math.max(0, from + delta);
          if (to === from) return;
          item.startFrame = to as typeof item.startFrame;
          moved.push({ itemId, fromFrame: from, toFrame: to });
        };
        for (const shift of validShifts) {
          moveItem(shift.itemId, shift.shiftFrames + lift);
        }
        if (lift > 0 && !targetIds.has(refItem.id)) {
          moveItem(refItem.id, lift);
        }
      },
    );

    return {
      timelineId: input.timelineId,
      fps,
      stepMs: Math.round(stepSec * 1000),
      reference: {
        itemId: refItem.id,
        name: project.assets[refItem.assetId]?.name || refItem.id,
        startFrame: refStartFrame,
        durationFrames: Number(refItem.durationFrames),
        onsetSec: Math.round(refEnv.onsetSec * 100) / 100,
      },
      liftFrames: lifted,
      updatedCount: moved.length,
      revision: res.revision,
      results,
      moved,
    };
  }

  @Remote async applyOffsets(input: {
    timelineId: string;
    referenceItemId?: string;
    shifts: { itemId: string; shiftFrames: number }[];
  }): Promise<{
    updatedCount: number;
    revision: string;
    liftFrames: number;
    moved: { itemId: string; fromFrame: number; toFrame: number }[];
  }> {
    const snapshot = await this.project.read();
    const moved: { itemId: string; fromFrame: number; toFrame: number }[] = [];
    const shifts = input.shifts
      .map((s) => ({
        itemId: s.itemId,
        shiftFrames: Math.max(-36000, Math.min(36000, Math.round(s.shiftFrames))),
      }))
      .filter((s) => Number.isFinite(s.shiftFrames));
    let lifted = 0;

    const res = await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft) => {
        const timeline = draft.timelines[input.timelineId];
        if (!timeline) throw new Error("时间线不存在");
        const targetIds = new Set(shifts.map((s) => s.itemId));
        // If a selected target would start before timeline frame 0 (for example
        // when the chosen reference starts later than every other device),
        // lift the reference and every selected target by the same amount so
        // relative alignment still succeeds instead of silently clamping.
        let lift = 0;
        for (const shift of shifts) {
          const item = timeline.items[shift.itemId];
          if (!item) continue;
          const desired = Number(item.startFrame) + shift.shiftFrames;
          if (desired < 0) lift = Math.max(lift, -desired);
        }
        lifted = lift;
        const moveItem = (itemId: string, delta: number) => {
          const item = timeline.items[itemId];
          if (!item) return;
          const from = Number(item.startFrame);
          const to = Math.max(0, from + delta);
          if (to === from) return;
          item.startFrame = to as typeof item.startFrame;
          moved.push({ itemId: item.id, fromFrame: from, toFrame: to });
        };
        for (const shift of shifts) {
          moveItem(shift.itemId, shift.shiftFrames + lift);
        }
        if (
          lift > 0 &&
          input.referenceItemId &&
          !targetIds.has(input.referenceItemId)
        ) {
          moveItem(input.referenceItemId, lift);
        }
      },
    );

    return {
      updatedCount: moved.length,
      revision: res.revision,
      liftFrames: lifted,
      moved,
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(WaveformSyncService);
}
