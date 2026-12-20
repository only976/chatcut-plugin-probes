import { z } from "zod";

export const CLIP_COLORS = [
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "pink",
  "brown",
  "gray",
] as const;

export type ClipColor = (typeof CLIP_COLORS)[number];

export const CLIP_COLOR_META: Readonly<
  Record<ClipColor, { label: string; hex: string }>
> = {
  orange: { label: "橙色", hex: "#B85216" },
  yellow: { label: "黄色", hex: "#D4AC2B" },
  green: { label: "绿色", hex: "#2C7E55" },
  teal: { label: "青色", hex: "#1B7D80" },
  blue: { label: "蓝色", hex: "#2D6EB5" },
  purple: { label: "紫色", hex: "#7A51A8" },
  pink: { label: "粉色", hex: "#B04677" },
  brown: { label: "棕色", hex: "#7C5840" },
  gray: { label: "灰色", hex: "#5E646E" },
};

export const MARKER_COLORS = [
  "blue",
  "cyan",
  "fuchsia",
  "green",
  "pink",
  "purple",
  "red",
  "yellow",
] as const;

export type MarkerColor = (typeof MARKER_COLORS)[number];

export const MARKER_COLOR_META: Readonly<
  Record<MarkerColor, { label: string; hex: string }>
> = {
  blue: { label: "蓝", hex: "#3b82f6" },
  cyan: { label: "青", hex: "#06b6d4" },
  fuchsia: { label: "洋红", hex: "#d946ef" },
  green: { label: "绿", hex: "#10b981" },
  pink: { label: "粉", hex: "#ec4899" },
  purple: { label: "紫", hex: "#8b5cf6" },
  red: { label: "红", hex: "#ef4444" },
  yellow: { label: "黄", hex: "#eab308" },
};

export const pipCornerSchema = z.enum([
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
]);

export type PipCorner = z.infer<typeof pipCornerSchema>;

export const atomicCommandIdSchema = z.enum([
  // Visual / Transform
  "fill-frame",
  "fit-frame",
  "center-frame",
  "reset-transform",
  "scale-percent",
  "pip-corner",
  "flip-h",
  "flip-v",
  "rotate-cw",
  "rotate-ccw",
  "rotate-set",
  "opacity-set",
  "border-radius-set",
  "clear-crop",
  "video-fades",
  // Audio
  "duck-bg",
  "volume-delta",
  "reset-volume",
  "mute-toggle",
  "audio-fades",
  "pan-set",
  "track-mute-toggle",
  "track-solo-toggle",
  "track-lock-toggle",
  // Timeline & Speed
  "align-playhead-start",
  "align-playhead-end",
  "close-gaps",
  "set-duration-sec",
  "set-speed",
  "toggle-reverse",
  "nudge-clips",
  "jump-sel-start",
  "jump-sel-end",
  "jump-timeline-start",
  "jump-timeline-end",
  // Labels & Markers
  "set-clip-color",
  "add-marker",
  "clear-markers",
  // AI
  "ai-prompt",
]);

export type AtomicCommandId = z.infer<typeof atomicCommandIdSchema>;

export type CommandCategory =
  | "visual"
  | "audio"
  | "timeline"
  | "label"
  | "ai";

export type CommandGroupFilter =
  | "all"
  | "favorites"
  | "visual"
  | "audio"
  | "timeline"
  | "label"
  | "macros"
  | "presets"
  | "ai";

export const GROUP_FILTER_TABS: readonly {
  id: CommandGroupFilter;
  label: string;
}[] = [
  { id: "all", label: "全部" },
  { id: "favorites", label: "收藏" },
  { id: "macros", label: "用户宏" },
  { id: "presets", label: "属性预设" },
  { id: "visual", label: "画面构图" },
  { id: "audio", label: "音频混音" },
  { id: "timeline", label: "时间线与速度" },
  { id: "label", label: "色标与标记" },
  { id: "ai", label: "AI 快捷" },
];

export const commandParamsSchema = z.object({
  scalePct: z.number().min(10).max(400).optional(),
  corner: pipCornerSchema.optional(),
  marginPx: z.number().min(0).max(400).optional(),
  borderRadiusPx: z.number().min(0).max(400).optional(),
  degrees: z.number().min(-360).max(360).optional(),
  opacityPct: z.number().min(0).max(100).optional(),
  fadeFrames: z.number().int().min(0).max(120).optional(),
  duckDb: z.number().min(-60).max(0).optional(),
  deltaDb: z.number().min(-48).max(48).optional(),
  pan: z.number().min(-1).max(1).optional(),
  durationSec: z.number().min(0.05).max(3600).optional(),
  speedRate: z.number().min(0.25).max(4).optional(),
  nudgeFrames: z.number().int().min(-3600).max(3600).optional(),
  clipColor: z.union([z.enum(CLIP_COLORS), z.literal("clear")]).optional(),
  markerColor: z.enum(MARKER_COLORS).optional(),
  markerText: z.string().max(300).optional(),
  promptText: z.string().max(2000).optional(),
});

export type CommandParams = z.infer<typeof commandParamsSchema>;

export const macroStepSchema = z.object({
  id: z.string().min(1).max(64),
  commandId: atomicCommandIdSchema,
  params: commandParamsSchema.optional(),
});

export type MacroStep = z.infer<typeof macroStepSchema>;

export const shortcutModifierSchema = z.enum([
  "primary",
  "control",
  "alt",
  "shift",
  "meta",
]);

export type ShortcutMod = z.infer<typeof shortcutModifierSchema>;

export const shortcutSpecSchema = z.object({
  code: z.string().min(1).max(32),
  modifiers: z.array(shortcutModifierSchema).max(4),
});

export type ShortcutSpec = z.infer<typeof shortcutSpecSchema>;

export const userMacroSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(60),
  alias: z.string().max(24).default(""),
  description: z.string().max(200).default(""),
  color: z.string().max(24).default("#3b82f6"),
  steps: z.array(macroStepSchema).min(1).max(20),
  pinnedToDeck: z.boolean().default(true),
  pinnedToContextMenu: z.boolean().default(true),
  pinnedToToolbar: z.boolean().default(false),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
});

export type UserMacro = z.infer<typeof userMacroSchema>;

