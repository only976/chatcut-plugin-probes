import { translateFor } from "./i18n";
import type {
  AttributePreset,
  AtomicCommandDef,
  CommandGroupFilter,
  CommandParams,
  ExecutionResult,
  PresetApplyScope,
  QuickActionsState,
  ShortcutSpec,
  TargetScope,
  UserMacro,
} from "./shared";
import {
  ATOMIC_COMMANDS,
  CLIP_COLOR_META,
  CLIP_COLORS,
  GROUP_FILTER_TABS,
  MARKER_COLOR_META,
  MARKER_COLORS,
  QUICK_PARAM_PRESETS,
  formatShortcutSpec,
  formatTimecode,
  parseCommandQuery,
  resolveInlineParams,
  scoreFuzzyMatch,
} from "./shared";
import { useEffect, useMemo, useRef, useState } from "react";

const LAST_PARAMS_STORAGE_KEY = "chatcut.quick-actions.last-params.v1";

export type SelectionContextSummary = {
  timelineId: string;
  playheadFrame: number;
  fps: number;
  totalSelected: number;
  visualCount: number;
  audioCount: number;
  speedCount: number;
  selectedNames: string[];
  sameColorCount?: number;
  sameTypeCount?: number;
};

export type PaletteEntry =
  | {
      uid: string;
      kind: "command";
      def: AtomicCommandDef;
      resolvedParams: CommandParams;
      hasInlineArg: boolean;
      applicable: boolean;
      disabledReason: string | null;
      shortcut?: ShortcutSpec;
      score: number;
      favorite: boolean;
    }
  | {
      uid: string;
      kind: "macro";
      macro: UserMacro;
      applicable: boolean;
      disabledReason: string | null;
      shortcut?: ShortcutSpec;
      score: number;
      favorite: boolean;
    }
  | {
      uid: string;
      kind: "preset";
      preset: AttributePreset;
      applicable: boolean;
      disabledReason: string | null;
      shortcut?: ShortcutSpec;
      score: number;
      favorite: boolean;
    };

export function checkRequirement(
  req: AtomicCommandDef["requirement"],
  ctx: SelectionContextSummary,
): { ok: boolean; reason: string | null } {
  if (req === "none") return { ok: true, reason: null };
  if (ctx.totalSelected === 0) return { ok: false, reason: "需选中片段" };
  if (req === "visual-item" && ctx.visualCount === 0) {
    return { ok: false, reason: "需视觉片段" };
  }
  if (req === "audio-item" && ctx.audioCount === 0) {
    return { ok: false, reason: "需音频片段" };
  }
  if (req === "speed-item" && ctx.speedCount === 0) {
    return { ok: false, reason: "需音视频/MG" };
  }
  if (req === "multi-item" && ctx.totalSelected < 2) {
    return { ok: false, reason: "需≥2个片段" };
  }
  return { ok: true, reason: null };
}

