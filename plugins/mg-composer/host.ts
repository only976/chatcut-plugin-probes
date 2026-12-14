import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { MemoryProjectModel, PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["project", "assets", "storageDomain", "typert"];

const templateKindEnum = z.enum(["lower-third", "quote-card", "section-title"]);

const savedTemplateSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(40),
  templateId: templateKindEnum,
  title: z.string().max(120),
  subtitle: z.string().max(160),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  durationSec: z.number().min(1).max(20),
  createdAt: z.number(),
});

const templatesTableSchema = z.object({
  items: z.array(savedTemplateSchema).max(100),
});

const spec = defineDomain({
  name: "chatcut_mg_composer",
  version: 1,
  tables: { library: domainTable(templatesTableSchema) },
});

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildTemplateHtml(input: {
  templateId: "lower-third" | "quote-card" | "section-title";
  title: string;
  subtitle: string;
  accentColor: string;
  durationSec: number;
}): string {
  const title = escapeHtml(input.title || "标题文案");
  const subtitle = escapeHtml(input.subtitle || "副标题说明");
  const accent = /^#[0-9a-fA-F]{6}$/.test(input.accentColor)
    ? input.accentColor
    : "#f59e0b";
  const dur = Math.max(1, Math.min(20, input.durationSec));

  const bodyByTemplate =
    input.templateId === "lower-third"
      ? `<div id="card" style="position:absolute;left:96px;bottom:110px;display:flex;align-items:stretch;gap:18px;padding:20px 28px;border-radius:16px;background:rgba(15,23,42,0.88);border:1px solid rgba(255,255,255,0.16);box-shadow:0 20px 50px rgba(0,0,0,0.45);backdrop-filter:blur(12px);">
          <div style="width:8px;border-radius:999px;background:${accent};"></div>
          <div style="display:flex;flex-direction:column;justify-content:center;gap:6px;">
            <div style="font-size:44px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;">${title}</div>
            <div style="font-size:24px;font-weight:500;color:rgba(226,232,240,0.85);">${subtitle}</div>
          </div>
        </div>`
      : input.templateId === "quote-card"
        ? `<div id="card" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:120px;">
            <div style="max-width:1180px;padding:56px 68px;border-radius:28px;background:rgba(15,23,42,0.86);border:2px solid ${accent};box-shadow:0 28px 80px rgba(0,0,0,0.5);">
              <div style="font-size:56px;line-height:1.25;font-weight:700;color:#ffffff;">“${title}”</div>
              <div style="margin-top:24px;font-size:28px;font-weight:500;color:${accent};">— ${subtitle}</div>
            </div>
          </div>`
        : `<div id="card" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:18px;">
            <div style="padding:8px 20px;border-radius:999px;background:${accent};color:#111827;font-size:22px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">${subtitle}</div>
            <div style="font-size:84px;font-weight:800;color:#ffffff;text-shadow:0 12px 36px rgba(0,0,0,0.6);">${title}</div>
          </div>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Inter", sans-serif; }
</style>
</head>
<body>
<div id="stage" style="position:relative;width:1920px;height:1080px;overflow:hidden;"></div>
<script type="module">
  const markup = ${JSON.stringify(bodyByTemplate)};
  export default function mount({ root }) {
    root.innerHTML = markup;
    const card = root.querySelector("#card");
    return {
      render({ timeSeconds }) {
        const t = typeof timeSeconds === "number" ? timeSeconds : 0;
        const enter = Math.min(1, Math.max(0, t / 0.45));
        const exit = Math.min(1, Math.max(0, (${dur} - t) / 0.35));
        const ease = 1 - Math.pow(1 - Math.min(enter, exit), 3);
        if (card) {
          card.style.opacity = String(ease);
          card.style.transform =
            "translateY(" +
            ((1 - ease) * 28).toFixed(2) +
            "px) scale(" +
            (0.96 + ease * 0.04).toFixed(4) +
            ")";
        }
      },
      dispose() {
        root.innerHTML = "";
      },
    };
  }
</script>
</body>
</html>`;
}

export class MgComposer extends TypertRemoteService {
  static inject = ["project", "assets", "storageDomain", "typert"];
  private readonly project: NonNullable<PluginHostContext["project"]>;
  private readonly assets: NonNullable<PluginHostContext["assets"]>;

