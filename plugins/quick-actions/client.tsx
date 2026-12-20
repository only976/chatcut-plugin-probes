import "@chatcut/plugin/remote";
import type {
  ContextMenuIcon,
  FileActions,
  MenuAction,
  PluginClientContext,
  SelectionTarget,
  Sessions,
  ShortcutCommand,
  ShortcutCommandId,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { createRoot } from "react-dom/client";
import { useSyncExternalStore } from "react";
import {
  CommandPaletteModal,
  checkRequirement,
  type SelectionContextSummary,
} from "./palette";
import { QuickActionsWorkspacePanel } from "./panel";
import {
  ATOMIC_COMMAND_MAP,
  DEFAULT_CONFIG,
  attributePresetSchema,
  expandLinkedAudioItemIds,
  formatShortcutSpec,
  formatTimecode,
  quickActionsConfigSchema,
  quickActionsStateSchema,
  resolveTargetItemIds,
  type AtomicCommandId,
  type CommandParams,
  type ExecutionResult,
  type PinnedToolbarTarget,
  type PresetApplyScope,
  type QuickActionsConfig,
  type QuickActionsState,
  type ShortcutSpec,
  type UserMacro,
} from "./shared";
import { QUICK_ACTIONS_CSS } from "./styles";

export const inject = [
  "project",
  "slots",
  "selection",
  "contextMenus",
  "shortcuts",
  "playback",
  "locale",
  "remote",
];

function buildDefaultsMap(
  spec: ShortcutSpec,
): ShortcutCommand["defaults"] {
  const cloned = { code: spec.code, modifiers: [...spec.modifiers] };
  return {
    "desktop:macos": cloned,
    "desktop:windows": cloned,
    "desktop:linux": cloned,
  };
}

function isVisualTimelineItem(item: { type?: string; transform?: unknown }): boolean {
  return (
    item.type !== "audio" &&
    typeof item.transform === "object" &&
    item.transform !== null
  );
}

function isSpeedTimelineItem(item: { type?: string }): boolean {
  return (
    item.type === "video" ||
    item.type === "audio" ||
    item.type === "gif" ||
    item.type === "motion-graphic"
  );
}

export function apply(ctx: PluginClientContext) {
  const {
    contextMenus,
    locale,
    playback,
    project,
    remote,
    selection,
    shortcuts,
    slots,
  } = ctx;
  if (
    !project ||
    !slots ||
    !selection ||
    !contextMenus ||
    !shortcuts ||
    !playback ||
    !locale
  ) {
    return;
  }

  let sessionsService: Sessions | undefined = ctx.sessions;
  let fileActionsService: FileActions | undefined = ctx.fileActions;
  ctx.inject(["sessions"], (c) => {
    sessionsService = c.sessions;
    c.effect(() => () => {
      sessionsService = undefined;
    });
  });
  ctx.inject(["fileActions"], (c) => {
    fileActionsService = c.fileActions;
    c.effect(() => () => {
      fileActionsService = undefined;
    });
  });

  const zh = {
    标题: "快捷命令台",
    打开命令台: "命令台",
    失败提示: "快捷动作执行失败",
  };
  locale.register("chatcut.quick-actions", { en: zh, zh });
  const t = locale.bind("chatcut.quick-actions");

  let state: QuickActionsState = {
    config: DEFAULT_CONFIG,
    macros: [],
    presets: [],
    usage: {},
  };
  let paletteOpen = false;
  let launcherSpec: ShortcutSpec | null = DEFAULT_CONFIG.launcherShortcut ?? {
    code: "KeyP",
    modifiers: ["primary", "shift"],
  };
  let launcherKeys = formatShortcutSpec(launcherSpec);
  let shortcutStatuses: Record<string, { ok: boolean; error?: string }> = {};
  let clientVersion = 0;

  const clientListeners = new Set<() => void>();
  const notifyClient = () => {
    clientVersion++;
    for (const fn of clientListeners) fn();
  };
  const subscribeClient = (fn: () => void) => {
    clientListeners.add(fn);
    return () => {
      clientListeners.delete(fn);
    };
  };
  const getClientVersion = () => clientVersion;

  function buildSelectionContext(): {
    ctxSummary: SelectionContextSummary;
    itemIds: string[];
    itemNames: string[];
  } {
    const snap = project!.getSnapshot();
    const timelineId = snap.state.timelineId;
    const timeline = snap.timelines[timelineId];
    const pb = playback!.editor.getSnapshot();
    const fps = Number.isFinite(pb.frameRate) && pb.frameRate > 0 ? pb.frameRate : snap.frameRate || 30;
    const playheadFrame = Math.max(0, Math.round(Number(pb.frame) || 0));
    const targets = selection!.getSnapshot();
    const itemIds = [
      ...new Set(
        targets
          .filter(
            (target): target is Extract<SelectionTarget, { kind: "item" }> =>
              target.kind === "item" && target.timelineId === timelineId,
          )
          .map((target) => target.itemId),
      ),
    ];

    const expandedIds = expandLinkedAudioItemIds(timeline, itemIds);
    let visualCount = 0;
    let audioCount = 0;
    let speedCount = 0;
    const itemNames: string[] = [];

    for (const id of itemIds) {
      const item = timeline?.items[id];
      if (!item) continue;
      if (isVisualTimelineItem(item)) visualCount++;
      if (isSpeedTimelineItem(item)) speedCount++;
      const assetName =
        "assetId" in item && item.assetId
          ? snap.assets[item.assetId]?.name
          : undefined;
      const textName = "text" in item && item.text ? item.text.slice(0, 18) : undefined;
      itemNames.push(assetName || textName || item.type);
    }
    for (const id of expandedIds) {
      const item = timeline?.items[id];
      if (item?.type === "audio") audioCount++;
    }

    const sameColorCount = itemIds.length
      ? resolveTargetItemIds(timeline, itemIds, "same-color").length
      : 0;
    const sameTypeCount = itemIds.length
      ? resolveTargetItemIds(timeline, itemIds, "all-same-type").length
      : 0;

    return {
      itemIds,
      itemNames,
      ctxSummary: {
        timelineId,
        playheadFrame,
        fps,
        totalSelected: itemIds.length,
        visualCount,
        audioCount,
        speedCount,
        selectedNames: itemNames,
        sameColorCount,
        sameTypeCount,
      },
    };
  }

  async function refreshState() {
    const res = await remote.quickActions.loadState();
    if (res.ok) {
      state = quickActionsStateSchema.parse(JSON.parse(res.value.json));
      syncLauncherShortcut();
      syncDynamicShortcuts();
      notifyClient();
    }
  }

  async function executeAtomicCommand(
    commandId: AtomicCommandId,
    params?: CommandParams,
    override?: { timelineId: string; itemIds: string[] },
  ): Promise<ExecutionResult> {
    const def = ATOMIC_COMMAND_MAP[commandId];
    const current = buildSelectionContext();
    const timelineId = override?.timelineId ?? current.ctxSummary.timelineId;
    const itemIds = override?.itemIds ?? current.itemIds;
    const playhead = current.ctxSummary.playheadFrame;

    if (def?.execution === "client") {
      const res = await executeClientCommand(
        commandId,
        params,
        timelineId,
        itemIds,
        current.ctxSummary,
      );
      if (res.ok) {
        void remote.quickActions
          .recordUsage({ key: `cmd:${commandId}` })
          .then(() => refreshState());
      }
      contextMenus!.notify(res.message, res.ok);
      return res;
    }

    const res = await remote.quickActions.runCommand({
      timelineId,
      itemIds,
      commandId,
      paramsJson: params ? JSON.stringify(params) : undefined,
      playheadFrame: playhead,
    });
    if (!res.ok) {
      const err: ExecutionResult = {
        ok: false,
        updatedCount: 0,
        message: res.error.message,
      };
      contextMenus!.notify(err.message, false);
      return err;
    }
    contextMenus!.notify(res.value.message, res.value.ok);
    void refreshState();
    return res.value;
  }

  async function executeClientCommand(
    commandId: AtomicCommandId,
    params: CommandParams | undefined,
    timelineId: string,
    itemIds: string[],
    summary: SelectionContextSummary,
  ): Promise<ExecutionResult> {
    const snap = project!.getSnapshot();
    const timeline = snap.timelines[timelineId];
    if (!timeline) {
      return { ok: false, updatedCount: 0, message: "当前时间线不存在" };
    }

    if (commandId === "jump-timeline-start") {
      await playback!.editor.seek(0 as never);
      return { ok: true, updatedCount: 1, message: "已跳回时间线片头 00:00:00" };
    }

    if (commandId === "jump-timeline-end") {
      const maxEnd = Math.max(
        0,
        ...Object.values(timeline.items).map(
          (i) => Number(i.startFrame || 0) + Number(i.durationFrames || 0),
        ),
      );
      await playback!.editor.seek(maxEnd as never);
      return {
        ok: true,
        updatedCount: 1,
        message: `已跳到时间线片尾 ${formatTimecode(maxEnd, summary.fps)}`,
      };
    }

    if (commandId === "jump-sel-start" || commandId === "jump-sel-end") {
      const items = itemIds
        .map((id) => timeline.items[id])
        .filter((i): i is NonNullable<typeof i> => Boolean(i));
      if (!items.length) {
        return { ok: false, updatedCount: 0, message: "请先在时间线选中片段" };
      }
      const frame =
        commandId === "jump-sel-start"
          ? Math.min(...items.map((i) => Number(i.startFrame || 0)))
          : Math.max(
              ...items.map(
                (i) => Number(i.startFrame || 0) + Number(i.durationFrames || 0),
              ),
            );
      await playback!.editor.seek(frame as never);
      return {
        ok: true,
        updatedCount: 1,
        message: `播放头已跳到 ${formatTimecode(frame, summary.fps)}`,
      };
    }

    if (commandId === "ai-prompt") {
      if (!sessionsService) {
        return { ok: false, updatedCount: 0, message: "当前宿主未提供 AI 对话服务" };
      }
      const userPrompt =
        (params?.promptText ?? "").trim() ||
        "请根据当前选中片段和播放头位置优化剪辑衔接与音画平衡。";
      const selectedLines = itemIds
        .map((id) => timeline.items[id])
        .filter((i): i is NonNullable<typeof i> => Boolean(i))
        .map((item) => {
          const assetName =
            "assetId" in item && item.assetId
              ? snap.assets[item.assetId]?.name
              : undefined;
          const label = assetName || item.type;
          const startTc = formatTimecode(Number(item.startFrame), summary.fps);
          const endTc = formatTimecode(
            Number(item.startFrame) + Number(item.durationFrames),
            summary.fps,
          );
          return `- ${label} (${item.type}, id=${item.id}, 区间 ${startTc}~${endTc})`;
        });
      const contextBlock = [
        `【来自「快捷命令台」的上下文指令】`,
        `时间线：${timeline.name} (id=${timelineId}, ${summary.fps}fps)`,
        `当前播放头：${formatTimecode(summary.playheadFrame, summary.fps)}（第 ${summary.playheadFrame} 帧）`,
        selectedLines.length > 0
          ? `当前选中片段（${selectedLines.length} 个）：\n${selectedLines.join("\n")}`
          : "当前未选中具体片段。",
        "",
        `用户需求：${userPrompt}`,
      ].join("\n");

      const chats = sessionsService.list.getSnapshot().chats;
      const targetId = chats[0]?.chatId ?? (await sessionsService.create());
      const res = await sessionsService.using(
        targetId,
        { source: "chatcut.quick-actions", signal: ctx.signal },
        async (ref) => {
          const binding = await ref.ready;
          return binding.session.prompt([{ type: "text", text: contextBlock }], "queue");
        },
      );
      if (!res.ok) {
        return { ok: false, updatedCount: 0, message: res.error.message };
      }
      return {
        ok: true,
        updatedCount: 1,
        message: "已附带选中上下文发送给 ChatCut AI，请在左侧对话查看进度",
      };
    }

    return { ok: false, updatedCount: 0, message: "不支持的客户端命令" };
  }

  async function executeMacro(
    macroId: string,
    override?: { timelineId: string; itemIds: string[] },
  ): Promise<ExecutionResult> {
    const current = buildSelectionContext();
    const res = await remote.quickActions.runMacro({
      macroId,
      timelineId: override?.timelineId ?? current.ctxSummary.timelineId,
      itemIds: override?.itemIds ?? current.itemIds,
      playheadFrame: current.ctxSummary.playheadFrame,
    });
    if (!res.ok) {
      const err: ExecutionResult = {
        ok: false,
        updatedCount: 0,
        message: res.error.message,
      };
      contextMenus!.notify(err.message, false);
      return err;
    }
    contextMenus!.notify(res.value.message, res.value.ok);
    void refreshState();
    return res.value;
  }

  async function executePreset(
    presetId: string,
    scope: PresetApplyScope = "all",
    override?: { timelineId: string; itemIds: string[] },
  ): Promise<ExecutionResult> {
    const current = buildSelectionContext();
    const res = await remote.quickActions.applyPreset({
      presetId,
      timelineId: override?.timelineId ?? current.ctxSummary.timelineId,
      itemIds: override?.itemIds ?? current.itemIds,
      scope,
    });
    if (!res.ok) {
      const err: ExecutionResult = {
        ok: false,
        updatedCount: 0,
        message: res.error.message,
      };
      contextMenus!.notify(err.message, false);
      return err;
    }
    contextMenus!.notify(res.value.message, res.value.ok);
    void refreshState();
    return res.value;
  }

  async function saveConfig(next: QuickActionsConfig) {
    const res = await remote.quickActions.saveConfig({
      json: JSON.stringify(next),
    });
    if (res.ok) {
      state = {
        ...state,
        config: quickActionsConfigSchema.parse(JSON.parse(res.value.json)),
      };
      syncLauncherShortcut();
      syncDynamicShortcuts();
      notifyClient();
    }
  }

  function specSignature(spec: ShortcutSpec): string {
    const isMac =
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
    const mods = spec.modifiers
      .map((m) => (m === "primary" ? (isMac ? "meta" : "control") : m))
      .sort();
    return `${mods.join("+")}+${spec.code}`;
  }

  function resolveUidLabel(uid: string): string {
    if (uid.startsWith("cmd:")) {
      return ATOMIC_COMMAND_MAP[uid.slice(4) as AtomicCommandId]?.title ?? uid;
    }
    if (uid.startsWith("macro:")) {
      return state.macros.find((m) => m.id === uid.slice(6))?.name ?? uid;
    }
    if (uid.startsWith("preset:")) {
      return state.presets.find((p) => p.id === uid.slice(7))?.name ?? uid;
    }
    return uid;
  }

  // Dynamic shortcut management
  const dynamicDisposers: (() => void)[] = [];
  function clearDynamicShortcuts() {
    while (dynamicDisposers.length > 0) {
      try {
        dynamicDisposers.pop()?.();
      } catch {
        // Ignore teardown race
      }
    }
  }

  function createUidRunner(uid: string): { label: string; runner: () => void } | null {
    if (uid.startsWith("cmd:")) {
      const cmdId = uid.slice(4) as AtomicCommandId;
      const def = ATOMIC_COMMAND_MAP[cmdId];
      if (!def) return null;
      return {
        label: `${t("标题")} · ${def.title}`,
        runner: () => void executeAtomicCommand(cmdId, def.defaultParams),
      };
    }
    if (uid.startsWith("macro:")) {
      const macroId = uid.slice(6);
      const macro = state.macros.find((m) => m.id === macroId);
      if (!macro) return null;
      return {
        label: `${t("标题")} · 宏：${macro.name}`,
        runner: () => void executeMacro(macroId),
      };
    }
    if (uid.startsWith("preset:")) {
      const presetId = uid.slice(7);
      const preset = state.presets.find((p) => p.id === presetId);
      if (!preset) return null;
      return {
        label: `${t("标题")} · 预设：${preset.name}`,
        runner: () => void executePreset(presetId, "all"),
      };
    }
    return null;
  }

  function syncDynamicShortcuts() {
    clearDynamicShortcuts();
    const nextStatuses: Record<string, { ok: boolean; error?: string }> = {};
    for (const [uid, spec] of Object.entries(state.config.shortcuts)) {
      if (!spec?.code) continue;
      const info = createUidRunner(uid);
      if (!info) continue;

      const commandId = `chatcut.quick-actions.dyn.${uid}` as ShortcutCommandId;
      try {
        const dispose = shortcuts!.register({
          id: commandId,
          aliases: [uid],
          defaults: buildDefaultsMap(spec),
          label: () => info.label,
          modals: [],
          regions: ["page"],
          resolve(context) {
            if (context.region !== "page" || context.modal !== null) {
              return { status: "pass" };
            }
            return { status: "handled", run: info.runner };
          },
        });
        dynamicDisposers.push(dispose);
        nextStatuses[uid] = { ok: true };
      } catch (err) {
        nextStatuses[uid] = {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
    shortcutStatuses = nextStatuses;
  }

  // Configurable global Floating Palette Launcher (default Cmd+Shift+P -> Alt+Space fallback)
  const launcherId = "chatcut.quick-actions.open-palette" as ShortcutCommandId;
  let launcherDisposer: (() => void) | null = null;
  let activeLauncherSig: string | null = null;

  function registerLauncherCandidate(candidate: ShortcutSpec | null): () => void {
    return shortcuts!.register({
      id: launcherId,
      aliases: ["open-palette", "command-palette", "quick-actions-palette"],
      defaults: candidate ? buildDefaultsMap(candidate) : {},
      label: () => `${t("标题")} · 打开浮动命令台`,
      modals: ["quick-actions-palette"],
      regions: ["page", "editable"],
      resolve(context) {
        if (paletteOpen) {
          return {
            status: "handled",
            run() {
              paletteOpen = false;
              notifyClient();
            },
          };
        }
        if (context.modal !== null) {
          return { status: "pass" };
        }
        return {
          status: "handled",
          run() {
            paletteOpen = true;
            notifyClient();
          },
        };
      },
    });
  }

  function syncLauncherShortcut(force = false) {
    const preferred = state.config.launcherShortcut;
    const rawCandidates: (ShortcutSpec | null)[] = [
      preferred ?? null,
      { code: "KeyP", modifiers: ["primary", "shift"] },
      { code: "Space", modifiers: ["alt"] },
      null,
    ];
    const seen = new Set<string>();
    const candidates: (ShortcutSpec | null)[] = [];
    for (const c of rawCandidates) {
      if (c === null) {
        if (candidates.length === 0 || candidates[candidates.length - 1] !== null) {
          candidates.push(null);
        }
        continue;
      }
      const sig = specSignature(c);
      if (!seen.has(sig)) {
        seen.add(sig);
        candidates.push(c);
      }
    }
    const desiredFirst = candidates[0] ? specSignature(candidates[0]) : "none";
    if (!force && launcherDisposer && activeLauncherSig === desiredFirst) {
      return;
    }
    if (launcherDisposer) {
      try {
        launcherDisposer();
      } catch {
        // Ignore teardown race
      }
      launcherDisposer = null;
    }
    for (const candidate of candidates) {
      try {
        launcherDisposer = registerLauncherCandidate(candidate);
        launcherSpec = candidate;
        launcherKeys = candidate ? formatShortcutSpec(candidate) : "";
        activeLauncherSig = candidate ? specSignature(candidate) : "none";
        return;
      } catch {
        // Try next candidate if host shortcut preset claims this key
      }
    }
  }

  async function bindShortcut(
    uid: string,
    spec: ShortcutSpec | null,
  ): Promise<{ ok: boolean; message: string }> {
    if (!spec) {
      const nextShortcuts = { ...state.config.shortcuts };
      delete nextShortcuts[uid];
      await saveConfig({ ...state.config, shortcuts: nextShortcuts });
      return { ok: true, message: "已清除快捷键" };
    }
    const sig = specSignature(spec);
    if (launcherSpec && specSignature(launcherSpec) === sig) {
      return {
        ok: false,
        message: `该按键已被命令台唤起键（${launcherKeys}）占用，请换一个组合键`,
      };
    }
    const dup = Object.entries(state.config.shortcuts).find(
      ([otherUid, otherSpec]) =>
        otherUid !== uid && otherSpec && specSignature(otherSpec) === sig,
    );
    if (dup) {
      return {
        ok: false,
        message: `该按键已被「${resolveUidLabel(dup[0])}」占用，请先清除或换一个`,
      };
    }

    const info = createUidRunner(uid);
    const labelStr = info?.label ?? resolveUidLabel(uid);
    clearDynamicShortcuts();
    try {
      const probe = shortcuts!.register({
        id: `chatcut.quick-actions.dyn.${uid}` as ShortcutCommandId,
        aliases: [uid],
        defaults: buildDefaultsMap(spec),
        label: () => labelStr,
        modals: [],
        regions: ["page"],
        resolve: () => ({ status: "pass" }),
      });
      probe();
    } catch {
      syncDynamicShortcuts();
      return {
        ok: false,
        message: `按键 ${formatShortcutSpec(spec)} 与 ChatCut 原生快捷键冲突，请换用其他组合键（推荐 ⌥⇧+数字/字母）`,
      };
    }

    await saveConfig({
      ...state.config,
      shortcuts: { ...state.config.shortcuts, [uid]: spec },
    });
    return { ok: true, message: `已绑定并生效：${formatShortcutSpec(spec)}` };
  }

  async function bindLauncherShortcut(
    spec: ShortcutSpec | null,
  ): Promise<{ ok: boolean; message: string }> {
    const targetSpec: ShortcutSpec = spec ?? {
      code: "KeyP",
      modifiers: ["primary", "shift"],
    };
    const sig = specSignature(targetSpec);
    const dup = Object.entries(state.config.shortcuts).find(
      ([, otherSpec]) => otherSpec && specSignature(otherSpec) === sig,
    );
    if (dup) {
      return {
        ok: false,
        message: `该按键已被「${resolveUidLabel(dup[0])}」占用，请先清除或换一个`,
      };
    }

    if (launcherDisposer) {
      try {
        launcherDisposer();
      } catch {}
      launcherDisposer = null;
    }
    try {
      const probe = registerLauncherCandidate(targetSpec);
      probe();
    } catch {
      syncLauncherShortcut(true);
      return {
        ok: false,
        message: `按键 ${formatShortcutSpec(targetSpec)} 与 ChatCut 原生快捷键冲突，请换一个组合键`,
      };
    }

    await saveConfig({ ...state.config, launcherShortcut: targetSpec });
    syncLauncherShortcut(true);
    notifyClient();
    return {
      ok: true,
      message: `已更换命令台唤起键：${formatShortcutSpec(targetSpec)}`,
    };
  }

  ctx.effect(() => {
    syncLauncherShortcut(true);
    return () => {
      clearDynamicShortcuts();
      if (launcherDisposer) {
        try {
          launcherDisposer();
        } catch {}
        launcherDisposer = null;
      }
    };
  });

  // Launcher key label is set directly from the winning registration candidate above.

  // Mount global CSS + Floating Spotlight Palette into document.body
  ctx.effect(() => {
    if (typeof document === "undefined") return () => {};

    const styleEl = document.createElement("style");
    styleEl.setAttribute("data-chatcut-qa-style", "1");
    styleEl.textContent = QUICK_ACTIONS_CSS;
    document.head.appendChild(styleEl);

    const container = document.createElement("div");
    container.setAttribute("data-chatcut-qa-palette-root", "1");
    document.body.appendChild(container);
    const root = createRoot(container);

    function PaletteOverlayHost() {
      useSyncExternalStore(subscribeClient, getClientVersion);
      useSyncExternalStore(project!.subscribe, project!.getSnapshot);
      useSyncExternalStore(selection!.subscribe, selection!.getSnapshot);
      useSyncExternalStore(playback!.editor.subscribe, playback!.editor.getSnapshot);

      const { ctxSummary, itemIds } = buildSelectionContext();

      return (
        <CommandPaletteModal
          onCapturePreset={async () => {
            const firstId = itemIds[0];
            if (!firstId) return null;
            const res = await remote.quickActions.capturePreset({
              timelineId: ctxSummary.timelineId,
              itemId: firstId,
            });
            if (!res.ok) return null;
            await refreshState();
            return attributePresetSchema.parse(JSON.parse(res.value.json));
          }}
          onClose={() => {
            paletteOpen = false;
            notifyClient();
          }}
          onExecuteCommand={(id, params, targetScope) => {
            const snap = project!.getSnapshot();
            const timelineId = snap.state.timelineId;
            const resolvedIds =
              targetScope && targetScope !== "selected"
                ? resolveTargetItemIds(snap.timelines[timelineId], itemIds, targetScope)
                : undefined;
            return executeAtomicCommand(
              id,
              params,
              resolvedIds ? { timelineId, itemIds: resolvedIds } : undefined,
            );
          }}
          onExecuteMacro={(macroId, targetScope) => {
            const snap = project!.getSnapshot();
            const timelineId = snap.state.timelineId;
            const resolvedIds =
              targetScope && targetScope !== "selected"
                ? resolveTargetItemIds(snap.timelines[timelineId], itemIds, targetScope)
                : undefined;
            return executeMacro(
              macroId,
              resolvedIds ? { timelineId, itemIds: resolvedIds } : undefined,
            );
          }}
          onExecutePreset={(presetId, scope, targetScope) => {
            const snap = project!.getSnapshot();
            const timelineId = snap.state.timelineId;
            const resolvedIds =
              targetScope && targetScope !== "selected"
                ? resolveTargetItemIds(snap.timelines[timelineId], itemIds, targetScope)
                : undefined;
            return executePreset(
              presetId,
              scope,
              resolvedIds ? { timelineId, itemIds: resolvedIds } : undefined,
            );
          }}
          onToggleFavorite={async (uid) => {
            const favs = new Set(state.config.favorites);
            const raw = uid.replace(/^cmd:/, "");
            const next =
              favs.has(uid) || favs.has(raw)
                ? state.config.favorites.filter((x) => x !== uid && x !== raw)
                : [...state.config.favorites, uid];
            await saveConfig({ ...state.config, favorites: next });
          }}
          open={paletteOpen}
          selectionCtx={ctxSummary}
          state={state}
        />
      );
    }

    root.render(<PaletteOverlayHost />);
    return () => {
      root.unmount();
      container.remove();
      styleEl.remove();
    };
  });

  // 1. Keyed icon for contextMenu.icon slot
  slots.inject("contextMenu.icon", () =>
    slots.register(
      {
        key: "quick-actions-bolt",
        name: "contextMenu.icon",
      },
      ({ icon }: { icon: ContextMenuIcon }) => (
        <svg
          aria-label={icon.key}
          fill="none"
          height="14"
          stroke="currentColor"
          strokeWidth="2"
          viewBox="0 0 24 24"
          width="14"
        >
          <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
        </svg>
      ),
    ),
  );

  // 2. Dynamic Context Menu on timeline/canvas items
  ctx.effect(() =>
    contextMenus.register({
      id: "quick-actions-item-menu",
      target: "item",
      order: 60,
      resolve(target) {
        const ids = target.selectedItemIds.length
          ? [...target.selectedItemIds]
          : [target.itemId];
        const ctxTarget = { timelineId: target.timelineId, itemIds: ids };

        const children: MenuAction[] = [
          {
            id: "qa-menu-palette",
            label: `打开命令台… ${launcherKeys ? `(${launcherKeys})` : ""}`.trim(),
            commandId: launcherId,
            run: () => {
              paletteOpen = true;
              notifyClient();
            },
          },
          {
            id: "qa-menu-fill",
            label: "撑满画布 (Fill)",
            separatorBefore: true,
            failureLabel: t("失败提示"),
            run: () => void executeAtomicCommand("fill-frame", undefined, ctxTarget),
          },
          {
            id: "qa-menu-duck",
            label: "压低背景音 (-12 dB)",
            failureLabel: t("失败提示"),
            run: () =>
              void executeAtomicCommand("duck-bg", { duckDb: -12 }, ctxTarget),
          },
          {
            id: "qa-menu-mute",
            label: "智能静音 / 启用切换",
            failureLabel: t("失败提示"),
            run: () => void executeAtomicCommand("mute-toggle", undefined, ctxTarget),
          },
          {
            id: "qa-menu-align",
            label: "起点对齐到播放头",
            failureLabel: t("失败提示"),
            run: () =>
              void executeAtomicCommand(
                "align-playhead-start",
                undefined,
                ctxTarget,
              ),
          },
        ];

        const pinnedMacros = state.macros.filter((m) => m.pinnedToContextMenu);
        pinnedMacros.forEach((macro, idx) => {
          children.push({
            id: `qa-menu-macro-${macro.id}`,
            label: `宏：${macro.name}`,
            separatorBefore: idx === 0,
            failureLabel: t("失败提示"),
            run: () => void executeMacro(macro.id, ctxTarget),
          });
        });

        const pinnedPresets = state.presets.filter((p) => p.pinnedToContextMenu);
        pinnedPresets.forEach((preset, idx) => {
          children.push({
            id: `qa-menu-preset-${preset.id}`,
            label: `预设：${preset.name}`,
            separatorBefore: idx === 0,
            failureLabel: t("失败提示"),
            run: () => void executePreset(preset.id, "all", ctxTarget),
          });
        });

        return [
          {
            id: "quick-actions-group",
            label: t("标题"),
            icon: { key: "quick-actions-bolt" },
            separatorBefore: true,
            children,
          },
        ];
      },
    }),
  );

  // 3. Editor Header Action: Floating Command Palette Trigger Pill
  slots.inject("editor.header.actions", () =>
    slots.register(
      { id: "quick-actions-header-btn", name: "editor.header.actions" },
      () => {
        useSyncExternalStore(subscribeClient, getClientVersion);
        return (
          <Button
            onClick={() => {
              paletteOpen = true;
              notifyClient();
            }}
            size="compact"
            title="打开 Excalibur 风格快捷命令台，搜索所有剪辑命令、宏与预设"
            variant="outline"
          >
            {launcherKeys ? `⚡ 命令台 ${launcherKeys}` : "⚡ 命令台"}
          </Button>
        );
      },
    ),
  );

  // 4. Timeline Toolbar Actions: Up to 2 user-pinned quick buttons
  function renderToolbarTarget(
    pin: PinnedToolbarTarget,
    summary: SelectionContextSummary,
  ): { label: string; disabled: boolean; onClick: () => void } | null {
    if (pin.kind === "command") {
      const def = ATOMIC_COMMAND_MAP[pin.id];
      if (!def) return null;
      const req = checkRequirement(def.requirement, summary);
      return {
        label: def.title.replace(/\s*\([^)]*\)$/, ""),
        disabled: !req.ok,
        onClick: () => void executeAtomicCommand(def.id, def.defaultParams),
      };
    }
    if (pin.kind === "macro") {
      const macro = state.macros.find((m) => m.id === pin.id);
      if (!macro) return null;
      return {
        label: macro.name,
        disabled: summary.totalSelected === 0,
        onClick: () => void executeMacro(macro.id),
      };
    }
    const preset = state.presets.find((p) => p.id === pin.id);
    if (!preset) return null;
    return {
      label: preset.name,
      disabled: summary.totalSelected === 0,
      onClick: () => void executePreset(preset.id, "all"),
    };
  }

  slots.inject("timeline.toolbar.actions", () =>
    slots.register(
      { id: "quick-actions-timeline-btn", name: "timeline.toolbar.actions" },
      () => {
        useSyncExternalStore(subscribeClient, getClientVersion);
        useSyncExternalStore(selection.subscribe, selection.getSnapshot);
        useSyncExternalStore(project.subscribe, project.getSnapshot);

        const { ctxSummary } = buildSelectionContext();
        const pins = state.config.toolbarPins.slice(0, 2);
        if (!pins.length) return null;

        return (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            {pins.map((pin, idx) => {
              const info = renderToolbarTarget(pin, ctxSummary);
              if (!info) return null;
              return (
                <Button
                  disabled={info.disabled}
                  key={`${pin.kind}:${pin.id}:${idx}`}
                  onClick={info.onClick}
                  size="compact"
                  title={info.label}
                  variant="ghost"
                >
                  {ctxSummary.totalSelected > 0
                    ? `${info.label} (${ctxSummary.totalSelected})`
                    : info.label}
                </Button>
              );
            })}
          </div>
        );
      },
    ),
  );

  // 5. Workspace Panel: 3-Tab Studio Workbench
  function QuickActionsPanelWrapper() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    useSyncExternalStore(subscribeClient, getClientVersion);
    useSyncExternalStore(project!.subscribe, project!.getSnapshot);
    useSyncExternalStore(selection!.subscribe, selection!.getSnapshot);
    useSyncExternalStore(playback!.editor.subscribe, playback!.editor.getSnapshot);

    const { ctxSummary, itemIds } = buildSelectionContext();

    return (
      <QuickActionsWorkspacePanel
        fileActions={fileActionsService}
        firstSelectedItemId={itemIds[0] ?? null}
        onApplyPreset={(presetId, scope) => executePreset(presetId, scope)}
        onCapturePreset={async (name) => {
          const itemId = itemIds[0];
          if (!itemId) return null;
          const res = await remote.quickActions.capturePreset({
            timelineId: ctxSummary.timelineId,
            itemId,
            name,
          });
          if (!res.ok) return null;
          await refreshState();
          return attributePresetSchema.parse(JSON.parse(res.value.json));
        }}
        onDeleteMacro={async (id) => {
          await remote.quickActions.deleteMacro({ id });
          await refreshState();
        }}
        onDeletePreset={async (id) => {
          await remote.quickActions.deletePreset({ id });
          await refreshState();
        }}
        onExecuteCommand={(id, params) => executeAtomicCommand(id, params)}
        onExecuteMacro={(id) => executeMacro(id)}
        onExportBundle={async () => {
          const res = await remote.quickActions.exportBundle();
          if (!res.ok) throw res.error;
          return res.value.json;
        }}
        onImportBundle={async (json) => {
          const res = await remote.quickActions.importBundle({ json });
          if (!res.ok) throw res.error;
          await refreshState();
          return res.value;
        }}
        onOpenPalette={() => {
          paletteOpen = true;
          notifyClient();
        }}
        onResetDefaultMacros={async () => {
          await remote.quickActions.resetDefaultMacros();
          await refreshState();
        }}
        onBindLauncherShortcut={bindLauncherShortcut}
        onBindShortcut={bindShortcut}
        onSaveConfig={saveConfig}
        onSaveMacro={async (macro: UserMacro) => {
          await remote.quickActions.saveMacro({ json: JSON.stringify(macro) });
          await refreshState();
        }}
        paletteLauncherKeys={launcherKeys}
        selectionCtx={ctxSummary}
        shortcutStatuses={shortcutStatuses}
        state={state}
      />
    );
  }

  slots.inject("workspace.panels", () =>
    slots.register(
      {
        id: "quick-actions",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      QuickActionsPanelWrapper,
    ),
  );

  // Initial state hydration
  void refreshState();
}
