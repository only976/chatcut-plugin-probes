import { randomUUID } from "node:crypto";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { PluginHostContext } from "@chatcut/plugin";
import {
  formatAssetReviewNote,
  normalizeFps,
  readAssetReviewMarker,
  rewriteAssetReviewNoteContent,
  rewriteReviewNoteStatus,
  sanitizeTag,
  type ReviewMarkerLike,
} from "./review-shared";

export const inject = ["project", "assets", "typert"];

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function assertText(value: unknown): string {
  if (typeof value !== "string") throw new Error("审阅意见必须是文字");
  const text = value.trim();
  if (!text) throw new Error("审阅意见不能为空");
  if (text.length > 1000) throw new Error("审阅意见过长（最多 1000 字）");
  return text;
}

function assertFrame(value: unknown): number {
  const frame = Number(value);
  if (!Number.isFinite(frame) || frame < 0) {
    throw new Error("素材帧位置无效");
  }
  return Math.max(0, Math.round(frame));
}

function timelineOf(draft: any, timelineId: unknown) {
  const id = String(timelineId ?? "");
  if (!id) throw new Error("当前没有打开时间线");
  const timeline = draft.timelines?.[id];
  if (!timeline) throw new Error("时间线不存在");
  return timeline as { id: string; markers?: ReviewMarkerLike[] };
}

function assetFrames(asset: any, fps: number): number {
  const durationUs = Number(asset?.duration ?? 0);
  if (!Number.isFinite(durationUs) || durationUs <= 0) return 0;
  return Math.max(1, Math.floor((durationUs / 1_000_000) * fps));
}

