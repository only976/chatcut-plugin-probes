import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";
import {
  ATOMIC_COMMAND_MAP,
  DEFAULT_CONFIG,
  DEFAULT_MACROS,
  attributePresetSchema,
  commandParamsSchema,
  expandLinkedAudioItemIds,
  exportBundleSchema,
  makeId,
  presetApplyScopeSchema,
  quickActionsConfigSchema,
  usageEntrySchema,
  userMacroSchema,
  type AttributePreset,
  type CommandParams,
  type ExportBundle,
  type MacroStep,
  type QuickActionsState,
} from "./shared";

export const inject = ["project", "storageDomain", "typert", "capture"];

const spec = defineDomain({
  name: "chatcut_command_palette",
  version: 1,
  tables: {
    config: domainTable(quickActionsConfigSchema),
    macros: domainTable(userMacroSchema),
    presets: domainTable(attributePresetSchema),
    usage: domainTable(usageEntrySchema),
  },
});

const macroSeedFlagSchema = z.boolean();
const seedSpec = defineDomain({
  name: "chatcut_command_palette_meta",
  version: 1,
  tables: {
    flags: domainTable(macroSeedFlagSchema),
  },
});

type DraftTimeline = MemoryProjectModel["timelines"][string];
type DraftItem = DraftTimeline["items"][string];

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function resolveCompSize(timeline: DraftTimeline): { w: number; h: number } {
  const rawW = Number((timeline as { compositionWidth?: unknown }).compositionWidth);
  const rawH = Number((timeline as { compositionHeight?: unknown }).compositionHeight);
  return {
    w: Number.isFinite(rawW) && rawW > 0 ? rawW : 1920,
    h: Number.isFinite(rawH) && rawH > 0 ? rawH : 1080,
  };
}

function resolveSourceAspect(
  draft: MemoryProjectModel,
  item: DraftItem,
  fallbackW: number,
  fallbackH: number,
): { w: number; h: number } {
  const assetId = (item as { assetId?: unknown }).assetId;
  if (typeof assetId === "string" && assetId) {
    const asset = draft.assets[assetId] as
      | { width?: unknown; height?: unknown }
      | undefined;
    const aw = Number(asset?.width);
    const ah = Number(asset?.height);
    if (Number.isFinite(aw) && aw > 0 && Number.isFinite(ah) && ah > 0) {
      return { w: aw, h: ah };
    }
  }
  const t = (item as { transform?: { width?: number; height?: number } }).transform;
  const tw = Number(t?.width);
  const th = Number(t?.height);
  if (Number.isFinite(tw) && tw > 0 && Number.isFinite(th) && th > 0) {
    return { w: tw, h: th };
  }
  return { w: fallbackW, h: fallbackH };
}

function isVisualItem(item: DraftItem): item is DraftItem & {
  transform: {
    enabled: boolean;
    flipHorizontal?: boolean;
    flipVertical?: boolean;
    height: number;
    left: number;
    rotation: number;
    top: number;
    width: number;
  };
  composite?: {
    blendingMode: string;
    borderRadius: number;
    enabled: boolean;
    opacity: number;
  };
  fadeInDurationFrames: number;
  fadeOutDurationFrames: number;
} {
  return (
    item.type !== "audio" &&
    typeof (item as { transform?: unknown }).transform === "object" &&
    (item as { transform?: unknown }).transform !== null
  );
}

function clearAudioVolumeKeyframes(item: DraftItem): void {
  const anim = (item as { animation?: { tracks?: Record<string, unknown> } }).animation;
  if (anim?.tracks && "decibelAdjustment" in anim.tracks) {
    delete anim.tracks.decibelAdjustment;
  }
}

export const AUDIO_LINK_COMMANDS = new Set<MacroStep["commandId"]>([
  "duck-bg",
  "volume-delta",
  "reset-volume",
  "audio-fades",
  "pan-set",
  "track-solo-toggle",
]);