export function buildPaletteEntries(options: {
  state: QuickActionsState;
  query: string;
  group: CommandGroupFilter;
  selectionCtx: SelectionContextSummary;
  paramOverrides: Record<string, CommandParams>;
}): PaletteEntry[] {
  const { state, query, group, selectionCtx, paramOverrides } = options;
  const parsed = parseCommandQuery(query);
  const favSet = new Set(state.config.favorites);
  const now = Date.now();
  const list: PaletteEntry[] = [];

  const usageBonus = (usageKey: string) => {
    const u = state.usage[usageKey];
    if (!u) return 0;
    const ageHours = Math.max(0, (now - u.lastUsedAt) / 3600_000);
    const recency = ageHours < 1 ? 24 : ageHours < 24 ? 12 : 4;
    return Math.min(28, u.count * 2) + recency;
  };

  // 1. User Macros
  if (group === "all" || group === "favorites" || group === "macros") {
    for (const macro of state.macros) {
      const uid = `macro:${macro.id}`;
      const fav = favSet.has(uid);
      if (group === "favorites" && !fav) continue;
      const match = scoreFuzzyMatch(parsed.searchTerms, {
        alias: macro.alias,
        title: macro.name,
        subtitle: macro.description,
        keywords: [
          "macro",
          "宏",
          ...macro.steps.map((s) => s.commandId),
        ],
      });
      if (parsed.searchTerms.length > 0 && match === 0) continue;
      const applicable = selectionCtx.totalSelected > 0 || macro.steps.some((s) => s.commandId === "add-marker" || s.commandId === "clear-markers");
      const score =
        match +
        (fav ? 35 : 0) +
        usageBonus(uid) +
        12 +
        (applicable ? 0 : -45);
      list.push({
        uid,
        kind: "macro",
        macro,
        applicable,
        disabledReason: applicable ? null : "需选中片段",
        shortcut: state.config.shortcuts[uid],
        score,
        favorite: fav,
      });
    }
  }

  // 2. Attribute Presets
  if (group === "all" || group === "favorites" || group === "presets") {
    for (const preset of state.presets) {
      const uid = `preset:${preset.id}`;
      const fav = favSet.has(uid);
      if (group === "favorites" && !fav) continue;
      const match = scoreFuzzyMatch(parsed.searchTerms, {
        title: preset.name,
        subtitle: `${preset.sourceItemName} 属性预设`,
        keywords: ["preset", "属性预设", "paste attributes", "样式"],
      });
      if (parsed.searchTerms.length > 0 && match === 0) continue;
      const applicable = selectionCtx.totalSelected > 0;
      const score =
        match + (fav ? 35 : 0) + usageBonus(uid) + 8 + (applicable ? 0 : -45);
      list.push({
        uid,
        kind: "preset",
        preset,
        applicable,
        disabledReason: applicable ? null : "需选中片段",
        shortcut: state.config.shortcuts[uid],
        score,
        favorite: fav,
      });
    }
  }

  // 3. Atomic Commands
  for (const def of ATOMIC_COMMANDS) {
    if (
      group !== "all" &&
      group !== "favorites" &&
      group !== def.category
    ) {
      continue;
    }
    const uid = `cmd:${def.id}`;
    const fav = favSet.has(def.id) || favSet.has(uid);
    if (group === "favorites" && !fav) continue;
    const match = scoreFuzzyMatch(parsed.searchTerms, {
      title: def.title,
      subtitle: def.subtitle,
      pinyin: def.pinyin,
      keywords: def.keywords,
    });
    if (parsed.searchTerms.length > 0 && match === 0) continue;

    const req = checkRequirement(def.requirement, selectionCtx);
    const resolvedParams = resolveInlineParams(
      def,
      parsed,
      paramOverrides[def.id],
    );
    const hasInlineArg =
      (parsed.numericArg !== null &&
        Boolean(def.paramFields?.some((f) => f.kind === "number"))) ||
      (parsed.colorArg !== null && def.id === "set-clip-color") ||
      (Boolean(parsed.textArg) &&
        (def.id === "add-marker" || def.id === "ai-prompt"));

    const score =
      match +
      (hasInlineArg ? 20 : 0) +
      (fav ? 32 : 0) +
      usageBonus(uid) +
      (req.ok ? 0 : -45);

    list.push({
      uid,
      kind: "command",
      def,
      resolvedParams,
      hasInlineArg,
      applicable: req.ok,
      disabledReason: req.reason,
      shortcut: state.config.shortcuts[uid],
      score,
      favorite: fav,
    });
  }

  list.sort((a, b) => b.score - a.score);
  return list;
}

