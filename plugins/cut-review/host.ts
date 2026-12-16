import { randomUUID } from "node:crypto";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { PluginHostContext } from "@chatcut/plugin";
import {
  REVIEW_CATEGORY_LABEL,
  canFollowItemAtFrame,
  formatReviewNote,
  itemMarkerFrameToTimelineFrame,
  normalizeFps,
  readCutReviewMarker,
  reviewMarkerOpenColor,
  reviewMarkerResolvedColor,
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
    markers?: DraftMarker[];
    items?: Record<string, ReviewMarkerItem>;
    videoTracks?: { items?: string[] }[];
  };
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
    text: string;
    anchor: "item" | "timeline";
    itemId?: string | null;
    pin?: { x: number; y: number } | null;
  }): Promise<{
    timelineId: string;
    markerId: string;
    anchorKind: "item" | "timeline";
    startFrame: number;
    hasPin: boolean;
  }> {
    const text = assertText(input.text);
    const frame = assertFrame(input.frame, "播放头帧位置");
    const pin =
      input.pin &&
      Number.isFinite(Number(input.pin.x)) &&
      Number.isFinite(Number(input.pin.y))
        ? {
            x: Math.max(0, Math.min(1, Number(input.pin.x))),
            y: Math.max(0, Math.min(1, Number(input.pin.y))),
          }
        : null;
    return this.mutate((draft) => {
      const timeline = timelineOf(draft, input.timelineId);
      const fps = normalizeFps(draft.frameRate);
      let target: DraftMarker["target"] = { kind: "timeline" };
      let startFrame = frame;
      let anchorKind: "item" | "timeline" = "timeline";

      if (input.anchor === "item") {
        const itemId = input.itemId ?? null;
        if (itemId) {
          const item = timeline.items?.[itemId];
          if (!item) throw new Error("所选片段不存在");
          if (canFollowItemAtFrame(item, frame)) {
            const itemFrame = timelineFrameToItemMarkerFrame(item, frame, fps);
            if (Number.isFinite(itemFrame) && itemFrame >= 0) {
              target = { kind: "item", itemId };
              startFrame = itemFrame;
              anchorKind = "item";
            }
          }
        }
      }

      const marker: DraftMarker = {
        id: `cut-review:${randomUUID()}`,
        name: REVIEW_CATEGORY_LABEL.cut,
        note: formatReviewNote("cut", false, text, pin),
        color: reviewMarkerOpenColor("cut"),
        startFrame,
        durationFrames: 0,
        target,
      };
      timeline.markers = [...cloneJson(timeline.markers ?? []), marker];
      return {
        timelineId: timeline.id,
        markerId: marker.id,
        anchorKind,
        startFrame,
        hasPin: Boolean(pin),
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
      const note = formatReviewNote("cut", resolved, view.text, view.pin);
      const color = resolved
        ? reviewMarkerResolvedColor()
        : reviewMarkerOpenColor("cut");
      markers[index] = {
        ...current,
        name: current.name ?? REVIEW_CATEGORY_LABEL.cut,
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
        if (!canFollowItemAtFrame(item, frame)) {
          throw new Error("请把播放头移到批注所属片段范围内（带变速曲线或倒放的片段暂不支持移动）");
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
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(CutReviewService);
}
