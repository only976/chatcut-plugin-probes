import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type {
  ExportTask,
  GenerationTask,
  MemoryProjectModel,
  PluginHostContext,
} from "@chatcut/plugin";

export const inject = ["project", "assets", "generation", "export", "typert"];

export class DeliveryKitService extends TypertRemoteService {
  static inject = ["project", "assets", "generation", "export", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;
  private readonly generation: NonNullable<PluginHostContext["generation"]>;
  private readonly exporting: NonNullable<PluginHostContext["export"]>;
  private readonly genTasks = new Map<string, GenerationTask>();
  private readonly exportTasks = new Map<string, ExportTask>();

  constructor(host: Context) {
    super(host, "deliveryKit");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("DeliveryKit requires project access");
    if (!hostCtx.assets) throw new Error("DeliveryKit requires assets access");
    if (!hostCtx.generation) {
      throw new Error("DeliveryKit requires generation access");
    }
    if (!hostCtx.export) throw new Error("DeliveryKit requires export access");
    this.project = hostCtx.project;
    this.assets = hostCtx.assets;
    this.generation = hostCtx.generation;
    this.exporting = hostCtx.export;
  }

  @Remote async generateCover(input: {
    prompt: string;
    aspectRatio?: string;
    name?: string;
  }): Promise<{
    taskId: string;
    jobIds: string[];
    terminal: boolean;
    jobs: {
      id: string;
      status: string;
      progress?: number;
      assetIds: string[];
      error?: string;
    }[];
  }> {
    if (!input.prompt.trim()) throw new Error("请输入封面生成提示词");
    const task = await this.generation.image.create({
      prompt: input.prompt.trim(),
      aspectRatio: input.aspectRatio || "16:9",
      name: input.name?.trim() || "AI封面图",
    });
    const taskId = randomUUID();
    this.genTasks.set(taskId, task);
    const state = await task.getState();
    return {
      taskId,
      jobIds: [...task.jobIds],
      terminal: state.terminal,
      jobs: state.jobs.map((j) => ({
        id: j.id,
        status: j.status,
        progress: j.progress,
        assetIds: [...j.assetIds],
        error: j.error,
      })),
    };
  }

  @Remote async generateMusic(input: {
    prompt: string;
    durationSeconds?: number;
    name?: string;
  }): Promise<{
    taskId: string;
    jobIds: string[];
    terminal: boolean;
    jobs: {
      id: string;
      status: string;
      progress?: number;
      assetIds: string[];
      error?: string;
    }[];
  }> {
    if (!input.prompt.trim()) throw new Error("请输入配乐风格描述");
    const task = await this.generation.music.create({
      prompt: input.prompt.trim(),
      vocals: false,
      durationSeconds: Math.max(
        120,
        Math.min(300, Math.round(input.durationSeconds ?? 120)),
      ),
      name: input.name?.trim() || "AI生成配乐",
    });
    const taskId = randomUUID();
    this.genTasks.set(taskId, task);
    const state = await task.getState();
    return {
      taskId,
      jobIds: [...task.jobIds],
      terminal: state.terminal,
      jobs: state.jobs.map((j) => ({
        id: j.id,
        status: j.status,
        progress: j.progress,
        assetIds: [...j.assetIds],
        error: j.error,
      })),
    };
  }

  @Remote async pollGeneration(input: { taskId: string }): Promise<{
    terminal: boolean;
    jobs: {
      id: string;
      status: string;
      progress?: number;
      assetIds: string[];
      error?: string;
    }[];
  }> {
    const task = this.genTasks.get(input.taskId);
    if (!task) throw new Error("生成任务不存在或已过期");
    const state = await task.getState();
    return {
      terminal: state.terminal,
      jobs: state.jobs.map((j) => ({
        id: j.id,
        status: j.status,
        progress: j.progress,
        assetIds: [...j.assetIds],
        error: j.error,
      })),
    };
  }

  @Remote async importFromUrl(input: {
    url: string;
    name?: string;
  }): Promise<{ assetId: string }> {
    const url = input.url.trim();
    if (!url) throw new Error("请输入有效素材 URL");
    return this.assets.import({
      source: { type: "url", url },
      ...(input.name?.trim() ? { name: input.name.trim() } : {}),
    });
  }

  @Remote async preflightExport(input: {
    timelineId: string;
    kind: "video" | "image" | "subtitles" | "project";
    projectFormat?:
      | "jianying"
      | "capcut"
      | "premiere"
      | "resolve"
      | "finalCut";
    frame?: number;
  }): Promise<{
    status: string;
    requiredFeatures: string[];
    blockers: { code: string; message: string; feature?: string }[];
  }> {
    const check =
      input.kind === "video"
        ? await this.exporting.check({
            type: "video",
            timelineId: input.timelineId,
            codec: "h264",
            resolution: "1080p",
          })
        : input.kind === "image"
          ? await this.exporting.check({
              type: "image",
              timelineId: input.timelineId,
              frame: Math.max(0, Math.round(input.frame ?? 0)),
            })
          : input.kind === "subtitles"
            ? await this.exporting.check({
                type: "subtitles",
                timelineId: input.timelineId,
                format: "srt",
              })
            : await this.exporting.check({
                type: "project",
                timelineId: input.timelineId,
                format: input.projectFormat ?? "jianying",
              });

    return {
      status: check.status,
      requiredFeatures: [...check.requiredFeatures],
      blockers: check.blockers.map((b) => ({
        code: b.code,
        message: b.message,
        feature: b.feature,
      })),
    };
  }

  @Remote async startDeliverable(input: {
    timelineId: string;
    kind: "image" | "subtitles" | "project";
    outputDir: string;
    frame?: number;
    subtitleFormat?: "srt" | "txt";
    projectFormat?:
      | "jianying"
      | "capcut"
      | "premiere"
      | "resolve"
      | "finalCut";
  }): Promise<{
    jobId: string;
    status: string;
    progress?: number;
    terminal: boolean;
    outputPath?: string;
    error?: string;
  }> {
    if (!input.outputDir.trim()) throw new Error("请先选择导出目录");
    const { project } = await this.project.read();
    const timeline = project.timelines[input.timelineId];
    if (!timeline) throw new Error("时间线不存在");

    const base = (timeline.name || "deliverable")
      .trim()
      .replace(/[^\w\u4e00-\u9fa5-]+/g, "_");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

    let task: ExportTask;
    let outputPath: string;
    if (input.kind === "image") {
      const frame = Math.max(0, Math.round(input.frame ?? 0));
      outputPath = join(input.outputDir, `${base}-f${frame}-${stamp}.png`);
      task = await this.exporting.image({
        timelineId: input.timelineId,
        frame,
        outputPath,
      });
    } else if (input.kind === "subtitles") {
      const fmt = input.subtitleFormat ?? "srt";
      outputPath = join(input.outputDir, `${base}-${stamp}.${fmt}`);
      task = await this.exporting.subtitles({
        timelineId: input.timelineId,
        format: fmt,
        outputPath,
      });
    } else {
      const fmt = input.projectFormat ?? "jianying";
      const ext =
        fmt === "finalCut"
          ? "fcpxml"
          : fmt === "premiere" || fmt === "resolve"
            ? "xml"
            : fmt;
      outputPath = join(input.outputDir, `${base}-${fmt}-${stamp}.${ext}`);
      task = await this.exporting.project({
        timelineId: input.timelineId,
        format: fmt,
        outputPath,
        includeMotionGraphics: true,
      });
    }

    const jobId = randomUUID();
    this.exportTasks.set(jobId, task);
    const state = await task.getState();
    return {
      jobId,
      status: state.status,
      progress: state.progress,
      terminal: state.terminal,
      outputPath: state.outputPath ?? outputPath,
      error: state.error,
    };
  }

  @Remote async previewAsset(input: {
    assetId: string;
  }): Promise<{ base64Png: string }> {
    const frames = await this.assets.readFrames({
      assetId: input.assetId,
      timestamps: [0],
    });
    const first = frames[0];
    if (!first) throw new Error("未读取到图片预览");
    return { base64Png: Buffer.from(first.data).toString("base64") };
  }

  @Remote async insertCoverToTimeline(input: {
    timelineId: string;
    assetId: string;
    startFrame?: number;
    durationFrames?: number;
  }): Promise<{ itemId: string; startFrame: number; durationFrames: number }> {
    const snapshot = await this.project.read();
    const timeline = snapshot.project.timelines[input.timelineId];
    if (!timeline) throw new Error("时间线不存在");
    const asset = snapshot.project.assets[input.assetId];
    if (!asset || asset.type !== "image") {
      throw new Error("未找到对应的图片素材");
    }

    const fps =
      snapshot.project.frameRate > 0 ? snapshot.project.frameRate : 30;
    const durationFrames = Math.max(
      1,
      Math.round(input.durationFrames ?? fps * 3),
    );
    const startFrame = Math.max(0, Math.round(input.startFrame ?? 0));
    const itemId = randomUUID();

    const compW = timeline.compositionWidth || 1920;
    const compH = timeline.compositionHeight || 1080;
    const imgW = "width" in asset && asset.width > 0 ? asset.width : compW;
    const imgH = "height" in asset && asset.height > 0 ? asset.height : compH;
    const scale = Math.max(compW / imgW, compH / imgH);
    const width = Math.round(imgW * scale);
    const height = Math.round(imgH * scale);
    const left = Math.round((compW - width) / 2);
    const top = Math.round((compH - height) / 2);

    await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft: MemoryProjectModel) => {
        const draftTimeline = draft.timelines[input.timelineId];
        if (!draftTimeline) throw new Error("时间线不存在");

        const hasConflict = (trackItems: readonly string[]) =>
          trackItems.some((id) => {
            const existing = draftTimeline.items[id];
            if (!existing) return false;
            const exStart = Number(existing.startFrame);
            const exEnd = exStart + Number(existing.durationFrames);
            return startFrame < exEnd && exStart < startFrame + durationFrames;
          });

        let targetTrack = [...draftTimeline.videoTracks]
          .reverse()
          .find((t) => !t.locked && !hasConflict(t.items));
        if (!targetTrack) {
          targetTrack = {
            id: randomUUID(),
            type: "video",
            name: "AI封面",
            items: [],
            locked: false,
            muted: false,
            hidden: false,
          };
          draftTimeline.videoTracks.push(targetTrack);
        }

        type ImageItem = Extract<
          MemoryProjectModel["timelines"][string]["items"][string],
          { type: "image" }
        >;
        const imageItem: ImageItem = {
          id: itemId,
          type: "image",
          assetId: input.assetId,
          startFrame: startFrame as ImageItem["startFrame"],
          durationFrames: durationFrames as ImageItem["durationFrames"],
          fadeInDurationFrames: 0 as ImageItem["fadeInDurationFrames"],
          fadeOutDurationFrames: 0 as ImageItem["fadeOutDurationFrames"],
          keepAspectRatio: true,
          transform: {
            enabled: true,
            left,
            top,
            width,
            height,
            rotation: 0,
          },
        };
        draftTimeline.items[itemId] = imageItem;
        targetTrack.items.push(itemId);
      },
    );

    return { itemId, startFrame, durationFrames };
  }

  @Remote async pollDeliverable(input: { jobId: string }): Promise<{
    status: string;
    progress?: number;
    terminal: boolean;
    outputPath?: string;
    error?: string;
  }> {
    const task = this.exportTasks.get(input.jobId);
    if (!task) throw new Error("交付任务不存在");
    const state = await task.getState();
    return {
      status: state.status,
      progress: state.progress,
      terminal: state.terminal,
      outputPath: state.outputPath,
      error: state.error,
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(DeliveryKitService);
}