function summarizeArg(
  entry: PaletteEntry,
  tr: (key: string, params?: Record<string, string | number>) => string = (k) => k,
): string | null {
  if (entry.kind !== "command") return null;
  const p = entry.resolvedParams;
  const id = entry.def.id;
  if (id === "duck-bg" && p.duckDb !== undefined) return `${p.duckDb} dB`;
  if (id === "volume-delta" && p.deltaDb !== undefined) {
    return `${p.deltaDb >= 0 ? "+" : ""}${p.deltaDb} dB`;
  }
  if (id === "scale-percent" && p.scalePct !== undefined) return `${p.scalePct}%`;
  if (id === "pip-corner") {
    const cornerLabel =
      p.corner === "top-left"
        ? tr("左上")
        : p.corner === "bottom-left"
          ? tr("左下")
          : p.corner === "bottom-right"
            ? tr("右下")
            : tr("右上");
    return `${cornerLabel} ${p.scalePct ?? 36}%`;
  }
  if ((id === "audio-fades" || id === "video-fades") && p.fadeFrames !== undefined) {
    return tr("{n} 帧", { n: p.fadeFrames });
  }
  if (id === "opacity-set" && p.opacityPct !== undefined) return `${p.opacityPct}%`;
  if (id === "border-radius-set" && p.borderRadiusPx !== undefined) {
    return `${p.borderRadiusPx} px`;
  }
  if (id === "rotate-set" && p.degrees !== undefined) return `${p.degrees}°`;
  if (id === "pan-set" && p.pan !== undefined) return `Pan ${p.pan}`;
  if (id === "set-duration-sec" && p.durationSec !== undefined) {
    return `${p.durationSec}s`;
  }
  if (id === "set-speed" && p.speedRate !== undefined) return `${p.speedRate}x`;
  if (id === "nudge-clips" && p.nudgeFrames !== undefined) {
    return `${p.nudgeFrames >= 0 ? "+" : ""}${p.nudgeFrames}f`;
  }
  if (id === "set-clip-color") {
    if (p.clipColor === "clear") return tr("清除色标");
    const cid = p.clipColor ?? "purple";
    const key = `color.${cid}`;
    const val = tr(key);
    return val === key ? CLIP_COLOR_META[cid].label : val;
  }
  if (id === "add-marker") {
    const cid = p.markerColor ?? "yellow";
    const key = `mcolor.${cid}`;
    const val = tr(key);
    const color = val === key ? MARKER_COLOR_META[cid].label : val;
    return `${color} · ${(p.markerText ?? "").slice(0, 14) || tr("快捷标记")}`;
  }
  return null;
}

export type CommandPaletteModalProps = {
  open: boolean;
  state: QuickActionsState;
  selectionCtx: SelectionContextSummary;
  onClose: () => void;
  onExecuteCommand: (
    commandId: AtomicCommandDef["id"],
    params: CommandParams,
    scope?: TargetScope,
  ) => Promise<ExecutionResult>;
  onExecuteMacro: (
    macroId: string,
    scope?: TargetScope,
  ) => Promise<ExecutionResult>;
  onExecutePreset: (
    presetId: string,
    scope: PresetApplyScope,
    targetScope?: TargetScope,
  ) => Promise<ExecutionResult>;
  onToggleFavorite: (uid: string) => Promise<void>;
  onCapturePreset: () => Promise<AttributePreset | null>;
  t?: (key: string, params?: Record<string, string | number>) => string;
};

