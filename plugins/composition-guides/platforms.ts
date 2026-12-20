/**
 * Platform UI occlusion profiles.
 *
 * Coordinate system: normalized 0..1 inside the *target platform frame*
 * (the cropped output frame, not the composition canvas).
 *
 * Data provenance:
 * - TikTok / Douyin: TikTok's official In-Feed ad safe-zone template (scaled to
 *   1080x1920: 240 top, 660 bottom, 120 sides, 300px right button column from
 *   y=840) is the only platform-published pixel template found. Douyin itself
 *   publishes no official numbers; its profile uses the public Chinese-source
 *   consensus ranges (hubStudio 2026-09: top 220-288px, bottom 200-380px) and
 *   a TikTok-compatible right rail approximation.
 * - YouTube Shorts: Google Ads vertical ad margins, 1080x1920: 288 top,
 *   672 bottom, 48 left, 192 right (safe 840x960). Element locations
 *   (right action buttons x907 y806 162x960; title+handle x32 y1517 853x288)
 *   are from published guides measured against the official overlay.
 * - Instagram Reels: Meta ads guide: leave 14% top, 35% bottom, 6% each side
 *   (1080x1920 => 269 / 672 / 65 px; safe 950x979).
 * - Xiaohongshu 3:4 (1080x1440): no official numbers; third-party measured
 *   guides report ~150px top, ~200px bottom, ~60px sides and ~120px right
 *   action rail.
 * - WeChat Channels: no official pixel numbers; third-party guides report no
 *   right vertical rail (actions at bottom), ~450px bottom reserve and ~100px
 *   side margins; an older cover guide mentions centered 6:7 (1080x1260).
 * - Bilibili 16:9: no official pixel numbers; practitioner measurement reports
 *   bottom control bar 8-10% height and ~80px side margins.
 * - YouTube 16:9 (1920x1080): safe area 1728x778 starting 96px left / 140px
 *   top (162px bottom, 96px sides); end-screen cards use the 10% outer margin.
 *
 * Platform apps change their UIs frequently. These profiles are dated presets
 * (checked Dec 2026) rather than a promise of exact live-app geometry.
 */
export type NormRect = { x: number; y: number; w: number; h: number };

export type OcclusionZone = {
  id: string;
  label: string;
  description: string;
  severity: "blocking" | "caution";
  rect: NormRect;
};

export type UiIconName =
  | "avatar"
  | "heart"
  | "comment"
  | "star"
  | "share"
  | "more"
  | "music"
  | "home"
  | "search"
  | "plus"
  | "user"
  | "play"
  | "volume"
  | "fullscreen"
  | "settings"
  | "danmaku"
  | "thumbsUp";

export type UiMockRole =
  | "avatar"
  | "author"
  | "caption"
  | "title"
  | "author-caption"
  | "expanded-caption";

export type UiMockElement =
  | {
      id: string;
      kind: "icon";
      icon: UiIconName;
      /** Center point (0..1) inside target platform frame. */
      x: number;
      y: number;
      /** Square icon side as a fraction of the target frame *width*. */
      size: number;
      label?: string;
      zoneId?: string;
      role?: UiMockRole;
    }
  | {
      id: string;
      kind: "pill";
      /** Center point (0..1) inside target platform frame. */
      x: number;
      y: number;
      /** Pill width/height as fractions of the target frame width/height. */
      w: number;
      h: number;
      label: string;
      zoneId?: string;
      role?: UiMockRole;
    };

export type DataConfidence = "official-template" | "official-guideline" | "third-party" | "derived";

export type PlatformProfile = {
  id: string;
  name: string;
  shortName: string;
  ratioLabel: string;
  ratio: number; // width / height
  referenceFrame: string;
  dataConfidence: DataConfidence;
  dataSource: string;
  dataSourceUrl: string;
  color: string;
  summary: string;
  safeZone: NormRect;
  zones: OcclusionZone[];
  uiElements: UiMockElement[];
  fitMode?: "contain" | "cover";
};

export type DeviceCutout =
  | "none"
  | "dynamic-island"
  | "punch-hole"
  | "fold-crease"
  | "browser-bar";

export type DeviceProfile = {
  id: string;
  name: string;
  shortName: string;
  resolutionLabel: string;
  portraitResolutionLabel: string;
  landscapeResolutionLabel: string;
  portraitRatio: number | null;
  landscapeRatio: number | null;
  portraitRatioLabel: string;
  landscapeRatioLabel: string;
  portraitFit: "contain" | "cover";
  cutout: DeviceCutout;
  hasHomeBar: boolean;
  hasAndroidNav: boolean;
  borderRadius: number;
  bezelPx: number;
  /** Minimum top safe inset (or additive bump when topInsetMode === "add"). */
  topInset: number;
  topInsetMode?: "min" | "add";
  /** Extra bottom safe-zone reduction for hardware home bar / small screen. */
  bottomExtra: number;
  /** Extra right safe-zone reduction for narrow/small screens. */
  rightExtra: number;
  /** Relative UI icon scale vs standard 1080px reference. */
  uiScale: number;
};

export const DEFAULT_DEVICE_ID = "standard";

export const DEVICE_PROFILES: DeviceProfile[] = [
  {
    id: "standard",
    name: "平台标准基准",
    shortName: "标准",
    resolutionLabel: "1080×1920",
    portraitResolutionLabel: "1080×1920",
    landscapeResolutionLabel: "1920×1080",
    portraitRatio: null,
    landscapeRatio: null,
    portraitRatioLabel: "",
    landscapeRatioLabel: "",
    portraitFit: "contain",
    cutout: "none",
    hasHomeBar: false,
    hasAndroidNav: false,
    borderRadius: 12,
    bezelPx: 1,
    topInset: 0,
    bottomExtra: 0,
    rightExtra: 0,
    uiScale: 1,
  },
  {
    id: "iphone-16-pro",
    name: "iPhone 16 Pro / 15 Pro",
    shortName: "iPhone 16 Pro",
    resolutionLabel: "1179×2556",
    portraitResolutionLabel: "1179×2556",
    landscapeResolutionLabel: "2556×1179",
    portraitRatio: 9 / 19.5,
    landscapeRatio: 19.5 / 9,
    portraitRatioLabel: "19.5:9",
    landscapeRatioLabel: "19.5:9",
    portraitFit: "cover",
    cutout: "dynamic-island",
    hasHomeBar: true,
    hasAndroidNav: false,
    borderRadius: 24,
    bezelPx: 3,
    topInset: 0.165,
    topInsetMode: "min",
    bottomExtra: 0.02,
    rightExtra: 0,
    uiScale: 1,
  },
  {
    id: "android-flagship",
    name: "安卓旗舰直屏（20:9）",
    shortName: "安卓 20:9",
    resolutionLabel: "1080×2400",
    portraitResolutionLabel: "1080×2400",
    landscapeResolutionLabel: "2400×1080",
    portraitRatio: 9 / 20,
    landscapeRatio: 20 / 9,
    portraitRatioLabel: "20:9",
    landscapeRatioLabel: "20:9",
    portraitFit: "cover",
    cutout: "punch-hole",
    hasHomeBar: false,
    hasAndroidNav: true,
    borderRadius: 18,
    bezelPx: 2,
    topInset: 0.16,
    topInsetMode: "min",
    bottomExtra: 0.035,
    rightExtra: 0,
    uiScale: 1,
  },
  {
    id: "iphone-se",
    name: "iPhone SE / 小屏直屏",
    shortName: "iPhone SE",
    resolutionLabel: "750×1334",
    portraitResolutionLabel: "750×1334",
    landscapeResolutionLabel: "1334×750",
    portraitRatio: 9 / 16,
    landscapeRatio: 16 / 9,
    portraitFit: "contain",
    portraitRatioLabel: "9:16",
    landscapeRatioLabel: "16:9",
    cutout: "none",
    hasHomeBar: false,
    hasAndroidNav: false,
    borderRadius: 10,
    bezelPx: 3,
    topInset: 0.015,
    topInsetMode: "add",
    bottomExtra: 0.045,
    rightExtra: 0.03,
    uiScale: 1.14,
  },
  {
    id: "fold-unfolded",
    name: "折叠屏展开（6:7）",
    shortName: "折叠屏",
    resolutionLabel: "1812×2176",
    portraitResolutionLabel: "1812×2176",
    landscapeResolutionLabel: "2176×1812",
    portraitRatio: 6 / 7,
    landscapeRatio: 7 / 6,
    portraitRatioLabel: "6:7",
    landscapeRatioLabel: "7:6",
    portraitFit: "contain",
    cutout: "fold-crease",
    hasHomeBar: false,
    hasAndroidNav: false,
    borderRadius: 16,
    bezelPx: 2,
    topInset: 0,
    bottomExtra: 0,
    rightExtra: 0,
    uiScale: 0.92,
  },
  {
    id: "ipad",
    name: "iPad 平板（4:3）",
    shortName: "iPad",
    resolutionLabel: "2048×1536",
    portraitResolutionLabel: "1536×2048",
    landscapeResolutionLabel: "2048×1536",
    portraitRatio: 3 / 4,
    landscapeRatio: 4 / 3,
    portraitRatioLabel: "3:4",
    landscapeRatioLabel: "4:3",
    portraitFit: "contain",
    cutout: "none",
    hasHomeBar: true,
    hasAndroidNav: false,
    borderRadius: 16,
    bezelPx: 4,
    topInset: 0,
    bottomExtra: 0.015,
    rightExtra: 0,
    uiScale: 0.85,
  },
  {
    id: "desktop-web",
    name: "桌面网页端（16:9）",
    shortName: "桌面网页",
    resolutionLabel: "1920×1080",
    portraitResolutionLabel: "1920×1080",
    landscapeResolutionLabel: "1920×1080",
    portraitRatio: 16 / 9,
    landscapeRatio: 16 / 9,
    portraitRatioLabel: "16:9",
    landscapeRatioLabel: "16:9",
    portraitFit: "contain",
    cutout: "browser-bar",
    hasHomeBar: false,
    hasAndroidNav: false,
    borderRadius: 8,
    bezelPx: 1,
    topInset: 0,
    bottomExtra: 0,
    rightExtra: 0,
    uiScale: 0.86,
  },
];

