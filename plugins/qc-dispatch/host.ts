import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";

export const inject = ["project", "assets", "capture", "typert"];

const SAMPLE_RATE = 48000;
const CHANNELS = 2;
const CHUNK_SECONDS = 20;
const SUB_BLOCK_SECONDS = 0.1; // 100ms -> 400ms windows with 75% overlap
const SUB_BLOCK_SAMPLES = Math.round(SAMPLE_RATE * SUB_BLOCK_SECONDS);

type BiquadCoefficients = {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
};

// ITU-R BS.1770 K-weighting at 48 kHz.
const SHELF: BiquadCoefficients = {
  b0: 1.53512485958697,
  b1: -2.69169618940638,
  b2: 1.19839281085285,
  a1: -1.69065929318241,
  a2: 0.73248077421585,
};
const HIGHPASS: BiquadCoefficients = {
  b0: 1,
  b1: -2,
  b2: 1,
  a1: -1.99004745483398,
  a2: 0.99007225036621,
};

type BiquadState = { x1: number; x2: number; y1: number; y2: number };
type TruePeakState = { p0: number; p1: number; p2: number; count: number };

function createBiquadState(): BiquadState {
  return { x1: 0, x2: 0, y1: 0, y2: 0 };
}

function processBiquad(
  state: BiquadState,
  c: BiquadCoefficients,
  x: number,
): number {
  const y = c.b0 * x + c.b1 * state.x1 + c.b2 * state.x2 - c.a1 * state.y1 - c.a2 * state.y2;
  state.x2 = state.x1;
  state.x1 = x;
  state.y2 = state.y1;
  state.y1 = y;
  return y;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function toFps(frameRate: MemoryProjectModel["frameRate"]): number {
  const n = Number(frameRate);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function energyToLufs(energy: number): number {
  if (!(energy > 1e-12)) return -96;
  return -0.691 + 10 * Math.log10(energy);
}

export class QcDispatchService extends TypertRemoteService {
  static inject = ["project", "assets", "capture", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;
  private readonly capture: NonNullable<PluginHostContext["capture"]>;

  constructor(host: Context) {
    super(host, "qcDispatch");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("QcDispatch requires project access");
    if (!hostCtx.assets) throw new Error("QcDispatch requires assets access");
    if (!hostCtx.capture) throw new Error("QcDispatch requires capture access");
    this.project = hostCtx.project;
    this.assets = hostCtx.assets;
    this.capture = hostCtx.capture;
  }

  @Remote async auditAssets(): Promise<{
    total: number;
    readyCount: number;
    missingCount: number;
    items: {
      assetId: string;
      name: string;
      type: string;
      status: string;
      detail: string;
    }[];
  }> {
    const { project } = await this.project.read();
    const allAssets = Object.values(project.assets).slice(0, 30);
    const items: {
      assetId: string;
      name: string;
      type: string;
      status: string;
      detail: string;
    }[] = [];

    let readyCount = 0;
    let missingCount = 0;

    for (const asset of allAssets) {
      const res = await this.assets.resolve(asset.id);
      let detail = "";
      if (res.status === "ready") {
        readyCount++;
        detail =
          res.source.type === "file"
            ? res.source.path
            : `代码资源 (${res.source.code.length} 字符)`;
      } else if (res.status === "failed") {
        missingCount++;
        detail = res.errorMessage ?? "解析失败";
      } else if (res.status === "missing" || res.status === "unavailable") {
        missingCount++;
        detail = res.message;
      } else {
        detail = res.status;
      }

      items.push({
        assetId: asset.id,
        name: asset.name || asset.id,
        type: asset.type,
        status: res.status,
        detail,
      });
    }

    return {
      total: Object.keys(project.assets).length,
      readyCount,
      missingCount,
      items,
    };
  }

  @Remote async previewAssetFrame(input: {
    assetId: string;
  }): Promise<{ base64Png: string; sizeBytes: number }> {
    const frames = await this.assets.readFrames({
      assetId: input.assetId,
      timestamps: [0],
    });
    const first = frames[0];
    if (!first) {
      throw new Error("未读取到该素材的画面帧");
    }
    return {
      base64Png: Buffer.from(first.data).toString("base64"),
      sizeBytes: first.data.byteLength,
    };
  }

  @Remote async scanTimeline(input: {
    timelineId: string;
    sampleCount?: number;
  }): Promise<{
    durationFrames: number;
    fps: number;
    frames: {
      frame: number;
      sizeBytes: number;
      base64Png: string;
      isLikelyBlank: boolean;
    }[];
    peakDb: number;
    rmsDb: number;
    silentRanges: { startSec: number; endSec: number }[];
  }> {
    const { project } = await this.project.read();
    const timeline = project.timelines[input.timelineId];
    if (!timeline) throw new Error("时间线不存在");

    const model = structuredClone(project) as MemoryProjectModel;
    model.state = {
      ...model.state,
      timelineId: input.timelineId,
    };

    const fps = project.frameRate > 0 ? project.frameRate : 30;

    let maxFrame = 0;
    for (const item of Object.values(timeline.items)) {
      const end = Number(item.startFrame) + Number(item.durationFrames);
      if (end > maxFrame) maxFrame = end;
    }

    if (maxFrame <= 0) {
      return {
        durationFrames: 0,
        fps,
        frames: [],
        peakDb: -96,
        rmsDb: -96,
        silentRanges: [],
      };
    }

    const requested = Math.max(2, Math.min(12, Math.round(input.sampleCount ?? 6)));
    const targetFrames: number[] = [];
    for (let i = 0; i < requested; i++) {
      const f =
        requested === 1
          ? 0
          : Math.min(
              maxFrame - 1,
              Math.floor((i * (maxFrame - 1)) / (requested - 1)),
            );
      if (!targetFrames.includes(f)) targetFrames.push(f);
    }

    const capturedFrames = await this.capture.readFrames({
      model,
      frames: targetFrames,
    });
    const frames = capturedFrames.map((f) => ({
      frame: f.frame,
      sizeBytes: f.data.byteLength,
      base64Png: Buffer.from(f.data).toString("base64"),
      // Solid black / blank PNG frames compress to very small payloads.
      isLikelyBlank: f.data.byteLength < 3500,
    }));

    const maxAudioFrame = Math.min(maxFrame, Math.round(fps * 30));
    const audio = await this.capture.readAudio({
      model,
      startFrame: 0,
      endFrame: Math.max(1, maxAudioFrame),
      sampleRate: 16000,
      channels: 1,
    });

    let peak = 0;
    let sumSq = 0;
    const samples = audio.data;
    for (let i = 0; i < samples.length; i++) {
      const v = Math.abs(samples[i] ?? 0);
      if (v > peak) peak = v;
      sumSq += v * v;
    }
    const rms = samples.length > 0 ? Math.sqrt(sumSq / samples.length) : 0;
    const toDb = (amp: number) =>
      amp <= 1e-5 ? -96 : Math.round(20 * Math.log10(amp) * 10) / 10;

    const silentRanges: { startSec: number; endSec: number }[] = [];
    const windowSize = audio.sampleRate; // 1 second buckets
    const totalWindows = Math.floor(samples.length / windowSize);
    let silenceStart: number | null = null;
    for (let w = 0; w < totalWindows; w++) {
      let winSq = 0;
      const offset = w * windowSize;
      for (let j = 0; j < windowSize; j++) {
        const s = samples[offset + j] ?? 0;
        winSq += s * s;
      }
      const winRms = Math.sqrt(winSq / windowSize);
      if (winRms < 0.002) {
        if (silenceStart === null) silenceStart = w;
      } else if (silenceStart !== null) {
        silentRanges.push({ startSec: silenceStart, endSec: w });
        silenceStart = null;
      }
    }
    if (silenceStart !== null) {
      silentRanges.push({ startSec: silenceStart, endSec: totalWindows });
    }

    return {
      durationFrames: maxFrame,
      fps,
      frames,
      peakDb: toDb(peak),
      rmsDb: toDb(rms),
      silentRanges,
    };
  }

  @Remote async measureLoudness(input: {
    timelineId: string;
    targetLufs: number;
    truePeakDb: number;
  }): Promise<{
    timelineId: string;
    timelineName: string;
    fps: number;
    durationFrames: number;
    durationSec: number;
    sampleRate: number;
    channels: number;
    integratedLufs: number;
    truePeakDb: number;
    targetLufs: number;
    truePeakLimitDb: number;
    integratedDeltaDb: number;
    integratedOk: boolean;
    truePeakOk: boolean;
    shortTermMaxLufs: number;
    shortTermMinLufs: number;
    recommendedGainDb: number;
    shortTerm: { timeSec: number; lufs: number }[];
    warnings: {
      startSec: number;
      endSec: number;
      kind: "high" | "low";
      peakLufs: number;
    }[];
  }> {
    const targetLufs = Math.max(-36, Math.min(-5, Number(input.targetLufs)));
    const truePeakLimit = Math.max(-6, Math.min(0, Number(input.truePeakDb)));
    if (!Number.isFinite(targetLufs) || !Number.isFinite(truePeakLimit)) {
      throw new Error("目标响度和真峰值上限必须是有效数字");
    }

    const snapshot = await this.project.read();
    const timeline = snapshot.project.timelines[input.timelineId];
    if (!timeline) throw new Error("时间线不存在");
    const fps = toFps(snapshot.project.frameRate);
    let maxFrame = 0;
    for (const item of Object.values(timeline.items)) {
      const end = Number(item.startFrame) + Number(item.durationFrames);
      if (end > maxFrame) maxFrame = end;
    }
    if (maxFrame <= 0) throw new Error("当前时间线没有可测量的内容");

    const draft = structuredClone(snapshot.project) as MemoryProjectModel;
    draft.state = { ...draft.state, timelineId: input.timelineId };

    const chunkFrames = Math.max(1, Math.round(fps * CHUNK_SECONDS));
    const subSums: number[][] = Array.from({ length: CHANNELS }, () => []);

    const shelfStates: BiquadState[] = Array.from({ length: CHANNELS }, createBiquadState);
    const highpassStates: BiquadState[] = Array.from({ length: CHANNELS }, createBiquadState);
    const peakStates: TruePeakState[] = Array.from({ length: CHANNELS }, () => ({
      p0: 0,
      p1: 0,
      p2: 0,
      count: 0,
    }));
    const channelSubSq = new Float64Array(CHANNELS);
    let subSampleCount = 0;
    let samplePeak = 0;

    const flushSubBlock = () => {
      subSampleCount = 0;
      for (let ch = 0; ch < CHANNELS; ch++) {
        subSums[ch]!.push(channelSubSq[ch]!);
        channelSubSq[ch] = 0;
      }
    };

    for (let startFrame = 0; startFrame < maxFrame; startFrame += chunkFrames) {
      const endFrame = Math.min(maxFrame, startFrame + chunkFrames);
      const audio = await this.capture.readAudio({
        model: draft,
        startFrame,
        endFrame,
        sampleRate: SAMPLE_RATE,
        channels: CHANNELS,
      });
      const data = audio.data;
      const channels = audio.channels === 1 ? 1 : 2;
      const frames = Math.floor(data.length / channels);
      for (let i = 0; i < frames; i++) {
        for (let ch = 0; ch < CHANNELS; ch++) {
          const raw = data[i * channels + Math.min(ch, channels - 1)] ?? 0;
          const abs = Math.abs(raw);
          if (abs > samplePeak) samplePeak = abs;

          const peakState = peakStates[ch]!;
          if (peakState.count >= 2) {
            for (let k = 1; k <= 3; k++) {
              const approx = Math.abs(
                catmullRom(
                  peakState.p0,
                  peakState.p1,
                  peakState.p2,
                  raw,
                  k / 4,
                ),
              );
              if (approx > samplePeak) samplePeak = approx;
            }
          }
          peakState.p0 = peakState.p1;
          peakState.p1 = peakState.p2;
          peakState.p2 = raw;
          peakState.count++;

          const filtered = processBiquad(
            highpassStates[ch]!,
            HIGHPASS,
            processBiquad(shelfStates[ch]!, SHELF, raw),
          );
          channelSubSq[ch] = channelSubSq[ch]! + filtered * filtered;
        }
        subSampleCount++;
        if (subSampleCount >= SUB_BLOCK_SAMPLES) flushSubBlock();
      }
    }
    if (subSampleCount > 0) {
      // Scale a partial final sub-block to a 100ms equivalent energy.
      const scale = SUB_BLOCK_SAMPLES / subSampleCount;
      for (let ch = 0; ch < CHANNELS; ch++) {
        subSums[ch]!.push(channelSubSq[ch]! * scale);
        channelSubSq[ch] = 0;
      }
    }

    const subCount = subSums[0]!.length;
    const subBlockMeanSq = (index: number): number => {
      let sum = 0;
      for (let ch = 0; ch < CHANNELS; ch++) {
        sum += subSums[ch]![index]! / SUB_BLOCK_SAMPLES;
      }
      return sum;
    };

    // 400ms loudness blocks with 75% overlap (100ms hop) for integrated LUFS.
    const blockEnergies: number[] = [];
    for (let i = 3; i < subCount; i++) {
      let energy = 0;
      for (let j = i - 3; j <= i; j++) energy += subBlockMeanSq(j);
      blockEnergies.push(energy / 4);
    }

    const blocksWithLufs = blockEnergies.map((energy, index) => ({
      timeSec: (index + 4) * SUB_BLOCK_SECONDS,
      lufs: energyToLufs(energy),
      energy,
    }));

    const absGated = blocksWithLufs.filter((b) => b.lufs >= -70);
    let integrated = -96;
    if (absGated.length > 0) {
      const ungatedEnergy =
        absGated.reduce((sum, b) => sum + b.energy, 0) / absGated.length;
      const relativeThreshold = energyToLufs(ungatedEnergy) - 10;
      const relGated = absGated.filter(
        (b) => b.lufs >= -70 && b.lufs >= relativeThreshold,
      );
      const finalSet = relGated.length > 0 ? relGated : absGated;
      const finalEnergy =
        finalSet.reduce((sum, b) => sum + b.energy, 0) / finalSet.length;
      integrated = energyToLufs(finalEnergy);
    }

    // 3s short-term loudness sampled every 1s for chart and warnings.
    const shortTermAll: { timeSec: number; lufs: number }[] = [];
    for (let i = 0; i + 30 <= subCount; i += 10) {
      let energy = 0;
      for (let j = i; j < i + 30; j++) energy += subBlockMeanSq(j);
      energy /= 30;
      shortTermAll.push({
        timeSec: Math.round((i + 30) * SUB_BLOCK_SECONDS * 10) / 10,
        lufs: round1(energyToLufs(energy)),
      });
    }
    const shortTerm = shortTermAll.length > 600
      ? (() => {
          const stride = Math.ceil(shortTermAll.length / 600);
          const sampled: { timeSec: number; lufs: number }[] = [];
          for (let i = 0; i < shortTermAll.length; i += stride) {
            sampled.push(shortTermAll[i]!);
          }
          const last = shortTermAll[shortTermAll.length - 1]!;
          if (sampled[sampled.length - 1]?.timeSec !== last.timeSec) {
            sampled.push(last);
          }
          return sampled;
        })()
      : shortTermAll;

    const shortTermMaxLufs = shortTermAll.length
      ? Math.max(...shortTermAll.map((p) => p.lufs))
      : -96;
    const shortTermMinLufs = shortTermAll.length
      ? Math.min(...shortTermAll.map((p) => p.lufs))
      : -96;

    const warnings: {
      startSec: number;
      endSec: number;
      kind: "high" | "low";
      peakLufs: number;
    }[] = [];
    let current: {
      startSec: number;
      endSec: number;
      kind: "high" | "low";
      peakLufs: number;
    } | null = null;
    for (const point of shortTermAll) {
      const kind: "high" | "low" | null =
        point.lufs > targetLufs + 1.5
          ? "high"
          : point.lufs < targetLufs - 2.5
            ? "low"
            : null;
      if (!kind) {
        if (current) warnings.push(current);
        current = null;
        continue;
      }
      if (current && current.kind === kind) {
        current.endSec = point.timeSec;
        current.peakLufs =
          kind === "high"
            ? Math.max(current.peakLufs, point.lufs)
            : Math.min(current.peakLufs, point.lufs);
      } else {
        if (current) warnings.push(current);
        current = {
          startSec: Math.max(0, point.timeSec - 3),
          endSec: point.timeSec,
          kind,
          peakLufs: point.lufs,
        };
      }
    }
    if (current) warnings.push(current);
    const trimmedWarnings = warnings.slice(0, 60).map((w) => ({
      ...w,
      startSec: round1(w.startSec),
      endSec: round1(w.endSec),
      peakLufs: round1(w.peakLufs),
    }));

    const truePeakDb = samplePeak > 0 ? 20 * Math.log10(samplePeak) : -96;
    const loudnessGain = targetLufs - integrated;
    const peakGain = truePeakLimit - truePeakDb;
    let recommendedGainDb = Math.min(loudnessGain, peakGain);
    if (!Number.isFinite(recommendedGainDb)) recommendedGainDb = 0;
    recommendedGainDb = round1(
      Math.max(-24, Math.min(24, recommendedGainDb)),
    );
    if (Math.abs(recommendedGainDb) < 0.05) recommendedGainDb = 0;

    const integratedDeltaDb = round1(integrated - targetLufs);
    const integratedOk = Math.abs(integratedDeltaDb) <= 0.5;
    const truePeakOk = truePeakDb <= truePeakLimit + 0.05;

    return {
      timelineId: input.timelineId,
      timelineName: timeline.name || "Timeline",
      fps,
      durationFrames: maxFrame,
      durationSec: round1(maxFrame / fps),
      sampleRate: SAMPLE_RATE,
      channels: CHANNELS,
      integratedLufs: round1(integrated),
      truePeakDb: round1(truePeakDb),
      targetLufs: round1(targetLufs),
      truePeakLimitDb: round1(truePeakLimit),
      integratedDeltaDb,
      integratedOk,
      truePeakOk,
      shortTermMaxLufs: round1(shortTermMaxLufs),
      shortTermMinLufs: round1(shortTermMinLufs),
      recommendedGainDb,
      shortTerm,
      warnings: trimmedWarnings,
    };
  }

  @Remote async applyGainCorrection(input: {
    timelineId: string;
    gainDb: number;
  }): Promise<{
    updatedCount: number;
    revision: string;
    appliedGainDb: number;
  }> {
    const raw = Number(input.gainDb);
    if (!Number.isFinite(raw)) throw new Error("增益必须是有效数字");
    const gainDb = round1(Math.max(-24, Math.min(24, raw)));
    const snapshot = await this.project.read();
    let updatedCount = 0;

    const res = await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft) => {
        const timeline = draft.timelines[input.timelineId];
        if (!timeline) throw new Error("时间线不存在");
        for (const item of Object.values(timeline.items)) {
          if (item.type !== "audio") continue;
          const current = item.volume;
          const baseLevel =
            current?.enabled === true && Number.isFinite(current.level)
              ? current.level
              : 0;
          const nextLevel = round1(
            Math.max(-60, Math.min(24, baseLevel + gainDb)),
          );
          item.volume = { enabled: true, level: nextLevel };
          updatedCount++;
        }
      },
    );

    return {
      updatedCount,
      revision: res.revision,
      appliedGainDb: gainDb,
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(QcDispatchService);
}
