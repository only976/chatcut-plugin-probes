import "@chatcut/plugin/remote";
import type {
  ContextMenuIcon,
  PluginClientContext,
  SelectionTarget,
  ShortcutCommandId,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useState, useSyncExternalStore } from "react";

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

type QuickActionKind =
  | "mute-toggle"
  | "duck-bg"
  | "reset-volume"
  | "short-fades"
  | "align-playhead";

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

  locale.register("chatcut.quick-actions", {
    en: {
      标题: "Quick Actions",
      副标题: "Batch-edit selected clips via panel, toolbars, shortcuts, or context menu.",
      选中片段: "Selected clips",
      无选中: "Select clips on the timeline to trigger batch actions.",
      压低背景音: "Duck BG",
      切换静音: "Toggle Mute",
      恢复音量: "Reset 0 dB",
      短淡入淡出: "Short Fades",
      对齐播放头: "Align to Playhead",
      失败提示: "Quick action failed",
    },
    zh: {
      标题: "快捷工具箱",
      副标题: "通过顶栏、时间线工具栏、右键菜单或快捷键对选中片段批量执行高频操作。",
      选中片段: "当前选中片段",
      无选中: "请先在时间线上选中一个或多个片段。",
      压低背景音: "压低背景音",
      切换静音: "切换静音",
      恢复音量: "音量归零",
      短淡入淡出: "加短淡入淡出",
      对齐播放头: "对齐播放头",
      失败提示: "快捷动作执行失败",
    },
  });
  const t = locale.bind("chatcut.quick-actions");

  const listeners = new Set<() => void>();
  let statusMessage = "";
  let duckDb = -12;
  let fadeFrames = 2;

  const subscribeStatus = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  const emit = () => {
    for (const fn of listeners) fn();
  };

  void remote.quickActions.getPrefs().then((res) => {
    if (res.ok) {
      duckDb = res.value.duckDb;
      fadeFrames = res.value.fadeFrames;
      emit();
    }
  });

  function selectedItemIds(): { timelineId: string; itemIds: string[] } {
    const snap = project!.getSnapshot();
    const timelineId = snap.state.timelineId;
    const targets = selection!.getSnapshot();
    const ids = targets
      .filter(
        (target): target is Extract<SelectionTarget, { kind: "item" }> =>
          target.kind === "item" && target.timelineId === timelineId,
      )
      .map((target) => target.itemId);
    return { timelineId, itemIds: [...new Set(ids)] };
  }

  async function execute(
    action: QuickActionKind,
    override?: { timelineId: string; itemIds: string[] },
  ) {
    const target = override ?? selectedItemIds();
    const playheadFrame = playback!.editor.getSnapshot().frame;
    const res = await remote.quickActions.runAction({
      timelineId: target.timelineId,
      itemIds: target.itemIds,
      action,
      playheadFrame,
    });
    if (!res.ok) {
      statusMessage = res.error.message;
      emit();
      contextMenus!.notify(res.error.message, false);
      return;
    }
    statusMessage = res.value.message;
    emit();
    contextMenus!.notify(res.value.message, res.value.updatedCount > 0);
  }

  const duckCommandId = "chatcut.quick-actions.duck-bg" as ShortcutCommandId;
  const alignCommandId =
    "chatcut.quick-actions.align-playhead" as ShortcutCommandId;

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

  // 2. Context menu contribution on selected timeline/canvas items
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
        return [
          {
            id: "quick-actions-group",
            label: t("标题"),
            icon: { key: "quick-actions-bolt" },
            separatorBefore: true,
            children: [
              {
                id: "quick-actions-duck",
                label: `${t("压低背景音")} (${duckDb}dB)`,
                commandId: duckCommandId,
                failureLabel: t("失败提示"),
                run: () => execute("duck-bg", ctxTarget),
              },
              {
                id: "quick-actions-mute",
                label: t("切换静音"),
                failureLabel: t("失败提示"),
                run: () => execute("mute-toggle", ctxTarget),
              },
              {
                id: "quick-actions-fades",
                label: `${t("短淡入淡出")} (${fadeFrames}f)`,
                failureLabel: t("失败提示"),
                run: () => execute("short-fades", ctxTarget),
              },
              {
                id: "quick-actions-align",
                label: t("对齐播放头"),
                commandId: alignCommandId,
                failureLabel: t("失败提示"),
                run: () => execute("align-playhead", ctxTarget),
              },
            ],
          },
        ];
      },
    }),
  );

  // 3. Shortcut commands integrated into host keyboard settings
  ctx.effect(() =>
    shortcuts.register({
      id: duckCommandId,
      aliases: ["quick-actions-duck"],
      defaults: {},
      label: () => `${t("标题")} · ${t("压低背景音")}`,
      modals: [],
      regions: ["page"],
      resolve(context) {
        if (context.region !== "page" || context.modal !== null)
          return { status: "pass" };
        if (selectedItemIds().itemIds.length === 0) return { status: "pass" };
        return { status: "handled", run: () => void execute("duck-bg") };
      },
    }),
  );

  ctx.effect(() =>
    shortcuts.register({
      id: alignCommandId,
      aliases: ["quick-actions-align"],
      defaults: {},
      label: () => `${t("标题")} · ${t("对齐播放头")}`,
      modals: [],
      regions: ["page"],
      resolve(context) {
        if (context.region !== "page" || context.modal !== null)
          return { status: "pass" };
        if (selectedItemIds().itemIds.length === 0) return { status: "pass" };
        return {
          status: "handled",
          run: () => void execute("align-playhead"),
        };
      },
    }),
  );

  // 4. Timeline toolbar action
  slots.inject("timeline.toolbar.actions", () =>
    slots.register(
      { id: "quick-actions-timeline-btn", name: "timeline.toolbar.actions" },
      () => {
        const targets = useSyncExternalStore(
          selection.subscribe,
          selection.getSnapshot,
        );
        const snap = useSyncExternalStore(
          project.subscribe,
          project.getSnapshot,
        );
        const count = targets.filter(
          (item) =>
            item.kind === "item" && item.timelineId === snap.state.timelineId,
        ).length;
        return (
          <Button
            disabled={count === 0}
            onClick={() => void execute("duck-bg")}
            size="compact"
            title={`${t("压低背景音")} (${duckDb}dB)`}
            variant="ghost"
          >
            {count > 0 ? `${duckDb}dB (${count})` : `${duckDb}dB`}
          </Button>
        );
      },
    ),
  );

  // 5. Editor header action
  slots.inject("editor.header.actions", () =>
    slots.register(
      { id: "quick-actions-header-btn", name: "editor.header.actions" },
      () => {
        const targets = useSyncExternalStore(
          selection.subscribe,
          selection.getSnapshot,
        );
        const snap = useSyncExternalStore(
          project.subscribe,
          project.getSnapshot,
        );
        const count = targets.filter(
          (item) =>
            item.kind === "item" && item.timelineId === snap.state.timelineId,
        ).length;
        return (
          <Button
            disabled={count === 0}
            onClick={() => void execute("align-playhead")}
            size="compact"
            variant="outline"
          >
            {count > 0 ? `${t("对齐播放头")} (${count})` : t("对齐播放头")}
          </Button>
        );
      },
    ),
  );

  // 6. Workspace panel
  function QuickActionsPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    );
    const targets = useSyncExternalStore(
      selection!.subscribe,
      selection!.getSnapshot,
    );
    const note = useSyncExternalStore(subscribeStatus, () => statusMessage);
    const [dbDraft, setDbDraft] = useState(duckDb);
    const [fadeDraft, setFadeDraft] = useState(fadeFrames);

    useEffect(() => {
      setDbDraft(duckDb);
      setFadeDraft(fadeFrames);
    }, [note]);

    const timeline = snap.timelines[snap.state.timelineId];
    const items = targets
      .filter(
        (target): target is Extract<SelectionTarget, { kind: "item" }> =>
          target.kind === "item" && target.timelineId === snap.state.timelineId,
      )
      .map((target) => timeline?.items[target.itemId])
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    async function saveSettings(nextDb: number, nextFade: number) {
      const res = await remote.quickActions.savePrefs({
        duckDb: nextDb,
        fadeFrames: nextFade,
      });
      if (res.ok) {
        duckDb = res.value.duckDb;
        fadeFrames = res.value.fadeFrames;
        statusMessage = "已保存预设参数";
        emit();
      }
    }

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
        <div className="space-y-1">
          <h2 className="text-ui-body font-medium">{t("标题")}</h2>
          <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
        </div>

        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
          <div className="text-text-secondary text-ui-caption">
            {t("选中片段")}：{items.length}
          </div>
          {items.length === 0 ? (
            <div className="text-text-tertiary text-ui-caption">
              {t("无选中")}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              <Button
                onClick={() => void execute("duck-bg")}
                size="compact"
                variant="secondary"
              >
                {t("压低背景音")} ({duckDb}dB)
              </Button>
              <Button
                onClick={() => void execute("mute-toggle")}
                size="compact"
                variant="outline"
              >
                {t("切换静音")}
              </Button>
              <Button
                onClick={() => void execute("reset-volume")}
                size="compact"
                variant="outline"
              >
                {t("恢复音量")}
              </Button>
              <Button
                onClick={() => void execute("short-fades")}
                size="compact"
                variant="outline"
              >
                {t("短淡入淡出")} ({fadeFrames}f)
              </Button>
              <Button
                onClick={() => void execute("align-playhead")}
                size="compact"
              >
                {t("对齐播放头")}
              </Button>
            </div>
          )}
        </div>

        <div className="border-divider bg-surface-overlay flex flex-wrap items-center gap-3 rounded-lg border p-2.5 text-xs">
          <label className="text-text-secondary flex items-center gap-1.5">
            背景音压低
            <select
              className="border-divider-strong bg-background text-text-primary rounded-control h-7 border px-2"
              onChange={(e) => {
                const v = Number(e.target.value);
                setDbDraft(v);
                void saveSettings(v, fadeDraft);
              }}
              value={dbDraft}
            >
              {[-6, -12, -18, -24].map((v) => (
                <option key={v} value={v}>
                  {v} dB
                </option>
              ))}
            </select>
          </label>
          <label className="text-text-secondary flex items-center gap-1.5">
            淡变帧数
            <select
              className="border-divider-strong bg-background text-text-primary rounded-control h-7 border px-2"
              onChange={(e) => {
                const v = Number(e.target.value);
                setFadeDraft(v);
                void saveSettings(dbDraft, v);
              }}
              value={fadeDraft}
            >
              {[1, 2, 3, 5].map((v) => (
                <option key={v} value={v}>
                  {v} f
                </option>
              ))}
            </select>
          </label>
        </div>

        {note && (
          <div className="border-divider bg-surface-overlay text-text-secondary text-ui-caption rounded-md border p-2">
            {note}
          </div>
        )}
      </div>
    );
  }

  slots.inject("workspace.panels", () =>
    slots.register(
      {
        id: "quick-actions",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      QuickActionsPanel,
    ),
  );
}