export const attributePresetSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(60),
  sourceItemName: z.string().max(120).default(""),
  sourceItemType: z.string().max(32).default(""),
  color: z.string().max(24).default("#8b5cf6"),
  visual: z
    .object({
      widthRatio: z.number().positive(),
      heightRatio: z.number().positive(),
      leftRatio: z.number(),
      topRatio: z.number(),
      rotation: z.number(),
      flipHorizontal: z.boolean().optional(),
      flipVertical: z.boolean().optional(),
      opacity: z.number().min(0).max(1).optional(),
      borderRadius: z.number().min(0).optional(),
      blendingMode: z.string().optional(),
      crop: z
        .object({
          enabled: z.boolean(),
          left: z.number(),
          right: z.number(),
          top: z.number(),
          bottom: z.number(),
        })
        .optional(),
      fadeInDurationFrames: z.number().int().min(0).optional(),
      fadeOutDurationFrames: z.number().int().min(0).optional(),
    })
    .optional(),
  audio: z
    .object({
      volumeEnabled: z.boolean().optional(),
      volumeLevel: z.number().optional(),
      pan: z.number().optional(),
      fadeInDurationFrames: z.number().int().min(0).optional(),
      fadeOutDurationFrames: z.number().int().min(0).optional(),
      speedRate: z.number().positive().optional(),
    })
    .optional(),
  pinnedToDeck: z.boolean().default(true),
  pinnedToContextMenu: z.boolean().default(true),
  createdAt: z.number().int().nonnegative(),
});

export type AttributePreset = z.infer<typeof attributePresetSchema>;

export const pinnedToolbarTargetSchema = z.union([
  z.object({ kind: z.literal("command"), id: atomicCommandIdSchema }),
  z.object({ kind: z.literal("macro"), id: z.string().min(1).max(64) }),
  z.object({ kind: z.literal("preset"), id: z.string().min(1).max(64) }),
]);

export type PinnedToolbarTarget = z.infer<typeof pinnedToolbarTargetSchema>;

export const quickActionsConfigSchema = z.object({
  favorites: z.array(z.string()).max(60),
  shortcuts: z.record(z.string(), shortcutSpecSchema),
  launcherShortcut: shortcutSpecSchema.optional(),
  toolbarPins: z.array(pinnedToolbarTargetSchema).max(2),
  defaultParams: commandParamsSchema.optional(),
});

export type QuickActionsConfig = z.infer<typeof quickActionsConfigSchema>;

export const usageEntrySchema = z.object({
  key: z.string(),
  count: z.number().int().nonnegative(),
  lastUsedAt: z.number().int().nonnegative(),
});

export type UsageEntry = z.infer<typeof usageEntrySchema>;

export const quickActionsStateSchema = z.object({
  config: quickActionsConfigSchema,
  macros: z.array(userMacroSchema),
  presets: z.array(attributePresetSchema),
  usage: z.record(z.string(), usageEntrySchema),
});

export type QuickActionsState = z.infer<typeof quickActionsStateSchema>;

export const presetApplyScopeSchema = z.enum(["all", "visual", "audio"]);
export type PresetApplyScope = z.infer<typeof presetApplyScopeSchema>;

export type ExecutionResult = {
  ok: boolean;
  updatedCount: number;
  message: string;
  affectedItemIds?: string[];
};

export type CommandParamField =
  | {
      key: keyof CommandParams;
      label: string;
      kind: "number";
      min: number;
      max: number;
      step: number;
      unit?: string;
      defaultValue: number;
    }
  | {
      key: "clipColor";
      label: string;
      kind: "clipColor";
      defaultValue: ClipColor | "clear";
    }
  | {
      key: "markerColor";
      label: string;
      kind: "markerColor";
      defaultValue: MarkerColor;
    }
  | {
      key: "corner";
      label: string;
      kind: "corner";
      defaultValue: PipCorner;
    }
  | {
      key: "markerText" | "promptText";
      label: string;
      kind: "text";
      placeholder: string;
      defaultValue: string;
    };

export type TargetRequirement =
  | "none"
  | "any-item"
  | "visual-item"
  | "audio-item"
  | "speed-item"
  | "multi-item";

export type AtomicCommandDef = {
  id: AtomicCommandId;
  category: CommandCategory;
  title: string;
  subtitle: string;
  keywords: readonly string[];
  pinyin: string;
  accent: string;
  execution: "host" | "client";
  requirement: TargetRequirement;
  paramFields?: readonly CommandParamField[];
  defaultParams?: CommandParams;
  inlineHint?: string;
};