export function applyStepToDraft(
  draft: MemoryProjectModel,
  timelineId: string,
  itemIds: readonly string[],
  step: Pick<MacroStep, "commandId" | "params">,
  playheadFrame: number,
): number {
  const timeline = draft.timelines[timelineId];
  if (!timeline) throw new Error("Timeline no longer exists");
  const fps =
    Number.isFinite(draft.frameRate) && draft.frameRate > 0 ? draft.frameRate : 30;
  const comp = resolveCompSize(timeline);
  const params: CommandParams = {
    ...(ATOMIC_COMMAND_MAP[step.commandId]?.defaultParams ?? {}),
    ...(step.params ?? {}),
  };

  const cmd = step.commandId;
  const effectiveIds = AUDIO_LINK_COMMANDS.has(cmd)
    ? expandLinkedAudioItemIds(timeline, itemIds)
    : itemIds;
  const items = effectiveIds
    .map((id) => timeline.items[id])
    .filter((item): item is DraftItem => Boolean(item));

  let updated = 0;

  if (cmd === "add-marker") {
    const startFrame = Math.max(0, Math.round(playheadFrame)) as DraftItem["startFrame"];
    const text = (params.markerText ?? "").trim() || "快捷标记";
    const color = params.markerColor ?? "yellow";
    timeline.markers.push({
      id: makeId("qa-marker"),
      name: text,
      note: text,
      color,
      startFrame,
      durationFrames: 0 as DraftItem["durationFrames"],
      target: { kind: "timeline" },
    });
    return 1;
  }

  if (cmd === "clear-markers") {
    const before = timeline.markers.length;
    timeline.markers = timeline.markers.filter((m) => {
      const id = m.id ?? "";
      const note = m.note ?? "";
      return (
        id.startsWith("resource-license:") ||
        note.includes("【素材版权") ||
        note.includes("【成片审阅") ||
        note.includes("【素材审阅") ||
        note.includes("审阅v3")
      );
    });
    return before - timeline.markers.length;
  }

  if (!items.length) return 0;

  if (cmd === "align-playhead-start" || cmd === "align-playhead-end") {
    const head = Math.max(0, Math.round(playheadFrame));
    const anchor =
      cmd === "align-playhead-start"
        ? Math.min(...items.map((item) => Number(item.startFrame)))
        : Math.max(
            ...items.map(
              (item) => Number(item.startFrame) + Number(item.durationFrames),
            ),
          );
    const delta = head - anchor;
    if (delta !== 0) {
      for (const item of items) {
        const next = Math.max(0, Number(item.startFrame) + delta);
        item.startFrame = next as DraftItem["startFrame"];
        updated++;
      }
    }
    return updated;
  }

  if (cmd === "nudge-clips") {
    const delta = Math.round(params.nudgeFrames ?? 5);
    if (delta === 0) return 0;
    for (const item of items) {
      const next = Math.max(0, Number(item.startFrame) + delta);
      if (next !== Number(item.startFrame)) {
        item.startFrame = next as DraftItem["startFrame"];
        updated++;
      }
    }
    return updated;
  }

  if (cmd === "close-gaps") {
    const selectedSet = new Set(items.map((i) => i.id));
    const tracks = [...timeline.videoTracks, ...timeline.audioTracks];
    for (const track of tracks) {
      const trackSelected = track.items
        .filter((id) => selectedSet.has(id))
        .map((id) => timeline.items[id])
        .filter((item): item is DraftItem => Boolean(item))
        .sort((a, b) => Number(a.startFrame) - Number(b.startFrame));
      if (trackSelected.length < 2) continue;
      let cursor = Number(trackSelected[0]!.startFrame);
      for (const item of trackSelected) {
        if (Number(item.startFrame) !== cursor) {
          item.startFrame = cursor as DraftItem["startFrame"];
          updated++;
        }
        cursor += Math.max(1, Number(item.durationFrames));
      }
    }
    return updated;
  }

  if (
    cmd === "track-mute-toggle" ||
    cmd === "track-solo-toggle" ||
    cmd === "track-lock-toggle"
  ) {
    const selectedSet = new Set(items.map((i) => i.id));
    const tracks =
      cmd === "track-solo-toggle"
        ? timeline.audioTracks
        : [...timeline.videoTracks, ...timeline.audioTracks];
    const owned = tracks.filter((tr) => tr.items.some((id) => selectedSet.has(id)));
    if (!owned.length) return 0;
    if (cmd === "track-mute-toggle") {
      const nextMuted = !owned.every((tr) => tr.muted === true);
      for (const tr of owned) {
        tr.muted = nextMuted;
        updated++;
      }
    } else if (cmd === "track-solo-toggle") {
      const nextSolo = !owned.every((tr) => tr.solo === true);
      for (const tr of owned) {
        tr.solo = nextSolo;
        updated++;
      }
    } else {
      const nextLocked = !owned.every((tr) => tr.locked === true);
      for (const tr of owned) {
        tr.locked = nextLocked;
        updated++;
      }
    }
    return updated;
  }

  if (cmd === "mute-toggle") {
    const anyEnabled = items.some((item) => item.enabled !== false);
    const nextEnabled = !anyEnabled;
    for (const item of items) {
      item.enabled = nextEnabled;
      updated++;
    }
    return updated;
  }

  for (const item of items) {
    if (cmd === "set-clip-color") {
      const color = params.clipColor;
      if (!color || color === "clear") {
        delete item.clipColor;
      } else {
        item.clipColor = color;
      }
      updated++;
      continue;
    }

    if (cmd === "set-duration-sec") {
      const targetFrames = Math.max(
        1,
        Math.round((params.durationSec ?? 2.5) * fps),
      );
      item.durationFrames = targetFrames as DraftItem["durationFrames"];
      updated++;
      continue;
    }

    if (cmd === "set-speed") {
      const newRate = clamp(params.speedRate ?? 1.5, 0.25, 4);
      if (item.type === "video" || item.type === "audio" || item.type === "gif") {
        const oldRate =
          item.speed?.enabled && item.speed.mode === "constant"
            ? item.speed.rate
            : 1;
        item.speed = { enabled: true, mode: "constant", rate: newRate };
        const scaled = Math.max(
          1,
          Math.round(Number(item.durationFrames) * (oldRate / newRate)),
        );
        item.durationFrames = scaled as DraftItem["durationFrames"];
        updated++;
      } else if (item.type === "motion-graphic") {
        const oldRate = item.playbackRate > 0 ? item.playbackRate : 1;
        item.playbackRate = newRate;
        const scaled = Math.max(
          1,
          Math.round(Number(item.durationFrames) * (oldRate / newRate)),
        );
        item.durationFrames = scaled as DraftItem["durationFrames"];
        updated++;
      }
      continue;
    }

    if (cmd === "toggle-reverse") {
      if (item.type === "video" || item.type === "audio") {
        item.direction = item.direction === "reverse" ? "forward" : "reverse";
        updated++;
      }
      continue;
    }

    // Audio item operations
    if (item.type === "audio") {
      if (cmd === "duck-bg") {
        item.enabled = true;
        item.volume = {
          enabled: true,
          level: clamp(params.duckDb ?? -12, -60, 0),
        };
        clearAudioVolumeKeyframes(item);
        updated++;
        continue;
      }
      if (cmd === "volume-delta") {
        const current = item.volume?.level ?? 0;
        const next = clamp(current + (params.deltaDb ?? 3), -60, 24);
        item.enabled = true;
        item.volume = { enabled: true, level: Math.round(next * 10) / 10 };
        clearAudioVolumeKeyframes(item);
        updated++;
        continue;
      }
      if (cmd === "reset-volume") {
        item.enabled = true;
        item.volume = { enabled: true, level: 0 };
        clearAudioVolumeKeyframes(item);
        updated++;
        continue;
      }
      if (cmd === "audio-fades") {
        const maxFade = Math.floor(Number(item.durationFrames) / 2);
        const fade = clamp(Math.round(params.fadeFrames ?? 4), 0, maxFade);
        item.fadeInDurationFrames = fade as DraftItem["fadeInDurationFrames"];
        item.fadeOutDurationFrames = fade as DraftItem["fadeOutDurationFrames"];
        updated++;
        continue;
      }
      if (cmd === "pan-set") {
        item.pan = Math.round(clamp(params.pan ?? 0, -1, 1) * 100) / 100;
        updated++;
        continue;
      }
    }

    // Visual item operations
    if (isVisualItem(item)) {
      const tr = item.transform;
      const src = resolveSourceAspect(draft, item, comp.w, comp.h);

      if (cmd === "fill-frame" || cmd === "fit-frame" || cmd === "reset-transform") {
        const scale =
          cmd === "fill-frame"
            ? Math.max(comp.w / src.w, comp.h / src.h)
            : Math.min(comp.w / src.w, comp.h / src.h);
        const w = Math.max(1, Math.round(src.w * scale));
        const h = Math.max(1, Math.round(src.h * scale));
        tr.enabled = true;
        tr.width = w;
        tr.height = h;
        tr.left = Math.round((comp.w - w) / 2);
        tr.top = Math.round((comp.h - h) / 2);
        if (cmd === "reset-transform") {
          tr.rotation = 0;
          tr.flipHorizontal = false;
          tr.flipVertical = false;
          item.composite = {
            blendingMode: (item.composite?.blendingMode ?? "normal") as NonNullable<
              typeof item.composite
            >["blendingMode"],
            borderRadius: 0,
            enabled: true,
            opacity: 1,
          };
          if ("crop" in item && item.crop) {
            item.crop = { enabled: false, left: 0, right: 0, top: 0, bottom: 0 };
          }
        }
        updated++;
        continue;
      }

      if (cmd === "center-frame") {
        tr.enabled = true;
        tr.left = Math.round((comp.w - tr.width) / 2);
        tr.top = Math.round((comp.h - tr.height) / 2);
        updated++;
        continue;
      }

      if (cmd === "scale-percent") {
        const factor = clamp(params.scalePct ?? 110, 10, 400) / 100;
        const cx = tr.left + tr.width / 2;
        const cy = tr.top + tr.height / 2;
        const base = resolveSourceAspect(draft, item, comp.w, comp.h);
        const fitScale = Math.min(comp.w / base.w, comp.h / base.h);
        const baseW = Math.round(base.w * fitScale);
        const baseH = Math.round(base.h * fitScale);
        const nw = Math.max(4, Math.round(baseW * factor));
        const nh = Math.max(4, Math.round(baseH * factor));
        tr.enabled = true;
        tr.width = nw;
        tr.height = nh;
        tr.left = Math.round(cx - nw / 2);
        tr.top = Math.round(cy - nh / 2);
        updated++;
        continue;
      }

      if (cmd === "pip-corner") {
        const pct = clamp(params.scalePct ?? 36, 15, 80) / 100;
        const margin = Math.max(0, Math.round(params.marginPx ?? 48));
        const radius = Math.max(0, Math.round(params.borderRadiusPx ?? 16));
        const corner = params.corner ?? "top-right";
        let nw = Math.max(40, Math.round(comp.w * pct));
        let nh = Math.max(40, Math.round(nw * (src.h / src.w)));
        if (nh > comp.h * 0.78) {
          nh = Math.round(comp.h * 0.78);
          nw = Math.max(40, Math.round(nh * (src.w / src.h)));
        }
        tr.enabled = true;
        tr.width = nw;
        tr.height = nh;
        tr.left =
          corner === "top-left" || corner === "bottom-left"
            ? margin
            : Math.round(comp.w - nw - margin);
        tr.top =
          corner === "top-left" || corner === "top-right"
            ? margin
            : Math.round(comp.h - nh - margin);
        item.composite = {
          blendingMode: (item.composite?.blendingMode ?? "normal") as NonNullable<
            typeof item.composite
          >["blendingMode"],
          borderRadius: radius,
          enabled: true,
          opacity: item.composite?.opacity ?? 1,
        };
        updated++;
        continue;
      }

      if (cmd === "flip-h") {
        tr.enabled = true;
        tr.flipHorizontal = !tr.flipHorizontal;
        updated++;
        continue;
      }
      if (cmd === "flip-v") {
        tr.enabled = true;
        tr.flipVertical = !tr.flipVertical;
        updated++;
        continue;
      }
      if (cmd === "rotate-cw" || cmd === "rotate-ccw") {
        tr.enabled = true;
        tr.rotation = (Number(tr.rotation) || 0) + (cmd === "rotate-cw" ? 90 : -90);
        updated++;
        continue;
      }
      if (cmd === "rotate-set") {
        tr.enabled = true;
        tr.rotation = clamp(params.degrees ?? 0, -360, 360);
        updated++;
        continue;
      }
      if (cmd === "opacity-set") {
        const opacity = clamp(params.opacityPct ?? 80, 0, 100) / 100;
        item.composite = {
          blendingMode: (item.composite?.blendingMode ?? "normal") as NonNullable<
            typeof item.composite
          >["blendingMode"],
          borderRadius: item.composite?.borderRadius ?? 0,
          enabled: true,
          opacity,
        };
        updated++;
        continue;
      }
      if (cmd === "border-radius-set") {
        const radius = Math.max(0, Math.round(params.borderRadiusPx ?? 20));
        item.composite = {
          blendingMode: (item.composite?.blendingMode ?? "normal") as NonNullable<
            typeof item.composite
          >["blendingMode"],
          borderRadius: radius,
          enabled: true,
          opacity: item.composite?.opacity ?? 1,
        };
        updated++;
        continue;
      }
      if (cmd === "clear-crop" && "crop" in item) {
        item.crop = { enabled: false, left: 0, right: 0, top: 0, bottom: 0 };
        updated++;
        continue;
      }
      if (cmd === "video-fades") {
        const maxFade = Math.floor(Number(item.durationFrames) / 2);
        const fade = clamp(Math.round(params.fadeFrames ?? 6), 0, maxFade);
        item.fadeInDurationFrames = fade as DraftItem["fadeInDurationFrames"];
        item.fadeOutDurationFrames = fade as DraftItem["fadeOutDurationFrames"];
        updated++;
        continue;
      }
    }
  }

  return updated;
}