export function resolveDeviceProfile(id?: string | null): DeviceProfile {
  return (
    DEVICE_PROFILES.find((item) => item.id === id) ?? DEVICE_PROFILES[0]!
  );
}

/** Simple 24x24 outline paths drawn with dashed strokes as platform UI placeholders. */
export const ICON_PATHS: Record<UiIconName, string> = {
  avatar: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20c1.2-3.4 4-5.2 7.5-5.2s6.3 1.8 7.5 5.2",
  heart:
    "M12 20.5S4 16 2.7 10.7C1.7 6.8 5 4 8.2 4.8c1.6.4 2.9 1.5 3.8 2.9 0.9-1.4 2.2-2.5 3.8-2.9C19 4 22.3 6.8 21.3 10.7 20 16 12 20.5 12 20.5z",
  comment:
    "M20.5 11.5a7.5 7.5 0 0 1-7.5 7.5H7l-3.5 2.5v-3.2A7.5 7.5 0 0 1 3.5 11.5 7.5 7.5 0 0 1 11 4h2a7.5 7.5 0 0 1 7.5 7.5z",
  star: "M12 3.5l2.6 5.4 5.9 0.8-4.3 4.2 1 6-5.2-2.8-5.2 2.8 1-6L3.5 9.7l5.9-0.8z",
  share: "M12 15V4 M8 8l4-4 4 4 M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6",
  more: "M6 12h.01 M12 12h.01 M18 12h.01",
  music: "M9 18V6l11-2v12 M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z M20 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  home: "M3 11l9-8 9 8 M5 10v10h5v-6h4v6h5V10",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M16.5 16.5L21 21",
  plus: "M12 5v14 M5 12h14",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 20c1-3.2 3.6-5 7-5s6 1.8 7 5",
  play: "M8 5l11 7-11 7z",
  volume: "M4 9v6h4l5 4V5L8 9H4z M16 9a4 4 0 0 1 0 6 M18.5 6.5a8 8 0 0 1 0 11",
  fullscreen: "M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5",
  settings:
    "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M12 3v2.5 M12 18.5V21 M3 12h2.5 M18.5 12H21 M5.6 5.6l1.8 1.8 M16.6 16.6l1.8 1.8 M18.4 5.6l-1.8 1.8 M7.4 16.6l-1.8 1.8",
  danmaku:
    "M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-7l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M7 9h10 M7 12.5h7",
  thumbsUp:
    "M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3z M7 11l4-7a2 2 0 0 1 2 2v4h5.2a1.8 1.8 0 0 1 1.7 2.3l-1.5 6A1.8 1.8 0 0 1 16.7 20H7",
};