export const ATOMIC_COMMANDS: readonly AtomicCommandDef[] = [
  // Visual / Transform
  {
    id: "fill-frame",
    category: "visual",
    title: "撑满画布 (Fill)",
    subtitle: "按比例放大并居中铺满当前画幅，消除上下/左右黑边",
    keywords: ["fill frame", "cover", "crop", "scale to fill", "去黑边", "铺满", "全屏"],
    pinyin: "cmhb qhb pm",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
  },
  {
    id: "fit-frame",
    category: "visual",
    title: "完整适应画布 (Fit)",
    subtitle: "等比缩放使整张画面完整落入画布内并居中",
    keywords: ["fit frame", "contain", "reset size", "适应", "完整", "居中"],
    pinyin: "wzsy syhb",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
  },
  {
    id: "center-frame",
    category: "visual",
    title: "画面居中",
    subtitle: "保持当前缩放尺寸不变，将画面位置对齐画布正中心",
    keywords: ["center", "align center", "居中", "对齐中心"],
    pinyin: "hmjz jz",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
  },
  {
    id: "reset-transform",
    category: "visual",
    title: "重置变换与裁剪",
    subtitle: "归零旋转/镜像/圆角/裁剪，恢复 100% 不透明度并适应画布",
    keywords: ["reset transform", "reset", "clear transform", "恢复默认", "重置"],
    pinyin: "czbh cj",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
  },
  {
    id: "scale-percent",
    category: "visual",
    title: "按比例缩放 (跳切放大)",
    subtitle: "围绕画面中心按百分比缩放（如 110% 跳切机位感）",
    keywords: ["scale", "zoom", "punch in", "jump cut", "放大", "缩放", "跳切"],
    pinyin: "ablsf sf tqfd",
    accent: "#0284c7",
    execution: "host",
    requirement: "visual-item",
    inlineHint: "如 scale 115",
    defaultParams: { scalePct: 110 },
    paramFields: [
      {
        key: "scalePct",
        label: "缩放",
        kind: "number",
        min: 10,
        max: 400,
        step: 5,
        unit: "%",
        defaultValue: 110,
      },
    ],
  },
  {
    id: "pip-corner",
    category: "visual",
    title: "画中画角标 (PiP)",
    subtitle: "缩放到角落小窗，自动加边距与圆角，适合口播/演示",
    keywords: ["pip", "picture in picture", "corner", "画中画", "小窗", "角标"],
    pinyin: "hzh jb pip",
    accent: "#6366f1",
    execution: "host",
    requirement: "visual-item",
    inlineHint: "如 pip 36",
    defaultParams: {
      corner: "top-right",
      scalePct: 36,
      marginPx: 48,
      borderRadiusPx: 16,
    },
    paramFields: [
      {
        key: "corner",
        label: "角落",
        kind: "corner",
        defaultValue: "top-right",
      },
      {
        key: "scalePct",
        label: "大小",
        kind: "number",
        min: 15,
        max: 80,
        step: 2,
        unit: "%",
        defaultValue: 36,
      },
      {
        key: "marginPx",
        label: "边距",
        kind: "number",
        min: 0,
        max: 240,
        step: 8,
        unit: "px",
        defaultValue: 48,
      },
      {
        key: "borderRadiusPx",
        label: "圆角",
        kind: "number",
        min: 0,
        max: 120,
        step: 4,
        unit: "px",
        defaultValue: 16,
      },
    ],
  },
  {
    id: "flip-h",
    category: "visual",
    title: "水平镜像翻转",
    subtitle: "切换画面左右镜像（Flip Horizontal）",
    keywords: ["flip horizontal", "mirror", "左右翻转", "镜像"],
    pinyin: "spjx fz",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
  },
  {
    id: "flip-v",
    category: "visual",
    title: "垂直镜像翻转",
    subtitle: "切换画面上下翻转（Flip Vertical）",
    keywords: ["flip vertical", "upside down", "上下翻转"],
    pinyin: "czjx fz",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
  },
  {
    id: "rotate-cw",
    category: "visual",
    title: "顺时针旋转 90°",
    subtitle: "将选中画面向右旋转 90 度",
    keywords: ["rotate 90", "clockwise", "右转", "顺时针"],
    pinyin: "sszxz xz",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
  },
  {
    id: "rotate-ccw",
    category: "visual",
    title: "逆时针旋转 90°",
    subtitle: "将选中画面向左旋转 90 度",
    keywords: ["rotate -90", "counter clockwise", "左转", "逆时针"],
    pinyin: "nszxz xz",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
  },
  {
    id: "rotate-set",
    category: "visual",
    title: "设置旋转角度",
    subtitle: "直接指定旋转角度（支持输入如 rotate 15 或 rotate -3）",
    keywords: ["rotate", "angle", "旋转", "角度"],
    pinyin: "szxz jd",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
    inlineHint: "如 rotate 5",
    defaultParams: { degrees: 0 },
    paramFields: [
      {
        key: "degrees",
        label: "角度",
        kind: "number",
        min: -360,
        max: 360,
        step: 1,
        unit: "°",
        defaultValue: 0,
      },
    ],
  },
  {
    id: "opacity-set",
    category: "visual",
    title: "设置不透明度",
    subtitle: "批量设置画面不透明度百分比（0–100%）",
    keywords: ["opacity", "alpha", "transparency", "透明度", "不透明"],
    pinyin: "szbtmd tmd",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
    inlineHint: "如 opacity 75",
    defaultParams: { opacityPct: 80 },
    paramFields: [
      {
        key: "opacityPct",
        label: "不透明度",
        kind: "number",
        min: 0,
        max: 100,
        step: 5,
        unit: "%",
        defaultValue: 80,
      },
    ],
  },
  {
    id: "border-radius-set",
    category: "visual",
    title: "设置画面圆角",
    subtitle: "为画中画或图片卡设置圆角像素",
    keywords: ["border radius", "rounded", "corner radius", "圆角"],
    pinyin: "szhmyj yj",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
    inlineHint: "如 radius 24",
    defaultParams: { borderRadiusPx: 20 },
    paramFields: [
      {
        key: "borderRadiusPx",
        label: "圆角",
        kind: "number",
        min: 0,
        max: 400,
        step: 4,
        unit: "px",
        defaultValue: 20,
      },
    ],
  },
  {
    id: "clear-crop",
    category: "visual",
    title: "清除画面裁剪",
    subtitle: "关闭并重置选中视觉片段的上下左右裁剪框",
    keywords: ["clear crop", "uncrop", "去裁剪", "清除裁剪"],
    pinyin: "qccj cj",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
  },
  {
    id: "video-fades",
    category: "visual",
    title: "添加画面淡入淡出",
    subtitle: "为视觉片段首尾添加指定帧数的平滑淡入淡出",
    keywords: ["video fade", "dissolve", "opacity fade", "画面淡变", "渐显"],
    pinyin: "tjhm drdc",
    accent: "#0ea5e9",
    execution: "host",
    requirement: "visual-item",
    inlineHint: "如 vfade 6",
    defaultParams: { fadeFrames: 6 },
    paramFields: [
      {
        key: "fadeFrames",
        label: "淡变帧数",
        kind: "number",
        min: 0,
        max: 120,
        step: 1,
        unit: "f",
        defaultValue: 6,
      },
    ],
  },

  // Audio
  {
    id: "duck-bg",
    category: "audio",
    title: "压低背景音量 (Duck)",
    subtitle: "把选中音频设为指定 dB 并启用音量（覆盖音量包络）",
    keywords: ["duck", "bgm", "volume", "gain", "db", "压低", "背景音", "音量"],
    pinyin: "ydbjyl bgm yd",
    accent: "#10b981",
    execution: "host",
    requirement: "audio-item",
    inlineHint: "如 duck -18",
    defaultParams: { duckDb: -12 },
    paramFields: [
      {
        key: "duckDb",
        label: "目标电平",
        kind: "number",
        min: -60,
        max: 0,
        step: 1,
        unit: "dB",
        defaultValue: -12,
      },
    ],
  },
  {
    id: "volume-delta",
    category: "audio",
    title: "音量相对增减 (±dB)",
    subtitle: "在当前音量基础上整体提升或压低 dB（默认 +3 dB）",
    keywords: ["volume delta", "boost", "attenuate", "gain up", "gain down", "调大", "调小", "增益"],
    pinyin: "ylxdzj zj yl",
    accent: "#10b981",
    execution: "host",
    requirement: "audio-item",
    inlineHint: "如 gain -3 或 gain 6",
    defaultParams: { deltaDb: 3 },
    paramFields: [
      {
        key: "deltaDb",
        label: "变化量",
        kind: "number",
        min: -48,
        max: 48,
        step: 1,
        unit: "dB",
        defaultValue: 3,
      },
    ],
  },
  {
    id: "reset-volume",
    category: "audio",
    title: "恢复原音量 (0 dB)",
    subtitle: "将选中音频归零至 0 dB、解除静音并清除分贝关键帧",
    keywords: ["reset volume", "0db", "unity gain", "恢复音量", "归零"],
    pinyin: "hfyyl gl 0db",
    accent: "#10b981",
    execution: "host",
    requirement: "audio-item",
  },
  {
    id: "mute-toggle",
    category: "audio",
    title: "智能静音 / 启用切换",
    subtitle: "只要有选中片段处于启用就全部禁用，全禁用则全部恢复启用",
    keywords: ["mute", "disable", "enable", "toggle", "静音", "禁用", "开关"],
    pinyin: "znjy qh jy",
    accent: "#10b981",
    execution: "host",
    requirement: "any-item",
  },
  {
    id: "audio-fades",
    category: "audio",
    title: "添加音频淡入淡出",
    subtitle: "为选中音频片段首尾加上指定帧数淡入淡出，消除切口爆音",
    keywords: ["audio fade", "fade in out", "declick", "淡入淡出", "防爆音"],
    pinyin: "tjyp drdc",
    accent: "#10b981",
    execution: "host",
    requirement: "audio-item",
    inlineHint: "如 fade 4",
    defaultParams: { fadeFrames: 4 },
    paramFields: [
      {
        key: "fadeFrames",
        label: "淡变帧数",
        kind: "number",
        min: 0,
        max: 120,
        step: 1,
        unit: "f",
        defaultValue: 4,
      },
    ],
  },
  {
    id: "pan-set",
    category: "audio",
    title: "设置声道平衡 (Pan)",
    subtitle: "-1 全左 / 0 居中 / +1 全右",
    keywords: ["pan", "stereo", "left", "right", "声相", "声道", "平衡"],
    pinyin: "szsdph pan",
    accent: "#10b981",
    execution: "host",
    requirement: "audio-item",
    inlineHint: "如 pan -0.5",
    defaultParams: { pan: 0 },
    paramFields: [
      {
        key: "pan",
        label: "声像",
        kind: "number",
        min: -1,
        max: 1,
        step: 0.1,
        defaultValue: 0,
      },
    ],
  },
  {
    id: "track-mute-toggle",
    category: "audio",
    title: "切换所在轨道静音 (Track Mute)",
    subtitle: "切换选中片段所在轨道的整体静音状态",
    keywords: ["track mute", "mute track", "轨道静音"],
    pinyin: "qhgdjy gdjy",
    accent: "#059669",
    execution: "host",
    requirement: "any-item",
  },
  {
    id: "track-solo-toggle",
    category: "audio",
    title: "切换所在轨道独奏 (Track Solo)",
    subtitle: "切换选中片段所在音轨的 Solo 独奏状态",
    keywords: ["track solo", "solo", "独奏", "轨道独奏"],
    pinyin: "qhgddz solo",
    accent: "#059669",
    execution: "host",
    requirement: "audio-item",
  },
  {
    id: "track-lock-toggle",
    category: "audio",
    title: "锁定 / 解锁所在轨道",
    subtitle: "切换选中片段所在轨道的锁定状态，防误触",
    keywords: ["track lock", "lock", "锁定轨道", "解锁"],
    pinyin: "sdgd lock",
    accent: "#059669",
    execution: "host",
    requirement: "any-item",
  },

  // Timeline & Speed
  {
    id: "align-playhead-start",
    category: "timeline",
    title: "起点对齐到播放头",
    subtitle: "保持选中片段间相对间隔，将最早入点移至播放头位置",
    keywords: ["align playhead", "snap start", "move to playhead", "对齐", "播放头"],
    pinyin: "qddq bft dq",
    accent: "#f59e0b",
    execution: "host",
    requirement: "any-item",
  },
  {
    id: "align-playhead-end",
    category: "timeline",
    title: "尾端对齐到播放头",
    subtitle: "保持选中片段间相对间隔，将最晚出点对齐到播放头（做卡点/收尾神技）",
    keywords: ["align end", "end to playhead", "tail align", "尾端对齐", "结尾对齐"],
    pinyin: "wddq bft",
    accent: "#f59e0b",
    execution: "host",
    requirement: "any-item",
  },
  {
    id: "close-gaps",
    category: "timeline",
    title: "消除选中片段间空隙",
    subtitle: "按轨道把选中的多个片段首尾紧贴排列，清除中间空隙",
    keywords: ["close gaps", "ripple pack", "remove gaps", "消空隙", "紧贴", "无缝"],
    pinyin: "xckx kx jt",
    accent: "#f59e0b",
    execution: "host",
    requirement: "multi-item",
  },
  {
    id: "set-duration-sec",
    category: "timeline",
    title: "批量设置片段时长 (秒)",
    subtitle: "把选中片段的时长统一设为指定秒数（图片/字卡卡点常用）",
    keywords: ["duration", "length", "seconds", "时长", "秒数", "统一时长"],
    pinyin: "szpdsc sc",
    accent: "#f59e0b",
    execution: "host",
    requirement: "any-item",
    inlineHint: "如 dur 2.5",
    defaultParams: { durationSec: 2.5 },
    paramFields: [
      {
        key: "durationSec",
        label: "时长",
        kind: "number",
        min: 0.1,
        max: 600,
        step: 0.5,
        unit: "s",
        defaultValue: 2.5,
      },
    ],
  },
  {
    id: "set-speed",
    category: "timeline",
    title: "设置恒定变速 (Speed)",
    subtitle: "调整视频/音频/GIF/MG 播放倍速并按比例重算时间线时长",
    keywords: ["speed", "rate", "fast", "slow", "变速", "倍速", "快放", "慢放"],
    pinyin: "szbs bs speed",
    accent: "#f59e0b",
    execution: "host",
    requirement: "speed-item",
    inlineHint: "如 speed 1.5",
    defaultParams: { speedRate: 1.5 },
    paramFields: [
      {
        key: "speedRate",
        label: "倍速",
        kind: "number",
        min: 0.25,
        max: 4,
        step: 0.25,
        unit: "x",
        defaultValue: 1.5,
      },
    ],
  },
  {
    id: "toggle-reverse",
    category: "timeline",
    title: "切换片段倒放 (Reverse)",
    subtitle: "在正放与倒放之间切换选中音视频片段方向",
    keywords: ["reverse", "backward", "倒放", "反向"],
    pinyin: "qhpddf df",
    accent: "#f59e0b",
    execution: "host",
    requirement: "speed-item",
  },
  {
    id: "nudge-clips",
    category: "timeline",
    title: "按帧微移片段 (±Frames)",
    subtitle: "将选中片段整体向左或向右移动指定帧数",
    keywords: ["nudge", "shift", "move frames", "微移", "偏移", "移动帧"],
    pinyin: "azwy wy",
    accent: "#f59e0b",
    execution: "host",
    requirement: "any-item",
    inlineHint: "如 nudge 10 或 nudge -5",
    defaultParams: { nudgeFrames: 5 },
    paramFields: [
      {
        key: "nudgeFrames",
        label: "偏移帧数",
        kind: "number",
        min: -1800,
        max: 1800,
        step: 1,
        unit: "f",
        defaultValue: 5,
      },
    ],
  },
  {
    id: "jump-sel-start",
    category: "timeline",
    title: "跳到选中片段起点",
    subtitle: "将播放头跳转到选中片段的最早入点",
    keywords: ["jump start", "seek selection", "跳到起点", "跳转入点"],
    pinyin: "tdqd tz",
    accent: "#d97706",
    execution: "client",
    requirement: "any-item",
  },
  {
    id: "jump-sel-end",
    category: "timeline",
    title: "跳到选中片段结尾",
    subtitle: "将播放头跳转到选中片段的最晚出点",
    keywords: ["jump end", "seek end", "跳到结尾", "跳转出点"],
    pinyin: "tdjw tz",
    accent: "#d97706",
    execution: "client",
    requirement: "any-item",
  },
  {
    id: "jump-timeline-start",
    category: "timeline",
    title: "跳回时间线片头 (00:00)",
    subtitle: "播放头立即回到第 0 帧",
    keywords: ["home", "timeline start", "beginning", "片头", "回到开头"],
    pinyin: "thpt kt",
    accent: "#d97706",
    execution: "client",
    requirement: "none",
  },
  {
    id: "jump-timeline-end",
    category: "timeline",
    title: "跳到时间线片尾",
    subtitle: "播放头跳转到当前时间线最后一个片段末尾",
    keywords: ["end", "timeline end", "片尾", "最后"],
    pinyin: "tdpw pw",
    accent: "#d97706",
    execution: "client",
    requirement: "none",
  },

  // Labels & Markers
  {
    id: "set-clip-color",
    category: "label",
    title: "设置片段色标 (Clip Color)",
    subtitle: "批量给选中片段打上颜色标签（支持 9 种规范色标或清除）",
    keywords: ["clip color", "label", "tag color", "色标", "颜色", "标签"],
    pinyin: "szpdsb sb ys",
    accent: "#ec4899",
    execution: "host",
    requirement: "any-item",
    defaultParams: { clipColor: "purple" },
    paramFields: [
      {
        key: "clipColor",
        label: "色标",
        kind: "clipColor",
        defaultValue: "purple",
      },
    ],
  },
  {
    id: "add-marker",
    category: "label",
    title: "在播放头添加带文标记",
    subtitle: "在当前帧添加一个原生时间线 Marker（支持参数输入文字，如 marker 高光）",
    keywords: ["add marker", "marker", "note", "标记", "打点", "高光"],
    pinyin: "tjbj bj",
    accent: "#ec4899",
    execution: "host",
    requirement: "none",
    inlineHint: "如 marker 待调色",
    defaultParams: { markerColor: "yellow", markerText: "快捷标记" },
    paramFields: [
      {
        key: "markerColor",
        label: "颜色",
        kind: "markerColor",
        defaultValue: "yellow",
      },
      {
        key: "markerText",
        label: "内容",
        kind: "text",
        placeholder: "标记说明，如：此处加音效",
        defaultValue: "快捷标记",
      },
    ],
  },
  {
    id: "clear-markers",
    category: "label",
    title: "清空当前时间线标记",
    subtitle: "移除当前时间线上的普通时间点标记（保留审片批注）",
    keywords: ["clear markers", "remove markers", "清除标记", "清空标记"],
    pinyin: "qkbj qcbj",
    accent: "#db2777",
    execution: "host",
    requirement: "none",
  },

  // AI Quick Dispatch
  {
    id: "ai-prompt",
    category: "ai",
    title: "带选中上下文派单给 AI",
    subtitle: "自动附带当前选中片段名、时间码与播放头位置，直接发给 ChatCut AI 执行",
    keywords: ["ai", "agent", "ask", "prompt", "派单", "问ai", "让ai改"],
    pinyin: "ai pd",
    accent: "#8b5cf6",
    execution: "client",
    requirement: "none",
    inlineHint: "如 ai 把这些片段加个胶片感转场",
    defaultParams: { promptText: "帮我优化当前选中片段的节奏、衔接淡变和音量平衡。" },
    paramFields: [
      {
        key: "promptText",
        label: "指令",
        kind: "text",
        placeholder: "告诉 AI 对当前选中片段或播放头处做什么",
        defaultValue: "帮我优化当前选中片段的节奏、衔接淡变和音量平衡。",
      },
    ],
  },
];

