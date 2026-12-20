import { randomUUID } from "node:crypto";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { PluginHostContext } from "@chatcut/plugin";
import {
  CUT_DYNAMIC_POSITION_FIELD,
  canFollowItemAtFrame,
  formatCutReviewNote,
  hasStaticCutPositionNote,
  itemMarkerFrameToTimelineFrame,
  normalizeFps,
  readCutReviewMarker,
  rewriteCutReviewNoteContent,
  rewriteReviewNoteStatus,
  sanitizeTag,
  timelineFrameToItemMarkerFrame,
  type ReviewMarkerItem,
} from "./review-shared";

export const inject = ["project", "typert"];

type DraftMarker = {
  id: string;
  name: string | null;
  note: string | null;
  color: string;
  startFrame: number;
  durationFrames: number;
  target:
    | { kind: "timeline" }
    | { kind: "item"; itemId: string }
    | { kind: "asset"; assetId: string }
    | { kind: "track"; trackId: string };
};

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function assertText(value: unknown): string {
  if (typeof value !== "string") throw new Error("批注内容必须是文字");
  const text = value.trim();
  if (!text) throw new Error("批注内容不能为空");
  if (text.length > 1000) throw new Error("批注内容过长（最多 1000 字）");
  return text;
}

function assertFrame(value: unknown, label: string): number {
  const frame = Number(value);
  if (!Number.isFinite(frame) || frame < 0) {
    throw new Error(`${label}无效`);
  }
  return Math.max(0, Math.round(frame));
}

function timelineOf(draft: any, timelineId: unknown) {
  const id = String(timelineId ?? "");
  if (!id) throw new Error("当前没有打开时间线");
  const timeline = draft.timelines?.[id];
  if (!timeline) throw new Error("时间线不存在");
  return timeline as {
    id: string;
    name?: string;
    markers?: DraftMarker[];
    items?: Record<string, ReviewMarkerItem & { assetId?: string }>;
    videoTracks?: { items?: string[] }[];
  };
}

function itemLabelOf(draft: any, item: any, itemId: string): string {
  const asset = item?.assetId ? draft.assets?.[item.assetId] : undefined;
  const assetName = asset?.name ?? asset?.filename;
  if (typeof assetName === "string" && assetName.trim()) {
    return assetName.trim();
  }
  return item?.type ? String(item.type) : itemId;
}