export function CommandPaletteModal({
  open,
  state,
  selectionCtx,
  onClose,
  onExecuteCommand,
  onExecuteMacro,
  onExecutePreset,
  onToggleFavorite,
  onCapturePreset,
  t,
}: CommandPaletteModalProps) {
  const tr = t ?? ((key: string, params?: Record<string, string | number>) => translateFor("zh", key, params));
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<CommandGroupFilter>("all");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showAllInEmpty, setShowAllInEmpty] = useState(false);
  const [subMenuEntryUid, setSubMenuEntryUid] = useState<string | null>(null);
  const [subIndex, setSubIndex] = useState(0);
  const [paramOverrides, setParamOverrides] = useState<
    Record<string, CommandParams>
  >(() => {
    try {
      const raw = localStorage.getItem(LAST_PARAMS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });
  const [targetScope, setTargetScope] = useState<TargetScope>("selected");
  const [presetScope, setPresetScope] = useState<PresetApplyScope>("all");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const entries = useMemo(
    () =>
      buildPaletteEntries({
        state,
        query,
        group,
        selectionCtx,
        paramOverrides,
      }),
    [state, query, group, selectionCtx, paramOverrides],
  );

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    setShowAllInEmpty(false);
    setSubMenuEntryUid(null);
    setSubIndex(0);
    setFeedback(null);
    const id = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  const isCompactEmptyMode =
    query.trim() === "" && group === "all" && !showAllInEmpty && !subMenuEntryUid;
  const visibleEntries = useMemo(
    () => (isCompactEmptyMode ? entries.slice(0, 8) : entries),
    [entries, isCompactEmptyMode],
  );

  useEffect(() => {
    setSelectedIndex((prev) =>
      visibleEntries.length === 0 ? 0 : Math.min(prev, visibleEntries.length - 1),
    );
  }, [visibleEntries.length]);

  useEffect(() => {
    const el = rowRefs.current[selectedIndex];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [selectedIndex]);

  if (!open) return null;

  const getSubMenuChoices = (
    entry: PaletteEntry | null,
  ): { label: string; params: CommandParams }[] => {
    if (!entry || entry.kind !== "command") return [];
    if (entry.def.id === "set-clip-color") {
      return [
        ...CLIP_COLORS.map((c) => ({
          label: `${CLIP_COLOR_META[c].label}色标`,
          params: { clipColor: c } as CommandParams,
        })),
        { label: "清除色标", params: { clipColor: "clear" } as CommandParams },
      ];
    }
    return [...(QUICK_PARAM_PRESETS[entry.def.id] ?? [])];
  };

  const activeEntry = visibleEntries[selectedIndex] ?? null;
  const subMenuEntry = subMenuEntryUid
    ? entries.find((e) => e.uid === subMenuEntryUid) ?? null
    : null;
  const subMenuChoices = getSubMenuChoices(subMenuEntry);

  async function runEntry(entry: PaletteEntry, keepOpen: boolean) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      let res: ExecutionResult;
      if (entry.kind === "command") {
        res = await onExecuteCommand(entry.def.id, entry.resolvedParams, targetScope);
      } else if (entry.kind === "macro") {
        res = await onExecuteMacro(entry.macro.id, targetScope);
      } else {
        res = await onExecutePreset(entry.preset.id, presetScope, targetScope);
      }
      if (!keepOpen && res.ok) {
        onClose();
        return;
      }
      setFeedback({ ok: res.ok, message: res.message });
    } finally {
      setBusy(false);
    }
  }

  function cycleGroup(delta: number) {
    const idx = GROUP_FILTER_TABS.findIndex((t) => t.id === group);
    const next =
      (idx + delta + GROUP_FILTER_TABS.length) % GROUP_FILTER_TABS.length;
    setGroup(GROUP_FILTER_TABS[next]!.id);
    setSelectedIndex(0);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const inParamBar =
      e.target instanceof Element && Boolean(e.target.closest(".qa-pal-param-bar"));

    if (subMenuEntry && subMenuChoices.length > 0) {
      if (e.key === "Escape" || e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        setSubMenuEntryUid(null);
        setSubIndex(0);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setSubIndex((i) => (i + 1) % subMenuChoices.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setSubIndex((i) => (i - 1 + subMenuChoices.length) % subMenuChoices.length);
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        const choice = subMenuChoices[subIndex];
        if (!choice) return;
        if (!subMenuEntry.applicable) {
          setFeedback({
            ok: false,
            message: `请先在下方时间线点选片段（${subMenuEntry.disabledReason ?? "不满足条件"}）`,
          });
          return;
        }
        if (subMenuEntry.kind === "command") {
          updateOverride(subMenuEntry.def.id, choice.params);
          void runEntry(
            {
              ...subMenuEntry,
              resolvedParams: { ...subMenuEntry.resolvedParams, ...choice.params },
            },
            e.shiftKey,
          );
          if (!e.shiftKey) setSubMenuEntryUid(null);
        }
        return;
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (activeEntry) void runEntry(activeEntry, e.shiftKey);
      return;
    }
    if (inParamBar) return;
    if (e.key === "ArrowRight" && activeEntry) {
      const target = e.target;
      const isTextInput =
        target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      const caretAtEnd =
        !isTextInput ||
        (target.selectionStart === target.value.length &&
          target.selectionEnd === target.value.length);
      if (caretAtEnd) {
        const choices = getSubMenuChoices(activeEntry);
        if (choices.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setSubMenuEntryUid(activeEntry.uid);
          setSubIndex(0);
          return;
        }
      }
    }
    if (e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      cycleGroup(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      if (visibleEntries.length > 0) {
        setSelectedIndex((i) => (i + 1) % visibleEntries.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      if (visibleEntries.length > 0) {
        setSelectedIndex(
          (i) => (i - 1 + visibleEntries.length) % visibleEntries.length,
        );
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const idx = Number(e.key) - 1;
      const target = visibleEntries[idx];
      if (target) void runEntry(target, e.shiftKey);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      e.stopPropagation();
      if (activeEntry) void onToggleFavorite(activeEntry.uid);
    }
  }

  function updateOverride(commandId: string, patch: Partial<CommandParams>) {
    setParamOverrides((prev) => {
      const next = {
        ...prev,
        [commandId]: { ...(prev[commandId] ?? {}), ...patch },
      };
      try {
        localStorage.setItem(LAST_PARAMS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  return (
    <div
      aria-modal="true"
      className="qa-palette-backdrop"
      data-shortcut-modal="quick-actions-palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
      role="dialog"
    >
      <div className="qa-palette">
        <div className="qa-pal-search-wrap">
          <span className="qa-pal-bolt">⚡</span>
          <input
            aria-label={tr("搜索快捷命令")}
            className="qa-pal-input"
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder={tr("搜索剪辑动作（如：撑满、压低 -18、画中画、倍速 1.5、对齐播放头）…")}
            ref={inputRef}
            value={query}
          />
          {selectionCtx.totalSelected > 0 && (
            <button
              className="qa-pal-esc"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setFeedback(null);
                try {
                  const preset = await onCapturePreset();
                  setFeedback(
                    preset
                      ? { ok: true, message: tr("已吸取属性预设「{name}」", { name: preset.name }) }
                      : { ok: false, message: tr("吸取属性预设失败") },
                  );
                } finally {
                  setBusy(false);
                }
              }}
              title={tr("从当前选中首个片段吸取变换/裁剪/音量/倍速为可复用预设")}
              type="button"
            >
              ✦ {tr("吸取预设")}
            </button>
          )}
          <button className="qa-pal-esc" onClick={onClose} type="button">
            Esc
          </button>
        </div>

        <div className="qa-pal-tabs">
          {GROUP_FILTER_TABS.map((tab) => (
            <button
              className={`qa-pal-tab ${group === tab.id ? "is-active" : ""}`}
              key={tab.id}
              onClick={() => {
                setGroup(tab.id);
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              type="button"
            >
              {tab.label ? tr(tab.label) : tab.id}
            </button>
          ))}
        </div>

        {query.trim() === "" && group === "all" && (
          <div className="qa-scope-pills">
            <span className="qa-pal-param-label">{tr("试试输入：")}</span>
            {(
              [
                ["撑满画布", "撑满"],
                ["压低背景音", "duck -12"],
                ["画中画", "画中画"],
                ["1.5 倍速", "speed 1.5"],
                ["对齐播放头", "起点对齐"],
                ["播放头打标", "marker 重点"],
              ] as const
            ).map(([label, q]) => (
              <button
                className="qa-btn is-sm"
                key={label}
                onClick={() => {
                  setQuery(q);
                  setSelectedIndex(0);
                  inputRef.current?.focus();
                }}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {selectionCtx.totalSelected > 0 ? (
          <div className="qa-scope-pills">
            <span className="qa-pal-param-label">{tr("作用范围：")}</span>
            {(
              [
                ["selected", tr("选中片段 ({n})", { n: selectionCtx.totalSelected })],
                [
                  "same-color",
                  tr("同色标全部 ({n})", { n: selectionCtx.sameColorCount ?? selectionCtx.totalSelected }),
                ],
                [
                  "all-same-type",
                  tr("全线同类 ({n})", { n: selectionCtx.sameTypeCount ?? selectionCtx.totalSelected }),
                ],
              ] as const
            ).map(([scopeId, scopeLabel]) => (
              <button
                className={`qa-btn is-sm ${targetScope === scopeId ? "is-primary" : ""}`}
                key={scopeId}
                onClick={() => setTargetScope(scopeId)}
                type="button"
              >
                {scopeLabel}
              </button>
            ))}
          </div>
        ) : null}

        <div className="qa-pal-list">
          {subMenuEntry && subMenuChoices.length > 0 ? (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "4px 8px 6px",
                  fontSize: 11,
                  color: "var(--text-secondary)",
                  borderBottom: "1px solid var(--divider)",
                  marginBottom: 4,
                }}
              >
                <button
                  className="qa-btn is-sm"
                  onClick={() => {
                    setSubMenuEntryUid(null);
                    setSubIndex(0);
                    inputRef.current?.focus();
                  }}
                  type="button"
                >
                  ← {tr("返回")}
                </button>
                <strong>
                  {subMenuEntry.kind === "command" ? tr(subMenuEntry.def.title) : ""} · {tr("选择预设参数")}
                </strong>
                <span style={{ fontSize: 10, color: "var(--text-tertiary)" }}>
                  ↑↓ · ↵ {tr("执行 · ←/Esc 返回")}
                </span>
              </div>
              {subMenuChoices.map((choice, cIdx) => (
                <div
                  className={`qa-pal-row ${cIdx === subIndex ? "is-selected" : ""} ${
                    subMenuEntry.applicable ? "" : "is-disabled"
                  }`}
                  key={choice.label}
                  onClick={() => {
                    if (!subMenuEntry.applicable) {
                      setFeedback({
                        ok: false,
                        message: `请先在下方时间线点选片段（${subMenuEntry.disabledReason ?? "不满足条件"}）`,
                      });
                      return;
                    }
                    if (subMenuEntry.kind === "command") {
                      updateOverride(subMenuEntry.def.id, choice.params);
                      void runEntry(
                        {
                          ...subMenuEntry,
                          resolvedParams: {
                            ...subMenuEntry.resolvedParams,
                            ...choice.params,
                          },
                        },
                        false,
                      );
                      setSubMenuEntryUid(null);
                    }
                  }}
                >
                  <span
                    className="qa-pal-dot"
                    style={{
                      backgroundColor:
                        subMenuEntry.kind === "command"
                          ? subMenuEntry.def.accent
                          : "#0ea5e9",
                    }}
                  />
                  <div className="qa-pal-main">
                    <div className="qa-pal-title-line">
                      <span className="qa-pal-title">{choice.label}</span>
                    </div>
                  </div>
                  <div className="qa-pal-right">
                    <span className="qa-kbd is-idx">↵</span>
                  </div>
                </div>
              ))}
            </>
          ) : visibleEntries.length === 0 ? (
            <div className="qa-pal-empty">
              {tr("没有匹配「{query}」的命令。尝试清空搜索或按 Tab 切换分类。", { query })}
            </div>
          ) : (
            <>
              {visibleEntries.map((entry, idx) => {
                const isSelected = idx === selectedIndex;
                const shortcutText = formatShortcutSpec(entry.shortcut);
                const quickNum = idx < 9 ? `⌘${idx + 1}` : null;
                const hasSubMenu = getSubMenuChoices(entry).length > 0;
                const color =
                  entry.kind === "command"
                    ? entry.def.accent
                    : entry.kind === "macro"
                      ? entry.macro.color
                      : entry.preset.color;
                const macroNameKey = entry.kind === "macro" ? `macro.${entry.macro.id}.name` : "";
                const macroDescKey = entry.kind === "macro" ? `macro.${entry.macro.id}.desc` : "";
                const macroName =
                  entry.kind === "macro"
                    ? (tr(macroNameKey) === macroNameKey ? entry.macro.name : tr(macroNameKey))
                    : "";
                const macroDesc =
                  entry.kind === "macro"
                    ? (tr(macroDescKey) === macroDescKey ? entry.macro.description : tr(macroDescKey))
                    : "";
                const title =
                  entry.kind === "command"
                    ? tr(entry.def.title)
                    : entry.kind === "macro"
                      ? macroName
                      : entry.preset.name;
                const subtitle =
                  entry.kind === "command"
                    ? entry.def.inlineHint
                      ? `${tr(entry.def.subtitle)}（${entry.def.inlineHint}）`
                      : tr(entry.def.subtitle)
                    : entry.kind === "macro"
                      ? tr("{n} 步 · {desc}", { n: entry.macro.steps.length, desc: macroDesc })
                      : `${tr("属性预设")}: ${entry.preset.sourceItemName}`;
                const argBadge = summarizeArg(entry, tr);

                return (
                  <div
                    className={`qa-pal-row ${isSelected ? "is-selected" : ""} ${
                      entry.applicable ? "" : "is-disabled"
                    }`}
                    key={entry.uid}
                    onClick={() => {
                      if (!entry.applicable) {
                        setSelectedIndex(idx);
                        setFeedback({
                          ok: false,
                          message: tr("请先在下方时间线点选片段（{reason}），再执行「{title}」", {
                            reason: tr(entry.disabledReason ?? "不满足条件"),
                            title,
                          }),
                        });
                        return;
                      }
                      if (
                        entry.kind === "command" &&
                        entry.def.paramFields &&
                        !isSelected
                      ) {
                        setSelectedIndex(idx);
                        setFeedback(null);
                        return;
                      }
                      void runEntry(entry, false);
                    }}
                    ref={(el) => {
                      rowRefs.current[idx] = el;
                    }}
                  >
                    <span
                      className="qa-pal-dot"
                      style={{ backgroundColor: color }}
                    />
                    <div className="qa-pal-main">
                      <div className="qa-pal-title-line">
                        <span className="qa-pal-title">{title}</span>
                        {entry.kind === "macro" && (
                          <span className="qa-pal-badge is-macro">
                            {tr("宏 · {label}", {
                              label: entry.macro.alias || tr("{n}步", { n: entry.macro.steps.length }),
                            })}
                          </span>
                        )}
                        {entry.kind === "preset" && (
                          <span className="qa-pal-badge is-preset">{tr("预设")}</span>
                        )}
                        {argBadge && (
                          <span className="qa-pal-badge is-arg">{argBadge}</span>
                        )}
                        {!entry.applicable && entry.disabledReason && (
                          <span className="qa-pal-badge is-warn">
                            {tr(entry.disabledReason)}
                          </span>
                        )}
                      </div>
                      <div className="qa-pal-sub">{subtitle}</div>
                    </div>
                    <div className="qa-pal-right">
                      {hasSubMenu && (
                        <button
                          className="qa-kbd"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSubMenuEntryUid(entry.uid);
                            setSubIndex(0);
                            inputRef.current?.focus();
                          }}
                          title={tr("按 → 打开预设参数菜单")}
                          type="button"
                        >
                          →
                        </button>
                      )}
                      <button
                        aria-label={entry.favorite ? tr("取消收藏") : tr("收藏")}
                        className={`qa-pal-star ${entry.favorite ? "is-fav" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void onToggleFavorite(entry.uid);
                        }}
                        title={tr("收藏到 Deck 顶栏（⌘D）")}
                        type="button"
                      >
                        {entry.favorite ? "★" : "☆"}
                      </button>
                      {shortcutText && (
                        <span className="qa-kbd">{shortcutText}</span>
                      )}
                      {quickNum && <span className="qa-kbd is-idx">{quickNum}</span>}
                    </div>
                  </div>
                );
              })}
              {isCompactEmptyMode && entries.length > 8 && (
                <button
                  className="qa-btn is-sm"
                  onClick={() => setShowAllInEmpty(true)}
                  style={{ margin: "4px auto 2px", width: "fit-content" }}
                  type="button"
                >
                  {tr("展开全部 {n} 项动作", { n: entries.length })}
                </button>
              )}
            </>
          )}
        </div>

        {/* Inline parameter editor for highlighted parameterized command or preset */}
        {activeEntry?.kind === "command" && activeEntry.def.paramFields && (
          <div
            className="qa-pal-param-bar"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="qa-pal-param-label">{tr("参数：")}</span>
            {(QUICK_PARAM_PRESETS[activeEntry.def.id] ?? []).length > 0 ? (
              <div className="qa-preset-chips">
                {(QUICK_PARAM_PRESETS[activeEntry.def.id] ?? []).map((chip) => (
                  <button
                    className="qa-btn is-sm"
                    key={chip.label}
                    disabled={busy}
                    onClick={() => {
                      updateOverride(activeEntry.def.id, chip.params);
                      if (!activeEntry.applicable) {
                        setFeedback({
                          ok: false,
                          message: tr("请先在下方时间线点选片段（{reason}）", {
                            reason: tr(activeEntry.disabledReason ?? "不满足条件"),
                          }),
                        });
                        return;
                      }
                      void runEntry(
                        {
                          ...activeEntry,
                          resolvedParams: {
                            ...activeEntry.resolvedParams,
                            ...chip.params,
                          },
                        },
                        false,
                      );
                    }}
                    title={tr("点选参数并立即执行")}
                    type="button"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            ) : null}
            {activeEntry.def.paramFields.map((field) => {
              const val = (activeEntry.resolvedParams as Record<string, unknown>)[
                field.key
              ];
              if (field.kind === "number") {
                return (
                  <label className="qa-pal-param-field" key={field.key}>
                    <span>{field.label}</span>
                    <input
                      className="qa-pal-param-input"
                      max={field.max}
                      min={field.min}
                      onChange={(e) =>
                        updateOverride(activeEntry.def.id, {
                          [field.key]: Number(e.target.value),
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
                        updateOverride(activeEntry.def.id, {
                          corner: e.target.value as CommandParams["corner"],
                        })
                      }
                      value={String(val ?? field.defaultValue)}
                    >
                      <option value="top-left">{tr("左上角")}</option>
                      <option value="top-right">{tr("右上角")}</option>
                      <option value="bottom-left">{tr("左下角")}</option>
                      <option value="bottom-right">{tr("右下角")}</option>
                    </select>
                  </label>
                );
              }
              if (field.kind === "clipColor") {
                return (
                  <div className="qa-pal-param-field" key={field.key}>
                    <span>{tr(`param.${field.label}`) === `param.${field.label}` ? field.label : tr(`param.${field.label}`)}</span>
                    <div className="qa-color-dots">
                      {CLIP_COLORS.map((c) => (
                        <button
                          className={`qa-color-dot ${val === c ? "is-active" : ""}`}
                          key={c}
                          onClick={() =>
                            updateOverride(activeEntry.def.id, { clipColor: c })
                          }
                          style={{ backgroundColor: CLIP_COLOR_META[c].hex }}
                          title={tr(`color.${c}`)}
                          type="button"
                        />
                      ))}
                      <button
                        className="qa-btn is-sm"
                        onClick={() =>
                          updateOverride(activeEntry.def.id, {
                            clipColor: "clear",
                          })
                        }
                        type="button"
                      >
                        {tr("清除")}
                      </button>
                    </div>
                  </div>
                );
              }
              if (field.kind === "markerColor") {
                return (
                  <div className="qa-pal-param-field" key={field.key}>
                    <span>{tr(`param.${field.label}`) === `param.${field.label}` ? field.label : tr(`param.${field.label}`)}</span>
                    <div className="qa-color-dots">
                      {MARKER_COLORS.map((c) => (
                        <button
                          className={`qa-color-dot ${val === c ? "is-active" : ""}`}
                          key={c}
                          onClick={() =>
                            updateOverride(activeEntry.def.id, { markerColor: c })
                          }
                          style={{ backgroundColor: MARKER_COLOR_META[c].hex }}
                          title={tr(`mcolor.${c}`)}
                          type="button"
                        />
                      ))}
                    </div>
                  </div>
                );
              }
              return (
                <label className="qa-pal-param-field" key={field.key}>
                  <span>{tr(`param.${field.label}`) === `param.${field.label}` ? field.label : tr(`param.${field.label}`)}</span>
                  <input
                    className="qa-pal-param-input qa-pal-param-text"
                    onChange={(e) =>
                      updateOverride(activeEntry.def.id, {
                        [field.key]: e.target.value,
                      })
                    }
                    placeholder={field.placeholder}
                    type="text"
                    value={String(val ?? field.defaultValue)}
                  />
                </label>
              );
            })}
            <button
              className="qa-btn is-sm is-primary"
              disabled={busy}
              onClick={() => void runEntry(activeEntry, false)}
              type="button"
            >
              {tr("立即执行")}
            </button>
          </div>
        )}

        {activeEntry?.kind === "preset" && (
          <div className="qa-pal-param-bar">
            <span className="qa-pal-param-label">{tr("套用范围：")}</span>
            {(
              [
                ["all", tr("全部属性")],
                ["visual", tr("仅画面变换裁剪")],
                ["audio", tr("仅音频变速")],
              ] as const
            ).map(([val, lbl]) => (
              <button
                className={`qa-btn is-sm ${presetScope === val ? "is-primary" : ""}`}
                key={val}
                onClick={() => setPresetScope(val)}
                type="button"
              >
                {lbl}
              </button>
            ))}
          </div>
        )}

        {feedback && (
          <div className={`qa-pal-status ${feedback.ok ? "" : "is-err"}`}>
            {feedback.message}
          </div>
        )}

        <div className="qa-pal-footer">
          <span>
            {selectionCtx.totalSelected > 0
              ? tr("已选 {total} 个片段（{visual} 视觉 · {audio} 音频）", {
                  total: selectionCtx.totalSelected,
                  visual: selectionCtx.visualCount,
                  audio: selectionCtx.audioCount,
                })
              : tr("未选中片段（可使用全局跳转/打标/AI 指令）")}
            {tr(" · 播放头 ")}
            {formatTimecode(selectionCtx.playheadFrame, selectionCtx.fps)}
          </span>
          <span>
            {tr("↑↓ 选择 · ↵ 执行 · ⇧↵ 连续执行 · Tab 切分类 · ⌘D 收藏")}
          </span>
        </div>
      </div>
    </div>
  );
}