export class AssetReviewService extends TypertRemoteService {
  static inject = ["project", "assets", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;

  constructor(host: Context) {
    super(host, "assetReview");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("AssetReview requires project access");
    if (!hostCtx.assets) throw new Error("AssetReview requires assets access");
    this.project = hostCtx.project;
    this.assets = hostCtx.assets;
  }

  private async mutate<T>(recipe: (draft: any) => T): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const snapshot = await this.project.read();
      let result: T | undefined;
      try {
        await this.project.update(
          { expectedRevision: snapshot.revision },
          (draft: any) => {
            result = recipe(draft);
          },
        );
        return result as T;
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        const name = (error as { name?: string } | null)?.name;
        if (
          (code === "project-conflict" || name === "PluginProjectConflictError") &&
          attempt < 3
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new Error("项目正在被其他操作修改，请重试");
  }

  @Remote async readThumbs(input: { assetIds: string[] }): Promise<{
    thumbs: { assetId: string; base64Png?: string; error?: string }[];
  }> {
    const ids = [...new Set(input.assetIds ?? [])].slice(0, 48);
    const thumbs: { assetId: string; base64Png?: string; error?: string }[] =
      [];
    for (const assetId of ids) {
      try {
        const frames = await this.assets.readFrames({
          assetId,
          timestamps: [0],
        });
        const first = frames[0];
        if (!first) throw new Error("没有画面帧");
        thumbs.push({
          assetId,
          base64Png: Buffer.from(first.data).toString("base64"),
        });
      } catch (err) {
        thumbs.push({
          assetId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return { thumbs };
  }

  @Remote async add(input: {
    timelineId: string;
    assetId: string;
    frame: number;
    durationFrames?: number;
    text: string;
    general?: boolean;
    pin?: { x: number; y: number } | null;
    box?: { x: number; y: number; w: number; h: number } | null;
    arrow?: { x1: number; y1: number; x2: number; y2: number } | null;
    category?: string | null;
  }): Promise<{
    timelineId: string;
    markerId: string;
    assetId: string;
    sourceFrame: number;
    durationFrames: number;
    general: boolean;
  }> {
    const text = assertText(input.text);
    const assetId = String(input.assetId ?? "");
    if (!assetId) throw new Error("未选择素材");
    const general = Boolean(input.general);
    const category = sanitizeTag(input.category);
    const requestedFrame = general ? 0 : assertFrame(input.frame);
    const durationFrames =
      !general && Number.isFinite(Number(input.durationFrames))
        ? Math.max(0, Math.round(Number(input.durationFrames)))
        : 0;
    const pin =
      !general &&
      input.pin &&
      Number.isFinite(Number(input.pin.x)) &&
      Number.isFinite(Number(input.pin.y))
        ? {
            x: clamp01(Number(input.pin.x)),
            y: clamp01(Number(input.pin.y)),
          }
        : null;
    const box =
      !general &&
      input.box &&
      [input.box.x, input.box.y, input.box.w, input.box.h].every((value) =>
        Number.isFinite(Number(value)),
      )
        ? {
            x: clamp01(Number(input.box.x)),
            y: clamp01(Number(input.box.y)),
            w: clamp01(Number(input.box.w)),
            h: clamp01(Number(input.box.h)),
          }
        : null;
    const arrow =
      !general &&
      input.arrow &&
      [input.arrow.x1, input.arrow.y1, input.arrow.x2, input.arrow.y2].every(
        (value) => Number.isFinite(Number(value)),
      )
        ? {
            x1: clamp01(Number(input.arrow.x1)),
            y1: clamp01(Number(input.arrow.y1)),
            x2: clamp01(Number(input.arrow.x2)),
            y2: clamp01(Number(input.arrow.y2)),
          }
        : null;
    return this.mutate((draft) => {
      const asset = draft.assets?.[assetId];
      if (!asset) throw new Error("素材不存在（可能已被删除）");
      const timeline = timelineOf(draft, input.timelineId);
      const fps = normalizeFps(draft.frameRate);
      const maxFrames = assetFrames(asset, fps);
      const sourceFrame = general
        ? 0
        : maxFrames > 0
          ? Math.min(requestedFrame, maxFrames - 1)
          : 0;
      const marker: ReviewMarkerLike = {
        id: `asset-review:${assetId}:${general ? "g" : `f${sourceFrame}`}:${randomUUID()}`,
        name: "素材审阅",
        note: formatAssetReviewNote(false, sourceFrame, fps, text, {
          general,
          pin: box || arrow ? null : pin,
          box: arrow ? null : box,
          arrow,
          durationFrames,
          assetId,
          assetName:
            typeof asset.name === "string" && asset.name.trim()
              ? asset.name.trim()
              : typeof asset.filename === "string" && asset.filename.trim()
                ? asset.filename.trim()
                : assetId,
          category,
        }),
        color: "yellow",
        startFrame: sourceFrame,
        durationFrames,
        target: { kind: "asset", assetId },
      };
      timeline.markers = [...cloneJson(timeline.markers ?? []), marker];
      return {
        timelineId: timeline.id,
        markerId: marker.id,
        assetId,
        sourceFrame,
        durationFrames,
        general,
      };
    });
  }

  @Remote async updateNote(input: {
    timelineId: string;
    markerId: string;
    text: string;
    category?: string | null;
    durationFrames?: number;
  }): Promise<{
    markerId: string;
    text: string;
    category: string | null;
    durationFrames: number;
    note: string;
  }> {
    const text = assertText(input.text);
    const category = sanitizeTag(input.category);
    return this.mutate((draft) => {
      const timeline = timelineOf(draft, input.timelineId);
      const fps = normalizeFps(draft.frameRate);
      const markers = cloneJson(timeline.markers ?? []);
      const index = markers.findIndex((marker) => marker.id === input.markerId);
      if (index < 0) throw new Error("审阅意见不存在（可能已被删除）");
      const current = markers[index]!;
      const view = readAssetReviewMarker(current);
      if (!view) throw new Error("该标记不是素材审阅意见");
      const nextDuration =
        !view.general &&
        input.durationFrames !== undefined &&
        Number.isFinite(Number(input.durationFrames))
          ? Math.max(0, Math.round(Number(input.durationFrames)))
          : view.durationFrames;
      const note = rewriteAssetReviewNoteContent(current.note, {
        text,
        category,
        durationFrames: nextDuration,
        fps,
        sourceFrame: view.sourceFrame,
      });
      markers[index] = {
        ...current,
        durationFrames: nextDuration,
        note,
      };
      timeline.markers = markers;
      return {
        markerId: current.id,
        text,
        category,
        durationFrames: nextDuration,
        note,
      };
    });
  }

  @Remote async batchImport(input: {
    timelineId: string;
    assetId: string;
    items: {
      startFrame: number;
      durationFrames: number;
      text: string;
      category?: string | null;
    }[];
  }): Promise<{
    timelineId: string;
    assetId: string;
    added: number;
    markerIds: string[];
  }> {
    const assetId = String(input.assetId ?? "");
    if (!assetId) throw new Error("未选择素材");
    const rawItems = Array.isArray(input.items) ? input.items.slice(0, 200) : [];
    if (rawItems.length === 0) throw new Error("没有可导入的审阅意见");
    return this.mutate((draft) => {
      const asset = draft.assets?.[assetId];
      if (!asset) throw new Error("素材不存在（可能已被删除）");
      const timeline = timelineOf(draft, input.timelineId);
      const fps = normalizeFps(draft.frameRate);
      const maxFrames = assetFrames(asset, fps);
      const assetName =
        typeof asset.name === "string" && asset.name.trim()
          ? asset.name.trim()
          : typeof asset.filename === "string" && asset.filename.trim()
            ? asset.filename.trim()
            : assetId;
      const nextMarkers = cloneJson(timeline.markers ?? []);
      const markerIds: string[] = [];
      for (const entry of rawItems) {
        const trimmed = typeof entry.text === "string" ? entry.text.trim() : "";
        if (!trimmed) continue;
        const text = trimmed.slice(0, 1000);
        const requested = Math.max(0, Math.round(Number(entry.startFrame) || 0));
        const sourceFrame = maxFrames > 0 ? Math.min(requested, maxFrames - 1) : 0;
        const durationFrames = Math.max(0, Math.round(Number(entry.durationFrames) || 0));
        const category = sanitizeTag(entry.category);
        const id = `asset-review:${assetId}:f${sourceFrame}:${randomUUID()}`;
        nextMarkers.push({
          id,
          name: "素材审阅",
          note: formatAssetReviewNote(false, sourceFrame, fps, text, {
            general: false,
            durationFrames,
            assetId,
            assetName,
            category,
          }),
          color: "yellow",
          startFrame: sourceFrame,
          durationFrames,
          target: { kind: "asset", assetId },
        });
        markerIds.push(id);
      }
      if (markerIds.length === 0) throw new Error("没有有效的审阅意见可导入");
      timeline.markers = nextMarkers;
      return {
        timelineId: timeline.id,
        assetId,
        added: markerIds.length,
        markerIds,
      };
    });
  }

  @Remote async setResolved(input: {
    timelineId: string;
    markerId: string;
    resolved: boolean;
  }): Promise<{
    markerId: string;
    resolved: boolean;
    note: string;
    color: string;
  }> {
    return this.mutate((draft) => {
      const timeline = timelineOf(draft, input.timelineId);
      const markers = cloneJson(timeline.markers ?? []);
      const index = markers.findIndex((marker) => marker.id === input.markerId);
      if (index < 0) throw new Error("审阅意见不存在（可能已被删除）");
      const current = markers[index]!;
      const view = readAssetReviewMarker(current);
      if (!view) throw new Error("该标记不是素材审阅意见");
      const resolved = Boolean(input.resolved);
      const note = rewriteReviewNoteStatus(current.note, resolved, view.text);
      const color = resolved ? "green" : "yellow";
      markers[index] = {
        ...current,
        name: current.name ?? "素材审阅",
        note,
        color,
      };
      timeline.markers = markers;
      return { markerId: current.id, resolved, note, color };
    });
  }

  @Remote async deleteNote(input: {
    timelineId: string;
    markerId: string;
  }): Promise<{ markerId: string }> {
    return this.mutate((draft) => {
      const timeline = timelineOf(draft, input.timelineId);
      const markers = cloneJson(timeline.markers ?? []);
      const found = markers.find((marker) => marker.id === input.markerId);
      if (!found) throw new Error("审阅意见不存在（可能已被删除）");
      if (!readAssetReviewMarker(found)) throw new Error("该标记不是素材审阅意见");
      timeline.markers = markers.filter(
        (marker) => marker.id !== input.markerId,
      );
      return { markerId: input.markerId };
    });
  }

  @Remote async clearResolved(input: {
    assetId: string;
  }): Promise<{ deleted: number }> {
    const assetId = String(input.assetId ?? "").trim();
    if (!assetId) throw new Error("缺少素材 ID");
    return this.mutate((draft) => {
      let deleted = 0;
      const timelines = Object.values(draft.timelines ?? {}) as {
        id: string;
        markers?: ReviewMarkerLike[];
      }[];
      for (const timeline of timelines) {
        const markers = cloneJson(timeline.markers ?? []);
        const kept = markers.filter((marker) => {
          const parsed = readAssetReviewMarker(marker);
          return !(parsed && parsed.assetId === assetId && parsed.resolved === true);
        });
        const diff = markers.length - kept.length;
        if (diff > 0) {
          timeline.markers = kept;
          deleted += diff;
        }
      }
      return { deleted };
    });
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(AssetReviewService);
}