export const PLATFORM_PROFILES: PlatformProfile[] = [
  {
    id: "douyin",
    name: "抖音",
    shortName: "抖音",
    ratioLabel: "9:16",
    ratio: 9 / 16,
    referenceFrame: "1080×1920",
    dataConfidence: "derived",
    dataSource:
      "抖音官方未公布安全区像素；采用公开中文来源汇总（hubStudio 2026-09：顶部 220–288px、底部 200–380px、左右最大 108px）+ 同源 TikTok 信息流模板右侧 300px 互动栏作为保守近似。",
    dataSourceUrl:
      "https://www.hubstudio.ai/zh/resources/insights/douyin-video-specs-safe-zones",
    color: "#111827",
    summary: "全屏竖版；顶部频道栏、右侧互动栏、底部作者/文案/音乐和导航最容易遮挡。",
    // Conservative box avoiding all public Douyin margins + right action rail:
    // x: 108..800 (10%..74%), y: 288..1536 (15%..80%)
    safeZone: { x: 0.1, y: 0.15, w: 0.7, h: 0.65 },
    zones: [
      {
        id: "top-status",
        label: "顶部状态/频道栏（约 288px）",
        description: "公开资料顶部边距最大 288px（15%）：状态栏与关注/推荐切换区。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.15 },
      },
      {
        id: "right-actions",
        label: "右侧互动栏：头像/点赞/评论/收藏/分享",
        description: "公开实测约从画面 52% 高度开始、占右侧约 18% 宽（约 200px 按钮列）。",
        severity: "blocking",
        rect: { x: 0.82, y: 0.46, w: 0.18, h: 0.36 },
      },
      {
        id: "bottom-info",
        label: "底部作者/文案/音乐（约 200–380px）",
        description: "公开资料底部边距 200–380px（取保守上限 380px，约从 80% 高度开始）。",
        severity: "blocking",
        rect: { x: 0, y: 0.8, w: 1, h: 0.13 },
      },
      {
        id: "bottom-nav",
        label: "底部导航栏",
        description: "底部导航与评论输入区。",
        severity: "blocking",
        rect: { x: 0, y: 0.93, w: 1, h: 0.07 },
      },
    ],
    uiElements: [
      { id: "dy-tabs", kind: "pill", x: 0.3, y: 0.055, w: 0.34, h: 0.032, label: "关注 · 推荐", zoneId: "top-status" },
      { id: "dy-search", kind: "icon", icon: "search", x: 0.91, y: 0.055, size: 0.06, zoneId: "top-status" },
      { id: "dy-avatar", kind: "icon", icon: "avatar", x: 0.91, y: 0.5, size: 0.095, zoneId: "right-actions", role: "avatar" },
      { id: "dy-like", kind: "icon", icon: "heart", x: 0.91, y: 0.585, size: 0.078, label: "点赞", zoneId: "right-actions" },
      { id: "dy-comment", kind: "icon", icon: "comment", x: 0.91, y: 0.665, size: 0.078, label: "评论", zoneId: "right-actions" },
      { id: "dy-star", kind: "icon", icon: "star", x: 0.91, y: 0.74, size: 0.078, label: "收藏", zoneId: "right-actions" },
      { id: "dy-share", kind: "icon", icon: "share", x: 0.91, y: 0.81, size: 0.075, label: "分享", zoneId: "right-actions" },
      { id: "dy-author", kind: "pill", x: 0.34, y: 0.835, w: 0.52, h: 0.036, label: "@创作者名", zoneId: "bottom-info", role: "author" },
      { id: "dy-caption", kind: "pill", x: 0.35, y: 0.882, w: 0.60, h: 0.04, label: "视频文案 / 话题标签…", zoneId: "bottom-info", role: "caption" },
      { id: "dy-music", kind: "icon", icon: "music", x: 0.08, y: 0.905, size: 0.05, zoneId: "bottom-info" },
      { id: "dy-nav-home", kind: "icon", icon: "home", x: 0.14, y: 0.965, size: 0.058, zoneId: "bottom-nav" },
      { id: "dy-nav-search", kind: "icon", icon: "search", x: 0.38, y: 0.965, size: 0.055, zoneId: "bottom-nav" },
      { id: "dy-nav-plus", kind: "icon", icon: "plus", x: 0.62, y: 0.965, size: 0.058, zoneId: "bottom-nav" },
      { id: "dy-nav-user", kind: "icon", icon: "user", x: 0.86, y: 0.965, size: 0.055, zoneId: "bottom-nav" },
    ],
  },
  {
    id: "xiaohongshu",
    name: "小红书",
    shortName: "小红书",
    ratioLabel: "3:4",
    ratio: 3 / 4,
    referenceFrame: "1080×1440",
    dataConfidence: "third-party",
    dataSource:
      "小红书未公布官方安全区像素；综合第三方指南（resouci 2026 / lunxiao 2026）：顶部约 150px（10.4%）、底部约 200px（13.9%）、两侧约 60px（5.6%）、右侧互动按钮列约 120px（11.1%）。",
    dataSourceUrl: "https://resouci.com/xiaohongshu-image-size-guide-2026",
    color: "#ff2442",
    summary: "3:4 笔记信息流；顶部约 150px、底部约 200px、右侧互动栏约 120px 宽。",
    // x: 65..950 (6%..88%), y: 158..1231 (11%..85.5%)
    safeZone: { x: 0.06, y: 0.11, w: 0.82, h: 0.74 },
    zones: [
      {
        id: "top-bar",
        label: "顶部状态/搜索栏（约 150px）",
        description: "顶部约 150px（10.4%）被头像/昵称或搜索栏遮挡。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.105 },
      },
      {
        id: "right-actions",
        label: "右侧互动栏：赞/藏/评/享（约 120px 宽）",
        description: "右侧互动按钮约 120px（11.1%）宽，从中部延伸到下方。",
        severity: "blocking",
        rect: { x: 0.88, y: 0.44, w: 0.12, h: 0.42 },
      },
      {
        id: "bottom-info",
        label: "底部标题/文案/作者/评论入口（约 200px）",
        description: "底部约 200px（13.9%）为标题、文案、作者与评论/输入条。",
        severity: "blocking",
        rect: { x: 0, y: 0.86, w: 1, h: 0.14 },
      },
    ],
    uiElements: [
      { id: "xhs-tabs", kind: "pill", x: 0.26, y: 0.045, w: 0.28, h: 0.038, label: "关注 · 发现", zoneId: "top-bar" },
      { id: "xhs-search", kind: "icon", icon: "search", x: 0.92, y: 0.045, size: 0.06, zoneId: "top-bar" },
      { id: "xhs-avatar", kind: "icon", icon: "avatar", x: 0.94, y: 0.47, size: 0.09, zoneId: "right-actions", role: "avatar" },
      { id: "xhs-like", kind: "icon", icon: "heart", x: 0.94, y: 0.565, size: 0.075, label: "赞", zoneId: "right-actions" },
      { id: "xhs-star", kind: "icon", icon: "star", x: 0.94, y: 0.65, size: 0.075, label: "收藏", zoneId: "right-actions" },
      { id: "xhs-comment", kind: "icon", icon: "comment", x: 0.94, y: 0.735, size: 0.075, label: "评论", zoneId: "right-actions" },
      { id: "xhs-share", kind: "icon", icon: "share", x: 0.94, y: 0.815, size: 0.07, label: "分享", zoneId: "right-actions" },
      { id: "xhs-title", kind: "pill", x: 0.36, y: 0.89, w: 0.56, h: 0.045, label: "笔记标题 / 正文摘要…", zoneId: "bottom-info", role: "caption" },
      { id: "xhs-author", kind: "pill", x: 0.28, y: 0.94, w: 0.4, h: 0.038, label: "作者 · 关注", zoneId: "bottom-info", role: "author" },
      { id: "xhs-commentbar", kind: "pill", x: 0.5, y: 0.98, w: 0.84, h: 0.032, label: "说点什么… / 评论入口", zoneId: "bottom-info" },
    ],
  },
  {
    id: "wechat-channels",
    name: "微信视频号",
    shortName: "视频号",
    ratioLabel: "9:16",
    ratio: 9 / 16,
    referenceFrame: "1080×1920",
    dataConfidence: "third-party",
    dataSource:
      "视频号未公布官方安全区像素；第三方实测指南（mtbyy / NoobClaw）称互动按钮在底部无右侧竖排栏、底部预留约 450px（23.4%）、左右约 100px（9.3%）、右上角有关注按钮；早年封面口径为居中 6:7（1080×1260）。",
    dataSourceUrl: "https://mtbyy.com/cpzbdzandzzmyzplqdpt.html",
    color: "#07c160",
    summary: "全屏竖版；没有右侧竖排互动栏，互动按钮/文案/评论都在底部（约 450px），右上角有关注按钮。",
    // Avoid 100px sides, 150px top, 450px bottom:
    // x: 100..980 (9.3%..90.7%), y: 154..1470 (8%..76.6%)
    safeZone: { x: 0.093, y: 0.08, w: 0.814, h: 0.686 },
    zones: [
      {
        id: "top-bar",
        label: "顶部状态栏/右上角关注按钮",
        description: "顶部状态与右上角关注按钮；避免把人物脸顶在右上角。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.08 },
      },
      {
        id: "bottom-interactions",
        label: "底部互动按钮/账号文案/评论输入（约 450px）",
        description: "第三方实测底部需预留约 450px（23.4%）：点赞、评论、转发、推荐按钮与账号文案、评论输入都在底部。",
        severity: "blocking",
        rect: { x: 0, y: 0.766, w: 1, h: 0.234 },
      },
    ],
    uiElements: [
      { id: "wx-top-title", kind: "pill", x: 0.3, y: 0.045, w: 0.28, h: 0.032, label: "视频号", zoneId: "top-bar" },
      { id: "wx-follow", kind: "pill", x: 0.86, y: 0.055, w: 0.2, h: 0.035, label: "关注", zoneId: "top-bar" },
      { id: "wx-author", kind: "pill", x: 0.3, y: 0.80, w: 0.44, h: 0.036, label: "@视频号作者", zoneId: "bottom-interactions", role: "author" },
      { id: "wx-caption", kind: "pill", x: 0.34, y: 0.85, w: 0.52, h: 0.038, label: "视频描述 / 话题…", zoneId: "bottom-interactions", role: "caption" },
      { id: "wx-like", kind: "icon", icon: "heart", x: 0.2, y: 0.915, size: 0.078, label: "赞", zoneId: "bottom-interactions" },
      { id: "wx-comment", kind: "icon", icon: "comment", x: 0.4, y: 0.915, size: 0.078, label: "评论", zoneId: "bottom-interactions" },
      { id: "wx-share", kind: "icon", icon: "share", x: 0.6, y: 0.915, size: 0.078, label: "转发", zoneId: "bottom-interactions" },
      { id: "wx-star", kind: "icon", icon: "star", x: 0.8, y: 0.915, size: 0.078, label: "推荐", zoneId: "bottom-interactions" },
    ],
  },
  {
    id: "bilibili",
    name: "B站",
    shortName: "B站",
    ratioLabel: "16:9",
    ratio: 16 / 9,
    referenceFrame: "1920×1080",
    dataConfidence: "third-party",
    dataSource:
      "B站未公布官方安全区像素；从业者实测（lunxiao 2026）：PC 播放器底部控制条约占画面高度 8–10%，字幕放底部 5% 内会与进度条/音量按钮重叠，左右各留约 80px（4.2%）安全边距；弹幕区按常见覆盖上半部示意。",
    dataSourceUrl: "https://lunxiao.com/article.html?id=24023",
    color: "#00a1d6",
    summary: "横屏播放页；底部约 10% 控制栏、左右约 80px 边距、顶部标题栏，以及可能飘过的弹幕层。",
    // x: 80..1840 (4.17%..95.83%), y: 54..972 (5%..90%)
    safeZone: { x: 0.042, y: 0.05, w: 0.916, h: 0.85 },
    zones: [
      {
        id: "top-bar",
        label: "顶部标题/状态/弹幕按钮",
        description: "播放器顶部标题栏与悬浮入口。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.06 },
      },
      {
        id: "danmaku",
        label: "弹幕悬浮区（示意）",
        description: "弹幕通常覆盖画面上半部，关键文字尽量避开此区域。",
        severity: "caution",
        rect: { x: 0.02, y: 0.06, w: 0.96, h: 0.24 },
      },
      {
        id: "bottom-controls",
        label: "底部进度条/控制栏（约 8–10% 高）",
        description: "PC 播放器悬浮控制条约占画面高度 8–10%（底部 5% 内字幕必被进度条/按钮遮挡）。",
        severity: "blocking",
        rect: { x: 0, y: 0.9, w: 1, h: 0.1 },
      },
    ],
    uiElements: [
      { id: "bl-title", kind: "pill", x: 0.24, y: 0.032, w: 0.34, h: 0.055, label: "视频标题 / 返回", zoneId: "top-bar", role: "title" },
      { id: "bl-danmaku-btn", kind: "icon", icon: "danmaku", x: 0.93, y: 0.032, size: 0.03, zoneId: "top-bar" },
      { id: "bl-dan1", kind: "pill", x: 0.26, y: 0.135, w: 0.24, h: 0.055, label: "弹幕：前方高能", zoneId: "danmaku" },
      { id: "bl-dan2", kind: "pill", x: 0.68, y: 0.215, w: 0.22, h: 0.055, label: "弹幕：哈哈哈", zoneId: "danmaku" },
      { id: "bl-play", kind: "icon", icon: "play", x: 0.03, y: 0.95, size: 0.03, zoneId: "bottom-controls" },
      { id: "bl-progress", kind: "pill", x: 0.5, y: 0.955, w: 0.8, h: 0.028, label: "进度条", zoneId: "bottom-controls" },
      { id: "bl-volume", kind: "icon", icon: "volume", x: 0.905, y: 0.95, size: 0.028, zoneId: "bottom-controls" },
      { id: "bl-settings", kind: "icon", icon: "settings", x: 0.94, y: 0.95, size: 0.028, zoneId: "bottom-controls" },
      { id: "bl-fullscreen", kind: "icon", icon: "fullscreen", x: 0.973, y: 0.95, size: 0.028, zoneId: "bottom-controls" },
    ],
  },
  {
    id: "youtube",
    name: "YouTube",
    shortName: "YouTube",
    ratioLabel: "16:9",
    ratio: 16 / 9,
    referenceFrame: "1920×1080",
    dataConfidence: "official-guideline",
    dataSource:
      "YouTube/Google Ads 16:9 模板（monarcpro 2026 实测）：安全区 1728×778，从左侧 96px、顶部 140px 开始（底部 162px、左右 96px）；片尾卡片需遵守约 10% 外边距（CreatorSizeLab 2026）；播放器控制条约占底部 15%。",
    dataSourceUrl: "https://monarcpro.app/tools/safe-zones/youtube",
    color: "#ff0033",
    summary: "横屏播放器；顶部约 140px、底部约 162px、左右约 96px 安全边距，底部控制条与片尾推荐卡片遮挡。",
    // Safe: x 96/1920=0.05, y 140/1080=0.1296, w 0.9, h 778/1080=0.7204
    safeZone: { x: 0.05, y: 0.13, w: 0.9, h: 0.72 },
    zones: [
      {
        id: "top-cards",
        label: "顶部信息/卡片提示区（约 140px）",
        description: "顶部约 140px（13%）为提示条/卡片安全边距。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.13 },
      },
      {
        id: "bottom-controls",
        label: "底部进度条/播放控制（约 162px）",
        description: "底部约 162px（15%）为进度条与播放控制栏。",
        severity: "blocking",
        rect: { x: 0, y: 0.85, w: 1, h: 0.15 },
      },
      {
        id: "end-screen",
        label: "片尾推荐/订阅卡片（约 10% 外边距内）",
        description: "片尾建议视频与订阅卡片会覆盖右侧区域，元素需留在 10% 外边距内。",
        severity: "caution",
        rect: { x: 0.68, y: 0.32, w: 0.3, h: 0.48 },
      },
    ],
    uiElements: [
      { id: "yt-top", kind: "pill", x: 0.16, y: 0.045, w: 0.2, h: 0.065, label: "稍后观看 / 分享", zoneId: "top-cards", role: "title" },
      { id: "yt-play", kind: "icon", icon: "play", x: 0.035, y: 0.935, size: 0.032, zoneId: "bottom-controls" },
      { id: "yt-progress", kind: "pill", x: 0.5, y: 0.95, w: 0.8, h: 0.028, label: "进度条", zoneId: "bottom-controls" },
      { id: "yt-settings", kind: "icon", icon: "settings", x: 0.91, y: 0.935, size: 0.028, zoneId: "bottom-controls" },
      { id: "yt-fullscreen", kind: "icon", icon: "fullscreen", x: 0.956, y: 0.935, size: 0.03, zoneId: "bottom-controls" },
      { id: "yt-end1", kind: "pill", x: 0.82, y: 0.43, w: 0.22, h: 0.17, label: "推荐视频卡片", zoneId: "end-screen" },
      { id: "yt-end2", kind: "pill", x: 0.82, y: 0.64, w: 0.22, h: 0.1, label: "订阅 / 推荐", zoneId: "end-screen" },
    ],
  },
  {
    id: "youtube-shorts",
    name: "YouTube Shorts",
    shortName: "Shorts",
    ratioLabel: "9:16",
    ratio: 9 / 16,
    referenceFrame: "1080×1920",
    dataConfidence: "official-template",
    dataSource:
      "Google Ads 竖屏广告安全区模板实测（1080×1920）：顶部 288px（15%）、底部 672px（35%）、左 48px（4.4%）、右 192px（17.8%），安全区 840×960；右侧按钮区 x907 y806 162×960、底部标题/频道 x32 y1517 853×288（getyoupush/Shotcraft 对官方模板的测量）。",
    dataSourceUrl: "https://markstudios.com/tools/youtube-shorts-safe-zone",
    color: "#ff0000",
    summary: "竖屏 Shorts；官方模板：顶部 288px、底部 672px、左 48px、右 192px；右侧竖排按钮 + 底部标题/频道 + 进度条。",
    // Safe: x 48/1080=0.0444, y 288/1920=0.15, w 840/1080=0.7778, h 960/1920=0.5
    safeZone: { x: 0.0444, y: 0.15, w: 0.7778, h: 0.5 },
    zones: [
      {
        id: "top-bar",
        label: "顶部 Shorts 标题/搜索/状态（288px）",
        description: "官方竖屏模板顶部 288px（15%）：Shorts 标题、搜索、相机与状态栏。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.15 },
      },
      {
        id: "right-actions",
        label: "右侧 Like/Dislike/Comment/Share/Remix（约 x907, 宽162px）",
        description: "右侧互动按钮区 x≈907px、宽约 162px，从约 y806 向下延伸。",
        severity: "blocking",
        rect: { x: 0.84, y: 0.42, w: 0.15, h: 0.38 },
      },
      {
        id: "bottom-info",
        label: "底部频道/标题/标签（约 y1517, 高288px）",
        description: "底部标题与频道信息约从 y1517px 开始、高 288px（官方底部 672px 安全边距内）。",
        severity: "blocking",
        rect: { x: 0.03, y: 0.79, w: 0.79, h: 0.15 },
      },
      {
        id: "bottom-bar",
        label: "底部进度条/界面留白",
        description: "最底部进度条与界面留白区（底部总安全边距 672px）。",
        severity: "blocking",
        rect: { x: 0, y: 0.94, w: 1, h: 0.06 },
      },
    ],
    uiElements: [
      { id: "shorts-title", kind: "pill", x: 0.22, y: 0.045, w: 0.28, h: 0.036, label: "Shorts", zoneId: "top-bar" },
      { id: "shorts-search", kind: "icon", icon: "search", x: 0.84, y: 0.045, size: 0.06, zoneId: "top-bar" },
      { id: "shorts-camera", kind: "icon", icon: "fullscreen", x: 0.92, y: 0.045, size: 0.058, zoneId: "top-bar" },
      { id: "shorts-like", kind: "icon", icon: "thumbsUp", x: 0.915, y: 0.47, size: 0.078, label: "赞", zoneId: "right-actions" },
      { id: "shorts-dislike", kind: "icon", icon: "heart", x: 0.915, y: 0.55, size: 0.072, label: "不喜欢", zoneId: "right-actions" },
      { id: "shorts-comment", kind: "icon", icon: "comment", x: 0.915, y: 0.63, size: 0.078, label: "评论", zoneId: "right-actions" },
      { id: "shorts-share", kind: "icon", icon: "share", x: 0.915, y: 0.71, size: 0.078, label: "分享", zoneId: "right-actions" },
      { id: "shorts-remix", kind: "icon", icon: "more", x: 0.915, y: 0.78, size: 0.065, label: "Remix", zoneId: "right-actions" },
      { id: "shorts-channel", kind: "pill", x: 0.28, y: 0.825, w: 0.42, h: 0.035, label: "@频道名 / 订阅", zoneId: "bottom-info", role: "author" },
      { id: "shorts-caption", kind: "pill", x: 0.34, y: 0.875, w: 0.54, h: 0.042, label: "视频标题 / #标签", zoneId: "bottom-info", role: "caption" },
      { id: "shorts-progress", kind: "pill", x: 0.5, y: 0.975, w: 0.9, h: 0.018, label: "进度条", zoneId: "bottom-bar" },
    ],
  },
  {
    id: "instagram-reels",
    name: "Instagram Reels",
    shortName: "Reels",
    ratioLabel: "9:16",
    ratio: 9 / 16,
    referenceFrame: "1080×1920",
    dataConfidence: "official-guideline",
    dataSource:
      "Meta 广告指南：Reels 顶部留 14%（269px）、底部 35%（672px）、左右各 6%（65px），1080×1920 下安全区约 950×979；右侧点赞/评论/分享/更多与底部头像/文案/音频为常见遮挡（第三方实测补充）。",
    dataSourceUrl: "https://www.storycut.com/tools/instagram-reels-safe-zone",
    color: "#c13584",
    summary: "竖屏 Reels；官方边距：顶部 14%（269px）、底部 35%（672px）、两侧 6%（65px）；右侧互动栏与底部文案区遮挡。",
    // Safe: x 65/1080=.06, y 269/1920=.14, w 950/1080=.88, h 979/1920=.51
    safeZone: { x: 0.06, y: 0.14, w: 0.88, h: 0.51 },
    zones: [
      {
        id: "top-bar",
        label: "顶部 Reels/相机/状态（269px）",
        description: "Meta 官方建议顶部留 14%（269px）：Reels 标题、相机与状态栏。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.14 },
      },
      {
        id: "right-actions",
        label: "右侧 Like/Comment/Share/Save/More",
        description: "右侧互动按钮位于下半部（约 45%–80% 高度）。",
        severity: "blocking",
        rect: { x: 0.86, y: 0.45, w: 0.14, h: 0.35 },
      },
      {
        id: "bottom-info",
        label: "底部头像/文案/音频/按钮（672px）",
        description: "Meta 官方建议底部留 35%（672px）：用户名、关注、文案、音频与互动按钮都在底部区域。",
        severity: "blocking",
        rect: { x: 0, y: 0.65, w: 1, h: 0.35 },
      },
    ],
    uiElements: [
      { id: "reels-title", kind: "pill", x: 0.22, y: 0.038, w: 0.26, h: 0.034, label: "Reels ▾", zoneId: "top-bar" },
      { id: "reels-camera", kind: "icon", icon: "fullscreen", x: 0.91, y: 0.038, size: 0.06, zoneId: "top-bar" },
      { id: "reels-like", kind: "icon", icon: "heart", x: 0.92, y: 0.51, size: 0.08, label: "赞", zoneId: "right-actions" },
      { id: "reels-comment", kind: "icon", icon: "comment", x: 0.92, y: 0.59, size: 0.08, label: "评论", zoneId: "right-actions" },
      { id: "reels-share", kind: "icon", icon: "share", x: 0.92, y: 0.67, size: 0.078, label: "分享", zoneId: "right-actions" },
      { id: "reels-save", kind: "icon", icon: "star", x: 0.92, y: 0.745, size: 0.078, label: "收藏", zoneId: "right-actions" },
      { id: "reels-more", kind: "icon", icon: "more", x: 0.92, y: 0.815, size: 0.06, zoneId: "right-actions" },
      { id: "reels-avatar", kind: "icon", icon: "avatar", x: 0.1, y: 0.805, size: 0.08, zoneId: "bottom-info", role: "avatar" },
      { id: "reels-caption", kind: "pill", x: 0.4, y: 0.855, w: 0.64, h: 0.042, label: "@用户名 · 文案 / 音频", zoneId: "bottom-info", role: "author-caption" },
      { id: "reels-nav-home", kind: "icon", icon: "home", x: 0.14, y: 0.965, size: 0.058, zoneId: "bottom-info" },
      { id: "reels-nav-search", kind: "icon", icon: "search", x: 0.38, y: 0.965, size: 0.055, zoneId: "bottom-info" },
      { id: "reels-nav-plus", kind: "icon", icon: "plus", x: 0.62, y: 0.965, size: 0.058, zoneId: "bottom-info" },
      { id: "reels-nav-user", kind: "icon", icon: "user", x: 0.86, y: 0.965, size: 0.055, zoneId: "bottom-info" },
    ],
  },
  {
    id: "universal-vertical",
    name: "通用竖屏交集",
    shortName: "通用交集",
    ratioLabel: "9:16",
    ratio: 9 / 16,
    referenceFrame: "1080×1920",
    dataConfidence: "derived",
    dataSource:
      "取抖音、小红书、微信视频号、Instagram Reels 四个竖屏平台的严格安全区交集（x: 10%..80%, y: 15%..65%），保证一次排版兼容全平台。",
    dataSourceUrl: "",
    color: "#2563eb",
    summary: "四平台（抖音/小红书/视频号/Reels）安全区最大交集，一稿多发防遮挡。",
    safeZone: { x: 0.1, y: 0.15, w: 0.7, h: 0.5 },
    zones: [
      {
        id: "univ-top",
        label: "全平台顶部状态/搜索/频道栏（15%）",
        description: "覆盖抖音顶部 15% 与 Reels 顶部 14% 区域。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.15 },
      },
      {
        id: "univ-right",
        label: "全平台右侧互动列（右侧 20%）",
        description: "覆盖各平台头像/赞/藏/评论/分享悬浮按钮列。",
        severity: "blocking",
        rect: { x: 0.8, y: 0.42, w: 0.2, h: 0.4 },
      },
      {
        id: "univ-bottom",
        label: "全平台底部作者/文案/导航并集（底部 35%）",
        description: "取 Reels 65% 起、抖音 80% 起的最保守并集；字幕与核心标题建议置于 65% 以上。",
        severity: "blocking",
        rect: { x: 0, y: 0.65, w: 1, h: 0.35 },
      },
    ],
    uiElements: [
      { id: "univ-tabs", kind: "pill", x: 0.32, y: 0.055, w: 0.38, h: 0.032, label: "顶部多平台频道栏", zoneId: "univ-top" },
      { id: "univ-like", kind: "icon", icon: "heart", x: 0.9, y: 0.52, size: 0.08, label: "互动", zoneId: "univ-right" },
      { id: "univ-comment", kind: "icon", icon: "comment", x: 0.9, y: 0.61, size: 0.08, label: "评论", zoneId: "univ-right" },
      { id: "univ-caption", kind: "pill", x: 0.38, y: 0.8, w: 0.64, h: 0.044, label: "多平台底部文案/按钮并集", zoneId: "univ-bottom", role: "author-caption" },
    ],
  },
];

