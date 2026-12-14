import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type {
  ExportTask,
  MemoryProjectModel,
  PluginHostContext,
} from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["project", "export", "storageDomain", "typert"];

const roleEnum = z.enum(["voice", "bgm", "sfx", "other"]);
const rolesSchema = z.object({
  roles: z.record(z.string(), roleEnum),
});

const spec = defineDomain({
  name: "chatcut_stems_export",
  version: 1,
  tables: { timelines: domainTable(rolesSchema) },
});

type TrackRole = z.infer<typeof roleEnum>;
type StemPreset = "full-video" | "voice-only-wav" | "bgm-only-wav";

type TrackedJob = {
  id: string;
  label: string;
  outputPath: string;
  task: ExportTask;
};

export class StemsExportService extends TypertRemoteService {
  static inject = ["project", "export", "storageDomain", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly exporting: NonNullable<PluginHostContext["export"]>;
  private readonly jobs = new Map<string, TrackedJob>();

  constructor(private host: Context) {
    super(host, "stemsExport");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("StemsExport requires project access");
    if (!hostCtx.export) throw new Error("StemsExport requires export access");
    this.project = hostCtx.project;
    this.exporting = hostCtx.export;
  }

  @Remote async getRoles(input: {
    timelineId: string;
  }): Promise<{ roles: Record<string, "voice" | "bgm" | "sfx" | "other"> }> {
    const db = await this.host.storageDomain.open(spec);
    try {
      const row = db.table("timelines").get(input.timelineId);
      return { roles: row?.roles ?? {} };
    } finally {
      await db.close();
    }
  }

  @Remote async setRole(input: {
    timelineId: string;
    trackId: string;
    role: "voice" | "bgm" | "sfx" | "other";
  }): Promise<{ roles: Record<string, "voice" | "bgm" | "sfx" | "other"> }> {
    const role = roleEnum.parse(input.role);
    const db = await this.host.storageDomain.open(spec);
    try {
      const prev = db.table("timelines").get(input.timelineId)?.roles ?? {};
      const next = { ...prev, [input.trackId]: role };
      await db.table("timelines").put(input.timelineId, { roles: next });
      return { roles: next };
    } finally {
      await db.close();
    }
  }

  @Remote async startBatch(input: {
    timelineId: string;
    presets: ("full-video" | "voice-only-wav" | "bgm-only-wav")[];
    outputDir: string;
  }): Promise<{
    jobs: {
      id: string;
      label: string;
      outputPath: string;
      status: string;
    }[];
  }> {
    if (!input.presets.length) throw new Error("请至少选择一个导出版本");
    if (!input.outputDir.trim()) throw new Error("请选择导出目录");

    const { project } = await this.project.read();
    const sourceTimeline = project.timelines[input.timelineId];
    if (!sourceTimeline) throw new Error("Timeline no longer exists");
    const { roles } = await this.getRoles({ timelineId: input.timelineId });

    const safeName = (sourceTimeline.name || "export")
      .trim()
      .replace(/[^\w\u4e00-\u9fa5-]+/g, "_");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

    const started: {
      id: string;
      label: string;
      outputPath: string;
      status: string;
    }[] = [];

    for (const preset of input.presets as StemPreset[]) {
      const draftModel = structuredClone(project) as MemoryProjectModel;
      draftModel.state = {
        ...draftModel.state,
        timelineId: input.timelineId,
      };
      const draftTimeline = draftModel.timelines[input.timelineId];
      if (!draftTimeline) continue;

      if (preset !== "full-video") {
        for (const track of draftTimeline.audioTracks) {
          const role: TrackRole = roles[track.id] ?? "other";
          if (preset === "voice-only-wav") {
            track.muted = role !== "voice";
          } else if (preset === "bgm-only-wav") {
            track.muted = role !== "bgm" && role !== "sfx";
          }
        }
      }

      const id = randomUUID();
      if (preset === "full-video") {
        const outputPath = join(
          input.outputDir,
          `${safeName}-${stamp}-full.mp4`,
        );
        const task = await this.exporting.video({
          timelineId: input.timelineId,
          model: draftModel,
          outputPath,
          codec: "h264",
          resolution: "1080p",
        });
        const state = await task.getState();
        this.jobs.set(id, { id, label: "完整成片 MP4", outputPath, task });
        started.push({
          id,
          label: "完整成片 MP4",
          outputPath,
          status: state.status,
        });
      } else {
        const suffix = preset === "voice-only-wav" ? "voice" : "bgm-sfx";
        const label =
          preset === "voice-only-wav" ? "纯人声 WAV" : "纯 BGM/音效 WAV";
        const outputPath = join(
          input.outputDir,
          `${safeName}-${stamp}-${suffix}.wav`,
        );
        const task = await this.exporting.audio({
          timelineId: input.timelineId,
          model: draftModel,
          outputPath,
          codec: "wav",
        });
        const state = await task.getState();
        this.jobs.set(id, { id, label, outputPath, task });
        started.push({ id, label, outputPath, status: state.status });
      }
    }

    return { jobs: started };
  }

  @Remote async pollJobs(): Promise<{
    jobs: {
      id: string;
      label: string;
      outputPath: string;
      status: string;
      progress?: number;
      terminal: boolean;
      error?: string;
    }[];
  }> {
    const out: {
      id: string;
      label: string;
      outputPath: string;
      status: string;
      progress?: number;
      terminal: boolean;
      error?: string;
    }[] = [];

    for (const job of this.jobs.values()) {
      const state = await job.task.getState();
      out.push({
        id: job.id,
        label: job.label,
        outputPath: state.outputPath ?? job.outputPath,
        status: state.status,
        progress: state.progress,
        terminal: state.terminal,
        error: state.error,
      });
    }
    return { jobs: out };
  }

  @Remote async cancelJob(input: {
    id: string;
  }): Promise<{ result: "requested" | "finished" | "unsupported" | "missing" }> {
    const job = this.jobs.get(input.id);
    if (!job) return { result: "missing" };
    const result = await job.task.cancel();
    return { result };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(StemsExportService);
}
