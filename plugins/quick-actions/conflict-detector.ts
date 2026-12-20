import type { ShortcutSpec } from "./shared";

export type ShortcutConflictSeverity = "ok" | "warning" | "error";

export type ShortcutConflictKind =
  | "none"
  | "host-builtin"
  | "other-plugin"
  | "plugin-duplicate"
  | "os-reserved"
  | "os-risk"
  | "unsupported";

export type ShortcutConflictReport = {
  severity: ShortcutConflictSeverity;
  kind: ShortcutConflictKind;
  conflictWithId?: string;
  conflictWithLabel?: string;
  summary: string;
  detail: string;
  suggestedSpec?: ShortcutSpec;
};

export const BUILTIN_ACTION_LABELS: Readonly<Record<string, string>> = {
  split: "分割片段",
  "split-all": "全轨分割",
  "play-pause": "播放 / 暂停",
  undo: "撤销",
  redo: "重做",
  copy: "复制",
  cut: "剪切",
  paste: "粘贴",
  "paste-effects": "粘贴效果",
  "paste-insert": "插入粘贴",
  delete: "删除",
  "ripple-delete": "波纹删除",
  "ripple-delete-all-tracks": "全轨波纹删除",
  duplicate: "复制副本",
  "select-all": "全选",
  "save-version": "保存版本",
  "open-export": "打开导出",
  "open-settings": "打开设置",
  "keyboard-shortcuts": "原生快捷键设置",
  "toggle-inspector": "开关检查器",
  "match-frame": "匹配帧",
  "reverse-match-frame": "反向匹配帧",
  "marker-add": "添加标记",
  "marker-shortcut-add-and-open": "添加并编辑标记",
  "marker-modify-at-playhead": "编辑播放头标记",
  "marker-delete-at-playhead": "删除播放头标记",
  "marker-next": "下一个标记",
  "marker-prev": "上一个标记",
  "find-in-media-pool": "素材库查找",
  fullscreen: "全屏预览",
  "ask-ai": "呼出 AI",
  "new-chat": "新建对话",
  "new-project": "新建工程",
  "next-chat": "下一个对话",
  "prev-chat": "上一个对话",
  "link-clips": "链接片段",
  "linked-selection": "联动选择",
  "audio-scrubbing": "音频刮擦",
  "zoom-in": "放大时间线",
  "zoom-out": "缩小时间线",
  "zoom-fit": "适配时间线",
  "toggle-clip-enabled": "禁用/启用片段",
  "maximize-panel": "最大化面板",
  snapping: "吸附开关",
  "trim-start": "裁剪起点",
  "trim-end": "裁剪终点",
  "nudge-left": "向左微移",
  "nudge-right": "向右微移",
  "zone-in": "设入点",
  "zone-out": "设出点",
  "zone-clear": "清除区间",
  "zone-clip": "选中片段区间",
};

export function normalizeSpecSignature(spec: ShortcutSpec, isMac: boolean): string {
  const mods = [
    ...new Set(
      spec.modifiers.map((m) =>
        m === "primary" ? (isMac ? "meta" : "control") : m,
      ),
    ),
  ].sort();
  return `${mods.join("+")}+${spec.code}`;
}