export const DEFAULT_PLATFORM_ID = "douyin";
export const NO_OCCLUSION_ID = "none";
export const UNIVERSAL_VERTICAL_ID = "universal-vertical";
export const DEFAULT_COMPARE_PLATFORMS: readonly string[] = [
  "douyin",
  "xiaohongshu",
  "instagram-reels",
];
export const DEFAULT_COMPARE_DEVICES: readonly string[] = [
  "standard",
  "iphone-16-pro",
  "android-flagship",
  "ipad",
];

export function getAdjustedPlatformProfile(
  profile: PlatformProfile,
  options: {
    expandedCaption?: boolean;
    commerceCart?: boolean;
    adMode?: boolean;
    device?: string | DeviceProfile;
  },
): PlatformProfile {
  if (profile.id === NO_OCCLUSION_ID) {
    return profile;
  }

  let adjusted = profile;
  const isVertical = profile.ratio <= 1;
  const expandedCaption = Boolean(options.expandedCaption);
  const commerceCart = Boolean(options.commerceCart);
  const adMode = Boolean(options.adMode);

  if (isVertical && (expandedCaption || commerceCart || adMode)) {
    const extraZones: PlatformProfile["zones"][number][] = [...profile.zones];
    const extraUi: PlatformProfile["uiElements"][number][] = [...profile.uiElements];
    let safeTop = profile.safeZone.y;
    let safeBottom = profile.safeZone.y + profile.safeZone.h;

    if (adMode) {
      safeTop = Math.max(safeTop, 0.14);
      safeBottom = Math.min(safeBottom, 0.62);
      extraZones.push({
        id: "ad-cta",
        label: "信息流广告转化条 / 推广标签",
        description: "付费信息流广告顶部推广标识与底部「了解详情 / 立即下载」转化条叠加遮挡。",
        severity: "blocking",
        rect: { x: 0.03, y: 0.62, w: 0.78, h: 0.18 },
      });
      extraUi.push({
        id: "ui-ad-cta",
        kind: "pill",
        x: 0.42,
        y: 0.71,
        w: 0.74,
        h: 0.075,
        label: "📢 了解详情 · 广告转化按钮",
        zoneId: "ad-cta",
      });
    }

    if (commerceCart) {
      safeBottom = Math.min(safeBottom, 0.66);
      extraZones.push({
        id: "commerce-cart",
        label: "电商挂车 / 商品橱窗卡片",
        description: "左下角常驻商品挂链卡片与转化 CTA，会遮挡中下部左侧约 14% 高度。",
        severity: "blocking",
        rect: { x: 0.03, y: 0.66, w: 0.58, h: 0.14 },
      });
      extraUi.push({
        id: "ui-cart-card",
        kind: "pill",
        x: 0.32,
        y: 0.73,
        w: 0.54,
        h: 0.065,
        label: "🛒 立即购买 · 优惠商品卡片",
        zoneId: "commerce-cart",
      });
    }

    if (expandedCaption) {
      safeBottom = Math.min(safeBottom, 0.58);
      extraZones.push({
        id: "expanded-caption",
        label: "文案展开 / 多行话题区",
        description: "用户点开「展开」或长文案/多话题视频时，底部文字区向上延伸至约 58% 高度。",
        severity: "caution",
        rect: { x: 0.03, y: 0.58, w: 0.76, h: 0.22 },
      });
      extraUi.push({
        id: "ui-expanded-cap",
        kind: "pill",
        x: 0.38,
        y: 0.64,
        w: 0.66,
        h: 0.09,
        label: "展开后的多行文案与 #话题标签 遮挡预览…",
        zoneId: "expanded-caption",
        role: "expanded-caption",
      });
    }

    adjusted = {
      ...profile,
      safeZone: {
        ...profile.safeZone,
        y: safeTop,
        h: Math.max(0.15, Number((safeBottom - safeTop).toFixed(4))),
      },
      zones: extraZones,
      uiElements: extraUi,
    };
  }

  const device =
    typeof options.device === "string" || !options.device
      ? resolveDeviceProfile(options.device)
      : options.device;
  if (device.id === DEFAULT_DEVICE_ID) {
    return adjusted;
  }

  const effectiveRatio = isVertical
    ? (device.portraitRatio ?? adjusted.ratio)
    : (device.landscapeRatio ?? adjusted.ratio);
  const effectiveRatioLabel = isVertical
    ? device.portraitRatioLabel || adjusted.ratioLabel
    : device.landscapeRatioLabel || adjusted.ratioLabel;
  // Tall modern phones (19.5:9 / 20:9) fill height & crop sides on 9:16 feeds;
  // wider platforms (3:4 Xiaohongshu) and tablets/desktop remain contain-fitted.
  const fitMode: "contain" | "cover" =
    adjusted.ratio < 0.7 && device.portraitFit === "cover"
      ? "cover"
      : "contain";

  const zones: OcclusionZone[] = adjusted.zones.map((zone) => {
    if (device.id !== "iphone-se" || !isVertical) return zone;
    const isTop = zone.rect.y < 0.12 && zone.rect.h < 0.3;
    const isBottom = zone.rect.y + zone.rect.h > 0.88 && zone.rect.h < 0.45;
    const isRight = zone.rect.x + zone.rect.w > 0.92 && zone.rect.w < 0.4;
    if (isTop) {
      return {
        ...zone,
        rect: {
          ...zone.rect,
          h: Math.min(0.45, Number((zone.rect.h + 0.015).toFixed(4))),
        },
      };
    }
    if (isBottom) {
      const nextY = Math.max(0.35, Number((zone.rect.y - 0.035).toFixed(4)));
      return {
        ...zone,
        rect: {
          ...zone.rect,
          y: nextY,
          h: Number((zone.rect.y + zone.rect.h - nextY).toFixed(4)),
        },
      };
    }
    if (isRight) {
      const nextX = Math.max(0.5, Number((zone.rect.x - 0.03).toFixed(4)));
      return {
        ...zone,
        rect: {
          ...zone.rect,
          x: nextX,
          w: Number((zone.rect.x + zone.rect.w - nextX).toFixed(4)),
        },
      };
    }
    return zone;
  });

  if (device.cutout === "dynamic-island" && isVertical) {
    zones.push({
      id: "device-island",
      label: "灵动岛 / 状态栏",
      description: "iPhone 15/16 Pro 顶部灵动岛硬件挖孔及系统状态栏区域。",
      severity: "blocking",
      rect: { x: 0.34, y: 0.012, w: 0.32, h: 0.036 },
    });
  } else if (device.cutout === "punch-hole" && isVertical) {
    zones.push({
      id: "device-punchhole",
      label: "居中挖孔摄像头",
      description: "安卓旗舰直屏顶部居中前摄挖孔区域。",
      severity: "caution",
      rect: { x: 0.45, y: 0.01, w: 0.1, h: 0.035 },
    });
  } else if (device.cutout === "browser-bar") {
    zones.push({
      id: "device-browser-bar",
      label: "浏览器顶栏 / 标签页",
      description: "桌面网页端顶部地址栏与窗口控制条区域。",
      severity: "caution",
      rect: { x: 0, y: 0, w: 1, h: 0.048 },
    });
  }

  if (device.hasAndroidNav && isVertical) {
    zones.push({
      id: "device-navbar",
      label: "底部导航手势条",
      description: "安卓系统底部三键或全面屏手势导航栏区域。",
      severity: "blocking",
      rect: { x: 0, y: 0.935, w: 1, h: 0.065 },
    });
  } else if (device.hasHomeBar) {
    zones.push({
      id: "device-home",
      label: "底部 Home 指示条",
      description: "iOS 全面屏底部手势指示条区域。",
      severity: "caution",
      rect: { x: 0.3, y: 0.965, w: 0.4, h: 0.028 },
    });
  }

  let safeLeft = adjusted.safeZone.x;
  let safeTop = adjusted.safeZone.y;
  let safeRight = adjusted.safeZone.x + adjusted.safeZone.w;
  let safeBottom = adjusted.safeZone.y + adjusted.safeZone.h;

  if (isVertical) {
    if (device.topInsetMode === "add") {
      safeTop = Math.min(0.4, Number((safeTop + device.topInset).toFixed(4)));
    } else if (device.topInset > 0) {
      safeTop = Math.max(safeTop, device.topInset);
    }
    if (device.bottomExtra > 0) {
      safeBottom = Math.max(
        safeTop + 0.15,
        Number((safeBottom - device.bottomExtra).toFixed(4)),
      );
    }
    if (device.hasAndroidNav) {
      safeBottom = Math.min(safeBottom, 0.92);
    } else if (device.hasHomeBar) {
      safeBottom = Math.min(safeBottom, 0.94);
    }
    if (device.rightExtra > 0) {
      safeRight = Math.max(
        safeLeft + 0.25,
        Number((safeRight - device.rightExtra).toFixed(4)),
      );
    }
  } else if (device.cutout === "browser-bar") {
    safeTop = Math.max(safeTop, 0.06);
  }

  // Remap platform UI elements into the device's usable app area between
  // hardware top chrome (Dynamic Island / punch-hole / browser bar) and bottom
  // navigation chrome (Home Indicator / Android 3-button bar), while
  // preserving icon vertical proportions across aspect ratio changes.
  const appTop =
    device.cutout === "dynamic-island" && isVertical
      ? 0.068
      : device.cutout === "punch-hole" && isVertical
        ? 0.052
        : device.cutout === "browser-bar"
          ? 0.054
          : 0;
  const appBottom =
    device.hasAndroidNav && isVertical
      ? 0.935
      : device.hasHomeBar
        ? 0.958
        : 1;
  const span = appBottom - appTop;
  const ratioScale = adjusted.ratio / effectiveRatio;
  const remappedUiElements: UiMockElement[] = adjusted.uiElements.map((el) => {
    const nextY = Number((appTop + el.y * span).toFixed(4));
    if (el.kind === "pill") {
      return {
        ...el,
        y: nextY,
        h: Number((el.h * span).toFixed(4)),
      };
    }
    return {
      ...el,
      y: nextY,
      size: Number(
        Math.min(0.14, Math.max(0.018, el.size * ratioScale * device.uiScale)).toFixed(4),
      ),
    };
  });

  return {
    ...adjusted,
    ratio: effectiveRatio,
    ratioLabel: effectiveRatioLabel,
    referenceFrame: isVertical
      ? device.portraitResolutionLabel
      : device.landscapeResolutionLabel,
    fitMode,
    safeZone: {
      x: Number(safeLeft.toFixed(4)),
      y: Number(safeTop.toFixed(4)),
      w: Math.max(0.25, Number((safeRight - safeLeft).toFixed(4))),
      h: Math.max(0.15, Number((safeBottom - safeTop).toFixed(4))),
    },
    zones,
    uiElements: remappedUiElements,
  };
}

