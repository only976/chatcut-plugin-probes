import { isSupportedShortcutCode, type ShortcutMod, type ShortcutSpec } from "./shared";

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

export type ConflictTranslator = (
  key: string,
  params?: Record<string, string | number>,
) => string;

export function parseRegistrationConflictError(
  error: unknown,
  t?: ConflictTranslator,
): Omit<ShortcutConflictReport, "severity" | "suggestedSpec"> {
  const tr = t ?? ((key: string, params?: Record<string, string | number>) => {
    const fallbacks: Record<string, string> = {
      "conflict.otherPlugin.summary": "与其他插件快捷键冲突",
      "conflict.otherPlugin.detail": "冲突插件命令：{id}",
      "conflict.builtin.summary": "与 ChatCut 原生「{label}」冲突",
      "conflict.builtin.detail": "ChatCut 当前快捷键方案已将该键分配给「{label}」({id})",
      "conflict.reserved.summary": "系统保留快捷键，禁止绑定",
      "conflict.reserved.detail": "该组合键属于操作系统或应用级保留热键",
      "conflict.unsupported.summary": "不支持该快捷键组合",
      "conflict.unsupported.detail": "请选择字母、数字、F 键或方向键组合",
      "conflict.generic.summary": "快捷键注册冲突",
      "conflict.generic.detail": "无法向宿主注册该快捷键",
    };
    const tmpl = fallbacks[key] ?? key;
    return params
      ? tmpl.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ""))
      : tmpl;
  });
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
        summary: tr("conflict.otherPlugin.summary"),
        detail: tr("conflict.otherPlugin.detail", { id: otherId }),
      };
    }
    const nativeKey = `native.${otherId}`;
    const translated = t ? t(nativeKey) : nativeKey;
    const label =
      translated !== nativeKey
        ? translated
        : (BUILTIN_ACTION_LABELS[otherId] ?? otherId);
    return {
      kind: "host-builtin",
      conflictWithId: otherId,
      conflictWithLabel: label,
      summary: tr("conflict.builtin.summary", { label }),
      detail: tr("conflict.builtin.detail", { label, id: otherId }),
    };
  }
  if (/Reserved shortcut default/i.test(msg)) {
    return {
      kind: "os-reserved",
      summary: tr("conflict.reserved.summary"),
      detail: tr("conflict.reserved.detail"),
    };
  }
  if (/Unsupported|Invalid/i.test(msg)) {
    return {
      kind: "unsupported",
      summary: tr("conflict.unsupported.summary"),
      detail: msg || tr("conflict.unsupported.detail"),
    };
  }
  return {
    kind: "host-builtin",
    summary: tr("conflict.generic.summary"),
    detail: msg || tr("conflict.generic.detail"),
  };
}