export function parseRegistrationConflictError(
  error: unknown,
): Omit<ShortcutConflictReport, "severity" | "suggestedSpec"> {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  const conflictMatch = msg.match(
    /Conflicting shortcut defaults:\s*\S+\s+and\s+([^\s(]+)/i,
  );
  if (conflictMatch) {
    const otherId = conflictMatch[1]!;
    if (otherId.includes(".") || otherId.includes(":")) {
      return {
        kind: "other-plugin",
        conflictWithId: otherId,
        conflictWithLabel: otherId,
        summary: "与其他插件快捷键冲突",
        detail: `冲突插件命令：${otherId}`,
      };
    }
    const label = BUILTIN_ACTION_LABELS[otherId] ?? otherId;
    return {
      kind: "host-builtin",
      conflictWithId: otherId,
      conflictWithLabel: label,
      summary: `与 ChatCut 原生「${label}」冲突`,
      detail: `ChatCut 当前快捷键方案已将该键分配给「${label}」(${otherId})`,
    };
  }
  if (/Reserved shortcut default/i.test(msg)) {
    return {
      kind: "os-reserved",
      summary: "系统保留快捷键，禁止绑定",
      detail: "该组合键属于操作系统或应用级保留热键",
    };
  }
  if (/Unsupported|Invalid/i.test(msg)) {
    return {
      kind: "unsupported",
      summary: "不支持该快捷键组合",
      detail: msg || "请选择字母、数字、F 键或方向键组合",
    };
  }
  return {
    kind: "host-builtin",
    summary: "快捷键注册冲突",
    detail: msg || "无法向宿主注册该快捷键",
  };
}

export function detectOsHotkeyRisk(
  spec: ShortcutSpec,
  isMac: boolean,
): { summary: string; detail: string } | null {
  const sig = normalizeSpecSignature(spec, isMac);
  if (isMac) {
    if (sig === "meta+Space") {
      return {
        summary: "易被 macOS 聚焦搜索 / 输入法拦截",
        detail: "⌘Space 通常由系统 Spotlight 或输入法占用，按键可能不会传给 ChatCut",
      };
    }
    if (sig === "control+Space") {
      return {
        summary: "易被 macOS 输入法切换拦截",
        detail: "⌃Space 常用于切换中英文输入法，建议改用 ⌘⇧P 或 ⌥⇧+数字",
      };
    }
    if (sig === "alt+Space") {
      return {
        summary: "易被 Raycast / Alfred / 输入法拦截",
        detail: "⌥Space 常被桌面启动器或输入法抢占，按下可能无响应",
      };
    }
    if (
      sig === "meta+KeyQ" ||
      sig === "meta+KeyH" ||
      sig === "meta+KeyW" ||
      sig === "meta+KeyM" ||
      sig === "meta+Tab"
    ) {
      return {
        summary: "属于 macOS 系统窗口热键",
        detail: "该按键会被 macOS 优先用于退出/隐藏/关闭/最小化窗口或切换应用",
      };
    }
    if (
      sig === "meta+shift+Digit3" ||
      sig === "meta+shift+Digit4" ||
      sig === "meta+shift+Digit5"
    ) {
      return {
        summary: "与 macOS 系统截屏快捷键冲突",
        detail: "系统会在应用收到按键前直接触发截屏，建议改用 ⌥⇧+数字",
      };
    }
    return null;
  }

  if (sig === "alt+Space") {
    return {
      summary: "易被系统窗口菜单拦截",
      detail: "Alt+Space 通常打开窗口系统菜单，可能无法稳定传给 ChatCut",
    };
  }
  if (sig === "alt+F4") {
    return {
      summary: "属于系统关闭窗口快捷键",
      detail: "Alt+F4 会直接关闭当前窗口，请勿用作插件快捷键",
    };
  }
  if (sig === "control+KeyW" || sig === "control+KeyQ") {
    return {
      summary: "属于系统/应用关闭热键",
      detail: "该按键可能被桌面环境或应用优先捕获",
    };
  }
  return null;
}

export function buildLauncherCandidates(
  preferred: ShortcutSpec | null | undefined,
  isMac: boolean,
): (ShortcutSpec | null)[] {
  const concrete: ShortcutSpec[] = [];
  if (preferred != null && preferred.code) {
    concrete.push(preferred);
  }
  concrete.push(
    { code: "KeyP", modifiers: ["primary", "shift"] },
    { code: "KeyK", modifiers: ["primary", "alt"] },
    { code: "KeyP", modifiers: ["primary", "alt"] },
    { code: "Space", modifiers: ["alt"] },
  );
  const seen = new Set<string>();
  const result: (ShortcutSpec | null)[] = [];
  for (const spec of concrete) {
    const sig = normalizeSpecSignature(spec, isMac);
    if (!seen.has(sig)) {
      seen.add(sig);
      result.push(spec);
    }
  }
  result.push(null);
  return result;
}

export const CANDIDATE_SAFE_SHORTCUTS: readonly ShortcutSpec[] = [
  ...(["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"] as const).map(
    (code) => ({ code, modifiers: ["alt", "shift"] as ("alt" | "shift")[] }),
  ),
  ...(
    [
      "KeyQ",
      "KeyW",
      "KeyE",
      "KeyR",
      "KeyT",
      "KeyZ",
      "KeyX",
      "KeyC",
      "KeyV",
      "KeyB",
      "KeyG",
      "KeyH",
      "KeyJ",
      "KeyK",
      "KeyL",
    ] as const
  ).map((code) => ({ code, modifiers: ["alt", "shift"] as ("alt" | "shift")[] })),
  ...(["KeyU", "KeyJ", "KeyO", "KeyY"] as const).map((code) => ({
    code,
    modifiers: ["primary", "shift"] as ("primary" | "shift")[],
  })),
];
