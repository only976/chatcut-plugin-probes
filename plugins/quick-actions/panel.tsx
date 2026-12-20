import { translateFor } from "./i18n";
import type { FileActions } from "@chatcut/plugin";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  AgentShortcutMatchResult,
  ShortcutConflictReport,
} from "./conflict-detector";
import type { SelectionContextSummary } from "./palette";
import { checkRequirement } from "./palette";
import {
  ATOMIC_COMMAND_MAP,
  ATOMIC_COMMANDS,
  CLIP_COLOR_META,
  CLIP_COLORS,
  MARKER_COLOR_META,
  MARKER_COLORS,
  formatShortcutSpec,
  formatTimecode,
  isSupportedShortcutCode,
  makeId,
  scoreFuzzyMatch,
  type AttributePreset,
  type AtomicCommandId,
  type CommandParams,
  type ExecutionResult,
  type MacroStep,
  type PinnedToolbarTarget,
  type PresetApplyScope,
  type QuickActionsConfig,
  type QuickActionsState,
  type ShortcutMod,
  type ShortcutSpec,
  type UserMacro,
} from "./shared";

const HOST_STEP_COMMANDS = ATOMIC_COMMANDS.filter((c) => c.execution === "host");
const ACCENT_CHOICES = [
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#7A51A8",
  "#ec4899",
  "#B85216",
  "#2D6EB5",
  "#1B7D80",
];

const CURATED_COMMAND_IDS: readonly AtomicCommandId[] = [
  "fill-frame",
  "fit-frame",
  "pip-corner",
  "scale-percent",
  "duck-bg",
  "mute-toggle",
  "set-speed",
  "align-playhead-start",
];

type PanelTab = "quick" | "studio";
type QuickFilter = "recommended" | "all" | "visual" | "audio" | "timeline" | "macros";

type QuickActionCardItem = {
  uid: string;
  kind: "command" | "macro" | "preset";
  title: string;
  subtitle: string;
  accent: string;
  badge?: string;
  applicable: boolean;
  disabledReason: string | null;
  favorite: boolean;
  searchKeywords: string[];
  pinyin?: string;
  run: () => Promise<ExecutionResult>;
};

export type QuickActionsPanelProps = {
  state: QuickActionsState;
  selectionCtx: SelectionContextSummary;
  firstSelectedItemId: string | null;
  shortcutStatuses: Readonly<Record<string, { ok: boolean; error?: string }>>;
  shortcutReports: Readonly<Record<string, ShortcutConflictReport>>;
  paletteLauncherKeys: string;
  canAgentMatch?: boolean;
  fileActions?: FileActions;
  t?: (key: string, params?: Record<string, string | number>) => string;
  onOpenPalette: () => void;
  onExecuteCommand: (
    commandId: AtomicCommandId,
    params?: CommandParams,
  ) => Promise<ExecutionResult>;
  onExecuteMacro: (macroId: string) => Promise<ExecutionResult>;
  onCapturePreset: (name?: string) => Promise<AttributePreset | null>;
  onApplyPreset: (
    presetId: string,
    scope: PresetApplyScope,
  ) => Promise<ExecutionResult>;
  onDeletePreset: (id: string) => Promise<void>;
  onSaveMacro: (macro: UserMacro) => Promise<void>;
  onDeleteMacro: (id: string) => Promise<void>;
  onResetDefaultMacros: () => Promise<void>;
  onSaveConfig: (next: QuickActionsConfig) => Promise<void>;
  onBindShortcut: (
    uid: string,
    spec: ShortcutSpec | null,
  ) => Promise<{ ok: boolean; message: string }>;
  onBindLauncherShortcut: (
    spec: ShortcutSpec | null,
  ) => Promise<{ ok: boolean; message: string }>;
  onTestShortcut: (spec: ShortcutSpec) => Promise<ShortcutConflictReport>;
  onRunConflictAudit: () => {
    totalBound: number;
    errorCount: number;
    warningCount: number;
  };
  onAutoFixConflicts: () => Promise<{
    fixed: number;
    remaining: number;
    message: string;
  }>;
  onAgentMatchShortcuts: () => Promise<AgentShortcutMatchResult>;
  onCancelAgentMatch?: () => void;
  onExportBundle: () => Promise<string>;
  onImportBundle: (json: string) => Promise<{
    macrosCount: number;
    presetsCount: number;
  }>;
};