export class QuickActions extends TypertRemoteService {
  static inject = ["project", "storageDomain", "typert", "capture"];
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly capture: PluginHostContext["capture"];
  private storageTail: Promise<void> = Promise.resolve();

  constructor(private host: Context) {
    super(host, "quickActions");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) {
      throw new Error("QuickActions requires project access");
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

  private async mutateProject(
    recipe: (draft: MemoryProjectModel) => void,
  ): Promise<void> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const snapshot = await this.project.read();
      try {
        await this.project.update(
          { expectedRevision: snapshot.revision },
          recipe,
        );
        return;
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

  private async ensureSeededUnlocked(): Promise<void> {
    const meta = await this.host.storageDomain.open(seedSpec);
    let alreadySeeded = false;
    try {
      alreadySeeded = meta.table("flags").get("macros_v1") === true;
      if (!alreadySeeded) {
        const db = await this.host.storageDomain.open(spec);
        try {
          const table = db.table("macros");
          if ([...table.entries()].length === 0) {
            for (const macro of DEFAULT_MACROS) {
              await table.put(macro.id, macro);
            }
          }
          if (!db.table("config").get("default")) {
            await db.table("config").put("default", DEFAULT_CONFIG);
          }
        } finally {
          await db.close();
        }
        await meta.table("flags").put("macros_v1", true);
      }
    } finally {
      await meta.close();
    }
  }

  private readStateObject(): Promise<QuickActionsState> {
    return this.withStorageLock(async () => {
      await this.ensureSeededUnlocked();
      const db = await this.host.storageDomain.open(spec);
      try {
        const storedConfig = db.table("config").get("default");
        const config = storedConfig
          ? {
              ...DEFAULT_CONFIG,
              ...storedConfig,
              launcherShortcut:
                storedConfig.launcherShortcut ?? DEFAULT_CONFIG.launcherShortcut,
            }
          : DEFAULT_CONFIG;
        const macros = [...db.table("macros").entries()]
          .map(([, v]) => v)
          .sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));
        const presets = [...db.table("presets").entries()]
          .map(([, v]) => v)
          .sort((a, b) => b.createdAt - a.createdAt);
        const usage: Record<string, z.infer<typeof usageEntrySchema>> = {};
        for (const [k, v] of db.table("usage").entries()) {
          usage[k] = v;
        }
        return { config, macros, presets, usage };
      } finally {
        await db.close();
      }
    });
  }

