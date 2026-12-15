import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["project", "storageDomain", "typert"];

const prefsSchema = z.object({
  enabled: z.boolean(),
  preset: z.enum(["landscape", "vertical", "square", "portrait"]),
  showGrid: z.boolean(),
  showCenter: z.boolean(),
  opacity: z.number().min(0.1).max(1),
});
const stateSchema = z.object({ prefs: prefsSchema });
const spec = defineDomain({
  name: "chatcut_composition_guides",
  version: 1,
  tables: { projects: domainTable(stateSchema) },
});
const DEFAULT_PREFS = {
  enabled: false,
  preset: "vertical" as const,
  showGrid: true,
  showCenter: true,
  opacity: 0.85,
};

export class CompositionGuidesService extends TypertRemoteService {
  static inject = ["project", "storageDomain", "typert"];
  private readonly host: Context;
  private readonly project: NonNullable<PluginHostContext["project"]>;

  constructor(host: Context) {
    super(host, "compositionGuides");
    this.host = host;
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) {
      throw new Error("CompositionGuides requires project access");
    }
    this.project = hostCtx.project;
  }

  private async key(): Promise<string> {
    const hostCtx = this.host as PluginHostContext;
    if (hostCtx.projectId) return hostCtx.projectId;
    const { project } = await this.project.read();
    return project.projectId;
  }

  @Remote async loadPrefs(): Promise<{
    prefs: {
      enabled: boolean;
      preset: "landscape" | "vertical" | "square" | "portrait";
      showGrid: boolean;
      showCenter: boolean;
      opacity: number;
    };
  }> {
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const row = db.table("projects").get(await this.key());
      return { prefs: row?.prefs ?? DEFAULT_PREFS };
    } finally {
      await db.close();
    }
  }

  @Remote async savePrefs(input: {
    prefs: {
      enabled: boolean;
      preset: "landscape" | "vertical" | "square" | "portrait";
      showGrid: boolean;
      showCenter: boolean;
      opacity: number;
    };
  }): Promise<{
    prefs: {
      enabled: boolean;
      preset: "landscape" | "vertical" | "square" | "portrait";
      showGrid: boolean;
      showCenter: boolean;
      opacity: number;
    };
  }> {
    const prefs = prefsSchema.parse(input.prefs);
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      await db
        .table("projects")
        .put(await this.key(), { prefs });
      return { prefs };
    } finally {
      await db.close();
    }
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(CompositionGuidesService);
}
