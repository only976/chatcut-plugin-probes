import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PluginClientContext,
  ViewerOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  DEFAULT_PLATFORM_ID,
  ICON_PATHS,
  PLATFORM_PROFILES,
  getPlatform,
  platformProfilesJson,
  type NormRect,
  type PlatformProfile,
} from "./platforms";

export const inject = [
  "project",
  "slots",
  "playback",
  "fileActions",
  "sessions",
  "locale",
  "remote",
];

type Prefs = {
  configured: boolean;
  visible: boolean;
  platform: string;
  showZones: boolean;
  showSafe: boolean;
  showGrid: boolean;
  showCenter: boolean;
  opacity: number;
};

type RiskWarning = {
  itemId: string;
  itemLabel: string;
  zoneId: string;
  zoneLabel: string;
  kind: "occlusion" | "crop";
  severity: "blocking" | "caution";
  frame: number;
  rect: { x: number; y: number; w: number; h: number };
};

function toFps(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function mapRectToComposition(
  zone: NormRect,
  crop: { x: number; y: number; w: number; h: number },
) {
  return {
    x: crop.x + zone.x * crop.w,
    y: crop.y + zone.y * crop.h,
    w: zone.w * crop.w,
    h: zone.h * crop.h,
  };
}

function cropRectForPlatform(
  compW: number,
  compH: number,
  profile: PlatformProfile,
) {
  const compRatio = compW / compH;
  let w = compW;
  let h = compH;
  if (profile.ratio < compRatio) {
    h = compH;
    w = h * profile.ratio;
  } else if (profile.ratio > compRatio) {
    w = compW;
    h = w / profile.ratio;
  }
  return { x: (compW - w) / 2, y: (compH - h) / 2, w, h };
}

function intersectArea(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
}

function itemCompositionRect(item: Record<string, unknown>): {
  x: number;
  y: number;
  w: number;
  h: number;
} | null {
  if (item.type === "captions") {
    const x = Number(item.left);
    const y = Number(item.top);
    const w = Number(item.width);
    const h = Number(item.height);
    if ([x, y, w, h].every((n) => Number.isFinite(n)) && w > 0 && h > 0) {
      return { x, y, w, h };
    }
    return null;
  }
  const transform = item.transform as
    | { left?: unknown; top?: unknown; width?: unknown; height?: unknown }
    | undefined;
  if (!transform) return null;
  const x = Number(transform.left);
  const y = Number(transform.top);
  const w = Number(transform.width);
  const h = Number(transform.height);
  if (![x, y, w, h].every((n) => Number.isFinite(n)) || w <= 0 || h <= 0) {
    return null;
  }
  return { x, y, w, h };
}

const ITEM_TYPE_LABEL: Record<string, string> = {
  captions: "字幕",
  text: "文字",
  "motion-graphic": "MG 元素",
  svg: "SVG",
};

function computeWarnings(
  snapshot: Readonly<MemoryProjectModel>,
  profile: PlatformProfile,
): RiskWarning[] {
  const timeline =
    snapshot.timelines[snapshot.state.timelineId] ??
    Object.values(snapshot.timelines)[0];
  if (!timeline) return [];
  const compW = Number(timeline.compositionWidth) || 1920;
  const compH = Number(timeline.compositionHeight) || 1080;
  const crop = cropRectForPlatform(compW, compH, profile);
  const zones = profile.zones.map((zone) => ({
    ...zone,
    compRect: mapRectToComposition(zone.rect, crop),
  }));
  const warnings: RiskWarning[] = [];
  const items = timeline.items as Record<string, Record<string, unknown>>;

  for (const item of Object.values(items)) {
    const type = String(item.type ?? "");
    if (!["captions", "text", "motion-graphic", "svg"].includes(type)) continue;
    if (item.enabled === false) continue;
    const rect = itemCompositionRect(item);
    if (!rect) continue;
    const frame = Math.max(0, Math.round(Number(item.startFrame) || 0));
    const label = `${ITEM_TYPE_LABEL[type] ?? type} ${String(item.id).slice(0, 4)}`;
    const insideCrop =
      rect.x >= crop.x - 1 &&
      rect.y >= crop.y - 1 &&
      rect.x + rect.w <= crop.x + crop.w + 1 &&
      rect.y + rect.h <= crop.y + crop.h + 1;
    if (!insideCrop) {
      warnings.push({
        itemId: String(item.id),
        itemLabel: label,
        zoneId: "crop",
        zoneLabel: `超出 ${profile.ratioLabel} 裁切范围`,
        kind: "crop",
        severity: "blocking",
        frame,
        rect,
      });
    }
    for (const zone of zones) {
      if (intersectArea(rect, zone.compRect) > 6) {
        warnings.push({
          itemId: String(item.id),
          itemLabel: label,
          zoneId: zone.id,
          zoneLabel: zone.label,
          kind: "occlusion",
          severity: zone.severity,
          frame,
          rect,
        });
      }
    }
  }
  return warnings;
}

export function apply(ctx: PluginClientContext) {
  const { fileActions, locale, playback, project, remote, sessions, slots } = ctx;
  if (!project || !slots || !playback || !fileActions || !sessions || !locale) return;

  const zh = {
    标题: "平台安全区参考台",
    副标题:
      "按发布平台查看 9:16 / 3:4 / 16:9 裁切范围、安全区与平台 UI 遮挡位置；直接预览并检查字幕/文字/MG 是否会被挡住。",
    空标题: "选择发布平台，查看安全区与遮挡位置",
    空说明:
      "不同平台的简介、评论、点赞、导航栏会盖住画面不同位置。选一个平台后，Viewer 会叠加裁切范围、安全区和遮挡区，并在悬浮小窗里随时切平台。",
    隐藏参考线: "隐藏参考线",
    显示参考线: "显示参考线",
    已隐藏提示: "参考线已隐藏：插件仍在运行，只是不在 Viewer 上叠加参考线；可随时重新显示。",
    平台: "发布平台",
    遮挡区: "平台遮挡区 & UI 图标",
    安全区: "安全区",
    三分线: "三分线",
    中心线: "中心线",
    不透明度: "不透明度",
    UI示意图例: "虚线图标是平台 UI 示意（点赞、评论、收藏、分享、导航栏、进度条等），帮助你直观看到观众刷到时画面会被哪些控件盖住。",
    平台遮挡说明: "平台 UI 遮挡位置（归一化坐标）",
    安全区说明: "保留主要人物/字幕/标题的绿色安全区。",
    碰撞检查: "当前画面碰撞检查",
    无碰撞: "当前时间线的字幕、文字和 MG 元素都在安全范围内，没有落入平台遮挡区或裁切线。",
    无法定位: "无法读取元素位置",
    导出规范: "导出平台规范 JSON",
    让AI检查: "让 AI 检查遮挡",
    发送中: "发送中…",
    规范已保存: "平台规范已保存",
    取消保存: "已取消保存",
    已发送AI: "已把当前平台的遮挡区与碰撞结果发给 AI 检查",
    发送失败: "发送失败",
    保存失败: "保存设置失败",
    仅预览: "参考线只用于 Viewer 预览，不会出现在导出画面里；平台 UI 以归一化坐标表示，实际版本可能略有调整。",
    安全: "安全区",
    遮挡: "被遮挡",
    裁切: "被裁切",
    悬浮标题: "平台遮挡预览",
    处遮挡: "处碰撞",
    无碰撞短: "无碰撞",
  };
  locale.register("chatcut.composition-guides", { en: zh, zh });
  const t = locale.bind("chatcut.composition-guides");
  const CONFIDENCE_LABEL: Record<string, string> = {
    "official-template": "官方模板实测",
    "official-guideline": "官方指南",
    "third-party": "第三方实测",
    derived: "公开资料推导",
  };

  const listeners = new Set<() => void>();
  let prefs: Prefs = {
    configured: false,
    visible: false,
    platform: DEFAULT_PLATFORM_ID,
    showZones: true,
    showSafe: true,
    showGrid: true,
    showCenter: true,
    opacity: 0.88,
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
    if (res.ok) setPrefs(res.value.prefs as Prefs);
  });

  function persistPrefs(next: Prefs) {
    setPrefs(next);
    void remote.compositionGuides.savePrefs({ prefs: next }).then((res) => {
      if (!res.ok) {
        // Best-effort error surface from the panel; overlay has no toast slot.
        console.error(t("保存失败"), res.error);
      }
    });
  }

  function GuidesOverlay(props: ViewerOverlayProps) {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const state = useSyncExternalStore(subscribePrefs, () => prefs);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);
    const profile = getPlatform(state.platform);
    const warnings = useMemo(
      () => computeWarnings(snap, profile),
      [snap, profile],
    );
    const rootRef = useRef<HTMLDivElement | null>(null);
    const widgetRef = useRef<HTMLDivElement | null>(null);
    const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(
      null,
    );

    if (!state.visible || props.width <= 0 || props.height <= 0) return null;
    const compW = props.width;
    const compH = props.height;
    const crop = cropRectForPlatform(compW, compH, profile);
    const cropLeft = (crop.x / compW) * 100;
    const cropTop = (crop.y / compH) * 100;
    const cropWidth = (crop.w / compW) * 100;
    const cropHeight = (crop.h / compH) * 100;
    const cropRight = 100 - cropLeft - cropWidth;
    const cropBottom = 100 - cropTop - cropHeight;
    // Viewer overlay is laid out in composition pixels and CSS-scaled with the
    // surface, so size overlay text/widgets relative to a 1920px-wide frame.
    const u = Math.max(0.4, compW / 1920);
    const fs = (px: number) => Math.round(px * u);
    const dim = "rgba(0, 0, 0, 0.45)";
    const guide = "rgba(255, 255, 255, 0.72)";
    const riskItems = new Map<string, { rect: RiskWarning["rect"]; label: string }>();
    for (const warning of warnings) {
      if (!riskItems.has(warning.itemId)) {
        riskItems.set(warning.itemId, {
          rect: warning.rect,
          label: warning.itemLabel,
        });
      }
    }

    function startDrag(event: React.PointerEvent) {
      if ((event.target as HTMLElement).closest("select,button")) return;
      const root = rootRef.current;
      const widget = widgetRef.current;
      if (!root || !widget) return;
      event.preventDefault();
      const rootRect = root.getBoundingClientRect();
      const widgetRect = widget.getBoundingClientRect();
      if (rootRect.width <= 0 || rootRect.height <= 0) return;
      const startX = event.clientX;
      const startY = event.clientY;
      const startLeft = widgetRect.left - rootRect.left;
      const startTop = widgetRect.top - rootRect.top;
      const maxLeft = Math.max(0, rootRect.width - widgetRect.width);
      const maxTop = Math.max(0, rootRect.height - widgetRect.height);
      const onMove = (moveEvent: PointerEvent) => {
        const left = Math.max(
          0,
          Math.min(maxLeft, startLeft + moveEvent.clientX - startX),
        );
        const top = Math.max(
          0,
          Math.min(maxTop, startTop + moveEvent.clientY - startY),
        );
        setDragPos({
          left: (left / rootRect.width) * 100,
          top: (top / rootRect.height) * 100,
        });
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp, { once: true });
    }

    return (
      <div
        ref={rootRef}
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          opacity: state.opacity,
          overflow: "hidden",
        }}
      >
        {/* Dim areas outside the target platform crop */}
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

        {/* Target platform crop border */}
        <div
          style={{
            position: "absolute",
            left: `${cropLeft}%`,
            top: `${cropTop}%`,
            width: `${cropWidth}%`,
            height: `${cropHeight}%`,
            border: `${Math.max(2, fs(1.5))}px dashed rgba(255,255,255,0.9)`,
            boxSizing: "border-box",
          }}
        />

        {/* Platform UI occlusion zones */}
        {state.showZones &&
          profile.zones.map((zone) => {
            const rect = mapRectToComposition(zone.rect, crop);
            return (
              <div
                key={zone.id}
                style={{
                  position: "absolute",
                  left: `${(rect.x / compW) * 100}%`,
                  top: `${(rect.y / compH) * 100}%`,
                  width: `${(rect.w / compW) * 100}%`,
                  height: `${(rect.h / compH) * 100}%`,
                  backgroundColor:
                    zone.severity === "blocking"
                      ? "rgba(239, 68, 68, 0.24)"
                      : "rgba(245, 158, 11, 0.2)",
                  border:
                    zone.severity === "blocking"
                      ? `${Math.max(1, fs(1.5))}px dashed rgba(248, 113, 113, 0.9)`
                      : `${Math.max(1, fs(1.5))}px dashed rgba(251, 191, 36, 0.85)`,
                  boxSizing: "border-box",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    left: fs(4),
                    top: fs(4),
                    maxWidth: `calc(100% - ${fs(8)}px)`,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    padding: `${fs(3)}px ${fs(8)}px`,
                    borderRadius: fs(6),
                    backgroundColor: "rgba(15, 23, 42, 0.88)",
                    color: "#fecaca",
                    fontSize: fs(30),
                    lineHeight: `${fs(38)}px`,
                    fontWeight: 700,
                  }}
                >
                  {zone.label}
                </span>
              </div>
            );
          })}

        {/* Safe zone */}
        {state.showSafe && (
          <div
            style={{
              position: "absolute",
              left: `${((crop.x + profile.safeZone.x * crop.w) / compW) * 100}%`,
              top: `${((crop.y + profile.safeZone.y * crop.h) / compH) * 100}%`,
              width: `${((profile.safeZone.w * crop.w) / compW) * 100}%`,
              height: `${((profile.safeZone.h * crop.h) / compH) * 100}%`,
              border: `${Math.max(2, fs(1.8))}px solid rgba(16, 185, 129, 0.95)`,
              boxSizing: "border-box",
            }}
          >
            <span
              style={{
                position: "absolute",
                left: fs(4),
                top: fs(4),
                padding: `${fs(3)}px ${fs(8)}px`,
                borderRadius: fs(6),
                backgroundColor: "rgba(16, 185, 129, 0.92)",
                color: "#fff",
                fontSize: fs(30),
                lineHeight: `${fs(38)}px`,
                fontWeight: 700,
              }}
            >
              {t("安全区")} · {profile.ratioLabel}
            </span>
          </div>
        )}

        {state.showGrid && (
          <>
            <div
              style={{
                position: "absolute",
                left: `${cropLeft + cropWidth / 3}%`,
                top: `${cropTop}%`,
                width: Math.max(1, fs(1.5)),
                height: `${cropHeight}%`,
                backgroundColor: guide,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `${cropLeft + (cropWidth * 2) / 3}%`,
                top: `${cropTop}%`,
                width: Math.max(1, fs(1.5)),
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
                height: Math.max(1, fs(1.5)),
                backgroundColor: guide,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `${cropLeft}%`,
                top: `${cropTop + (cropHeight * 2) / 3}%`,
                width: `${cropWidth}%`,
                height: Math.max(1, fs(1.5)),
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
                width: Math.max(1, fs(1.5)),
                height: `${cropHeight}%`,
                backgroundColor: "rgba(245, 158, 11, 0.55)",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `${cropLeft}%`,
                top: `${cropTop + cropHeight / 2}%`,
                width: `${cropWidth}%`,
                height: Math.max(1, fs(1.5)),
                backgroundColor: "rgba(245, 158, 11, 0.55)",
              }}
            />
          </>
        )}

        {/* Dashed platform UI mock: like/comment/share/nav/controls so creators
            can immediately picture what viewers see on this platform. */}
        {state.showZones &&
          profile.uiElements.map((element) => {
            if (element.kind === "icon") {
              const centerX = crop.x + element.x * crop.w;
              const centerY = crop.y + element.y * crop.h;
              const widthPct = ((element.size * crop.w) / compW) * 100;
              return (
                <div
                  key={element.id}
                  style={{
                    position: "absolute",
                    left: `${(centerX / compW) * 100}%`,
                    top: `${(centerY / compH) * 100}%`,
                    width: `${widthPct}%`,
                    aspectRatio: "1 / 1",
                    transform: "translate(-50%, -50%)",
                    color: "rgba(255,255,255,0.96)",
                    filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.75))",
                  }}
                >
                  <svg
                    fill="none"
                    height="100%"
                    stroke="currentColor"
                    strokeDasharray="3 2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                    viewBox="0 0 24 24"
                    width="100%"
                  >
                    <path d={ICON_PATHS[element.icon]} />
                  </svg>
                  {element.label && (
                    <span
                      style={{
                        position: "absolute",
                        left: "50%",
                        top: "100%",
                        transform: "translateX(-50%)",
                        marginTop: fs(2),
                        padding: `${fs(2)}px ${fs(8)}px`,
                        borderRadius: fs(6),
                        backgroundColor: "rgba(15, 23, 42, 0.82)",
                        color: "#f8fafc",
                        fontSize: fs(28),
                        lineHeight: `${fs(34)}px`,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        textShadow: "0 1px 2px rgba(0,0,0,0.8)",
                      }}
                    >
                      {element.label}
                    </span>
                  )}
                </div>
              );
            }
            const left = crop.x + element.x * crop.w - (element.w * crop.w) / 2;
            const top = crop.y + element.y * crop.h - (element.h * crop.h) / 2;
            return (
              <div
                key={element.id}
                style={{
                  position: "absolute",
                  left: `${(left / compW) * 100}%`,
                  top: `${(top / compH) * 100}%`,
                  width: `${((element.w * crop.w) / compW) * 100}%`,
                  height: `${((element.h * crop.h) / compH) * 100}%`,
                  border: `${Math.max(1, fs(1.5))}px dashed rgba(255,255,255,0.75)`,
                  borderRadius: 999,
                  backgroundColor: "rgba(15, 23, 42, 0.38)",
                  color: "#f8fafc",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxSizing: "border-box",
                  padding: `0 ${fs(8)}px`,
                  overflow: "hidden",
                  whiteSpace: "nowrap",
                  textOverflow: "ellipsis",
                  fontSize: fs(30),
                  fontWeight: 600,
                  lineHeight: 1.1,
                  textShadow: "0 1px 2px rgba(0,0,0,0.8)",
                }}
              >
                {element.label}
              </div>
            );
          })}

        {/* Highlight text/caption/MG items that collide with zones or crop */}
        {[...riskItems.entries()].map(([itemId, risk]) => (
          <div
            key={`risk-${itemId}`}
            style={{
              position: "absolute",
              left: `${(risk.rect.x / compW) * 100}%`,
              top: `${(risk.rect.y / compH) * 100}%`,
              width: `${(risk.rect.w / compW) * 100}%`,
              height: `${(risk.rect.h / compH) * 100}%`,
              border: `${Math.max(2, fs(2.5))}px solid rgba(239, 68, 68, 0.95)`,
              boxSizing: "border-box",
              borderRadius: fs(5),
            }}
          />
        ))}

        {/* IDM-like floating widget on the preview surface */}
        <div
          ref={widgetRef}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          style={{
            position: "absolute",
            ...(dragPos
              ? { left: `${dragPos.left}%`, top: `${dragPos.top}%` }
              : { right: fs(24), top: fs(24) }),
            pointerEvents: "auto",
            display: "flex",
            flexDirection: "column",
            gap: fs(14),
            width: fs(760),
            maxWidth: fs(980),
            padding: `${fs(18)}px ${fs(22)}px`,
            borderRadius: fs(20),
            backgroundColor: "rgba(15, 23, 42, 0.95)",
            border: `${Math.max(1, fs(1.5))}px solid rgba(148, 163, 184, 0.55)`,
            boxShadow: "0 10px 28px rgba(0,0,0,0.5)",
            color: "#f8fafc",
            fontSize: fs(28),
            lineHeight: 1.45,
            cursor: "default",
            userSelect: "none",
          }}
        >
          <div
            onPointerDown={startDrag}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              cursor: "grab",
            }}
          >
            <span style={{ opacity: 0.65, letterSpacing: -1, fontSize: fs(34) }}>⋮⋮</span>
            <span style={{ fontWeight: 700, fontSize: fs(34) }}>{t("悬浮标题")}</span>
            <span
              style={{
                marginLeft: "auto",
                padding: `${fs(4)}px ${fs(10)}px`,
                borderRadius: 999,
                backgroundColor:
                  warnings.length > 0
                    ? "rgba(239, 68, 68, 0.34)"
                    : "rgba(16, 185, 129, 0.3)",
                color: warnings.length > 0 ? "#fecaca" : "#a7f3d0",
                fontSize: fs(26),
                fontWeight: 600,
                whiteSpace: "nowrap",
              }}
            >
              {warnings.length > 0
                ? `⚠ ${warnings.length} ${t("处遮挡")}`
                : `✓ ${t("无碰撞短")}`}
            </span>
            <button
              aria-label={t("隐藏参考线")}
              title={`${t("隐藏参考线")}（插件仍在运行）`}
              onClick={() =>
                persistPrefs({ ...state, visible: false })
              }
              style={{
                border: `${Math.max(1, fs(1.2))}px solid rgba(148,163,184,0.45)`,
                borderRadius: fs(10),
                background: "rgba(30,41,59,0.85)",
                color: "#e2e8f0",
                cursor: "pointer",
                fontSize: fs(26),
                lineHeight: `${fs(34)}px`,
                padding: `${fs(3)}px ${fs(12)}px`,
              }}
              type="button"
            >
              − {t("隐藏参考线").replace("参考线", "")}
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: fs(10) }}>
            <select
              aria-label={t("平台")}
              value={state.platform}
              onChange={(event) =>
                persistPrefs({ ...state, platform: event.target.value })
              }
              style={{
                flex: 1,
                minWidth: 0,
                height: fs(64),
                borderRadius: fs(12),
                border: `${Math.max(1, fs(1.3))}px solid rgba(148, 163, 184, 0.55)`,
                backgroundColor: "rgba(30, 41, 59, 0.98)",
                color: "#f8fafc",
                fontSize: fs(30),
                padding: `0 ${fs(14)}px`,
              }}
            >
              {PLATFORM_PROFILES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.ratioLabel}
                </option>
              ))}
            </select>
            <span
              style={{
                padding: `${fs(5)}px ${fs(12)}px`,
                borderRadius: fs(12),
                backgroundColor: "rgba(255,255,255,0.14)",
                fontWeight: 700,
                fontSize: fs(30),
                whiteSpace: "nowrap",
              }}
            >
              {profile.ratioLabel}
            </span>
          </div>
          <div style={{ opacity: 0.86, fontSize: fs(26), lineHeight: 1.45 }}>
            {profile.summary}
          </div>
        </div>
      </div>
    );
  }

  function GuidesPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const state = useSyncExternalStore(subscribePrefs, () => prefs);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);
    const sessionsSnap = useSyncExternalStore(
      sessions!.list.subscribe,
      sessions!.list.getSnapshot,
    );
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [aiBusy, setAiBusy] = useState(false);
    const [saving, setSaving] = useState(false);

    const profile = getPlatform(state.platform);
    const fps = toFps(snap.frameRate);
    const warnings = useMemo(
      () => computeWarnings(snap, profile),
      [snap, profile],
    );

    async function update(next: Prefs) {
      setError(null);
      setPrefs(next);
      const res = await remote.compositionGuides.savePrefs({ prefs: next });
      if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
    }

    async function exportProfile() {
      if (saving) return;
      setSaving(true);
      setError(null);
      try {
        const saved = await fileActions!.save(
          {
            name: `${profile.id}-platform-guide.json`,
            mediaType: "application/json",
            read: async () =>
              new Blob([platformProfilesJson()], {
                type: "application/json",
              }),
          },
          "saveAs",
        );
        if (saved.status === "saved") setNote(`${t("规范已保存")}: ${saved.path}`);
        else if (saved.status === "cancelled") setNote(t("取消保存"));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setSaving(false);
      }
    }

    async function askAi() {
      if (aiBusy) return;
      setAiBusy(true);
      setError(null);
      setNote(null);
      try {
        const chats = sessionsSnap.chats;
        const chatId = chats[0]?.chatId ?? (await sessions!.create());
        const promptLines = [
          `请检查当前时间线在「${profile.name}（${profile.ratioLabel}）」发布时的遮挡风险，并给出/执行调整建议。`,
          `目标平台：${profile.name}（${profile.ratioLabel}）——${profile.summary}`,
          `安全区（目标平台画面 0..1 归一化坐标）：${JSON.stringify(profile.safeZone)}`,
          `平台 UI 遮挡区（归一化坐标）：${JSON.stringify(profile.zones.map((z) => ({ id: z.id, label: z.label, severity: z.severity, rect: z.rect })))}`,
          warnings.length > 0
            ? `插件当前检测到的碰撞：${warnings.map((w) => `${w.itemLabel} ${w.kind === "crop" ? "超出裁切范围" : `与「${w.zoneLabel}」重叠`}`).join("；")}`
            : "插件当前未检测到字幕/文字/MG 元素与遮挡区/裁切区碰撞，请人工复核主体是否在安全区内。",
          "请只调整落入裁切区或遮挡区的字幕/文字/MG 元素，尽量保留原构图与文字内容。",
        ];
        await sessions!.using(
          chatId,
          { source: "chatcut.composition-guides" },
          async (reference) => {
            const result = await reference.binding.session.prompt(
              [{ type: "text", text: promptLines.join("\n") }],
              "queue",
            );
            if (!result.ok) throw result.error;
          },
        );
        setNote(t("已发送AI"));
      } catch (err) {
        setError(
          `${t("发送失败")}: ${err instanceof Error ? err.message : String(err)}`,
        );
      } finally {
        setAiBusy(false);
      }
    }

    if (!state.configured) {
      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 items-center justify-center overflow-y-auto p-5">
          <div className="border-divider bg-surface-overlay w-full max-w-xl space-y-4 rounded-xl border p-5">
            <div className="space-y-1 text-center">
              <div className="bg-surface-elevated text-text-secondary mx-auto flex h-11 w-11 items-center justify-center rounded-full text-lg">
                ▣
              </div>
              <h2 className="text-ui-title mt-2 font-medium">{t("空标题")}</h2>
              <p className="text-text-secondary text-ui-caption leading-relaxed">
                {t("空说明")}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PLATFORM_PROFILES.map((item) => (
                <button
                  className="border-divider bg-background hover:bg-surface-elevated rounded-lg border px-3 py-2.5 text-left text-xs transition-colors"
                  key={item.id}
                  onClick={() =>
                    void update({
                      ...state,
                      platform: item.id,
                      configured: true,
                      visible: true,
                    })
                  }
                  type="button"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{item.name}</span>
                    <span className="text-text-tertiary text-[10px] tabular-nums">
                      {item.ratioLabel}
                    </span>
                  </div>
                  <div className="text-text-tertiary mt-1 line-clamp-2 text-[10px] leading-relaxed">
                    {item.summary}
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
      <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-ui-body font-medium">{t("标题")}</h2>
            <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
          </div>
          <Button
            onClick={() => void update({ ...state, visible: !state.visible })}
            size="compact"
            variant={state.visible ? "ghost" : "default"}
          >
            {state.visible ? t("隐藏参考线") : t("显示参考线")}
          </Button>
        </div>

        {(error || note) && (
          <div
            className={
              error
                ? "border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-xs"
                : "border-divider bg-surface-overlay text-text-secondary rounded-md border px-2.5 py-1.5 text-xs"
            }
          >
            {error ?? note}
          </div>
        )}

        {!state.visible && (
          <div className="border-divider bg-surface-overlay text-text-secondary rounded-md border px-2.5 py-2 text-[11px] leading-relaxed">
            {t("已隐藏提示")}
          </div>
        )}

        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
          <div className="text-text-tertiary text-[11px] font-medium uppercase tracking-wide">
            {t("平台")}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {PLATFORM_PROFILES.map((item) => (
              <button
                className={
                  state.platform === item.id
                    ? "border-text-secondary bg-background rounded-md border px-2.5 py-1.5 text-left text-xs"
                    : "border-divider text-text-secondary hover:text-text-primary rounded-md border border-transparent px-2.5 py-1.5 text-left text-xs"
                }
                key={item.id}
                onClick={() => void update({ ...state, platform: item.id })}
                type="button"
              >
                <span className="font-medium">{item.name}</span>
                <span className="text-text-tertiary ml-1.5 text-[10px] tabular-nums">
                  {item.ratioLabel}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium">
              {profile.name} · {profile.ratioLabel} · {profile.referenceFrame}
            </span>
            <span className="text-text-tertiary rounded bg-surface-elevated px-1.5 py-0.5 text-[10px]">
              {CONFIDENCE_LABEL[profile.dataConfidence] ?? profile.dataConfidence}
            </span>
            <span className="text-text-tertiary text-[11px]">
              {profile.summary}
            </span>
          </div>
          <div className="text-text-tertiary text-[11px] leading-relaxed">
            数据口径：{profile.dataSource}
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-divider pt-2 text-xs">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                checked={state.showZones}
                onChange={(event) =>
                  void update({ ...state, showZones: event.target.checked })
                }
                type="checkbox"
              />
              {t("遮挡区")}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                checked={state.showSafe}
                onChange={(event) =>
                  void update({ ...state, showSafe: event.target.checked })
                }
                type="checkbox"
              />
              {t("安全区")}
            </label>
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
                className="w-20"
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

        <div className="border-divider bg-surface-overlay text-text-tertiary rounded-lg border p-2.5 text-[11px] leading-relaxed">
          {t("UI示意图例")}
        </div>

        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
          <div className="text-text-tertiary text-[11px] font-medium uppercase tracking-wide">
            {t("平台遮挡说明")}
          </div>
          <div className="space-y-1.5">
            {profile.zones.map((zone) => (
              <div className="flex items-start gap-2 text-xs" key={zone.id}>
                <span
                  className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      zone.severity === "blocking" ? "#ef4444" : "#f59e0b",
                  }}
                />
                <div>
                  <div className="font-medium">{zone.label}</div>
                  <div className="text-text-tertiary text-[11px] leading-relaxed">
                    {zone.description}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="text-text-tertiary border-t border-divider pt-2 text-[11px] leading-relaxed">
            {t("安全区说明")}
          </div>
        </div>

        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium">{t("碰撞检查")}</span>
            <span
              className={
                warnings.length > 0
                  ? "text-destructive text-[11px] font-medium tabular-nums"
                  : "text-success text-[11px] font-medium"
              }
            >
              {warnings.length > 0
                ? `${warnings.length} ${t("处遮挡")}`
                : t("无碰撞短")}
            </span>
          </div>
          {warnings.length === 0 ? (
            <div className="text-text-tertiary text-[11px] leading-relaxed">
              {t("无碰撞")}
            </div>
          ) : (
            <div className="space-y-1">
              {warnings.slice(0, 12).map((warning, idx) => (
                <button
                  className="border-divider bg-background hover:bg-surface-elevated flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-[11px]"
                  key={`${warning.itemId}-${warning.zoneId}-${idx}`}
                  onClick={() =>
                    void playbackForFrame(warning.frame)
                  }
                  type="button"
                >
                  <span className="truncate">
                    {warning.itemLabel}{" "}
                    <span
                      className={
                        warning.kind === "crop"
                          ? "text-destructive"
                          : warning.severity === "blocking"
                            ? "text-destructive"
                            : "text-amber-500"
                      }
                    >
                      {warning.kind === "crop"
                        ? `超出 ${profile.ratioLabel} 裁切范围`
                        : `与「${warning.zoneLabel}」重叠`}
                    </span>
                  </span>
                  <span className="text-text-tertiary shrink-0 font-mono tabular-nums">
                    {formatTime(warning.frame, fps)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            disabled={saving}
            onClick={() => void exportProfile()}
            size="compact"
            variant="outline"
          >
            {t("导出规范")}
          </Button>
          <Button
            disabled={aiBusy}
            onClick={() => void askAi()}
            size="compact"
            variant="secondary"
          >
            {aiBusy ? t("发送中") : t("让AI检查")}
          </Button>
        </div>

        <div className="text-text-tertiary text-[11px] leading-relaxed">
          {t("仅预览")}
        </div>
      </div>
    );

    async function playbackForFrame(frame: number) {
      try {
        await playback!.editor.seek(frame);
      } catch {
        // playback may be unavailable while switching projects
      }
    }
  }

  function formatTime(frame: number, fps: number): string {
    const totalSec = Math.max(0, frame / fps);
    const m = Math.floor(totalSec / 60);
    const s = Math.floor(totalSec % 60);
    const f = Math.floor(frame % Math.round(fps));
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(f).padStart(2, "0")}`;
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