export function detectOsHotkeyRisk(
  spec: ShortcutSpec,
  isMac: boolean,
  t?: ConflictTranslator,
): { summary: string; detail: string } | null {
  const tr = t ?? ((key: string) => {
    const fallbacks: Record<string, string> = {
      "risk.macSpotlight.summary": "易被 macOS 聚焦搜索 / 输入法拦截",
      "risk.macSpotlight.detail": "⌘Space 通常由系统 Spotlight 或输入法占用，按键可能不会传给 ChatCut",
      "risk.macIme.summary": "易被 macOS 输入法切换拦截",
      "risk.macIme.detail": "⌃Space 常用于切换中英文输入法，建议改用 ⌘⇧P 或 ⌥⇧+数字",
      "risk.macAltSpace.summary": "易被 Raycast / Alfred / 输入法拦截",
      "risk.macAltSpace.detail": "⌥Space 常被桌面启动器或输入法抢占，按下可能无响应",
      "risk.macWindow.summary": "属于 macOS 系统窗口热键",
      "risk.macWindow.detail": "该按键会被 macOS 优先用于退出/隐藏/关闭/最小化窗口或切换应用",
      "risk.macScreenshot.summary": "与 macOS 系统截屏快捷键冲突",
      "risk.macScreenshot.detail": "系统会在应用收到按键前直接触发截屏，建议改用 ⌥⇧+数字",
      "risk.winAltSpace.summary": "易被系统窗口菜单拦截",
      "risk.winAltSpace.detail": "Alt+Space 通常打开窗口系统菜单，可能无法稳定传给 ChatCut",
      "risk.winAltF4.summary": "属于系统关闭窗口快捷键",
      "risk.winAltF4.detail": "Alt+F4 会直接关闭当前窗口，请勿用作插件快捷键",
      "risk.winClose.summary": "属于系统/应用关闭热键",
      "risk.winClose.detail": "该按键可能被桌面环境或应用优先捕获",
    };
    return fallbacks[key] ?? key;
  });
  const sig = normalizeSpecSignature(spec, isMac);
  if (isMac) {
    if (sig === "meta+Space") {
      return {
        summary: tr("risk.macSpotlight.summary"),
        detail: tr("risk.macSpotlight.detail"),
      };
    }
    if (sig === "control+Space") {
      return {
        summary: tr("risk.macIme.summary"),
        detail: tr("risk.macIme.detail"),
      };
    }
    if (sig === "alt+Space") {
      return {
        summary: tr("risk.macAltSpace.summary"),
        detail: tr("risk.macAltSpace.detail"),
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
        summary: tr("risk.macWindow.summary"),
        detail: tr("risk.macWindow.detail"),
      };
    }
    if (
      sig === "meta+shift+Digit3" ||
      sig === "meta+shift+Digit4" ||
      sig === "meta+shift+Digit5"
    ) {
      return {
        summary: tr("risk.macScreenshot.summary"),
        detail: tr("risk.macScreenshot.detail"),
      };
    }
    return null;
  }

  if (sig === "alt+Space") {
    return {
      summary: tr("risk.winAltSpace.summary"),
      detail: tr("risk.winAltSpace.detail"),
    };
  }
  if (sig === "alt+F4") {
    return {
      summary: tr("risk.winAltF4.summary"),
      detail: tr("risk.winAltF4.detail"),
    };
  }
  if (sig === "control+KeyW" || sig === "control+KeyQ") {
    return {
      summary: tr("risk.winClose.summary"),
      detail: tr("risk.winClose.detail"),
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
  ...(["KeyA", "KeyD", "KeyF", "KeyM", "KeyN", "KeyS"] as const).map((code) => ({
    code,
    modifiers: ["alt", "shift"] as ("alt" | "shift")[],
  })),
  ...(
    [
      "KeyK",
      "KeyP",
      "KeyF",
      "KeyD",
      "KeyM",
      "KeyA",
      "KeyS",
      "KeyG",
      "KeyR",
      "KeyT",
      "KeyV",
      "KeyB",
      "KeyL",
      "KeyE",
    ] as const
  ).map((code) => ({ code, modifiers: ["primary", "alt"] as ("primary" | "alt")[] })),
];

export type AgentShortcutAuditItem = {
  uid: string;
  label: string;
  description?: string;
  currentSpec?: ShortcutSpec | null;
  currentKeys: string;
  severity: ShortcutConflictSeverity;
  kind: ShortcutConflictKind;
  summary: string;
  detail: string;
};

export type AgentShortcutMatchChange = {
  uid: string;
  label: string;
  fromKeys: string;
  toKeys: string;
};

export type AgentShortcutMatchResult = {
  ok: boolean;
  cancelled?: boolean;
  appliedCount: number;
  skippedCount: number;
  summary: string;
  message: string;
  changes: AgentShortcutMatchChange[];
  skipped: Array<{ uid: string; label: string; reason: string }>;
};

export type ParsedAgentShortcutPlan = {
  assignments: Record<string, ShortcutSpec>;
  summary: string;
};

export function buildAgentShortcutMatchPrompt(input: {
  isMac: boolean;
  items: readonly AgentShortcutAuditItem[];
  availableCandidates: readonly {
    code: string;
    modifiers: ShortcutSpec["modifiers"];
    display: string;
  }[];
}): string {
  const osLabel = input.isMac ? "macOS" : "Windows / Linux";
  const auditPayload = input.items.map((item) => ({
    uid: item.uid,
    label: item.label,
    ...(item.description ? { description: item.description } : {}),
    currentKeys: item.currentKeys,
    currentSpec: item.currentSpec ?? null,
    severity: item.severity,
    kind: item.kind,
    issue: item.summary,
    detail: item.detail,
  }));
  const candidatePayload = input.availableCandidates.map((c) => ({
    code: c.code,
    modifiers: c.modifiers,
    display: c.display,
  }));

  return [
    "你是 ChatCut 快捷键规划助手。请为「快捷命令台」插件当前已绑定的快捷键匹配一套无冲突、易记忆、顺手的新方案。",
    "",
    "【重要说明】",
    "- 本任务不需要调用任何时间线/项目编辑工具，直接根据下方实时检测结果分析并回复 JSON 即可。",
    `- 当前操作系统：${osLabel}`,
    "- 优先级：",
    "  1. 必须优先修复所有 severity=\"error\" 的硬冲突项（与 ChatCut 原生、其他插件或插件内重复）。",
    "  2. 其次优化所有 severity=\"warning\" 的系统键风险项（容易被系统 / 输入法 / Raycast 拦截）。",
    "  3. 对已经是 severity=\"ok\" 的绑定尽量保持不变，除非为了消除重复冲突或明显更好记忆。",
    "- 约束：",
    "  - 优先从下方「宿主已验证空闲候选池」中挑选组合键，每个 uid 分配的组合键必须互不重复。",
    "  - modifier 仅允许使用：\"primary\"（Mac 上为 ⌘，Win/Linux 上为 Ctrl）、\"control\"、\"alt\"、\"shift\"。",
    "  - 尽可能按语义助记（例如 Fill→F、Duck→D、Align→A、Mute→M、Speed→S、Palette→P）。",
    "",
    "【当前快捷键审计结果】",
    "```json",
    JSON.stringify(auditPayload, null, 2),
    "```",
    "",
    "【宿主已验证空闲候选池】",
    "```json",
    JSON.stringify(candidatePayload, null, 2),
    "```",
    "",
    "【输出格式要求】",
    "请在回复末尾输出一个 fenced JSON 代码块，仅包含需要调整（或确认）的 uid 映射及一句中文说明：",
    "```json",
    JSON.stringify(
      {
        assignments: {
          "cmd:fill-frame": { code: "KeyF", modifiers: ["alt", "shift"] },
        },
        summary: "已为冲突与系统风险项重新分配语义化无冲突热键。",
      },
      null,
      2,
    ),
    "```",
    "若当前所有快捷键都已最优且无需修改，请返回 `\"assignments\": {}` 并填写 `\"summary\"`。",
  ].join("\n");
}

export function extractAssistantTextFromMessages(
  messages: readonly unknown[],
  startIndex: number,
): string {
  const slice = messages.slice(Math.max(0, startIndex));
  for (let i = slice.length - 1; i >= 0; i -= 1) {
    const msg = slice[i] as { role?: unknown; blocks?: unknown } | null;
    if (!msg || msg.role !== "assistant" || !Array.isArray(msg.blocks)) continue;
    const parts: string[] = [];
    for (const rawBlock of msg.blocks) {
      const block = rawBlock as { type?: unknown; text?: unknown } | null;
      if (block && block.type === "text" && typeof block.text === "string" && block.text.trim()) {
        parts.push(block.text);
      }
    }
    if (parts.length > 0) {
      return parts.join("\n").trim();
    }
  }
  return "";
}

function normalizeAgentShortcutCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed === " " || /^space$/i.test(trimmed)) return "Space";
  if (/^[a-z]$/i.test(trimmed)) {
    const code = `Key${trimmed.toUpperCase()}`;
    return isSupportedShortcutCode(code) ? code : null;
  }
  if (/^[0-9]$/.test(trimmed)) {
    const code = `Digit${trimmed}`;
    return isSupportedShortcutCode(code) ? code : null;
  }
  return isSupportedShortcutCode(trimmed) ? trimmed : null;
}