export class CutReviewService extends TypertRemoteService {
  static inject = ["project", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;

  constructor(host: Context) {
    super(host, "cutReview");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("CutReview requires project access");
    this.project = hostCtx.project;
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

  @Remote async create(input: {
    timelineId: string;
    frame: number;
    durationFrames?: number;
    text: string;
    anchor: "item" | "timeline";
    itemId?: string | null;
    pin?: { x: number; y: number } | null;
    box?: { x: number; y: number; w: number; h: number } | null;
    arrow?: { x1: number; y1: number; x2: number; y2: number } | null;
    category?: string | null;
  }): Promise<{
    timelineId: string;
    markerId: string;
    anchorKind: "item" | "timeline";
    startFrame: number;
    durationFrames: number;
    hasPin: boolean;
    hasBox: boolean;
    hasArrow: boolean;
  }> {
    const text = assertText(input.text);
    const frame = assertFrame(input.frame, "播放头帧位置");
    const durationFrames = Number.isFinite(Number(input.durationFrames))
      ? Math.max(0, Math.round(Number(input.durationFrames)))
      : 0;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const pin =
      input.pin &&
      Number.isFinite(Number(input.pin.x)) &&
      Number.isFinite(Number(input.pin.y))
        ? {
            x: clamp(Number(input.pin.x)),
            y: clamp(Number(input.pin.y)),
          }
        : null;
    const box =
      input.box &&
      [input.box.x, input.box.y, input.box.w, input.box.h].every((value) =>
        Number.isFinite(Number(value)),
      )
        ? {
            x: clamp(Number(input.box.x)),
            y: clamp(Number(input.box.y)),
            w: clamp(Number(input.box.w)),
            h: clamp(Number(input.box.h)),
          }
        : null;
    const arrow =
      input.arrow &&
      [input.arrow.x1, input.arrow.y1, input.arrow.x2, input.arrow.y2].every(
        (value) => Number.isFinite(Number(value)),
      )
        ? {
            x1: clamp(Number(input.arrow.x1)),
            y1: clamp(Number(input.arrow.y1)),
            x2: clamp(Number(input.arrow.x2)),
            y2: clamp(Number(input.arrow.y2)),
          }
        : null;
    const category = sanitizeTag(input.category);
    return this.mutate((draft) => {
      const timeline = timelineOf(draft, input.timelineId);
      const fps = normalizeFps(draft.frameRate);
      let target: DraftMarker["target"] = { kind: "timeline" };
      let startFrame = frame;
      let anchorKind: "item" | "timeline" = "timeline";
      let itemLabel: string | null = null;
      let resolvedItemId: string | null = null;

      if (input.anchor === "item") {
        const itemId = input.itemId ?? null;
        if (itemId) {
          const item = timeline.items?.[itemId];
          if (!item) throw new Error("所选片段不存在");
          if (canFollowItemAtFrame(item, frame, fps)) {
            const itemFrame = timelineFrameToItemMarkerFrame(item, frame, fps);
            if (Number.isFinite(itemFrame) && itemFrame >= 0) {
              target = { kind: "item", itemId };
              startFrame = itemFrame;
              anchorKind = "item";
              resolvedItemId = itemId;
              itemLabel = itemLabelOf(draft, item, itemId);
            }
          }
        }
      }

      const marker: DraftMarker = {
        id: `cut-review:${randomUUID()}`,
        name: "成片审阅",
        note: formatCutReviewNote({
          resolved: false,
          timelineId: timeline.id,
          timelineName: timeline.name || "未命名时间线",
          fps,
          timelineFrame: frame,
          durationFrames,
          anchor: anchorKind,
          itemId: resolvedItemId,
          itemLabel,
          pin: box || arrow ? null : pin,
          box: arrow ? null : box,
          arrow,
          category,
          text,
        }),
        color: "red",
        startFrame,
        durationFrames,
        target,
      };
      timeline.markers = [...cloneJson(timeline.markers ?? []), marker];
      return {
        timelineId: timeline.id,
        markerId: marker.id,
        anchorKind,
        startFrame,
        durationFrames,
        hasPin: Boolean(pin && !box && !arrow),
        hasBox: Boolean(box && !arrow),
        hasArrow: Boolean(arrow),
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
      if (index < 0) throw new Error("批注不存在（可能已被删除）");
      const current = markers[index]!;
      if (!readCutReviewMarker(current)) {
        throw new Error("该标记不是成片审阅批注");
      }
      const nextDuration =
        input.durationFrames !== undefined && Number.isFinite(Number(input.durationFrames))
          ? Math.max(0, Math.round(Number(input.durationFrames)))
          : Math.max(0, Math.round(Number(current.durationFrames) || 0));
      let timelineFrame = Number(current.startFrame) || 0;
      if (current.target.kind === "item") {
        const item = timeline.items?.[current.target.itemId];
        if (item) {
          timelineFrame = itemMarkerFrameToTimelineFrame(item, timelineFrame, fps);
        }
      }
      const note = rewriteCutReviewNoteContent(current.note, {
        text,
        category,
        durationFrames: nextDuration,
        fps,
        timelineFrame,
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
    items: {
      startFrame: number;
      durationFrames: number;
      text: string;
      category?: string | null;
    }[];
  }): Promise<{
    timelineId: string;
    added: number;
    markerIds: string[];
  }> {
    const rawItems = Array.isArray(input.items) ? input.items.slice(0, 200) : [];
    if (rawItems.length === 0) throw new Error("没有可导入的审阅意见");
    return this.mutate((draft) => {
      const timeline = timelineOf(draft, input.timelineId);
      const fps = normalizeFps(draft.frameRate);
      const nextMarkers = cloneJson(timeline.markers ?? []);
      const markerIds: string[] = [];
      for (const entry of rawItems) {
        const trimmed = typeof entry.text === "string" ? entry.text.trim() : "";
        if (!trimmed) continue;
        const text = trimmed.slice(0, 1000);
        const startFrame = Math.max(0, Math.round(Number(entry.startFrame) || 0));
        const durationFrames = Math.max(0, Math.round(Number(entry.durationFrames) || 0));
        const category = sanitizeTag(entry.category);
        const id = `cut-review:${randomUUID()}`;
        nextMarkers.push({
          id,
          name: "成片审阅",
          note: formatCutReviewNote({
            resolved: false,
            timelineId: timeline.id,
            timelineName: timeline.name || "未命名时间线",
            fps,
            timelineFrame: startFrame,
            durationFrames,
            anchor: "timeline",
            category,
            text,
          }),
          color: "red",
          startFrame,
          durationFrames,
          target: { kind: "timeline" },
        });
        markerIds.push(id);
      }
      if (markerIds.length === 0) throw new Error("没有有效的审阅意见可导入");
      timeline.markers = nextMarkers;
      return {
        timelineId: timeline.id,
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
      if (index < 0) throw new Error("批注不存在（可能已被删除）");
      const current = markers[index]!;
      const view = readCutReviewMarker(current);
      if (!view) throw new Error("该标记不是成片审阅批注");
      const resolved = Boolean(input.resolved);
      const note = rewriteReviewNoteStatus(current.note, resolved, view.text);
      const color = resolved ? "green" : "red";
      markers[index] = {
        ...current,
        name: current.name ?? "成片审阅",
        note,
        color,
      };
      timeline.markers = markers;
      return { markerId: current.id, resolved, note, color };
    });
  }

  @Remote async moveToFrame(input: {
    timelineId: string;
    markerId: string;
    frame: number;
  }): Promise<{ markerId: string; startFrame: number; timelineFrame: number }> {
    const frame = assertFrame(input.frame, "播放头帧位置");
    return this.mutate((draft) => {
      const timeline = timelineOf(draft, input.timelineId);
      const markers = cloneJson(timeline.markers ?? []);
      const index = markers.findIndex((marker) => marker.id === input.markerId);
      if (index < 0) throw new Error("批注不存在（可能已被删除）");
      const current = markers[index]!;
      const view = readCutReviewMarker(current);
      if (!view) throw new Error("该标记不是成片审阅批注");
      const fps = normalizeFps(draft.frameRate);

      let startFrame = frame;
      let timelineFrame = frame;
      if (current.target.kind === "item") {
        const item = timeline.items?.[current.target.itemId];
        if (!item) throw new Error("批注所属片段不存在");
        if (!canFollowItemAtFrame(item, frame, fps)) {
          throw new Error(
            "请把播放头移到批注所属片段范围内（带变速曲线或倒放的片段暂不支持移动）",
          );
        }
        startFrame = timelineFrameToItemMarkerFrame(item, frame, fps);
        timelineFrame = itemMarkerFrameToTimelineFrame(item, startFrame, fps);
      } else if (current.target.kind !== "timeline") {
        throw new Error("该批注锚定类型不支持移动");
      }
      markers[index] = { ...current, startFrame } as DraftMarker;
      timeline.markers = markers;
      return { markerId: current.id, startFrame, timelineFrame };
    });
  }

  /** One-time migration: strip stale numeric timeline frames from older v0.4 notes. */
  @Remote async refreshNotes(input: {
    timelineId: string;
  }): Promise<{ updated: number }> {
    return this.mutate((draft) => {
      const timeline = timelineOf(draft, input.timelineId);
      const markers = cloneJson(timeline.markers ?? []);
      let updated = 0;
      for (let index = 0; index < markers.length; index += 1) {
        const marker = markers[index]!;
        if (!hasStaticCutPositionNote(marker.note)) continue;
        const note = (marker.note ?? "").replace(
          /位置=时间线帧\d+\s*\([^｜]*\)/,
          CUT_DYNAMIC_POSITION_FIELD,
        );
        if (note !== marker.note) {
          markers[index] = { ...marker, note };
          updated += 1;
        }
      }
      if (updated > 0) timeline.markers = markers;
      return { updated };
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
      if (!found) throw new Error("批注不存在（可能已被删除）");
      if (!readCutReviewMarker(found)) throw new Error("该标记不是成片审阅批注");
      timeline.markers = markers.filter(
        (marker) => marker.id !== input.markerId,
      );
      return { markerId: input.markerId };
    });
  }

  @Remote async clearResolved(input: {
    timelineId: string;
  }): Promise<{ deleted: number }> {
    return this.mutate((draft) => {
      const timeline = timelineOf(draft, input.timelineId);
      const markers = cloneJson(timeline.markers ?? []);
      const kept = markers.filter((marker) => {
        const parsed = readCutReviewMarker(marker);
        return !(parsed && parsed.resolved === true);
      });
      const deleted = markers.length - kept.length;
      if (deleted > 0) timeline.markers = kept;
      return { deleted };
    });
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(CutReviewService);
}
