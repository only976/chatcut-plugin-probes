import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";
import { DEFAULT_PLATFORM_ID, NO_OCCLUSION_ID, PLATFORM_PROFILES } from "./platforms";

export const inject = ["project", "storageDomain", "typert", "capture"];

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
  expandedCaption: z.boolean().optional().default(false),
  commerceCart: z.boolean().optional().default(false),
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
  expandedCaption: z.boolean().optional(),
  commerceCart: z.boolean().optional(),
});
const stateSchema = z.object({ prefs: storedPrefsSchema });
const spec = defineDomain({
  name: "chatcut_composition_guides",
  version: 1,
  tables: { projects: domainTable(stateSchema) },
});

type Prefs = {
  configured: boolean;
  visible: boolean;
  platform: string;
  showZones: boolean;
  showSafe: boolean;
  showGrid: boolean;
  showCenter: boolean;
  opacity: number;
  expandedCaption: boolean;
  commerceCart: boolean;
};

const DEFAULT_PREFS: Prefs = {
  configured: false,
  visible: false,
  platform: DEFAULT_PLATFORM_ID,
  showZones: true,
  showSafe: true,
  showGrid: true,
  showCenter: true,
  opacity: 0.88,
  expandedCaption: false,
  commerceCart: false,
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
    expandedCaption: raw.expandedCaption ?? false,
    commerceCart: raw.commerceCart ?? false,
  };
}

export class CompositionGuidesService extends TypertRemoteService {
  static inject = ["project", "storageDomain", "typert", "capture"];
  private readonly host: Context;
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly capture: PluginHostContext["capture"];

  constructor(host: Context) {
    super(host, "compositionGuides");
    this.host = host;
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) {
      throw new Error("CompositionGuides requires project access");
    }
    this.project = hostCtx.project;
    this.capture = hostCtx.capture;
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
      expandedCaption: boolean;
      commerceCart: boolean;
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
      expandedCaption?: boolean;
      commerceCart?: boolean;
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
      expandedCaption: boolean;
      commerceCart: boolean;
    };
  }> {
    const parsed = prefsSchema.parse(input.prefs);
    const prefs: Prefs = {
      ...parsed,
      expandedCaption: Boolean(parsed.expandedCaption),
      commerceCart: Boolean(parsed.commerceCart),
    };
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

  @Remote async captureCoverFrame(input: { frame?: number }): Promise<{
    frame: number;
    mimeType: string;
    base64Png: string;
  }> {
    if (!this.capture) {
      throw new Error("当前宿主环境不支持画面抓帧");
    }
    const frame = Math.max(0, Math.round(Number(input.frame) || 0));
    const snapshot = await this.project.read();
    const frames = await this.capture.readFrames({
      model: snapshot.project,
      frames: [frame],
    });
    const first = frames[0];
    if (!first) throw new Error("未能捕获当前帧画面");
    return {
      frame: first.frame,
      mimeType: first.mimeType || "image/png",
      base64Png: Buffer.from(first.data).toString("base64"),
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(CompositionGuidesService);
}
