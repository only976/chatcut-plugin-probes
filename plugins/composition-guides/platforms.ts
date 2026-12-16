/**
 * Platform UI occlusion profiles.
 *
 * All coordinates are normalized (0..1) inside the *target platform frame*
 * (the cropped output frame, not the composition canvas). They describe where
 * platform-rendered UI (navigation, interaction rails, captions, comment bars,
 * player controls) commonly covers the picture. Platform apps change their UI
 * over time, so these are practical presets, not a guarantee of exact pixel
 * geometry for every app version.
 */
export type NormRect = { x: number; y: number; w: number; h: number };

export type OcclusionZone = {
  id: string;
  label: string;
  description: string;
  severity: "blocking" | "caution";
  rect: NormRect;
};

export type PlatformProfile = {
  id: string;
  name: string;
  shortName: string;
  ratioLabel: string;
  ratio: number; // width / height
  color: string;
  summary: string;
  safeZone: NormRect;
  zones: OcclusionZone[];
};

export const PLATFORM_PROFILES: PlatformProfile[] = [
  {
    id: "douyin",
    name: "抖音",
    shortName: "抖音",
    ratioLabel: "9:16",
    ratio: 9 / 16,
    color: "#111827",
    summary: "全屏竖版；右侧互动栏、底部作者/文案/音乐区和最底部导航最容易遮挡画面。",
    safeZone: { x: 0.06, y: 0.1, w: 0.72, h: 0.6 },
    zones: [
      {
        id: "top-status",
        label: "顶部状态/频道栏",
        description: "状态栏与顶部频道切换区，避免放关键标题或人脸上半部。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.08 },
      },
      {
        id: "right-actions",
        label: "右侧互动栏：头像/点赞/评论/收藏/分享",
        description: "竖排按钮固定在右侧中下部，主体和字幕尽量留在左侧安全区。",
        severity: "blocking",
        rect: { x: 0.82, y: 0.43, w: 0.18, h: 0.4 },
      },
      {
        id: "bottom-info",
        label: "底部作者/文案/音乐/标签",
        description: "作者名、视频文案、话题和音乐信息会覆盖底部左侧。",
        severity: "blocking",
        rect: { x: 0.03, y: 0.77, w: 0.79, h: 0.15 },
      },
      {
        id: "bottom-nav",
        label: "底部导航/输入区",
        description: "底部导航栏与评论输入入口。",
        severity: "blocking",
        rect: { x: 0, y: 0.92, w: 1, h: 0.08 },
      },
    ],
  },
  {
    id: "xiaohongshu",
    name: "小红书",
    shortName: "小红书",
    ratioLabel: "3:4",
    ratio: 3 / 4,
    color: "#ff2442",
    summary: "3:4 笔记信息流；右侧互动栏 + 底部标题/作者/评论入口 + 底部输入条。",
    safeZone: { x: 0.06, y: 0.1, w: 0.72, h: 0.56 },
    zones: [
      {
        id: "top-bar",
        label: "顶部状态/搜索栏",
        description: "状态栏和搜索/关注入口。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.09 },
      },
      {
        id: "right-actions",
        label: "右侧互动栏：赞/藏/评/享",
        description: "点赞、收藏、评论、分享按钮在右侧中下部。",
        severity: "blocking",
        rect: { x: 0.82, y: 0.48, w: 0.18, h: 0.4 },
      },
      {
        id: "bottom-caption",
        label: "底部标题/作者/评论入口",
        description: "笔记标题、作者信息与评论区入口覆盖底部。",
        severity: "blocking",
        rect: { x: 0.04, y: 0.75, w: 0.78, h: 0.18 },
      },
      {
        id: "bottom-comments",
        label: "评论区/输入条",
        description: "最底部的评论输入与互动条。",
        severity: "blocking",
        rect: { x: 0, y: 0.93, w: 1, h: 0.07 },
      },
    ],
  },
  {
    id: "wechat-channels",
    name: "微信视频号",
    shortName: "视频号",
    ratioLabel: "9:16",
    ratio: 9 / 16,
    color: "#07c160",
    summary: "全屏竖版；右侧点赞/评论/转发/推荐与底部作者/文案/音乐遮挡区。",
    safeZone: { x: 0.06, y: 0.1, w: 0.72, h: 0.62 },
    zones: [
      {
        id: "top-status",
        label: "顶部状态栏",
        description: "系统状态与顶部入口。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.07 },
      },
      {
        id: "right-actions",
        label: "右侧互动栏：赞/评/转/荐",
        description: "点赞、评论、转发、推荐按钮固定在右侧中下部。",
        severity: "blocking",
        rect: { x: 0.82, y: 0.45, w: 0.18, h: 0.39 },
      },
      {
        id: "bottom-info",
        label: "底部作者/文案/音乐",
        description: "作者、视频描述和音乐信息。",
        severity: "blocking",
        rect: { x: 0.04, y: 0.78, w: 0.78, h: 0.14 },
      },
      {
        id: "bottom-bar",
        label: "底部输入/推荐条",
        description: "底部评论输入与推荐入口。",
        severity: "blocking",
        rect: { x: 0, y: 0.93, w: 1, h: 0.07 },
      },
    ],
  },
  {
    id: "bilibili",
    name: "B站",
    shortName: "B站",
    ratioLabel: "16:9",
    ratio: 16 / 9,
    color: "#00a1d6",
    summary: "横屏播放页；底部进度条/控制栏与顶部标题栏，以及可能飘过的弹幕层。",
    safeZone: { x: 0.05, y: 0.08, w: 0.9, h: 0.78 },
    zones: [
      {
        id: "top-bar",
        label: "顶部标题/状态/弹幕按钮",
        description: "标题栏与顶部悬浮入口。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.08 },
      },
      {
        id: "danmaku",
        label: "弹幕悬浮区",
        description: "弹幕可能覆盖画面上半部，关键文字尽量避开。",
        severity: "caution",
        rect: { x: 0.02, y: 0.08, w: 0.96, h: 0.22 },
      },
      {
        id: "bottom-controls",
        label: "底部进度条/控制栏",
        description: "播放进度条、清晰度、全屏等控制条。",
        severity: "blocking",
        rect: { x: 0, y: 0.88, w: 1, h: 0.12 },
      },
    ],
  },
  {
    id: "youtube",
    name: "YouTube",
    shortName: "YouTube",
    ratioLabel: "16:9",
    ratio: 16 / 9,
    color: "#ff0033",
    summary: "横屏播放器；底部控制条、顶部提示和片尾推荐卡片。",
    safeZone: { x: 0.05, y: 0.06, w: 0.9, h: 0.78 },
    zones: [
      {
        id: "top-cards",
        label: "顶部信息/卡片提示区",
        description: "标题、稍后观看等顶部提示条。",
        severity: "caution",
        rect: { x: 0.02, y: 0, w: 0.96, h: 0.09 },
      },
      {
        id: "bottom-controls",
        label: "底部进度条/播放控制",
        description: "播放进度条、字幕、设置、全屏等控制栏。",
        severity: "blocking",
        rect: { x: 0, y: 0.86, w: 1, h: 0.14 },
      },
      {
        id: "end-screen",
        label: "片尾推荐/订阅卡片",
        description: "片尾建议视频与订阅卡片会覆盖右侧区域。",
        severity: "caution",
        rect: { x: 0.68, y: 0.35, w: 0.3, h: 0.45 },
      },
    ],
  },
  {
    id: "youtube-shorts",
    name: "YouTube Shorts",
    shortName: "Shorts",
    ratioLabel: "9:16",
    ratio: 9 / 16,
    color: "#ff0000",
    summary: "竖屏 Shorts；右侧互动栏、底部频道/标题区与底部导航。",
    safeZone: { x: 0.05, y: 0.1, w: 0.74, h: 0.62 },
    zones: [
      {
        id: "top-bar",
        label: "顶部 Shorts 标题/搜索/状态",
        description: "顶部导航与搜索入口。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.09 },
      },
      {
        id: "right-actions",
        label: "右侧 Like/Dislike/Comment/Share/Remix",
        description: "右侧竖排互动按钮。",
        severity: "blocking",
        rect: { x: 0.82, y: 0.43, w: 0.18, h: 0.41 },
      },
      {
        id: "bottom-info",
        label: "底部频道/标题/标签",
        description: "频道名、视频标题与话题标签。",
        severity: "blocking",
        rect: { x: 0.04, y: 0.78, w: 0.78, h: 0.14 },
      },
      {
        id: "bottom-nav",
        label: "底部导航栏",
        description: "Shorts 底部导航入口。",
        severity: "blocking",
        rect: { x: 0, y: 0.93, w: 1, h: 0.07 },
      },
    ],
  },
  {
    id: "instagram-reels",
    name: "Instagram Reels",
    shortName: "Reels",
    ratioLabel: "9:16",
    ratio: 9 / 16,
    color: "#c13584",
    summary: "竖屏 Reels；右侧点赞/评论/分享/收藏，底部头像/文案/音频与导航。",
    safeZone: { x: 0.05, y: 0.1, w: 0.74, h: 0.62 },
    zones: [
      {
        id: "top-bar",
        label: "顶部 Reels/相机/状态",
        description: "顶部入口与状态栏。",
        severity: "blocking",
        rect: { x: 0, y: 0, w: 1, h: 0.08 },
      },
      {
        id: "right-actions",
        label: "右侧 Like/Comment/Share/Save",
        description: "右侧竖排互动按钮。",
        severity: "blocking",
        rect: { x: 0.82, y: 0.45, w: 0.18, h: 0.39 },
      },
      {
        id: "bottom-info",
        label: "底部头像/文案/音频",
        description: "作者、文案与音频信息区。",
        severity: "blocking",
        rect: { x: 0.04, y: 0.77, w: 0.78, h: 0.15 },
      },
      {
        id: "bottom-nav",
        label: "底部导航栏",
        description: "Instagram 底部导航栏。",
        severity: "blocking",
        rect: { x: 0, y: 0.93, w: 1, h: 0.07 },
      },
    ],
  },
];

export const DEFAULT_PLATFORM_ID = "douyin";

export function getPlatform(id: string): PlatformProfile {
  return (
    PLATFORM_PROFILES.find((platform) => platform.id === id) ??
    PLATFORM_PROFILES[0]!
  );
}

/** Serialize the profiles for exporting to AI / teammates. */
export function platformProfilesJson(): string {
  return JSON.stringify(
    {
      version: 1,
      coordinateSpace: "normalized 0..1 inside the target platform frame",
      profiles: PLATFORM_PROFILES,
    },
    null,
    2,
  );
}
