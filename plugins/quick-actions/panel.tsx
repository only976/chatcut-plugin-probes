import type { FileActions } from "@chatcut/plugin";
import { useEffect, useMemo, useRef, useState } from "react";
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

type PanelTab = "deck" | "macros" | "keys";

export type QuickActionsPanelProps = {
  state: QuickActionsState;
  selectionCtx: SelectionContextSummary;
  firstSelectedItemId: string | null;
  shortcutStatuses: Readonly<Record<string, { ok: boolean; error?: string }>>;
  paletteLauncherKeys: string;
  fileActions?: FileActions;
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
  onExportBundle: () => Promise<string>;
  onImportBundle: (json: string) => Promise<{
    macrosCount: number;
    presetsCount: number;
  }>;
  onCaptureFrame?: (frame: number) => Promise<{
    frame: number;
    mimeType: string;
    base64Png: string;
  }>;
};

export function QuickActionsWorkspacePanel({
  state,
  selectionCtx,
  firstSelectedItemId,
  shortcutStatuses,
  paletteLauncherKeys,
  fileActions,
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
  onExportBundle,
  onImportBundle,
  onCaptureFrame,
}: QuickActionsPanelProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [panelWidth, setPanelWidth] = useState(0);
  const [tab, setTab] = useState<PanelTab>("deck");
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  // Macro editor state
  const [selectedMacroId, setSelectedMacroId] = useState<string>(
    () => state.macros[0]?.id ?? "",
  );
  const [draftMacro, setDraftMacro] = useState<UserMacro | null>(
    () => state.macros[0] ?? null,
  );

  // Keybinding filter & recorder state
  const [keyFilter, setKeyFilter] = useState("");
  const [recordingUid, setRecordingUid] = useState<string | null>(null);

  // Capture preset inline input
  const [presetNameInput, setPresetNameInput] = useState("");

  // Before / After wipe comparison state
  const [beforeSnap, setBeforeSnap] = useState<{ frame: number; src: string } | null>(null);
  const [afterSnap, setAfterSnap] = useState<{ frame: number; src: string } | null>(null);
  const [wipePct, setWipePct] = useState(50);
  const [captureBusy, setCaptureBusy] = useState(false);

  async function captureSlot(which: "before" | "after") {
    if (!onCaptureFrame || captureBusy) return;
    setCaptureBusy(true);
    try {
      const res = await onCaptureFrame(selectionCtx.playheadFrame);
      const dataUrl = `data:${res.mimeType};base64,${res.base64Png}`;
      if (which === "before") {
        setBeforeSnap({ frame: res.frame, src: dataUrl });
        setToast({ ok: true, message: `已定格改前画面 (${res.frame}f)` });
      } else {
        setAfterSnap({ frame: res.frame, src: dataUrl });
        setToast({ ok: true, message: `已捕获当前画面 (${res.frame}f)` });
      }
    } catch (err) {
      setToast({
        ok: false,
        message: `画面捕获失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setCaptureBusy(false);
    }
  }

  // Bundle modal
  const [bundleModal, setBundleModal] = useState<{
    mode: "export" | "import";
    text: string;
  } | null>(null);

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
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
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

  const wide = panelWidth >= 680;
  const favSet = useMemo(
    () => new Set(state.config.favorites),
    [state.config.favorites],
  );

  function showResult(res: ExecutionResult) {
    setToast({ ok: res.ok, message: res.message });
  }

  async function runCmd(id: AtomicCommandId, params?: CommandParams) {
    if (busy) return;
    setBusy(true);
    try {
      showResult(await onExecuteCommand(id, params));
    } finally {
      setBusy(false);
    }
  }

  async function runMacro(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      showResult(await onExecuteMacro(id));
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavorite(uid: string) {
    const next = favSet.has(uid)
      ? state.config.favorites.filter((x) => x !== uid && x !== uid.replace(/^cmd:/, ""))
      : [...state.config.favorites, uid];
    await onSaveConfig({ ...state.config, favorites: next });
  }

  async function handleCapturePreset() {
    if (!firstSelectedItemId || busy) return;
    setBusy(true);
    try {
      const created = await onCapturePreset(presetNameInput.trim() || undefined);
      if (created) {
        setPresetNameInput("");
        setToast({ ok: true, message: `已捕获属性预设「${created.name}」` });
      } else {
        setToast({ ok: false, message: "请先在时间线选中一个片段" });
      }
    } finally {
      setBusy(false);
    }
  }

  function createNewMacro() {
    const now = Date.now();
    const fresh: UserMacro = {
      id: makeId("macro"),
      name: "自定义工作流宏",
      alias: "",
      description: "多步原子执行，支持 Cmd+Z 一次撤销",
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
      name: draftMacro.name.trim() || "未命名宏",
      alias: draftMacro.alias.trim(),
      description: draftMacro.description.trim(),
      updatedAt: Date.now(),
    };
    await onSaveMacro(cleaned);
    setToast({ ok: true, message: `已保存宏「${cleaned.name}」` });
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

  async function updateShortcut(uid: string, spec: ShortcutSpec | null) {
    const nextShortcuts = { ...state.config.shortcuts };
    if (spec) {
      nextShortcuts[uid] = spec;
    } else {
      delete nextShortcuts[uid];
    }
    await onSaveConfig({ ...state.config, shortcuts: nextShortcuts });
    setRecordingUid(null);
    setToast({
      ok: true,
      message: spec
        ? `已绑定快捷键 ${formatShortcutSpec(spec)}`
        : "已清除快捷键",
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
    setToast({ ok: true, message: "已导出配置与宏 JSON 文件" });
  }

  async function submitImport() {
    if (!bundleModal) return;
    try {
      const res = await onImportBundle(bundleModal.text);
      setBundleModal(null);
      setToast({
        ok: true,
        message: `已导入 ${res.macrosCount} 个宏、${res.presetsCount} 个属性预设`,
      });
    } catch (err) {
      setToast({
        ok: false,
        message: `导入失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  // Entries shown in Stream Deck grid
  const deckMacros = state.macros.filter((m) => m.pinnedToDeck);
  const deckPresets = state.presets.filter((p) => p.pinnedToDeck);
  const deckCommands = ATOMIC_COMMANDS.filter(
    (c) => favSet.has(c.id) || favSet.has(`cmd:${c.id}`),
  );

  // All keybindable targets
  const bindableRows = useMemo(() => {
    const q = keyFilter.trim().toLowerCase();
    const rows: { uid: string; title: string; kindLabel: string; accent: string }[] = [
      ...state.macros.map((m) => ({
        uid: `macro:${m.id}`,
        title: m.name,
        kindLabel: "用户宏",
        accent: m.color,
      })),
      ...state.presets.map((p) => ({
        uid: `preset:${p.id}`,
        title: p.name,
        kindLabel: "属性预设",
        accent: p.color,
      })),
      ...ATOMIC_COMMANDS.map((c) => ({
        uid: `cmd:${c.id}`,
        title: c.title,
        kindLabel: "原子命令",
        accent: c.accent,
      })),
    ];
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.kindLabel.toLowerCase().includes(q) ||
        r.uid.toLowerCase().includes(q),
    );
  }, [state.macros, state.presets, keyFilter]);

  return (
    <div className="qa-root" ref={rootRef}>
      {/* Top Bar */}
      <div className="qa-topbar">
        <div className="qa-title-group">
          <h2 className="qa-title">快捷命令台</h2>
          <span
            className={`qa-ctx-pill ${selectionCtx.totalSelected > 0 ? "has-sel" : ""}`}
          >
            {selectionCtx.totalSelected > 0
              ? `已选 ${selectionCtx.totalSelected}（${selectionCtx.visualCount}视 / ${selectionCtx.audioCount}音）`
              : "未选中片段"}
            {" · "}
            {formatTimecode(selectionCtx.playheadFrame, selectionCtx.fps)}
          </span>
        </div>
        <div className="qa-top-actions">
          <button
            className="qa-btn is-primary"
            onClick={onOpenPalette}
            type="button"
          >
            ⚡ 命令台 {paletteLauncherKeys ? `(${paletteLauncherKeys})` : ""}
          </button>
          <button
            className="qa-btn"
            disabled={!firstSelectedItemId || busy}
            onClick={() => void handleCapturePreset()}
            title="从第一个选中片段吸取画面变换、裁剪、音量、淡入淡出和倍速保存为可复用预设"
            type="button"
          >
            ✦ 吸取属性预设
          </button>
          <button className="qa-btn" onClick={() => void openExportModal()} type="button">
            导出
          </button>
          <button
            className="qa-btn"
            onClick={() => setBundleModal({ mode: "import", text: "" })}
            type="button"
          >
            导入
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="qa-nav-row">
        <div className="qa-seg">
          <button
            className={tab === "deck" ? "is-active" : ""}
            onClick={() => setTab("deck")}
            type="button"
          >
            快捷按钮墙 (Deck)
          </button>
          <button
            className={tab === "macros" ? "is-active" : ""}
            onClick={() => setTab("macros")}
            type="button"
          >
            宏与属性预设 ({state.macros.length + state.presets.length})
          </button>
          <button
            className={tab === "keys" ? "is-active" : ""}
            onClick={() => setTab("keys")}
            type="button"
          >
            快捷键与工具栏 ({Object.keys(state.config.shortcuts).length})
          </button>
        </div>
        {firstSelectedItemId && (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input
              className="qa-input"
              onChange={(e) => setPresetNameInput(e.target.value)}
              placeholder="输入预设名直接吸取…"
              style={{ width: 150 }}
              value={presetNameInput}
            />
          </div>
        )}
      </div>

      {/* TAB 1: DECK */}
      {tab === "deck" && (
        <div className="qa-scroll">
          {/* Stream Deck Grid */}
          <div className="qa-section">
            <div className="qa-section-head">
              <span className="qa-section-title">
                Stream Deck 动作台（宏 · 属性预设 · 收藏命令）
              </span>
              <span style={{ fontSize: 10.5, color: "var(--text-tertiary)" }}>
                按 {paletteLauncherKeys || "⌥Space"} 可在任意页面模糊搜索并带参数运行
              </span>
            </div>
            <div className="qa-deck-grid">
              {deckMacros.map((macro) => {
                const uid = `macro:${macro.id}`;
                const kbd = formatShortcutSpec(state.config.shortcuts[uid]);
                const disabled =
                  selectionCtx.totalSelected === 0 &&
                  !macro.steps.some(
                    (s) => s.commandId === "add-marker" || s.commandId === "clear-markers",
                  );
                return (
                  <button
                    className="qa-tile"
                    disabled={busy || disabled}
                    key={macro.id}
                    onClick={() => void runMacro(macro.id)}
                    type="button"
                  >
                    <span
                      className="qa-tile-accent"
                      style={{ backgroundColor: macro.color }}
                    />
                    <div className="qa-tile-top">
                      <span className="qa-tile-title">{macro.name}</span>
                      {kbd && <span className="qa-kbd">{kbd}</span>}
                    </div>
                    <div className="qa-tile-sub">
                      宏 ({macro.steps.length}步) · {macro.description}
                    </div>
                  </button>
                );
              })}

              {deckPresets.map((preset) => {
                const uid = `preset:${preset.id}`;
                const kbd = formatShortcutSpec(state.config.shortcuts[uid]);
                return (
                  <button
                    className="qa-tile"
                    disabled={busy || selectionCtx.totalSelected === 0}
                    key={preset.id}
                    onClick={() => void onApplyPreset(preset.id, "all").then(showResult)}
                    type="button"
                  >
                    <span
                      className="qa-tile-accent"
                      style={{ backgroundColor: preset.color }}
                    />
                    <div className="qa-tile-top">
                      <span className="qa-tile-title">✦ {preset.name}</span>
                      {kbd && <span className="qa-kbd">{kbd}</span>}
                    </div>
                    <div className="qa-tile-sub">
                      属性预设 · 来自 {preset.sourceItemName}
                    </div>
                  </button>
                );
              })}

              {deckCommands.map((cmd) => {
                const uid = `cmd:${cmd.id}`;
                const kbd = formatShortcutSpec(state.config.shortcuts[uid]);
                const req = checkRequirement(cmd.requirement, selectionCtx);
                return (
                  <button
                    className="qa-tile"
                    disabled={busy || !req.ok}
                    key={cmd.id}
                    onClick={() => void runCmd(cmd.id, cmd.defaultParams)}
                    type="button"
                  >
                    <span
                      className="qa-tile-accent"
                      style={{ backgroundColor: cmd.accent }}
                    />
                    <div className="qa-tile-top">
                      <span className="qa-tile-title">{cmd.title}</span>
                      {kbd && <span className="qa-kbd">{kbd}</span>}
                    </div>
                    <div className="qa-tile-sub">{cmd.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Clip Color Strip */}
          <div className="qa-section">
            <div className="qa-section-head">
              <span className="qa-section-title">一键色标 & 播放头打标</span>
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
                  + 播放头黄标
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
                  + 播放头红标
                </button>
              </div>
            </div>
            <div className="qa-color-dots">
              {CLIP_COLORS.map((c) => (
                <button
                  className="qa-btn is-sm"
                  disabled={busy || selectionCtx.totalSelected === 0}
                  key={c}
                  onClick={() => void runCmd("set-clip-color", { clipColor: c })}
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
                  {CLIP_COLOR_META[c].label}
                </button>
              ))}
              <button
                className="qa-btn is-sm"
                disabled={busy || selectionCtx.totalSelected === 0}
                onClick={() => void runCmd("set-clip-color", { clipColor: "clear" })}
                type="button"
              >
                清除色标
              </button>
            </div>
          </div>

          {/* Before / After Split Wipe Comparison */}
          {onCaptureFrame ? (
            <div className="qa-section">
              <div className="qa-section-head">
                <span className="qa-section-title">前后对比 (Before / After)</span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    className="qa-btn is-sm"
                    disabled={captureBusy}
                    onClick={() => void captureSlot("before")}
                    type="button"
                  >
                    {beforeSnap ? `更新改前 (${beforeSnap.frame}f)` : "定格改前画面"}
                  </button>
                  <button
                    className="qa-btn is-sm is-primary"
                    disabled={captureBusy}
                    onClick={() => void captureSlot("after")}
                    type="button"
                  >
                    {afterSnap ? `更新改后 (${afterSnap.frame}f)` : "捕获当前画面"}
                  </button>
                  {(beforeSnap || afterSnap) ? (
                    <button
                      className="qa-btn is-sm"
                      onClick={() => {
                        setBeforeSnap(null);
                        setAfterSnap(null);
                      }}
                      type="button"
                    >
                      清空
                    </button>
                  ) : null}
                </div>
              </div>
              {beforeSnap && afterSnap ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="qa-compare-box">
                    <img alt="After" className="qa-compare-img" src={afterSnap.src} />
                    <img
                      alt="Before"
                      className="qa-compare-img"
                      src={beforeSnap.src}
                      style={{ clipPath: `inset(0 ${100 - wipePct}% 0 0)` }}
                    />
                    <div className="qa-compare-divider" style={{ left: `${wipePct}%` }} />
                    <span className="qa-compare-tag" style={{ left: 8 }}>改前 ({beforeSnap.frame}f)</span>
                    <span className="qa-compare-tag" style={{ right: 8 }}>改后 ({afterSnap.frame}f)</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
                    <span style={{ color: "var(--text-tertiary)" }}>分割滑杆</span>
                    <input
                      max={100}
                      min={0}
                      onChange={(e) => setWipePct(Number(e.target.value))}
                      style={{ flex: 1 }}
                      type="range"
                      value={wipePct}
                    />
                    <span style={{ fontVariantNumeric: "tabular-nums", width: 34 }}>{wipePct}%</span>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: 11, color: "var(--text-tertiary)" }}>
                  操作前点「定格改前画面」，执行构图/变换/调色命令后点「捕获当前画面」，即可用滑杆直观对比前后差异。
                </div>
              )}
            </div>
          ) : null}

          {/* Full Atomic Command Catalog (with star toggle) */}
          <div className="qa-section">
            <div className="qa-section-head">
              <span className="qa-section-title">
                全部原子命令 ({ATOMIC_COMMANDS.length}) — 点击 ★ 加入 Deck
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {ATOMIC_COMMANDS.map((cmd) => {
                const uid = `cmd:${cmd.id}`;
                const isFav = favSet.has(cmd.id) || favSet.has(uid);
                const req = checkRequirement(cmd.requirement, selectionCtx);
                const kbd = formatShortcutSpec(state.config.shortcuts[uid]);
                return (
                  <div className="qa-key-row" key={cmd.id}>
                    <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                      <div style={{ fontWeight: 600, fontSize: 12 }}>
                        {cmd.title}{" "}
                        {cmd.inlineHint && (
                          <span
                            style={{
                              fontWeight: 400,
                              fontSize: 10.5,
                              color: "var(--text-tertiary)",
                            }}
                          >
                            ({cmd.inlineHint})
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--text-tertiary)" }}>
                        {cmd.subtitle}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {kbd && <span className="qa-kbd">{kbd}</span>}
                      <button
                        className="qa-btn is-sm"
                        onClick={() => void toggleFavorite(uid)}
                        title={isFav ? "从 Deck 移除" : "收藏到 Deck"}
                        type="button"
                      >
                        {isFav ? "★ 已收藏" : "☆ 收藏"}
                      </button>
                      <button
                        className="qa-btn is-sm is-primary"
                        disabled={busy || !req.ok}
                        onClick={() => void runCmd(cmd.id, cmd.defaultParams)}
                        type="button"
                      >
                        运行
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MACROS & PRESETS */}
      {tab === "macros" && (
        <div className={wide ? "qa-two-col" : "qa-stack-col"}>
          <div className="qa-list-pane">
            <div className="qa-section-head">
              <span className="qa-section-title">用户宏 ({state.macros.length})</span>
              <div style={{ display: "flex", gap: 4 }}>
                <button className="qa-btn is-sm is-primary" onClick={createNewMacro} type="button">
                  + 新建
                </button>
                <button
                  className="qa-btn is-sm"
                  onClick={() =>
                    void onResetDefaultMacros().then(() =>
                      setToast({ ok: true, message: "已恢复默认 5 个工作流宏" }),
                    )
                  }
                  type="button"
                >
                  恢复预设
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
                  {m.alias && (
                    <span className="qa-pal-badge">{m.alias}</span>
                  )}
                </div>
                <span style={{ fontSize: 10.5, color: "var(--text-tertiary)" }}>
                  {m.steps.length} 步 · {m.description}
                </span>
              </div>
            ))}

            <div className="qa-section-head" style={{ marginTop: 8 }}>
              <span className="qa-section-title">
                属性预设 ({state.presets.length})
              </span>
            </div>
            {state.presets.length === 0 ? (
              <div style={{ fontSize: 11, color: "var(--text-tertiary)", padding: "6px 2px" }}>
                在时间线选中片段后点右上角「✦ 吸取属性预设」，即可把位置/缩放/旋转/裁剪/音量存成一键复用预设。
              </div>
            ) : (
              state.presets.map((preset) => (
                <div className="qa-macro-item" key={preset.id}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 4 }}>
                    <strong style={{ fontSize: 11.5 }}>{preset.name}</strong>
                    <button
                      className="qa-btn is-sm is-danger"
                      onClick={() => void onDeletePreset(preset.id)}
                      type="button"
                    >
                      删
                    </button>
                  </div>
                  <div style={{ fontSize: 10, color: "var(--text-tertiary)" }}>
                    来自 {preset.sourceItemName}
                  </div>
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 2 }}>
                    <button
                      className="qa-btn is-sm is-primary"
                      disabled={busy || selectionCtx.totalSelected === 0}
                      onClick={() =>
                        void onApplyPreset(preset.id, "all").then(showResult)
                      }
                      type="button"
                    >
                      套用全部
                    </button>
                    {preset.visual && (
                      <button
                        className="qa-btn is-sm"
                        disabled={busy || selectionCtx.visualCount === 0}
                        onClick={() =>
                          void onApplyPreset(preset.id, "visual").then(showResult)
                        }
                        type="button"
                      >
                        仅画面
                      </button>
                    )}
                    {preset.audio && (
                      <button
                        className="qa-btn is-sm"
                        disabled={busy || selectionCtx.audioCount === 0}
                        onClick={() =>
                          void onApplyPreset(preset.id, "audio").then(showResult)
                        }
                        type="button"
                      >
                        仅音频
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Macro Pipeline Editor */}
          <div className="qa-editor-pane">
            {!draftMacro ? (
              <div className="qa-pal-empty">在左侧选择一个宏，或点击「+ 新建」。</div>
            ) : (
              <>
                <div className="qa-section-head">
                  <span className="qa-section-title">宏编排器（多步原子执行）</span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      className="qa-btn is-sm"
                      disabled={busy}
                      onClick={async () => {
                        const saved = await saveDraftMacro();
                        if (saved) await runMacro(saved.id);
                      }}
                      type="button"
                    >
                      ▶ 测试运行
                    </button>
                    <button
                      className="qa-btn is-sm is-primary"
                      onClick={() => void saveDraftMacro()}
                      type="button"
                    >
                      保存宏
                    </button>
                    <button
                      className="qa-btn is-sm is-danger"
                      onClick={() =>
                        void onDeleteMacro(draftMacro.id).then(() =>
                          setToast({ ok: true, message: "已删除宏" }),
                        )
                      }
                      type="button"
                    >
                      删除
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: 8 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <span style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                      宏名称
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
                      快速别名 (命令台)
                    </span>
                    <input
                      className="qa-input"
                      onChange={(e) =>
                        setDraftMacro({ ...draftMacro, alias: e.target.value })
                      }
                      placeholder="如 pip"
                      value={draftMacro.alias}
                    />
                  </label>
                </div>

                <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <span style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                    说明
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
                      显示在 Deck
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
                      显示在右键菜单
                    </label>
                  </div>
                </div>

                <div className="qa-section-head" style={{ marginTop: 4 }}>
                  <span className="qa-section-title">
                    执行步骤 ({draftMacro.steps.length})
                  </span>
                  <button className="qa-btn is-sm" onClick={addStep} type="button">
                    + 添加步骤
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
      )}

      {/* TAB 3: KEYBINDINGS & TOOLBAR PINS */}
      {tab === "keys" && (
        <div className="qa-scroll">
          <div className="qa-section">
            <div className="qa-section-head">
              <span className="qa-section-title">全局命令台唤起快捷键 & 原生设置联动</span>
              {paletteLauncherKeys && (
                <span className="qa-kbd">{paletteLauncherKeys}</span>
              )}
            </div>
            <div style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 1.5 }}>
              主命令台默认绑定 <strong>⌥ Space</strong>（与部分桌面输入法冲突时可在 ChatCut 原生快捷键设置 <code>⌘⌥K</code> 中搜索「快捷命令台」改键）。你在下方给任何宏、预设或命令录制的快捷键都会实时注册到 ChatCut 原生快捷键系统中，并支持与宿主预设冲突检测。
            </div>
          </div>

          <div className="qa-section">
            <div className="qa-section-head">
              <span className="qa-section-title">时间线工具栏固定动作（最多 2 个）</span>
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
                    <option value="">槽位 #{slotIdx + 1}：空（不显示）</option>
                    <optgroup label="用户宏">
                      {state.macros.map((m) => (
                        <option key={m.id} value={`macro::${m.id}`}>
                          宏：{m.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="属性预设">
                      {state.presets.map((p) => (
                        <option key={p.id} value={`preset::${p.id}`}>
                          预设：{p.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="原子命令">
                      {ATOMIC_COMMANDS.map((c) => (
                        <option key={c.id} value={`command::${c.id}`}>
                          {c.title}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                );
              })}
            </div>
          </div>

          <div className="qa-section">
            <div className="qa-section-head">
              <span className="qa-section-title">宏 / 预设 / 命令快捷键录制</span>
              <input
                className="qa-input"
                onChange={(e) => setKeyFilter(e.target.value)}
                placeholder="筛选命令或宏…"
                style={{ width: 180 }}
                value={keyFilter}
              />
            </div>

            {bindableRows.map((row) => {
              const bound = state.config.shortcuts[row.uid];
              const status = shortcutStatuses[row.uid];
              const isRec = recordingUid === row.uid;
              return (
                <div className="qa-key-row" key={row.uid}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 99,
                        backgroundColor: row.accent,
                      }}
                    />
                    <span className="qa-pal-badge">{row.kindLabel}</span>
                    <span style={{ fontWeight: 500, fontSize: 12 }}>{row.title}</span>
                    {status && !status.ok && (
                      <span
                        className="qa-pal-badge is-warn"
                        title={status.error}
                      >
                        冲突未生效
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {isRec ? (
                      <input
                        autoFocus
                        className="qa-recorder"
                        onBlur={() => setRecordingUid(null)}
                        onKeyDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (e.key === "Escape") {
                            setRecordingUid(null);
                            return;
                          }
                          if (
                            ["Meta", "Control", "Alt", "Shift"].includes(e.key)
                          ) {
                            return;
                          }
                          if (!isSupportedShortcutCode(e.code)) {
                            setToast({
                              ok: false,
                              message: `不支持绑定按键 ${e.code}，请使用字母/数字/F键/方向键/符号键`,
                            });
                            return;
                          }
                          const mods: ShortcutMod[] = [];
                          if (e.ctrlKey) mods.push("control");
                          if (e.altKey) mods.push("alt");
                          if (e.shiftKey) mods.push("shift");
                          if (e.metaKey) mods.push("meta");
                          void updateShortcut(row.uid, {
                            code: e.code,
                            modifiers: mods,
                          });
                        }}
                        placeholder="请按下组合键（Esc 取消）…"
                        readOnly
                        value=""
                      />
                    ) : (
                      <>
                        {bound && (
                          <span className="qa-kbd">{formatShortcutSpec(bound)}</span>
                        )}
                        <button
                          className="qa-btn is-sm"
                          onClick={() => setRecordingUid(row.uid)}
                          type="button"
                        >
                          {bound ? "改键" : "录制快捷键"}
                        </button>
                        {bound && (
                          <button
                            className="qa-btn is-sm is-danger"
                            onClick={() => void updateShortcut(row.uid, null)}
                            type="button"
                          >
                            清除
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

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
                  ? "导出全部宏、属性预设与快捷键配置"
                  : "导入宏、属性预设与快捷键配置"}
              </strong>
              <button
                className="qa-btn is-sm"
                onClick={() => setBundleModal(null)}
                type="button"
              >
                关闭
              </button>
            </div>
            <textarea
              className="qa-textarea"
              onChange={(e) =>
                setBundleModal({ ...bundleModal, text: e.target.value })
              }
              placeholder={
                bundleModal.mode === "import"
                  ? "在此粘贴之前导出的 JSON 内容…"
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
                      保存为 JSON 文件
                    </button>
                  )}
                  <button
                    className="qa-btn is-primary"
                    onClick={() => {
                      void navigator.clipboard?.writeText(bundleModal.text);
                      setToast({ ok: true, message: "已复制配置 JSON 到剪贴板" });
                    }}
                    type="button"
                  >
                    复制 JSON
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
