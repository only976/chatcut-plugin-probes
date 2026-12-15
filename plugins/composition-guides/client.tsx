import "@chatcut/plugin/remote";
import type {
  PluginClientContext,
  ViewerOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useState, useSyncExternalStore } from "react";

export const inject = ["project", "slots", "locale", "remote"];

type PresetKey = "landscape" | "vertical" | "square" | "portrait";
type Prefs = {
  enabled: boolean;
  preset: PresetKey;
  showGrid: boolean;
  showCenter: boolean;
  opacity: number;
};

const PRESETS: Record<
  PresetKey,
  {
    label: string;
    short: string;
    ratio: number;
    safe: { x: number; y: number; w: number; h: number };
  }
> = {
  landscape: {
    label: "16:9 横屏 / YouTube",
    short: "16:9",
    ratio: 16 / 9,
    safe: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 },
  },
  vertical: {
    label: "9:16 竖屏 / 抖音 Shorts",
    short: "9:16",
    ratio: 9 / 16,
    safe: { x: 0.07, y: 0.1, w: 0.86, h: 0.68 },
  },
  square: {
    label: "1:1 方形",
    short: "1:1",
    ratio: 1,
    safe: { x: 0.06, y: 0.06, w: 0.88, h: 0.88 },
  },
  portrait: {
    label: "4:5 竖版 / 小红书",
    short: "4:5",
    ratio: 4 / 5,
    safe: { x: 0.06, y: 0.07, w: 0.88, h: 0.8 },
  },
};