  @Remote async loadState(): Promise<{ json: string }> {
    return { json: JSON.stringify(await this.readStateObject()) };
  }

  @Remote async saveConfig(input: {
    json: string;
  }): Promise<{ json: string }> {
    const parsed = quickActionsConfigSchema.parse(JSON.parse(input.json));
    const normalized = {
      ...parsed,
      launcherShortcut:
        parsed.launcherShortcut ?? DEFAULT_CONFIG.launcherShortcut,
    };
    return this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        await db.table("config").put("default", normalized);
        return { json: JSON.stringify(normalized) };
      } finally {
        await db.close();
      }
    });
  }

  @Remote async saveMacro(input: { json: string }): Promise<{ json: string }> {
    const parsed = userMacroSchema.parse(JSON.parse(input.json));
    return this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        await db.table("macros").put(parsed.id, parsed);
        return { json: JSON.stringify(parsed) };
      } finally {
        await db.close();
      }
    });
  }

  @Remote async deleteMacro(input: { id: string }): Promise<{ ok: boolean }> {
    return this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        await db.table("macros").delete(input.id);
        return { ok: true };
      } finally {
        await db.close();
      }
    });
  }

  @Remote async resetDefaultMacros(): Promise<{ json: string }> {
    return this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        for (const macro of DEFAULT_MACROS) {
          await db.table("macros").put(macro.id, macro);
        }
        const rows = [...db.table("macros").entries()]
          .map(([, v]) => v)
          .sort((a, b) => a.createdAt - b.createdAt);
        return { json: JSON.stringify(rows) };
      } finally {
        await db.close();
      }
    });
  }

  @Remote async capturePreset(input: {
    timelineId: string;
    itemId: string;
    name?: string;
    color?: string;
  }): Promise<{ json: string }> {
    const snapshot = await this.project.read();
    const timeline = snapshot.project.timelines[input.timelineId];
    if (!timeline) throw new Error("Timeline no longer exists");
    const item = timeline.items[input.itemId];
    if (!item) throw new Error("所选片段不存在");

    const comp = resolveCompSize(timeline);
    const assetName =
      "assetId" in item && item.assetId
        ? snapshot.project.assets[item.assetId]?.name
        : undefined;
    const itemLabel =
      assetName ||
      ("text" in item && item.text ? item.text.slice(0, 20) : item.type);

    let visual: AttributePreset["visual"];
    if (isVisualItem(item)) {
      const crop =
        "crop" in item && item.crop
          ? {
              enabled: item.crop.enabled,
              left: item.crop.left,
              right: item.crop.right,
              top: item.crop.top,
              bottom: item.crop.bottom,
            }
          : undefined;
      visual = {
        widthRatio: Math.max(0.01, item.transform.width / comp.w),
        heightRatio: Math.max(0.01, item.transform.height / comp.h),
        leftRatio: item.transform.left / comp.w,
        topRatio: item.transform.top / comp.h,
        rotation: Number(item.transform.rotation) || 0,
        flipHorizontal: Boolean(item.transform.flipHorizontal),
        flipVertical: Boolean(item.transform.flipVertical),
        opacity: item.composite?.opacity ?? 1,
        borderRadius: item.composite?.borderRadius ?? 0,
        blendingMode: item.composite?.blendingMode ?? "normal",
        crop,
        fadeInDurationFrames: Number(item.fadeInDurationFrames) || 0,
        fadeOutDurationFrames: Number(item.fadeOutDurationFrames) || 0,
      };
    }

    let audio: AttributePreset["audio"];
    if (item.type === "audio") {
      audio = {
        volumeEnabled: item.volume?.enabled ?? false,
        volumeLevel: item.volume?.level ?? 0,
        pan: item.pan ?? 0,
        fadeInDurationFrames: Number(item.fadeInDurationFrames) || 0,
        fadeOutDurationFrames: Number(item.fadeOutDurationFrames) || 0,
        speedRate:
          item.speed?.enabled && item.speed.mode === "constant"
            ? item.speed.rate
            : undefined,
      };
    } else if (
      (item.type === "video" || item.type === "gif") &&
      item.speed?.enabled &&
      item.speed.mode === "constant"
    ) {
      audio = { speedRate: item.speed.rate };
    }

    const preset: AttributePreset = {
      id: makeId("preset"),
      name: (input.name ?? "").trim() || `${itemLabel} 风格预设`,
      sourceItemName: itemLabel,
      sourceItemType: item.type,
      color: input.color ?? "#8b5cf6",
      visual,
      audio,
      pinnedToDeck: true,
      pinnedToContextMenu: true,
      createdAt: Date.now(),
    };

    return this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        await db.table("presets").put(preset.id, preset);
        return { json: JSON.stringify(preset) };
      } finally {
        await db.close();
      }
    });
  }

  @Remote async deletePreset(input: { id: string }): Promise<{ ok: boolean }> {
    return this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        await db.table("presets").delete(input.id);
        return { ok: true };
      } finally {
        await db.close();
      }
    });
  }

  @Remote async applyPreset(input: {
    presetId: string;
    timelineId: string;
    itemIds: string[];
    scope?: string;
  }): Promise<{
    ok: boolean;
    updatedCount: number;
    message: string;
    affectedItemIds?: string[];
  }> {
    if (!input.itemIds.length) {
      return { ok: false, updatedCount: 0, message: "请先选中至少一个片段" };
    }
    const scope = presetApplyScopeSchema.parse(input.scope ?? "all");
    const preset = await this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        return db.table("presets").get(input.presetId);
      } finally {
        await db.close();
      }
    });
    if (!preset) {
      return { ok: false, updatedCount: 0, message: "找不到该属性预设" };
    }

    let updatedCount = 0;
    let affectedItemIds: string[] = [];
    await this.mutateProject((draft: MemoryProjectModel) => {
      updatedCount = 0;
      affectedItemIds = [];
      const timeline = draft.timelines[input.timelineId];
      if (!timeline) throw new Error("Timeline no longer exists");
      const comp = resolveCompSize(timeline);
      const effectiveIds =
        scope === "visual"
          ? input.itemIds
          : expandLinkedAudioItemIds(timeline, input.itemIds);
      for (const id of effectiveIds) {
          const item = timeline.items[id];
          if (!item) continue;
          let changed = false;
          if (
            (scope === "all" || scope === "visual") &&
            preset!.visual &&
            isVisualItem(item)
          ) {
            const v = preset!.visual;
            item.transform = {
              enabled: true,
              width: Math.max(4, Math.round(comp.w * v.widthRatio)),
              height: Math.max(4, Math.round(comp.h * v.heightRatio)),
              left: Math.round(comp.w * v.leftRatio),
              top: Math.round(comp.h * v.topRatio),
              rotation: v.rotation,
              flipHorizontal: v.flipHorizontal,
              flipVertical: v.flipVertical,
            };
            item.composite = {
              blendingMode: (v.blendingMode ?? "normal") as NonNullable<
                typeof item.composite
              >["blendingMode"],
              borderRadius: v.borderRadius ?? 0,
              enabled: true,
              opacity: v.opacity ?? 1,
            };
            if (v.crop && "crop" in item) {
              item.crop = { ...v.crop };
            }
            const maxFade = Math.floor(Number(item.durationFrames) / 2);
            if (typeof v.fadeInDurationFrames === "number") {
              item.fadeInDurationFrames = clamp(
                v.fadeInDurationFrames,
                0,
                maxFade,
              ) as DraftItem["fadeInDurationFrames"];
            }
            if (typeof v.fadeOutDurationFrames === "number") {
              item.fadeOutDurationFrames = clamp(
                v.fadeOutDurationFrames,
                0,
                maxFade,
              ) as DraftItem["fadeOutDurationFrames"];
            }
            changed = true;
          }

          if ((scope === "all" || scope === "audio") && preset!.audio) {
            const a = preset!.audio;
            if (item.type === "audio") {
              item.enabled = true;
              if (typeof a.volumeLevel === "number") {
                item.volume = {
                  enabled: a.volumeEnabled ?? true,
                  level: a.volumeLevel,
                };
                clearAudioVolumeKeyframes(item);
              }
              if (typeof a.pan === "number") item.pan = a.pan;
              const maxFade = Math.floor(Number(item.durationFrames) / 2);
              if (typeof a.fadeInDurationFrames === "number") {
                item.fadeInDurationFrames = clamp(
                  a.fadeInDurationFrames,
                  0,
                  maxFade,
                ) as DraftItem["fadeInDurationFrames"];
              }
              if (typeof a.fadeOutDurationFrames === "number") {
                item.fadeOutDurationFrames = clamp(
                  a.fadeOutDurationFrames,
                  0,
                  maxFade,
                ) as DraftItem["fadeOutDurationFrames"];
              }
              changed = true;
            }
            if (
              typeof a.speedRate === "number" &&
              (item.type === "video" || item.type === "audio" || item.type === "gif")
            ) {
              const oldRate =
                item.speed?.enabled && item.speed.mode === "constant"
                  ? item.speed.rate
                  : 1;
              item.speed = { enabled: true, mode: "constant", rate: a.speedRate };
              item.durationFrames = Math.max(
                1,
                Math.round(Number(item.durationFrames) * (oldRate / a.speedRate)),
              ) as DraftItem["durationFrames"];
              changed = true;
            }
          }

          if (changed) {
            updatedCount++;
            affectedItemIds.push(id);
          }
        }
    });

    await this.recordUsageInternal(`preset:${input.presetId}`);
    return {
      ok: updatedCount > 0,
      updatedCount,
      affectedItemIds,
      message:
        updatedCount > 0
          ? `已对 ${updatedCount} 个片段套用预设「${preset.name}」`
          : "选中片段类型与该预设不匹配",
    };
  }

  @Remote async runCommand(input: {
    timelineId: string;
    itemIds: string[];
    commandId: string;
    paramsJson?: string;
    playheadFrame?: number;
  }): Promise<{ ok: boolean; updatedCount: number; message: string }> {
    const parsedCmd = ATOMIC_COMMAND_MAP[input.commandId as keyof typeof ATOMIC_COMMAND_MAP];
    if (!parsedCmd) {
      return { ok: false, updatedCount: 0, message: `未知命令：${input.commandId}` };
    }
    const parsedParams = input.paramsJson
      ? commandParamsSchema.parse(JSON.parse(input.paramsJson))
      : undefined;
    const playhead = Math.max(0, Math.round(input.playheadFrame ?? 0));

    if (
      parsedCmd.requirement !== "none" &&
      input.itemIds.length === 0
    ) {
      return { ok: false, updatedCount: 0, message: "请先在时间线选中至少一个片段" };
    }

    let updatedCount = 0;
    await this.mutateProject((draft: MemoryProjectModel) => {
      updatedCount = applyStepToDraft(
        draft,
        input.timelineId,
        input.itemIds,
        { commandId: parsedCmd.id, params: parsedParams },
        playhead,
      );
    });

    await this.recordUsageInternal(`cmd:${parsedCmd.id}`);
    if (updatedCount === 0) {
      return {
        ok: false,
        updatedCount: 0,
        message: `选中片段不适用于「${parsedCmd.title}」`,
      };
    }
    return {
      ok: true,
      updatedCount,
      message: `${parsedCmd.title} · 已处理 ${updatedCount} 项`,
    };
  }

  @Remote async runMacro(input: {
    macroId: string;
    timelineId: string;
    itemIds: string[];
    playheadFrame?: number;
  }): Promise<{ ok: boolean; updatedCount: number; message: string }> {
    const macro = await this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        return db.table("macros").get(input.macroId);
      } finally {
        await db.close();
      }
    });
    if (!macro) {
      return { ok: false, updatedCount: 0, message: "找不到该用户宏" };
    }

    const playhead = Math.max(0, Math.round(input.playheadFrame ?? 0));
    let totalUpdates = 0;
    // Execute all steps in a single project.update so Cmd+Z undoes the entire macro atomically
    await this.mutateProject((draft: MemoryProjectModel) => {
      totalUpdates = 0;
      for (const step of macro.steps) {
        totalUpdates += applyStepToDraft(
          draft,
          input.timelineId,
          input.itemIds,
          step,
          playhead,
        );
      }
    });

    await this.recordUsageInternal(`macro:${macro.id}`);
    if (totalUpdates === 0) {
      return {
        ok: false,
        updatedCount: 0,
        message: `宏「${macro.name}」没有可应用的片段（请检查选中项）`,
      };
    }
    return {
      ok: true,
      updatedCount: totalUpdates,
      message: `已执行宏「${macro.name}」（${macro.steps.length} 步原子生效，支持 ⌘Z 一次撤销）`,
    };
  }

  private recordUsageInternal(key: string): Promise<void> {
    return this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        const prev = db.table("usage").get(key);
        await db.table("usage").put(key, {
          key,
          count: (prev?.count ?? 0) + 1,
          lastUsedAt: Date.now(),
        });
      } finally {
        await db.close();
      }
    });
  }

  @Remote async recordUsage(input: { key: string }): Promise<{ ok: boolean }> {
    await this.recordUsageInternal(input.key);
    return { ok: true };
  }

  @Remote async exportBundle(): Promise<{ json: string }> {
    const state = await this.readStateObject();
    const bundle: ExportBundle = {
      format: "chatcut.quick-actions.bundle/v1",
      exportedAt: new Date().toISOString(),
      config: state.config,
      macros: state.macros,
      presets: state.presets,
    };
    return { json: JSON.stringify(bundle, null, 2) };
  }

  @Remote async importBundle(input: { json: string }): Promise<{
    macrosCount: number;
    presetsCount: number;
  }> {
    const raw = JSON.parse(input.json) as unknown;
    const bundle = exportBundleSchema.parse(raw);
    return this.withStorageLock(async () => {
      const db = await this.host.storageDomain.open(spec);
      try {
        const existingConfig = db.table("config").get("default");
        const normalizedConfig = {
          ...bundle.config,
          launcherShortcut:
            bundle.config.launcherShortcut ??
            existingConfig?.launcherShortcut ??
            DEFAULT_CONFIG.launcherShortcut,
        };
        await db.table("config").put("default", normalizedConfig);
        for (const macro of bundle.macros) {
          await db.table("macros").put(macro.id, macro);
        }
        for (const preset of bundle.presets) {
          await db.table("presets").put(preset.id, preset);
        }
        return {
          macrosCount: bundle.macros.length,
          presetsCount: bundle.presets.length,
        };
      } finally {
        await db.close();
      }
    });
  }

  @Remote async captureFrame(input: { frame: number }): Promise<{
    frame: number;
    mimeType: string;
    base64Png: string;
  }> {
    if (!this.capture) {
      throw new Error("当前宿主环境不支持画面捕获");
    }
    const frame = Math.max(0, Math.round(Number(input.frame) || 0));
    const snapshot = await this.project.read();
    const frames = await this.capture.readFrames({
      model: snapshot.project,
      frames: [frame],
    });
    const first = frames[0];
    if (!first) throw new Error("未能捕获指定帧画面");
    return {
      frame: first.frame,
      mimeType: first.mimeType || "image/png",
      base64Png: Buffer.from(first.data).toString("base64"),
    };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(QuickActions);
}