export const ATOMIC_COMMAND_MAP: Readonly<Record<AtomicCommandId, AtomicCommandDef>> =
  Object.fromEntries(ATOMIC_COMMANDS.map((cmd) => [cmd.id, cmd])) as Record<
    AtomicCommandId,
    AtomicCommandDef
  >;

export const DEFAULT_MACROS: UserMacro[] = [
  {
    id: "macro-pip-entry",
    name: "口播画中画入场",
    alias: "pip",
    description: "缩到右上角小窗 + 6帧平滑淡入淡出 + 紫色标记",
    color: "#7A51A8",
    steps: [
      {
        id: "s1",
        commandId: "pip-corner",
        params: { corner: "top-right", scalePct: 36, marginPx: 48, borderRadiusPx: 16 },
      },
      { id: "s2", commandId: "video-fades", params: { fadeFrames: 6 } },
      { id: "s3", commandId: "set-clip-color", params: { clipColor: "purple" } },
    ],
    pinnedToDeck: true,
    pinnedToContextMenu: true,
    pinnedToToolbar: false,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: "macro-bgm-bed",
    name: "BGM 铺底标准套",
    alias: "bgm",
    description: "压低到 -18 dB + 首尾 15 帧淡入淡出 + 绿色标记",
    color: "#2C7E55",
    steps: [
      { id: "s1", commandId: "duck-bg", params: { duckDb: -18 } },
      { id: "s2", commandId: "audio-fades", params: { fadeFrames: 15 } },
      { id: "s3", commandId: "set-clip-color", params: { clipColor: "green" } },
    ],
    pinnedToDeck: true,
    pinnedToContextMenu: true,
    pinnedToToolbar: false,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: "macro-jump-cut-110",
    name: "跳切防呆放大 110%",
    alias: "jump",
    description: "画面居中推近 110% 消除口播硬切跳帧 + 2 帧防爆音淡变 + 橙色标记",
    color: "#B85216",
    steps: [
      { id: "s1", commandId: "scale-percent", params: { scalePct: 110 } },
      { id: "s2", commandId: "audio-fades", params: { fadeFrames: 2 } },
      { id: "s3", commandId: "set-clip-color", params: { clipColor: "orange" } },
    ],
    pinnedToDeck: true,
    pinnedToContextMenu: true,
    pinnedToToolbar: false,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: "macro-fill-clean",
    name: "一键撑满去黑边",
    alias: "fill",
    description: "清除旧裁剪 + 等比放大铺满画布 + 青色标记",
    color: "#1B7D80",
    steps: [
      { id: "s1", commandId: "clear-crop" },
      { id: "s2", commandId: "fill-frame" },
      { id: "s3", commandId: "set-clip-color", params: { clipColor: "teal" } },
    ],
    pinnedToDeck: true,
    pinnedToContextMenu: true,
    pinnedToToolbar: false,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: "macro-slideshow-pack",
    name: "图片 2.5s 紧贴连播",
    alias: "slide",
    description: "统一设为 2.5 秒 + 消除中间空隙 + 加 4 帧淡入淡出",
    color: "#2D6EB5",
    steps: [
      { id: "s1", commandId: "set-duration-sec", params: { durationSec: 2.5 } },
      { id: "s2", commandId: "close-gaps" },
      { id: "s3", commandId: "video-fades", params: { fadeFrames: 4 } },
    ],
    pinnedToDeck: true,
    pinnedToContextMenu: true,
    pinnedToToolbar: false,
    createdAt: 1,
    updatedAt: 1,
  },
];