function normalizeAgentShortcutModifiers(
  raw: unknown,
  isMac: boolean,
): ShortcutMod[] {
  if (!Array.isArray(raw)) return [];
  const out: ShortcutMod[] = [];
  const seen = new Set<ShortcutMod>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const token = item.trim().toLowerCase();
    let mapped: ShortcutMod | null = null;
    if (token === "primary" || token === "mod" || token === "cmd" || token === "command") {
      mapped = "primary";
    } else if (token === "meta") {
      mapped = isMac ? "primary" : "meta";
    } else if (token === "ctrl" || token === "control" || token === "ctl") {
      mapped = "control";
    } else if (token === "alt" || token === "opt" || token === "option") {
      mapped = "alt";
    } else if (token === "shift") {
      mapped = "shift";
    }
    if (mapped && !seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

function extractJsonCandidates(text: string): string[] {
  const candidates: string[] = [];
  const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
  const fenced: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(text)) !== null) {
    if (match[1]?.trim()) fenced.push(match[1].trim());
  }
  for (let i = fenced.length - 1; i >= 0; i -= 1) {
    candidates.push(fenced[i]!);
  }

  // Fallback: locate balanced JSON object containing "assignments"
  const marker = text.indexOf('"assignments"');
  if (marker !== -1) {
    for (let start = marker; start >= 0; start -= 1) {
      if (text[start] !== "{") continue;
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let end = start; end < text.length; end += 1) {
        const ch = text[end]!;
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }
        if (ch === '"') {
          inString = true;
        } else if (ch === "{") {
          depth += 1;
        } else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            const slice = text.slice(start, end + 1);
            if (slice.includes('"assignments"')) {
              candidates.push(slice);
            }
            break;
          }
        }
      }
      if (candidates.length > fenced.length) break;
    }
  }
  return candidates;
}

