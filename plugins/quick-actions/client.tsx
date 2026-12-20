import { CATALOGS, translateFor } from "./i18n";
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
  CANDIDATE_SAFE_SHORTCUTS,
  buildAgentShortcutMatchPrompt,
  buildLauncherCandidates,
  detectOsHotkeyRisk,
  extractAssistantTextFromMessages,
  normalizeSpecSignature,
  parseAgentShortcutPlan,
  parseRegistrationConflictError,
  type AgentShortcutAuditItem,
  type AgentShortcutMatchChange,
  type AgentShortcutMatchResult,
  type ShortcutConflictReport,
} from "./conflict-detector";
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
    notifyClient();
    c.effect(() => () => {
      sessionsService = undefined;
      notifyClient();
    });
  });
  ctx.inject(["fileActions"], (c) => {
    fileActionsService = c.fileActions;
    c.effect(() => () => {
      fileActionsService = undefined;
    });
  });

  locale.register("chatcut.quick-actions", CATALOGS);
  const t = locale.bind("chatcut.quick-actions");
  ctx.effect(() => locale.subscribe(() => notifyClient()));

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
  let shortcutReports: Record<string, ShortcutConflictReport> = {};
  let hudToast: { id: number; ok: boolean; message: string } | null = null;
  let hudTimer: ReturnType<typeof setTimeout> | null = null;
  let hudSeq = 0;
  let clientVersion = 0;

  const isMacPlatform = () =>
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

  const specSignature = (spec: ShortcutSpec) =>
    normalizeSpecSignature(spec, isMacPlatform());

  const showHudToast = (message: string, ok: boolean) => {
    hudSeq += 1;
    hudToast = { id: hudSeq, ok, message };
    if (hudTimer) clearTimeout(hudTimer);
    hudTimer = setTimeout(() => {
      hudToast = null;
      hudTimer = null;
      notifyClient();
    }, 2800);
    notifyClient();
  };

  const emitNotify = (message: string, ok: boolean) => {
    try {
      contextMenus!.notify(message, ok);
    } catch {
      // ignore if host toast unavailable
    }
    showHudToast(message, ok);
  };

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
      emitNotify(res.message, res.ok);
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
      emitNotify(err.message, false);
      return err;
    }
    emitNotify(res.value.message, res.value.ok);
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
      return { ok: false, updatedCount: 0, message: t("当前时间线不存在") };
    }

    if (commandId === "jump-timeline-start") {
      await playback!.editor.seek(0 as never);
      return { ok: true, updatedCount: 1, message: t("已跳回时间线片头 00:00:00") };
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
        message: t("已跳到时间线片尾 {tc}", { tc: formatTimecode(maxEnd, summary.fps) }),
      };
    }

    if (commandId === "jump-sel-start" || commandId === "jump-sel-end") {
      const items = itemIds
        .map((id) => timeline.items[id])
        .filter((i): i is NonNullable<typeof i> => Boolean(i));
      if (!items.length) {
        return { ok: false, updatedCount: 0, message: t("请先在时间线选中至少一个片段") };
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
        message: t("播放头已跳到 {tc}", { tc: formatTimecode(frame, summary.fps) }),
      };
    }

    if (commandId === "ai-prompt") {
      if (!sessionsService) {
        return { ok: false, updatedCount: 0, message: t("当前宿主未提供 AI 对话服务") };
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
        message: t("已附带选中上下文发送给 ChatCut AI，请在左侧对话查看进度"),
      };
    }

    return { ok: false, updatedCount: 0, message: t("不支持的客户端命令") };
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
      emitNotify(err.message, false);
      return err;
    }
    emitNotify(res.value.message, res.value.ok);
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
      emitNotify(err.message, false);
      return err;
    }
    emitNotify(res.value.message, res.value.ok);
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

  function probeSingleShortcut(
    probeId: string,
    spec: ShortcutSpec,
  ): { ok: true } | { ok: false; error: unknown } {
    try {
      const dispose = shortcuts!.register({
        id: probeId as ShortcutCommandId,
        aliases: [],
        defaults: buildDefaultsMap(spec),
        label: () => t("热键冲突探测"),
        modals: [],
        regions: ["page"],
        resolve: () => ({ status: "pass" }),
      });
      dispose();
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    }
  }

  let probeCounter = 0;
  function findConflictFreeSuggestion(
    usedSigs: ReadonlySet<string>,
  ): ShortcutSpec | undefined {
    const isMac = isMacPlatform();
    for (const candidate of CANDIDATE_SAFE_SHORTCUTS) {
      const sig = specSignature(candidate);
      if (usedSigs.has(sig)) continue;
      if (detectOsHotkeyRisk(candidate, isMac, t)) continue;
      probeCounter += 1;
      const probe = probeSingleShortcut(
        `chatcut.quick-actions.probe.${probeCounter}`,
        candidate,
      );
      if (probe.ok) return candidate;
    }
    return undefined;
  }

  function resolveUidLabel(uid: string): string {
    if (uid === "launcher") return t("主命令台唤起键");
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
        label: `${t("标题")} · ${t("宏：{name}", { name: macro.name })}`,
        runner: () => void executeMacro(macroId),
      };
    }
    if (uid.startsWith("preset:")) {
      const presetId = uid.slice(7);
      const preset = state.presets.find((p) => p.id === presetId);
      if (!preset) return null;
      return {
        label: `${t("标题")} · ${t("预设：{name}", { name: preset.name })}`,
        runner: () => void executePreset(presetId, "all"),
      };
    }
    return null;
  }

  function collectAllUsedSigs(excludeKey?: string): Set<string> {
    const used = new Set<string>();
    if (excludeKey !== "launcher" && launcherSpec) {
      used.add(specSignature(launcherSpec));
    }
    for (const [uid, spec] of Object.entries(state.config.shortcuts)) {
      if (uid === excludeKey || !spec?.code) continue;
      used.add(specSignature(spec));
    }
    return used;
  }

  function syncDynamicShortcuts() {
    clearDynamicShortcuts();
    const isMac = isMacPlatform();
    const nextStatuses: Record<string, { ok: boolean; error?: string }> = {};
    const nextReports: Record<string, ShortcutConflictReport> = {};
    if (shortcutReports.launcher) {
      nextReports.launcher = shortcutReports.launcher;
    }

    const claimed = new Map<string, string>();
    if (launcherSpec) {
      claimed.set(specSignature(launcherSpec), "launcher");
    }

    for (const [uid, spec] of Object.entries(state.config.shortcuts)) {
      if (!spec?.code) continue;
      const info = createUidRunner(uid);
      if (!info) continue;

      const sig = specSignature(spec);
      const dupOwner = claimed.get(sig);
      if (dupOwner) {
        const ownerLabel = resolveUidLabel(dupOwner);
        nextStatuses[uid] = {
          ok: false,
          error: t("与「{label}」重复绑定", { label: ownerLabel }),
        };
        nextReports[uid] = {
          severity: "error",
          kind: "plugin-duplicate",
          conflictWithId: dupOwner,
          conflictWithLabel: ownerLabel,
          summary: t("与插件内「{label}」重复", { label: ownerLabel }),
          detail: t("已被插件内「{label}」占用", { label: ownerLabel }),
        };
        continue;
      }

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
        claimed.set(sig, uid);
        const risk = detectOsHotkeyRisk(spec, isMac, t);
        nextStatuses[uid] = { ok: true };
        nextReports[uid] = risk
          ? {
              severity: "warning",
              kind: "os-risk",
              summary: risk.summary,
              detail: risk.detail,
            }
          : {
              severity: "ok",
              kind: "none",
              summary: t("无冲突，已生效"),
              detail: formatShortcutSpec(spec),
            };
      } catch (err) {
        const parsed = parseRegistrationConflictError(err, t);
        nextStatuses[uid] = {
          ok: false,
          error: parsed.summary,
        };
        nextReports[uid] = {
          severity: "error",
          ...parsed,
        };
      }
    }

    // Attach conflict-free suggestions after all active shortcuts are registered
    const allUsed = new Set(claimed.keys());
    for (const report of Object.values(nextReports)) {
      if (report.severity === "error" || report.severity === "warning") {
        const suggested = findConflictFreeSuggestion(allUsed);
        if (suggested) {
          report.suggestedSpec = suggested;
        }
      }
    }

    shortcutStatuses = nextStatuses;
    shortcutReports = nextReports;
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
      label: () => `${t("标题")} · ${t("打开浮动命令台")}`,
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
    const isMac = isMacPlatform();
    const preferred = state.config.launcherShortcut;
    const candidates = buildLauncherCandidates(preferred, isMac);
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

    let firstErr: unknown = null;
    for (let i = 0; i < candidates.length; i += 1) {
      const candidate = candidates[i]!;
      try {
        launcherDisposer = registerLauncherCandidate(candidate);
        launcherSpec = candidate;
        launcherKeys = candidate ? formatShortcutSpec(candidate) : "";
        activeLauncherSig = candidate ? specSignature(candidate) : "none";
        if (i > 0 && preferred && firstErr) {
          const parsed = parseRegistrationConflictError(firstErr, t);
          shortcutReports = {
            ...shortcutReports,
            launcher: {
              severity: "error",
              ...parsed,
              detail: `${parsed.detail} (${launcherKeys || t("未绑定")})`,
              suggestedSpec: candidate ?? undefined,
            },
          };
        } else if (candidate) {
          const risk = detectOsHotkeyRisk(candidate, isMac, t);
          shortcutReports = {
            ...shortcutReports,
            launcher: risk
              ? {
                  severity: "warning",
                  kind: "os-risk",
                  summary: risk.summary,
                  detail: risk.detail,
                  suggestedSpec: { code: "KeyP", modifiers: ["primary", "shift"] },
                }
              : {
                  severity: "ok",
                  kind: "none",
                  summary: t("无冲突，已生效"),
                  detail: t("当前唤起键：{keys}", { keys: launcherKeys }),
                },
          };
        } else {
          shortcutReports = {
            ...shortcutReports,
            launcher: {
              severity: "warning",
              kind: "host-builtin",
              summary: t("未绑定唤起键"),
              detail: t("请点击「改唤起键」指定一个无冲突组合键"),
              suggestedSpec: { code: "KeyP", modifiers: ["primary", "shift"] },
            },
          };
        }
        return;
      } catch (err) {
        if (i === 0) firstErr = err;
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
      return { ok: true, message: t("已清除快捷键") };
    }
    const isMac = isMacPlatform();
    const sig = specSignature(spec);
    if (launcherSpec && specSignature(launcherSpec) === sig) {
      const sug = findConflictFreeSuggestion(collectAllUsedSigs(uid));
      return {
        ok: false,
        message: `${t("已被插件内「{label}」占用", { label: t("主命令台唤起键") })}${sug ? ` (${t("推荐改用 {keys}", { keys: formatShortcutSpec(sug) })})` : ""}`,
      };
    }
    const dup = Object.entries(state.config.shortcuts).find(
      ([otherUid, otherSpec]) =>
        otherUid !== uid && otherSpec && specSignature(otherSpec) === sig,
    );
    if (dup) {
      const sug = findConflictFreeSuggestion(collectAllUsedSigs(uid));
      return {
        ok: false,
        message: `${t("已被插件内「{label}」占用", { label: resolveUidLabel(dup[0]) })}${sug ? ` (${t("推荐改用 {keys}", { keys: formatShortcutSpec(sug) })})` : ""}`,
      };
    }

    clearDynamicShortcuts();
    const probe = probeSingleShortcut(
      `chatcut.quick-actions.dyn.${uid}`,
      spec,
    );
    if (!probe.ok) {
      syncDynamicShortcuts();
      const parsed = parseRegistrationConflictError(probe.error, t);
      const sug = findConflictFreeSuggestion(collectAllUsedSigs(uid));
      return {
        ok: false,
        message: `${formatShortcutSpec(spec)} ${parsed.summary}${sug ? ` (${t("推荐改用 {keys}", { keys: formatShortcutSpec(sug) })})` : ""}`,
      };
    }

    await saveConfig({
      ...state.config,
      shortcuts: { ...state.config.shortcuts, [uid]: spec },
    });
    const risk = detectOsHotkeyRisk(spec, isMac, t);
    if (risk) {
      return {
        ok: true,
        message: `${t("已绑定并生效：{keys}", { keys: formatShortcutSpec(spec) })} · ${risk.summary}`,
      };
    }
    return { ok: true, message: t("已绑定并生效：{keys}", { keys: formatShortcutSpec(spec) }) };
  }

  async function bindLauncherShortcut(
    spec: ShortcutSpec | null,
  ): Promise<{ ok: boolean; message: string }> {
    const isMac = isMacPlatform();
    const targetSpec: ShortcutSpec = spec ?? {
      code: "KeyP",
      modifiers: ["primary", "shift"],
    };
    const sig = specSignature(targetSpec);
    const dup = Object.entries(state.config.shortcuts).find(
      ([, otherSpec]) => otherSpec && specSignature(otherSpec) === sig,
    );
    if (dup) {
      const sug = findConflictFreeSuggestion(collectAllUsedSigs("launcher"));
      return {
        ok: false,
        message: `${t("已被插件内「{label}」占用", { label: resolveUidLabel(dup[0]) })}${sug ? ` (${t("推荐改用 {keys}", { keys: formatShortcutSpec(sug) })})` : ""}`,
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
    } catch (err) {
      syncLauncherShortcut(true);
      const parsed = parseRegistrationConflictError(err, t);
      const sug = findConflictFreeSuggestion(collectAllUsedSigs("launcher"));
      return {
        ok: false,
        message: `${formatShortcutSpec(targetSpec)} ${parsed.summary}${sug ? ` (${t("推荐改用 {keys}", { keys: formatShortcutSpec(sug) })})` : ""}`,
      };
    }

    await saveConfig({ ...state.config, launcherShortcut: targetSpec });
    syncLauncherShortcut(true);
    syncDynamicShortcuts();
    notifyClient();
    const risk = detectOsHotkeyRisk(targetSpec, isMac, t);
    if (risk) {
      return {
        ok: true,
        message: `${t("已更换命令台唤起键：{keys}", { keys: formatShortcutSpec(targetSpec) })} · ${risk.summary}`,
      };
    }
    return {
      ok: true,
      message: t("已更换命令台唤起键：{keys}", { keys: formatShortcutSpec(targetSpec) }),
    };
  }

  async function testShortcut(
    spec: ShortcutSpec,
  ): Promise<ShortcutConflictReport> {
    const isMac = isMacPlatform();
    const sig = specSignature(spec);
    const usedSigs = collectAllUsedSigs();

    if (launcherSpec && specSignature(launcherSpec) === sig) {
      return {
        severity: "error",
        kind: "plugin-duplicate",
        conflictWithId: "launcher",
        conflictWithLabel: t("主命令台唤起键"),
        summary: t("已被插件内「{label}」占用", { label: t("主命令台唤起键") }),
        detail: t("已被插件内「{label}」占用", { label: t("主命令台唤起键") }),
        suggestedSpec: findConflictFreeSuggestion(usedSigs),
      };
    }

    const dup = Object.entries(state.config.shortcuts).find(
      ([, otherSpec]) => otherSpec && specSignature(otherSpec) === sig,
    );
    if (dup) {
      const label = resolveUidLabel(dup[0]);
      return {
        severity: "error",
        kind: "plugin-duplicate",
        conflictWithId: dup[0],
        conflictWithLabel: label,
        summary: t("已被插件内「{label}」占用", { label }),
        detail: t("已被插件内「{label}」占用", { label }),
        suggestedSpec: findConflictFreeSuggestion(usedSigs),
      };
    }

    probeCounter += 1;
    const probe = probeSingleShortcut(
      `chatcut.quick-actions.probe.${probeCounter}`,
      spec,
    );
    if (!probe.ok) {
      const parsed = parseRegistrationConflictError(probe.error, t);
      return {
        severity: "error",
        ...parsed,
        suggestedSpec: findConflictFreeSuggestion(usedSigs),
      };
    }

    const risk = detectOsHotkeyRisk(spec, isMac, t);
    if (risk) {
      return {
        severity: "warning",
        kind: "os-risk",
        summary: risk.summary,
        detail: risk.detail,
        suggestedSpec: findConflictFreeSuggestion(usedSigs),
      };
    }

    return {
      severity: "ok",
      kind: "none",
      summary: t("{keys} 当前无冲突，可放心使用", { keys: formatShortcutSpec(spec) }),
      detail: t("已通过插件内查重、ChatCut 宿主预设冲突探测与系统热键风险检测"),
    };
  }

  function runConflictAudit(): {
    totalBound: number;
    errorCount: number;
    warningCount: number;
  } {
    syncLauncherShortcut(true);
    syncDynamicShortcuts();
    notifyClient();
    const reports = Object.values(shortcutReports);
    return {
      totalBound: reports.length,
      errorCount: reports.filter((r) => r.severity === "error").length,
      warningCount: reports.filter((r) => r.severity === "warning").length,
    };
  }

  async function autoFixConflicts(): Promise<{
    fixed: number;
    remaining: number;
    message: string;
  }> {
    syncLauncherShortcut(true);
    syncDynamicShortcuts();

    const usedSigs = new Set<string>();
    for (const [uid, report] of Object.entries(shortcutReports)) {
      if (report.severity === "error") continue;
      if (uid === "launcher" && launcherSpec) {
        usedSigs.add(specSignature(launcherSpec));
      } else if (state.config.shortcuts[uid]) {
        usedSigs.add(specSignature(state.config.shortcuts[uid]!));
      }
    }

    let nextLauncher = state.config.launcherShortcut;
    const nextShortcuts = { ...state.config.shortcuts };
    let fixed = 0;

    for (const [uid, report] of Object.entries(shortcutReports)) {
      if (report.severity !== "error") continue;
      const replacement = findConflictFreeSuggestion(usedSigs);
      if (!replacement) continue;
      usedSigs.add(specSignature(replacement));
      if (uid === "launcher") {
        nextLauncher = replacement;
      } else if (nextShortcuts[uid]) {
        nextShortcuts[uid] = replacement;
      }
      fixed += 1;
    }

    if (fixed > 0) {
      await saveConfig({
        ...state.config,
        launcherShortcut: nextLauncher,
        shortcuts: nextShortcuts,
      });
      syncLauncherShortcut(true);
      syncDynamicShortcuts();
      notifyClient();
    }

    const remaining = Object.values(shortcutReports).filter(
      (r) => r.severity === "error",
    ).length;
    return {
      fixed,
      remaining,
      message:
        fixed > 0
          ? remaining > 0
            ? t("已自动修复 {fixed} 个冲突热键，剩余 {rem} 个需手动更换", { fixed, rem: remaining })
            : t("已自动修复 {fixed} 个冲突热键（当前全部无冲突）", { fixed })
          : remaining > 0
            ? t("未找到可用的默认替代热键，请手动改键")
            : t("当前没有需要修复的冲突"),
    };
  }

  function collectVerifiedFreeCandidates(
    usedSigs: ReadonlySet<string>,
    limit = 36,
  ): { code: string; modifiers: ShortcutSpec["modifiers"]; display: string }[] {
    const isMac = isMacPlatform();
    const out: { code: string; modifiers: ShortcutSpec["modifiers"]; display: string }[] = [];
    const seen = new Set<string>(usedSigs);
    for (const candidate of CANDIDATE_SAFE_SHORTCUTS) {
      if (out.length >= limit) break;
      const sig = specSignature(candidate);
      if (seen.has(sig)) continue;
      if (detectOsHotkeyRisk(candidate, isMac, t)) continue;
      probeCounter += 1;
      const probe = probeSingleShortcut(
        `chatcut.quick-actions.probe.${probeCounter}`,
        candidate,
      );
      if (!probe.ok) continue;
      seen.add(sig);
      out.push({
        code: candidate.code,
        modifiers: [...candidate.modifiers],
        display: formatShortcutSpec(candidate, isMac),
      });
    }
    return out;
  }

  let agentMatchAbort: AbortController | null = null;
  function cancelAgentMatch() {
    if (agentMatchAbort) {
      agentMatchAbort.abort();
      agentMatchAbort = null;
    }
  }

  async function agentMatchShortcuts(): Promise<AgentShortcutMatchResult> {
    if (!sessionsService) {
      return {
        ok: false,
        appliedCount: 0,
        skippedCount: 0,
        summary: "",
        message: t("当前宿主未提供 AI 对话服务"),
        changes: [],
        skipped: [],
      };
    }

    cancelAgentMatch();
    const abortCtrl = new AbortController();
    agentMatchAbort = abortCtrl;
    const isMac = isMacPlatform();

    syncLauncherShortcut(true);
    syncDynamicShortcuts();

    const items: AgentShortcutAuditItem[] = [];
    const allowedUids = new Set<string>();

    if (launcherSpec || state.config.launcherShortcut) {
      const currentSpec = state.config.launcherShortcut ?? launcherSpec;
      const report = shortcutReports.launcher ?? {
        severity: "ok" as const,
        kind: "none" as const,
        summary: t("无冲突，已生效"),
        detail: "",
      };
      items.push({
        uid: "launcher",
        label: resolveUidLabel("launcher"),
        description: t("打开/关闭浮动命令台"),
        currentSpec,
        currentKeys: currentSpec ? formatShortcutSpec(currentSpec, isMac) : launcherKeys,
        severity: report.severity,
        kind: report.kind,
        summary: report.summary,
        detail: report.detail,
      });
      allowedUids.add("launcher");
    }

    for (const [uid, spec] of Object.entries(state.config.shortcuts)) {
      if (!spec?.code) continue;
      const cmdDesc = uid.startsWith("cmd:")
        ? ATOMIC_COMMAND_MAP[uid.slice(4) as AtomicCommandId]?.subtitle
        : undefined;
      const report = shortcutReports[uid] ?? {
        severity: shortcutStatuses[uid]?.ok === false ? ("error" as const) : ("ok" as const),
        kind: shortcutStatuses[uid]?.ok === false ? ("host-builtin" as const) : ("none" as const),
        summary:
          shortcutStatuses[uid]?.ok === false
            ? shortcutStatuses[uid]?.error ?? t("注册冲突")
            : t("无冲突，已生效"),
        detail: shortcutStatuses[uid]?.error ?? "",
      };
      items.push({
        uid,
        label: resolveUidLabel(uid),
        description: cmdDesc,
        currentSpec: spec,
        currentKeys: formatShortcutSpec(spec, isMac),
        severity: report.severity,
        kind: report.kind,
        summary: report.summary,
        detail: report.detail,
      });
      allowedUids.add(uid);
    }

    if (items.length === 0) {
      agentMatchAbort = null;
      return {
        ok: true,
        appliedCount: 0,
        skippedCount: 0,
        summary: t("当前没有需要匹配的快捷键"),
        message: t("当前没有需要匹配的快捷键"),
        changes: [],
        skipped: [],
      };
    }

    // Keep current shortcuts active during the Agent turn; probe genuinely free host keys.
    const availableCandidates = collectVerifiedFreeCandidates(new Set<string>(), 36);
    const promptText = buildAgentShortcutMatchPrompt({
      isMac,
      items,
      availableCandidates,
    });

    let replyText = "";
    let cancelled = false;
    let agentErrorMessage: string | null = null;
    const timeoutId = setTimeout(() => {
      abortCtrl.abort(new Error("timeout"));
    }, 90_000);

    try {
      const chatId = await sessionsService.create();
      if (abortCtrl.signal.aborted) {
        cancelled = true;
      } else {
        await sessionsService.using(
          chatId,
          { source: "chatcut.quick-actions", signal: abortCtrl.signal },
          async (ref) => {
            const { session } = await ref.ready;
            const initialLen = session.getSnapshot().messages.length;
            let sawRunning = false;
            let promptAccepted = false;
            let settled = false;
            let unsub: (() => void) | null = null;

            const waitForReply = new Promise<void>((resolve) => {
              const finish = () => {
                if (settled) return;
                settled = true;
                if (unsub) {
                  try {
                    unsub();
                  } catch {}
                  unsub = null;
                }
                abortCtrl.signal.removeEventListener("abort", onAbort);
                resolve();
              };

              const check = () => {
                if (settled) return;
                const snap = session.getSnapshot();
                if (snap.running) sawRunning = true;
                if (!promptAccepted || snap.running) return;
                const text = extractAssistantTextFromMessages(snap.messages, initialLen);
                if (sawRunning || text.length > 0 || snap.lastAgentError || snap.promptError) {
                  if (snap.lastAgentError) {
                    agentErrorMessage = snap.lastAgentError.message;
                  } else if (snap.promptError) {
                    agentErrorMessage = snap.promptError.message;
                  }
                  replyText = text;
                  finish();
                }
              };

              const onAbort = () => {
                cancelled = true;
                void session.cancel().catch(() => {});
                finish();
              };

              unsub = session.subscribe(check);
              abortCtrl.signal.addEventListener("abort", onAbort, { once: true });

              void session
                .prompt([{ type: "text", text: promptText }], "queue")
                .then((res) => {
                  if (!res.ok) {
                    agentErrorMessage = res.error.message;
                    promptAccepted = true;
                    finish();
                    return;
                  }
                  promptAccepted = true;
                  check();
                })
                .catch((err: unknown) => {
                  agentErrorMessage = err instanceof Error ? err.message : String(err);
                  promptAccepted = true;
                  finish();
                });
            });

            await waitForReply;
          },
        );
      }
    } catch (err) {
      if (abortCtrl.signal.aborted) {
        cancelled = true;
      } else {
        agentErrorMessage = err instanceof Error ? err.message : String(err);
      }
    } finally {
      clearTimeout(timeoutId);
      if (agentMatchAbort === abortCtrl) {
        agentMatchAbort = null;
      }
    }

    if (cancelled) {
      const isTimeout =
        abortCtrl.signal.reason instanceof Error &&
        abortCtrl.signal.reason.message === "timeout";
      return {
        ok: false,
        cancelled: !isTimeout,
        appliedCount: 0,
        skippedCount: 0,
        summary: "",
        message: isTimeout
          ? t("Agent 匹配超时（90s），可在左侧对话查看进度")
          : t("已取消 Agent 热键匹配"),
        changes: [],
        skipped: [],
      };
    }

    if (agentErrorMessage && !replyText) {
      return {
        ok: false,
        appliedCount: 0,
        skippedCount: 0,
        summary: "",
        message: t("Agent 匹配失败：{msg}", { msg: agentErrorMessage }),
        changes: [],
        skipped: [],
      };
    }

    const plan = parseAgentShortcutPlan(replyText, allowedUids, isMac);
    if (!plan) {
      return {
        ok: false,
        appliedCount: 0,
        skippedCount: 0,
        summary: "",
        message: t("Agent 已回复，但未解析出有效的热键匹配 JSON（可在左侧对话查看详情）"),
        changes: [],
        skipped: [],
      };
    }

    // Re-verify every proposed assignment against live host registration & OS risks
    let nextLauncher = state.config.launcherShortcut;
    const nextShortcuts = { ...state.config.shortcuts };
    const changes: AgentShortcutMatchChange[] = [];
    const skipped: Array<{ uid: string; label: string; reason: string }> = [];

    const claimed = new Map<string, string>();
    for (const item of items) {
      if (item.severity === "ok" && item.currentSpec && !(item.uid in plan.assignments)) {
        claimed.set(specSignature(item.currentSpec), item.uid);
      }
    }

    clearDynamicShortcuts();
    if (launcherDisposer) {
      try {
        launcherDisposer();
      } catch {}
      launcherDisposer = null;
    }

    try {
      for (const [uid, proposedSpec] of Object.entries(plan.assignments)) {
        const label = resolveUidLabel(uid);
        const currentSpec =
          uid === "launcher" ? state.config.launcherShortcut : state.config.shortcuts[uid];
        const proposedSig = specSignature(proposedSpec);
        if (currentSpec && specSignature(currentSpec) === proposedSig) {
          claimed.set(proposedSig, uid);
          continue;
        }

        const dupOwner = claimed.get(proposedSig);
        if (dupOwner && dupOwner !== uid) {
          skipped.push({
            uid,
            label,
            reason: t("与「{label}」重复绑定", { label: resolveUidLabel(dupOwner) }),
          });
          continue;
        }

        const osRisk = detectOsHotkeyRisk(proposedSpec, isMac, t);
        if (osRisk) {
          skipped.push({
            uid,
            label,
            reason: osRisk.summary,
          });
          continue;
        }

        try {
          if (uid === "launcher") {
            const dispose = registerLauncherCandidate(proposedSpec);
            dispose();
          } else {
            probeCounter += 1;
            const probe = probeSingleShortcut(
              `chatcut.quick-actions.probe.${probeCounter}`,
              proposedSpec,
            );
            if (!probe.ok) throw probe.error;
          }
        } catch (err) {
          const parsed = parseRegistrationConflictError(err, t);
          skipped.push({
            uid,
            label,
            reason: parsed.summary,
          });
          continue;
        }

        const fromKeys = currentSpec ? formatShortcutSpec(currentSpec, isMac) : t("未绑定");
        const toKeys = formatShortcutSpec(proposedSpec, isMac);
        if (uid === "launcher") {
          nextLauncher = proposedSpec;
        } else {
          nextShortcuts[uid] = proposedSpec;
        }
        claimed.set(proposedSig, uid);
        changes.push({ uid, label, fromKeys, toKeys });
      }
    } finally {
      syncLauncherShortcut(true);
      syncDynamicShortcuts();
    }

    if (changes.length > 0) {
      await saveConfig({
        ...state.config,
        launcherShortcut: nextLauncher,
        shortcuts: nextShortcuts,
      });
      syncLauncherShortcut(true);
      syncDynamicShortcuts();
      notifyClient();
    } else {
      notifyClient();
    }

    const message =
      changes.length > 0
        ? `Agent 已匹配并应用 ${changes.length} 项热键${skipped.length > 0 ? `（跳过 ${skipped.length} 项冲突/风险建议）` : ""}`
        : skipped.length > 0
          ? `Agent 建议的 ${skipped.length} 项热键均未通过宿主复核，未修改现有配置`
          : plan.summary || "Agent 评估当前热键方案已最优，无需调整";
    const ok = changes.length > 0 || skipped.length === 0;
    emitNotify(message, ok);

    return {
      ok,
      appliedCount: changes.length,
      skippedCount: skipped.length,
      summary: plan.summary,
      message,
      changes,
      skipped,
    };
  }

  ctx.effect(() => {
    syncLauncherShortcut(true);
    notifyClient();
    return () => {
      cancelAgentMatch();
      if (hudTimer) clearTimeout(hudTimer);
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
      useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
      useSyncExternalStore(subscribeClient, getClientVersion);
      useSyncExternalStore(project!.subscribe, project!.getSnapshot);
      useSyncExternalStore(selection!.subscribe, selection!.getSnapshot);
      useSyncExternalStore(playback!.editor.subscribe, playback!.editor.getSnapshot);

      const { ctxSummary, itemIds } = buildSelectionContext();

      return (
        <>
          <CommandPaletteModal
            t={t}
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
          {hudToast ? (
            <div
              className={`qa-hud-toast ${hudToast.ok ? "" : "is-err"}`}
              key={hudToast.id}
            >
              {hudToast.ok ? "⚡ " : "⚠ "}
              {hudToast.message}
            </div>
          ) : null}
        </>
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
            label: `${t("打开命令台…")} ${launcherKeys ? `(${launcherKeys})` : ""}`.trim(),
            commandId: launcherId,
            run: () => {
              paletteOpen = true;
              notifyClient();
            },
          },
          {
            id: "qa-menu-fill",
            label: t("撑满画布 (Fill)"),
            separatorBefore: true,
            failureLabel: t("失败提示"),
            run: () => void executeAtomicCommand("fill-frame", undefined, ctxTarget),
          },
          {
            id: "qa-menu-duck",
            label: `${t("压低背景音量 (Duck)")} (-12 dB)`,
            failureLabel: t("失败提示"),
            run: () =>
              void executeAtomicCommand("duck-bg", { duckDb: -12 }, ctxTarget),
          },
          {
            id: "qa-menu-mute",
            label: t("智能静音 / 启用切换"),
            failureLabel: t("失败提示"),
            run: () => void executeAtomicCommand("mute-toggle", undefined, ctxTarget),
          },
          {
            id: "qa-menu-align",
            label: t("起点对齐到播放头"),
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
            label: t("宏：{name}", { name: macro.name }),
            separatorBefore: idx === 0,
            failureLabel: t("失败提示"),
            run: () => void executeMacro(macro.id, ctxTarget),
          });
        });

        const pinnedPresets = state.presets.filter((p) => p.pinnedToContextMenu);
        pinnedPresets.forEach((preset, idx) => {
          children.push({
            id: `qa-menu-preset-${preset.id}`,
            label: t("预设：{name}", { name: preset.name }),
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
        useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
        useSyncExternalStore(subscribeClient, getClientVersion);
        return (
          <Button
            onClick={() => {
              paletteOpen = true;
              notifyClient();
            }}
            size="compact"
            title={t("打开浮动命令台")}
            variant="outline"
          >
            {launcherKeys ? `⚡ ${t("打开命令台")} ${launcherKeys}` : `⚡ ${t("打开命令台")}`}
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
        label: translateFor(locale!.getSnapshot().active, def.title).replace(/\s*\([^)]*\)$/, ""),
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
        useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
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
        canAgentMatch={Boolean(sessionsService)}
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
        onAgentMatchShortcuts={agentMatchShortcuts}
        onAutoFixConflicts={autoFixConflicts}
        onBindLauncherShortcut={bindLauncherShortcut}
        onBindShortcut={bindShortcut}
        onCancelAgentMatch={cancelAgentMatch}
        onRunConflictAudit={runConflictAudit}
        onSaveConfig={saveConfig}
        onTestShortcut={testShortcut}
        onSaveMacro={async (macro: UserMacro) => {
          await remote.quickActions.saveMacro({ json: JSON.stringify(macro) });
          await refreshState();
        }}
        paletteLauncherKeys={launcherKeys}
        selectionCtx={ctxSummary}
        shortcutReports={shortcutReports}
        shortcutStatuses={shortcutStatuses}
        state={state}
        t={t}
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