export type PlaybackLayout = {
  /** Viewport width/height normalized so viewport height = 1 and width = platform ratio. */
  viewportW: number;
  viewportH: number;
  /** Video content rect inside the platform viewport (same units as viewportW/H). */
  video: { x: number; y: number; w: number; h: number };
  /** Letterbox thickness as a fraction of viewport height (top/bottom) or width (left/right). */
  letterbox: { top: number; bottom: number; left: number; right: number };
  /** Cropped fraction of the source video per edge when fitMode === "cover". */
  crop: { top: number; bottom: number; left: number; right: number };
  kind: "none" | "letterbox" | "pillarbox" | "crop-x" | "crop-y";
};

/**
 * Only tall 9:16-class vertical footage (ratio <= 0.65) applies cover-crop
 * side trimming on tall modern phones (19.5:9 / 20:9). Square, 3:4, 4:3,
 * 16:9, and 21:9 sources stay contain/letterboxed just like standard feeds.
 */
export function shouldUseCoverFit(
  compW: number,
  compH: number,
  profile: PlatformProfile,
): boolean {
  return (
    profile.fitMode === "cover" &&
    compW > 0 &&
    compH > 0 &&
    compW / compH <= 0.65
  );
}

/**
 * Compute how source video sits inside a target platform/device viewport.
 * Tall vertical feeds cover-crop only tall vertical sources; other aspect
 * combinations use contain so footage keeps its aspect ratio with black bars.
 */
