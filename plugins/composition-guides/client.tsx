import "@chatcut/plugin/remote";
import type {
  MemoryProjectModel,
  PlayerController,
  PluginClientContext,
  ViewerOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CATALOGS } from "./i18n";
import {
  computePlaybackLayout,
  DEFAULT_COMPARE_DEVICES,
  DEFAULT_COMPARE_PLATFORMS,
  DEFAULT_DEVICE_ID,
  DEFAULT_PLATFORM_ID,
  DEVICE_PROFILES,
  FEED_MOCKUPS,
  getAdjustedPlatformProfile,
  hasMockPreviewContent,
  ICON_PATHS,
  MOCK_PREVIEW_PRESETS,
  NO_OCCLUSION_ID,
  PLATFORM_PROFILES,
  resolveDeviceProfile,
  resolveFeedMockupForPlatform,
  resolvePlatformProfile,
  resolveUiElementDisplay,
  UNIVERSAL_VERTICAL_ID,
  type DeviceProfile,
  type MockPreviewContent,
  type NormRect,
  type PlatformProfile,
  type PlaybackLayout,
} from "./platforms";

export const inject = [
  "project",
  "slots",
  "playback",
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
  expandedCaption: boolean;
  commerceCart: boolean;
  adMode: boolean;
  mockAuthor: string;
  mockCaption: string;
  mockBio: string;
  mockAvatarUrl: string;
  device: string;
  comparePlatforms: string[];
  compareDevices: string[];
};

function normalizeIdList(
  raw: unknown,
  allowed: readonly string[],
  fallback: readonly string[],
): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const allowedSet = new Set(allowed);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !allowedSet.has(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out.length > 0 ? out : [...fallback];
}

const COMPARE_PLATFORM_IDS = PLATFORM_PROFILES.map((p) => p.id);
const COMPARE_DEVICE_IDS = DEVICE_PROFILES.map((d) => d.id);

function extractMockContent(state: Prefs): MockPreviewContent {
  return {
    author: state.mockAuthor ?? "",
    caption: state.mockCaption ?? "",
    bio: state.mockBio ?? "",
    avatarUrl: state.mockAvatarUrl ?? "",
  };
}

function resizeAvatarFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    return Promise.reject(new Error("请选择图片文件（PNG / JPG / WebP 等）"));
  }
  const url = URL.createObjectURL(file);
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 96;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx2d = canvas.getContext("2d");
        if (!ctx2d) {
          reject(new Error("浏览器不支持头像缩放"));
          return;
        }
        const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
        const sx = Math.max(0, ((img.naturalWidth || img.width) - side) / 2);
        const sy = Math.max(0, ((img.naturalHeight || img.height) - side) / 2);
        ctx2d.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("头像图片读取失败，请换一张重试"));
    };
    img.src = url;
  });
}

type RiskWarning = {
  itemId: string;
  itemLabel: string;
  zoneId: string;
  zoneLabel: string;
  kind: "occlusion" | "safe-zone";
  severity: "blocking" | "caution";
  frame: number;
  rect: { x: number; y: number; w: number; h: number };
};

function toFps(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function formatRatio(w: number, h: number): string {
  const g = gcdInt(w, h);
  const rw = Math.round(w / g);
  const rh = Math.round(h / g);
  if (rw <= 40 && rh <= 40) return `${rw}:${rh}`;
  return `${(w / h).toFixed(2)}:1`;
}

function useElementVisible(ref: { current: HTMLElement | null }): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const read = () => {
      const el = ref.current;
      let next = false;
      if (el && el.isConnected) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const style = window.getComputedStyle(el);
          next =
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            Number(style.opacity) !== 0;
        }
      }
      setVisible((prev) => (prev === next ? prev : next));
    };
    read();
    const timer = window.setInterval(read, 120);
    window.addEventListener("resize", read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", read);
    };
  }, [ref]);
  return visible;
}

function useElementSize(ref: { current: HTMLElement | null }): {
  width: number;
  height: number;
} {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      setSize((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height },
      );
    };
    read();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", read);
      return () => window.removeEventListener("resize", read);
    }
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

function useOverlayCssScale(
  ref: { current: HTMLElement | null },
  compW: number,
): number {
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const read = () => {
      const el = ref.current;
      if (!el || !el.isConnected || compW <= 0) return;
      const rect = el.getBoundingClientRect();
      const next = rect.width / compW;
      if (Number.isFinite(next) && next > 0) {
        setScale((prev) => (Math.abs(prev - next) > 0.002 ? next : prev));
      }
    };
    read();
    const timer = window.setInterval(read, 200);
    window.addEventListener("resize", read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", read);
    };
  }, [ref, compW]);
  return scale;
}

/** Map a viewport-normalized rect into source composition pixels, clipped to video content. */
function mapViewportRectToComp(
  rect: NormRect,
  layout: PlaybackLayout,
  compW: number,
  compH: number,
): { x: number; y: number; w: number; h: number } | null {
  const vx = rect.x * layout.viewportW;
  const vy = rect.y * layout.viewportH;
  const vw = rect.w * layout.viewportW;
  const vh = rect.h * layout.viewportH;
  const ix = Math.max(vx, layout.video.x);
  const iy = Math.max(vy, layout.video.y);
  const ir = Math.min(vx + vw, layout.video.x + layout.video.w);
  const ib = Math.min(vy + vh, layout.video.y + layout.video.h);
  if (ir - ix <= 1e-5 || ib - iy <= 1e-5) return null;
  const sx = compW / layout.video.w;
  const sy = compH / layout.video.h;
  return {
    x: (ix - layout.video.x) * sx,
    y: (iy - layout.video.y) * sy,
    w: (ir - ix) * sx,
    h: (ib - iy) * sy,
  };
}

function playbackSummary(
  layout: PlaybackLayout,
  compW: number,
  compH: number,
  profile: PlatformProfile,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const source = formatRatio(compW, compH);
  const platformName =
    profile.id === NO_OCCLUSION_ID ? t("无遮挡") : t(`platform.${profile.id}.name`);
  const ratioLabel =
    profile.id === NO_OCCLUSION_ID ? t("原始画幅") : profile.ratioLabel;
  if (layout.kind === "none") {
    return t("summary.none", { source, platform: platformName, ratio: ratioLabel });
  }
  if (layout.kind === "crop-x") {
    return t("summary.crop-x", {
      source,
      platform: platformName,
      ratio: ratioLabel,
      pct: ((1 - layout.crop.left - layout.crop.right) * 100).toFixed(1),
      crop: (layout.crop.left * 100).toFixed(1),
    });
  }
  if (layout.kind === "crop-y") {
    return t("summary.crop-y", {
      source,
      platform: platformName,
      ratio: ratioLabel,
      pct: ((1 - layout.crop.top - layout.crop.bottom) * 100).toFixed(1),
      crop: (layout.crop.top * 100).toFixed(1),
    });
  }
  if (layout.kind === "letterbox") {
    return t("summary.letterbox", {
      source,
      platform: platformName,
      ratio: ratioLabel,
      pct: (layout.video.h * 100).toFixed(1),
      bar: (layout.letterbox.top * 100).toFixed(1),
    });
  }
  return t("summary.pillarbox", {
    source,
    platform: platformName,
    ratio: ratioLabel,
    pct: ((layout.video.w / layout.viewportW) * 100).toFixed(1),
    bar: (layout.letterbox.left * 100).toFixed(1),
  });
}

function intersectArea(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
}

type ItemRect = { x: number; y: number; w: number; h: number };

type KeyItemInfo = {
  id: string;
  type: string;
  label: string;
  text: string;
  startFrame: number;
  durationFrames: number;
  rect: ItemRect;
  fullCanvas: boolean;
};

function rotatedBounds(rect: ItemRect, rotationDeg: number): ItemRect {
  if (!Number.isFinite(rotationDeg) || Math.abs(rotationDeg % 360) < 1e-3) {
    return rect;
  }
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const w = rect.w * cos + rect.h * sin;
  const h = rect.w * sin + rect.h * cos;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

function itemCompositionRect(item: Record<string, unknown>): ItemRect | null {
  if (item.type === "captions") {
    const x = Number(item.left);
    const y = Number(item.top);
    const w = Number(item.width);
    const h = Number(item.height);
    if ([x, y, w, h].every((n) => Number.isFinite(n)) && w > 0 && h > 0) {
      return rotatedBounds({ x, y, w, h }, Number(item.rotation) || 0);
    }
    return null;
  }
  const transform = item.transform as
    | {
        left?: unknown;
        top?: unknown;
        width?: unknown;
        height?: unknown;
        rotation?: unknown;
      }
    | undefined;
  if (!transform) return null;
  const x = Number(transform.left);
  const y = Number(transform.top);
  const w = Number(transform.width);
  const h = Number(transform.height);
  if (![x, y, w, h].every((n) => Number.isFinite(n)) || w <= 0 || h <= 0) {
    return null;
  }
  return rotatedBounds({ x, y, w, h }, Number(transform.rotation) || 0);
}

const ITEM_TYPE_LABEL: Record<string, string> = {
  captions: "字幕",
  text: "文字",
  "motion-graphic": "MG 元素",
  svg: "SVG",
};

function itemTextSnippet(item: Record<string, unknown>): string {
  if (typeof item.text === "string" && item.text.trim()) {
    return item.text.trim().replace(/\s+/g, " ").slice(0, 36);
  }
  const parts: string[] = [];
  const tracks = item.captionTracks;
  if (Array.isArray(tracks)) {
    for (const track of tracks) {
      const cards = (track as { cards?: unknown } | null)?.cards;
      if (!Array.isArray(cards)) continue;
      for (const card of cards) {
        const tokens = (card as { tokens?: unknown } | null)?.tokens;
        if (!Array.isArray(tokens)) continue;
        for (const token of tokens) {
          const text = (token as { text?: unknown } | null)?.text;
          if (typeof text === "string" && text.trim()) parts.push(text.trim());
          if (parts.join(" ").length >= 36) break;
        }
        if (parts.join(" ").length >= 36) break;
      }
      if (parts.join(" ").length >= 36) break;
    }
  }
  return parts.join(" ").replace(/\s+/g, " ").slice(0, 36);
}

function isFullCanvasLayer(
  type: string,
  rect: ItemRect,
  compW: number,
  compH: number,
): boolean {
  // HTML MG cards commonly render on a full-size composition canvas while
  // drawing actual text/graphics in a small sub-region. Treating the outer
  // rect as visible content produces false collisions against every edge zone.
  return (
    type === "motion-graphic" &&
    rect.w >= compW * 0.85 &&
    rect.h >= compH * 0.85
  );
}

function collectKeyItems(
  snapshot: Readonly<MemoryProjectModel>,
): KeyItemInfo[] {
  const timeline =
    snapshot.timelines[snapshot.state.timelineId] ??
    Object.values(snapshot.timelines)[0];
  if (!timeline) return [];
  const compW = Number(timeline.compositionWidth) || 1920;
  const compH = Number(timeline.compositionHeight) || 1080;
  const items = timeline.items as Record<string, Record<string, unknown>>;
  const result: KeyItemInfo[] = [];
  for (const item of Object.values(items)) {
    const type = String(item.type ?? "");
    if (!["captions", "text", "motion-graphic", "svg"].includes(type)) continue;
    if (item.enabled === false) continue;
    const rect = itemCompositionRect(item);
    if (!rect) continue;
    const text = itemTextSnippet(item);
    const id = String(item.id);
    const base = ITEM_TYPE_LABEL[type] ?? type;
    result.push({
      id,
      type,
      label: `${base} ${id.slice(0, 4)}${text ? `「${text}」` : ""}`,
      text,
      startFrame: Math.max(0, Math.round(Number(item.startFrame) || 0)),
      durationFrames: Math.max(
        0,
        Math.round(Number(item.durationFrames) || 0),
      ),
      rect,
      fullCanvas: isFullCanvasLayer(type, rect, compW, compH),
    });
  }
  return result;
}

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
  const layout = computePlaybackLayout(compW, compH, profile);
  const zones = [
    ...profile.zones
      .map((zone) => ({
        ...zone,
        compRect: mapViewportRectToComp(zone.rect, layout, compW, compH),
      }))
      .filter(
        (
          zone,
        ): zone is typeof zone & {
          compRect: { x: number; y: number; w: number; h: number };
        } => Boolean(zone.compRect),
      ),
    ...(layout.crop.left > 1e-4
      ? [
          {
            id: "device-crop-left",
            label: "设备左侧裁切区",
            description: "窄长屏 cover 适配裁切左侧画面。",
            severity: "blocking" as const,
            rect: { x: 0, y: 0, w: layout.crop.left, h: 1 },
            compRect: { x: 0, y: 0, w: layout.crop.left * compW, h: compH },
          },
          {
            id: "device-crop-right",
            label: "设备右侧裁切区",
            description: "窄长屏 cover 适配裁切右侧画面。",
            severity: "blocking" as const,
            rect: { x: 1 - layout.crop.right, y: 0, w: layout.crop.right, h: 1 },
            compRect: {
              x: (1 - layout.crop.right) * compW,
              y: 0,
              w: layout.crop.right * compW,
              h: compH,
            },
          },
        ]
      : []),
    ...(layout.crop.top > 1e-4
      ? [
          {
            id: "device-crop-top",
            label: "设备顶部裁切区",
            description: "设备 cover 适配裁切顶部画面。",
            severity: "blocking" as const,
            rect: { x: 0, y: 0, w: 1, h: layout.crop.top },
            compRect: { x: 0, y: 0, w: compW, h: layout.crop.top * compH },
          },
          {
            id: "device-crop-bottom",
            label: "设备底部裁切区",
            description: "设备 cover 适配裁切底部画面。",
            severity: "blocking" as const,
            rect: { x: 0, y: 1 - layout.crop.bottom, w: 1, h: layout.crop.bottom },
            compRect: {
              x: 0,
              y: (1 - layout.crop.bottom) * compH,
              w: compW,
              h: layout.crop.bottom * compH,
            },
          },
        ]
      : []),
  ];
  const safeCompRect =
    profile.id === NO_OCCLUSION_ID
      ? null
      : mapViewportRectToComp(profile.safeZone, layout, compW, compH);
  const warnings: RiskWarning[] = [];

  for (const item of collectKeyItems(snapshot)) {
    if (item.fullCanvas) continue;
    let occluded = false;
    for (const zone of zones) {
      if (intersectArea(item.rect, zone.compRect) > 6) {
        occluded = true;
        warnings.push({
          itemId: item.id,
          itemLabel: item.label,
          zoneId: zone.id,
          zoneLabel: zone.label,
          kind: "occlusion",
          severity: zone.severity,
          frame: item.startFrame,
          rect: item.rect,
        });
      }
    }
    if (!occluded && safeCompRect) {
      const area = item.rect.w * item.rect.h;
      if (area > 0) {
        const inside = intersectArea(item.rect, safeCompRect);
        const outsideRatio = 1 - inside / area;
        if (outsideRatio > 0.08) {
          warnings.push({
            itemId: item.id,
            itemLabel: item.label,
            zoneId: "safe-zone",
            zoneLabel: "安全区",
            kind: "safe-zone",
            severity: outsideRatio > 0.35 ? "blocking" : "caution",
            frame: item.startFrame,
            rect: item.rect,
          });
        }
      }
    }
  }
  return warnings;
}