export function QuickActionsWorkspacePanel({
  state,
  selectionCtx,
  firstSelectedItemId,
  shortcutStatuses,
  shortcutReports,
  paletteLauncherKeys,
  canAgentMatch = false,
  fileActions,
  t,
  onOpenPalette,
  onExecuteCommand,
  onExecuteMacro,
  onCapturePreset,
  onApplyPreset,
  onDeletePreset,
  onSaveMacro,
  onDeleteMacro,
  onResetDefaultMacros,
  onSaveConfig,
  onBindShortcut,
  onBindLauncherShortcut,
  onTestShortcut,
  onRunConflictAudit,
  onAutoFixConflicts,
  onAgentMatchShortcuts,
  onCancelAgentMatch,
  onExportBundle,
  onImportBundle,
}: QuickActionsPanelProps) {
  const tr = t ?? ((key: string, params?: Record<string, string | number>) => translateFor("zh", key, params));
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [panelWidth, setPanelWidth] = useState(0);
  const [tab, setTab] = useState<PanelTab>("quick");
  const [filter, setFilter] = useState<QuickFilter>("recommended");
  const [searchQuery, setSearchQuery] = useState("");
  const [compactMode, setCompactMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("chatcut.quick-actions.compact-mode.v1") === "1";
    } catch {
      return false;
    }
  });
  const toggleCompactMode = () => {
    setCompactMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("chatcut.quick-actions.compact-mode.v1", next ? "1" : "0");
      } catch {}
      return next;
    });
  };
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  // Recording state: null | "launcher" | "probe" | uid ("cmd:...", "macro:...", "preset:...")
  const [recordingTarget, setRecordingTarget] = useState<string | null>(null);
  const [conflictDrawerOpen, setConflictDrawerOpen] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    spec: ShortcutSpec;
    report: ShortcutConflictReport;
  } | null>(null);
  const [agentMatching, setAgentMatching] = useState(false);
  const [agentMatchResult, setAgentMatchResult] =
    useState<AgentShortcutMatchResult | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const doc = el.ownerDocument;
    if (fullscreen) {
      if (typeof el.showPopover === "function") {
        el.setAttribute("popover", "manual");
        try {
          el.showPopover();
        } catch {
          // already open or unsupported
        }
      } else {
        try {
          void el.requestFullscreen?.();
        } catch {
          // ignore
        }
      }
    }
    return () => {
      if (fullscreen) {
        try {
          el.hidePopover?.();
        } catch {
          // ignore
        }
        el.removeAttribute("popover");
        if (doc.fullscreenElement === el) {
          void doc.exitFullscreen?.().catch(() => undefined);
        }
      }
    };
  }, [fullscreen]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== "Escape" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (recordingTarget || conflictDrawerOpen) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      setFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen, recordingTarget, conflictDrawerOpen]);

  // Macro & preset studio state
  const [selectedMacroId, setSelectedMacroId] = useState<string>(
    () => state.macros[0]?.id ?? "",
  );
  const [draftMacro, setDraftMacro] = useState<UserMacro | null>(
    () => state.macros[0] ?? null,
  );
  const [presetNameInput, setPresetNameInput] = useState("");
  const [bundleModal, setBundleModal] = useState<{
    mode: "export" | "import";
    text: string;
  } | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmKey) return;
    const timer = setTimeout(() => setConfirmKey(null), 3000);
    return () => clearTimeout(timer);
  }, [confirmKey]);

  useEffect(() => {
    if (!bundleModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setBundleModal(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bundleModal]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    setPanelWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (typeof w === "number") setPanelWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!state.macros.length) {
      setSelectedMacroId("");
      setDraftMacro(null);
      return;
    }
    const found = state.macros.find((m) => m.id === selectedMacroId);
    if (found) {
      setDraftMacro(structuredClone(found));
    } else {
      setSelectedMacroId(state.macros[0]!.id);
      setDraftMacro(structuredClone(state.macros[0]!));
    }
  }, [state.macros, selectedMacroId]);

  // Capture-phase window keydown listener while recording a shortcut so ChatCut's
  // own shortcuts never steal keys mid-recording.
  useEffect(() => {
    if (!recordingTarget) return;
    const target = recordingTarget;
    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (e.key === "Escape") {
        setRecordingTarget(null);
        return;
      }
      if (["Meta", "Control", "Alt", "Shift", "Dead", "Process"].includes(e.key)) {
        return;
      }
      if (
        (e.code === "Backspace" || e.code === "Delete") &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey
      ) {
        if (target === "probe") {
          setProbeResult({
            spec: { code: e.code, modifiers: [] },
            report: {
              severity: "error",
              kind: "host-builtin",
              conflictWithId: "delete",
              conflictWithLabel: tr("native.delete"),
              summary: tr("与 ChatCut 原生「删除」冲突"),
              detail: tr("退格/删除键是默认剪辑删除键，请配合 ⌥ / ⇧ / ⌘ 组合测试"),
            },
          });
          setRecordingTarget(null);
          return;
        }
        void (async () => {
          const res =
            target === "launcher"
              ? await onBindLauncherShortcut(null)
              : await onBindShortcut(target, null);
          setToast(res);
          if (res.ok) setRecordingTarget(null);
        })();
        return;
      }
      if (!isSupportedShortcutCode(e.code)) {
        setToast({
          ok: false,
          message: tr("conflict.unsupported.detail"),
        });
        return;
      }
      const mods: ShortcutMod[] = [];
      if (e.ctrlKey) mods.push("control");
      if (e.altKey) mods.push("alt");
      if (e.shiftKey) mods.push("shift");
      if (e.metaKey) mods.push("meta");

      const spec: ShortcutSpec = { code: e.code, modifiers: mods };
      if (target === "probe") {
        void (async () => {
          const report = await onTestShortcut(spec);
          setProbeResult({ spec, report });
          setRecordingTarget(null);
        })();
        return;
      }

      const isFnKey = /^F([1-9]|1[0-9]|2[0-4])$/u.test(e.code);
      if (mods.length === 0 && !isFnKey) {
        setToast({
          ok: false,
          message: tr("为避免与单键播放/剪辑冲突，请至少配合 ⌥ / ⇧ / ⌘ / ⌃ 一起按下"),
        });
        return;
      }

      void (async () => {
        const res =
          target === "launcher"
            ? await onBindLauncherShortcut(spec)
            : await onBindShortcut(target, spec);
        setToast(res);
        if (res.ok) setRecordingTarget(null);
      })();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [recordingTarget, onBindLauncherShortcut, onBindShortcut, onTestShortcut]);

  const wide = panelWidth >= 680;
  const favSet = useMemo(
    () => new Set(state.config.favorites),
    [state.config.favorites],
  );

  function showResult(res: ExecutionResult) {
    setToast({ ok: res.ok, message: res.message });
  }

  async function runWithGuard(
    item: Pick<QuickActionCardItem, "title" | "applicable" | "disabledReason" | "run">,
  ) {
    if (busy) return;
    if (!item.applicable) {
      setToast({
        ok: false,
        message: tr("请先在下方时间线点选片段（{reason}），再执行「{title}」", {
          reason: tr(item.disabledReason ?? "不满足条件"),
          title: item.title,
        }),
      });
      return;
    }
    setBusy(true);
    try {
      showResult(await item.run());
    } finally {
      setBusy(false);
    }
  }

  async function runCmd(id: AtomicCommandId, params?: CommandParams, title?: string, disabledReason?: string | null, applicable = true) {
    if (busy) return;
    if (!applicable) {
      setToast({
        ok: false,
        message: tr("请先在下方时间线点选片段（{reason}），再执行「{title}」", {
          reason: tr(disabledReason ?? "不满足条件"),
          title: title ?? id,
        }),
      });
      return;
    }
    setBusy(true);
    try {
      showResult(await onExecuteCommand(id, params));
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavorite(uid: string) {
    const raw = uid.replace(/^cmd:/, "");
    const isFav = favSet.has(uid) || favSet.has(raw);
    const next = isFav
      ? state.config.favorites.filter((x) => x !== uid && x !== raw)
      : [...state.config.favorites, uid];
    await onSaveConfig({ ...state.config, favorites: next });
  }

  async function handleCapturePreset() {
    if (busy) return;
    if (!firstSelectedItemId) {
      setToast({ ok: false, message: tr("请先在下方时间线点选一个片段，再吸取它的样式") });
      return;
    }
    setBusy(true);
    try {
      const created = await onCapturePreset(presetNameInput.trim() || undefined);
      if (created) {
        setPresetNameInput("");
        setToast({ ok: true, message: tr("已吸取样式预设「{name}」", { name: created.name }) });
      } else {
        setToast({ ok: false, message: tr("吸取样式预设失败，请确认选中了有效片段") });
      }
    } finally {
      setBusy(false);
    }
  }

  function createNewMacro() {
    const now = Date.now();
    const fresh: UserMacro = {
      id: makeId("macro"),
      name: tr("自定义组合宏"),
      alias: "",
      description: tr("多步动作一次完成，支持 ⌘Z 一次撤销"),
      color: "#0ea5e9",
      steps: [
        { id: makeId("st"), commandId: "fill-frame" },
        { id: makeId("st"), commandId: "set-clip-color", params: { clipColor: "teal" } },
      ],
      pinnedToDeck: true,
      pinnedToContextMenu: true,
      pinnedToToolbar: false,
      createdAt: now,
      updatedAt: now,
    };
    setSelectedMacroId(fresh.id);
    setDraftMacro(fresh);
  }

  async function saveDraftMacro(): Promise<UserMacro | null> {
    if (!draftMacro) return null;
    const cleaned: UserMacro = {
      ...draftMacro,
      name: draftMacro.name.trim() || tr("未命名宏"),
      alias: draftMacro.alias.trim(),
      description: draftMacro.description.trim(),
      updatedAt: Date.now(),
    };
    await onSaveMacro(cleaned);
    setToast({ ok: true, message: tr("已保存宏「{name}」", { name: cleaned.name }) });
    return cleaned;
  }

  function updateStep(stepIndex: number, patch: Partial<MacroStep>) {
    if (!draftMacro) return;
    const nextSteps = draftMacro.steps.map((s, idx) =>
      idx === stepIndex ? { ...s, ...patch } : s,
    );
    setDraftMacro({ ...draftMacro, steps: nextSteps });
  }

  function moveStep(stepIndex: number, delta: number) {
    if (!draftMacro) return;
    const target = stepIndex + delta;
    if (target < 0 || target >= draftMacro.steps.length) return;
    const next = [...draftMacro.steps];
    const [picked] = next.splice(stepIndex, 1);
    next.splice(target, 0, picked!);
    setDraftMacro({ ...draftMacro, steps: next });
  }

  function removeStep(stepIndex: number) {
    if (!draftMacro || draftMacro.steps.length <= 1) return;
    setDraftMacro({
      ...draftMacro,
      steps: draftMacro.steps.filter((_, idx) => idx !== stepIndex),
    });
  }

  function addStep() {
    if (!draftMacro || draftMacro.steps.length >= 20) return;
    setDraftMacro({
      ...draftMacro,
      steps: [
        ...draftMacro.steps,
        { id: makeId("st"), commandId: "audio-fades", params: { fadeFrames: 4 } },
      ],
    });
  }

  async function updateToolbarPin(slotIdx: number, encoded: string) {
    const pins = [...state.config.toolbarPins];
    if (!encoded) {
      pins.splice(slotIdx, 1);
    } else {
      const [kind, id] = encoded.split("::") as [
        PinnedToolbarTarget["kind"],
        string,
      ];
      const nextItem = { kind, id } as PinnedToolbarTarget;
      if (slotIdx < pins.length) pins[slotIdx] = nextItem;
      else pins.push(nextItem);
    }
    await onSaveConfig({ ...state.config, toolbarPins: pins.slice(0, 2) });
  }

  async function openExportModal() {
    const json = await onExportBundle();
    setBundleModal({ mode: "export", text: json });
  }

  async function downloadBundleFile() {
    if (!bundleModal || !fileActions) return;
    const blob = new Blob([bundleModal.text], { type: "application/json" });
    await fileActions.save(
      {
        name: `chatcut-quick-actions-${new Date().toISOString().slice(0, 10)}.json`,
        mediaType: "application/json",
        read: async () => blob,
      },
      fileActions.canSaveAs ? "saveAs" : "download",
    );
    setToast({ ok: true, message: tr("已导出配置与宏JSON文件") });
  }

  async function submitImport() {
    if (!bundleModal) return;
    try {
      const res = await onImportBundle(bundleModal.text);
      setBundleModal(null);
      setToast({
        ok: true,
        message: tr("已导入 {m} 个宏、{p} 个样式预设", { m: res.macrosCount, p: res.presetsCount }),
      });
    } catch (err) {
      setToast({
        ok: false,
        message: `导入失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  // Build unified action cards for the Quick Workbench
  const allActionCards = useMemo(() => {
    const cards: QuickActionCardItem[] = [];

    for (const macro of state.macros) {
      const uid = `macro:${macro.id}`;
      const needsSel = !macro.steps.some(
        (s) => s.commandId === "add-marker" || s.commandId === "clear-markers",
      );
      const applicable = !needsSel || selectionCtx.totalSelected > 0;
      cards.push({
        uid,
        kind: "macro",
        title: macro.name,
        subtitle: macro.description || `${macro.steps.length} 步一键执行`,
        accent: macro.color,
        badge: `组合 · ${macro.steps.length}步`,
        applicable,
        disabledReason: applicable ? null : "需先选片段",
        favorite: favSet.has(uid) || macro.pinnedToDeck,
        searchKeywords: ["macro", "组合宏", macro.alias, ...macro.steps.map((s) => s.commandId)],
        run: () => onExecuteMacro(macro.id),
      });
    }

    for (const preset of state.presets) {
      const uid = `preset:${preset.id}`;
      const applicable = selectionCtx.totalSelected > 0;
      cards.push({
        uid,
        kind: "preset",
        title: preset.name,
        subtitle: `套用自「${preset.sourceItemName}」的样式`,
        accent: preset.color,
        badge: "样式预设",
        applicable,
        disabledReason: applicable ? null : "需先选片段",
        favorite: favSet.has(uid) || preset.pinnedToDeck,
        searchKeywords: ["preset", "样式", preset.sourceItemName],
        run: () => onApplyPreset(preset.id, "all"),
      });
    }

    for (const cmd of ATOMIC_COMMANDS) {
      const uid = `cmd:${cmd.id}`;
      const req = checkRequirement(cmd.requirement, selectionCtx);
      const isFav = favSet.has(cmd.id) || favSet.has(uid);
      cards.push({
        uid,
        kind: "command",
        title: cmd.title,
        subtitle: cmd.subtitle,
        accent: cmd.accent,
        applicable: req.ok,
        disabledReason: req.reason,
        favorite: isFav,
        searchKeywords: [...cmd.keywords],
        pinyin: cmd.pinyin,
        run: () => onExecuteCommand(cmd.id, cmd.defaultParams),
      });
    }

    return cards;
  }, [state.macros, state.presets, selectionCtx, favSet, onExecuteMacro, onApplyPreset, onExecuteCommand]);

  const visibleCards = useMemo(() => {
    const terms = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let scoped = allActionCards;

    if (terms.length > 0) {
      const scored = scoped
        .map((card) => ({
          card,
          score: scoreFuzzyMatch(terms, {
            title: card.title,
            subtitle: card.subtitle,
            pinyin: card.pinyin,
            keywords: card.searchKeywords,
          }),
        }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);
      return scored.map((x) => x.card);
    }

    if (filter === "recommended") {
      const picked: QuickActionCardItem[] = [];
      const seen = new Set<string>();
      const pushCard = (c: QuickActionCardItem | undefined) => {
        if (!c || seen.has(c.uid)) return;
        seen.add(c.uid);
        picked.push(c);
      };
      for (const id of CURATED_COMMAND_IDS) {
        pushCard(scoped.find((c) => c.uid === `cmd:${id}`));
      }
      for (const c of scoped) {
        if (c.kind === "macro" || c.kind === "preset" || c.favorite) {
          pushCard(c);
        }
      }
      return picked.slice(0, 14);
    }

    if (filter === "macros") {
      return scoped.filter((c) => c.kind === "macro" || c.kind === "preset");
    }
    if (filter === "visual" || filter === "audio" || filter === "timeline") {
      return scoped.filter(
        (c) =>
          c.kind === "command" &&
          ATOMIC_COMMAND_MAP[c.uid.slice(4) as AtomicCommandId]?.category === filter,
      );
    }
    return scoped;
  }, [allActionCards, filter, searchQuery]);

  const keyDisplay = paletteLauncherKeys || "⌘⇧P";

  const auditRows = useMemo(() => {
    const labelFor = (uid: string) => {
      if (uid === "launcher") return tr("主命令台唤起键");
      if (uid.startsWith("cmd:")) {
        const def = ATOMIC_COMMAND_MAP[uid.slice(4) as AtomicCommandId];
        return def ? tr(def.title) : uid;
      }
      if (uid.startsWith("macro:")) {
        return tr("宏：{name}", { name: state.macros.find((m) => m.id === uid.slice(6))?.name ?? uid });
      }
      if (uid.startsWith("preset:")) {
        return tr("预设：{name}", { name: state.presets.find((p) => p.id === uid.slice(7))?.name ?? uid });
      }
      return uid;
    };
    const rows: {
      uid: string;
      label: string;
      spec?: ShortcutSpec;
      keyText: string;
      report: ShortcutConflictReport;
    }[] = [];

    if (shortcutReports.launcher || state.config.launcherShortcut) {
      rows.push({
        uid: "launcher",
        label: tr("主命令台唤起键"),
        spec: state.config.launcherShortcut,
        keyText: keyDisplay,
        report: shortcutReports.launcher ?? {
          severity: "ok",
          kind: "none",
          summary: tr("无冲突，已生效"),
          detail: "",
        },
      });
    }
    for (const [uid, spec] of Object.entries(state.config.shortcuts)) {
      if (!spec?.code) continue;
      rows.push({
        uid,
        label: labelFor(uid),
        spec,
        keyText: formatShortcutSpec(spec),
        report: shortcutReports[uid] ?? {
          severity: shortcutStatuses[uid]?.ok === false ? "error" : "ok",
          kind: shortcutStatuses[uid]?.ok === false ? "host-builtin" : "none",
          summary:
            shortcutStatuses[uid]?.ok === false
              ? shortcutStatuses[uid]?.error ?? tr("注册冲突")
              : tr("无冲突，已生效"),
          detail: shortcutStatuses[uid]?.error ?? "",
        },
      });
    }
    const rank = { error: 0, warning: 1, ok: 2 } as const;
    return rows.sort((a, b) => rank[a.report.severity] - rank[b.report.severity]);
  }, [shortcutReports, shortcutStatuses, state.config.launcherShortcut, state.config.shortcuts, state.macros, state.presets, keyDisplay]);

  const errorCount = auditRows.filter((r) => r.report.severity === "error").length;
  const warningCount = auditRows.filter((r) => r.report.severity === "warning").length;
  const totalBound = auditRows.length;

  useEffect(() => {
    if (errorCount > 0) {
      setConflictDrawerOpen(true);
    }
  }, [errorCount]);

  return (
    <div className={`qa-root ${fullscreen ? "is-fullscreen" : ""}`} ref={rootRef}>
      {/* Top Bar */}
      <div className="qa-topbar">
        <div className="qa-title-group">
          <h2 className="qa-title">{tr("快捷命令台")}</h2>
          <span
            className={`qa-ctx-pill ${selectionCtx.totalSelected > 0 ? "has-sel" : ""}`}
          >
            {selectionCtx.totalSelected > 0
              ? tr("已选 {total}（{visual}画 / {audio}音）", {
                  total: selectionCtx.totalSelected,
                  visual: selectionCtx.visualCount,
                  audio: selectionCtx.audioCount,
                })
              : tr("未选中片段")}
            {" · "}
            {formatTimecode(selectionCtx.playheadFrame, selectionCtx.fps)}
          </span>
        </div>
        <div className="qa-top-actions">
          <button
            className="qa-btn is-primary"
            onClick={onOpenPalette}
            title={tr("按 {keys} 可在任意页面呼出浮动命令台", { keys: keyDisplay })}
            type="button"
          >
            ⚡ {tr("打开命令台 ({keys})", { keys: keyDisplay })}
          </button>
          {recordingTarget === "launcher" ? (
            <>
              <span className="qa-recorder is-active">
                {tr("按下新唤起键（Esc取消 · 退格恢复默认）")}
              </span>
              <button
                className="qa-btn is-sm"
                onClick={() => setRecordingTarget(null)}
                type="button"
              >
                {tr("取消")}
              </button>
            </>
          ) : (
            <button
              className="qa-btn"
              onClick={() => setRecordingTarget("launcher")}
              title={tr("改唤起键")}
              type="button"
            >
              {tr("改唤起键")}
            </button>
          )}
          <button
            className={`qa-health-btn ${
              errorCount > 0 ? "is-err" : warningCount > 0 ? "is-warn" : "is-ok"
            }`}
            onClick={() => setConflictDrawerOpen((v) => !v)}
            title={tr("冲突检测 ({n})", { n: totalBound })}
            type="button"
          >
            {errorCount > 0
              ? `🔴 ${tr("{n} 个热键冲突", { n: errorCount })}`
              : warningCount > 0
                ? `🟡 ${tr("{n} 个系统键风险", { n: warningCount })}`
                : `✓ ${tr("冲突检测 ({n})", { n: totalBound })}`}
          </button>
          <button
            aria-pressed={fullscreen}
            className={`qa-btn ${fullscreen ? "is-primary" : ""}`}
            onClick={() => setFullscreen((prev) => !prev)}
            title={`${fullscreen ? tr("取消全屏") : tr("全屏")} (Esc)`}
            type="button"
          >
            {fullscreen ? `⤡ ${tr("取消全屏")}` : `⤢ ${tr("全屏")}`}
          </button>
        </div>
      </div>

      {/* Navigation Tabs (2 clear tabs) */}
      <div className="qa-nav-row">
        <div className="qa-seg">
          <button
            className={tab === "quick" ? "is-active" : ""}
            onClick={() => setTab("quick")}
            type="button"
          >
            {tr("常用快捷与绑键")}
          </button>
          <button
            className={tab === "studio" ? "is-active" : ""}
            onClick={() => setTab("studio")}
            type="button"
          >
            {tr("宏与样式预设 ({n})", { n: state.macros.length + state.presets.length })}
          </button>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button
            className="qa-btn is-sm"
            disabled={busy}
            onClick={() => void handleCapturePreset()}
            title={tr("✦ 吸取当前片段样式")}
            type="button"
          >
            {tr("✦ 吸取当前片段样式")}
          </button>
        </div>
      </div>

      <div className="qa-scroll">
      {/* Interactive Hotkey Conflict Detection Drawer */}
      {conflictDrawerOpen && (
        <div className="qa-conflict-drawer">
          <div className="qa-section-head">
            <span className="qa-section-title">
              {tr("热键冲突检测 · 已绑 {total} 个（冲突 {errors} · 风险 {warnings}）", {
                total: totalBound,
                errors: errorCount,
                warnings: warningCount,
              })}
            </span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {recordingTarget === "probe" ? (
                <button
                  className="qa-btn is-sm"
                  onClick={() => setRecordingTarget(null)}
                  type="button"
                >
                  {tr("取消试按")}
                </button>
              ) : (
                <button
                  className="qa-btn is-sm is-primary"
                  onClick={() => {
                    setProbeResult(null);
                    setRecordingTarget("probe");
                  }}
                  type="button"
                >
                  {tr("试按测冲突")}
                </button>
              )}
              <button
                className="qa-btn is-sm"
                onClick={() => {
                  const res = onRunConflictAudit();
                  setToast({
                    ok: res.errorCount === 0,
                    message:
                      res.errorCount > 0
                        ? tr("检测完成：发现 {e} 个冲突、{w} 个系统键风险", { e: res.errorCount, w: res.warningCount })
                        : res.warningCount > 0
                          ? tr("检测完成：无硬冲突，但有 {w} 个系统键易被抢占", { w: res.warningCount })
                          : tr("检测完成：{n} 个快捷键全部无冲突", { n: res.totalBound }),
                  });
                }}
                type="button"
              >
                {tr("重新检测")}
              </button>
              {agentMatching ? (
                <>
                  <button
                    className="qa-btn is-sm is-primary"
                    disabled
                    type="button"
                  >
                    {tr("✦ Agent 匹配中…")}
                  </button>
                  <button
                    className="qa-btn is-sm"
                    onClick={() => onCancelAgentMatch?.()}
                    type="button"
                  >
                    {tr("取消")}
                  </button>
                </>
              ) : (
                <button
                  className={`qa-btn is-sm ${
                    errorCount > 0 || warningCount > 0 ? "is-primary" : ""
                  }`}
                  disabled={busy || !canAgentMatch}
                  onClick={async () => {
                    setAgentMatching(true);
                    setAgentMatchResult(null);
                    try {
                      const res = await onAgentMatchShortcuts();
                      setAgentMatchResult(res);
                      setToast({ ok: res.ok, message: res.message });
                    } finally {
                      setAgentMatching(false);
                    }
                  }}
                  title={
                    canAgentMatch
                      ? tr("让 Agent 分析冲突与语义，自动匹配一套无冲突热键")
                      : tr("当前宿主未提供 AI 对话服务")
                  }
                  type="button"
                >
                  {tr("✦ Agent 智能匹配")}
                </button>
              )}
              {errorCount > 0 && (
                <button
                  className="qa-btn is-sm is-danger"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await onAutoFixConflicts();
                      setToast({ ok: res.remaining === 0, message: res.message });
                    } finally {
                      setBusy(false);
                    }
                  }}
                  type="button"
                >
                  {tr("一键修复全部冲突")}
                </button>
              )}
              <button
                className="qa-btn is-sm"
                onClick={() => setConflictDrawerOpen(false)}
                type="button"
              >
                {tr("收起")}
              </button>
            </div>
          </div>

          {recordingTarget === "probe" && (
            <div className="qa-probe-result is-wait">
              <strong>{tr("请现在按下你要测试的组合键…（Esc 取消）")}</strong>
              <span>
                {tr("如果按下后毫无反应，说明按键在到达 ChatCut 前就被 macOS 系统 / 输入法 / Raycast 拦截了，建议改用 ⌘⇧P 或 ⌥⇧+数字。")}
              </span>
            </div>
          )}

          {probeResult && recordingTarget !== "probe" && (
            <div
              className={`qa-probe-result ${
                probeResult.report.severity === "error"
                  ? "is-err"
                  : probeResult.report.severity === "warning"
                    ? "is-warn"
                    : "is-ok"
              }`}
            >
              <strong>
                {probeResult.report.severity === "error"
                  ? "🔴 "
                  : probeResult.report.severity === "warning"
                    ? "🟡 "
                    : "✅ "}
                {formatShortcutSpec(probeResult.spec)}：{probeResult.report.summary}
              </strong>
              <span>
                {probeResult.report.detail}
                {probeResult.report.suggestedSpec
                  ? ` · 推荐改用 ${formatShortcutSpec(probeResult.report.suggestedSpec)}`
                  : ""}
              </span>
            </div>
          )}

          {agentMatching && (
            <div className="qa-probe-result is-wait">
              <strong>{tr("Agent 正在分析当前热键冲突并匹配最优无冲突方案…")}</strong>
            </div>
          )}

          {agentMatchResult && !agentMatching && (
            <div
              className={`qa-probe-result ${
                agentMatchResult.ok
                  ? agentMatchResult.skippedCount > 0
                    ? "is-warn"
                    : "is-ok"
                  : "is-err"
              }`}
              style={{ position: "relative", paddingRight: 28 }}
            >
              <button
                aria-label={tr("关闭提示")}
                onClick={() => setAgentMatchResult(null)}
                style={{
                  position: "absolute",
                  top: 4,
                  right: 6,
                  border: "none",
                  background: "transparent",
                  color: "inherit",
                  cursor: "pointer",
                  fontSize: 13,
                  lineHeight: 1,
                  opacity: 0.7,
                }}
                type="button"
              >
                ×
              </button>
              <strong>
                {agentMatchResult.ok
                  ? agentMatchResult.skippedCount > 0
                    ? "🟡 "
                    : "✅ "
                  : "⚠ "}
                {agentMatchResult.message}
              </strong>
              {agentMatchResult.summary && (
                <span>{agentMatchResult.summary}</span>
              )}
              {agentMatchResult.changes.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                  {agentMatchResult.changes.map((chg) => (
                    <span className="qa-pal-badge is-arg" key={`agent-chg-${chg.uid}`}>
                      {chg.label}: {chg.fromKeys} → {chg.toKeys}
                    </span>
                  ))}
                </div>
              )}
              {agentMatchResult.skipped.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                  {agentMatchResult.skipped.map((item) => (
                    <span className="qa-pal-badge is-warn" key={`agent-skip-${item.uid}`}>
                      {tr("跳过：{label}（{reason}）", {
                        label: item.label,
                        reason: item.reason,
                      })}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {auditRows.map((row) => {
              const sev = row.report.severity;
              const isRec = recordingTarget === row.uid;
              return (
                <div className="qa-key-row" key={`audit-${row.uid}`}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flexWrap: "wrap" }}>
                    <span
                      className={`qa-pal-badge ${
                        sev === "error" ? "is-err" : sev === "warning" ? "is-warn" : "is-arg"
                      }`}
                    >
                      {sev === "error" ? tr("冲突") : sev === "warning" ? tr("风险") : tr("正常")}
                    </span>
                    <strong style={{ fontSize: 11.5 }}>{row.label}</strong>
                    <span className="qa-kbd">{row.keyText}</span>
                    <span
                      style={{
                        fontSize: 10.5,
                        color:
                          sev === "error"
                            ? "#ef4444"
                            : sev === "warning"
                              ? "#f59e0b"
                              : "var(--text-tertiary)",
                      }}
                      title={row.report.detail}
                    >
                      {row.report.summary}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                    {row.report.suggestedSpec && sev !== "ok" && (
                      <button
                        className="qa-btn is-sm is-primary"
                        onClick={async () => {
                          const targetSpec = row.report.suggestedSpec!;
                          const res =
                            row.uid === "launcher"
                              ? await onBindLauncherShortcut(targetSpec)
                              : await onBindShortcut(row.uid, targetSpec);
                          setToast(res);
                        }}
                        type="button"
                      >
                        改用 {formatShortcutSpec(row.report.suggestedSpec)}
                      </button>
                    )}
                    {isRec ? (
                      <span className="qa-recorder is-active">按下新键…</span>
                    ) : (
                      <button
                        className="qa-btn is-sm"
                        onClick={() => setRecordingTarget(row.uid)}
                        type="button"
                      >
                        改键
                      </button>
                    )}
                    {row.uid !== "launcher" && (
                      <button
                        className="qa-btn is-sm is-danger"
                        onClick={async () => {
                          const res = await onBindShortcut(row.uid, null);
                          setToast(res);
                        }}
                        type="button"
                      >
                        清除
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 1: QUICK WORKBENCH */}
      {tab === "quick" && (
        <>
          {/* Actionable Context Guide Banner */}
          <div
            className={`qa-guide-banner ${selectionCtx.totalSelected === 0 ? "is-warn" : ""}`}
          >
            {selectionCtx.totalSelected === 0 ? (
              <span>
                <strong>{tr("上手步骤：")}</strong>{" "}
                {tr("① 先在下方时间线点选一个片段 → ② 点下方动作卡片或按右侧快捷键立即生效（按 {keys} 可随时搜索全部动作）", {
                  keys: keyDisplay,
                })}
              </span>
            ) : (
              <span>
                {tr("已选中 {total} 个片段（{visual} 画面 · {audio} 音频）· 点击卡片立即生效，点「绑键」直接录制快捷键", {
                  total: selectionCtx.totalSelected,
                  visual: selectionCtx.visualCount,
                  audio: selectionCtx.audioCount,
                })}
              </span>
            )}
          </div>

          {/* Search & Category Filter */}
          <div className="qa-filter-bar">
            <input
              className="qa-input"
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr("搜索动作（如：撑满、压低、画中画、倍速）…")}
              style={{ width: 200, flex: "1 1 160px" }}
              value={searchQuery}
            />
            <div className="qa-filter-pills">
              {(
                [
                  ["recommended", tr("推荐常用")],
                  ["all", tr("全部 ({n})", { n: allActionCards.length })],
                  ["visual", tr("画面")],
                  ["audio", tr("音频")],
                  ["timeline", tr("时间线")],
                  ["macros", tr("组合宏/预设")],
                ] as const
              ).map(([fid, flabel]) => (
                <button
                  className={`qa-pill-btn ${filter === fid && !searchQuery.trim() ? "is-active" : ""}`}
                  key={fid}
                  onClick={() => {
                    setFilter(fid);
                    setSearchQuery("");
                  }}
                  type="button"
                >
                  {flabel}
                </button>
              ))}
            </div>
            <button
              className={`qa-btn is-sm ${compactMode ? "is-primary" : ""}`}
              onClick={toggleCompactMode}
              title={compactMode ? tr("编键模式") : tr("紧凑模式")}
              type="button"
            >
              {compactMode ? tr("编键模式") : tr("紧凑模式")}
            </button>
          </div>

          {/* Action Cards Grid */}
          {visibleCards.length === 0 ? (
            <div className="qa-pal-empty">
              {tr("没有匹配「{query}」的动作，清空搜索试试。", { query: searchQuery })}
            </div>
          ) : compactMode ? (
            <div className="qa-compact-grid">
              {visibleCards.map((card) => {
                const bound = state.config.shortcuts[card.uid];
                return (
                  <button
                    className={`qa-compact-btn ${card.applicable ? "" : "is-dim"}`}
                    key={card.uid}
                    onClick={() => void runWithGuard(card)}
                    title={
                      card.applicable
                        ? `${card.title}：${card.subtitle}`
                        : `${card.title}（${card.disabledReason ?? "需先选片段"}）`
                    }
                    type="button"
                  >
                    <span
                      className="qa-tile-accent"
                      style={{ backgroundColor: card.accent }}
                    />
                    <span className="qa-compact-title">{tr(card.title)}</span>
                    {bound ? (
                      <span className="qa-kbd">{formatShortcutSpec(bound)}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="qa-action-grid">
              {visibleCards.map((card) => {
                const bound = state.config.shortcuts[card.uid];
                const status = shortcutStatuses[card.uid];
                const isRec = recordingTarget === card.uid;

                return (
                  <div
                    className={`qa-action-card ${card.applicable ? "" : "is-dim"}`}
                    key={card.uid}
                    onClick={() => void runWithGuard(card)}
                  >
                    <span
                      className="qa-tile-accent"
                      style={{ backgroundColor: card.accent }}
                    />
                    <div className="qa-tile-top">
                      <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                        <span className="qa-tile-title">{tr(card.title)}</span>
                        {card.badge && (
                          <span className="qa-pal-badge is-macro">{card.badge}</span>
                        )}
                      </div>
                      {card.kind === "command" && (
                        <button
                          aria-label={card.favorite ? tr("取消收藏") : tr("收藏到推荐")}
                          className={`qa-pal-star ${card.favorite ? "is-fav" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleFavorite(card.uid);
                          }}
                          title={card.favorite ? tr("从推荐移除") : tr("加入推荐常用")}
                          type="button"
                        >
                          {card.favorite ? "★" : "☆"}
                        </button>
                      )}
                    </div>

                    <div className="qa-tile-sub">{tr(card.subtitle)}</div>

                    <div className="qa-action-foot">
                      {isRec ? (
                        <span
                          className="qa-recorder is-active"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {tr("按下组合键…（Esc取消 / 退格清除）")}
                        </span>
                      ) : (
                        <div
                          style={{ display: "flex", alignItems: "center", gap: 4 }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {bound ? (
                            <>
                              <button
                                className="qa-btn is-sm"
                                onClick={() => setRecordingTarget(card.uid)}
                                title={tr("点击修改快捷键")}
                                type="button"
                              >
                                <span className="qa-kbd" style={{ border: 0, padding: 0, height: "auto", background: "transparent" }}>
                                  {formatShortcutSpec(bound)}
                                </span>
                              </button>
                              {shortcutReports[card.uid]?.severity === "error" ||
                              (status && !status.ok) ? (
                                <button
                                  className="qa-pal-badge is-err"
                                  onClick={() => setConflictDrawerOpen(true)}
                                  style={{ border: 0, cursor: "pointer" }}
                                  title={
                                    shortcutReports[card.uid]?.summary ??
                                    status?.error ??
                                    tr("点击查看冲突详情")
                                  }
                                  type="button"
                                >
                                  {tr("冲突")}
                                </button>
                              ) : shortcutReports[card.uid]?.severity === "warning" ? (
                                <button
                                  className="qa-pal-badge is-warn"
                                  onClick={() => setConflictDrawerOpen(true)}
                                  style={{ border: 0, cursor: "pointer" }}
                                  title={shortcutReports[card.uid]?.summary}
                                  type="button"
                                >
                                  {tr("易抢占")}
                                </button>
                              ) : null}
                            </>
                          ) : (
                            <button
                              className="qa-btn is-sm"
                              onClick={() => setRecordingTarget(card.uid)}
                              title={tr("为该动作录制全局快捷键")}
                              type="button"
                            >
                              {tr("+ 绑键")}
                            </button>
                          )}
                        </div>
                      )}

                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        {!card.applicable && card.disabledReason && (
                          <span className="qa-pal-badge is-warn">{tr(card.disabledReason)}</span>
                        )}
                        <button
                          className={`qa-btn is-sm ${card.applicable ? "is-primary" : ""}`}
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            void runWithGuard(card);
                          }}
                          type="button"
                        >
                          {tr("运行")}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Compact Quick Clip Color & Playhead Marker Strip */}
          <div className="qa-section">
            <div className="qa-section-head">
              <span className="qa-section-title">{tr("一键色标 & 播放头打标")}</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  className="qa-btn is-sm"
                  disabled={busy}
                  onClick={() =>
                    void runCmd("add-marker", {
                      markerColor: "yellow",
                      markerText: "快捷打标",
                    })
                  }
                  type="button"
                >
                  {tr("+ 播放头黄标")}
                </button>
                <button
                  className="qa-btn is-sm"
                  disabled={busy}
                  onClick={() =>
                    void runCmd("add-marker", {
                      markerColor: "red",
                      markerText: "重点处理",
                    })
                  }
                  type="button"
                >
                  {tr("+ 播放头红标")}
                </button>
              </div>
            </div>
            <div className="qa-color-dots">
              {CLIP_COLORS.map((c) => (
                <button
                  className="qa-btn is-sm"
                  disabled={busy}
                  key={c}
                  onClick={() =>
                    void runCmd(
                      "set-clip-color",
                      { clipColor: c },
                      tr("设为{color}色标", { color: tr(`color.${c}`) }),
                      tr("需选中片段"),
                      selectionCtx.totalSelected > 0,
                    )
                  }
                  type="button"
                >
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 99,
                      backgroundColor: CLIP_COLOR_META[c].hex,
                    }}
                  />
                  {tr(`color.${c}`)}
                </button>
              ))}
              <button
                className="qa-btn is-sm"
                disabled={busy}
                onClick={() =>
                  void runCmd(
                    "set-clip-color",
                    { clipColor: "clear" },
                    tr("清除色标"),
                    tr("需选中片段"),
                    selectionCtx.totalSelected > 0,
                  )
                }
                type="button"
              >
                {tr("清除色标")}
              </button>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: MACROS, STYLE PRESETS & SETTINGS */}
      {tab === "studio" && (
        <>
          {/* Style Presets + Toolbar Pins + Import/Export */}
          <div className="qa-section">
            <div className="qa-section-head">
              <span className="qa-section-title">
                {tr("样式预设（吸取片段外观与音量，跨工程复用）")}
              </span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  className="qa-input"
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder={tr("预设名称（可选）…")}
                  style={{ width: 140 }}
                  value={presetNameInput}
                />
                <button
                  className="qa-btn is-sm is-primary"
                  disabled={busy}
                  onClick={() => void handleCapturePreset()}
                  type="button"
                >
                  {tr("✦ 吸取当前片段样式")}
                </button>
              </div>
            </div>
            {state.presets.length === 0 ? (
              <div style={{ fontSize: 11, color: "var(--text-tertiary)" }}>
                {tr("还没有样式预设：在时间线选中一个片段后点「✦ 吸取当前片段样式」，以后可一键把位置/缩放/裁剪/音量套用到其他片段。")}
              </div>
            ) : (
              <div className="qa-action-grid">
                {state.presets.map((preset) => {
                  const uid = `preset:${preset.id}`;
                  const bound = state.config.shortcuts[uid];
                  const isRec = recordingTarget === uid;
                  return (
                    <div className="qa-macro-item" key={preset.id}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
                        <strong style={{ fontSize: 12 }}>{preset.name}</strong>
                        <div style={{ display: "flex", gap: 4 }}>
                          {isRec ? (
                            <span className="qa-recorder is-active">按键…</span>
                          ) : (
                            <button
                              className="qa-btn is-sm"
                              onClick={() => setRecordingTarget(uid)}
                              type="button"
                            >
                              {bound ? formatShortcutSpec(bound) : "+ 绑键"}
                            </button>
                          )}
                          <button
                            className="qa-btn is-sm is-danger"
                            onClick={() => {
                              const key = `preset:${preset.id}`;
                              if (confirmKey !== key) {
                                setConfirmKey(key);
                                return;
                              }
                              setConfirmKey(null);
                              void onDeletePreset(preset.id);
                            }}
                            type="button"
                          >
                            {confirmKey === `preset:${preset.id}` ? "确认?" : tr("删")}
                          </button>
                        </div>
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--text-tertiary)" }}>
                        来自 {preset.sourceItemName}
                      </div>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                        <button
                          className="qa-btn is-sm is-primary"
                          disabled={busy}
                          onClick={() => {
                            if (selectionCtx.totalSelected === 0) {
                              setToast({ ok: false, message: "请先在时间线选中目标片段" });
                              return;
                            }
                            void onApplyPreset(preset.id, "all").then(showResult);
                          }}
                          type="button"
                        >
                          套用全部
                        </button>
                        {preset.visual && (
                          <button
                            className="qa-btn is-sm"
                            disabled={busy}
                            onClick={() => {
                              if (selectionCtx.visualCount === 0) {
                                setToast({ ok: false, message: "请先选中视频或图片片段" });
                                return;
                              }
                              void onApplyPreset(preset.id, "visual").then(showResult);
                            }}
                            type="button"
                          >
                            仅画面
                          </button>
                        )}
                        {preset.audio && (
                          <button
                            className="qa-btn is-sm"
                            disabled={busy}
                            onClick={() => {
                              if (selectionCtx.audioCount === 0) {
                                setToast({ ok: false, message: "请先选中含音频的片段" });
                                return;
                              }
                              void onApplyPreset(preset.id, "audio").then(showResult);
                            }}
                            type="button"
                          >
                            仅音频
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Multi-step Macro Studio */}
          <div className={wide ? "qa-two-col" : "qa-stack-col"}>
            <div className="qa-list-pane">
              <div className="qa-section-head">
                <span className="qa-section-title">{tr("多步组合宏 ({n})", { n: state.macros.length })}</span>
                <div style={{ display: "flex", gap: 4 }}>
                  <button className="qa-btn is-sm is-primary" onClick={createNewMacro} type="button">
                    {tr("+ 新建")}
                  </button>
                  <button
                    className={`qa-btn is-sm ${confirmKey === "reset-macros" ? "is-danger" : ""}`}
                    onClick={() => {
                      if (confirmKey !== "reset-macros") {
                        setConfirmKey("reset-macros");
                        return;
                      }
                      setConfirmKey(null);
                      void onResetDefaultMacros().then(() =>
                        setToast({ ok: true, message: tr("恢复预设") }),
                      );
                    }}
                    type="button"
                  >
                    {confirmKey === "reset-macros" ? "确认?" : tr("恢复预设")}
                  </button>
                </div>
              </div>
              {state.macros.map((m) => (
                <div
                  className={`qa-macro-item ${selectedMacroId === m.id ? "is-active" : ""}`}
                  key={m.id}
                  onClick={() => setSelectedMacroId(m.id)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 99,
                        backgroundColor: m.color,
                      }}
                    />
                    <strong style={{ fontSize: 12 }}>{m.name}</strong>
                    {m.alias && <span className="qa-pal-badge">{m.alias}</span>}
                  </div>
                  <span style={{ fontSize: 10.5, color: "var(--text-tertiary)" }}>
                    {m.steps.length} 步 · {m.description}
                  </span>
                </div>
              ))}
            </div>

            <div className="qa-editor-pane">
              {!draftMacro ? (
                <div className="qa-pal-empty">{tr("在左侧选择一个宏，或点击「+ 新建」。")}</div>
              ) : (
                <>
                  <div className="qa-section-head">
                    <span className="qa-section-title">{tr("宏编排器（单次 ⌘Z 完整撤销）")}</span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        className="qa-btn is-sm"
                        disabled={busy}
                        onClick={async () => {
                          const saved = await saveDraftMacro();
                          if (saved) showResult(await onExecuteMacro(saved.id));
                        }}
                        type="button"
                      >
                        {tr("▶ 测试运行")}
                      </button>
                      <button
                        className="qa-btn is-sm is-primary"
                        onClick={() => void saveDraftMacro()}
                        type="button"
                      >
                        {tr("保存宏")}
                      </button>
                      <button
                        className="qa-btn is-sm is-danger"
                        onClick={() => {
                          const key = `macro:${draftMacro.id}`;
                          if (confirmKey !== key) {
                            setConfirmKey(key);
                            return;
                          }
                          setConfirmKey(null);
                          void onDeleteMacro(draftMacro.id).then(() =>
                            setToast({ ok: true, message: tr("已删除宏") }),
                          );
                        }}
                        type="button"
                      >
                        {confirmKey === `macro:${draftMacro.id}` ? tr("确认?") : tr("删除")}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: 8 }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <span style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                        {tr("宏名称")}
                      </span>
                      <input
                        className="qa-input"
                        onChange={(e) =>
                          setDraftMacro({ ...draftMacro, name: e.target.value })
                        }
                        value={draftMacro.name}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <span style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                        {tr("快速别名")}
                      </span>
                      <input
                        className="qa-input"
                        onChange={(e) =>
                          setDraftMacro({ ...draftMacro, alias: e.target.value })
                        }
                        placeholder={tr("如 pip")}
                        value={draftMacro.alias}
                      />
                    </label>
                  </div>

                  <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <span style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                      {tr("说明")}
                    </span>
                    <input
                      className="qa-input"
                      onChange={(e) =>
                        setDraftMacro({ ...draftMacro, description: e.target.value })
                      }
                      value={draftMacro.description}
                    />
                  </label>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <div className="qa-color-dots">
                      {ACCENT_CHOICES.map((c) => (
                        <button
                          className={`qa-color-dot ${draftMacro.color === c ? "is-active" : ""}`}
                          key={c}
                          onClick={() => setDraftMacro({ ...draftMacro, color: c })}
                          style={{ backgroundColor: c }}
                          type="button"
                        />
                      ))}
                    </div>
                    <div style={{ display: "flex", gap: 10, fontSize: 11 }}>
                      <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <input
                          checked={draftMacro.pinnedToDeck}
                          onChange={(e) =>
                            setDraftMacro({
                              ...draftMacro,
                              pinnedToDeck: e.target.checked,
                            })
                          }
                          type="checkbox"
                        />
                        {tr("推荐到常用")}
                      </label>
                      <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <input
                          checked={draftMacro.pinnedToContextMenu}
                          onChange={(e) =>
                            setDraftMacro({
                              ...draftMacro,
                              pinnedToContextMenu: e.target.checked,
                            })
                          }
                          type="checkbox"
                        />
                        {tr("显示在右键菜单")}
                      </label>
                    </div>
                  </div>

                  <div className="qa-section-head" style={{ marginTop: 4 }}>
                    <span className="qa-section-title">
                      {tr("执行步骤 ({n})", { n: draftMacro.steps.length })}
                    </span>
                    <button className="qa-btn is-sm" onClick={addStep} type="button">
                      {tr("+ 添加步骤")}
                    </button>
                  </div>

                  {draftMacro.steps.map((step, sIdx) => {
                    const def = ATOMIC_COMMAND_MAP[step.commandId];
                    const params: CommandParams = {
                      ...(def?.defaultParams ?? {}),
                      ...(step.params ?? {}),
                    };
                    return (
                      <div className="qa-step-card" key={step.id}>
                        <div className="qa-step-head">
                          <span className="qa-num" style={{ fontWeight: 700 }}>
                            #{sIdx + 1}
                          </span>
                          <select
                            className="qa-select"
                            onChange={(e) => {
                              const nextId = e.target.value as AtomicCommandId;
                              const nextDef = ATOMIC_COMMAND_MAP[nextId];
                              updateStep(sIdx, {
                                commandId: nextId,
                                params: nextDef?.defaultParams
                                  ? { ...nextDef.defaultParams }
                                  : undefined,
                              });
                            }}
                            style={{ flex: "1 1 200px" }}
                            value={step.commandId}
                          >
                            {HOST_STEP_COMMANDS.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.title}
                              </option>
                            ))}
                          </select>
                          <button
                            className="qa-btn is-sm"
                            disabled={sIdx === 0}
                            onClick={() => moveStep(sIdx, -1)}
                            type="button"
                          >
                            ↑
                          </button>
                          <button
                            className="qa-btn is-sm"
                            disabled={sIdx === draftMacro.steps.length - 1}
                            onClick={() => moveStep(sIdx, 1)}
                            type="button"
                          >
                            ↓
                          </button>
                          <button
                            className="qa-btn is-sm is-danger"
                            disabled={draftMacro.steps.length <= 1}
                            onClick={() => removeStep(sIdx)}
                            type="button"
                          >
                            ×
                          </button>
                        </div>

                        {def?.paramFields && (
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                            {def.paramFields.map((field) => {
                              const val = (params as Record<string, unknown>)[field.key];
                              if (field.kind === "number") {
                                return (
                                  <label className="qa-pal-param-field" key={field.key}>
                                    <span>{field.label}</span>
                                    <input
                                      className="qa-pal-param-input"
                                      max={field.max}
                                      min={field.min}
                                      onChange={(e) =>
                                        updateStep(sIdx, {
                                          params: {
                                            ...params,
                                            [field.key]: Number(e.target.value),
                                          },
                                        })
                                      }
                                      step={field.step}
                                      type="number"
                                      value={Number(val ?? field.defaultValue)}
                                    />
                                    {field.unit && <span>{field.unit}</span>}
                                  </label>
                                );
                              }
                              if (field.kind === "corner") {
                                return (
                                  <label className="qa-pal-param-field" key={field.key}>
                                    <span>{field.label}</span>
                                    <select
                                      className="qa-select"
                                      onChange={(e) =>
                                        updateStep(sIdx, {
                                          params: {
                                            ...params,
                                            corner: e.target.value as CommandParams["corner"],
                                          },
                                        })
                                      }
                                      value={String(val ?? field.defaultValue)}
                                    >
                                      <option value="top-left">左上角</option>
                                      <option value="top-right">右上角</option>
                                      <option value="bottom-left">左下角</option>
                                      <option value="bottom-right">右下角</option>
                                    </select>
                                  </label>
                                );
                              }
                              if (field.kind === "clipColor") {
                                return (
                                  <div className="qa-pal-param-field" key={field.key}>
                                    <span>{field.label}</span>
                                    <div className="qa-color-dots">
                                      {CLIP_COLORS.map((c) => (
                                        <button
                                          className={`qa-color-dot ${val === c ? "is-active" : ""}`}
                                          key={c}
                                          onClick={() =>
                                            updateStep(sIdx, {
                                              params: { ...params, clipColor: c },
                                            })
                                          }
                                          style={{ backgroundColor: CLIP_COLOR_META[c].hex }}
                                          title={CLIP_COLOR_META[c].label}
                                          type="button"
                                        />
                                      ))}
                                    </div>
                                  </div>
                                );
                              }
                              if (field.kind === "markerColor") {
                                return (
                                  <div className="qa-pal-param-field" key={field.key}>
                                    <span>{field.label}</span>
                                    <div className="qa-color-dots">
                                      {MARKER_COLORS.map((c) => (
                                        <button
                                          className={`qa-color-dot ${val === c ? "is-active" : ""}`}
                                          key={c}
                                          onClick={() =>
                                            updateStep(sIdx, {
                                              params: { ...params, markerColor: c },
                                            })
                                          }
                                          style={{ backgroundColor: MARKER_COLOR_META[c].hex }}
                                          title={MARKER_COLOR_META[c].label}
                                          type="button"
                                        />
                                      ))}
                                    </div>
                                  </div>
                                );
                              }
                              return (
                                <label className="qa-pal-param-field" key={field.key}>
                                  <span>{field.label}</span>
                                  <input
                                    className="qa-input"
                                    onChange={(e) =>
                                      updateStep(sIdx, {
                                        params: { ...params, [field.key]: e.target.value },
                                      })
                                    }
                                    value={String(val ?? field.defaultValue)}
                                  />
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>

          {/* Timeline Toolbar Pins & Backup */}
          <div className="qa-section">
            <div className="qa-section-head">
              <span className="qa-section-title">{tr("时间线工具栏固定按钮（最多 2 个） & 配置备份")}</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="qa-btn is-sm" onClick={() => void openExportModal()} type="button">
                  {tr("导出配置")}
                </button>
                <button
                  className="qa-btn is-sm"
                  onClick={() => setBundleModal({ mode: "import", text: "" })}
                  type="button"
                >
                  {tr("导入配置")}
                </button>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {[0, 1].map((slotIdx) => {
                const pin = state.config.toolbarPins[slotIdx];
                const current = pin ? `${pin.kind}::${pin.id}` : "";
                return (
                  <select
                    className="qa-select"
                    key={slotIdx}
                    onChange={(e) => void updateToolbarPin(slotIdx, e.target.value)}
                    value={current}
                  >
                    <option value="">{tr("槽位 #{n}：空（不显示）", { n: slotIdx + 1 })}</option>
                    <optgroup label={tr("多步组合宏")}>
                      {state.macros.map((m) => (
                        <option key={m.id} value={`macro::${m.id}`}>
                          {tr("宏：{name}", { name: tr(`macro.${m.id}.name`) === `macro.${m.id}.name` ? m.name : tr(`macro.${m.id}.name`) })}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={tr("样式预设")}>
                      {state.presets.map((p) => (
                        <option key={p.id} value={`preset::${p.id}`}>
                          {tr("预设：{name}", { name: p.name })}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={tr("单个动作")}>
                      {ATOMIC_COMMANDS.map((c) => (
                        <option key={c.id} value={`command::${c.id}`}>
                          {tr(c.title)}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                );
              })}
            </div>
          </div>
        </>
      )}
      </div>

      {/* Import / Export Modal */}
      {bundleModal && (
        <div
          aria-modal="true"
          className="qa-modal-mask"
          data-shortcut-modal="quick-actions-bundle"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBundleModal(null);
          }}
          role="dialog"
        >
          <div className="qa-modal">
            <div className="qa-section-head">
              <strong style={{ fontSize: 13 }}>
                {bundleModal.mode === "export"
                  ? tr("导出全部宏、样式预设与快捷键配置")
                  : tr("导入宏、样式预设与快捷键配置")}
              </strong>
              <button
                className="qa-btn is-sm"
                onClick={() => setBundleModal(null)}
                type="button"
              >
                {tr("关闭")}
              </button>
            </div>
            <textarea
              className="qa-textarea"
              onChange={(e) =>
                setBundleModal({ ...bundleModal, text: e.target.value })
              }
              placeholder={
                bundleModal.mode === "import"
                  ? tr("在此粘贴之前导出的 JSON 内容…")
                  : ""
              }
              readOnly={bundleModal.mode === "export"}
              value={bundleModal.text}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
              {bundleModal.mode === "export" ? (
                <>
                  {fileActions && (
                    <button
                      className="qa-btn"
                      onClick={() => void downloadBundleFile()}
                      type="button"
                    >
                      {tr("保存为 JSON 文件")}
                    </button>
                  )}
                  <button
                    className="qa-btn is-primary"
                    onClick={() => {
                      void (async () => {
                        try {
                          if (!navigator.clipboard) {
                            throw new Error("clipboard unavailable");
                          }
                          await navigator.clipboard.writeText(bundleModal.text);
                          setToast({ ok: true, message: tr("已复制配置 JSON 到剪贴板") });
                        } catch (err) {
                          setToast({
                            ok: false,
                            message: `复制失败：${err instanceof Error ? err.message : String(err)}`,
                          });
                        }
                      })();
                    }}
                    type="button"
                  >
                    {tr("复制 JSON")}
                  </button>
                </>
              ) : (
                <button
                  className="qa-btn is-primary"
                  disabled={!bundleModal.text.trim()}
                  onClick={() => void submitImport()}
                  type="button"
                >
                  解析并导入
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`qa-toast ${toast.ok ? "" : "is-err"}`}>
          {toast.message}
        </div>
      )}
    </div>
  );
}