export function computePlaybackLayout(
  compW: number,
  compH: number,
  profile: PlatformProfile,
): PlaybackLayout {
  const viewportW = profile.ratio;
  const viewportH = 1;
  const compRatio = compW / compH;
  const isCover = shouldUseCoverFit(compW, compH, profile);
  let video = { x: 0, y: 0, w: viewportW, h: viewportH };
  let crop = { top: 0, bottom: 0, left: 0, right: 0 };
  if (Math.abs(compRatio - profile.ratio) > 1e-4) {
    if (isCover) {
      if (compRatio > profile.ratio) {
        const w = viewportH * compRatio;
        video = { x: (viewportW - w) / 2, y: 0, w, h: viewportH };
        const side = (w - viewportW) / (2 * w);
        crop = { top: 0, bottom: 0, left: side, right: side };
      } else {
        const h = viewportW / compRatio;
        video = { x: 0, y: (viewportH - h) / 2, w: viewportW, h };
        const tb = (h - viewportH) / (2 * h);
        crop = { top: tb, bottom: tb, left: 0, right: 0 };
      }
    } else if (compRatio > profile.ratio) {
      const h = viewportW / compRatio;
      video = { x: 0, y: (viewportH - h) / 2, w: viewportW, h };
    } else {
      const w = viewportH * compRatio;
      video = { x: (viewportW - w) / 2, y: 0, w, h: viewportH };
    }
  }
  const top = Math.max(0, video.y / viewportH);
  const bottom = Math.max(0, (viewportH - video.y - video.h) / viewportH);
  const left = Math.max(0, video.x / viewportW);
  const right = Math.max(0, (viewportW - video.x - video.w) / viewportW);
  const kind: PlaybackLayout["kind"] =
    crop.left > 1e-4 || crop.right > 1e-4
      ? "crop-x"
      : crop.top > 1e-4 || crop.bottom > 1e-4
        ? "crop-y"
        : top > 1e-4 || bottom > 1e-4
          ? "letterbox"
          : left > 1e-4 || right > 1e-4
            ? "pillarbox"
            : "none";
  return { viewportW, viewportH, video, letterbox: { top, bottom, left, right }, crop, kind };
}

