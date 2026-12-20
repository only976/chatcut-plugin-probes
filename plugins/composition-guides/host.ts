import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";
import {
  DEFAULT_COMPARE_DEVICES,
  DEFAULT_COMPARE_PLATFORMS,
  DEFAULT_DEVICE_ID,
  DEFAULT_PLATFORM_ID,
  DEVICE_PROFILES,
  NO_OCCLUSION_ID,
  PLATFORM_PROFILES,
} from "./platforms";

export const inject = ["project", "storageDomain", "typert", "capture"];

const COMPARE_PLATFORM_IDS = PLATFORM_PROFILES.map((platform) => platform.id);
const PLATFORM_IDS = [
  ...COMPARE_PLATFORM_IDS,
  NO_OCCLUSION_ID,
];
const DEVICE_IDS = DEVICE_PROFILES.map((device) => device.id);
const platformSchema = z.enum(PLATFORM_IDS as [string, ...string[]]);
const deviceSchema = z.enum(DEVICE_IDS as [string, ...string[]]);

function normalizeCompareList(
  raw: unknown,
  allowed: readonly string[],
  fallback: readonly string[],
): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const allowedSet = new Set(allowed);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    if (!allowedSet.has(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out.length > 0 ? out : [...fallback];
}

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
  adMode: z.boolean().optional().default(false),
  mockAuthor: z.string().max(80).optional().default(""),
  mockCaption: z.string().max(400).optional().default(""),
  mockBio: z.string().max(200).optional().default(""),
  mockAvatarUrl: z.string().max(120_000).optional().default(""),
  device: deviceSchema.optional().default(DEFAULT_DEVICE_ID),
  comparePlatforms: z.array(z.string()).optional(),
  compareDevices: z.array(z.string()).optional(),
});

// Permissive stored schema keeps older records (from the 4-aspect version)
// readable when storageDomain validates existing rows on open.
const storedPrefsSchema = z.object({
  configured: z.boolean().optional(),
  visible: z.boolean().optional(),
  enabled: z.boolean().optional(),
  platform: z.string().optional(),
  preset: z.string().optional(),
  device: z.string().optional(),
  showZones: z.boolean().optional(),
  showSafe: z.boolean().optional(),
  showGrid: z.boolean().optional(),
  showCenter: z.boolean().optional(),
  opacity: z.number().min(0.1).max(1).optional(),
  expandedCaption: z.boolean().optional(),
  commerceCart: z.boolean().optional(),
  adMode: z.boolean().optional(),
  mockAuthor: z.string().optional(),
  mockCaption: z.string().optional(),
  mockBio: z.string().optional(),
  mockAvatarUrl: z.string().optional(),
  comparePlatforms: z.array(z.string()).optional(),
  compareDevices: z.array(z.string()).optional(),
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
  adMode: boolean;
  mockAuthor: string;
  mockCaption: string;
  mockBio: string;
  mockAvatarUrl: string;
  device: string;
  comparePlatforms: string[];
  compareDevices: string[];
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
  adMode: false,
  mockAuthor: "",
  mockCaption: "",
  mockBio: "",
  mockAvatarUrl: "",
  device: DEFAULT_DEVICE_ID,
  comparePlatforms: [...DEFAULT_COMPARE_PLATFORMS],
  compareDevices: [...DEFAULT_COMPARE_DEVICES],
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
    adMode: raw.adMode ?? false,
    mockAuthor: typeof raw.mockAuthor === "string" ? raw.mockAuthor : "",
    mockCaption: typeof raw.mockCaption === "string" ? raw.mockCaption : "",
    mockBio: typeof raw.mockBio === "string" ? raw.mockBio : "",
    mockAvatarUrl: typeof raw.mockAvatarUrl === "string" ? raw.mockAvatarUrl : "",
    device:
      typeof raw.device === "string" && DEVICE_IDS.includes(raw.device)
        ? raw.device
        : DEFAULT_DEVICE_ID,
    comparePlatforms: normalizeCompareList(
      raw.comparePlatforms,
      COMPARE_PLATFORM_IDS,
      DEFAULT_COMPARE_PLATFORMS,
    ),
    compareDevices: normalizeCompareList(
      raw.compareDevices,
      DEVICE_IDS,
      DEFAULT_COMPARE_DEVICES,
    ),
  };
}

export class CompositionGuidesService extends TypertRemoteService {
  static inject = ["project", "storageDomain", "typert", "capture"];
  private readonly host: Context;
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly capture: PluginHostContext["capture"];
  private storageTail: Promise<void> = Promise.resolve();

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