export function apply(ctx: PluginClientContext) {
  const { locale, playback, project, remote, sessions, slots } = ctx;
  if (!project || !slots || !playback || !sessions || !locale) return;

  locale.register("chatcut.composition-guides", CATALOGS);
  const t = locale.bind("chatcut.composition-guides");
  const Player = playback.Player;
  const getPlatformOptions = () => [
    { id: NO_OCCLUSION_ID, name: t("无遮挡"), ratioLabel: t("原始画幅") },
    ...PLATFORM_PROFILES.map((item) => ({
      id: item.id,
      name: t(`platform.${item.id}.name`),
      ratioLabel: item.ratioLabel,
    })),
  ];
  const getConfidenceLabel = (key: string) => {
    const map: Record<string, string> = {
      "official-template": t("官方模板实测"),
      "official-guideline": t("官方指南"),
      "third-party": t("第三方实测"),
      derived: t("公开资料推导"),
    };
    return map[key] ?? key;
  };
  const SHARED_ZONE_IDS = new Set([
    "device-crop-left",
    "device-crop-right",
    "device-crop-top",
    "device-crop-bottom",
    "device-island",
    "device-punchhole",
    "device-browser-bar",
    "device-navbar",
    "device-home",
    "ad-cta",
    "commerce-cart",
    "expanded-caption",
  ]);
  const localizeZoneLabel = (platformId: string, zone: { id: string; label: string }) => {
    const key = SHARED_ZONE_IDS.has(zone.id)
      ? `zone.${zone.id}.label`
      : `zone.${platformId}.${zone.id}.label`;
    const val = t(key);
    return val === key ? zone.label : val;
  };
  const localizeZoneDesc = (platformId: string, zone: { id: string; description: string }) => {
    const key = SHARED_ZONE_IDS.has(zone.id)
      ? `zone.${zone.id}.desc`
      : `zone.${platformId}.${zone.id}.desc`;
    const val = t(key);
    return val === key ? zone.description : val;
  };
  const localizeUiLabel = (element: { id: string; label?: string }) => {
    if (!element.label) return "";
    const key = `ui.${element.id}`;
    const val = t(key);
    return val === key ? element.label : val;
  };
  const localizeResolvedAuthorSuffix = (platformId: string, text: string) => {
    const follow = text.match(/^(.+) · 关注$/);
    if (follow && platformId === "xiaohongshu") return t("suffix.follow", { author: follow[1]! });
    const sub = text.match(/^@(.+) · 订阅$/);
    if (sub && platformId === "youtube-shorts") return t("suffix.subscribe", { author: sub[1]! });
    return text;
  };
  const localizeItemLabel = (label: string) => {
    if (label === "字幕" || label.startsWith("字幕 ")) return label.replace(/^字幕/, t("字幕"));
    if (label === "文字" || label.startsWith("文字 ")) return label.replace(/^文字/, t("文字"));
    if (label === "MG 元素" || label.startsWith("MG 元素 ")) return label.replace(/^MG 元素/, t("MG 元素"));
    return label;
  };
  const localizeHostMessage = (msg: string) => {
    if (msg === "工程正在被其他操作修改，请重试") return t("host.conflict");
    if (msg === "当前宿主环境不支持画面抓帧") return t("host.noCapture");
    if (msg === "未能捕获当前帧画面") return t("host.captureEmpty");
    if (msg === "请选择图片文件（PNG / JPG / WebP 等）") return t("请选择图片文件（PNG / JPG / WebP 等）");
    if (msg === "浏览器不支持头像缩放") return t("浏览器不支持头像缩放");
    if (msg === "头像图片读取失败，请换一张重试") return t("头像图片读取失败");
    return msg;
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
    expandedCaption: false,
    commerceCart: false,
    adMode: false,
    mockAuthor: "",
    mockCaption: "",
    mockBio: "",
    mockAvatarUrl: "",
    device: DEFAULT_DEVICE_ID,
    comparePlatforms: [...DEFAULT_COMPARE_PLATFORMS],
    compareDevices: [...DEFAULT_COMPARE_DEVICES],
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
    if (res.ok) {
      const loaded = res.value.prefs as Partial<Prefs>;
      setPrefs({
        ...(loaded as Prefs),
        device: loaded.device || DEFAULT_DEVICE_ID,
        comparePlatforms: normalizeIdList(
          loaded.comparePlatforms,
          COMPARE_PLATFORM_IDS,
          DEFAULT_COMPARE_PLATFORMS,
        ),
        compareDevices: normalizeIdList(
          loaded.compareDevices,
          COMPARE_DEVICE_IDS,
          DEFAULT_COMPARE_DEVICES,
        ),
      });
    }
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

  function PreviewTransport({ fps }: { fps: number }) {
    const editor = playback!.editor;
    const editorSnap = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
    const [controlError, setControlError] = useState<string | null>(null);
    const [dragging, setDragging] = useState<number | null>(null);
    const chain = useRef<Promise<unknown>>(Promise.resolve());
    const maxFrame = Math.max(0, editorSnap.durationFrames - 1);
    const frame = Math.min(maxFrame, Math.max(0, Math.round(editorSnap.frame)));
    const shownFrame = dragging ?? frame;

    function enqueue<T>(operation: () => Promise<T>): Promise<T> {
      const run = chain.current.then(operation, operation);
      chain.current = run.catch(() => {});
      return run;
    }

    function commitSeek(value: number) {
      setDragging(null);
      setControlError(null);
      void enqueue(() => editor.seek(value)).catch((err) => {
        setControlError(err instanceof Error ? err.message : String(err));
      });
    }

    function togglePlay() {
      setControlError(null);
      void enqueue(async () => {
        const snap = editor.getSnapshot();
        if (snap.playing) {
          await editor.pause();
          return;
        }
        const max = Math.max(0, snap.durationFrames - 1);
        const at = Math.min(max, Math.max(0, Math.round(snap.frame)));
        if (max > 0 && at >= max) await editor.seek(0);
        await editor.play();
      }).catch((err) => {
        setControlError(err instanceof Error ? err.message : String(err));
      });
    }

    return (
      <div className="space-y-1.5">
        <input
          aria-label={t("平台预览播放位置")}
          className="block w-full"
          max={maxFrame}
          min={0}
          onBlur={(event) => {
            if (dragging !== null)
              commitSeek(Number(event.currentTarget.value));
          }}
          onChange={(event) => setDragging(Number(event.target.value))}
          onKeyUp={(event) => {
            if (dragging !== null)
              commitSeek(Number(event.currentTarget.value));
          }}
          onPointerUp={(event) => {
            if (dragging !== null)
              commitSeek(Number(event.currentTarget.value));
          }}
          type="range"
          value={shownFrame}
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              onClick={togglePlay}
              size="compact"
              variant="outline"
            >
              {editorSnap.playing ? t("暂停") : t("播放")}
            </Button>
            <span className="text-text-secondary truncate font-mono text-[11px] tabular-nums">
              {formatTime(shownFrame, fps)}
              <span className="text-text-tertiary">
                {" "}
                / {formatTime(maxFrame, fps)}
              </span>
            </span>
          </div>
          <span className="text-text-tertiary shrink-0 whitespace-nowrap text-[10px]">
            {t("跟随时间线")}
          </span>
        </div>
        {controlError && (
          <div className="text-destructive text-[11px]">{controlError}</div>
        )}
      </div>
    );
  }

  function PlatformStage({
    active,
    profile,
    device,
    fullscreen,
    layout,
    compW,
    compH,
    snap,
    state,
    warnings,
    fps,
  }: {
    active: boolean;
    profile: PlatformProfile;
    device: DeviceProfile;
    fullscreen: boolean;
    layout: PlaybackLayout;
    compW: number;
    compH: number;
    snap: Readonly<MemoryProjectModel>;
    state: Prefs;
    warnings: RiskWarning[];
    fps: number;
  }) {
    const [player, setPlayer] = useState<PlayerController | null>(null);
    const [stageError, setStageError] = useState<string | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);
    const stageSize = useElementSize(stageRef);
    const bindPlayer = useCallback((node: PlayerController | null) => {
      setPlayer(node);
    }, []);
    const editor = playback!.editor;

    // The preview is a monitor of the main timeline transport: play/pause and
    // scrubbing control the editor playback, and the independent Player follows
    // the editor playhead frame by frame (always coalescing to the latest
    // target, including changes that arrive while a seek is in flight).
    useEffect(() => {
      if (!player || !active) return;
      let disposed = false;
      let inFlight = false;
      let lastApplied = -1;
      let failures = 0;
      let retryTimer: number | undefined;
      let wasReady = false;

      function currentPreview(): { frame: number; max: number } | null {
        try {
          const p = player!.getSnapshot();
          if (p.status !== "ready" || p.durationFrames <= 0) return null;
          return {
            frame: Math.max(
              0,
              Math.min(Math.round(p.frame), p.durationFrames - 1),
            ),
            max: p.durationFrames - 1,
          };
        } catch {
          return null;
        }
      }

      function desiredFrame(max: number): number | null {
        try {
          const s = editor.getSnapshot();
          return Math.max(0, Math.min(Math.round(s.frame), max));
        } catch {
          return null;
        }
      }

      function scheduleRetry() {
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          if (!disposed) void pump();
        }, 200);
      }

      function failSeek(err: unknown) {
        failures += 1;
        if (failures >= 3) {
          setStageError(err instanceof Error ? err.message : String(err));
          return;
        }
        scheduleRetry();
      }

      async function pump() {
        if (inFlight || disposed) return;
        inFlight = true;
        try {
          while (!disposed) {
            const preview = currentPreview();
            if (!preview) break;
            const target = desiredFrame(preview.max);
            if (target === null) break;
            // Skip no-op seeks: host Player.seek waits for a new presented-frame
            // callback that never comes when the frame is already on screen.
            // Use lastApplied (not the possibly-lagging snapshot) so a seek that
            // lands after the editor moved again still gets corrected.
            if (target === lastApplied) break;
            try {
              await player!.seek(target);
              if (disposed) return;
              lastApplied = target;
              failures = 0;
              setStageError(null);
            } catch (err) {
              if (disposed) return;
              failSeek(err);
              break;
            }
            // Re-read the editor playhead: it may have moved while seeking.
          }
        } finally {
          inFlight = false;
        }
      }

      const requestSync = () => {
        if (!disposed) void pump();
      };

      const offEditor = editor.subscribe(requestSync);
      const offPlayer = player.subscribe(() => {
        try {
          const p = player.getSnapshot();
          const ready = p.status === "ready";
          if (p.status === "error") {
            setStageError(p.error?.message ?? t("预览加载失败"));
          } else if (ready) {
            setStageError(null);
            if (!wasReady) {
              lastApplied = currentPreview()?.frame ?? -1;
              failures = 0;
            }
            requestSync();
          }
          wasReady = ready;
        } catch {
          // Player may be between mounts.
        }
      });
      lastApplied = currentPreview()?.frame ?? -1;
      requestSync();
      return () => {
        disposed = true;
        window.clearTimeout(retryTimer);
        offEditor();
        offPlayer();
      };
    }, [active, player, editor]);

    const stagePad = 12;
    const availW = Math.max(0, stageSize.width - stagePad * 2);
    const availH = Math.max(0, stageSize.height - stagePad * 2);
    const ratio = profile.ratio > 0 ? profile.ratio : 1;
    let screenW = 0;
    let screenH = 0;
    if (availW > 0 && availH > 0) {
      if (availW / availH > ratio) {
        screenH = availH;
        screenW = screenH * ratio;
      } else {
        screenW = availW;
        screenH = screenW / ratio;
      }
    }

    const renderDevice =
      profile.id === NO_OCCLUSION_ID
        ? resolveDeviceProfile(DEFAULT_DEVICE_ID)
        : device;
    const platformDisplayName =
      profile.id === NO_OCCLUSION_ID
        ? t("无遮挡")
        : t(`platform.${profile.id}.name`);
    const stageHeaderTitle =
      profile.id === NO_OCCLUSION_ID
        ? platformDisplayName
        : `${platformDisplayName} · ${t(`device.${device.id}.short`)}`;

    return (
      <div className="border-divider bg-surface-overlay flex flex-col gap-2.5 rounded-xl border p-3">
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-text-secondary min-w-0 truncate text-[11px] font-medium"
            title={stageHeaderTitle}
          >
            {stageHeaderTitle}
          </span>
          <span className="text-text-tertiary bg-surface-elevated shrink-0 rounded px-1.5 py-0.5 text-[10px] tabular-nums">
            {profile.ratioLabel} · {profile.referenceFrame}
          </span>
        </div>
        <div
          className="flex items-center justify-center overflow-hidden rounded-xl"
          ref={stageRef}
          style={{
            height: fullscreen
              ? "clamp(340px, 56vh, 620px)"
              : "clamp(240px, 40vh, 360px)",
            width: "100%",
            padding: stagePad,
            boxSizing: "border-box",
            background:
              "linear-gradient(180deg, #f8fafc 0%, #e9eef4 100%)",
            border: "1px solid rgba(148,163,184,0.28)",
          }}
        >
          <div
            style={{
              position: "relative",
              width: screenW > 0 ? screenW : "100%",
              height: screenH > 0 ? screenH : "100%",
              flexShrink: 0,
              backgroundColor: "#000",
              overflow: "hidden",
              borderRadius: renderDevice.borderRadius,
              border: `${renderDevice.bezelPx}px solid rgba(15,23,42,${renderDevice.id === DEFAULT_DEVICE_ID ? 0.32 : 0.85})`,
              boxShadow: "0 10px 26px rgba(15,23,42,0.24)",
              boxSizing: "border-box",
              opacity: screenW > 0 ? 1 : 0,
            }}
          >
            {/* Actual video content, contain-fitted inside the platform viewport */}
            <div
              style={{
                position: "absolute",
                left: `${(layout.video.x / layout.viewportW) * 100}%`,
                top: `${(layout.video.y / layout.viewportH) * 100}%`,
                width: `${(layout.video.w / layout.viewportW) * 100}%`,
                height: `${(layout.video.h / layout.viewportH) * 100}%`,
                overflow: "hidden",
                backgroundColor: "#000",
              }}
            >
              {active && (
                <Player
                  className="h-full w-full"
                  key={snap.state.timelineId}
                  model={snap as unknown as MemoryProjectModel}
                  ref={bindPlayer}
                />
              )}
              {state.showGrid && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    pointerEvents: "none",
                  }}
                >
                  <div style={{ position: "absolute", left: "33.333%", top: 0, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.45)" }} />
                  <div style={{ position: "absolute", left: "66.667%", top: 0, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.45)" }} />
                  <div style={{ position: "absolute", top: "33.333%", left: 0, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.45)" }} />
                  <div style={{ position: "absolute", top: "66.667%", left: 0, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.45)" }} />
                </div>
              )}
              {state.showCenter && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    pointerEvents: "none",
                  }}
                >
                  <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 1, backgroundColor: "rgba(245,158,11,0.55)" }} />
                  <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: 1, backgroundColor: "rgba(245,158,11,0.55)" }} />
                </div>
              )}
            </div>

            {/* Platform viewport overlay: occlusion zones, safe zone, dashed UI icons */}
            {state.showZones &&
              profile.zones.map((zone) => (
                <div
                  key={zone.id}
                  title={localizeZoneLabel(profile.id, zone)}
                  style={{
                    position: "absolute",
                    left: `${zone.rect.x * 100}%`,
                    top: `${zone.rect.y * 100}%`,
                    width: `${zone.rect.w * 100}%`,
                    height: `${zone.rect.h * 100}%`,
                    backgroundColor:
                      zone.severity === "blocking"
                        ? "rgba(239,68,68,0.26)"
                        : "rgba(245,158,11,0.22)",
                    border:
                      zone.severity === "blocking"
                        ? "1px dashed rgba(248,113,113,0.95)"
                        : "1px dashed rgba(251,191,36,0.9)",
                    boxSizing: "border-box",
                    pointerEvents: "none",
                  }}
                >
                </div>
              ))}

            {state.showSafe && profile.id !== NO_OCCLUSION_ID && (
              <div
                style={{
                  position: "absolute",
                  left: `${profile.safeZone.x * 100}%`,
                  top: `${profile.safeZone.y * 100}%`,
                  width: `${profile.safeZone.w * 100}%`,
                  height: `${profile.safeZone.h * 100}%`,
                  border: "1.5px solid rgba(16,185,129,0.95)",
                  boxSizing: "border-box",
                  pointerEvents: "none",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    left: 3,
                    top: 3,
                    padding: "1px 4px",
                    borderRadius: 4,
                    backgroundColor: "rgba(16,185,129,0.92)",
                    color: "#fff",
                    fontSize: 9,
                    lineHeight: "12px",
                    fontWeight: 700,
                  }}
                >
                  {t("安全区")}
                </span>
              </div>
            )}

            {state.showZones &&
              profile.uiElements.map((element) => {
                const resolved = resolveUiElementDisplay(
                  element,
                  profile.id,
                  extractMockContent(state),
                );
                if (element.kind === "icon") {
                  if (element.role === "avatar" && resolved.isCustom) {
                    return (
                      <div
                        key={element.id}
                        style={{
                          position: "absolute",
                          left: `${element.x * 100}%`,
                          top: `${element.y * 100}%`,
                          width: `${element.size * 100}%`,
                          aspectRatio: "1 / 1",
                          transform: "translate(-50%, -50%)",
                          pointerEvents: "none",
                        }}
                      >
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            borderRadius: "50%",
                            border: "1.5px solid rgba(255,255,255,0.95)",
                            overflow: "hidden",
                            background: "linear-gradient(135deg, #334155, #0f172a)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "#fff",
                            fontSize: 11,
                            fontWeight: 700,
                            boxShadow: "0 1px 4px rgba(0,0,0,0.65)",
                          }}
                        >
                          {resolved.avatarUrl ? (
                            <img
                              alt=""
                              src={resolved.avatarUrl}
                              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                            />
                          ) : (
                            <span>{resolved.avatarInitial || t("avatar.me")}</span>
                          )}
                        </div>
                        {(profile.id === "douyin" || profile.id === "xiaohongshu") && (
                          <span
                            style={{
                              position: "absolute",
                              left: "50%",
                              bottom: -3,
                              transform: "translateX(-50%)",
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              backgroundColor: "#fe2c55",
                              color: "#fff",
                              fontSize: 8,
                              lineHeight: "10px",
                              textAlign: "center",
                              fontWeight: 700,
                            }}
                          >
                            +
                          </span>
                        )}
                      </div>
                    );
                  }
                  return (
                    <div
                      key={element.id}
                      style={{
                        position: "absolute",
                        left: `${element.x * 100}%`,
                        top: `${element.y * 100}%`,
                        width: `${element.size * 100}%`,
                        aspectRatio: "1 / 1",
                        transform: "translate(-50%, -50%)",
                        color: "rgba(255,255,255,0.96)",
                        filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.75))",
                        pointerEvents: "none",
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
                            marginTop: 1,
                            padding: "0 3px",
                            borderRadius: 3,
                            backgroundColor: "rgba(15,23,42,0.8)",
                            color: "#f8fafc",
                            fontSize: 8,
                            lineHeight: "11px",
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {localizeUiLabel(element)}
                        </span>
                      )}
                    </div>
                  );
                }
                if (!resolved.isCustom) {
                  return (
                    <div
                      key={element.id}
                      style={{
                        position: "absolute",
                        left: `${(element.x - element.w / 2) * 100}%`,
                        top: `${(element.y - element.h / 2) * 100}%`,
                        width: `${element.w * 100}%`,
                        height: `${element.h * 100}%`,
                        border: "1px dashed rgba(255,255,255,0.75)",
                        borderRadius: 999,
                        backgroundColor: "rgba(15,23,42,0.38)",
                        color: "#f8fafc",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        boxSizing: "border-box",
                        padding: "0 4px",
                        overflow: "hidden",
                        whiteSpace: "nowrap",
                        textOverflow: "ellipsis",
                        fontSize: 8,
                        fontWeight: 600,
                        lineHeight: 1.1,
                        pointerEvents: "none",
                      }}
                    >
                      {localizeUiLabel(element)}
                    </div>
                  );
                }
                const isMultiLine =
                  element.role === "caption" ||
                  element.role === "author-caption" ||
                  element.role === "expanded-caption";
                const maxLines = element.role === "expanded-caption" ? 3 : 2;
                return (
                  <div
                    key={element.id}
                    style={{
                      position: "absolute",
                      left: `${(element.x - element.w / 2) * 100}%`,
                      top: `${(element.y - element.h / 2) * 100}%`,
                      width: `${element.w * 100}%`,
                      ...(isMultiLine && resolved.secondaryText
                        ? { minHeight: `${element.h * 100}%`, maxHeight: "20%" }
                        : { height: `${element.h * 100}%` }),
                      border: "1px solid rgba(255,255,255,0.22)",
                      borderRadius: 6,
                      backgroundColor: "rgba(15,23,42,0.74)",
                      color: "#ffffff",
                      display: "flex",
                      flexDirection: isMultiLine ? "column" : "row",
                      alignItems: isMultiLine ? "flex-start" : "center",
                      justifyContent: "center",
                      gap: isMultiLine ? 1 : 4,
                      boxSizing: "border-box",
                      padding: isMultiLine ? "2px 5px" : "0 5px",
                      overflow: "hidden",
                      fontSize: element.role === "author" ? 9 : 8,
                      fontWeight: element.role === "author" ? 700 : 500,
                      lineHeight: 1.2,
                      textShadow: "0 1px 2px rgba(0,0,0,0.75)",
                      pointerEvents: "none",
                    }}
                  >
                    {!isMultiLine && resolved.showInlineAvatar && (
                      <span
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: "50%",
                          border: "1px solid rgba(255,255,255,0.9)",
                          overflow: "hidden",
                          background: "linear-gradient(135deg, #334155, #0f172a)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 7,
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        {resolved.avatarUrl ? (
                          <img
                            alt=""
                            src={resolved.avatarUrl}
                            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                          />
                        ) : (
                          resolved.avatarInitial || t("avatar.me")
                        )}
                      </span>
                    )}
                    {isMultiLine ? (
                      <>
                        <span
                          style={{
                            width: "100%",
                            display: "-webkit-box",
                            WebkitLineClamp: maxLines,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                          }}
                        >
                          {localizeResolvedAuthorSuffix(profile.id, resolved.text)}
                        </span>
                        {resolved.secondaryText && (
                          <span
                            style={{
                              width: "100%",
                              color: "#cbd5e1",
                              fontSize: 7,
                              fontWeight: 400,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {resolved.secondaryText}
                          </span>
                        )}
                      </>
                    ) : (
                      <span
                        style={{
                          overflow: "hidden",
                          whiteSpace: "nowrap",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {localizeResolvedAuthorSuffix(profile.id, resolved.text)}
                      </span>
                    )}
                  </div>
                );
              })}

            {/* Risk items mapped into platform viewport coordinates */}
            {[...new Map(
              warnings.map((warning) => [warning.itemId, warning]),
            ).values()].map((warning) => {
              const left =
                ((layout.video.x + (warning.rect.x / compW) * layout.video.w) /
                  layout.viewportW) *
                100;
              const top =
                ((layout.video.y + (warning.rect.y / compH) * layout.video.h) /
                  layout.viewportH) *
                100;
              const width =
                ((warning.rect.w / compW) * layout.video.w / layout.viewportW) *
                100;
              const height =
                ((warning.rect.h / compH) * layout.video.h / layout.viewportH) *
                100;
              return (
                <div
                  key={`stage-risk-${warning.itemId}`}
                  style={{
                    position: "absolute",
                    left: `${left}%`,
                    top: `${top}%`,
                    width: `${width}%`,
                    height: `${height}%`,
                    border: "1.5px solid rgba(239,68,68,0.95)",
                    boxSizing: "border-box",
                    borderRadius: 3,
                    pointerEvents: "none",
                  }}
                />
              );
            })}
            {/* Realistic hardware bezel/cutout chrome */}
            {renderDevice.cutout === "dynamic-island" && profile.ratio <= 1 && (
              <>
                <div
                  style={{
                    position: "absolute",
                    left: "8%",
                    top: "1.6%",
                    fontSize: 8,
                    fontWeight: 700,
                    color: "rgba(255,255,255,0.88)",
                    letterSpacing: "0.02em",
                    pointerEvents: "none",
                    zIndex: 25,
                    textShadow: "0 1px 2px rgba(0,0,0,0.6)",
                  }}
                >
                  9:41
                </div>
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "1.4%",
                    width: "30%",
                    height: "3.2%",
                    minHeight: 8,
                    maxHeight: 16,
                    transform: "translateX(-50%)",
                    borderRadius: 999,
                    backgroundColor: "#050507",
                    boxShadow: "0 0 0 1px rgba(255,255,255,0.12)",
                    pointerEvents: "none",
                    zIndex: 26,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    right: "8%",
                    top: "2.2%",
                    width: 12,
                    height: 6,
                    borderRadius: 2,
                    border: "1px solid rgba(255,255,255,0.75)",
                    backgroundColor: "rgba(255,255,255,0.3)",
                    pointerEvents: "none",
                    zIndex: 25,
                  }}
                />
              </>
            )}
            {renderDevice.cutout === "punch-hole" && profile.ratio <= 1 && (
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "1.6%",
                  width: 8,
                  height: 8,
                  transform: "translateX(-50%)",
                  borderRadius: 999,
                  backgroundColor: "#050507",
                  boxShadow: "0 0 0 1.5px rgba(255,255,255,0.22)",
                  pointerEvents: "none",
                  zIndex: 26,
                }}
              />
            )}
            {renderDevice.cutout === "fold-crease" && (
              <>
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: 0,
                    bottom: 0,
                    width: 3,
                    transform: "translateX(-50%)",
                    background:
                      "linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent)",
                    pointerEvents: "none",
                    zIndex: 24,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    right: "8%",
                    top: "2%",
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    backgroundColor: "#050507",
                    boxShadow: "0 0 0 1px rgba(255,255,255,0.25)",
                    pointerEvents: "none",
                    zIndex: 26,
                  }}
                />
              </>
            )}
            {renderDevice.cutout === "browser-bar" && (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  height: "4.8%",
                  minHeight: 14,
                  maxHeight: 22,
                  backgroundColor: "rgba(15,23,42,0.92)",
                  borderBottom: "1px solid rgba(148,163,184,0.25)",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "0 7px",
                  pointerEvents: "none",
                  zIndex: 26,
                }}
              >
                <span style={{ width: 5, height: 5, borderRadius: 999, background: "#ef4444" }} />
                <span style={{ width: 5, height: 5, borderRadius: 999, background: "#f59e0b" }} />
                <span style={{ width: 5, height: 5, borderRadius: 999, background: "#10b981" }} />
                <div
                  style={{
                    flex: 1,
                    height: "62%",
                    marginLeft: 6,
                    borderRadius: 4,
                    backgroundColor: "rgba(255,255,255,0.12)",
                  }}
                />
              </div>
            )}
            {renderDevice.hasAndroidNav && profile.ratio <= 1 && (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: "6.5%",
                  minHeight: 12,
                  maxHeight: 20,
                  backgroundColor: "rgba(0,0,0,0.58)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-around",
                  color: "rgba(255,255,255,0.7)",
                  fontSize: 8,
                  pointerEvents: "none",
                  zIndex: 25,
                }}
              >
                <span>◁</span>
                <span>○</span>
                <span>▢</span>
              </div>
            )}
            {renderDevice.hasHomeBar && (
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  bottom: "1.4%",
                  width: "36%",
                  height: 3.5,
                  transform: "translateX(-50%)",
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.82)",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.5)",
                  pointerEvents: "none",
                  zIndex: 25,
                }}
              />
            )}
          </div>
        </div>
        <PreviewTransport fps={fps} />
        {stageError && (
          <div className="text-destructive text-[11px]">{stageError}</div>
        )}
      </div>
    );
  }

  function GuidesOverlay(props: ViewerOverlayProps) {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const state = useSyncExternalStore(subscribePrefs, () => prefs);
    const snap = useSyncExternalStore(project!.subscribe, project!.getSnapshot);
    const compW = props.width;
    const compH = props.height;
    const baseProfile = resolvePlatformProfile(
      state.platform,
      compW > 0 ? compW : 16,
      compH > 0 ? compH : 9,
    );
    const device = resolveDeviceProfile(state.device);
    const profile = getAdjustedPlatformProfile(baseProfile, {
      expandedCaption: state.expandedCaption,
      commerceCart: state.commerceCart,
      adMode: state.adMode,
      device,
    });
    const warnings = useMemo(
      () => computeWarnings(snap, profile),
      [snap, profile],
    );
    const rootRef = useRef<HTMLDivElement | null>(null);
    const widgetRef = useRef<HTMLDivElement | null>(null);
    const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(
      null,
    );
    const [menuOpen, setMenuOpen] = useState(false);

    useEffect(() => {
      if (!menuOpen) return;
      const close = (event: PointerEvent) => {
        if (!widgetRef.current?.contains(event.target as Node)) {
          setMenuOpen(false);
        }
      };
      const onKey = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          setMenuOpen(false);
        }
      };
      window.addEventListener("pointerdown", close);
      window.addEventListener("keydown", onKey);
      return () => {
        window.removeEventListener("pointerdown", close);
        window.removeEventListener("keydown", onKey);
      };
    }, [menuOpen]);

    const cssScale = useOverlayCssScale(rootRef, compW);
    if (!state.visible || compW <= 0 || compH <= 0) return null;
    const layout = computePlaybackLayout(compW, compH, profile);
    // Viewer overlay is laid out in composition pixels and CSS-scaled with the
    // surface. Measure the actual on-screen scale (works for vertical 1080x1920
    // comps, horizontal comps, and viewer zoom) so overlay UI keeps a stable
    // readable CSS size instead of shrinking on portrait compositions.
    const fallbackU = Math.max(0.4, Math.max(compW, compH) / 1920);
    const u =
      cssScale > 0
        ? Math.min(2.6, Math.max(0.45, 0.45 / cssScale))
        : fallbackU;
    const fs = (px: number) => Math.round(px * u);
    const guide = "rgba(255, 255, 255, 0.72)";

    const mappedZones = profile.zones
      .map((zone) => ({
        zone,
        rect: mapViewportRectToComp(zone.rect, layout, compW, compH),
      }))
      .filter(
        (
          entry,
        ): entry is {
          zone: (typeof profile.zones)[number];
          rect: { x: number; y: number; w: number; h: number };
        } => Boolean(entry.rect),
      );
    const safeCompRect = mapViewportRectToComp(
      profile.safeZone,
      layout,
      compW,
      compH,
    );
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

    const videoRect = layout.video;
    const viewportToComp = (
      rect: { x: number; y: number; w: number; h: number } | null,
    ) => (rect ? mapViewportRectToComp(rect, layout, compW, compH) : null);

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
        {/* Platform UI occlusion zones clipped to the actual video content
            (UI on letterbox/pillarbox black bars does not cover the video). */}
        {state.showZones && layout.crop.left > 1e-4 && (
          <>
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: `${layout.crop.left * 100}%`,
                height: "100%",
                background:
                  "repeating-linear-gradient(-45deg, rgba(239,68,68,0.34), rgba(239,68,68,0.34) 8px, rgba(15,23,42,0.42) 8px, rgba(15,23,42,0.42) 16px)",
                borderRight: `${Math.max(2, fs(2))}px dashed rgba(248,113,113,0.95)`,
                boxSizing: "border-box",
              }}
            >
              <span
                style={{
                  position: "absolute",
                  left: fs(6),
                  top: "50%",
                  transform: "translateY(-50%)",
                  padding: `${fs(3)}px ${fs(6)}px`,
                  borderRadius: fs(6),
                  backgroundColor: "rgba(127,29,29,0.92)",
                  color: "#fecaca",
                  fontSize: fs(24),
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                }}
              >
                {t("设备裁切")}
              </span>
            </div>
            <div
              style={{
                position: "absolute",
                right: 0,
                top: 0,
                width: `${layout.crop.right * 100}%`,
                height: "100%",
                background:
                  "repeating-linear-gradient(-45deg, rgba(239,68,68,0.34), rgba(239,68,68,0.34) 8px, rgba(15,23,42,0.42) 8px, rgba(15,23,42,0.42) 16px)",
                borderLeft: `${Math.max(2, fs(2))}px dashed rgba(248,113,113,0.95)`,
                boxSizing: "border-box",
              }}
            />
          </>
        )}
        {state.showZones && layout.crop.top > 1e-4 && (
          <>
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                height: `${layout.crop.top * 100}%`,
                background:
                  "repeating-linear-gradient(-45deg, rgba(239,68,68,0.34), rgba(239,68,68,0.34) 8px, rgba(15,23,42,0.42) 8px, rgba(15,23,42,0.42) 16px)",
                borderBottom: `${Math.max(2, fs(2))}px dashed rgba(248,113,113,0.95)`,
                boxSizing: "border-box",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: `${layout.crop.bottom * 100}%`,
                background:
                  "repeating-linear-gradient(-45deg, rgba(239,68,68,0.34), rgba(239,68,68,0.34) 8px, rgba(15,23,42,0.42) 8px, rgba(15,23,42,0.42) 16px)",
                borderTop: `${Math.max(2, fs(2))}px dashed rgba(248,113,113,0.95)`,
                boxSizing: "border-box",
              }}
            />
          </>
        )}
        {state.showZones &&
          mappedZones.map(({ zone, rect }) => (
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
                  left: fs(8),
                  top: fs(8),
                  maxWidth: `calc(100% - ${fs(16)}px)`,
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
                {localizeZoneLabel(profile.id, zone).split(/[：(:]/)[0]}
              </span>
            </div>
          ))}

        {/* Platform safe zone clipped to video content */}
        {state.showSafe && profile.id !== NO_OCCLUSION_ID && safeCompRect && (
          <div
            style={{
              position: "absolute",
              left: `${(safeCompRect.x / compW) * 100}%`,
              top: `${(safeCompRect.y / compH) * 100}%`,
              width: `${(safeCompRect.w / compW) * 100}%`,
              height: `${(safeCompRect.h / compH) * 100}%`,
              border: `${Math.max(2, fs(1.8))}px solid rgba(16, 185, 129, 0.95)`,
              boxSizing: "border-box",
            }}
          >
            <span
              style={{
                position: "absolute",
                left: fs(8),
                top: fs(8),
                padding: `${fs(6)}px ${fs(14)}px`,
                borderRadius: fs(10),
                backgroundColor: "rgba(16, 185, 129, 0.92)",
                color: "#fff",
                fontSize: fs(40),
                lineHeight: `${fs(50)}px`,
                fontWeight: 700,
              }}
            >
              {t("安全区")} · {profile.ratioLabel}
            </span>
          </div>
        )}

        {/* Rule-of-thirds / center guides on the video content itself */}
        {state.showGrid && (
          <>
            <div
              style={{
                position: "absolute",
                left: "33.333%",
                top: 0,
                width: Math.max(1, fs(1.5)),
                height: "100%",
                backgroundColor: guide,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: "66.667%",
                top: 0,
                width: Math.max(1, fs(1.5)),
                height: "100%",
                backgroundColor: guide,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: 0,
                top: "33.333%",
                width: "100%",
                height: Math.max(1, fs(1.5)),
                backgroundColor: guide,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: 0,
                top: "66.667%",
                width: "100%",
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
                left: "50%",
                top: 0,
                width: Math.max(1, fs(1.5)),
                height: "100%",
                backgroundColor: "rgba(245, 158, 11, 0.55)",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: 0,
                top: "50%",
                width: "100%",
                height: Math.max(1, fs(1.5)),
                backgroundColor: "rgba(245, 158, 11, 0.55)",
              }}
            />
          </>
        )}

        {/* Dashed platform UI mock, drawn only where the viewport element sits
            inside the video content (elements on black bars are omitted). */}
        {state.showZones &&
          profile.uiElements.map((element) => {
            const resolved = resolveUiElementDisplay(
              element,
              profile.id,
              extractMockContent(state),
            );
            if (element.kind === "icon") {
              const vx = element.x * layout.viewportW;
              const vy = element.y * layout.viewportH;
              if (
                vx < videoRect.x ||
                vx > videoRect.x + videoRect.w ||
                vy < videoRect.y ||
                vy > videoRect.y + videoRect.h
              ) {
                return null;
              }
              const cx = ((vx - videoRect.x) / videoRect.w) * 100;
              const cy = ((vy - videoRect.y) / videoRect.h) * 100;
              const widthPct =
                ((element.size * layout.viewportW) / videoRect.w) * 100;
              if (element.role === "avatar" && resolved.isCustom) {
                return (
                  <div
                    key={element.id}
                    style={{
                      position: "absolute",
                      left: `${cx}%`,
                      top: `${cy}%`,
                      width: `${widthPct}%`,
                      aspectRatio: "1 / 1",
                      transform: "translate(-50%, -50%)",
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        borderRadius: "50%",
                        border: `${Math.max(2, fs(3))}px solid rgba(255,255,255,0.95)`,
                        overflow: "hidden",
                        background: "linear-gradient(135deg, #334155, #0f172a)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#fff",
                        fontSize: fs(42),
                        fontWeight: 700,
                        boxShadow: "0 2px 8px rgba(0,0,0,0.6)",
                      }}
                    >
                      {resolved.avatarUrl ? (
                        <img
                          alt=""
                          src={resolved.avatarUrl}
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                      ) : (
                        <span>{resolved.avatarInitial || t("avatar.me")}</span>
                      )}
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={element.id}
                  style={{
                    position: "absolute",
                    left: `${cx}%`,
                    top: `${cy}%`,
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
                        marginTop: fs(4),
                        padding: `${fs(3)}px ${fs(12)}px`,
                        borderRadius: fs(8),
                        backgroundColor: "rgba(15, 23, 42, 0.86)",
                        color: "#f8fafc",
                        fontSize: fs(34),
                        lineHeight: `${fs(42)}px`,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        textShadow: "0 1px 2px rgba(0,0,0,0.8)",
                      }}
                    >
                      {localizeUiLabel(element)}
                    </span>
                  )}
                </div>
              );
            }
            const rect = viewportToComp({
              x: element.x - element.w / 2,
              y: element.y - element.h / 2,
              w: element.w,
              h: element.h,
            });
            if (!rect) return null;
            if (!resolved.isCustom) {
              return (
                <div
                  key={element.id}
                  style={{
                    position: "absolute",
                    left: `${(rect.x / compW) * 100}%`,
                    top: `${(rect.y / compH) * 100}%`,
                    width: `${(rect.w / compW) * 100}%`,
                    height: `${(rect.h / compH) * 100}%`,
                    border: `${Math.max(1, fs(1.5))}px dashed rgba(255,255,255,0.75)`,
                    borderRadius: 999,
                    backgroundColor: "rgba(15, 23, 42, 0.38)",
                    color: "#f8fafc",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxSizing: "border-box",
                    padding: `0 ${fs(12)}px`,
                    overflow: "hidden",
                    whiteSpace: "nowrap",
                    textOverflow: "ellipsis",
                    fontSize: fs(34),
                    fontWeight: 600,
                    lineHeight: 1.1,
                    textShadow: "0 1px 2px rgba(0,0,0,0.8)",
                  }}
                >
                  {localizeUiLabel(element)}
                </div>
              );
            }
            const isMultiLine =
              element.role === "caption" ||
              element.role === "author-caption" ||
              element.role === "expanded-caption";
            const maxLines = element.role === "expanded-caption" ? 3 : 2;
            return (
              <div
                key={element.id}
                style={{
                  position: "absolute",
                  left: `${(rect.x / compW) * 100}%`,
                  top: `${(rect.y / compH) * 100}%`,
                  width: `${(rect.w / compW) * 100}%`,
                  minHeight: `${(rect.h / compH) * 100}%`,
                  border: `${Math.max(1, fs(1.5))}px solid rgba(255,255,255,0.24)`,
                  borderRadius: fs(12),
                  backgroundColor: "rgba(15, 23, 42, 0.74)",
                  color: "#ffffff",
                  display: "flex",
                  flexDirection: isMultiLine ? "column" : "row",
                  alignItems: isMultiLine ? "flex-start" : "center",
                  justifyContent: "center",
                  gap: isMultiLine ? fs(4) : fs(10),
                  boxSizing: "border-box",
                  padding: isMultiLine
                    ? `${fs(8)}px ${fs(16)}px`
                    : `${fs(4)}px ${fs(14)}px`,
                  overflow: "hidden",
                  fontSize: element.role === "author" ? fs(36) : fs(30),
                  fontWeight: element.role === "author" ? 700 : 500,
                  lineHeight: 1.25,
                  textShadow: "0 1px 2px rgba(0,0,0,0.85)",
                }}
              >
                {!isMultiLine && resolved.showInlineAvatar && (
                  <span
                    style={{
                      width: fs(40),
                      height: fs(40),
                      borderRadius: "50%",
                      border: `${Math.max(1, fs(2))}px solid rgba(255,255,255,0.9)`,
                      overflow: "hidden",
                      background: "linear-gradient(135deg, #334155, #0f172a)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: fs(22),
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {resolved.avatarUrl ? (
                      <img
                        alt=""
                        src={resolved.avatarUrl}
                        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                      />
                    ) : (
                      resolved.avatarInitial || t("avatar.me")
                    )}
                  </span>
                )}
                {isMultiLine ? (
                  <>
                    <span
                      style={{
                        width: "100%",
                        display: "-webkit-box",
                        WebkitLineClamp: maxLines,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {localizeResolvedAuthorSuffix(profile.id, resolved.text)}
                    </span>
                    {resolved.secondaryText && (
                      <span
                        style={{
                          width: "100%",
                          color: "#cbd5e1",
                          fontSize: fs(24),
                          fontWeight: 400,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {resolved.secondaryText}
                      </span>
                    )}
                  </>
                ) : (
                  <span
                    style={{
                      overflow: "hidden",
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {localizeResolvedAuthorSuffix(profile.id, resolved.text)}
                  </span>
                )}
              </div>
            );
          })}

        {/* Highlight text/caption/MG items that collide with zones */}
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

        {/* One-line draggable platform selector on the preview surface */}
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
            alignItems: "center",
            gap: fs(10),
            width: fs(780),
            maxWidth: `calc(100% - ${fs(48)}px)`,
            padding: `${fs(10)}px ${fs(12)}px`,
            borderRadius: fs(18),
            backgroundColor: "rgba(15, 23, 42, 0.95)",
            border: `${Math.max(1, fs(1.5))}px solid rgba(148, 163, 184, 0.55)`,
            boxShadow: "0 8px 22px rgba(0,0,0,0.5)",
            color: "#f8fafc",
            fontSize: fs(28),
            lineHeight: 1.2,
            cursor: "default",
            userSelect: "none",
            boxSizing: "border-box",
          }}
        >
          <div
            onPointerDown={startDrag}
            style={{
              display: "flex",
              alignItems: "center",
              gap: fs(8),
              flex: 1,
              minWidth: 0,
              cursor: "grab",
            }}
          >
            <span
              style={{
                opacity: 0.65,
                letterSpacing: -1,
                fontSize: fs(34),
                flexShrink: 0,
              }}
            >
              ⋮⋮
            </span>
            <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
              <button
                aria-expanded={menuOpen}
                aria-haspopup="listbox"
                onClick={(event) => {
                  event.stopPropagation();
                  setMenuOpen((prev) => !prev);
                }}
                style={{
                  width: "100%",
                  height: fs(56),
                  borderRadius: fs(12),
                  border: `${Math.max(1, fs(1.4))}px solid rgba(148, 163, 184, 0.55)`,
                  backgroundColor: "rgba(30, 41, 59, 0.98)",
                  color: "#f8fafc",
                  fontSize: fs(28),
                  padding: `0 ${fs(12)}px`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: fs(8),
                  cursor: "pointer",
                  textAlign: "left",
                }}
                type="button"
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {profile.id === NO_OCCLUSION_ID ? t("无遮挡") : t(`platform.${profile.id}.name`)} · {profile.id === NO_OCCLUSION_ID ? t("原始画幅") : profile.ratioLabel}
                </span>
                <span style={{ opacity: 0.7, fontSize: fs(20), flexShrink: 0 }}>▾</span>
              </button>
              {menuOpen && (
                <div
                  role="listbox"
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    ...(dragPos && dragPos.top > 45
                      ? { bottom: `calc(100% + ${fs(8)}px)` }
                      : { top: `calc(100% + ${fs(8)}px)` }),
                    maxHeight: fs(620),
                    overflowY: "auto",
                    borderRadius: fs(14),
                    border: `${Math.max(1, fs(1.5))}px solid rgba(148,163,184,0.55)`,
                    backgroundColor: "rgba(15, 23, 42, 0.98)",
                    boxShadow: "0 12px 30px rgba(0,0,0,0.55)",
                    zIndex: 30,
                  }}
                >
                  {getPlatformOptions().map((item) => {
                    const active = item.id === state.platform;
                    return (
                      <button
                        key={item.id}
                        aria-selected={active}
                        onClick={() => {
                          persistPrefs({ ...state, platform: item.id });
                          setMenuOpen(false);
                        }}
                        role="option"
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: fs(10),
                          padding: `${fs(12)}px ${fs(16)}px`,
                          border: "none",
                          borderBottom: `${Math.max(1, fs(1))}px solid rgba(148,163,184,0.18)`,
                          backgroundColor: active
                            ? "rgba(59, 130, 246, 0.32)"
                            : "transparent",
                          color: "#f8fafc",
                          fontSize: fs(28),
                          fontWeight: active ? 700 : 500,
                          textAlign: "left",
                          cursor: "pointer",
                        }}
                        type="button"
                      >
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {item.name}
                        </span>
                        <span style={{ opacity: 0.75, fontSize: fs(24), flexShrink: 0 }}>
                          {item.ratioLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <span
            style={{
              padding: `${fs(4)}px ${fs(10)}px`,
              borderRadius: 999,
              backgroundColor:
                warnings.length > 0
                  ? "rgba(239, 68, 68, 0.34)"
                  : "rgba(16, 185, 129, 0.3)",
              color: warnings.length > 0 ? "#fecaca" : "#a7f3d0",
              fontSize: fs(24),
              fontWeight: 600,
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            {warnings.length > 0
              ? `⚠ ${warnings.length} ${t("处遮挡")}`
              : `✓ ${t("无碰撞短")}`}
          </span>
          <button
            aria-label={t("隐藏参考线")}
            title={t("隐藏参考线")}
            onClick={() => persistPrefs({ ...state, visible: false })}
            style={{
              border: `${Math.max(1, fs(1.2))}px solid rgba(148,163,184,0.45)`,
              borderRadius: fs(10),
              background: "rgba(30,41,59,0.85)",
              color: "#e2e8f0",
              cursor: "pointer",
              fontSize: fs(24),
              lineHeight: `${fs(34)}px`,
              padding: `${fs(2)}px ${fs(10)}px`,
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
            type="button"
          >
            − {t("隐藏")}
          </button>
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
    const [panelTab, setPanelTab] = useState<"stage" | "compare" | "feed">("stage");
    const [capturedImg, setCapturedImg] = useState<{ frame: number; src: string } | null>(null);
    const [capturing, setCapturing] = useState(false);
    const [coverTitleOverride, setCoverTitleOverride] = useState<string | null>(null);
    const [feedSlotOffset, setFeedSlotOffset] = useState(0);
    const [showAllWarnings, setShowAllWarnings] = useState(false);
    const [avatarBusy, setAvatarBusy] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);
    const autoCapturedRef = useRef(false);
    const avatarInputRef = useRef<HTMLInputElement | null>(null);
    const saveTimerRef = useRef<number | undefined>(undefined);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const panelActive = useElementVisible(rootRef);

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
    }, [fullscreen]);
    const mockContent = extractMockContent(state);
    const mockEnabled = hasMockPreviewContent(mockContent);
    const effectiveCoverTitle =
      coverTitleOverride ??
      (state.mockCaption.trim() || t("一条让人忍不住点进来的高完播率视频标题示例"));

    useEffect(() => {
      return () => {
        if (saveTimerRef.current !== undefined) {
          window.clearTimeout(saveTimerRef.current);
        }
      };
    }, []);

    useEffect(() => {
      if (!note) return;
      const timer = window.setTimeout(() => setNote(null), 4000);
      return () => window.clearTimeout(timer);
    }, [note]);

    const fps = toFps(snap.frameRate);
    const timeline =
      snap.timelines[snap.state.timelineId] ??
      Object.values(snap.timelines)[0];
    const compW = Number(timeline?.compositionWidth) || 1920;
    const compH = Number(timeline?.compositionHeight) || 1080;
    const baseProfile = resolvePlatformProfile(state.platform, compW, compH);
    const activeDevice = resolveDeviceProfile(state.device);
    const profile = getAdjustedPlatformProfile(baseProfile, {
      expandedCaption: state.expandedCaption,
      commerceCart: state.commerceCart,
      adMode: state.adMode,
      device: activeDevice,
    });
    const formatDeviceOptionLabel = (item: DeviceProfile): string => {
      const short = t(`device.${item.id}.short`);
      const ratio =
        baseProfile.ratio <= 1
          ? item.portraitRatioLabel
          : item.landscapeRatioLabel;
      if (!ratio || short.includes(ratio)) return short;
      return `${short} · ${ratio}`;
    };
    const formatPlatformOptionLabel = (item: {
      id: string;
      name: string;
      ratioLabel: string;
    }): string => {
      if (item.id === NO_OCCLUSION_ID) return item.name;
      if (!item.ratioLabel || item.name.includes(item.ratioLabel)) return item.name;
      return `${item.name} · ${item.ratioLabel}`;
    };
    const platformSelectTitle =
      profile.id === NO_OCCLUSION_ID
        ? t("无遮挡")
        : `${profile.referenceFrame} · ${t(`platform.${profile.id}.summary`)}`;
    const activeDeviceResolution =
      baseProfile.ratio <= 1
        ? activeDevice.portraitResolutionLabel
        : activeDevice.landscapeResolutionLabel;
    const deviceSelectTitle = `${activeDeviceResolution} · ${t(`device.${activeDevice.id}.hint`)}`;
    const headerSelectStyle = {
      flex: "1 1 0",
      minWidth: 0,
      maxWidth: 220,
    } as const;
    const layout = computePlaybackLayout(compW, compH, profile);
    const playbackText = playbackSummary(layout, compW, compH, profile, t);
    const warnings = useMemo(
      () => computeWarnings(snap, profile),
      [snap, profile],
    );
    const safeCompRect = mapViewportRectToComp(
      profile.safeZone,
      layout,
      compW,
      compH,
    );
    const nudgeableIds = useMemo(
      () => [...new Set(warnings.map((w) => w.itemId).filter(Boolean))],
      [warnings],
    );
    const [nudging, setNudging] = useState(false);
    const [nudgeNote, setNudgeNote] = useState<string | null>(null);

    useEffect(() => {
      if (!nudgeNote) return;
      const timer = window.setTimeout(() => setNudgeNote(null), 4500);
      return () => window.clearTimeout(timer);
    }, [nudgeNote]);

    async function handleNudgeToSafeZone(targetIds: string[]) {
      if (nudging || !timeline || !safeCompRect || targetIds.length === 0) return;
      setNudging(true);
      setError(null);
      setNudgeNote(null);
      try {
        const res = await remote.compositionGuides.nudgeItemsIntoSafeZone({
          timelineId: timeline.id,
          itemIds: targetIds,
          safeRect: {
            x: safeCompRect.x / compW,
            y: safeCompRect.y / compH,
            w: safeCompRect.w / compW,
            h: safeCompRect.h / compH,
          },
        });
        if (!res.ok) {
          setError(t("移入安全区失败：{msg}", { msg: localizeHostMessage(res.error.message) }));
        } else {
          setNudgeNote(
            res.value.updated > 0
              ? t("已将 {n} 个越界图层移入安全区（支持 ⌘Z 撤销）", { n: res.value.updated })
              : t("当前越界图层为全屏层或已在安全边界内"),
          );
        }
      } catch (err) {
        setError(localizeHostMessage(err instanceof Error ? err.message : String(err)));
      } finally {
        setNudging(false);
      }
    }
    const fullCanvasCount = useMemo(
      () => collectKeyItems(snap).filter((item) => item.fullCanvas).length,
      [snap],
    );

    async function update(next: Prefs) {
      if (saveTimerRef.current !== undefined) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = undefined;
      }
      setError(null);
      setPrefs(next);
      const res = await remote.compositionGuides.savePrefs({ prefs: next });
      if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
    }

    function debouncedUpdate(next: Prefs) {
      setError(null);
      setPrefs(next);
      if (saveTimerRef.current !== undefined) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = undefined;
        void remote.compositionGuides.savePrefs({ prefs: next }).then((res) => {
          if (!res.ok) setError(`${t("保存失败")}: ${res.error.message}`);
        });
      }, 300);
    }

    async function handleAvatarUpload(file: File | undefined) {
      if (!file || avatarBusy) return;
      setAvatarBusy(true);
      setError(null);
      try {
        const dataUrl = await resizeAvatarFileToDataUrl(file);
        await update({ ...prefs, mockAvatarUrl: dataUrl });
      } catch (err) {
        setError(localizeHostMessage(err instanceof Error ? err.message : String(err)));
      } finally {
        setAvatarBusy(false);
        if (avatarInputRef.current) avatarInputRef.current.value = "";
      }
    }

    async function captureFrameNow() {
      if (capturing) return;
      setCapturing(true);
      setError(null);
      try {
        let frame = 0;
        try {
          frame = Math.max(0, Math.round(playback!.editor.getSnapshot().frame));
        } catch {
          frame = 0;
        }
        const res = await remote.compositionGuides.captureCoverFrame({ frame });
        if (!res.ok) throw res.error;
        setCapturedImg({
          frame: res.value.frame,
          src: `data:${res.value.mimeType};base64,${res.value.base64Png}`,
        });
      } catch (err) {
        setError(localizeHostMessage(err instanceof Error ? err.message : String(err)));
      } finally {
        setCapturing(false);
      }
    }

    async function askAiFeedOptimization() {
      if (aiBusy) return;
      setAiBusy(true);
      setError(null);
      setNote(null);
      try {
        const chats = sessionsSnap.chats;
        const chatId = chats[0]?.chatId ?? (await sessions!.create());
        const promptText = [
          `请针对当前选择的平台信息流卡片（${activeFeedSpec.name} ${activeFeedSpec.aspectLabel}，标题最多 ${activeFeedSpec.titleLines} 行截断），优化我当前视频的标题与封面构图建议：`,
          `- 当前拟定封面/信息流标题：${JSON.stringify(effectiveCoverTitle)}`,
          `- 工程画幅：${compW}×${compH}（时间线：${timeline?.name || "未命名"}）`,
          `- 关注重点：${activeFeedSpec.titleLines === 1 ? "单行截断前 12 字核心钩子" : "前 2 行核心钩子与信息密度"}、${activeFeedSpec.aspectLabel} 裁切下主体构图、封面大字避开角标/时长区域。`,
          "请给出 3 组可直接使用的爆款标题变体，以及封面主体/花字的调整建议。",
        ].join("\n");
        const result = await sessions!.using(
          chatId,
          { source: "chatcut.composition-guides.feed", signal: ctx.signal },
          async (ref) => {
            const binding = await ref.ready;
            return binding.session.prompt([{ type: "text", text: promptText }], "queue");
          },
        );
        if (!result.ok) throw result.error;
        setNote(t("已将信息流封面与标题发给AI生成优化建议"));
      } catch (err) {
        setError(`${t("发送失败")}: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setAiBusy(false);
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
        const keyItems = collectKeyItems(snap);
        const fullCanvasItems = keyItems.filter((item) => item.fullCanvas);
        const keyItemLines = keyItems.length
          ? keyItems
              .slice(0, 40)
              .map(
                (item) =>
                  `- ${item.label} id=${item.id} type=${item.type} text=${JSON.stringify(item.text)} 帧 ${item.startFrame}-${item.startFrame + Math.max(0, item.durationFrames - 1)} rect={x:${Math.round(item.rect.x)},y:${Math.round(item.rect.y)},w:${Math.round(item.rect.w)},h:${Math.round(item.rect.h)}}（合成像素）${item.fullCanvas ? "【全屏 MG 画布：矩形未参与碰撞计算，请以实际帧内部文字/图形位置为准】" : ""}`,
              )
              .join("\n")
          : "- 当前时间线没有字幕/文字/MG/SVG 图层（注意：视频画面内烘焙的文字/人脸插件无法检测，请查看实际帧）";
        const warningLines = warnings.length
          ? warnings
              .map(
                (w) =>
                  `- ${w.itemLabel}：${w.kind === "safe-zone" ? "超出安全区" : `与「${w.zoneLabel}」(${w.severity}) 重叠`} @ 帧 ${w.frame} (${formatTime(w.frame, fps)})`,
              )
              .join("\n")
          : "- 插件本地未检测到字幕/文字/MG 元素与遮挡区/安全区的矩形碰撞（不代表画面主体安全，请务必检查实际帧中的人脸/主体/烘焙字幕）";
        const videoViewport = {
          x: Number((layout.video.x / layout.viewportW).toFixed(4)),
          y: Number((layout.video.y / layout.viewportH).toFixed(4)),
          w: Number((layout.video.w / layout.viewportW).toFixed(4)),
          h: Number((layout.video.h / layout.viewportH).toFixed(4)),
        };
        let playheadFrame = 0;
        try {
          playheadFrame = Math.max(
            0,
            Math.round(playback!.editor.getSnapshot().frame),
          );
        } catch {
          // playback may be unavailable while switching projects
        }
        const promptLines = [
          `请对当前时间线发布到「${profile.name} ${profile.ratioLabel}（${activeDevice.name} ${activeDeviceResolution}）」做平台遮挡审查，并直接执行安全的调整。`,
          "",
          "【平台与播放策略】",
          `- 屏幕：${profile.name} ${profile.ratioLabel}（${profile.referenceFrame}）`,
          `- 预览设备：${activeDevice.name}（${activeDeviceResolution}，${layout.kind === "crop-x" || layout.kind === "crop-y" ? "cover 裁切" : "contain 适配"}）`,
          `- 播放适配：${playbackText}`,
          `- 视频内容在平台视口中的区域（0..1）：${JSON.stringify(videoViewport)}`,
          `- 安全区（视口 0..1）：${JSON.stringify(profile.safeZone)}`,
          `- 平台 UI 遮挡区（视口 0..1，blocking 必须避开）：${JSON.stringify(
            profile.zones.map((z) => ({
              id: z.id,
              label: z.label,
              severity: z.severity,
              rect: z.rect,
              description: z.description,
            })),
          )}`,
          "",
          "【审查重点（按优先级）】",
          "1. 字幕/标题/文字/MG：是否被 blocking 遮挡区盖住，或超出绿色安全区。",
          "2. 人脸、人物主体、关键动作/产品：是否被平台 UI 遮挡区覆盖或超出安全区。插件没有本地人脸/主体识别能力；请使用你能访问的项目/时间线/帧工具实际查看画面（至少覆盖当前播放头附近和关键片段），不要只依赖插件的矩形碰撞列表。",
          "3. 区分平台 UI 与黑边：平台在视频外黑边上的 UI 不会遮挡视频内容，只判断与视频区域重叠的遮挡区。",
          "",
          "【插件本地检测结果（仅覆盖字幕/文字/MG/SVG 图层矩形，不含人脸/视频内烘焙内容）】",
          `- 当前播放头：第 ${playheadFrame} 帧（${formatTime(playheadFrame, fps)}），时间线 ${compW}×${compH} @ ${fps}fps`,
          `- 碰撞/安全区告警：\n${warningLines}`,
          fullCanvasItems.length > 0
            ? `- 全屏 MG 提示：检测到 ${fullCanvasItems.length} 个全屏 MG 画布，插件不把整个画布矩形当作可见内容（因此不会据此报遮挡）；请务必查看实际帧确认其内部文字/图形是否被平台 UI 遮挡。`
            : null,
          `- 关键图层列表（合成像素坐标）：\n${keyItemLines.slice(0, 6000)}`,
          "",
          "【执行规则】",
          "- 可通过移动/缩放字幕、文字、MG 解决的遮挡：直接调整到当前平台安全区内并避开遮挡区；保持文案、字体大小与风格尽量不变，不要盖住人脸/主体。",
          "- 人脸/人物主体落入遮挡区：不要裁切或简单搬运人物；指出时间段与被覆盖区域，给出取景/构图调整建议；若工具支持且能最小幅度安全调整，可执行并说明。",
          "- 不要修改音频、时长、字幕文案，不要套用未给出的其他平台规范。",
          "- 最后输出：①已调整项（图层/时间/调整内容）；②仍需人工确认的人脸/主体遮挡项（时间点+遮挡区）；③无法查看帧时明确说明限制，不要编造人脸检测结果。",
        ].filter((line): line is string => line !== null);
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

    async function playbackForFrame(frame: number) {
      try {
        await playback!.editor.seek(frame);
      } catch {
        // playback may be unavailable while switching projects
      }
    }

    const activeFeedSpec = resolveFeedMockupForPlatform(state.platform);
    const activeFeedSlot =
      (activeFeedSpec.defaultSlotIndex + feedSlotOffset) %
      activeFeedSpec.totalSlots;

    useEffect(() => {
      if (!state.configured) return;
      if (panelTab !== "feed" && panelTab !== "compare") return;
      if (capturedImg || capturing || autoCapturedRef.current) return;
      autoCapturedRef.current = true;
      void captureFrameNow();
    }, [state.configured, panelTab, capturedImg, capturing]);

    if (!state.configured) {
      return (
        <div
          className="bg-background text-text-primary flex h-full w-full min-h-0 items-center justify-center overflow-y-auto overflow-x-hidden p-5"
          ref={rootRef}
        >
          <div className="border-divider bg-surface-overlay w-full max-w-md space-y-4 rounded-xl border p-5">
            <div className="space-y-1 text-center">
              <div className="bg-surface-elevated text-text-secondary mx-auto flex h-11 w-11 items-center justify-center rounded-full text-lg">
                ▣
              </div>
              <h2 className="text-ui-title mt-2 font-medium">{t("空标题")}</h2>
              <p className="text-text-secondary text-ui-caption leading-relaxed">
                {t("空说明")}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-text-secondary text-[11px]">{t("平台")}</span>
                <select
                  aria-label={t("平台")}
                  className="border-divider bg-background text-text-primary focus:border-text-secondary w-full rounded-md border px-2.5 py-2 text-xs outline-none"
                  onChange={(event) =>
                    void update({ ...state, platform: event.target.value })
                  }
                  title={platformSelectTitle}
                  value={state.platform}
                >
                  {getPlatformOptions().map((item) => (
                    <option key={item.id} value={item.id}>
                      {formatPlatformOptionLabel(item)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-text-secondary text-[11px]">{t("预览设备")}</span>
                <select
                  aria-label={t("预览设备")}
                  className="border-divider bg-background text-text-primary focus:border-text-secondary w-full rounded-md border px-2.5 py-2 text-xs outline-none"
                  onChange={(event) =>
                    void update({ ...state, device: event.target.value })
                  }
                  title={deviceSelectTitle}
                  value={activeDevice.id}
                >
                  {DEVICE_PROFILES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {formatDeviceOptionLabel(item)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {profile.id !== NO_OCCLUSION_ID && (
              <div className="text-text-tertiary text-[11px] leading-relaxed">
                {t(`platform.${profile.id}.summary`)}
              </div>
            )}
            <Button
              className="w-full"
              onClick={() =>
                void update({ ...state, configured: true, visible: true })
              }
              variant="default"
            >
              {t("开始预览")}
            </Button>
            {error && (
              <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-left text-xs">
                {error}
              </div>
            )}
          </div>
        </div>
      );
    }

    const comparePlatforms = normalizeIdList(
      state.comparePlatforms,
      COMPARE_PLATFORM_IDS,
      DEFAULT_COMPARE_PLATFORMS,
    );
    const compareDevices = normalizeIdList(
      state.compareDevices,
      COMPARE_DEVICE_IDS,
      DEFAULT_COMPARE_DEVICES,
    );
    const availableComparePlatforms = PLATFORM_PROFILES.filter(
      (p) => !comparePlatforms.includes(p.id),
    );
    const availableCompareDevices = DEVICE_PROFILES.filter(
      (d) => !compareDevices.includes(d.id),
    );
    const isDefaultMatrix =
      comparePlatforms.length === DEFAULT_COMPARE_PLATFORMS.length &&
      comparePlatforms.every((id, idx) => id === DEFAULT_COMPARE_PLATFORMS[idx]) &&
      compareDevices.length === DEFAULT_COMPARE_DEVICES.length &&
      compareDevices.every((id, idx) => id === DEFAULT_COMPARE_DEVICES[idx]);

    const addComparePlatform = (pid: string) => {
      if (!COMPARE_PLATFORM_IDS.includes(pid) || comparePlatforms.includes(pid)) return;
      void update({ ...state, comparePlatforms: [...comparePlatforms, pid] });
    };
    const removeComparePlatform = (pid: string) => {
      if (comparePlatforms.length <= 1) return;
      void update({
        ...state,
        comparePlatforms: comparePlatforms.filter((id) => id !== pid),
      });
    };
    const addCompareDevice = (did: string) => {
      if (!COMPARE_DEVICE_IDS.includes(did) || compareDevices.includes(did)) return;
      void update({ ...state, compareDevices: [...compareDevices, did] });
    };
    const removeCompareDevice = (did: string) => {
      if (compareDevices.length <= 1) return;
      void update({
        ...state,
        compareDevices: compareDevices.filter((id) => id !== did),
      });
    };
    const resetCompareMatrix = () => {
      void update({
        ...state,
        comparePlatforms: [...DEFAULT_COMPARE_PLATFORMS],
        compareDevices: [...DEFAULT_COMPARE_DEVICES],
      });
    };

    const visibleWarnings = showAllWarnings
      ? warnings.slice(0, 24)
      : warnings.slice(0, 5);
    const hiddenWarningsCount = Math.min(warnings.length, 24) - visibleWarnings.length;

    return (
      <div
        className="bg-background text-text-primary flex h-full w-full min-h-0 flex-col overflow-hidden"
        ref={rootRef}
        style={
          fullscreen
            ? {
                position: "fixed",
                inset: "40px 0 0 0",
                width: "100vw",
                height: "calc(100vh - 40px)",
                maxWidth: "none",
                maxHeight: "none",
                margin: 0,
                padding: 0,
                border: 0,
                borderTop: "1px solid var(--divider)",
                background: "var(--background)",
                color: "var(--text-primary)",
                zIndex: 99900,
                overflow: "hidden",
                boxSizing: "border-box",
              }
            : undefined
        }
      >
        <div className="flex shrink-0 flex-col gap-2 px-3 pt-3 pb-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="bg-surface-elevated text-text-secondary flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px]">
              ▣
            </span>
            <h2 className="text-ui-body truncate font-medium">{t("标题")}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              disabled={aiBusy || profile.id === NO_OCCLUSION_ID}
              onClick={() => void askAi()}
              size="compact"
              variant="secondary"
            >
              {aiBusy ? t("发送中") : t("让AI检查")}
            </Button>
            <Button
              aria-pressed={fullscreen}
              onClick={() => setFullscreen((prev) => !prev)}
              size="compact"
              title={`${fullscreen ? t("取消全屏") : t("全屏")} (Esc)`}
              variant={fullscreen ? "secondary" : "ghost"}
            >
              {fullscreen ? `⤡ ${t("取消全屏")}` : `⤢ ${t("全屏")}`}
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <select
            aria-label={t("平台")}
            className="border-divider bg-surface-overlay text-text-primary h-7 truncate rounded-md border px-2 text-xs"
            onChange={(event) =>
              void update({ ...state, platform: event.target.value })
            }
            style={headerSelectStyle}
            title={platformSelectTitle}
            value={state.platform}
          >
            {getPlatformOptions().map((item) => (
              <option key={item.id} value={item.id}>
                {formatPlatformOptionLabel(item)}
              </option>
            ))}
          </select>
          <select
            aria-label={t("预览设备")}
            className="border-divider bg-surface-overlay text-text-primary h-7 truncate rounded-md border px-2 text-xs"
            onChange={(event) =>
              void update({ ...state, device: event.target.value })
            }
            style={headerSelectStyle}
            title={deviceSelectTitle}
            value={activeDevice.id}
          >
            {DEVICE_PROFILES.map((item) => (
              <option key={item.id} value={item.id}>
                {formatDeviceOptionLabel(item)}
              </option>
            ))}
          </select>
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

        {!state.visible && panelTab === "stage" && (
          <div className="border-divider bg-surface-overlay text-text-secondary rounded-md border px-2.5 py-1.5 text-[11px] leading-relaxed">
            {t("已隐藏提示")}
          </div>
        )}

        {/* 3-tab switcher */}
        <div className="border-divider bg-surface-overlay flex flex-wrap items-center gap-1 rounded-lg border p-1 text-xs">
          {(
            [
              ["stage", t("播放页安全区")],
              ["compare", t("多平台同屏对比")],
              ["feed", t("信息流封面预览")],
            ] as const
          ).map(([id, label]) => (
            <button
              className={
                panelTab === id
                  ? "bg-surface-elevated text-text-primary rounded-md px-2.5 py-1 text-[11px] font-medium shadow-sm"
                  : "text-text-tertiary hover:text-text-primary rounded-md px-2.5 py-1 text-[11px]"
              }
              key={id}
              onClick={() => setPanelTab(id)}
              type="button"
            >
              {label}
            </button>
          ))}
          {panelTab === "stage" && state.platform !== UNIVERSAL_VERTICAL_ID ? (
            <button
              className="border-divider text-text-secondary hover:text-text-primary ml-auto rounded-md border px-2 py-0.5 text-[10px]"
              onClick={() =>
                void update({ ...state, platform: UNIVERSAL_VERTICAL_ID, visible: true })
              }
              title={t("tip.universal")}
              type="button"
            >
              {t("一键通用竖屏交集")}
            </button>
          ) : null}
          {(panelTab === "compare" || panelTab === "feed") ? (
            <Button
              className="ml-auto"
              disabled={capturing}
              onClick={() => void captureFrameNow()}
              size="compact"
              variant="secondary"
            >
              {capturing
                ? t("抓帧中…")
                : capturedImg
                  ? t("刷新抓帧 ({frame}f)", { frame: capturedImg.frame })
                  : t("捕获当前帧")}
            </Button>
          ) : null}
        </div>

        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3">
        {panelTab === "compare" ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-text-tertiary min-w-0 text-[11px]">
                {t("compare.matrixHint")}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {availableComparePlatforms.length > 0 && (
                  <select
                    aria-label={t("+ 添加平台行")}
                    className="border-divider bg-surface-overlay text-text-primary h-7 rounded-md border px-2 text-[11px]"
                    onChange={(event) => {
                      const val = event.target.value;
                      if (val) addComparePlatform(val);
                    }}
                    value=""
                  >
                    <option value="">{t("+ 添加平台行")}</option>
                    {availableComparePlatforms.map((item) => (
                      <option key={item.id} value={item.id}>
                        {formatPlatformOptionLabel({
                          id: item.id,
                          name: t(`platform.${item.id}.name`),
                          ratioLabel: item.ratioLabel,
                        })}
                      </option>
                    ))}
                  </select>
                )}
                {availableCompareDevices.length > 0 && (
                  <select
                    aria-label={t("+ 添加机型列")}
                    className="border-divider bg-surface-overlay text-text-primary h-7 rounded-md border px-2 text-[11px]"
                    onChange={(event) => {
                      const val = event.target.value;
                      if (val) addCompareDevice(val);
                    }}
                    value=""
                  >
                    <option value="">{t("+ 添加机型列")}</option>
                    {availableCompareDevices.map((item) => (
                      <option key={item.id} value={item.id}>
                        {t(`device.${item.id}.short`)}
                      </option>
                    ))}
                  </select>
                )}
                {!isDefaultMatrix && (
                  <button
                    className="border-divider text-text-secondary hover:bg-surface-elevated hover:text-text-primary h-7 rounded-md border px-2 text-[11px]"
                    onClick={resetCompareMatrix}
                    type="button"
                  >
                    {t("恢复默认")}
                  </button>
                )}
              </div>
            </div>

            <div className="w-full overflow-x-auto pb-1">
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: `128px repeat(${compareDevices.length}, minmax(168px, 210px))`,
                  gap: 8,
                  alignItems: "stretch",
                  minWidth: "max-content",
                }}
              >
                {/* Top-left matrix corner */}
                <div
                  className="bg-background border-divider flex flex-col justify-center rounded-xl border px-2.5 py-2"
                  style={{ position: "sticky", left: 0, zIndex: 10 }}
                >
                  <span className="text-text-secondary text-[11px] font-medium">
                    {t("平台 \\ 机型")}
                  </span>
                  <span className="text-text-tertiary text-[10px] tabular-nums">
                    {comparePlatforms.length}×{compareDevices.length}
                  </span>
                </div>

                {/* Column headers (devices) */}
                {compareDevices.map((did) => {
                  const dev = resolveDeviceProfile(did);
                  return (
                    <div
                      className="border-divider bg-surface-overlay flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2"
                      key={`col-${did}`}
                      title={t(`device.${dev.id}.hint`)}
                    >
                      <span className="text-text-primary min-w-0 truncate text-[11px] font-medium">
                        {t(`device.${dev.id}.short`)}
                      </span>
                      {compareDevices.length > 1 && (
                        <button
                          aria-label={t("移除机型列")}
                          className="text-text-tertiary hover:bg-surface-elevated hover:text-text-primary flex h-4 w-4 shrink-0 items-center justify-center rounded text-xs leading-none"
                          onClick={() => removeCompareDevice(did)}
                          title={t("移除机型列")}
                          type="button"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Matrix rows (platforms) */}
                {comparePlatforms.map((pid) => {
                  const rawP = resolvePlatformProfile(pid, compW, compH);
                  const rowMaxH = rawP.ratio > 1 ? 128 : 196;
                  const rowMaxW = 160;
                  return (
                    <Fragment key={`row-${pid}`}>
                      {/* Sticky left row header (platform) */}
                      <div
                        className="border-divider bg-surface-overlay flex flex-col justify-between gap-2 rounded-xl border p-2.5"
                        style={{ position: "sticky", left: 0, zIndex: 10 }}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-text-primary text-xs font-medium leading-snug">
                            {t(`platform.${pid}.name`)}
                          </span>
                          {comparePlatforms.length > 1 && (
                            <button
                              aria-label={t("移除平台行")}
                              className="text-text-tertiary hover:bg-surface-elevated hover:text-text-primary flex h-4 w-4 shrink-0 items-center justify-center rounded text-xs leading-none"
                              onClick={() => removeComparePlatform(pid)}
                              title={t("移除平台行")}
                              type="button"
                            >
                              ×
                            </button>
                          )}
                        </div>
                        <div className="flex flex-col gap-0.5 text-[10px]">
                          <span className="bg-surface-elevated text-text-secondary w-fit rounded px-1.5 py-0.5 font-medium tabular-nums">
                            {rawP.ratioLabel}
                          </span>
                          <span className="text-text-tertiary tabular-nums">
                            {rawP.referenceFrame}
                          </span>
                        </div>
                      </div>

                      {/* Cells (platform × device) */}
                      {compareDevices.map((did) => {
                        const dev = resolveDeviceProfile(did);
                        const p = getAdjustedPlatformProfile(rawP, {
                          expandedCaption: state.expandedCaption,
                          commerceCart: state.commerceCart,
                          adMode: state.adMode,
                          device: dev,
                        });
                        const cellLayout = computePlaybackLayout(compW, compH, p);
                        const pWarnings = computeWarnings(snap, p);
                        const selected =
                          state.platform === pid && state.device === did;
                        const screenW =
                          rowMaxW / rowMaxH > p.ratio
                            ? rowMaxH * p.ratio
                            : rowMaxW;
                        const screenH =
                          rowMaxW / rowMaxH > p.ratio
                            ? rowMaxH
                            : rowMaxW / p.ratio;
                        return (
                          <button
                            className={`border-divider bg-surface-overlay flex flex-col gap-1.5 rounded-xl border p-2 text-left transition-colors ${selected ? "ring-primary ring-2" : "hover:bg-surface-elevated"}`}
                            key={`${pid}::${did}`}
                            onClick={() =>
                              void update({
                                ...state,
                                platform: pid,
                                device: did,
                                visible: true,
                              })
                            }
                            type="button"
                          >
                            <div className="flex items-center justify-between gap-1 text-[10px]">
                              <span className="text-text-tertiary tabular-nums">
                                {p.ratioLabel}
                              </span>
                              <span
                                className={
                                  pWarnings.length > 0
                                    ? "text-destructive font-medium"
                                    : "text-success font-medium"
                                }
                              >
                                {pWarnings.length > 0
                                  ? t("{n} 碰撞", { n: pWarnings.length })
                                  : t("安全短")}
                              </span>
                            </div>
                            <div
                              className="flex w-full items-center justify-center overflow-hidden rounded-lg"
                              style={{
                                height: rowMaxH + 12,
                                padding: 6,
                                boxSizing: "border-box",
                                background:
                                  "linear-gradient(180deg, #f8fafc 0%, #e9eef4 100%)",
                                border: "1px solid rgba(148,163,184,0.25)",
                              }}
                            >
                              <div
                                style={{
                                  position: "relative",
                                  width: screenW,
                                  height: screenH,
                                  flexShrink: 0,
                                  backgroundColor: "#000",
                                  overflow: "hidden",
                                  borderRadius: Math.max(
                                    4,
                                    Math.round(dev.borderRadius * 0.55),
                                  ),
                                  border: `${Math.max(1, Math.min(2, dev.bezelPx))}px solid rgba(15,23,42,${dev.id === DEFAULT_DEVICE_ID ? 0.3 : 0.82})`,
                                  boxSizing: "border-box",
                                }}
                              >
                                {capturedImg ? (
                                  <div
                                    style={{
                                      position: "absolute",
                                      left: `${(cellLayout.video.x / cellLayout.viewportW) * 100}%`,
                                      top: `${(cellLayout.video.y / cellLayout.viewportH) * 100}%`,
                                      width: `${(cellLayout.video.w / cellLayout.viewportW) * 100}%`,
                                      height: `${(cellLayout.video.h / cellLayout.viewportH) * 100}%`,
                                      overflow: "hidden",
                                      backgroundColor: "#000",
                                    }}
                                  >
                                    <img
                                      alt=""
                                      src={capturedImg.src}
                                      style={{
                                        width: "100%",
                                        height: "100%",
                                        display: "block",
                                      }}
                                    />
                                  </div>
                                ) : (
                                  <div className="text-text-tertiary flex h-full w-full items-center justify-center px-1 text-center text-[9px] leading-tight">
                                    {t("点击右上角捕获当前帧")}
                                  </div>
                                )}
                                {p.zones.map((z) => (
                                  <div
                                    key={z.id}
                                    style={{
                                      position: "absolute",
                                      left: `${z.rect.x * 100}%`,
                                      top: `${z.rect.y * 100}%`,
                                      width: `${z.rect.w * 100}%`,
                                      height: `${z.rect.h * 100}%`,
                                      backgroundColor:
                                        z.severity === "blocking"
                                          ? "rgba(239,68,68,0.28)"
                                          : "rgba(245,158,11,0.22)",
                                      border: `1px solid ${z.severity === "blocking" ? "rgba(239,68,68,0.7)" : "rgba(245,158,11,0.6)"}`,
                                      pointerEvents: "none",
                                    }}
                                  />
                                ))}
                                <div
                                  style={{
                                    position: "absolute",
                                    left: `${p.safeZone.x * 100}%`,
                                    top: `${p.safeZone.y * 100}%`,
                                    width: `${p.safeZone.w * 100}%`,
                                    height: `${p.safeZone.h * 100}%`,
                                    border: "1.5px dashed rgba(16,185,129,0.92)",
                                    backgroundColor: "rgba(16,185,129,0.06)",
                                    pointerEvents: "none",
                                  }}
                                />
                                {mockEnabled &&
                                  p.uiElements.map((element) => {
                                    const resolved = resolveUiElementDisplay(
                                      element,
                                      p.id,
                                      mockContent,
                                    );
                                    if (!resolved.isCustom) return null;
                                    if (
                                      element.kind === "icon" &&
                                      element.role === "avatar"
                                    ) {
                                      return (
                                        <div
                                          key={element.id}
                                          style={{
                                            position: "absolute",
                                            left: `${element.x * 100}%`,
                                            top: `${element.y * 100}%`,
                                            width: `${element.size * 100}%`,
                                            aspectRatio: "1 / 1",
                                            transform: "translate(-50%, -50%)",
                                            borderRadius: "50%",
                                            border:
                                              "1px solid rgba(255,255,255,0.92)",
                                            overflow: "hidden",
                                            background:
                                              "linear-gradient(135deg, #334155, #0f172a)",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            color: "#fff",
                                            fontSize: 7,
                                            fontWeight: 700,
                                            pointerEvents: "none",
                                          }}
                                        >
                                          {resolved.avatarUrl ? (
                                            <img
                                              alt=""
                                              src={resolved.avatarUrl}
                                              style={{
                                                width: "100%",
                                                height: "100%",
                                                objectFit: "cover",
                                                display: "block",
                                              }}
                                            />
                                          ) : (
                                            resolved.avatarInitial ||
                                            t("avatar.me")
                                          )}
                                        </div>
                                      );
                                    }
                                    if (element.kind === "pill") {
                                      return (
                                        <div
                                          key={element.id}
                                          style={{
                                            position: "absolute",
                                            left: `${(element.x - element.w / 2) * 100}%`,
                                            top: `${(element.y - element.h / 2) * 100}%`,
                                            width: `${element.w * 100}%`,
                                            height: `${element.h * 100}%`,
                                            borderRadius: 3,
                                            backgroundColor:
                                              "rgba(15,23,42,0.74)",
                                            color: "#fff",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: 2,
                                            padding: "0 2px",
                                            boxSizing: "border-box",
                                            overflow: "hidden",
                                            whiteSpace: "nowrap",
                                            textOverflow: "ellipsis",
                                            fontSize: 6.5,
                                            fontWeight:
                                              element.role === "author"
                                                ? 700
                                                : 500,
                                            pointerEvents: "none",
                                          }}
                                        >
                                          {resolved.showInlineAvatar && (
                                            <span
                                              style={{
                                                width: 8,
                                                height: 8,
                                                borderRadius: "50%",
                                                overflow: "hidden",
                                                background: "#334155",
                                                display: "inline-flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                fontSize: 5.5,
                                                flexShrink: 0,
                                              }}
                                            >
                                              {resolved.avatarUrl ? (
                                                <img
                                                  alt=""
                                                  src={resolved.avatarUrl}
                                                  style={{
                                                    width: "100%",
                                                    height: "100%",
                                                    objectFit: "cover",
                                                    display: "block",
                                                  }}
                                                />
                                              ) : (
                                                resolved.avatarInitial ||
                                                t("avatar.me")
                                              )}
                                            </span>
                                          )}
                                          <span
                                            style={{
                                              overflow: "hidden",
                                              textOverflow: "ellipsis",
                                            }}
                                          >
                                            {localizeResolvedAuthorSuffix(
                                              p.id,
                                              resolved.text,
                                            )}
                                          </span>
                                        </div>
                                      );
                                    }
                                    return null;
                                  })}
                                {/* Miniature hardware chrome */}
                                {dev.cutout === "dynamic-island" &&
                                  p.ratio <= 1 && (
                                    <div
                                      style={{
                                        position: "absolute",
                                        left: "50%",
                                        top: "1.6%",
                                        width: "28%",
                                        height: "3%",
                                        minHeight: 4,
                                        maxHeight: 8,
                                        transform: "translateX(-50%)",
                                        borderRadius: 999,
                                        backgroundColor: "#050507",
                                        pointerEvents: "none",
                                        zIndex: 5,
                                      }}
                                    />
                                  )}
                                {dev.cutout === "punch-hole" &&
                                  p.ratio <= 1 && (
                                    <div
                                      style={{
                                        position: "absolute",
                                        left: "50%",
                                        top: "1.8%",
                                        width: 4,
                                        height: 4,
                                        transform: "translateX(-50%)",
                                        borderRadius: 999,
                                        backgroundColor: "#050507",
                                        boxShadow:
                                          "0 0 0 1px rgba(255,255,255,0.22)",
                                        pointerEvents: "none",
                                        zIndex: 5,
                                      }}
                                    />
                                  )}
                                {dev.cutout === "fold-crease" && (
                                  <div
                                    style={{
                                      position: "absolute",
                                      left: "50%",
                                      top: 0,
                                      bottom: 0,
                                      width: 2,
                                      transform: "translateX(-50%)",
                                      background:
                                        "linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent)",
                                      pointerEvents: "none",
                                      zIndex: 4,
                                    }}
                                  />
                                )}
                                {dev.cutout === "browser-bar" && (
                                  <div
                                    style={{
                                      position: "absolute",
                                      left: 0,
                                      right: 0,
                                      top: 0,
                                      height: "4.8%",
                                      minHeight: 6,
                                      maxHeight: 10,
                                      backgroundColor: "rgba(15,23,42,0.9)",
                                      borderBottom:
                                        "1px solid rgba(148,163,184,0.25)",
                                      pointerEvents: "none",
                                      zIndex: 5,
                                    }}
                                  />
                                )}
                                {dev.hasAndroidNav && p.ratio <= 1 && (
                                  <div
                                    style={{
                                      position: "absolute",
                                      left: 0,
                                      right: 0,
                                      bottom: 0,
                                      height: "6.5%",
                                      minHeight: 6,
                                      maxHeight: 10,
                                      backgroundColor: "rgba(0,0,0,0.58)",
                                      pointerEvents: "none",
                                      zIndex: 5,
                                    }}
                                  />
                                )}
                                {dev.hasHomeBar && (
                                  <div
                                    style={{
                                      position: "absolute",
                                      left: "50%",
                                      bottom: "1.6%",
                                      width: "36%",
                                      height: 2,
                                      transform: "translateX(-50%)",
                                      borderRadius: 999,
                                      backgroundColor: "rgba(255,255,255,0.8)",
                                      pointerEvents: "none",
                                      zIndex: 5,
                                    }}
                                  />
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        ) : panelTab === "feed" ? (
          (() => {
            const feedAuthorName =
              state.mockAuthor.trim().replace(/^@+/, "") || t("创作者示例");
            const feedAuthorInitial =
              [...feedAuthorName][0] || t("avatar.me");
            const feedTitleText = effectiveCoverTitle || t("请输入标题…");
            const hasRealAvatar = Boolean(state.mockAvatarUrl.trim());
            const renderFeedAvatar = (size: number) => (
              <span
                style={{
                  width: size,
                  height: size,
                  borderRadius: "50%",
                  overflow: "hidden",
                  background: "linear-gradient(135deg, #334155, #0f172a)",
                  color: "#fff",
                  fontSize: Math.max(7, Math.round(size * 0.48)),
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {hasRealAvatar ? (
                  <img
                    alt=""
                    src={state.mockAvatarUrl.trim()}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                ) : (
                  feedAuthorInitial
                )}
              </span>
            );
            const renderRealCover = (aspectRatio: number) => (
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  aspectRatio: `${aspectRatio}`,
                  overflow: "hidden",
                  backgroundColor: "#0f172a",
                }}
              >
                {capturedImg ? (
                  <img
                    alt=""
                    src={capturedImg.src}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center px-2 text-center text-[10px]"
                    style={{ color: "#cbd5e1" }}
                  >
                    {capturing
                      ? t("抓帧中…")
                      : t("点上方「捕获当前帧」预览裁切效果")}
                  </div>
                )}
                {activeFeedSpec.overlayStyle === "xhs" && (
                  <span
                    style={{
                      position: "absolute",
                      right: 6,
                      top: 6,
                      padding: "1px 5px",
                      borderRadius: 999,
                      backgroundColor: "rgba(0,0,0,0.48)",
                      color: "#fff",
                      fontSize: 9,
                      fontWeight: 600,
                    }}
                  >
                    {activeFeedSpec.badgeText}
                  </span>
                )}
                {activeFeedSpec.overlayStyle === "wx" && (
                  <span
                    style={{
                      position: "absolute",
                      right: 6,
                      bottom: 6,
                      padding: "1px 5px",
                      borderRadius: 4,
                      backgroundColor: "rgba(0,0,0,0.58)",
                      color: "#fff",
                      fontSize: 9,
                      fontWeight: 600,
                    }}
                  >
                    {activeFeedSpec.badgeText}
                  </span>
                )}
                {activeFeedSpec.overlayStyle === "youtube" && (
                  <span
                    style={{
                      position: "absolute",
                      right: 6,
                      bottom: 6,
                      padding: "1px 5px",
                      borderRadius: 4,
                      backgroundColor: "rgba(0,0,0,0.8)",
                      color: "#fff",
                      fontSize: 10,
                      fontWeight: 600,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {activeFeedSpec.badgeText}
                  </span>
                )}
                {activeFeedSpec.overlayStyle === "bili" && (
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      padding: "12px 7px 5px",
                      background:
                        "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.72) 100%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      color: "#fff",
                      fontSize: 10,
                      fontWeight: 500,
                    }}
                  >
                    <span>▷ 12.4万 · 382</span>
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>
                      {activeFeedSpec.badgeText}
                    </span>
                  </div>
                )}
                {(activeFeedSpec.overlayStyle === "douyin-grid" ||
                  activeFeedSpec.overlayStyle === "ig-reels") && (
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      padding: "16px 5px 5px",
                      background:
                        "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.68) 100%)",
                      color: "#fff",
                      display: "flex",
                      flexDirection: "column",
                      gap: 1,
                    }}
                  >
                    {activeFeedSpec.overlayStyle === "douyin-grid" &&
                      coverTitleOverride !== null && (
                        <span
                          style={{
                            fontSize: 8.5,
                            lineHeight: 1.2,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {feedTitleText}
                        </span>
                      )}
                    <span style={{ fontSize: 9.5, fontWeight: 600 }}>
                      {activeFeedSpec.badgeText}
                    </span>
                  </div>
                )}
                {activeFeedSpec.overlayStyle === "yt-shorts" && (
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      padding: "20px 6px 6px",
                      background:
                        "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.78) 100%)",
                      color: "#fff",
                      display: "flex",
                      flexDirection: "column",
                      gap: 2,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 9.5,
                        fontWeight: 600,
                        lineHeight: 1.22,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {feedTitleText}
                    </span>
                    <span style={{ fontSize: 8.5, opacity: 0.88 }}>
                      {t("feed.shortsViews")}
                    </span>
                  </div>
                )}
              </div>
            );
            const isTightGrid =
              activeFeedSpec.overlayStyle === "douyin-grid" ||
              activeFeedSpec.overlayStyle === "ig-reels";
            const isShorts = activeFeedSpec.overlayStyle === "yt-shorts";
            const xhsAltRatios = [4 / 5, 3 / 4, 1, 3 / 4, 4 / 5, 1];
            const mobileSlots = Array.from(
              { length: activeFeedSpec.totalSlots },
              (_, i) => i,
            );

            return (
              <div className="space-y-3">
                {/* Top Feed controls */}
                <div className="border-divider bg-surface-overlay space-y-2.5 rounded-xl border p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {FEED_MOCKUPS.map((spec) => {
                        const active = spec.id === activeFeedSpec.id;
                        return (
                          <button
                            className={
                              active
                                ? "bg-surface-elevated text-text-primary border-divider rounded-md border px-2 py-1 text-[11px] font-medium shadow-sm"
                                : "text-text-tertiary hover:text-text-primary hover:bg-surface-elevated/60 rounded-md border border-transparent px-2 py-1 text-[11px]"
                            }
                            key={spec.id}
                            onClick={() => {
                              setFeedSlotOffset(0);
                              void update({
                                ...state,
                                platform: spec.platformId,
                              });
                            }}
                            title={`${t(`feed.${spec.id}.name`)} · ${t(`feed.${spec.id}.aspect`)}`}
                            type="button"
                          >
                            {t(`platform.${spec.platformId}.name`)}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="bg-surface-elevated text-text-secondary rounded px-1.5 py-0.5 text-[10px]">
                        {t(`feed.${activeFeedSpec.id}.aspect`)}
                      </span>
                      <button
                        className="border-divider text-text-secondary hover:bg-surface-elevated hover:text-text-primary rounded-md border px-2 py-0.5 text-[10.5px]"
                        onClick={() => setFeedSlotOffset((n) => n + 1)}
                        type="button"
                      >
                        {t("feed.shuffleSlot")}
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-text-secondary shrink-0 text-xs">
                      {t("封面/信息流标题：")}
                    </span>
                    <input
                      className="border-divider bg-background text-text-primary min-w-0 flex-1 rounded-md border px-2.5 py-1 text-xs outline-none"
                      onChange={(e) => setCoverTitleOverride(e.target.value)}
                      placeholder={t("输入拟定发布标题以预览 1–2 行截断效果…")}
                      value={effectiveCoverTitle}
                    />
                    {coverTitleOverride !== null && state.mockCaption.trim() && (
                      <button
                        className="border-divider text-text-secondary hover:text-text-primary shrink-0 rounded-md border px-2 py-1 text-[10.5px]"
                        onClick={() => setCoverTitleOverride(null)}
                        type="button"
                      >
                        {t("同步模拟文案")}
                      </button>
                    )}
                    <Button
                      disabled={aiBusy}
                      onClick={() => void askAiFeedOptimization()}
                      size="compact"
                      variant="secondary"
                    >
                      {aiBusy ? t("发送中") : t("✦ 让 AI 优化封面/标题")}
                    </Button>
                  </div>
                  <div className="text-text-tertiary text-[10.5px]">
                    {t("feed.hint")}
                  </div>
                </div>

                {/* Real in-context Feed showcase */}
                <div
                  className="flex w-full justify-center rounded-xl border border-slate-200/80 px-3 py-4"
                  style={{ backgroundColor: "#f1f5f9" }}
                >
                  {activeFeedSpec.viewportKind === "mobile" ? (
                    <div
                      style={{
                        width: "100%",
                        maxWidth: 380,
                        borderRadius: 24,
                        border: "2px solid rgba(15,23,42,0.82)",
                        backgroundColor: isTightGrid ? "#ffffff" : "#f3f4f6",
                        overflow: "hidden",
                        boxShadow: "0 10px 28px rgba(15,23,42,0.14)",
                        color: "#0f172a",
                      }}
                    >
                      {/* Mobile status bar */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "7px 14px 5px",
                          backgroundColor: "#ffffff",
                          fontSize: 10,
                          fontWeight: 700,
                          color: "#0f172a",
                        }}
                      >
                        <span>9:41</span>
                        <span
                          style={{
                            width: 68,
                            height: 15,
                            borderRadius: 999,
                            backgroundColor: "#0f172a",
                          }}
                        />
                        <span
                          style={{
                            width: 16,
                            height: 8,
                            borderRadius: 2,
                            border: "1px solid #0f172a",
                            backgroundColor: "#0f172a",
                          }}
                        />
                      </div>

                      {/* Platform-specific mobile top chrome */}
                      {activeFeedSpec.overlayStyle === "xhs" && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "6px 14px 8px",
                            backgroundColor: "#ffffff",
                            borderBottom: "1px solid #e5e7eb",
                            fontSize: 12,
                          }}
                        >
                          <span style={{ color: "#94a3b8", fontSize: 12 }}>☰</span>
                          <div style={{ display: "flex", gap: 18 }}>
                            <span style={{ color: "#64748b" }}>
                              {t("feed.tabFollow")}
                            </span>
                            <span
                              style={{
                                fontWeight: 700,
                                color: "#0f172a",
                                borderBottom: "2px solid #ff2442",
                                paddingBottom: 2,
                              }}
                            >
                              {t("feed.tabDiscover")}
                            </span>
                            <span style={{ color: "#64748b" }}>
                              {t("feed.tabNearby")}
                            </span>
                          </div>
                          <span style={{ color: "#64748b", fontSize: 12 }}>⌕</span>
                        </div>
                      )}
                      {activeFeedSpec.overlayStyle === "wx" && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "6px 14px 8px",
                            backgroundColor: "#ffffff",
                            borderBottom: "1px solid #e5e7eb",
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        >
                          <span style={{ color: "#475569" }}>←</span>
                          <span>{t("platform.wechat-channels.name")}</span>
                          <span style={{ color: "#475569" }}>⌕</span>
                        </div>
                      )}
                      {(activeFeedSpec.overlayStyle === "douyin-grid" ||
                        activeFeedSpec.overlayStyle === "ig-reels") && (
                        <div
                          style={{
                            backgroundColor: "#ffffff",
                            borderBottom: "1px solid #e5e7eb",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              padding: "8px 14px",
                            }}
                          >
                            {renderFeedAvatar(36)}
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                @{feedAuthorName}
                              </div>
                              <div
                                style={{
                                  display: "flex",
                                  gap: 8,
                                  marginTop: 5,
                                }}
                              >
                                <span
                                  style={{
                                    width: 44,
                                    height: 6,
                                    borderRadius: 99,
                                    backgroundColor: "#e2e8f0",
                                  }}
                                />
                                <span
                                  style={{
                                    width: 34,
                                    height: 6,
                                    borderRadius: 99,
                                    backgroundColor: "#e2e8f0",
                                  }}
                                />
                                <span
                                  style={{
                                    width: 38,
                                    height: 6,
                                    borderRadius: 99,
                                    backgroundColor: "#e2e8f0",
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                activeFeedSpec.overlayStyle === "ig-reels"
                                  ? "repeat(3, 1fr)"
                                  : "repeat(2, 1fr)",
                              textAlign: "center",
                              fontSize: 11,
                              color: "#64748b",
                            }}
                          >
                            {activeFeedSpec.overlayStyle === "ig-reels" ? (
                              <>
                                <span style={{ padding: "6px 0" }}>⊞</span>
                                <span
                                  style={{
                                    padding: "6px 0",
                                    fontWeight: 700,
                                    color: "#0f172a",
                                    borderBottom: "2px solid #0f172a",
                                  }}
                                >
                                  Reels
                                </span>
                                <span style={{ padding: "6px 0" }}>◎</span>
                              </>
                            ) : (
                              <>
                                <span
                                  style={{
                                    padding: "6px 0",
                                    fontWeight: 700,
                                    color: "#0f172a",
                                    borderBottom: "2px solid #0f172a",
                                  }}
                                >
                                  {t("feed.tabWorks")}
                                </span>
                                <span style={{ padding: "6px 0" }}>
                                  {t("feed.tabLikes")}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                      {activeFeedSpec.overlayStyle === "yt-shorts" && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "6px 14px 8px",
                            backgroundColor: "#ffffff",
                            borderBottom: "1px solid #e5e7eb",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              fontSize: 13,
                              fontWeight: 700,
                            }}
                          >
                            <span
                              style={{
                                width: 14,
                                height: 14,
                                borderRadius: 4,
                                backgroundColor: "#ef4444",
                                color: "#fff",
                                fontSize: 8,
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              ▶
                            </span>
                            <span>Shorts</span>
                          </div>
                          <span style={{ color: "#64748b", fontSize: 12 }}>⌕</span>
                        </div>
                      )}

                      {/* Mobile feed grid */}
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: `repeat(${activeFeedSpec.columns}, minmax(0, 1fr))`,
                          gap: isTightGrid ? 2 : 8,
                          padding: isTightGrid ? 2 : 8,
                          alignItems: "start",
                        }}
                      >
                        {mobileSlots.map((idx) => {
                          const isUser = idx === activeFeedSlot;
                          if (isTightGrid) {
                            return isUser ? (
                              <div
                                key={idx}
                                style={{
                                  position: "relative",
                                  overflow: "hidden",
                                  outline: "2px solid #2563eb",
                                  outlineOffset: -2,
                                }}
                              >
                                {renderRealCover(activeFeedSpec.aspectRatio)}
                              </div>
                            ) : (
                              <div
                                key={idx}
                                style={{
                                  aspectRatio: `${activeFeedSpec.aspectRatio}`,
                                  backgroundColor: "#ffffff",
                                  border: "1px solid #e2e8f0",
                                  boxSizing: "border-box",
                                }}
                              />
                            );
                          }
                          if (isShorts) {
                            return isUser ? (
                              <div
                                key={idx}
                                style={{
                                  borderRadius: 8,
                                  overflow: "hidden",
                                  boxShadow: "0 0 0 2px #2563eb",
                                }}
                              >
                                {renderRealCover(activeFeedSpec.aspectRatio)}
                              </div>
                            ) : (
                              <div
                                key={idx}
                                style={{
                                  aspectRatio: `${activeFeedSpec.aspectRatio}`,
                                  borderRadius: 8,
                                  backgroundColor: "#ffffff",
                                  border: "1px solid #e2e8f0",
                                  boxSizing: "border-box",
                                }}
                              />
                            );
                          }
                          // Card-based mobile feeds: Xiaohongshu / WeChat Channels
                          const cardRatio =
                            activeFeedSpec.overlayStyle === "xhs"
                              ? (xhsAltRatios[idx % xhsAltRatios.length] ?? 3 / 4)
                              : activeFeedSpec.aspectRatio;
                          return isUser ? (
                            <div
                              key={idx}
                              style={{
                                borderRadius: 8,
                                overflow: "hidden",
                                backgroundColor: "#ffffff",
                                border: "1px solid #cbd5e1",
                                boxShadow: "0 0 0 2px #2563eb",
                              }}
                            >
                              {renderRealCover(activeFeedSpec.aspectRatio)}
                              <div style={{ padding: "6px 7px 7px" }}>
                                <div
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: 600,
                                    lineHeight: 1.32,
                                    color: "#0f172a",
                                    display: "-webkit-box",
                                    WebkitLineClamp: activeFeedSpec.titleLines,
                                    WebkitBoxOrient: "vertical",
                                    overflow: "hidden",
                                    minHeight: 27,
                                  }}
                                >
                                  {feedTitleText}
                                </div>
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 4,
                                    marginTop: 5,
                                    fontSize: 9,
                                    color: "#64748b",
                                  }}
                                >
                                  <span
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 4,
                                      minWidth: 0,
                                    }}
                                  >
                                    {renderFeedAvatar(15)}
                                    <span
                                      style={{
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {feedAuthorName}
                                    </span>
                                  </span>
                                  <span style={{ flexShrink: 0 }}>♡ 1.2k</span>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div
                              key={idx}
                              style={{
                                borderRadius: 8,
                                overflow: "hidden",
                                backgroundColor: "#ffffff",
                                border: "1px solid #e2e8f0",
                              }}
                            >
                              <div
                                style={{
                                  width: "100%",
                                  aspectRatio: `${cardRatio}`,
                                  backgroundColor: "#ffffff",
                                  borderBottom: "1px solid #f1f5f9",
                                }}
                              />
                              <div style={{ padding: "7px 7px 8px" }}>
                                <div
                                  style={{
                                    width: "86%",
                                    height: 8,
                                    borderRadius: 4,
                                    backgroundColor: "#f1f5f9",
                                  }}
                                />
                                <div
                                  style={{
                                    width: "58%",
                                    height: 8,
                                    borderRadius: 4,
                                    backgroundColor: "#f1f5f9",
                                    marginTop: 5,
                                  }}
                                />
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    marginTop: 7,
                                  }}
                                >
                                  <span
                                    style={{
                                      width: 14,
                                      height: 14,
                                      borderRadius: "50%",
                                      backgroundColor: "#f1f5f9",
                                    }}
                                  />
                                  <span
                                    style={{
                                      width: 28,
                                      height: 6,
                                      borderRadius: 4,
                                      backgroundColor: "#f1f5f9",
                                    }}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Mobile bottom nav bar */}
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 6,
                          padding: "7px 0 6px",
                          backgroundColor: "#ffffff",
                          borderTop: "1px solid #e5e7eb",
                        }}
                      >
                        <div
                          style={{
                            width: "78%",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          {[0, 1, 2, 3].map((dot) => (
                            <span
                              key={dot}
                              style={{
                                width: dot === 2 ? 22 : 14,
                                height: dot === 2 ? 14 : 10,
                                borderRadius: dot === 2 ? 4 : 3,
                                backgroundColor:
                                  dot === 0 ? "#cbd5e1" : "#f1f5f9",
                                border: "1px solid #e2e8f0",
                              }}
                            />
                          ))}
                        </div>
                        <span
                          style={{
                            width: 96,
                            height: 3.5,
                            borderRadius: 999,
                            backgroundColor: "#0f172a",
                            opacity: 0.25,
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    /* Desktop feed frame: Bilibili / YouTube */
                    <div
                      style={{
                        width: "100%",
                        maxWidth: 860,
                        borderRadius: 14,
                        border: "1px solid rgba(148,163,184,0.38)",
                        backgroundColor: "#f6f7f9",
                        overflow: "hidden",
                        boxShadow: "0 8px 24px rgba(15,23,42,0.08)",
                        color: "#0f172a",
                      }}
                    >
                      {/* Desktop top bar */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          padding: "10px 14px",
                          backgroundColor: "#ffffff",
                          borderBottom: "1px solid #e5e7eb",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 7,
                            fontSize: 13,
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          <span
                            style={{
                              width: 18,
                              height: 12,
                              borderRadius: 3,
                              backgroundColor:
                                activeFeedSpec.overlayStyle === "bili"
                                  ? "#00a1d6"
                                  : "#ff0033",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: "#fff",
                              fontSize: 7,
                            }}
                          >
                            ▶
                          </span>
                          <span>{t(`platform.${activeFeedSpec.platformId}.name`)}</span>
                        </div>
                        <div
                          style={{
                            flex: "1 1 180px",
                            maxWidth: 340,
                            height: 26,
                            borderRadius: 999,
                            backgroundColor: "#f1f5f9",
                            border: "1px solid #e2e8f0",
                            display: "flex",
                            alignItems: "center",
                            padding: "0 12px",
                            fontSize: 10.5,
                            color: "#94a3b8",
                          }}
                        >
                          {t("feed.searchPlaceholder")}
                        </div>
                        {renderFeedAvatar(24)}
                      </div>

                      {/* Category chips */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "8px 14px 0",
                          overflow: "hidden",
                        }}
                      >
                        <span
                          style={{
                            padding: "3px 10px",
                            borderRadius: 6,
                            backgroundColor: "#0f172a",
                            color: "#ffffff",
                            fontSize: 10.5,
                            fontWeight: 600,
                            flexShrink: 0,
                          }}
                        >
                          {t("feed.allChip")}
                        </span>
                        {[48, 56, 44, 60].map((w, i) => (
                          <span
                            key={i}
                            style={{
                              width: w,
                              height: 20,
                              borderRadius: 6,
                              backgroundColor: "#ffffff",
                              border: "1px solid #e2e8f0",
                              flexShrink: 0,
                            }}
                          />
                        ))}
                      </div>

                      {/* Desktop card grid */}
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fill, minmax(210px, 1fr))",
                          gap: 12,
                          padding: 14,
                        }}
                      >
                        {mobileSlots.map((idx) => {
                          const isUser = idx === activeFeedSlot;
                          if (!isUser) {
                            return (
                              <div
                                key={idx}
                                style={{
                                  borderRadius: 10,
                                  overflow: "hidden",
                                  backgroundColor: "#ffffff",
                                  border: "1px solid #e2e8f0",
                                }}
                              >
                                <div
                                  style={{
                                    width: "100%",
                                    aspectRatio: "16 / 9",
                                    backgroundColor: "#ffffff",
                                    borderBottom: "1px solid #f1f5f9",
                                  }}
                                />
                                <div style={{ padding: "9px 10px 10px" }}>
                                  <div
                                    style={{
                                      width: "90%",
                                      height: 9,
                                      borderRadius: 4,
                                      backgroundColor: "#f1f5f9",
                                    }}
                                  />
                                  <div
                                    style={{
                                      width: "62%",
                                      height: 9,
                                      borderRadius: 4,
                                      backgroundColor: "#f1f5f9",
                                      marginTop: 6,
                                    }}
                                  />
                                  <div
                                    style={{
                                      width: "44%",
                                      height: 7,
                                      borderRadius: 4,
                                      backgroundColor: "#f1f5f9",
                                      marginTop: 8,
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          }
                          return (
                            <div
                              key={idx}
                              style={{
                                borderRadius: 10,
                                overflow: "hidden",
                                backgroundColor: "#ffffff",
                                border: "1px solid #cbd5e1",
                                boxShadow: "0 0 0 2px #2563eb",
                              }}
                            >
                              {renderRealCover(16 / 9)}
                              {activeFeedSpec.overlayStyle === "bili" ? (
                                <div style={{ padding: "8px 10px 9px" }}>
                                  <div
                                    style={{
                                      fontSize: 11.5,
                                      fontWeight: 600,
                                      lineHeight: 1.35,
                                      color: "#0f172a",
                                      display: "-webkit-box",
                                      WebkitLineClamp: 2,
                                      WebkitBoxOrient: "vertical",
                                      overflow: "hidden",
                                      minHeight: 31,
                                    }}
                                  >
                                    {feedTitleText}
                                  </div>
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 5,
                                      marginTop: 6,
                                      fontSize: 10,
                                      color: "#64748b",
                                    }}
                                  >
                                    <span
                                      style={{
                                        border: "1px solid #cbd5e1",
                                        borderRadius: 3,
                                        padding: "0 3px",
                                        fontSize: 8.5,
                                        lineHeight: 1.3,
                                      }}
                                    >
                                      UP
                                    </span>
                                    <span
                                      style={{
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {t("{author} · 刚刚", {
                                        author: feedAuthorName,
                                      })}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "flex-start",
                                    gap: 8,
                                    padding: "9px 10px 10px",
                                  }}
                                >
                                  {renderFeedAvatar(26)}
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div
                                      style={{
                                        fontSize: 11.5,
                                        fontWeight: 600,
                                        lineHeight: 1.32,
                                        color: "#0f172a",
                                        display: "-webkit-box",
                                        WebkitLineClamp: 2,
                                        WebkitBoxOrient: "vertical",
                                        overflow: "hidden",
                                      }}
                                    >
                                      {feedTitleText}
                                    </div>
                                    <div
                                      style={{
                                        marginTop: 4,
                                        fontSize: 10,
                                        color: "#64748b",
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                      }}
                                    >
                                      {t("feed.viewsMeta", {
                                        author: feedAuthorName,
                                      })}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            alignItems: "flex-start",
          }}
        >
          <div style={{ flex: "1 1 320px", minWidth: 0 }}>
            <PlatformStage
              active={panelActive}
              compH={compH}
              compW={compW}
              device={activeDevice}
              fps={fps}
              fullscreen={fullscreen}
              layout={layout}
              profile={profile}
              snap={snap}
              state={state}
              warnings={warnings}
            />
          </div>

          <div
            style={{
              flex: "1 1 300px",
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div className="border-divider bg-surface-overlay flex flex-col gap-2 rounded-xl border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium">{t("碰撞检查")}</span>
                <div className="flex items-center gap-1.5">
                  {nudgeableIds.length > 0 && safeCompRect && profile.id !== NO_OCCLUSION_ID && (
                    <button
                      className="border-divider bg-background hover:bg-surface-elevated rounded border px-1.5 py-0.5 text-[10px] font-medium"
                      disabled={nudging}
                      onClick={() => void handleNudgeToSafeZone(nudgeableIds)}
                      title={t("tip.nudge")}
                      type="button"
                    >
                      {nudging ? t("调整中…") : t("一键移入安全区 ({n})", { n: nudgeableIds.length })}
                    </button>
                  )}
                  <span
                    className={
                      warnings.length > 0
                        ? "text-destructive inline-flex items-center gap-1 text-[11px] font-medium tabular-nums"
                        : "text-success inline-flex items-center gap-1 text-[11px] font-medium"
                    }
                  >
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: "currentColor" }}
                    />
                    {warnings.length > 0
                      ? `${warnings.length} ${t("处遮挡")}`
                      : t("无碰撞短")}
                  </span>
                </div>
              </div>
              {nudgeNote && (
                <div className="text-success text-[10.5px]">{nudgeNote}</div>
              )}
              {warnings.length > 0 ? (
                <div className="space-y-1">
                  {visibleWarnings.map((warning, idx) => (
                    <div
                      className="border-divider bg-background hover:bg-surface-elevated flex w-full items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors"
                      key={`${warning.itemId}-${warning.zoneId}-${idx}`}
                    >
                      <button
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                        onClick={() => void playbackForFrame(warning.frame)}
                        type="button"
                      >
                        <span className="truncate">
                          {localizeItemLabel(warning.itemLabel)}{" "}
                          <span
                            className={
                              warning.severity === "blocking"
                                ? "text-destructive"
                                : "text-amber-500"
                            }
                          >
                            {warning.kind === "safe-zone"
                              ? t("超出安全区")
                              : t("与「{label}」重叠", {
                                  label: localizeZoneLabel(profile.id, {
                                    id: warning.zoneId,
                                    label: warning.zoneLabel,
                                  }),
                                })}
                          </span>
                        </span>
                        <span className="text-text-tertiary shrink-0 font-mono tabular-nums">
                          {formatTime(warning.frame, fps)}
                        </span>
                      </button>
                      {safeCompRect && profile.id !== NO_OCCLUSION_ID && (
                        <button
                          className="border-divider text-text-secondary hover:text-text-primary shrink-0 rounded border px-1.5 py-0.5 text-[10px]"
                          disabled={nudging}
                          onClick={() => void handleNudgeToSafeZone([warning.itemId])}
                          type="button"
                        >
                          {t("移入")}
                        </button>
                      )}
                    </div>
                  ))}
                  {warnings.length > 5 && (
                    <button
                      className="border-divider text-text-secondary hover:bg-surface-elevated hover:text-text-primary w-full rounded-lg border border-dashed py-1 text-[10.5px] transition-colors"
                      onClick={() => setShowAllWarnings((prev) => !prev)}
                      type="button"
                    >
                      {showAllWarnings
                        ? t("收起碰撞列表")
                        : warnings.length > 24
                          ? t("展开其余 {n} 处碰撞（共 {total} 处）", { n: hiddenWarningsCount, total: warnings.length })
                          : t("展开其余 {n} 处碰撞", { n: hiddenWarningsCount })}
                    </button>
                  )}
                </div>
              ) : (
                <div className="text-text-tertiary flex flex-col items-center justify-center gap-1 py-3 text-[11px]">
                  <span className="text-success text-sm leading-none">✓</span>
                  <span>
                    {fullCanvasCount > 0
                      ? t("全屏 MG ×{n} 需看预览确认", { n: fullCanvasCount })
                      : t("未发现字幕/文字/MG 遮挡")}
                  </span>
                </div>
              )}
            </div>

            <div className="border-divider bg-surface-overlay space-y-2.5 rounded-xl border p-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    checked={state.visible}
                    onChange={(event) =>
                      void update({ ...state, visible: event.target.checked })
                    }
                    type="checkbox"
                  />
                  {t("在Viewer显示")}
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    checked={state.showZones}
                    onChange={(event) =>
                      void update({
                        ...state,
                        showZones: event.target.checked,
                      })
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
                      void update({
                        ...state,
                        showCenter: event.target.checked,
                      })
                    }
                    type="checkbox"
                  />
                  {t("中心线")}
                </label>
                {profile.id !== NO_OCCLUSION_ID && profile.ratio <= 1 ? (
                  <>
                    <label
                      className="flex cursor-pointer items-center gap-1.5"
                      title={t("tip.expandedCaption")}
                    >
                      <input
                        checked={state.expandedCaption}
                        onChange={(event) =>
                          void update({
                            ...state,
                            expandedCaption: event.target.checked,
                          })
                        }
                        type="checkbox"
                      />
                      {t("文案展开")}
                    </label>
                    <label
                      className="flex cursor-pointer items-center gap-1.5"
                      title={t("tip.commerceCart")}
                    >
                      <input
                        checked={state.commerceCart}
                        onChange={(event) =>
                          void update({
                            ...state,
                            commerceCart: event.target.checked,
                          })
                        }
                        type="checkbox"
                      />
                      {t("电商挂车")}
                    </label>
                    <label
                      className="flex cursor-pointer items-center gap-1.5"
                      title={t("tip.adMode")}
                    >
                      <input
                        checked={state.adMode}
                        onChange={(event) =>
                          void update({
                            ...state,
                            adMode: event.target.checked,
                          })
                        }
                        type="checkbox"
                      />
                      {t("推广/广告位")}
                    </label>
                  </>
                ) : null}
              </div>
              <div className="border-divider flex items-center gap-2 border-t pt-2.5 text-xs">
                <span className="text-text-secondary shrink-0">
                  {t("不透明度")}
                </span>
                <input
                  className="min-w-0 flex-1"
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
                <span className="text-text-tertiary w-9 shrink-0 text-right text-[11px] tabular-nums">
                  {Math.round(state.opacity * 100)}%
                </span>
              </div>
            </div>

            <details className="border-divider bg-surface-overlay rounded-xl border p-3 text-[11px]">
              <summary className="flex cursor-pointer items-center justify-between gap-2 select-none">
                <span className="text-text-secondary text-xs font-medium">
                  {t("模拟内容预设（可选）")}
                </span>
                <span
                  className={
                    mockEnabled
                      ? "bg-primary/15 text-primary rounded px-1.5 py-0.5 text-[10px] font-medium"
                      : "bg-surface-elevated text-text-tertiary rounded px-1.5 py-0.5 text-[10px]"
                  }
                >
                  {mockEnabled ? t("已启用真实预览") : t("默认线框")}
                </span>
              </summary>
              <div className="mt-2.5 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {MOCK_PREVIEW_PRESETS.map((preset) => (
                    <button
                      className="border-divider bg-background hover:bg-surface-elevated rounded-md border px-2 py-1 text-[10.5px] font-medium"
                      key={preset.id}
                      onClick={() =>
                        void update({
                          ...state,
                          mockAuthor: preset.content.author,
                          mockCaption: preset.content.caption,
                          mockBio: preset.content.bio,
                          mockAvatarUrl: preset.content.avatarUrl,
                        })
                      }
                      type="button"
                    >
                      {t(preset.label)}
                    </button>
                  ))}
                  {mockEnabled && (
                    <button
                      className="border-divider text-text-tertiary hover:text-text-primary ml-auto rounded-md border px-2 py-1 text-[10.5px]"
                      onClick={() =>
                        void update({
                          ...state,
                          mockAuthor: "",
                          mockCaption: "",
                          mockBio: "",
                          mockAvatarUrl: "",
                        })
                      }
                      type="button"
                    >
                      {t("清空还原")}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className="border-divider shrink-0 overflow-hidden rounded-full border"
                    style={{
                      width: 32,
                      height: 32,
                      background: "linear-gradient(135deg, #334155, #0f172a)",
                      color: "#fff",
                      fontSize: 12,
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {state.mockAvatarUrl.trim() ? (
                      <img
                        alt=""
                        src={state.mockAvatarUrl.trim()}
                        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                      />
                    ) : state.mockAuthor.trim() ? (
                      [...state.mockAuthor.trim().replace(/^@+/, "")][0] || t("avatar.me")
                    ) : (
                      t("avatar.head")
                    )}
                  </div>
                  <input
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                    ref={avatarInputRef}
                    type="file"
                  />
                  <Button
                    disabled={avatarBusy}
                    onClick={() => avatarInputRef.current?.click()}
                    size="compact"
                    variant="secondary"
                  >
                    {avatarBusy ? t("处理中…") : t("上传头像")}
                  </Button>
                  <input
                    aria-label={t("上传头像")}
                    className="border-divider bg-background text-text-primary min-w-0 flex-1 rounded-md border px-2 py-1 text-[11px] outline-none"
                    onChange={(e) =>
                      debouncedUpdate({ ...state, mockAvatarUrl: e.target.value })
                    }
                    placeholder={t("或粘贴头像 URL（可选）")}
                    value={state.mockAvatarUrl.startsWith("data:") ? "" : state.mockAvatarUrl}
                  />
                  {state.mockAvatarUrl && (
                    <button
                      className="text-text-tertiary hover:text-text-primary shrink-0 text-[10.5px]"
                      onClick={() => void update({ ...state, mockAvatarUrl: "" })}
                      type="button"
                    >
                      {t("移除")}
                    </button>
                  )}
                </div>

                <label className="block space-y-1">
                  <span className="text-text-tertiary text-[10.5px]">{t("昵称")}</span>
                  <input
                    className="border-divider bg-background text-text-primary w-full rounded-md border px-2 py-1 text-[11px] outline-none"
                    maxLength={80}
                    onChange={(e) =>
                      debouncedUpdate({ ...state, mockAuthor: e.target.value })
                    }
                    placeholder={t("留空显示默认线框，如：@创作者名")}
                    value={state.mockAuthor}
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-text-tertiary text-[10.5px]">{t("文案 / 标题")}</span>
                  <textarea
                    className="border-divider bg-background text-text-primary w-full resize-none rounded-md border px-2 py-1 text-[11px] leading-snug outline-none"
                    maxLength={400}
                    onChange={(e) =>
                      debouncedUpdate({ ...state, mockCaption: e.target.value })
                    }
                    placeholder={t("留空显示默认占位文案；填写后实时预览遮挡与换行")}
                    rows={2}
                    value={state.mockCaption}
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-text-tertiary text-[10.5px]">{t("简介 / 话题 / 音乐")}</span>
                  <input
                    className="border-divider bg-background text-text-primary w-full rounded-md border px-2 py-1 text-[11px] outline-none"
                    maxLength={200}
                    onChange={(e) =>
                      debouncedUpdate({ ...state, mockBio: e.target.value })
                    }
                    placeholder={t("留空不覆盖，如：#剪辑技巧 · 原声BGM")}
                    value={state.mockBio}
                  />
                </label>

                <div className="text-text-tertiary text-[10px]">
                  {t("全部留空即恢复默认虚线线框；设置按当前工程自动保存。")}
                </div>
              </div>
            </details>

            <div className="border-divider bg-surface-overlay space-y-2 rounded-xl border p-3 text-[11px]">
              <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                <span className="text-text-secondary text-xs font-medium">
                  {profile.id === NO_OCCLUSION_ID ? t("无遮挡") : t(`platform.${profile.id}.name`)} · {profile.id === NO_OCCLUSION_ID ? t("原始画幅") : profile.ratioLabel} · {profile.referenceFrame}
                </span>
                {profile.id !== NO_OCCLUSION_ID && (
                  <span className="text-text-tertiary bg-surface-elevated ml-auto shrink-0 rounded px-1.5 py-0.5 text-[10px]">
                    {getConfidenceLabel(profile.dataConfidence)}
                  </span>
                )}
              </div>
              {profile.zones.length > 0 && (
                <details className="text-text-tertiary">
                  <summary className="cursor-pointer select-none">
                    {t("平台说明")}（{profile.zones.length}）
                  </summary>
                  <div className="mt-1.5 space-y-1">
                    {profile.zones.map((zone) => (
                      <div className="flex items-start gap-1.5" key={zone.id}>
                        <span
                          className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor:
                              zone.severity === "blocking"
                                ? "#ef4444"
                                : "#f59e0b",
                          }}
                        />
                        <span>
                          <span className="text-text-secondary font-medium">
                            {localizeZoneLabel(profile.id, zone)}
                          </span>
                          <span className="ml-1">{localizeZoneDesc(profile.id, zone)}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </div>
        </div>
        )}
        </div>

      </div>
    );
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