export type MockPreviewContent = {
  author: string;
  caption: string;
  bio: string;
  avatarUrl: string;
};

export const EMPTY_MOCK_PREVIEW: MockPreviewContent = {
  author: "",
  caption: "",
  bio: "",
  avatarUrl: "",
};

function makePresetAvatarDataUrl(from: string, to: string, label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/></linearGradient></defs><rect width="96" height="96" rx="48" fill="url(#g)"/><text x="48" y="59" text-anchor="middle" font-family="-apple-system,PingFang SC,sans-serif" font-size="38" font-weight="700" fill="#fff">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const MOCK_PREVIEW_PRESETS: readonly {
  id: string;
  label: string;
  content: MockPreviewContent;
}[] = [
  {
    id: "talking-head",
    label: "口播博主",
    content: {
      author: "阿哲聊剪辑",
      caption: "3 分钟讲清楚为什么你的口播总没人看完，第 2 点 90% 的新手都踩坑！",
      bio: "#剪辑技巧 #口播干货 · 原声 · 阿哲聊剪辑",
      avatarUrl: makePresetAvatarDataUrl("#2563eb", "#0f172a", "哲"),
    },
  },
  {
    id: "commerce",
    label: "带货种草",
    content: {
      author: "好物严选小周",
      caption: "实测 30 天才敢推荐！这台桌面补光灯真的把废片救活了，今晚 8 点现货直发",
      bio: "#数码好物 #直播间同款 · 轻快背景音乐",
      avatarUrl: makePresetAvatarDataUrl("#ea580c", "#9a3412", "周"),
    },
  },
  {
    id: "vlog",
    label: "探店 Vlog",
    content: {
      author: "周末去哪吃",
      caption: "藏在老巷子里的手冲咖啡馆，窗边下午 4 点的光线太出片了，人均只要 38",
      bio: "#城市探店 #周末Vlog · Sunday Morning",
      avatarUrl: makePresetAvatarDataUrl("#059669", "#064e3b", "探"),
    },
  },
];

export function hasMockPreviewContent(mock?: Partial<MockPreviewContent>): boolean {
  if (!mock) return false;
  return Boolean(
    (mock.author ?? "").trim() ||
      (mock.caption ?? "").trim() ||
      (mock.bio ?? "").trim() ||
      (mock.avatarUrl ?? "").trim(),
  );
}

export type ResolvedUiElementDisplay = {
  text: string;
  secondaryText?: string;
  isCustom: boolean;
  avatarUrl?: string;
  avatarInitial?: string;
  showInlineAvatar?: boolean;
};

export function resolveUiElementDisplay(
  element: UiMockElement,
  platformId: string,
  mock?: Partial<MockPreviewContent>,
): ResolvedUiElementDisplay {
  const author = (mock?.author ?? "").trim();
  const cleanAuthor = author.replace(/^@+/, "");
  const caption = (mock?.caption ?? "").trim();
  const bio = (mock?.bio ?? "").trim();
  const avatarUrl = (mock?.avatarUrl ?? "").trim();
  const initial = cleanAuthor ? ([...cleanAuthor][0] ?? "") : "";
  const defaultText = element.label ?? "";

  switch (element.role) {
    case "avatar": {
      if (avatarUrl || initial) {
        return {
          text: defaultText,
          isCustom: true,
          avatarUrl: avatarUrl || undefined,
          avatarInitial: initial || undefined,
        };
      }
      return { text: defaultText, isCustom: false };
    }
    case "author": {
      const needsInlineAvatar =
        platformId === "wechat-channels" || platformId === "youtube-shorts";
      if (cleanAuthor) {
        const formatted =
          platformId === "xiaohongshu"
            ? `${cleanAuthor} · 关注`
            : platformId === "youtube-shorts"
              ? `@${cleanAuthor} · 订阅`
              : `@${cleanAuthor}`;
        return {
          text: formatted,
          isCustom: true,
          ...(needsInlineAvatar
            ? {
                showInlineAvatar: true,
                avatarUrl: avatarUrl || undefined,
                avatarInitial: initial || undefined,
              }
            : {}),
        };
      }
      if (avatarUrl && needsInlineAvatar) {
        return {
          text: defaultText,
          isCustom: true,
          showInlineAvatar: true,
          avatarUrl,
        };
      }
      return { text: defaultText, isCustom: false };
    }
    case "caption": {
      if (caption || bio) {
        return {
          text: caption || bio,
          secondaryText: caption && bio ? bio : undefined,
          isCustom: true,
        };
      }
      return { text: defaultText, isCustom: false };
    }
    case "title": {
      if (caption) {
        return { text: caption, isCustom: true };
      }
      return { text: defaultText, isCustom: false };
    }
    case "author-caption": {
      if (cleanAuthor || caption || bio) {
        const primary =
          [cleanAuthor ? `@${cleanAuthor}` : "", caption]
            .filter(Boolean)
            .join(" ") || bio;
        const secondary = (cleanAuthor || caption) && bio ? bio : undefined;
        return {
          text: primary,
          secondaryText: secondary,
          isCustom: true,
        };
      }
      return { text: defaultText, isCustom: false };
    }
    case "expanded-caption": {
      if (caption || bio || cleanAuthor) {
        const primary =
          [cleanAuthor ? `@${cleanAuthor}` : "", caption]
            .filter(Boolean)
            .join(" · ") || bio;
        const secondary = bio && (caption || cleanAuthor) ? bio : undefined;
        return {
          text: primary,
          secondaryText: secondary,
          isCustom: true,
        };
      }
      return { text: defaultText, isCustom: false };
    }
    default:
      return { text: defaultText, isCustom: false };
  }
}

export type FeedMockupSpec = {
  id: string;
  platformId: string;
  name: string;
  aspectRatio: number;
  aspectLabel: string;
  titleLines: 1 | 2;
  viewportKind: "mobile" | "desktop";
  columns: 2 | 3;
  totalSlots: number;
  defaultSlotIndex: number;
  overlayStyle:
    | "xhs"
    | "bili"
    | "douyin-grid"
    | "youtube"
    | "wx"
    | "ig-reels"
    | "yt-shorts";
  badgeText: string;
};

export const FEED_MOCKUPS: readonly FeedMockupSpec[] = [
  {
    id: "xhs-dual",
    platformId: "xiaohongshu",
    name: "小红书双列",
    aspectRatio: 3 / 4,
    aspectLabel: "3:4 竖图",
    titleLines: 2,
    viewportKind: "mobile",
    columns: 2,
    totalSlots: 6,
    defaultSlotIndex: 1,
    overlayStyle: "xhs",
    badgeText: "▶ 01:24",
  },
  {
    id: "douyin-grid",
    platformId: "douyin",
    name: "抖音主页 3 列",
    aspectRatio: 3 / 4,
    aspectLabel: "3:4 主页裁切",
    titleLines: 1,
    viewportKind: "mobile",
    columns: 3,
    totalSlots: 9,
    defaultSlotIndex: 1,
    overlayStyle: "douyin-grid",
    badgeText: "▷ 12.4w",
  },
  {
    id: "wx-feed",
    platformId: "wechat-channels",
    name: "视频号双列",
    aspectRatio: 6 / 7,
    aspectLabel: "6:7 封面",
    titleLines: 2,
    viewportKind: "mobile",
    columns: 2,
    totalSlots: 6,
    defaultSlotIndex: 0,
    overlayStyle: "wx",
    badgeText: "▶ 01:15",
  },
  {
    id: "bili-home",
    platformId: "bilibili",
    name: "B站首页推荐",
    aspectRatio: 16 / 9,
    aspectLabel: "16:9 横版",
    titleLines: 2,
    viewportKind: "desktop",
    columns: 3,
    totalSlots: 6,
    defaultSlotIndex: 1,
    overlayStyle: "bili",
    badgeText: "04:18",
  },
  {
    id: "yt-feed",
    platformId: "youtube",
    name: "YouTube 推荐流",
    aspectRatio: 16 / 9,
    aspectLabel: "16:9 横版",
    titleLines: 2,
    viewportKind: "desktop",
    columns: 3,
    totalSlots: 6,
    defaultSlotIndex: 1,
    overlayStyle: "youtube",
    badgeText: "8:42",
  },
  {
    id: "yt-shorts-grid",
    platformId: "youtube-shorts",
    name: "Shorts 推荐栏",
    aspectRatio: 9 / 16,
    aspectLabel: "9:16 竖版",
    titleLines: 2,
    viewportKind: "mobile",
    columns: 3,
    totalSlots: 6,
    defaultSlotIndex: 1,
    overlayStyle: "yt-shorts",
    badgeText: "18K",
  },
  {
    id: "ig-reels-grid",
    platformId: "instagram-reels",
    name: "Reels 主页 3 列",
    aspectRatio: 3 / 4,
    aspectLabel: "3:4 主页裁切",
    titleLines: 1,
    viewportKind: "mobile",
    columns: 3,
    totalSlots: 9,
    defaultSlotIndex: 1,
    overlayStyle: "ig-reels",
    badgeText: "▷ 24.8K",
  },
];

export function resolveFeedMockupForPlatform(
  platformId: string,
): FeedMockupSpec {
  return (
    FEED_MOCKUPS.find((item) => item.platformId === platformId) ??
    FEED_MOCKUPS[0]!
  );
}

export function getPlatform(id: string): PlatformProfile {
  return (
    PLATFORM_PROFILES.find((platform) => platform.id === id) ??
    PLATFORM_PROFILES[0]!
  );
}

/** Resolve a selected platform, including the "无遮挡" pure-source mode. */
export function resolvePlatformProfile(
  id: string,
  compW: number,
  compH: number,
): PlatformProfile {
  if (id !== NO_OCCLUSION_ID) return getPlatform(id);
  const base = PLATFORM_PROFILES[0]!;
  const w = Number.isFinite(compW) && compW > 0 ? Math.round(compW) : 1920;
  const h = Number.isFinite(compH) && compH > 0 ? Math.round(compH) : 1080;
  return {
    ...base,
    id: NO_OCCLUSION_ID,
    name: "无遮挡",
    shortName: "无遮挡",
    ratioLabel: "原始画幅",
    ratio: w / h,
    referenceFrame: `${w}×${h}`,
    dataConfidence: "derived",
    dataSource: "无遮挡模式：仅显示原始画面，不叠加平台 UI 遮挡与安全区。",
    dataSourceUrl: "",
    color: "#64748b",
    summary: "",
    safeZone: { x: 0, y: 0, w: 1, h: 1 },
    zones: [],
    uiElements: [],
  };
}

/** Serialize the profiles for exporting to AI / teammates. */
export function platformProfilesJson(): string {
  return JSON.stringify(
    {
      version: 3,
      checkedAt: "2026-12",
      coordinateSpace: "normalized 0..1 inside the target platform frame (viewport)",
      playbackPolicy: {
        fit: "contain",
        background: "black",
        UIOverlay: "platform UI is drawn over the full viewport; only zones intersecting the fitted video cover the video (letterbox/pillarbox areas show platform UI over black bars)",
      },
      profiles: PLATFORM_PROFILES,
    },
    null,
    2,
  );
}