export function parseAgentShortcutPlan(
  text: string,
  allowedUids: ReadonlySet<string>,
  isMac: boolean,
): ParsedAgentShortcutPlan | null {
  if (!text.trim()) return null;
  const candidates = extractJsonCandidates(text);
  for (const rawJson of candidates) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
    const obj = parsed as { assignments?: unknown; summary?: unknown };
    if (
      !obj.assignments ||
      typeof obj.assignments !== "object" ||
      Array.isArray(obj.assignments)
    ) {
      continue;
    }
    const rawEntries = Object.entries(obj.assignments as Record<string, unknown>);
    const assignments: Record<string, ShortcutSpec> = {};
    for (const [uid, rawSpec] of rawEntries) {
      if (!allowedUids.has(uid)) continue;
      if (!rawSpec || typeof rawSpec !== "object" || Array.isArray(rawSpec)) continue;
      const specObj = rawSpec as { code?: unknown; modifiers?: unknown };
      const code = normalizeAgentShortcutCode(specObj.code);
      const modifiers = normalizeAgentShortcutModifiers(specObj.modifiers, isMac);
      if (!code || modifiers.length === 0) continue;
      assignments[uid] = { code, modifiers };
    }
    const summary = typeof obj.summary === "string" ? obj.summary.trim() : "";
    if (Object.keys(assignments).length > 0 || (rawEntries.length === 0 && summary.length > 0)) {
      return { assignments, summary };
    }
  }
  return null;
}