export const DEFAULT_CONFIG: QuickActionsConfig = {
  favorites: [
    "fill-frame",
    "fit-frame",
    "pip-corner",
    "scale-percent",
    "duck-bg",
    "mute-toggle",
    "set-speed",
    "align-playhead-start",
  ],
  launcherShortcut: { code: "KeyP", modifiers: ["primary", "shift"] },
  shortcuts: {
    "cmd:fill-frame": { code: "Digit1", modifiers: ["alt", "shift"] },
    "cmd:duck-bg": { code: "Digit2", modifiers: ["alt", "shift"] },
    "cmd:align-playhead-start": { code: "Digit3", modifiers: ["alt", "shift"] },
  },
  toolbarPins: [
    { kind: "command", id: "fill-frame" },
    { kind: "command", id: "duck-bg" },
  ],
  defaultParams: {
    duckDb: -12,
    fadeFrames: 4,
    scalePct: 110,
  },
};

export const exportBundleSchema = z.object({
  format: z.literal("chatcut.quick-actions.bundle/v1"),
  exportedAt: z.string(),
  config: quickActionsConfigSchema,
  macros: z.array(userMacroSchema),
  presets: z.array(attributePresetSchema),
});

export type ExportBundle = z.infer<typeof exportBundleSchema>;

// Physical codes accepted by @deepseek-ai/dsh-client-shortcuts normalizeBinding
const ALLOWED_NAMED_CODES = new Set([
  "Slash",
  "Comma",
  "Period",
  "Backslash",
  "Backquote",
  "Minus",
  "Equal",
  "BracketLeft",
  "BracketRight",
  "Semicolon",
  "Quote",
  "Enter",
  "Escape",
  "Space",
  "Tab",
  "Backspace",
  "Delete",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

export function isSupportedShortcutCode(code: string): boolean {
  return (
    /^(Key[A-Z]|Digit[0-9]|F([1-9]|1[0-9]|2[0-4]))$/u.test(code) ||
    ALLOWED_NAMED_CODES.has(code)
  );
}

const CODE_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  Slash: "/",
  Comma: ",",
  Period: ".",
  Backslash: "\\",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Semicolon: ";",
  Quote: "'",
  Enter: "Enter",
  Escape: "Esc",
  Space: "Space",
  Tab: "Tab",
  Backspace: "⌫",
  Delete: "Del",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return true;
  return /mac/i.test(navigator.platform || navigator.userAgent || "");
}

export function formatShortcutSpec(
  spec: ShortcutSpec | null | undefined,
  mac = isMacPlatform(),
): string {
  if (!spec || !spec.code) return "";
  const modSet = new Set(spec.modifiers);
  const parts: string[] = [];
  if (modSet.has("control")) parts.push(mac ? "⌃" : "Ctrl");
  if (modSet.has("alt")) parts.push(mac ? "⌥" : "Alt");
  if (modSet.has("shift")) parts.push(mac ? "⇧" : "Shift");
  if (modSet.has("meta") || modSet.has("primary")) {
    parts.push(mac ? "⌘" : modSet.has("primary") ? "Ctrl" : "Win");
  }
  const key =
    CODE_DISPLAY_NAMES[spec.code] ??
    spec.code.replace(/^(Key|Digit)/, "");
  return mac ? `${parts.join("")}${key}` : [...parts, key].join("+");
}

/**
 * Excalibur-style query + inline parameter parser.
 * Examples:
 * - "duck -18" -> query="duck", numericArg=-18
 * - "scale 115%" -> query="scale", numericArg=115
 * - "speed 1.5x" -> query="speed", numericArg=1.5
 * - "marker 高光时刻" -> query="marker", textArg="高光时刻"
 */
export type ParsedCommandQuery = {
  raw: string;
  searchTerms: string[];
  numericArg: number | null;
  textArg: string | null;
  colorArg: ClipColor | "clear" | null;
};

const COLOR_ALIASES: Readonly<Record<string, ClipColor | "clear">> = {
  orange: "orange",
  橙: "orange",
  橙色: "orange",
  yellow: "yellow",
  黄: "yellow",
  黄色: "yellow",
  green: "green",
  绿: "green",
  绿色: "green",
  teal: "teal",
  青: "teal",
  青色: "teal",
  blue: "blue",
  蓝: "blue",
  蓝色: "blue",
  purple: "purple",
  紫: "purple",
  紫色: "purple",
  pink: "pink",
  粉: "pink",
  粉色: "pink",
  brown: "brown",
  棕: "brown",
  棕色: "brown",
  gray: "gray",
  grey: "gray",
  灰: "gray",
  灰色: "gray",
  clear: "clear",
  none: "clear",
  清除: "clear",
};

export function parseCommandQuery(raw: string): ParsedCommandQuery {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      raw,
      searchTerms: [],
      numericArg: null,
      textArg: null,
      colorArg: null,
    };
  }
  const tokens = trimmed.split(/\s+/);
  let numericArg: number | null = null;
  let colorArg: ClipColor | "clear" | null = null;
  const leftover: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (i > 0) {
      const numMatch = /^([+-]?\d+(?:\.\d+)?)(?:db|px|f|s|%|x|°)?$/i.exec(tok);
      if (numMatch && numericArg === null) {
        const val = Number(numMatch[1]);
        if (Number.isFinite(val)) {
          numericArg = val;
          continue;
        }
      }
      const mappedColor = COLOR_ALIASES[tok.toLowerCase()];
      if (mappedColor && colorArg === null) {
        colorArg = mappedColor;
      }
    }
    leftover.push(tok);
  }

  // If 2+ tokens and none matched purely numeric, treat tail tokens after first as textArg (for marker/ai)
  const textArg =
    tokens.length >= 2 && numericArg === null
      ? tokens.slice(1).join(" ")
      : null;

  return {
    raw,
    searchTerms: leftover.map((s) => s.toLowerCase()),
    numericArg,
    textArg,
    colorArg,
  };
}

