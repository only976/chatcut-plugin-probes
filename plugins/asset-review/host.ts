import { randomUUID } from "node:crypto";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { PluginHostContext } from "@chatcut/plugin";
import {
  REVIEW_CATEGORY_LABEL,
  formatReviewNote,
  readAssetReviewMarker,
  reviewMarkerOpenColor,
  reviewMarkerResolvedColor,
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
  if (typeof value !== "string") throw new Error("审阅意见必须是文字");
  const text = value.trim();
  if (!text) throw new Error("审阅意见不能为空");
  if (text.length > 1000) throw new Error("审阅意见过长（最多 1000 字）");
  return text;
}

function timelineOf(draft: any, timelineId: unknown) {
  const id = String(timelineId ?? "");
  if (!id) throw new Error("当前没有打开时间线");
  const timeline = draft.timelines?.[id];
  if (!timeline) throw new Error("时间线不存在");
  return timeline as { id: string; markers?: DraftMarker[] };
}

export class AssetReviewService extends TypertRemoteService {
  static inject = ["project", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;

  constructor(host: Context) {
    super(host, "assetReview");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("AssetReview requires project access");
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

  @Remote async add(input: {
    timelineId: string;
    assetId: string;
    text: string;
  }): Promise<{
    timelineId: string;
    markerId: string;
    assetId: string;
    startFrame: number;
  }> {
    const text = assertText(input.text);
    const assetId = String(input.assetId ?? "");
    if (!assetId) throw new Error("未选择素材");
    return this.mutate((draft) => {
      const asset = draft.assets?.[assetId];
      if (!asset) throw new Error("素材不存在（可能已被删除）");
      const timeline = timelineOf(draft, input.timelineId);
      const marker: DraftMarker = {
        id: `asset-review:${assetId}:${randomUUID()}`,
        name: REVIEW_CATEGORY_LABEL.asset,
        note: formatReviewNote("asset", false, text),
        color: reviewMarkerOpenColor("asset"),
        startFrame: 0,
        durationFrames: 0,
        target: { kind: "asset", assetId },
      };
      timeline.markers = [...cloneJson(timeline.markers ?? []), marker];
      return {
        timelineId: timeline.id,
        markerId: marker.id,
        assetId,
        startFrame: 0,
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
      const note = formatReviewNote("asset", resolved, view.text);
      const color = resolved
        ? reviewMarkerResolvedColor()
        : reviewMarkerOpenColor("asset");
      markers[index] = {
        ...current,
        name: current.name ?? REVIEW_CATEGORY_LABEL.asset,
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
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(AssetReviewService);
}