  constructor(private host: Context) {
    super(host, "mgComposer");
    const hostCtx = host as PluginHostContext;
    if (!hostCtx.project) throw new Error("MgComposer requires project access");
    if (!hostCtx.assets) throw new Error("MgComposer requires assets access");
    this.project = hostCtx.project;
    this.assets = hostCtx.assets;
  }

  private async readLibrary() {
    const db = await this.host.storageDomain.open(spec);
    try {
      return db.table("library").get("templates")?.items ?? [];
    } finally {
      await db.close();
    }
  }

  private async writeLibrary(items: z.infer<typeof savedTemplateSchema>[]) {
    const parsed = templatesTableSchema.parse({ items });
    const db = await this.host.storageDomain.open(spec);
    try {
      await db.table("library").put("templates", parsed);
      return parsed.items;
    } finally {
      await db.close();
    }
  }

  private async createMgAsset(input: {
    templateId: "lower-third" | "quote-card" | "section-title";
    title: string;
    subtitle: string;
    accentColor: string;
    durationSec: number;
    label?: string;
  }): Promise<{ assetId: string; name: string; durationSec: number }> {
    const durationSec = Math.max(1, Math.min(20, input.durationSec));
    const html = buildTemplateHtml({ ...input, durationSec });
    const rawLabel = (input.label || input.title || input.templateId)
      .trim()
      .slice(0, 24)
      .replace(/[^\w\u4e00-\u9fa5-]+/g, "-");
    const name = `MG-${rawLabel || input.templateId}`;
    const filePath = join(tmpdir(), `chatcut-mg-${randomUUID()}.html`);
    await writeFile(filePath, html, "utf8");
    const { assetId } = await this.assets.import({
      source: { type: "file", path: filePath },
      type: "motion-graphic",
      name,
      width: 1920,
      height: 1080,
      duration: durationSec,
    });
    return { assetId, name, durationSec };
  }

  private async insertAssetIntoTimeline(input: {
    timelineId: string;
    assetId: string;
    frame: number;
    durationSec: number;
  }): Promise<{ itemId: string }> {
    const snapshot = await this.project.read();
    const fps = Math.max(1, Number(snapshot.project.frameRate) || 30);
    const durationFrames = Math.max(
      1,
      Math.round(Math.max(1, input.durationSec) * fps),
    );
    const startFrame = Math.max(0, Math.round(input.frame));
    const itemId = randomUUID();

    await this.project.update(
      { expectedRevision: snapshot.revision },
      (draft: MemoryProjectModel) => {
        const timeline = draft.timelines[input.timelineId];
        if (!timeline) throw new Error("Timeline no longer exists");
        const asset = draft.assets[input.assetId];
        if (!asset || asset.type !== "motion-graphic") {
          throw new Error("Motion graphic asset not found");
        }
        let targetTrack = timeline.videoTracks.find((t) => !t.locked);
        if (!targetTrack) {
          targetTrack = {
            id: randomUUID(),
            type: "video",
            name: "MG",
            items: [],
            locked: false,
            muted: false,
            hidden: false,
          };
          timeline.videoTracks.push(targetTrack);
        }
        type MgItem = Extract<
          MemoryProjectModel["timelines"][string]["items"][string],
          { type: "motion-graphic" }
        >;
        const mgItem: MgItem = {
          id: itemId,
          type: "motion-graphic",
          assetId: input.assetId,
          startFrame: startFrame as MgItem["startFrame"],
          durationFrames: durationFrames as MgItem["durationFrames"],
          playbackRate: 1,
          attributeOverrides: null,
          propertyOverrides: null,
          keepAspectRatio: true,
          crop: { enabled: true, top: 0, right: 0, bottom: 0, left: 0 },
          composite: {
            enabled: true,
            opacity: 1,
            blendingMode: "normal",
            borderRadius: 0,
          },
          fadeInDurationFrames: 0 as MgItem["fadeInDurationFrames"],
          fadeOutDurationFrames: 0 as MgItem["fadeOutDurationFrames"],
          transform: {
            enabled: true,
            left: 0,
            top: 0,
            width: asset.width || 1920,
            height: asset.height || 1080,
            rotation: 0,
          },
        };
        timeline.items[itemId] = mgItem;
        targetTrack.items.push(itemId);
      },
    );

    return { itemId };
  }

  @Remote async listTemplates(): Promise<{
    templates: {
      id: string;
      name: string;
      templateId: "lower-third" | "quote-card" | "section-title";
      title: string;
      subtitle: string;
      accentColor: string;
      durationSec: number;
      createdAt: number;
    }[];
  }> {
    const items = await this.readLibrary();
    return {
      templates: [...items].sort((a, b) => b.createdAt - a.createdAt),
    };
  }