export function resolveInlineParams(
  def: AtomicCommandDef,
  parsed: ParsedCommandQuery,
  override?: CommandParams,
): CommandParams {
  const base: CommandParams = { ...(def.defaultParams ?? {}), ...(override ?? {}) };
  if (parsed.numericArg !== null && def.paramFields) {
    const numField = def.paramFields.find((f) => f.kind === "number");
    if (numField) {
      const clamped = Math.min(
        numField.max,
        Math.max(numField.min, parsed.numericArg),
      );
      (base as Record<string, unknown>)[numField.key] = clamped;
    }
  }
  if (parsed.colorArg !== null && def.id === "set-clip-color") {
    base.clipColor = parsed.colorArg;
  }
  if (parsed.textArg) {
    if (def.id === "add-marker") base.markerText = parsed.textArg;
    if (def.id === "ai-prompt") base.promptText = parsed.textArg;
  }
  return base;
}

/**
 * Score how well a query matches a target text/keyword haystack.
 * Higher score = better match; 0 = no match.
 */
export function scoreFuzzyMatch(
  terms: readonly string[],
  fields: {
    alias?: string;
    title: string;
    pinyin?: string;
    keywords?: readonly string[];
    subtitle?: string;
  },
): number {
  if (terms.length === 0) return 10;
  const alias = (fields.alias ?? "").toLowerCase();
  const title = fields.title.toLowerCase();
  const pinyin = (fields.pinyin ?? "").toLowerCase();
  const kw = (fields.keywords ?? []).join(" ").toLowerCase();
  const sub = (fields.subtitle ?? "").toLowerCase();

  let total = 0;
  for (const term of terms) {
    if (!term) continue;
    let best = 0;
    if (alias && alias === term) best = Math.max(best, 160);
    else if (alias && alias.startsWith(term)) best = Math.max(best, 120);
    if (title === term) best = Math.max(best, 140);
    else if (title.startsWith(term)) best = Math.max(best, 110);
    else if (title.includes(term)) best = Math.max(best, 90);
    if (pinyin && pinyin.split(/\s+/).some((p) => p.startsWith(term))) {
      best = Math.max(best, 85);
    } else if (pinyin.includes(term)) {
      best = Math.max(best, 65);
    }
    if (kw.includes(term)) best = Math.max(best, 75);
    if (sub.includes(term)) best = Math.max(best, 40);

    // Subsequence match on ascii terms (e.g. "flf" -> "fill frame")
    if (best === 0 && /^[a-z0-9-]+$/i.test(term)) {
      const target = `${alias} ${kw} ${title}`;
      let ti = 0;
      for (let i = 0; i < target.length && ti < term.length; i++) {
        if (target[i] === term[ti]) ti++;
      }
      if (ti === term.length) best = 30;
    }

    if (best === 0) return 0;
    total += best;
  }
  return total;
}