  private withStorageLock<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.storageTail.then(operation);
    this.storageTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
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
      adMode: boolean;
      mockAuthor: string;
      mockCaption: string;
      mockBio: string;
      mockAvatarUrl: string;
      device: string;
      comparePlatforms: string[];
      compareDevices: string[];
    };
  }> {
    return this.withStorageLock(async () => {
      const db = await (this.host as any).storageDomain.open(spec);
      try {
        const row = db.table("projects").get(await this.key());
        return { prefs: normalizePrefs(row?.prefs) };
      } finally {
        await db.close();
      }
    });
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
      adMode?: boolean;
      mockAuthor?: string;
      mockCaption?: string;
      mockBio?: string;
      mockAvatarUrl?: string;
      device?: string;
      comparePlatforms?: string[];
      compareDevices?: string[];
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
      adMode: boolean;
      mockAuthor: string;
      mockCaption: string;
      mockBio: string;
      mockAvatarUrl: string;
      device: string;
      comparePlatforms: string[];
      compareDevices: string[];
    };
  }> {
    const parsed = prefsSchema.parse(input.prefs);
    const prefs: Prefs = {
      ...parsed,
      expandedCaption: Boolean(parsed.expandedCaption),
      commerceCart: Boolean(parsed.commerceCart),
      adMode: Boolean(parsed.adMode),
      mockAuthor: parsed.mockAuthor ?? "",
      mockCaption: parsed.mockCaption ?? "",
      mockBio: parsed.mockBio ?? "",
      mockAvatarUrl: parsed.mockAvatarUrl ?? "",
      device: parsed.device ?? DEFAULT_DEVICE_ID,
      comparePlatforms: normalizeCompareList(
        parsed.comparePlatforms,
        COMPARE_PLATFORM_IDS,
        DEFAULT_COMPARE_PLATFORMS,
      ),
      compareDevices: normalizeCompareList(
        parsed.compareDevices,
        DEVICE_IDS,
        DEFAULT_COMPARE_DEVICES,
      ),
    };
    return this.withStorageLock(async () => {
      const db = await (this.host as any).storageDomain.open(spec);
      try {
        await db
          .table("projects")
          .put(await this.key(), { prefs });
        return { prefs };
      } finally {
        await db.close();
      }
    });
  }

  @Remote async nudgeItemsIntoSafeZone(input: {
    timelineId: string;
    itemIds: string[];
    safeRect: { x: number; y: number; w: number; h: number };
  }): Promise<{ updated: number }> {
    const ids = [...new Set(input.itemIds ?? [])].filter(Boolean);
    if (ids.length === 0) return { updated: 0 };
    const safeRect = input.safeRect;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const snapshot = await this.project.read();
      let updated = 0;
      try {
        await this.project.update(
          { expectedRevision: snapshot.revision },
          (draft: any) => {
            const timeline =
              draft.timelines?.[input.timelineId] ??
              Object.values(draft.timelines ?? {})[0];
            if (!timeline) return;
            const compW = Number(timeline.compositionWidth) || 1920;
            const compH = Number(timeline.compositionHeight) || 1080;
            const safeLeft = Math.max(0, safeRect.x) * compW;
            const safeTop = Math.max(0, safeRect.y) * compH;
            const safeRight = Math.min(1, safeRect.x + safeRect.w) * compW;
            const safeBottom = Math.min(1, safeRect.y + safeRect.h) * compH;

            for (const id of ids) {
              const item = timeline.items?.[id];
              const tr = item?.transform;
              if (!tr || typeof tr !== "object") continue;
              const width = Number(tr.width) || 0;
              const height = Number(tr.height) || 0;
              if (width <= 0 || height <= 0) continue;
              if (width >= compW * 0.85 && height >= compH * 0.85) continue;

              const minLeft = safeLeft;
              const maxLeft = Math.max(safeLeft, safeRight - width);
              const minTop = safeTop;
              const maxTop = Math.max(safeTop, safeBottom - height);

              const prevLeft = Number(tr.left) || 0;
              const prevTop = Number(tr.top) || 0;
              const nextLeft = Math.round(Math.min(maxLeft, Math.max(minLeft, prevLeft)));
              const nextTop = Math.round(Math.min(maxTop, Math.max(minTop, prevTop)));
              if (nextLeft !== prevLeft || nextTop !== prevTop) {
                tr.enabled = true;
                tr.left = nextLeft;
                tr.top = nextTop;
                updated += 1;
              }
            }
          },
        );
        return { updated };
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        const name = (error as { name?: string } | null)?.name;
        if (
          (code === "project-conflict" ||
            name === "PluginProjectConflictError") &&
          attempt < 3
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new Error("工程正在被其他操作修改，请重试");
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