  @Remote async saveTemplate(input: {
    name: string;
    templateId: "lower-third" | "quote-card" | "section-title";
    title: string;
    subtitle: string;
    accentColor: string;
    durationSec: number;
  }): Promise<{
    savedId: string;
    templates: {
      id: string;
      name: string;
      templateId: "lower-third" | "quote-card" | "section-title";
      title: string;
      subtitle: string;
      accentColor: string;
      durationSec: number;
      createdAt: number;
    }[];
  }> {
    const entry = savedTemplateSchema.parse({
      id: randomUUID(),
      name: input.name.trim(),
      templateId: input.templateId,
      title: input.title,
      subtitle: input.subtitle,
      accentColor: /^#[0-9a-fA-F]{6}$/.test(input.accentColor)
        ? input.accentColor
        : "#f59e0b",
      durationSec: Math.max(1, Math.min(20, input.durationSec)),
      createdAt: Date.now(),
    });
    const prev = await this.readLibrary();
    const next = await this.writeLibrary([entry, ...prev].slice(0, 100));
    return {
      savedId: entry.id,
      templates: [...next].sort((a, b) => b.createdAt - a.createdAt),
    };
  }

  @Remote async updateTemplate(input: {
    id: string;
    name: string;
    templateId: "lower-third" | "quote-card" | "section-title";
    title: string;
    subtitle: string;
    accentColor: string;
    durationSec: number;
  }): Promise<{
    templates: {
      id: string;
      name: string;
      templateId: "lower-third" | "quote-card" | "section-title";
      title: string;
      subtitle: string;
      accentColor: string;
      durationSec: number;
      createdAt: number;
    }[];
  }> {
    const prev = await this.readLibrary();
    const existing = prev.find((item) => item.id === input.id);
    if (!existing) throw new Error("模板不存在或已被删除");
    const updated = savedTemplateSchema.parse({
      id: existing.id,
      name: input.name.trim(),
      templateId: input.templateId,
      title: input.title,
      subtitle: input.subtitle,
      accentColor: /^#[0-9a-fA-F]{6}$/.test(input.accentColor)
        ? input.accentColor
        : "#f59e0b",
      durationSec: Math.max(1, Math.min(20, input.durationSec)),
      createdAt: existing.createdAt,
    });
    const next = await this.writeLibrary(
      prev.map((item) => (item.id === input.id ? updated : item)),
    );
    return {
      templates: [...next].sort((a, b) => b.createdAt - a.createdAt),
    };
  }

  @Remote async deleteTemplate(input: { id: string }): Promise<{
    templates: {
      id: string;
      name: string;
      templateId: "lower-third" | "quote-card" | "section-title";
      title: string;
      subtitle: string;
      accentColor: string;
      durationSec: number;
      createdAt: number;
    }[];
  }> {
    const prev = await this.readLibrary();
    const next = await this.writeLibrary(
      prev.filter((item) => item.id !== input.id),
    );
    return {
      templates: [...next].sort((a, b) => b.createdAt - a.createdAt),
    };
  }

  @Remote async importTemplate(input: {
    templateId: "lower-third" | "quote-card" | "section-title";
    title: string;
    subtitle: string;
    accentColor: string;
    durationSec: number;
    label?: string;
  }): Promise<{ assetId: string; name: string }> {
    const created = await this.createMgAsset(input);
    return { assetId: created.assetId, name: created.name };
  }

  @Remote async insertAtPlayhead(input: {
    timelineId: string;
    assetId: string;
    frame: number;
    durationSec: number;
  }): Promise<{ itemId: string }> {
    return this.insertAssetIntoTimeline(input);
  }

  @Remote async applyToTimeline(input: {
    timelineId: string;
    frame: number;
    templateId: "lower-third" | "quote-card" | "section-title";
    title: string;
    subtitle: string;
    accentColor: string;
    durationSec: number;
    label?: string;
  }): Promise<{ assetId: string; itemId: string; name: string }> {
    const created = await this.createMgAsset(input);
    const { itemId } = await this.insertAssetIntoTimeline({
      timelineId: input.timelineId,
      assetId: created.assetId,
      frame: input.frame,
      durationSec: created.durationSec,
    });
    return { assetId: created.assetId, itemId, name: created.name };
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(MgComposer);
}