export function formatTimecode(frame: number, fpsRaw: number): string {
  const fps = Number.isFinite(fpsRaw) && fpsRaw > 0 ? fpsRaw : 30;
  const f = Math.max(0, Math.round(frame));
  const roundedFps = Math.max(1, Math.round(fps));
  const remFrames = f % roundedFps;
  const totalSec = Math.floor(f / roundedFps);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60) % 60;
  const hrs = Math.floor(totalSec / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0
    ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}:${pad(remFrames)}`
    : `${pad(mins)}:${pad(secs)}:${pad(remFrames)}`;
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export type QuickParamPreset = {
  label: string;
  params: CommandParams;
};

export const QUICK_PARAM_PRESETS: Partial<Record<AtomicCommandId, readonly QuickParamPreset[]>> = {
  "duck-bg": [
    { label: "-18dB", params: { duckDb: -18 } },
    { label: "-12dB", params: { duckDb: -12 } },
    { label: "-6dB", params: { duckDb: -6 } },
    { label: "0dB", params: { duckDb: 0 } },
  ],
  "volume-delta": [
    { label: "-6dB", params: { deltaDb: -6 } },
    { label: "-3dB", params: { deltaDb: -3 } },
    { label: "+3dB", params: { deltaDb: 3 } },
    { label: "+6dB", params: { deltaDb: 6 } },
  ],
  "audio-fades": [
    { label: "0.3s (9f)", params: { fadeFrames: 9 } },
    { label: "0.5s (15f)", params: { fadeFrames: 15 } },
    { label: "1.0s (30f)", params: { fadeFrames: 30 } },
  ],
  "video-fades": [
    { label: "0.3s (9f)", params: { fadeFrames: 9 } },
    { label: "0.5s (15f)", params: { fadeFrames: 15 } },
    { label: "1.0s (30f)", params: { fadeFrames: 30 } },
  ],
  "set-speed": [
    { label: "0.5x", params: { speedRate: 0.5 } },
    { label: "1.25x", params: { speedRate: 1.25 } },
    { label: "1.5x", params: { speedRate: 1.5 } },
    { label: "2.0x", params: { speedRate: 2 } },
  ],
  "pip-corner": [
    { label: "右下", params: { corner: "bottom-right", scalePct: 36 } },
    { label: "左下", params: { corner: "bottom-left", scalePct: 36 } },
    { label: "右上", params: { corner: "top-right", scalePct: 36 } },
    { label: "左上", params: { corner: "top-left", scalePct: 36 } },
  ],
  "rotate-set": [
    { label: "90°", params: { degrees: 90 } },
    { label: "-90°", params: { degrees: -90 } },
    { label: "180°", params: { degrees: 180 } },
    { label: "0°", params: { degrees: 0 } },
  ],
  "scale-percent": [
    { label: "100%", params: { scalePct: 100 } },
    { label: "110%", params: { scalePct: 110 } },
    { label: "125%", params: { scalePct: 125 } },
    { label: "150%", params: { scalePct: 150 } },
  ],
  "opacity-set": [
    { label: "100%", params: { opacityPct: 100 } },
    { label: "80%", params: { opacityPct: 80 } },
    { label: "50%", params: { opacityPct: 50 } },
    { label: "25%", params: { opacityPct: 25 } },
  ],
};

export type TargetScope = "selected" | "same-color" | "all-same-type";

export function resolveTargetItemIds(
  timeline: {
    items: Record<string, { type?: string; clipColor?: string } | undefined>;
  } | undefined,
  selectedIds: readonly string[],
  scope: TargetScope,
): string[] {
  const cleanSelected = selectedIds.filter((id) => Boolean(timeline?.items?.[id]));
  if (scope === "selected" || cleanSelected.length === 0 || !timeline) {
    return cleanSelected;
  }
  const allEntries = Object.entries(timeline.items).filter(
    (entry): entry is [string, NonNullable<(typeof timeline.items)[string]>] =>
      Boolean(entry[1]),
  );
  if (scope === "same-color") {
    const colors = new Set(
      cleanSelected
        .map((id) => timeline.items[id]?.clipColor)
        .filter((c): c is string => typeof c === "string" && c.length > 0),
    );
    if (colors.size === 0) return cleanSelected;
    return allEntries
      .filter(([, item]) => typeof item.clipColor === "string" && colors.has(item.clipColor))
      .map(([id]) => id);
  }
  const types = new Set(
    cleanSelected
      .map((id) => timeline.items[id]?.type)
      .filter((t): t is string => typeof t === "string" && t.length > 0),
  );
  if (types.size === 0) return cleanSelected;
  return allEntries
    .filter(([, item]) => typeof item.type === "string" && types.has(item.type))
    .map(([id]) => id);
}

/**
 * Expands selected timeline item IDs to include companion audio items
 * (via timeline groups or matching assetId + startFrame + durationFrames of a selected video)
 * so audio actions still apply naturally when the user only clicks a video clip.
 */
export function expandLinkedAudioItemIds(
  timeline:
    | {
        items: Record<
          string,
          | {
              type?: string;
              assetId?: string;
              startFrame?: number;
              durationFrames?: number;
            }
          | undefined
        >;
        groups?: readonly {
          id?: string;
          members?: readonly { kind?: string; id?: string }[];
        }[];
      }
    | undefined,
  selectedIds: readonly string[],
): string[] {
  if (!timeline) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  const addId = (id: string) => {
    if (!seen.has(id) && timeline.items[id]) {
      seen.add(id);
      result.push(id);
    }
  };

  for (const id of selectedIds) {
    addId(id);
  }
  if (result.length === 0) return [];

  // 1. Expand via timeline.groups (supporting nested group references)
  const groups = timeline.groups ?? [];
  if (groups.length > 0) {
    const groupMap = new Map(
      groups.filter((g) => g.id).map((g) => [g.id!, g] as const),
    );
    const collectGroupMemberItems = (
      group: (typeof groups)[number],
      visitedGroups: Set<string>,
    ): string[] => {
      if (group.id) {
        if (visitedGroups.has(group.id)) return [];
        visitedGroups.add(group.id);
      }
      const out: string[] = [];
      for (const m of group.members ?? []) {
        if (m.kind === "item" && m.id) {
          out.push(m.id);
        } else if (m.kind === "group" && m.id) {
          const child = groupMap.get(m.id);
          if (child) out.push(...collectGroupMemberItems(child, visitedGroups));
        }
      }
      return out;
    };

    for (const group of groups) {
      const members = collectGroupMemberItems(group, new Set());
      if (members.some((id) => seen.has(id))) {
        for (const id of members) {
          if (timeline.items[id]?.type === "audio") {
            addId(id);
          }
        }
      }
    }
  }

  // 2. Fallback: match companion audio sharing the exact video assetId + frame span
  const allItems = Object.entries(timeline.items);
  for (const id of [...result]) {
    const item = timeline.items[id];
    if (!item || item.type !== "video" || !item.assetId) continue;
    const vStart = Number(item.startFrame ?? 0);
    const vDur = Number(item.durationFrames ?? 0);
    for (const [candId, cand] of allItems) {
      if (
        cand &&
        cand.type === "audio" &&
        cand.assetId === item.assetId &&
        Number(cand.startFrame ?? 0) === vStart &&
        Number(cand.durationFrames ?? 0) === vDur
      ) {
        addId(candId);
      }
    }
  }

  return result;
}