export function apply(ctx: PluginClientContext) {
  const { locale, remote, slots } = ctx;
  if (!slots || !locale) return;

  const zh = {
    标题: "平台安全区参考台",
    副标题: "在 Viewer 上实时查看目标平台的裁切范围、安全区和构图辅助线。",
    空标题: "在画面上显示平台安全区",
    空说明:
      "选择目标平台，Viewer 会叠加裁切范围、安全区和三分线；手动摆标题、字幕、Logo 或产品时，不再靠猜会不会被裁掉。",
    参考线已开启: "参考线已开启：切换平台或调整辅助线，Viewer 立即更新。",
    三分线: "三分线",
    中心线: "中心线",
    不透明度: "参考线不透明度",
    关闭参考线: "关闭参考线",
    安全区: "安全区",
    裁切范围: "裁切范围",
    仅预览: "参考线只用于 Viewer 预览，不会出现在导出画面里。",
    保存失败: "保存参考线设置失败",
  };
  locale.register("chatcut.composition-guides", { en: zh, zh });
  const t = locale.bind("chatcut.composition-guides");

  const listeners = new Set<() => void>();
  let prefs: Prefs = {
    enabled: false,
    preset: "vertical",
    showGrid: true,
    showCenter: true,
    opacity: 0.85,
  };
  const subscribePrefs = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  const setPrefs = (next: Prefs) => {
    prefs = next;
    for (const fn of listeners) fn();
  };

  void remote.compositionGuides.loadPrefs().then((res) => {
    if (res.ok) setPrefs(res.value.prefs);
  });

  function GuidesOverlay(props: ViewerOverlayProps) {
    const state = useSyncExternalStore(subscribePrefs, () => prefs);
    if (!state.enabled || props.width <= 0 || props.height <= 0) return null;
    const preset = PRESETS[state.preset];
    const compRatio = props.width / props.height;
    let cropW = props.width;
    let cropH = props.height;
    if (preset.ratio < compRatio) {
      cropH = props.height;
      cropW = cropH * preset.ratio;
    } else if (preset.ratio > compRatio) {
      cropW = props.width;
      cropH = cropW / preset.ratio;
    }
    const cropLeft = ((props.width - cropW) / 2 / props.width) * 100;
    const cropTop = ((props.height - cropH) / 2 / props.height) * 100;
    const cropWidth = (cropW / props.width) * 100;
    const cropHeight = (cropH / props.height) * 100;
    const cropRight = 100 - cropLeft - cropWidth;
    const cropBottom = 100 - cropTop - cropHeight;
    const safe = preset.safe;
    const dim = "rgba(0, 0, 0, 0.42)";
    const guide = "rgba(255, 255, 255, 0.75)";

    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          opacity: state.opacity,
          overflow: "hidden",
        }}
      >
        {/* Dim areas outside the target aspect crop */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            height: `${Math.max(0, cropTop)}%`,
            backgroundColor: dim,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: `${Math.max(0, cropBottom)}%`,
            backgroundColor: dim,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 0,
            top: `${cropTop}%`,
            width: `${Math.max(0, cropLeft)}%`,
            height: `${cropHeight}%`,
            backgroundColor: dim,
          }}
        />
        <div
          style={{
            position: "absolute",
            right: 0,
            top: `${cropTop}%`,
            width: `${Math.max(0, cropRight)}%`,
            height: `${cropHeight}%`,
            backgroundColor: dim,
          }}
        />

        {/* Target crop border */}
        <div
          style={{
            position: "absolute",
            left: `${cropLeft}%`,
            top: `${cropTop}%`,
            width: `${cropWidth}%`,
            height: `${cropHeight}%`,
            border: "1.5px dashed rgba(255, 255, 255, 0.9)",
            boxSizing: "border-box",
          }}
        />

        {/* Safe area inside crop */}
        <div
          style={{
            position: "absolute",
            left: `${cropLeft + (safe.x * cropWidth) / 100}%`,
            top: `${cropTop + (safe.y * cropHeight) / 100}%`,
            width: `${(safe.w * cropWidth) / 100}%`,
            height: `${(safe.h * cropHeight) / 100}%`,
            border: "1px solid rgba(16, 185, 129, 0.95)",
            boxSizing: "border-box",
          }}
        >
          <span
            style={{
              position: "absolute",
              left: 4,
              top: 4,
              padding: "1px 5px",
              borderRadius: 4,
              backgroundColor: "rgba(16, 185, 129, 0.9)",
              color: "#fff",
              fontSize: 10,
              lineHeight: "14px",
              fontWeight: 600,
            }}
          >
            {t("安全区")} · {preset.short}
          </span>
        </div>

        {state.showGrid && (
          <>
            <div
              style={{
                position: "absolute",
                left: `${cropLeft + cropWidth / 3}%`,
                top: `${cropTop}%`,
                width: 1,
                height: `${cropHeight}%`,
                backgroundColor: guide,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `${cropLeft + (cropWidth * 2) / 3}%`,
                top: `${cropTop}%`,
                width: 1,
                height: `${cropHeight}%`,
                backgroundColor: guide,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `${cropLeft}%`,
                top: `${cropTop + cropHeight / 3}%`,
                width: `${cropWidth}%`,
                height: 1,
                backgroundColor: guide,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `${cropLeft}%`,
                top: `${cropTop + (cropHeight * 2) / 3}%`,
                width: `${cropWidth}%`,
                height: 1,
                backgroundColor: guide,
              }}
            />
          </>
        )}

        {state.showCenter && (
          <>
            <div
              style={{
                position: "absolute",
                left: `${cropLeft + cropWidth / 2}%`,
                top: `${cropTop}%`,
                width: 1,
                height: `${cropHeight}%`,
                backgroundColor: "rgba(245, 158, 11, 0.6)",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `${cropLeft}%`,
                top: `${cropTop + cropHeight / 2}%`,
                width: `${cropWidth}%`,
                height: 1,
                backgroundColor: "rgba(245, 158, 11, 0.6)",
              }}
            />
          </>
        )}
      </div>
    );
  }

  function GuidesPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const state = useSyncExternalStore(subscribePrefs, () => prefs);
    const [error, setError] = useState<string | null>(null);

    async function update(next: Prefs) {
      setError(null);
      setPrefs(next);
      const res = await remote.compositionGuides.savePrefs({ prefs: next });
      if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
    }

    if (!state.enabled) {
      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 items-center justify-center overflow-y-auto p-6">
          <div className="border-divider bg-surface-overlay w-full max-w-md space-y-4 rounded-xl border p-6 text-center">
            <div className="bg-surface-elevated text-text-secondary mx-auto flex h-12 w-12 items-center justify-center rounded-full text-lg">
              ⊞
            </div>
            <div className="space-y-1.5">
              <h2 className="text-ui-title font-medium">{t("空标题")}</h2>
              <p className="text-text-secondary text-ui-caption leading-relaxed">
                {t("空说明")}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(PRESETS) as PresetKey[]).map((key) => (
                <button
                  className="border-divider bg-background hover:bg-surface-elevated rounded-lg border px-3 py-2.5 text-left text-xs transition-colors"
                  key={key}
                  onClick={() =>
                    void update({ ...state, preset: key, enabled: true })
                  }
                  type="button"
                >
                  <div className="font-medium">{PRESETS[key].label}</div>
                  <div className="text-text-tertiary mt-1 text-[10px]">
                    裁切范围 + 安全区 + 构图参考线
                  </div>
                </button>
              ))}
            </div>
            {error && (
              <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-left text-xs">
                {error}
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-ui-body font-medium">{t("标题")}</h2>
            <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
          </div>
          <Button
            onClick={() => void update({ ...state, enabled: false })}
            size="compact"
            variant="ghost"
          >
            {t("关闭参考线")}
          </Button>
        </div>

        {error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-xs">
            {error}
          </div>
        )}

        <div className="border-divider bg-surface-overlay space-y-3 rounded-lg border p-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(PRESETS) as PresetKey[]).map((key) => (
              <button
                className={
                  state.preset === key
                    ? "border-text-secondary bg-background rounded-lg border px-2.5 py-2 text-left text-xs"
                    : "border-divider text-text-secondary hover:text-text-primary rounded-lg border border-transparent px-2.5 py-2 text-left text-xs"
                }
                key={key}
                onClick={() => void update({ ...state, preset: key })}
                type="button"
              >
                {PRESETS[key].label}
              </button>
            ))}
          </div>

          <div className="border-divider flex flex-wrap items-center gap-4 border-t pt-2.5 text-xs">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                checked={state.showGrid}
                onChange={(event) =>
                  void update({ ...state, showGrid: event.target.checked })
                }
                type="checkbox"
              />
              {t("三分线")}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                checked={state.showCenter}
                onChange={(event) =>
                  void update({ ...state, showCenter: event.target.checked })
                }
                type="checkbox"
              />
              {t("中心线")}
            </label>
            <label className="text-text-secondary flex items-center gap-2">
              {t("不透明度")}
              <input
                className="w-24"
                max={100}
                min={20}
                onChange={(event) =>
                  void update({
                    ...state,
                    opacity: Number(event.target.value) / 100,
                  })
                }
                type="range"
                value={Math.round(state.opacity * 100)}
              />
            </label>
          </div>
        </div>

        <div className="border-divider bg-surface-overlay text-text-secondary rounded-lg border p-2.5 text-xs leading-relaxed">
          {t("参考线已开启")}
        </div>

        <div className="text-text-tertiary text-[11px] leading-relaxed">
          {t("仅预览")}
        </div>
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "composition-guides",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      GuidesPanel,
    ),
  );

  ctx.slots.inject("viewer.overlay", () =>
    ctx.slots.register(
      {
        id: "composition-guides-overlay",
        name: "viewer.overlay",
      },
      GuidesOverlay,
    ),
  );
}
