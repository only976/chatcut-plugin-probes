export type LicenseMetaInput = {
  provider?: string;
  title?: string;
  creator?: string;
  sourcePageUrl?: string;
  licenseId?: string;
  licenseName: string;
  licenseUrl?: string;
  attributionRequired: boolean;
  commercialUse: boolean;
  derivatives?: boolean;
  shareAlike?: boolean;
  attributionText?: string;
};

export type LicenseImportSummary = {
  assetId: string;
  title: string;
  provider: string;
  kind: string;
  creator: string;
  licenseId: string;
  licenseName: string;
  licenseUrl: string;
  sourcePageUrl: string;
  attributionRequired: boolean;
  commercialUse: boolean;
  derivatives: boolean;
  shareAlike: boolean;
  attributionText: string;
  onTimeline: boolean;
};

/**
 * Compact copyright tag embedded in imported asset filenames so `browse_assets`
 * exposes commercial/attribution status immediately without extra lookups.
 */
export function licenseBadgeTag(license: {
  commercialUse: boolean;
  attributionRequired: boolean;
  shareAlike?: boolean;
}): string {
  if (!license.commercialUse) {
    return license.attributionRequired ? "[非商用NC·需署名]" : "[非商用NC]";
  }
  if (license.attributionRequired) {
    return license.shareAlike ? "[可商用·需署名·SA]" : "[可商用·需署名]";
  }
  return "[可商用]";
}

/**
 * Maps asset license risk to ChatCut marker colors supported by `markerColorSchema`.
 */
export function licenseMarkerColor(license: {
  commercialUse: boolean;
  attributionRequired: boolean;
  shareAlike?: boolean;
}): "green" | "yellow" | "red" {
  if (!license.commercialUse) return "red";
  if (license.attributionRequired || license.shareAlike) return "yellow";
  return "green";
}

/**
 * Formats structured license & attribution metadata for a native asset-target marker (`manage_markers`).
 */
export function formatAssetLicenseNote(input: LicenseMetaInput): string {
  const badge = licenseBadgeTag(input);
  const licenseLabel =
    input.licenseName && input.licenseId && input.licenseName !== input.licenseId
      ? `${input.licenseName} (${input.licenseId})`
      : input.licenseName || input.licenseId || "未知协议";
  const attribution =
    input.attributionText?.trim() ||
    (input.attributionRequired
      ? `${input.title || "素材"} by ${input.creator || "原作者"} (${licenseLabel})`
      : "无需强制署名");
  const lines = [
    `【素材版权·${badge}】`,
    input.title ? `标题: ${input.title}` : "",
    `来源: ${input.provider || "未知"} | 作者: ${input.creator || "未知"}`,
    `协议: ${licenseLabel}`,
    `商用: ${input.commercialUse ? "允许" : "禁止（仅非商用）"} | 需署名: ${input.attributionRequired ? "是" : "否"} | 同方式共享(SA): ${input.shareAlike ? "是" : "否"}${input.derivatives !== undefined ? ` | 允许改编: ${input.derivatives ? "是" : "否"}` : ""}`,
    `推荐署名文案: ${attribution}`,
    input.sourcePageUrl ? `来源页: ${input.sourcePageUrl}` : "",
    input.licenseUrl ? `协议链接: ${input.licenseUrl}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

/**
 * Builds a structured handoff prompt for ChatCut AI (`ctx.sessions`) to inspect copyright risks
 * or assemble consolidated end-credits from imported third-party assets.
 */
export function buildLicenseAuditPrompt(
  mode: "audit" | "credits",
  items: LicenseImportSummary[],
): string {
  const timelineItems = items.filter((item) => item.onTimeline);
  const scoped = timelineItems.length > 0 ? timelineItems : items;
  const nonCommercialCount = scoped.filter((item) => !item.commercialUse).length;
  const attributionCount = scoped.filter((item) => item.attributionRequired).length;
  const shareAlikeCount = scoped.filter((item) => item.shareAlike).length;

  const lines = scoped.slice(0, 40).map((item, idx) => {
    const badge = licenseBadgeTag(item);
    const attr = item.attributionText.trim() || `${item.title} by ${item.creator || "未知"}`;
    const usage = item.onTimeline ? "已在时间线使用" : "仅在媒体库未上轨";
    return `${idx + 1}. [${usage}] assetId=${item.assetId} | ${item.title} | ${badge} | 来源=${item.provider} | 协议=${item.licenseName || item.licenseId} | 署名文案=${attr}${item.sourcePageUrl ? ` | 来源页=${item.sourcePageUrl}` : ""}`;
  });
  const omitted = scoped.length > 40 ? `\n（另有 ${scoped.length - 40} 条素材已通过资产版权标记写入工程，可使用 manage_markers 读取）` : "";

  if (mode === "audit") {
    return [
      "请帮我核查当前工程中已导入第三方素材的版权与商用合规风险。",
      `概览（${timelineItems.length > 0 ? "优先关注时间线已用素材" : "当前工程已导入素材"}）：共 ${scoped.length} 个素材，其中非商用(NC) ${nonCommercialCount} 个、需署名 ${attributionCount} 个、同方式共享(SA) ${shareAlikeCount} 个。`,
      "",
      "已读取的素材版权台账：",
      ...lines,
      omitted,
      "",
      "请执行以下步骤：",
      "1. 使用 `inspect_timeline`、`browse_assets` 和 `manage_markers`（查看挂载在 `asset` 上的 `版权与署名` 标记）核对时间线实际用到的素材范围。",
      "2. 若项目用于商业发布，明确标出所有 `[非商用NC]` 或 `[SA]` 风险素材及其所在时间线片段，建议可替换方案。",
      "3. 列出所有必须在成片或说明栏中署名的素材清单及对应署名文案。",
    ]
      .filter((line) => line !== undefined)
      .join("\n");
  }

  return [
    "请根据当前工程中已用到的第三方素材，为我生成一份可直接使用的片尾署名 / 鸣谢文案（Credits）。",
    `统计：${timelineItems.length > 0 ? `时间线共使用 ${timelineItems.length} 个导入素材` : `工程共导入 ${items.length} 个素材`}，其中需强制署名 ${attributionCount} 个。`,
    "",
    "素材署名依据：",
    ...lines,
    omitted,
    "",
    "请执行以下步骤：",
    "1. 结合 `browse_assets` 和 `manage_markers`（`版权与署名` asset 标记）确认最终成片时间线实际包含的素材，剔除未上轨的备选素材。",
    "2. 重点汇总所有 `需署名` 素材的规范署名文本（含作者、来源平台、许可协议与链接），也可选附上 CC0/免署名素材致谢。",
    "3. 给我一版简洁的片尾屏幕滚动/字幕文案 + 一版视频简介栏完整链接清单，并询问我是否需要直接在时间线末尾添加片尾署名字幕条。",
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}
