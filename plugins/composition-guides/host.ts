import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";
import { DEFAULT_PLATFORM_ID, NO_OCCLUSION_ID, PLATFORM_PROFILES } from "./platforms";

export const inject = ["project", "storageDomain", "typert"];

const PLATFORM_IDS = [
  ...PLATFORM_PROFILES.map((platform) => platform.id),
  NO_OCCLUSION_ID,
];
const platformSchema = z.enum(PLATFORM_IDS as [string, ...string[]]);

const prefsSchema = z.object({
  configured: z.boolean(),
  visible: z.boolean(),
  platform: platformSchema,
  showZones: z.boolean(),
  showSafe: z.boolean(),
  showGrid: z.boolean(),
  showCenter: z.boolean(),
  opacity: z.number().min(0.1).max(1),
});

// Permissive stored schema keeps older records (from the 4-aspect version)
// readable when storageDomain validates existing rows on open.
const storedPrefsSchema = z.object({
  configured: z.boolean().optional(),
  visible: z.boolean().optional(),
  enabled: z.boolean().optional(),
  platform: z.string().optional(),
  preset: z.string().optional(),
  showZones: z.boolean().optional(),
  showSafe: z.boolean().optional(),
  showGrid: z.boolean().optional(),
  showCenter: z.boolean().optional(),
  opacity: z.number().min(0.1).max(1).optional(),
});
const stateSchema = z.object({ prefs: storedPrefsSchema });
const spec = defineDomain({
  name: "chatcut_composition_guides",
  version: 1,
  tables: { projects: domainTable(stateSchema) },
});

type Prefs = z.infer<typeof prefsSchema>;

const DEFAULT_PREFS: Prefs = {
  configured: false,
  visible: false,
  platform: DEFAULT_PLATFORM_ID,
  showZones: true,
  showSafe: true,
  showGrid: true,
  showCenter: true,
  opacity: 0.88,
};

function normalizePrefs(raw: z.infer<typeof storedPrefsSchema> | undefined): Prefs {
  if (!raw) return DEFAULT_PREFS;
  const legacyMap: Record<string, string> = {
    landscape: "youtube",
    vertical: "douyin",
    square: "instagram-reels",
    portrait: "xiaohongshu",
  };
  let platform = raw.platform ?? "";
  if (!PLATFORM_IDS.includes(platform)) {
    platform = legacyMap[raw.preset ?? ""] ?? DEFAULT_PLATFORM_ID;
  }
  const legacyEnabled = raw.enabled ?? false;
  return {
    configured: raw.configured ?? legacyEnabled,
    visible: raw.visible ?? legacyEnabled,
    platform,
    showZones: raw.showZones ?? true,
    showSafe: raw.showSafe ?? true,
    showGrid: raw.showGrid ?? true,
    showCenter: raw.showCenter ?? true,
    opacity: raw.opacity ?? DEFAULT_PREFS.opacity,
  };
}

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
      configured: boolean;
      visible: boolean;
      platform: string;
      showZones: boolean;
      showSafe: boolean;
      showGrid: boolean;
      showCenter: boolean;
      opacity: number;
    };
  }> {
    const db = await (this.host as any).storageDomain.open(spec);
    try {
      const row = db.table("projects").get(await this.key());
      return { prefs: normalizePrefs(row?.prefs) };
    } finally {
      await db.close();
    }
  }

  @Remote async savePrefs(input: {
    prefs: {
      configured: boolean;
      visible: boolean;
      platform: string;
      showZones: boolean;
      showSafe: boolean;
      showGrid: boolean;
      showCenter: boolean;
      opacity: number;
    };
  }): Promise<{
    prefs: {
      configured: boolean;
      visible: boolean;
      platform: string;
      showZones: boolean;
      showSafe: boolean;
      showGrid: boolean;
      showCenter: boolean;
      opacity: number;
    };
  }> {
    const prefs = prefsSchema.parse(input.prefs) as Prefs;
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
