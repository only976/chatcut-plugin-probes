import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";

export const inject = ["project", "assets", "capture", "typert"];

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
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(QcDispatchService);
}
