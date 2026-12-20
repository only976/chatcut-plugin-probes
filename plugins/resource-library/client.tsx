import { CATALOGS } from "./i18n";
import "@chatcut/plugin/remote";
import type { Drag, PluginClientContext, PreparedDrag } from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import {
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  buildLicenseAuditPrompt,
  type LicenseImportSummary,
} from "./license-helpers";
import {
  COLOR_FILTERS,
  DEFAULT_BOARD_ID,
  type FavoriteBoard,
  normalizeBoards,
  resolveItemBoardIds,
  suggestEnglishQuery,
} from "./search-helpers";

export const inject = [
  "slots",
  "locale",
  "remote",
  "drag",
  "project",
  "playback",
  "sessions",
];

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_PROJECT_SNAPSHOT = () => undefined;
const EMPTY_SESSIONS_SNAPSHOT = (): ReturnType<
  NonNullable<PluginClientContext["sessions"]>["list"]["getSnapshot"]
> => ({
  phase: "ready",
  chats: [],
  error: null,
});

type ProviderInfo = {
  id: string;
  name: string;
  description: string;
  requiresKey: boolean;
  kinds: string[];
  keyUrl: string;
  docsUrl: string;
  accent: string;
  keyPlaceholder: string;
  enabled: boolean;
  apiKey: string;
};

type VariantInfo = {
  label: string;
  url: string;
  width: number;
  height: number;
  fps: number;
  mime: string;
  fileSizeBytes: number;
};

type LicenseView = {
  id: string;
  name: string;
  url: string;
  attributionRequired: boolean;
  commercialUse: boolean;
  derivatives: boolean;
  shareAlike: boolean;
  attributionText: string;
};

type AssetView = {
  provider: string;
  id: string;
  kind: string;
  title: string;
  description: string;
  tags: string[];
  creator: string;
  creatorUrl: string;
  sourcePageUrl: string;
  thumbnailUrl: string;
  previewUrl: string;
  license: LicenseView;
  width: number;
  height: number;
  durationMs: number;
  format: string;
  variants: VariantInfo[];
  importNote: string;
};

type SearchKind = "all" | "image" | "video" | "audio" | "icon";

type Orientation = "" | "landscape" | "portrait" | "square";
type DurationFilter = "" | "short" | "medium" | "long";

type SearchMeta = {
  providerId: string;
  query: string;
  kind: SearchKind;
  commercialOnly: boolean;
  orientation: Orientation;
  duration: DurationFilter;
  color: string;
  page: number;
  hasMore: boolean;
  total: number;
};

const EXTERNAL_RESOURCE_LINKS = [
  {
    id: "mixkit",
    name: "Mixkit",
    url: "https://mixkit.co/",
  },
  {
    id: "coverr",
    name: "Coverr",
    url: "https://coverr.co/",
  },
  {
    id: "videvo",
    name: "Videvo",
    url: "https://www.videvo.net/",
  },
  {
    id: "bbc-sfx",
    name: "BBC Sound Effects",
    url: "https://sound-effects.bbcrewind.co.uk/",
  },
  {
    id: "fma",
    name: "Free Music Archive",
    url: "https://freemusicarchive.org/",
  },
];

const ALL_PROVIDERS_ID = "__all__";
const PAUSED_KEY_PROVIDERS = new Set(["pexels"]);
const PROVIDER_KEY_HINT_KEYS: Record<string, string> = {
  pixabay: "provider.pixabay.keyHint",
};

type TranslatorFn = (key: string, params?: Record<string, string | number>) => string;

function localizeProviderDesc(provider: ProviderInfo, t: TranslatorFn): string {
  const key = `provider.${provider.id}.desc`;
  const translated = t(key);
  return translated === key ? provider.description : translated;
}

function localizeProviderKeyPlaceholder(provider: ProviderInfo, t: TranslatorFn): string {
  if (provider.id === "pexels") return t("provider.pexels.keyPlaceholder");
  return provider.keyPlaceholder || t("填写 API Key");
}

function localizeImportNote(providerId: string, fallback: string, t: TranslatorFn): string {
  const key = `note.${providerId}.import`;
  const translated = t(key);
  return translated === key ? fallback : translated;
}

function localizeVariantLabel(label: string, t: TranslatorFn): string {
  if (!label) return "";
  if (label === "原图") return t("variant.original");
  if (label === "Full 原图") return t("variant.fullOriginal");
  if (label === "Web 预览 640") return t("variant.webPreview");
  if (label.startsWith("大图")) return label.replace(/^大图/, t("variant.large"));
  if (label.startsWith("音频")) return label.replace(/^音频/, t("variant.audio"));
  if (label.startsWith("高音质预览")) return label.replace(/^高音质预览/, t("variant.hqPreview"));
  return label;
}

function localizeHostMessage(msg: string, t: TranslatorFn): string {
  if (!msg) return "";
  const exactMap: Record<string, string> = {
    "连接成功，密钥可用": "host.testOk",
    "API Key 无效或未填写，请检查后重试": "host.invalidKey",
    "请求过于频繁（HTTP 429），请稍后再试或检查额度": "host.rateLimit",
    "来源站点返回了人机验证页面而不是 API 数据（可能被 Cloudflare 临时拦截），请稍后重试或切换网络": "host.cloudflareHtml",
    "请求超时，请检查网络后重试": "host.timeout",
    "素材下载超时，请检查网络后重试": "host.downloadTimeout",
    "未知的素材提供商": "host.unknownProvider",
    "写入素材版权标记时工程发生并发冲突，请重试": "host.conflict",
    "当前工程没有可用时间线": "host.noTimeline",
    "导入后的素材未在工程中找到": "host.assetNotFound",
    "Openverse 仅支持图片和音频检索": "notice.openverse.kinds",
    "Unsplash 仅支持图片检索": "notice.unsplash.kinds",
    "Pexels 仅支持图片和视频检索": "notice.pexels.kinds",
    "Pixabay 仅支持图片和视频检索": "notice.pixabay.kinds",
    "Freesound 仅支持音频检索": "notice.freesound.kinds",
    "Freesound 导入的是高音质预览文件（原始文件下载需要 OAuth2）。": "note.freesound.search",
    "Iconify 仅支持图标检索": "notice.iconify.kinds",
    "请输入搜索关键词": "请输入搜索关键词",
  };
  const exactKey = exactMap[msg];
  if (exactKey) return t(exactKey);
  const cf = msg.match(/^(.+?)\s*触发了 Cloudflare 人机验证\/访问限制（HTTP\s+(\d+)）/);
  if (cf) return t("host.cloudflare", { host: cf[1]!, status: cf[2]! });
  const keyStatus = msg.match(/^API Key 无效或无权限（HTTP\s+(\d+)）$/);
  if (keyStatus) return t("host.invalidKeyStatus", { status: keyStatus[1]! });
  const badResp = msg.match(/^来源返回了无法解析的内容（HTTP\s+(\d+)）$/);
  if (badResp) return t("host.badResponse", { status: badResp[1]! });
  const dlDenied = msg.match(/^素材下载被拒绝（HTTP\s+(\d+)）$/);
  if (dlDenied) return t("host.downloadDenied", { status: dlDenied[1]! });
  const dlFail = msg.match(/^素材下载失败（HTTP\s+(\d+)）$/);
  if (dlFail) return t("host.downloadStatus", { status: dlFail[1]! });
  const needKey = msg.match(/^请先在「提供商设置」中填写 (.+) API Key$/);
  if (needKey) return t("请先在「提供商设置」中填写 {name} API Key", { name: needKey[1]! });
  return msg;
}

function localizeKindLabel(kind: string, t: TranslatorFn): string {
  switch (kind) {
    case "all": return t("全部");
    case "image": return t("图片");
    case "video": return t("视频");
    case "audio": return t("音频");
    case "icon": return t("图标");
    default: return kind;
  }
}

function localizeColorLabel(colorId: string, fallback: string, t: TranslatorFn): string {
  const key = colorId ? `color.${colorId}` : "color.all";
  const translated = t(key);
  return translated === key ? fallback : translated;
}
const FAVORITES_STORAGE_KEY = "chatcut.resource-library.favorites.v1";
const RECENT_STORAGE_KEY = "chatcut.resource-library.recent-searches.v1";
const BOARDS_STORAGE_KEY = "chatcut.resource-library.boards.v1";
const FAV_BOARD_MAP_STORAGE_KEY = "chatcut.resource-library.fav-boards.v1";
const AUTO_TRANSLATE_STORAGE_KEY = "chatcut.resource-library.auto-translate.v1";

function interleaveLists(lists: AssetView[][]): AssetView[] {
  const out: AssetView[] = [];
  const max = Math.max(0, ...lists.map((list) => list.length));
  for (let index = 0; index < max; index += 1) {
    for (const list of lists) {
      const item = list[index];
      if (item) out.push(item);
    }
  }
  return out;
}

type ImportRecord = {
  assetId: string;
  provider: string;
  sourceId: string;
  kind: string;
  title: string;
  creator: string;
  creatorUrl: string;
  sourcePageUrl: string;
  thumbnailUrl: string;
  previewUrl: string;
  licenseId: string;
  licenseName: string;
  licenseUrl: string;
  attributionRequired: boolean;
  commercialUse: boolean;
  derivatives: boolean;
  shareAlike: boolean;
  attributionText: string;
  variantLabel: string;
  mime: string;
  importedAt: string;
};

type CacheInfo = { dir: string; fileCount: number; totalBytes: number };

type ImportResult = { assetId: string; reused: boolean; cacheHit: boolean };

function formatImportedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

const ICON_PATHS: Record<string, string> = {
  search:
    "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M16.5 16.5L21 21",
  settings:
    "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M12 3v2.5 M12 18.5V21 M3 12h2.5 M18.5 12H21 M5.6 5.6l1.8 1.8 M16.6 16.6l1.8 1.8 M18.4 5.6l-1.8 1.8 M7.4 16.6l-1.8 1.8",
  back: "M19 12H5 M11 6l-6 6 6 6",
  download: "M12 4v11 M7.5 10.5L12 15l4.5-4.5 M5 20h14",
  external: "M14 4h6v6 M20 4l-9 9 M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4",
  copy: "M9 9h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  check: "M5 12.5l4.5 4.5L19 7",
  close: "M6 6l12 12 M18 6L6 18",
  image:
    "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M3 16l5-4 4 3 3-2 6 4",
  video:
    "M4 6h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z M16 10l5-3v10l-5-3z",
  audio:
    "M9 18V6l10-2v12 M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  spark: "M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z",
  shield:
    "M12 3l7 3v5c0 4.5-2.8 8.2-7 10-4.2-1.8-7-5.5-7-10V6l7-3z M9 12l2 2 4-4",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  chevron: "M6 9l6 6 6-6",
  heart: "M12 20.5S4 16 2.7 10.7C1.7 6.8 5 4 8.2 4.8c1.6.4 2.9 1.5 3.8 2.9 0.9-1.4 2.2-2.5 3.8-2.9C19 4 22.3 6.8 21.3 10.7 20 16 12 20.5 12 20.5z",
};

function Icon({
  name,
  size = 14,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      width={size}
    >
      <path d={ICON_PATHS[name] ?? ICON_PATHS.spark} />
    </svg>
  );
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatDimensions(w: number, h: number): string {
  return w > 0 && h > 0 ? `${w}×${h}` : "";
}

function licenseTone(license: LicenseView): "green" | "amber" | "red" {
  if (!license.commercialUse) return "red";
  if (license.attributionRequired || license.shareAlike) return "amber";
  return "green";
}

function licenseShort(license: LicenseView, t?: TranslatorFn): string {
  if (!license.commercialUse) return t ? t("仅非商用") : "仅非商用";
  if (license.shareAlike) return t ? t("署名·相同方式共享") : "署名·相同方式共享";
  if (license.attributionRequired) return t ? t("需署名") : "需署名";
  return t ? t("可商用") : "可商用";
}

const TONE_STYLE: Record<string, { bg: string; fg: string; border: string }> = {
  green: {
    bg: "rgba(16,185,129,0.14)",
    fg: "rgb(5,150,105)",
    border: "rgba(16,185,129,0.32)",
  },
  amber: {
    bg: "rgba(245,158,11,0.15)",
    fg: "rgb(217,119,6)",
    border: "rgba(245,158,11,0.36)",
  },
  red: {
    bg: "rgba(239,68,68,0.14)",
    fg: "rgb(220,38,38)",
    border: "rgba(239,68,68,0.32)",
  },
};

function LicenseBadge({
  license,
  compact = false,
  t,
}: {
  license: LicenseView;
  compact?: boolean;
  t?: TranslatorFn;
}) {
  const tone = TONE_STYLE[licenseTone(license)]!;
  return (
    <span
      style={{
        backgroundColor: tone.bg,
        color: tone.fg,
        border: `1px solid ${tone.border}`,
        borderRadius: 999,
        padding: compact ? "1px 6px" : "2px 8px",
        fontSize: compact ? 10 : 11,
        fontWeight: 600,
        lineHeight: 1.4,
        whiteSpace: "nowrap",
      }}
      title={`${license.name} · ${licenseShort(license, t)}`}
    >
      {compact ? licenseShort(license, t) : `${licenseShort(license, t)} · ${license.name}`}
    </span>
  );
}

function waveLevels(seed: string, count: number): number[] {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  const values: number[] = [];
  for (let index = 0; index < count; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const random = (state % 1000) / 1000;
    const envelope =
      0.42 + 0.58 * Math.sin(((index + 0.5) / count) * Math.PI);
    values.push(
      Math.max(0.14, Math.min(1, (0.34 + 0.66 * random) * envelope)),
    );
  }
  return values;
}

function AudioWave({
  seed,
  height = 84,
  bars = 30,
  icon = true,
}: {
  seed: string;
  height?: number;
  bars?: number;
  icon?: boolean;
}) {
  const levels = useMemo(() => waveLevels(seed, bars), [seed, bars]);
  return (
    <div
      className="relative flex w-full items-center justify-center overflow-hidden"
      style={{ height }}
    >
      <div
        className="flex h-full w-full items-center justify-center gap-[2px] px-4"
        style={{ paddingLeft: icon ? 44 : 16, paddingRight: icon ? 44 : 16 }}
      >
        {levels.map((level, index) => (
          <span
            key={index}
            style={{
              flex: "1 1 0",
              maxWidth: 5,
              minWidth: 2,
              height: `${Math.round(level * 86)}%`,
              borderRadius: 999,
              background:
                "linear-gradient(180deg, rgba(147,197,253,0.95), rgba(167,139,250,0.88))",
              opacity: 0.45 + level * 0.5,
            }}
          />
        ))}
      </div>
      {icon ? (
        <span className="absolute flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-sm">
          <Icon name="audio" size={15} />
        </span>
      ) : null}
    </div>
  );
}

function preferredVariantIndex(item: AssetView): number {
  if (item.kind !== "video" || item.variants.length <= 1) return 0;
  let best = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  item.variants.forEach((variant, index) => {
    const long = Math.max(variant.width || 0, variant.height || 0);
    if (!long) return;
    const score = Math.abs(long - 1920);
    if (score < bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return best;
}

// Fallback poster for videos whose provider gave no still image: let the browser
// decode a frame at 0.1s and show it as the thumbnail.
function VideoFrameThumb({ src }: { src: string }) {
  return (
    <video
      aria-hidden="true"
      className="pointer-events-none h-full w-full object-cover"
      muted
      playsInline
      preload="metadata"
      src={`${src}#t=0.1`}
      tabIndex={-1}
    />
  );
}

// Prepares a drag for a project asset before dragstart. Retries briefly because
// a just-imported asset can still be propagating from the host into the
// renderer project store when the card first mounts.
function usePreparedAssetDrag(drag: Drag | undefined, assetId?: string) {
  const [ready, setReady] = useState(false);
  const preparedRef = useRef<PreparedDrag | null>(null);
  useEffect(() => {
    preparedRef.current?.release();
    preparedRef.current = null;
    setReady(false);
    if (!drag || !assetId) return;
    const controller = new AbortController();
    let active = true;
    let retryTimer: number | undefined;
    let attempts = 0;
    const attempt = () => {
      drag.actions
        .prepare([{ kind: "asset", assetId }], controller.signal)
        .then((prepared) => {
          if (!active || controller.signal.aborted) {
            prepared.release();
            return;
          }
          preparedRef.current?.release();
          preparedRef.current = prepared;
          setReady(true);
        })
        .catch(() => {
          if (!active || controller.signal.aborted) return;
          attempts += 1;
          if (attempts <= 12) {
            retryTimer = window.setTimeout(attempt, 250);
          } else {
            setReady(false);
          }
        });
    };
    attempt();
    return () => {
      active = false;
      window.clearTimeout(retryTimer);
      controller.abort();
      preparedRef.current?.release();
      preparedRef.current = null;
      setReady(false);
    };
  }, [assetId, drag]);
  return { ready, preparedRef };
}

function HoverVideo({
  src,
  poster,
  onError,
}: {
  src: string;
  poster?: string;
  onError: () => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = true;
    void video.play().catch(() => undefined);
  }, []);
  return (
    <video
      aria-hidden="true"
      autoPlay
      className="pointer-events-none absolute inset-0 z-10 h-full w-full object-cover transition-opacity duration-150"
      disablePictureInPicture
      loop
      muted
      onError={onError}
      onLoadedData={() => setVisible(true)}
      onPlaying={() => setVisible(true)}
      playsInline
      poster={poster}
      preload="metadata"
      ref={ref}
      src={src}
      style={{ opacity: visible ? 1 : 0 }}
      tabIndex={-1}
    />
  );
}

// In-place hover preview: replaces the tile still with a muted looping video
// after a short hover delay. It never enlarges/overlays neighbouring cards and
// is pointer-events-none, so it cannot compete with card clicks or the
// drag-to-timeline handle (which lives below the tile in the card body).
function HoverableMedia({
  kind,
  previewUrl,
  poster,
  className,
  style,
  drag,
  dragAssetId,
  onBlockedDragStart,
  tDragReady,
  tDragNeedImport,
  children,
}: {
  kind: string;
  previewUrl?: string;
  poster?: string;
  className?: string;
  style?: CSSProperties;
  drag?: Drag;
  dragAssetId?: string;
  onBlockedDragStart?: () => void;
  tDragReady?: string;
  tDragNeedImport?: string;
  children: ReactNode;
}) {
  const [hovering, setHovering] = useState(false);
  const [active, setActive] = useState(false);
  const [failed, setFailed] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);
  const assetDrag = usePreparedAssetDrag(drag, dragAssetId);
  const handleMediaDragStart = (event: ReactDragEvent<HTMLDivElement>) => {
    setHovering(false);
    setActive(false);
    window.clearTimeout(timerRef.current);
    if (!drag) return;
    if (!dragAssetId) {
      // Remote search/favorite results are not project assets yet; explain
      // instead of letting the drag silently do nothing.
      event.preventDefault();
      onBlockedDragStart?.();
      return;
    }
    const prepared = assetDrag.preparedRef.current;
    if (!prepared || !prepared.start(event.dataTransfer, event.currentTarget)) {
      event.preventDefault();
      drag.actions.reportFailure();
    }
  };
  useEffect(() => () => window.clearTimeout(timerRef.current), []);
  useEffect(() => {
    window.clearTimeout(timerRef.current);
    if (!hovering || kind !== "video" || !previewUrl || failed) {
      setActive(false);
      return;
    }
    timerRef.current = window.setTimeout(() => setActive(true), 180);
    return () => window.clearTimeout(timerRef.current);
  }, [hovering, kind, previewUrl, failed]);
  const playable = active && hovering && !failed && Boolean(previewUrl);
  return (
    <div
      className={className}
      draggable={Boolean(drag)}
      onDragStart={drag ? handleMediaDragStart : undefined}
      onPointerEnter={() => setHovering(true)}
      onPointerLeave={() => setHovering(false)}
      style={style}
      title={
        drag
          ? dragAssetId
            ? tDragReady ?? "拖到时间线轨道即可加入；悬停可预览"
            : tDragNeedImport ?? "先点「导入」加入素材池，再拖到时间线"
          : undefined
      }
    >
      {children}
      {playable ? (
        <HoverVideo
          onError={() => {
            setFailed(true);
            setActive(false);
          }}
          poster={poster || undefined}
          src={previewUrl!}
        />
      ) : null}
    </div>
  );
}

export function apply(ctx: PluginClientContext) {
  const { drag, locale, remote, slots, project, playback, sessions } = ctx;
  if (!locale || !slots) return;

  locale.register("chatcut.resource-library", CATALOGS);
  const t = locale.bind("chatcut.resource-library");

  const SUGGESTIONS: Record<string, Record<string, string[]>> = {
    openverse: {
      all: ["nature", "city", "music", "space", "texture"],
      image: ["nature", "city", "cat", "space", "texture"],
      audio: ["piano", "rain", "synth", "applause", "lofi"],
    },
    pexels: {
      all: ["nature", "city", "business", "technology", "people"],
      image: ["nature", "city", "office", "people", "food"],
      video: ["nature", "city", "aerial", "ocean", "coffee"],
    },
    pixabay: {
      all: ["nature", "city", "technology", "abstract", "people"],
      image: ["nature", "city", "texture", "space", "animals"],
      video: ["nature", "city", "clouds", "ocean", "animation"],
    },
    unsplash: {
      all: ["nature", "city", "people", "architecture", "texture"],
      image: ["nature", "city", "people", "architecture", "texture"],
    },
    freesound: {
      all: ["piano", "rain", "whoosh", "applause", "ambience"],
      audio: ["piano", "rain", "whoosh", "applause", "ambience"],
    },
    iconify: {
      all: ["home", "heart", "star", "settings", "play", "arrow"],
      icon: ["home", "heart", "star", "settings", "play", "arrow"],
    },
  };

  function DragToTimelineHandle({
    assetId,
    label,
    compact = false,
  }: {
    assetId: string;
    label?: string;
    compact?: boolean;
  }) {
    const { ready, preparedRef } = usePreparedAssetDrag(drag, assetId);
    if (!drag) return null;
    const displayLabel = label ?? t("拖入时间线");
    return (
      <span
        className="border-divider bg-background text-text-secondary hover:text-text-primary hover:bg-surface-elevated inline-flex cursor-grab items-center gap-1 rounded-md border font-medium select-none active:cursor-grabbing"
        draggable={ready}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        onDragStart={(event) => {
          const prepared = preparedRef.current;
          if (
            !prepared ||
            !prepared.start(event.dataTransfer, event.currentTarget)
          ) {
            event.preventDefault();
            drag.actions.reportFailure();
          }
        }}
        style={{
          padding: compact ? "2px 5px" : "2px 6px",
          fontSize: compact ? 10 : 10,
          opacity: ready ? 1 : 0.55,
        }}
        title={ready ? t("按住拖到时间线轨道放置") : t("正在准备拖拽…")}
      >
        <span style={{ letterSpacing: -1 }}>⋮⋮</span>
        {ready ? displayLabel : t("准备中…")}
      </span>
    );
  }

  function ResourceLibraryPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const projectSnap = useSyncExternalStore(
      project ? project.subscribe : EMPTY_SUBSCRIBE,
      project ? project.getSnapshot : EMPTY_PROJECT_SNAPSHOT,
    );
    const sessionsSnap = useSyncExternalStore(
      sessions ? sessions.list.subscribe : EMPTY_SUBSCRIBE,
      sessions ? sessions.list.getSnapshot : EMPTY_SESSIONS_SNAPSHOT,
    );
    const [providers, setProviders] = useState<ProviderInfo[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
    const firstLoadRef = useRef(true);
    const [view, setView] = useState<"search" | "library" | "settings">("search");
    const [libraryTab, setLibraryTab] = useState<"imports" | "favorites">("imports");
    const [activeId, setActiveId] = useState("");
    const [query, setQuery] = useState("");
    const [kind, setKind] = useState<SearchKind>("all");
    const [commercialOnly, setCommercialOnly] = useState(false);
    const [orientation, setOrientation] = useState<Orientation>("");
    const [duration, setDuration] = useState<DurationFilter>("");
    const [colorFilter, setColorFilter] = useState<string>("");
    const [autoTranslate, setAutoTranslate] = useState<boolean>(() => {
      try {
        return localStorage.getItem(AUTO_TRANSLATE_STORAGE_KEY) !== "0";
      } catch {
        return true;
      }
    });
    const [boards, setBoards] = useState<FavoriteBoard[]>(() => {
      try {
        const raw = localStorage.getItem(BOARDS_STORAGE_KEY);
        return normalizeBoards(raw ? JSON.parse(raw) : undefined);
      } catch {
        return normalizeBoards(undefined);
      }
    });
    const [favBoardMap, setFavBoardMap] = useState<Record<string, string[]>>(() => {
      try {
        const raw = localStorage.getItem(FAV_BOARD_MAP_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch {
        return {};
      }
    });
    const [activeBoardId, setActiveBoardId] = useState<string>("__all__");
    const [newBoardName, setNewBoardName] = useState("");
    const [showNewBoard, setShowNewBoard] = useState(false);
    const [audioPreviewKey, setAudioPreviewKey] = useState<string | null>(null);
    const [audioPlaying, setAudioPlaying] = useState(false);
    const [audioProgress, setAudioProgress] = useState(0);
    const [audioDuration, setAudioDuration] = useState(0);
    const [audioMeta, setAudioMeta] = useState<{
      key: string;
      title: string;
      provider: string;
      item: AssetView;
    } | null>(null);
    const [audioVolume, setAudioVolume] = useState<number>(() => {
      try {
        const raw = Number(localStorage.getItem("chatcut.rl.audition-vol.v1"));
        return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : 0.6;
      } catch {
        return 0.6;
      }
    });
    const [syncTimelineAudio, setSyncTimelineAudio] = useState<boolean>(() => {
      try {
        return localStorage.getItem("chatcut.rl.audition-sync.v1") !== "0";
      } catch {
        return true;
      }
    });
    const syncTimelineAudioRef = useRef(syncTimelineAudio);
    syncTimelineAudioRef.current = syncTimelineAudio;
    const audioElRef = useRef<HTMLAudioElement | null>(null);

    useEffect(() => {
      if (audioElRef.current) {
        audioElRef.current.volume = audioVolume;
      }
      try {
        localStorage.setItem("chatcut.rl.audition-vol.v1", String(audioVolume));
      } catch {}
    }, [audioVolume]);

    useEffect(() => {
      try {
        localStorage.setItem(
          "chatcut.rl.audition-sync.v1",
          syncTimelineAudio ? "1" : "0",
        );
      } catch {}
    }, [syncTimelineAudio]);
    const [insertingKey, setInsertingKey] = useState<string | null>(null);
    const [recentSearches, setRecentSearches] = useState<string[]>(() => {
      try {
        const raw = localStorage.getItem(RECENT_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed)
          ? parsed.filter((item): item is string => typeof item === "string").slice(0, 10)
          : [];
      } catch {
        return [];
      }
    });
    const [favorites, setFavorites] = useState<Record<string, AssetView>>(() => {
      try {
        const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === "object" ? (parsed as Record<string, AssetView>) : {};
      } catch {
        return {};
      }
    });
    const [results, setResults] = useState<AssetView[]>([]);
    const [searchMeta, setSearchMeta] = useState<SearchMeta | null>(null);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState("");
    const searchSeq = useRef(0);
    const [selected, setSelected] = useState<AssetView | null>(null);
    const [variantIndex, setVariantIndex] = useState(0);
    const [importing, setImporting] = useState(false);
    const [importError, setImportError] = useState<string | null>(null);
    const [importedId, setImportedId] = useState<string | null>(null);
    const [importedReused, setImportedReused] = useState(false);
    const [importsList, setImportsList] = useState<ImportRecord[]>([]);
    const [syncingLicenses, setSyncingLicenses] = useState(false);
    const [aiLicenseBusy, setAiLicenseBusy] = useState<"audit" | "credits" | null>(null);
    const [cacheInfo, setCacheInfo] = useState<CacheInfo | null>(null);
    const [cacheBusy, setCacheBusy] = useState(false);
    const [importStates, setImportStates] = useState<
      Record<
        string,
        {
          status: "importing" | "done" | "error";
          error?: string;
          reused?: boolean;
          assetId?: string;
        }
      >
    >({});
    const [selectedKeys, setSelectedKeys] = useState<Set<string>>(
      () => new Set(),
    );
    const [bulkBusy, setBulkBusy] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const loadMoreRef = useRef<HTMLDivElement | null>(null);

    useLayoutEffect(() => {
      const el = panelRef.current;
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
        if (selected) return;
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
    }, [fullscreen, selected]);
    const [toast, setToast] = useState<string | null>(null);
    const [testingId, setTestingId] = useState<string | null>(null);
    const [testResults, setTestResults] = useState<
      Record<string, { ok: boolean; message: string; latencyMs: number }>
    >({});
    const [showKey, setShowKey] = useState<Record<string, boolean>>({});

    async function refreshImports() {
      try {
        const res = await remote.resourceLibrary.listImports();
        if (res.ok) setImportsList(res.value.imports as ImportRecord[]);
      } catch {
        // Imported list is non-critical; keep previous snapshot.
      }
    }

    async function refreshCacheInfo() {
      try {
        const res = await remote.resourceLibrary.getCacheInfo();
        if (res.ok) setCacheInfo(res.value as CacheInfo);
      } catch {
        // Cache info is non-critical.
      }
    }

    async function clearCache() {
      if (cacheBusy) return;
      if (!window.confirm(t("清空外部素材下载缓存？已导入项目的素材不受影响，之后导入同一素材会重新下载。"))) {
        return;
      }
      setCacheBusy(true);
      try {
        const res = await remote.resourceLibrary.clearCache();
        if (!res.ok) throw res.error;
        setCacheInfo(res.value as CacheInfo);
        setToast(t("下载缓存已清空"));
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        setToast(t("清理缓存失败：{msg}", { msg: localizeHostMessage(raw, t) }));
      } finally {
        setCacheBusy(false);
      }
    }

    useEffect(() => {
      let cancelled = false;
      void (async () => {
        try {
          const res = await remote.resourceLibrary.getSettings();
          if (!res.ok) throw res.error;
          if (cancelled) return;
          setProviders(res.value.providers);
          const enabledCount = res.value.providers.filter((provider) => provider.enabled).length;
          const firstEnabled = res.value.providers.find((provider) => provider.enabled);
          if (enabledCount > 1) setActiveId(ALL_PROVIDERS_ID);
          else if (firstEnabled) setActiveId(firstEnabled.id);
          void refreshImports();
          void refreshCacheInfo();
        } catch (err) {
          if (!cancelled) {
            setLoadError(err instanceof Error ? err.message : String(err));
          }
        } finally {
          if (!cancelled) setLoaded(true);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, []);

    // Auto-save provider configuration with a short debounce.
    useEffect(() => {
      if (!loaded) return;
      if (firstLoadRef.current) {
        firstLoadRef.current = false;
        return;
      }
      setSaveState("saving");
      const timer = window.setTimeout(() => {
        void remote.resourceLibrary
          .saveSettings({
            providers: providers.map((provider) => ({
              id: provider.id,
              enabled: provider.enabled,
              apiKey: provider.apiKey,
            })),
          })
          .then((res) => {
            setSaveState(res.ok ? "saved" : "error");
          })
          .catch(() => setSaveState("error"));
      }, 400);
      return () => window.clearTimeout(timer);
    }, [providers, loaded]);

    const enabledProviders = useMemo(
      () => providers.filter((provider) => provider.enabled),
      [providers],
    );
    const isAllProviders = activeId === ALL_PROVIDERS_ID;
    const activeProvider = useMemo(
      () =>
        providers.find((provider) => provider.id === activeId && provider.enabled) ??
        null,
      [providers, activeId],
    );
    const kindTabs = useMemo(() => {
      const supported = new Set<string>();
      if (isAllProviders) {
        for (const provider of enabledProviders) {
          for (const item of provider.kinds) supported.add(item);
        }
      } else if (activeProvider) {
        for (const item of activeProvider.kinds) supported.add(item);
      }
      return [
        "all",
        ...(["image", "video", "audio", "icon"].filter((item) =>
          supported.has(item),
        ) as SearchKind[]),
      ] as SearchKind[];
    }, [isAllProviders, enabledProviders, activeProvider]);

    const readyEnabledCount = enabledProviders.filter(
      (provider) => !provider.requiresKey || Boolean(provider.apiKey.trim()),
    ).length;
    const showOrientationFilter =
      (kind === "all" || kind === "image" || kind === "video") &&
      (kindTabs.includes("image") || kindTabs.includes("video"));
    const showDurationFilter =
      (kind === "all" || kind === "audio" || kind === "video") &&
      (kindTabs.includes("audio") || kindTabs.includes("video"));

    useEffect(() => {
      if (!loaded) return;
      if (enabledProviders.length === 0) {
        if (activeId !== "") {
          setActiveId("");
          resetSearchState();
        }
        return;
      }
      const valid =
        activeId === ALL_PROVIDERS_ID || Boolean(activeProvider);
      if (!valid) {
        if (activeId !== "") resetSearchState();
        setActiveId(
          enabledProviders.length > 1
            ? ALL_PROVIDERS_ID
            : enabledProviders[0]!.id,
        );
        return;
      }
      if (!kindTabs.includes(kind)) setKind("all");
    }, [loaded, enabledProviders, activeProvider, activeId, kind, kindTabs]);

    useEffect(() => {
      if (!toast) return;
      const timer = window.setTimeout(() => setToast(null), 2600);
      return () => window.clearTimeout(timer);
    }, [toast]);

    useEffect(() => {
      if (!selected) return;
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") setSelected(null);
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [selected]);

    useEffect(() => {
      if (view === "library") void refreshImports();
      if (view === "settings") void refreshCacheInfo();
    }, [view]);

    useEffect(() => {
      const node = loadMoreRef.current;
      if (
        !node ||
        !searchMeta?.hasMore ||
        loading ||
        loadingMore ||
        typeof IntersectionObserver === "undefined"
      ) {
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries[0]?.isIntersecting) return;
          if (loading || loadingMore) return;
          void performSearch({
            query: searchMeta.query,
            kind: searchMeta.kind,
            commercialOnly: searchMeta.commercialOnly,
            orientation: searchMeta.orientation,
            duration: searchMeta.duration,
            page: searchMeta.page + 1,
            append: true,
          });
        },
        { rootMargin: "160px" },
      );
      observer.observe(node);
      return () => observer.disconnect();
    }, [searchMeta, loading, loadingMore]);


    function resetSearchState() {
      searchSeq.current += 1;
      setResults([]);
      setSearchMeta(null);
      setSelected(null);
      setSelectedKeys(new Set());
      setError(null);
      setNotice("");
      setImportedId(null);
    }

    function rememberSearch(value: string) {
      const normalized = value.trim();
      if (!normalized) return;
      setRecentSearches((prev) => {
        const next = [
          normalized,
          ...prev.filter(
            (item) => item.toLowerCase() !== normalized.toLowerCase(),
          ),
        ].slice(0, 10);
        try {
          localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage failure
        }
        return next;
      });
    }

    function clearRecentSearches() {
      setRecentSearches([]);
      try {
        localStorage.removeItem(RECENT_STORAGE_KEY);
      } catch {
        // ignore storage failure
      }
    }

    useEffect(() => {
      return () => {
        const el = audioElRef.current;
        if (el) {
          el.pause();
          el.src = "";
          audioElRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      if (!audioPlaying) return;
      const checkHidden = () => {
        const root = panelRef.current;
        if (!root) return;
        const hidden =
          !root.isConnected ||
          Boolean(root.closest("[hidden],[inert]")) ||
          root.getBoundingClientRect().width <= 0;
        if (hidden) {
          audioElRef.current?.pause();
          setAudioPlaying(false);
        }
      };
      const timer = window.setInterval(checkHidden, 500);
      return () => window.clearInterval(timer);
    }, [audioPlaying]);

    function safeTimelinePlay() {
      if (!syncTimelineAudioRef.current || !playback?.editor) return;
      try {
        void Promise.resolve(playback.editor.play()).catch(() => {});
      } catch {}
    }

    function safeTimelinePause() {
      if (!syncTimelineAudioRef.current || !playback?.editor) return;
      try {
        void Promise.resolve(playback.editor.pause()).catch(() => {});
      } catch {}
    }

    function closeAudioAuditionBar() {
      const el = audioElRef.current;
      if (el) {
        el.pause();
        el.currentTime = 0;
      }
      setAudioPlaying(false);
      setAudioProgress(0);
      setAudioPreviewKey(null);
      setAudioMeta(null);
      safeTimelinePause();
    }

    function toggleAudioPreview(item: AssetView) {
      const key = `${item.provider}:${item.id}`;
      const src = item.previewUrl || item.variants[0]?.url || "";
      if (!src) {
        setToast(t("该音频暂无可试听地址"));
        return;
      }
      if (!audioElRef.current) {
        const audio = new Audio();
        audio.preload = "none";
        audio.volume = audioVolume;
        audio.addEventListener("loadedmetadata", () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setAudioDuration(audio.duration);
          }
        });
        audio.addEventListener("timeupdate", () => {
          if (audio.duration > 0 && Number.isFinite(audio.duration)) {
            setAudioDuration(audio.duration);
            setAudioProgress(Math.min(1, Math.max(0, audio.currentTime / audio.duration)));
          }
        });
        audio.addEventListener("ended", () => {
          setAudioPlaying(false);
          setAudioProgress(0);
          safeTimelinePause();
        });
        audio.addEventListener("error", () => {
          setAudioPlaying(false);
          setToast(t("音频预览加载失败"));
        });
        audioElRef.current = audio;
      }
      const audio = audioElRef.current;
      audio.volume = audioVolume;
      if (audioPreviewKey === key && !audio.paused) {
        audio.pause();
        setAudioPlaying(false);
        safeTimelinePause();
        return;
      }
      if (audioPreviewKey !== key) {
        audio.pause();
        audio.src = src;
        audio.currentTime = 0;
        setAudioPreviewKey(key);
        setAudioProgress(0);
        setAudioDuration(item.durationMs > 0 ? item.durationMs / 1000 : 0);
      }
      setAudioMeta({
        key,
        title: item.title,
        provider: item.provider,
        item,
      });
      void audio.play().then(
        () => {
          setAudioPlaying(true);
          safeTimelinePlay();
        },
        () => {
          setAudioPlaying(false);
          setToast(t("浏览器阻止了音频自动播放或链接不可用"));
        },
      );
    }

    function saveBoards(next: FavoriteBoard[]) {
      const normalized = normalizeBoards(next);
      setBoards(normalized);
      try {
        localStorage.setItem(BOARDS_STORAGE_KEY, JSON.stringify(normalized));
      } catch {
        // ignore storage error
      }
    }

    function saveFavBoardMap(next: Record<string, string[]>) {
      setFavBoardMap(next);
      try {
        localStorage.setItem(FAV_BOARD_MAP_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage error
      }
    }

    function createBoard() {
      const name = newBoardName.trim();
      if (!name) return;
      const id = `board-${Date.now().toString(36)}`;
      saveBoards([...boards, { id, name, createdAt: Date.now() }]);
      setNewBoardName("");
      setShowNewBoard(false);
      setActiveBoardId(id);
      setToast(t("已新建画板「{name}」", { name }));
    }

    function deleteBoard(boardId: string) {
      if (boardId === DEFAULT_BOARD_ID) return;
      saveBoards(boards.filter((b) => b.id !== boardId));
      const nextMap: Record<string, string[]> = {};
      for (const [k, list] of Object.entries(favBoardMap)) {
        const filtered = list.filter((id) => id !== boardId);
        nextMap[k] = filtered.length > 0 ? filtered : [DEFAULT_BOARD_ID];
      }
      saveFavBoardMap(nextMap);
      if (activeBoardId === boardId) setActiveBoardId("__all__");
    }

    const usedAssetIds = useMemo(() => {
      const used = new Set<string>();
      const timeline =
        projectSnap?.timelines?.[projectSnap.state.timelineId] ??
        (projectSnap ? Object.values(projectSnap.timelines ?? {})[0] : undefined);
      for (const item of Object.values(timeline?.items ?? {})) {
        const aid = (item as { assetId?: unknown }).assetId;
        if (typeof aid === "string" && aid) {
          used.add(aid);
        }
      }
      return used;
    }, [projectSnap]);

    const {
      uniqueImportSummaries,
      timelineUsedCount,
      attributionNeedCount,
      nonCommercialCount,
    } = useMemo(() => {
      const seen = new Set<string>();
      const summaries: LicenseImportSummary[] = [];
      for (const record of importsList) {
        if (!record.assetId || seen.has(record.assetId)) continue;
        seen.add(record.assetId);
        summaries.push({
          assetId: record.assetId,
          title: record.title,
          provider: record.provider,
          kind: record.kind,
          creator: record.creator,
          licenseId: record.licenseId,
          licenseName: record.licenseName,
          licenseUrl: record.licenseUrl,
          sourcePageUrl: record.sourcePageUrl,
          attributionRequired: record.attributionRequired,
          commercialUse: record.commercialUse,
          derivatives: record.derivatives,
          shareAlike: record.shareAlike,
          attributionText: record.attributionText,
          onTimeline: usedAssetIds.has(record.assetId),
        });
      }
      return {
        uniqueImportSummaries: summaries,
        timelineUsedCount: summaries.filter((s) => s.onTimeline).length,
        attributionNeedCount: summaries.filter((s) => s.attributionRequired).length,
        nonCommercialCount: summaries.filter((s) => !s.commercialUse).length,
      };
    }, [importsList, usedAssetIds]);

    async function handleSyncLicenseMarkers() {
      if (syncingLicenses) return;
      setSyncingLicenses(true);
      try {
        const res = await remote.resourceLibrary.syncLicenseMarkers();
        if (!res.ok) throw res.error;
        setToast(t("已同步 {n} 个素材的版权与署名标记到工程", { n: res.value.synced }));
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        setToast(t("同步版权标记失败：{msg}", { msg: localizeHostMessage(raw, t) }));
      } finally {
        setSyncingLicenses(false);
      }
    }

    async function sendLicenseAuditToAi(mode: "audit" | "credits") {
      if (aiLicenseBusy) return;
      if (!sessions) {
        setToast(t("当前宿主未注入AI会话服务"));
        return;
      }
      if (uniqueImportSummaries.length === 0) {
        setToast(t("当前工程还没有已导入的第三方素材"));
        return;
      }
      setAiLicenseBusy(mode);
      try {
        try {
          await remote.resourceLibrary.syncLicenseMarkers();
        } catch {
          // Best-effort sync before handing off to Agent.
        }
        let targetId = sessionsSnap.chats[0]?.chatId || "";
        if (!targetId) {
          targetId = await sessions.create();
        }
        const promptText = buildLicenseAuditPrompt(mode, uniqueImportSummaries);
        const result = await sessions.using(
          targetId,
          { source: "chatcut.resource-library", signal: ctx.signal },
          async (reference) => {
            const binding = await reference.ready;
            return binding.session.prompt(
              [{ type: "text", text: promptText }],
              "queue",
            );
          },
        );
        if (!result.ok) throw result.error;
        setToast(
          mode === "audit"
            ? t("已派单给 ChatCut AI 核查时间线版权风险")
            : t("已派单给 ChatCut AI 生成片尾署名文案"),
        );
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        setToast(t("发送 AI 失败：{msg}", { msg: localizeHostMessage(raw, t) }));
      } finally {
        setAiLicenseBusy(null);
      }
    }

    async function insertItemToPlayhead(item: AssetView, indexOverride?: number) {
      const key = `${item.provider}:${item.id}`;
      if (insertingKey === key) return;
      const index = indexOverride ?? preferredVariantIndex(item);
      const variant = item.variants[index] ?? item.variants[0];
      if (!variant) {
        setToast(t("该素材没有可插入的文件地址"));
        return;
      }
      setInsertingKey(key);
      markImportState(key, { status: "importing" });
      try {
        const snapshot = project?.getSnapshot();
        const frame = Math.max(
          0,
          Math.round(playback?.editor.getSnapshot().frame ?? 0),
        );
        const timelineId = snapshot?.state.timelineId;
        const res = await remote.resourceLibrary.insertAtPlayhead({
          assetId: importedAssetIdFor(item),
          timelineId,
          frame,
          durationSec: item.kind === "icon" ? 3 : 5,
          provider: item.provider,
          sourceId: item.id,
          kind: item.kind,
          title: item.title,
          creator: item.creator,
          creatorUrl: item.creatorUrl,
          sourcePageUrl: item.sourcePageUrl,
          thumbnailUrl: item.thumbnailUrl,
          previewUrl: item.previewUrl,
          url: variant.url,
          variantLabel: variant.label,
          mime: variant.mime,
          format: item.format,
          licenseId: item.license.id,
          licenseName: item.license.name,
          licenseUrl: item.license.url,
          attributionRequired: item.license.attributionRequired,
          commercialUse: item.license.commercialUse,
          derivatives: item.license.derivatives,
          shareAlike: item.license.shareAlike,
          attributionText: item.license.attributionText,
        });
        if (!res.ok) throw res.error;
        const inserted = res.value;
        markImportState(key, {
          status: "done",
          reused: inserted.reused,
          assetId: inserted.assetId,
        });
        setToast(t("已插入到播放头（第 {frame} 帧）", { frame: inserted.startFrame }));
        void refreshImports();
        void refreshCacheInfo();
      } catch (err) {
        const message = localizeHostMessage(err instanceof Error ? err.message : String(err), t);
        markImportState(key, { status: "error", error: message });
        setToast(t("插入失败：{msg}", { msg: message }));
      } finally {
        setInsertingKey(null);
      }
    }

    function toggleFavorite(item: AssetView) {
      const key = `${item.provider}:${item.id}`;
      const exists = Boolean(favorites[key]);
      const next = { ...favorites };
      if (exists) {
        delete next[key];
      } else {
        next[key] = item;
        if (!favBoardMap[key]) {
          const targetBoard = activeBoardId !== "__all__" ? activeBoardId : DEFAULT_BOARD_ID;
          saveFavBoardMap({ ...favBoardMap, [key]: [targetBoard] });
        }
      }
      setFavorites(next);
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        setToast(t("收藏保存失败：本地存储不可用"));
        return;
      }
      setToast(
        exists
          ? t("已取消收藏「{title}」", { title: item.title })
          : t("已收藏「{title}」", { title: item.title }),
      );
    }

    async function performSearch(options?: {
      query?: string;
      kind?: SearchKind;
      commercialOnly?: boolean;
      orientation?: Orientation;
      duration?: DurationFilter;
      color?: string;
      page?: number;
      append?: boolean;
      providerId?: string;
      rawQuery?: boolean;
    }) {
      const rawQ = (options?.query ?? query).trim();
      const cnSuggestion = !options?.rawQuery ? suggestEnglishQuery(rawQ) : null;
      const q =
        autoTranslate && cnSuggestion && !options?.rawQuery
          ? cnSuggestion.suggested
          : rawQ;
      const nextKind = options?.kind ?? kind;
      const nextCommercial = options?.commercialOnly ?? commercialOnly;
      const nextOrientation = options?.orientation ?? orientation;
      const nextDuration = options?.duration ?? duration;
      const nextColor = options?.color ?? colorFilter;
      const page = options?.page ?? 1;
      const append = Boolean(options?.append);
      const scopeId = options?.providerId ?? activeId;
      const scopeIsAll = scopeId === ALL_PROVIDERS_ID;
      const scopeProvider = scopeIsAll
        ? null
        : (providers.find(
            (provider) => provider.id === scopeId && provider.enabled,
          ) ?? null);
      if (!q) {
        setError(t("请输入搜索关键词"));
        return;
      }
      let providerPool: ProviderInfo[];
      if (scopeIsAll) {
        providerPool = enabledProviders.filter(
          (provider) => !provider.requiresKey || Boolean(provider.apiKey.trim()),
        );
        if (providerPool.length === 0) {
          setError(t("请先在「提供商设置」中启用至少一个可用来源并填写 API Key"));
          return;
        }
      } else if (scopeProvider) {
        if (scopeProvider.requiresKey && !scopeProvider.apiKey.trim()) {
          setError(t("请先在「提供商设置」中填写 {name} API Key", { name: scopeProvider.name }));
          return;
        }
        providerPool = [scopeProvider];
      } else {
        setError(t("请先在「提供商设置」中启用至少一个素材提供商"));
        return;
      }
      const capableProviders = providerPool.filter(
        (provider) =>
          nextKind === "all" || provider.kinds.includes(nextKind),
      );
      if (capableProviders.length === 0) {
        setError(t("所选来源不支持「{kind}」类型检索", { kind: localizeKindLabel(nextKind, t) }));
        return;
      }
      const skippedCount = providerPool.length - capableProviders.length;
      const perProvider =
        capableProviders.length > 1
          ? Math.max(6, Math.ceil(24 / capableProviders.length))
          : 24;
      const seq = ++searchSeq.current;
      setError(null);
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setResults([]);
        setSearchMeta(null);
        setNotice("");
        setSelectedKeys(new Set());
      }
      try {
        const settled = await Promise.allSettled(
          capableProviders.map((provider) =>
            remote.resourceLibrary.search({
              providerId: provider.id,
              query: q,
              kind: nextKind,
              commercialOnly: nextCommercial,
              page,
              perPage: perProvider,
              orientation: nextOrientation,
              duration: nextDuration,
              color: nextColor,
            }),
          ),
        );
        if (seq !== searchSeq.current) return;
        const lists: AssetView[][] = [];
        const notices: string[] = [];
        const failures: string[] = [];
        let total = 0;
        let hasMore = false;
        capableProviders.forEach((provider, index) => {
          const settledItem = settled[index];
          if (!settledItem || settledItem.status === "rejected") {
            const raw = settledItem?.reason instanceof Error ? settledItem.reason.message : String(settledItem?.reason);
            failures.push(`${provider.name}: ${localizeHostMessage(raw, t)}`);
            return;
          }
          const res = settledItem.value;
          if (!res.ok) {
            failures.push(`${provider.name}: ${localizeHostMessage(res.error.message, t)}`);
            return;
          }
          const value = res.value;
          lists.push(value.results as AssetView[]);
          total += value.total;
          hasMore = hasMore || value.hasMore;
          if (value.notice) notices.push(localizeHostMessage(value.notice, t));
        });
        if (lists.length === 0) {
          throw new Error(failures.join("; ") || t("检索失败"));
        }
        if (autoTranslate && cnSuggestion && !options?.rawQuery) {
          notices.unshift(t("已自动译为英文检索「{q}」", { q: cnSuggestion.suggested }));
        }
        if (skippedCount > 0) {
          notices.unshift(
            t("已跳过 {n} 个不支持「{kind}」的来源", {
              n: skippedCount,
              kind: localizeKindLabel(nextKind, t),
            }),
          );
        }
        if (failures.length > 0) {
          notices.push(t("{n} 个来源失败：{detail}", { n: failures.length, detail: failures.join("; ") }));
        }
        const merged = interleaveLists(lists);
        setResults((prev) => (append ? [...prev, ...merged] : merged));
        setSearchMeta({
          providerId: scopeIsAll ? ALL_PROVIDERS_ID : scopeProvider!.id,
          query: q,
          kind: nextKind,
          commercialOnly: nextCommercial,
          orientation: nextOrientation,
          duration: nextDuration,
          color: nextColor,
          page,
          hasMore,
          total,
        });
        setNotice(notices.join("；"));
        rememberSearch(q);
      } catch (err) {
        if (seq === searchSeq.current) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (seq === searchSeq.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    }

    function changeColorFilter(nextColor: string) {
      const target = colorFilter === nextColor ? "" : nextColor;
      setColorFilter(target);
      if (searchMeta) {
        void performSearch({
          query: query.trim() || searchMeta.query,
          kind,
          color: target,
          page: 1,
        });
      }
    }

    function chooseKind(next: SearchKind) {
      if (next === kind) return;
      setKind(next);
      if (searchMeta) {
        void performSearch({
          query: query.trim() || searchMeta.query,
          kind: next,
          commercialOnly,
          page: 1,
        });
      }
    }

    function toggleCommercial(next: boolean) {
      setCommercialOnly(next);
      if (searchMeta) {
        void performSearch({
          query: query.trim() || searchMeta.query,
          kind,
          commercialOnly: next,
          page: 1,
        });
      }
    }

    function changeOrientation(next: Orientation) {
      setOrientation(next);
      if (searchMeta) {
        void performSearch({
          query: query.trim() || searchMeta.query,
          kind,
          page: 1,
          orientation: next,
        });
      }
    }

    function changeDuration(next: DurationFilter) {
      setDuration(next);
      if (searchMeta) {
        void performSearch({
          query: query.trim() || searchMeta.query,
          kind,
          page: 1,
          duration: next,
        });
      }
    }

    function selectProvider(id: string) {
      if (id === activeId) {
        setView("search");
        return;
      }
      setActiveId(id);
      setView("search");
      // Source chips are filters: keep the search term and all active filters.
      // Only clamp the kind when the newly selected scope cannot serve it.
      const scopeIsAll = id === ALL_PROVIDERS_ID;
      const scopeProvider = scopeIsAll
        ? null
        : (providers.find(
            (provider) => provider.id === id && provider.enabled,
          ) ?? null);
      const supported = new Set<string>();
      if (scopeIsAll) {
        for (const provider of enabledProviders) {
          for (const item of provider.kinds) supported.add(item);
        }
      } else if (scopeProvider) {
        for (const item of scopeProvider.kinds) supported.add(item);
      }
      const nextKind: SearchKind =
        kind === "all" || supported.has(kind) ? kind : "all";
      if (nextKind !== kind) setKind(nextKind);
      const term = query.trim() || searchMeta?.query.trim() || "";
      setError(null);
      setNotice("");
      if (searchMeta && term) {
        // Re-run the current search under the selected source scope so the
        // chip behaves like a filter over the aggregated search.
        if (!query.trim()) setQuery(term);
        void performSearch({
          providerId: id,
          query: term,
          kind: nextKind,
          commercialOnly,
          orientation,
          duration,
          page: 1,
        });
      }
    }

    function patchProvider(id: string, patch: Partial<ProviderInfo>) {
      setProviders((prev) =>
        prev.map((provider) => (provider.id === id ? { ...provider, ...patch } : provider)),
      );
    }

    async function testProvider(provider: ProviderInfo) {
      if (testingId) return;
      setTestingId(provider.id);
      try {
        const res = await remote.resourceLibrary.testProvider({
          id: provider.id,
          apiKey: provider.apiKey,
        });
        if (!res.ok) throw res.error;
        setTestResults((prev) => ({ ...prev, [provider.id]: res.value }));
      } catch (err) {
        setTestResults((prev) => ({
          ...prev,
          [provider.id]: {
            ok: false,
            message: err instanceof Error ? err.message : String(err),
            latencyMs: 0,
          },
        }));
      } finally {
        setTestingId(null);
      }
    }

    async function copyText(text: string, label: string) {
      try {
        if (!navigator.clipboard) throw new Error("clipboard unavailable");
        await navigator.clipboard.writeText(text);
        setToast(label);
      } catch {
        setToast(t("复制失败，请手动选择文本复制"));
      }
    }

    function importedAssetIdFor(item: AssetView): string | undefined {
      const record = importsList.find(
        (row) => row.provider === item.provider && row.sourceId === item.id,
      );
      return record?.assetId || undefined;
    }

    function openDetail(item: AssetView) {
      setSelected(item);
      setVariantIndex(preferredVariantIndex(item));
      setImportError(null);
      setImportedId(null);
      setImportedReused(false);
      setImporting(false);
    }

    async function importItem(
      item: AssetView,
      index: number,
    ): Promise<ImportResult> {
      const variant = item.variants[index] ?? item.variants[0];
      if (!variant) throw new Error(t("该素材没有可导入的文件地址"));
      const res = await remote.resourceLibrary.importAsset({
        provider: item.provider,
        sourceId: item.id,
        kind: item.kind,
        title: item.title,
        creator: item.creator,
        creatorUrl: item.creatorUrl,
        sourcePageUrl: item.sourcePageUrl,
        thumbnailUrl: item.thumbnailUrl,
        previewUrl: item.previewUrl,
        url: variant.url,
        variantLabel: variant.label,
        mime: variant.mime,
        format: item.format,
        licenseId: item.license.id,
        licenseName: item.license.name,
        licenseUrl: item.license.url,
        attributionRequired: item.license.attributionRequired,
        commercialUse: item.license.commercialUse,
        derivatives: item.license.derivatives,
        shareAlike: item.license.shareAlike,
        attributionText: item.license.attributionText,
      });
      if (!res.ok) throw res.error;
      return res.value as ImportResult;
    }

    function importSuccessText(title: string, result: ImportResult): string {
      if (result.reused) return t("「{title}」已在素材池中，直接复用（未重复下载）", { title });
      if (result.cacheHit) return t("已从本地缓存导入「{title}」到素材池", { title });
      return t("已导入「{title}」到素材池", { title });
    }

    function markImportState(
      key: string,
      next: {
        status: "importing" | "done" | "error";
        error?: string;
        reused?: boolean;
        assetId?: string;
      },
    ) {
      setImportStates((prev) => ({ ...prev, [key]: next }));
    }

    async function importSelected() {
      if (!selected || importing) return;
      setImporting(true);
      setImportError(null);
      setImportedId(null);
      setImportedReused(false);
      const key = `${selected.provider}:${selected.id}`;
      try {
        const result = await importItem(selected, variantIndex);
        setImportedId(result.assetId);
        setImportedReused(result.reused);
        markImportState(key, {
          status: "done",
          reused: result.reused,
          assetId: result.assetId,
        });
        setToast(importSuccessText(selected.title, result));
        void refreshImports();
        void refreshCacheInfo();
      } catch (err) {
        setImportError(err instanceof Error ? err.message : String(err));
      } finally {
        setImporting(false);
      }
    }

    function quickImport(item: AssetView) {
      const key = `${item.provider}:${item.id}`;
      const current = importStates[key];
      if (current?.status === "importing" || current?.status === "done") return;
      markImportState(key, { status: "importing" });
      void importItem(item, preferredVariantIndex(item))
        .then((result) => {
          markImportState(key, {
            status: "done",
            reused: result.reused,
            assetId: result.assetId,
          });
          setToast(importSuccessText(item.title, result));
          void refreshImports();
          void refreshCacheInfo();
        })
        .catch((err) => {
          const message = localizeHostMessage(err instanceof Error ? err.message : String(err), t);
          markImportState(key, { status: "error", error: message });
          setToast(t("导入失败：{msg}", { msg: message }));
        });
    }

    function toggleSelect(key: string) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    }

    async function importSelectedBatch() {
      if (bulkBusy) return;
      const items = results.filter((item) => {
        const key = `${item.provider}:${item.id}`;
        if (!selectedKeys.has(key)) return false;
        const state = importStates[key];
        return state?.status !== "importing" && state?.status !== "done";
      });
      if (items.length === 0) {
        setToast(t("所选素材均已导入或正在导入"));
        return;
      }
      setBulkBusy(true);
      const queue = [...items];
      let success = 0;
      let failed = 0;
      const worker = async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          if (!item) break;
          const key = `${item.provider}:${item.id}`;
          markImportState(key, { status: "importing" });
          try {
            const result = await importItem(item, preferredVariantIndex(item));
            success += 1;
            markImportState(key, {
              status: "done",
              reused: result.reused,
              assetId: result.assetId,
            });
          } catch (err) {
            failed += 1;
            markImportState(key, {
              status: "error",
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
      };
      const concurrency = Math.min(4, queue.length);
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      setBulkBusy(false);
      setToast(
        failed > 0
          ? t("并行导入完成：成功 {ok} 项，失败 {fail} 项", { ok: success, fail: failed })
          : t("并行导入完成：成功 {ok} 项", { ok: success }),
      );
      void refreshImports();
      void refreshCacheInfo();
      if (failed === 0) setSelectedKeys(new Set());
    }

    if (!loaded) {
      return (
        <div className="bg-background text-text-primary flex h-full items-center justify-center p-6">
          <div className="text-text-tertiary text-xs">{t("加载素材来源设置…")}</div>
        </div>
      );
    }

    if (loadError) {
      return (
        <div className="bg-background text-text-primary flex h-full items-center justify-center p-6">
          <div className="border-destructive/40 bg-destructive/10 text-destructive max-w-md rounded-lg border px-3 py-2 text-xs">
            {t("读取设置失败：{msg}", { msg: localizeHostMessage(loadError, t) })}
          </div>
        </div>
      );
    }

    const selectedVariant = selected
      ? (selected.variants[variantIndex] ?? selected.variants[0])
      : undefined;
    const suggestions = isAllProviders
      ? ["nature", "city", "music", "home", "heart"]
      : (activeProvider &&
          (SUGGESTIONS[activeProvider.id]?.[kind] ??
            SUGGESTIONS[activeProvider.id]?.all)) ||
        ["nature", "city", "music"];
    const showResults = results.length > 0;
    const showInitial = !loading && !showResults && !error && !searchMeta;

    return (
      <div
        className="bg-background text-text-primary relative flex h-full min-h-0 flex-col overflow-hidden"
        ref={panelRef}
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
        {/* Compact toolbar tabs aligned with the built-in Media Pool */}
        <div className="border-divider bg-background flex shrink-0 items-center gap-1 border-b px-2 py-1.5">
          <button
            className={
              view === "search"
                ? "bg-surface-elevated text-text-primary rounded-control px-2 py-1 text-xs font-medium shadow-sm"
                : "text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded-control px-2 py-1 text-xs"
            }
            onClick={() => setView("search")}
            type="button"
          >
            {t("搜索")}
          </button>
          <button
            className={
              view === "library"
                ? "bg-surface-elevated text-text-primary rounded-control px-2 py-1 text-xs font-medium shadow-sm"
                : "text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded-control px-2 py-1 text-xs"
            }
            onClick={() => setView("library")}
            type="button"
          >
            {t("素材库")}
            {importsList.length + Object.keys(favorites).length > 0
              ? ` ${importsList.length + Object.keys(favorites).length}`
              : ""}
          </button>
          <button
            className={
              view === "settings"
                ? "bg-surface-elevated text-text-primary rounded-control px-2 py-1 text-xs font-medium shadow-sm"
                : "text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded-control px-2 py-1 text-xs"
            }
            onClick={() => setView("settings")}
            type="button"
          >
            {t("设置")}
          </button>
          <span className="text-text-tertiary ml-auto px-1 text-[10px] tabular-nums">
            v0.10.2
          </span>
          <button
            aria-pressed={fullscreen}
            className={
              fullscreen
                ? "border-divider bg-surface-elevated text-text-primary rounded-control border px-1.5 py-0.5 text-[10px] font-medium"
                : "text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded-control px-1.5 py-0.5 text-[10px]"
            }
            onClick={() => setFullscreen((prev) => !prev)}
            title={`${fullscreen ? t("取消全屏") : t("全屏")} (Esc)`}
            type="button"
          >
            {fullscreen ? `⤡ ${t("取消全屏")}` : `⤢ ${t("全屏")}`}
          </button>
        </div>

        {view === "settings" ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <div className="border-divider bg-surface-overlay mb-3 flex items-start gap-2 rounded-xl border p-2.5 text-[11px] leading-relaxed">
              <span className="text-text-tertiary mt-0.5 shrink-0">
                <Icon name="shield" size={14} />
              </span>
              <div className="text-text-secondary min-w-0 flex-1">
                {t("仅启用需要的来源；API Key 只保存在本机插件存储中，不会随插件分发。素材使用请遵守各来源许可与署名要求。")}
              </div>
              <span
                className={
                  saveState === "error"
                    ? "text-destructive shrink-0 text-[10px]"
                    : "text-text-tertiary shrink-0 text-[10px]"
                }
              >
                {saveState === "saving"
                  ? t("保存中…")
                  : saveState === "saved"
                    ? t("已保存")
                    : saveState === "error"
                      ? t("保存失败")
                      : ""}
              </span>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                gap: 10,
              }}
            >
              {providers.map((provider) => {
                const test = testResults[provider.id];
                const testing = testingId === provider.id;
                const missingKey = provider.requiresKey && !provider.apiKey.trim();
                return (
                  <div
                    className="border-divider bg-surface-overlay flex flex-col gap-2.5 rounded-xl border p-3"
                    key={provider.id}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                        style={{ backgroundColor: provider.accent }}
                      >
                        {provider.name.slice(0, 1)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold">{provider.name}</span>
                          {provider.requiresKey ? (
                            <span className="text-text-tertiary bg-surface-elevated rounded px-1.5 py-0.5 text-[10px]">
                              {t("需 API Key")}
                            </span>
                          ) : (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                              style={{ backgroundColor: "rgba(16,185,129,0.13)", color: "rgb(5,150,105)" }}
                            >
                              {t("免密钥")}
                            </span>
                          )}
                          {provider.kinds.map((item) => (
                            <span
                              className="text-text-tertiary bg-surface-elevated rounded px-1.5 py-0.5 text-[10px]"
                              key={item}
                            >
                              {localizeKindLabel(item, t)}
                            </span>
                          ))}
                        </div>
                        <div className="text-text-tertiary mt-1 text-[11px] leading-relaxed">
                          {localizeProviderDesc(provider, t)}
                        </div>
                      </div>
                      <button
                        aria-checked={provider.enabled}
                        aria-label={t("{name} 启用", { name: provider.name })}
                        onClick={() =>
                          patchProvider(provider.id, { enabled: !provider.enabled })
                        }
                        role="switch"
                        style={{
                          width: 34,
                          height: 19,
                          borderRadius: 999,
                          border: "none",
                          padding: 0,
                          position: "relative",
                          flexShrink: 0,
                          cursor: "pointer",
                          backgroundColor: provider.enabled
                            ? "var(--color-editor-starter-accent, #2563eb)"
                            : "rgba(148,163,184,0.42)",
                          transition: "background-color 140ms ease",
                        }}
                        type="button"
                      >
                        <span
                          style={{
                            position: "absolute",
                            top: 2,
                            left: provider.enabled ? 17 : 2,
                            width: 15,
                            height: 15,
                            borderRadius: 999,
                            backgroundColor: "#fff",
                            boxShadow: "0 1px 2px rgba(0,0,0,0.28)",
                            transition: "left 140ms ease",
                          }}
                        />
                      </button>
                    </div>

                    {provider.requiresKey ? (
                      <div className="space-y-1.5">
                        <div
                          className="border-divider bg-background focus-within:border-text-secondary flex items-center gap-1 rounded-lg border px-2"
                          style={{ height: 32 }}
                        >
                          <input
                            autoComplete="off"
                            className="text-text-primary min-w-0 flex-1 bg-transparent text-xs outline-none"
                            onChange={(event) =>
                              patchProvider(provider.id, {
                                apiKey: event.target.value,
                              })
                            }
                            placeholder={localizeProviderKeyPlaceholder(provider, t)}
                            spellCheck={false}
                            type={showKey[provider.id] ? "text" : "password"}
                            value={provider.apiKey}
                          />
                          <button
                            className="text-text-tertiary hover:text-text-primary px-1 text-[10px]"
                            onClick={() =>
                              setShowKey((prev) => ({
                                ...prev,
                                [provider.id]: !prev[provider.id],
                              }))
                            }
                            type="button"
                          >
                            {showKey[provider.id] ? t("隐藏") : t("显示")}
                          </button>
                        </div>
                        {PAUSED_KEY_PROVIDERS.has(provider.id) ? (
                          <div
                            className="rounded-control border px-2 py-1 text-[10px] leading-relaxed"
                            style={{
                              borderColor: "rgba(245,158,11,0.32)",
                              backgroundColor: "rgba(245,158,11,0.1)",
                              color: "rgb(180,83,9)",
                            }}
                          >
                            {t("pexels.pausedNotice")}
                          </div>
                        ) : null}
                        {PROVIDER_KEY_HINT_KEYS[provider.id] ? (
                          <div className="text-text-tertiary bg-background/60 border-divider rounded-control border px-2 py-1 text-[10px] leading-relaxed">
                            {t(PROVIDER_KEY_HINT_KEYS[provider.id]!)}
                          </div>
                        ) : null}
                        <div className="flex items-center justify-between text-[10px]">
                          <a
                            className="text-text-secondary hover:text-text-primary inline-flex items-center gap-1 underline decoration-dotted underline-offset-2"
                            href={provider.keyUrl}
                            rel="noreferrer"
                            target="_blank"
                          >
                            {PAUSED_KEY_PROVIDERS.has(provider.id)
                              ? t("查看官方说明")
                              : t("获取 API Key")}
                            <Icon name="external" size={10} />
                          </a>
                          <a
                            className="text-text-tertiary hover:text-text-secondary"
                            href={provider.docsUrl}
                            rel="noreferrer"
                            target="_blank"
                          >
                            {t("接口文档")}
                          </a>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="text-text-tertiary bg-background/60 border-divider rounded-control border px-2 py-1.5 text-[11px]">
                          {t("无需 API Key，启用后可直接检索")}
                        </div>
                        <div className="flex items-center justify-between text-[10px]">
                          <a
                            className="text-text-secondary hover:text-text-primary inline-flex items-center gap-1 underline decoration-dotted underline-offset-2"
                            href={provider.keyUrl}
                            rel="noreferrer"
                            target="_blank"
                          >
                            {t("访问官网")}
                            <Icon name="external" size={10} />
                          </a>
                          <a
                            className="text-text-tertiary hover:text-text-secondary"
                            href={provider.docsUrl}
                            rel="noreferrer"
                            target="_blank"
                          >
                            {t("接口文档")}
                          </a>
                        </div>
                      </div>
                    )}

                    <div className="border-divider flex items-center justify-between gap-2 border-t pt-2">
                      <div className="min-w-0 flex-1 text-[10px] leading-tight">
                        {test ? (
                          <span
                            className={
                              test.ok ? "text-emerald-600" : "text-destructive"
                            }
                          >
                            {test.ok ? "✓ " : "✕ "}
                            {localizeHostMessage(test.message, t)}
                            {test.ok && test.latencyMs > 0
                              ? ` · ${test.latencyMs}ms`
                              : ""}
                          </span>
                        ) : missingKey ? (
                          <span className="text-text-tertiary">{t("未填写 Key")}</span>
                        ) : provider.enabled ? (
                          <span className="text-text-tertiary">{t("已启用")}</span>
                        ) : (
                          <span className="text-text-tertiary">{t("未启用")}</span>
                        )}
                      </div>
                      <Button
                        disabled={testing || missingKey}
                        onClick={() => void testProvider(provider)}
                        size="compact"
                        variant="outline"
                      >
                        {testing ? t("测试中…") : t("测试连接")}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="border-divider bg-surface-overlay mt-3 space-y-2 rounded-control border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">{t("更多素材站（外链直达）")}</span>
                <span className="text-text-tertiary text-[10px]">
                  {t("无公开API或条款受限的来源")}
                </span>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                  gap: 8,
                }}
              >
                {EXTERNAL_RESOURCE_LINKS.map((link) => (
                  <a
                    className="border-divider bg-background hover:bg-surface-elevated group flex items-start justify-between gap-2 rounded-control border px-2.5 py-2 transition-colors"
                    href={link.url}
                    key={link.name}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span className="text-text-primary text-xs font-medium">
                          {link.name}
                        </span>
                        <span className="text-text-tertiary bg-surface-elevated rounded px-1 py-0.5 text-[9px]">
                          {t(`more.${link.id}.kinds`)}
                        </span>
                      </span>
                      <span className="text-text-tertiary mt-1 block text-[10px] leading-relaxed">
                        {t(`more.${link.id}.note`)}
                      </span>
                    </span>
                    <span className="text-text-tertiary group-hover:text-text-primary shrink-0">
                      <Icon name="external" size={12} />
                    </span>
                  </a>
                ))}
              </div>
              <div className="text-text-tertiary text-[10px] leading-relaxed">
                {t("这些站点需跳转官网检索与下载；如需长期自动检索，请使用上方已接入的 API 提供商。")}
              </div>
            </div>

            <div className="border-divider bg-surface-overlay mt-3 space-y-4 rounded-control border p-3">
              <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">{t("下载缓存")}</span>
                <span className="text-text-tertiary text-[10px] tabular-nums">
                  {cacheInfo
                    ? t("{n} 个文件 · {size}", {
                        n: cacheInfo.fileCount,
                        size: formatBytes(cacheInfo.totalBytes) || "0 KB",
                      })
                    : t("读取中…")}
                </span>
              </div>
              <div className="text-text-tertiary text-[11px] leading-relaxed">
                {t("外部素材会先下载到本地缓存目录并按素材地址复用；同一项目重复导入同一素材会直接复用素材池中的记录，不重复下载，也不会创建重复副本。")}
              </div>
              {cacheInfo ? (
                <div className="flex items-center gap-1.5">
                  <code className="border-divider bg-background text-text-secondary min-w-0 flex-1 truncate rounded-md border px-2 py-1 text-[10px]">
                    {cacheInfo.dir}
                  </code>
                  <button
                    className="text-text-tertiary hover:text-text-primary shrink-0 rounded-md border border-transparent px-1.5 py-1 text-[10px] hover:border-divider"
                    onClick={() => void copyText(cacheInfo.dir, t("已复制缓存目录"))}
                    type="button"
                  >
                    {t("复制路径")}
                  </button>
                </div>
              ) : null}
              <div className="flex justify-end gap-1.5">
                <Button
                  onClick={() => void refreshCacheInfo()}
                  size="compact"
                  variant="ghost"
                >
                  {t("刷新")}
                </Button>
                <Button
                  disabled={cacheBusy}
                  onClick={() => void clearCache()}
                  size="compact"
                  variant="outline"
                >
                  {cacheBusy ? t("清理中…") : t("清空缓存")}
                </Button>
              </div>
              </div>
            </div>
          </div>
        ) : view === "library" ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <div className="border-divider bg-surface-overlay mb-3 inline-flex rounded-lg border p-0.5">
              <button
                className={
                  libraryTab === "imports"
                    ? "bg-surface-elevated text-text-primary rounded-md px-2.5 py-1 text-[11px] font-medium shadow-sm"
                    : "text-text-tertiary hover:text-text-primary rounded-md px-2.5 py-1 text-[11px]"
                }
                onClick={() => setLibraryTab("imports")}
                type="button"
              >
                {t("已导入")} {importsList.length}
              </button>
              <button
                className={
                  libraryTab === "favorites"
                    ? "bg-surface-elevated text-text-primary rounded-md px-2.5 py-1 text-[11px] font-medium shadow-sm"
                    : "text-text-tertiary hover:text-text-primary rounded-md px-2.5 py-1 text-[11px]"
                }
                onClick={() => setLibraryTab("favorites")}
                type="button"
              >
                {t("收藏")} {Object.keys(favorites).length}
              </button>
            </div>
            {libraryTab === "imports" ? (
              importsList.length === 0 ? (
              <div className="border-divider bg-surface-overlay flex flex-col items-center gap-3 rounded-xl border px-4 py-10 text-center">
                <div className="bg-surface-elevated text-text-secondary flex h-10 w-10 items-center justify-center rounded-full">
                  <Icon name="download" size={18} />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium">{t("还没有导入记录")}</div>
                  <div className="text-text-tertiary text-[11px] leading-relaxed">
                    {t("从搜索页导入的素材会出现在这里，并同步进入当前项目的素材池。")}
                  </div>
                </div>
                <Button
                  onClick={() => setView("search")}
                  size="compact"
                  variant="secondary"
                >
                  {t("去搜索素材")}
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="border-divider bg-surface-overlay flex flex-col gap-2 rounded-xl border p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium">{t("版权合规与 AI 协作")}</span>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="bg-surface-elevated text-text-secondary rounded px-1.5 py-0.5">
                        {t("时间线已用 {used}/{total}", {
                          used: timelineUsedCount,
                          total: uniqueImportSummaries.length,
                        })}
                      </span>
                      <span
                        className="rounded px-1.5 py-0.5"
                        style={{
                          backgroundColor:
                            attributionNeedCount > 0
                              ? "rgba(245, 158, 11, 0.14)"
                              : "rgba(16, 185, 129, 0.12)",
                          color: attributionNeedCount > 0 ? "#d97706" : "#059669",
                        }}
                      >
                        {t("需署名 {n}", { n: attributionNeedCount })}
                      </span>
                      {nonCommercialCount > 0 ? (
                        <span
                          className="rounded px-1.5 py-0.5 font-medium"
                          style={{
                            backgroundColor: "rgba(239, 68, 68, 0.14)",
                            color: "#dc2626",
                          }}
                        >
                          {t("非商用风险 {n}", { n: nonCommercialCount })}
                        </span>
                      ) : (
                        <span
                          className="rounded px-1.5 py-0.5"
                          style={{
                            backgroundColor: "rgba(16, 185, 129, 0.12)",
                            color: "#059669",
                          }}
                        >
                          {t("全部可商用")}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      disabled={syncingLicenses}
                      onClick={() => void handleSyncLicenseMarkers()}
                      size="compact"
                      variant="secondary"
                    >
                      {syncingLicenses ? t("同步中…") : t("同步版权到工程")}
                    </Button>
                    <Button
                      disabled={aiLicenseBusy !== null}
                      onClick={() => void sendLicenseAuditToAi("audit")}
                      size="compact"
                      variant="secondary"
                    >
                      {aiLicenseBusy === "audit" ? t("派单中…") : t("✦ AI 核查版权")}
                    </Button>
                    <Button
                      disabled={aiLicenseBusy !== null}
                      onClick={() => void sendLicenseAuditToAi("credits")}
                      size="compact"
                      variant="default"
                    >
                      {aiLicenseBusy === "credits" ? t("派单中…") : t("✦ AI 生成片尾署名")}
                    </Button>
                  </div>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(148px, 1fr))",
                    gap: "12px 10px",
                  }}
                >
                {importsList.map((record) => {
                  const license: LicenseView = {
                    id: record.licenseId,
                    name: record.licenseName,
                    url: record.licenseUrl,
                    attributionRequired: record.attributionRequired,
                    commercialUse: record.commercialUse,
                    derivatives: record.derivatives,
                    shareAlike: record.shareAlike,
                    attributionText: record.attributionText,
                  };
                  return (
                    <div
                      className="group flex min-w-0 flex-col gap-1"
                      key={`${record.assetId}-${record.importedAt}`}
                    >
                      <HoverableMedia
                        className="bg-surface-raised relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-control"
                        drag={drag}
                        dragAssetId={record.assetId || undefined}
                        kind={record.kind}
                        poster={record.thumbnailUrl}
                        previewUrl={record.previewUrl}
                        tDragNeedImport={t("先点「导入」加入素材池，再拖到时间线")}
                        tDragReady={t("拖到时间线轨道即可加入；悬停可预览")}
                        style={{
                          border: "1px solid var(--divider)",
                          backgroundColor:
                            record.kind === "icon" ? "#f1f5f9" : "#0f172a",
                          backgroundImage:
                            record.kind === "icon"
                              ? "linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%, transparent 75%, rgba(148,163,184,0.14) 75%), linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%, transparent 75%, rgba(148,163,184,0.14) 75%)"
                              : record.kind === "audio"
                                ? "radial-gradient(circle at 50% 42%, rgba(99,102,241,0.38), rgba(15,23,42,0) 72%)"
                                : undefined,
                          backgroundPosition:
                            record.kind === "icon" ? "0 0, 8px 8px" : undefined,
                          backgroundSize:
                            record.kind === "icon" ? "16px 16px" : undefined,
                        }}
                      >
                        {record.kind === "audio" ? (
                          <AudioWave
                            height={86}
                            seed={`${record.provider}:${record.sourceId}`}
                          />
                        ) : record.thumbnailUrl ? (
                          <img
                            alt=""
                            className={
                              record.kind === "icon"
                                ? "h-14 w-14 object-contain"
                                : "h-full w-full object-cover"
                            }
                            src={record.thumbnailUrl}
                            style={
                              record.kind === "icon"
                                ? { filter: "brightness(0.2)" }
                                : undefined
                            }
                          />
                        ) : record.kind === "video" && record.previewUrl ? (
                          <VideoFrameThumb src={record.previewUrl} />
                        ) : (
                          <span className="text-white/50">
                            <Icon
                              name={
                                record.kind === "video"
                                  ? "video"
                                  : record.kind === "image"
                                    ? "image"
                                    : record.kind === "icon"
                                      ? "spark"
                                      : "audio"
                              }
                              size={22}
                            />
                          </span>
                        )}
                        <span
                          className="absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-medium text-white"
                          style={{ backgroundColor: "rgba(15,23,42,0.62)" }}
                        >
                          {t("已在素材池")}
                        </span>
                        {record.assetId && usedAssetIds.has(record.assetId) ? (
                          <span
                            className="absolute right-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-medium text-white"
                            style={{ backgroundColor: "rgba(5,150,105,0.88)" }}
                          >
                            {t("时间线已用")}
                          </span>
                        ) : null}
                      </HoverableMedia>
                      <div className="flex min-w-0 flex-col gap-1 px-0.5 pt-0.5">
                        <div className="truncate text-xs font-medium">
                          {record.title}
                        </div>
                        <div className="text-text-tertiary truncate text-[10px]">
                          {record.provider}
                          {record.variantLabel ? ` · ${localizeVariantLabel(record.variantLabel, t)}` : ""}
                          {record.importedAt
                            ? ` · ${formatImportedAt(record.importedAt)}`
                            : ""}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <LicenseBadge compact license={license} t={t} />
                          <span
                            className="text-text-tertiary truncate font-mono text-[9px]"
                            title={record.assetId}
                          >
                            ID {record.assetId.slice(0, 8)}…
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <DragToTimelineHandle assetId={record.assetId} compact />
                        </div>
                        <div className="mt-auto flex items-center justify-between gap-2 border-t border-divider pt-1.5 text-[10px]">
                          <span className="text-text-tertiary truncate">
                            {record.creator || t("素材池素材")}
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            {record.attributionRequired ? (
                              <button
                                className="text-text-tertiary hover:text-text-primary inline-flex items-center gap-1 rounded px-1 py-0.5"
                                onClick={() =>
                                  void copyText(
                                    record.attributionText ||
                                      `"${record.title}" by ${record.creator || "Unknown"} · ${record.licenseName}`,
                                    t("已复制署名文本"),
                                  )
                                }
                                type="button"
                              >
                                <Icon name="copy" size={10} />
                                {t("署名")}
                              </button>
                            ) : null}
                            {record.sourcePageUrl ? (
                              <a
                                className="text-text-tertiary hover:text-text-primary inline-flex items-center gap-1 rounded px-1 py-0.5"
                                href={record.sourcePageUrl}
                                rel="noreferrer"
                                target="_blank"
                              >
                                {t("来源")}
                                <Icon name="external" size={10} />
                              </a>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              </div>
            )
            ) : Object.keys(favorites).length === 0 ? (
              <div className="border-divider bg-surface-overlay flex flex-col items-center gap-3 rounded-xl border px-4 py-10 text-center">
                <div className="bg-surface-elevated text-text-secondary flex h-10 w-10 items-center justify-center rounded-full">
                  <svg fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="18">
                    <path d={ICON_PATHS.heart} />
                  </svg>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium">{t("还没有收藏素材")}</div>
                  <div className="text-text-tertiary text-[11px] leading-relaxed">
                    {t("在搜索结果卡片或详情里点爱心即可收藏，方便之后反复导入或对比。")}
                  </div>
                </div>
                <Button
                  onClick={() => setView("search")}
                  size="compact"
                  variant="secondary"
                >
                  {t("去搜索素材")}
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {/* 收藏画板分类栏 */}
                <div className="border-divider bg-surface-overlay flex flex-wrap items-center gap-1.5 rounded-lg border p-2">
                  <button
                    className={
                      activeBoardId === "__all__"
                        ? "bg-surface-elevated text-text-primary rounded-md px-2 py-0.5 text-[11px] font-medium shadow-sm"
                        : "text-text-tertiary hover:text-text-primary rounded-md px-2 py-0.5 text-[11px]"
                    }
                    onClick={() => setActiveBoardId("__all__")}
                    type="button"
                  >
                    {t("全部 ({n})", { n: Object.keys(favorites).length })}
                  </button>
                  {boards.map((board) => {
                    const count = Object.keys(favorites).filter((k) =>
                      resolveItemBoardIds(favBoardMap[k]).includes(board.id),
                    ).length;
                    const active = activeBoardId === board.id;
                    const boardLabel =
                      board.id === DEFAULT_BOARD_ID && board.name === "默认收藏"
                        ? t("默认收藏")
                        : board.name;
                    return (
                      <div className="inline-flex items-center gap-0.5" key={board.id}>
                        <button
                          className={
                            active
                              ? "bg-surface-elevated text-text-primary rounded-md px-2 py-0.5 text-[11px] font-medium shadow-sm"
                              : "text-text-tertiary hover:text-text-primary rounded-md px-2 py-0.5 text-[11px]"
                          }
                          onClick={() => setActiveBoardId(board.id)}
                          type="button"
                        >
                          {boardLabel} ({count})
                        </button>
                        {board.id !== DEFAULT_BOARD_ID && active ? (
                          <button
                            className="text-text-tertiary hover:text-destructive px-0.5 text-[10px]"
                            onClick={() => deleteBoard(board.id)}
                            title={t("删除该画板（素材保留在默认收藏）")}
                            type="button"
                          >
                            ×
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                  {showNewBoard ? (
                    <div className="ml-auto flex items-center gap-1">
                      <input
                        className="border-divider bg-background text-text-primary h-6 w-24 rounded border px-1.5 text-[11px] outline-none"
                        onChange={(e) => setNewBoardName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                          if (e.key === "Enter") {
                            e.preventDefault();
                            createBoard();
                          }
                        }}
                        placeholder={t("画板名称…")}
                        value={newBoardName}
                      />
                      <Button onClick={createBoard} size="compact" variant="secondary">
                        {t("创建")}
                      </Button>
                      <Button onClick={() => setShowNewBoard(false)} size="compact" variant="ghost">
                        {t("取消")}
                      </Button>
                    </div>
                  ) : (
                    <button
                      className="border-divider text-text-secondary hover:text-text-primary ml-auto rounded-md border border-dashed px-2 py-0.5 text-[10px]"
                      onClick={() => setShowNewBoard(true)}
                      type="button"
                    >
                      {t("+ 新建画板")}
                    </button>
                  )}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                    gap: "12px 10px",
                  }}
                >
                {Object.entries(favorites)
                  .filter(([favKey]) =>
                    activeBoardId === "__all__"
                      ? true
                      : resolveItemBoardIds(favBoardMap[favKey]).includes(activeBoardId),
                  )
                  .map(([favKey, item]) => {
                  const importState = importStates[favKey];
                  const quickBusy = importState?.status === "importing";
                  const quickDone = importState?.status === "done";
                  const quickFailed = importState?.status === "error";
                  const isInserting = insertingKey === favKey;
                  const isAudioPlaying = audioPreviewKey === favKey && audioPlaying;
                  const itemBoards = resolveItemBoardIds(favBoardMap[favKey]);
                  return (
                    <div
                      className="group flex min-w-0 cursor-pointer flex-col gap-1 text-left"
                      key={favKey}
                      onClick={() => openDetail(item)}
                      onKeyDown={(event) => {
                        if (
                          event.target === event.currentTarget &&
                          (event.key === "Enter" || event.key === " ")
                        ) {
                          event.preventDefault();
                          openDetail(item);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                    >
                      <HoverableMedia
                        className="bg-surface-raised relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-control"
                        drag={drag}
                        dragAssetId={
                          (quickDone && importState?.assetId) ||
                          importedAssetIdFor(item)
                        }
                        kind={item.kind}
                        onBlockedDragStart={() =>
                          setToast(
                            t("先点「导入」加入素材池，导入后可直接把卡片拖到时间线"),
                          )
                        }
                        poster={item.thumbnailUrl}
                        previewUrl={item.previewUrl}
                        tDragNeedImport={t("先点「导入」加入素材池，再拖到时间线")}
                        tDragReady={t("拖到时间线轨道即可加入；悬停可预览")}
                        style={{
                          border: "1px solid var(--divider)",
                          backgroundColor:
                            item.kind === "icon" ? "#f1f5f9" : "#0f172a",
                          backgroundImage:
                            item.kind === "icon"
                              ? "linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%, transparent 75%, rgba(148,163,184,0.14) 75%), linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%, transparent 75%, rgba(148,163,184,0.14) 75%)"
                              : item.kind === "audio"
                                ? "radial-gradient(circle at 50% 42%, rgba(99,102,241,0.38), rgba(15,23,42,0) 72%)"
                                : undefined,
                          backgroundPosition:
                            item.kind === "icon" ? "0 0, 8px 8px" : undefined,
                          backgroundSize:
                            item.kind === "icon" ? "16px 16px" : undefined,
                        }}
                      >
                        {item.kind === "audio" ? (
                          <>
                            <AudioWave
                              height={88}
                              seed={`${item.provider}:${item.id}`}
                            />
                            <button
                              aria-label={isAudioPlaying ? t("暂停试听") : t("试听音频")}
                              className="absolute bottom-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-full text-[10px] text-white shadow"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleAudioPreview(item);
                              }}
                              style={{ backgroundColor: "rgba(37,99,235,0.88)" }}
                              type="button"
                            >
                              {isAudioPlaying ? "❚❚" : "▶"}
                            </button>
                            {audioPreviewKey === favKey ? (
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/20">
                                <div
                                  className="h-full bg-sky-400 transition-all"
                                  style={{ width: `${Math.round(audioProgress * 100)}%` }}
                                />
                              </div>
                            ) : null}
                          </>
                        ) : item.thumbnailUrl ? (
                          <img
                            alt=""
                            className={
                              item.kind === "icon"
                                ? "h-14 w-14 object-contain"
                                : "h-full w-full object-cover"
                            }
                            src={item.thumbnailUrl}
                            style={
                              item.kind === "icon"
                                ? { filter: "brightness(0.2)" }
                                : undefined
                            }
                          />
                        ) : item.kind === "video" && item.previewUrl ? (
                          <VideoFrameThumb src={item.previewUrl} />
                        ) : (
                          <span className="text-white/50">
                            <Icon
                              name={item.kind === "video" ? "video" : "image"}
                              size={22}
                            />
                          </span>
                        )}
                        <span
                          className="absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-medium text-white"
                          style={{ backgroundColor: "rgba(15,23,42,0.62)" }}
                        >
                          {localizeKindLabel(item.kind, t)}
                        </span>
                        <button
                          aria-label={t("取消收藏")}
                          className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-rose-400 shadow-sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleFavorite(item);
                          }}
                          style={{ backgroundColor: "rgba(15,23,42,0.62)" }}
                          type="button"
                        >
                          <svg fill="currentColor" height="12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" viewBox="0 0 24 24" width="12">
                            <path d={ICON_PATHS.heart} />
                          </svg>
                        </button>
                      </HoverableMedia>
                      <div className="flex min-w-0 flex-col gap-1 px-0.5 pt-0.5">
                        <div className="truncate text-xs font-medium">
                          {item.title}
                        </div>
                        <div className="flex items-center justify-between gap-1 text-text-tertiary text-[10px]">
                          <span className="truncate">{item.creator || item.provider}</span>
                          {boards.length > 1 ? (
                            <select
                              aria-label={t("画板归属")}
                              className="border-divider bg-surface-overlay text-text-secondary max-w-[74px] truncate rounded border px-1 text-[9px]"
                              onChange={(e) => {
                                e.stopPropagation();
                                saveFavBoardMap({ ...favBoardMap, [favKey]: [e.target.value] });
                              }}
                              onClick={(e) => e.stopPropagation()}
                              value={itemBoards[0] ?? DEFAULT_BOARD_ID}
                            >
                              {boards.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.id === DEFAULT_BOARD_ID && b.name === "默认收藏" ? t("默认收藏") : b.name}
                                </option>
                              ))}
                            </select>
                          ) : null}
                        </div>
                        <div className="mt-auto flex items-center justify-between gap-1 pt-0.5">
                          <LicenseBadge compact license={item.license} t={t} />
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              className="border-divider bg-background hover:bg-surface-elevated text-text-secondary hover:text-text-primary inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium disabled:opacity-70"
                              disabled={isInserting}
                              onClick={(e) => {
                                e.stopPropagation();
                                void insertItemToPlayhead(item);
                              }}
                              title={t("导入并直接插入当前播放头")}
                              type="button"
                            >
                              {isInserting ? "…" : t("⬇ 插头")}
                            </button>
                            {quickDone && importState?.assetId ? (
                              <DragToTimelineHandle
                                assetId={importState.assetId}
                                compact
                                label={t("拖入")}
                              />
                            ) : (
                              <button
                                className={
                                  quickFailed
                                    ? "border-destructive/40 text-destructive inline-flex shrink-0 items-center gap-1 rounded-md border bg-transparent px-1.5 py-0.5 text-[10px] font-medium disabled:opacity-70"
                                    : "border-divider bg-background hover:bg-surface-elevated text-text-secondary hover:text-text-primary inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium disabled:opacity-70"
                                }
                                disabled={quickBusy}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  quickImport(item);
                                }}
                                type="button"
                              >
                                <Icon name="download" size={10} />
                                {quickBusy
                                  ? "…"
                                  : quickFailed
                                    ? t("重试")
                                    : t("导入")}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            )}
            <div className="text-text-tertiary mt-5 text-center text-[10px] leading-relaxed">
              {libraryTab === "imports"
                ? t("已导入素材同时存在于当前项目素材池中；来源、许可与署名记录随项目保存。")
                : t("收藏保存在本机插件配置中，可随时导入到当前项目素材池。")}
            </div>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {/* Provider picker */}
              <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                {enabledProviders.length === 0 ? (
                  <div className="text-text-tertiary text-[11px]">
                    {t("还没有启用任何提供商，")}
                    <button
                      className="text-text-primary ml-1 underline underline-offset-2"
                      onClick={() => setView("settings")}
                      type="button"
                    >
                      {t("去设置")}
                    </button>
                  </div>
                ) : (
                  <>
                    {enabledProviders.length > 1 ? (
                      <button
                        className={
                          isAllProviders
                            ? "border-divider bg-surface-elevated text-text-primary flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium shadow-sm"
                            : "border-divider bg-surface-overlay text-text-secondary hover:text-text-primary flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs"
                        }
                        onClick={() => selectProvider(ALL_PROVIDERS_ID)}
                        type="button"
                      >
                        <span
                          className="inline-block h-1.5 w-1.5 rounded-full"
                          style={{
                            background:
                              "linear-gradient(135deg, #2563eb, #8b5cf6)",
                          }}
                        />
                        {t("全部来源")}
                        {enabledProviders.length - readyEnabledCount > 0 ? (
                          <span className="text-amber-500 text-[10px]">
                            {t("{n} 个未配置 Key", { n: enabledProviders.length - readyEnabledCount })}
                          </span>
                        ) : null}
                      </button>
                    ) : null}
                    {enabledProviders.map((provider) => {
                    const active = activeId === provider.id && !isAllProviders;
                    return (
                      <button
                        className={
                          active
                            ? "border-divider bg-surface-elevated text-text-primary flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium shadow-sm"
                            : "border-divider bg-surface-overlay text-text-secondary hover:text-text-primary flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs"
                        }
                        key={provider.id}
                        onClick={() => selectProvider(provider.id)}
                        type="button"
                      >
                        <span
                          className="inline-block h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: provider.accent }}
                        />
                        {provider.name}
                        {provider.requiresKey && !provider.apiKey.trim() ? (
                          <span className="text-amber-500 text-[10px]">{t("未配置 Key")}</span>
                        ) : null}
                      </button>
                    );
                  })}
                  </>
                )}
              </div>

              {/* Search bar */}
              <div className="flex items-center gap-1.5">
                <div
                  className="border-divider bg-surface-overlay focus-within:border-text-secondary flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-2.5"
                  style={{ height: 34 }}
                >
                  <span className="text-text-tertiary shrink-0">
                    <Icon name="search" size={14} />
                  </span>
                  <input
                    className="text-text-primary min-w-0 flex-1 bg-transparent text-xs outline-none"
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void performSearch({ page: 1 });
                      }
                    }}
                    placeholder={t("搜索图片、视频、音频、图标…")}
                    value={query}
                  />
                  {query ? (
                    <button
                      className="text-text-tertiary hover:text-text-primary shrink-0"
                      onClick={() => setQuery("")}
                      type="button"
                    >
                      <Icon name="close" size={12} />
                    </button>
                  ) : null}
                </div>
                <Button
                  disabled={loading || (!activeProvider && !isAllProviders)}
                  onClick={() => void performSearch({ page: 1 })}
                  size="compact"
                  variant="secondary"
                >
                  {loading ? t("搜索中…") : t("搜索")}
                </Button>
              </div>

              {(() => {
                const suggestion = suggestEnglishQuery(query);
                if (!suggestion) return null;
                return (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="text-text-tertiary">{t("中文词译：")}</span>
                    <button
                      className="border-divider bg-surface-overlay hover:bg-surface-elevated text-text-primary rounded-full border px-2 py-0.5 font-medium"
                      onClick={() => {
                        setQuery(suggestion.suggested);
                        void performSearch({ query: suggestion.suggested, page: 1, rawQuery: true });
                      }}
                      type="button"
                    >
                      {suggestion.suggested}
                    </button>
                    <label className="text-text-tertiary ml-auto flex cursor-pointer items-center gap-1">
                      <input
                        checked={autoTranslate}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setAutoTranslate(v);
                          try {
                            localStorage.setItem(AUTO_TRANSLATE_STORAGE_KEY, v ? "1" : "0");
                          } catch {}
                        }}
                        type="checkbox"
                      />
                      {t("自动中译英检索")}
                    </label>
                  </div>
                );
              })()}

              {recentSearches.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="text-text-tertiary">{t("最近搜索")}</span>
                  {recentSearches.slice(0, 6).map((term) => (
                    <button
                      className="border-divider bg-surface-overlay hover:bg-surface-elevated text-text-secondary hover:text-text-primary rounded-full border px-2 py-0.5 text-[10px]"
                      key={term}
                      onClick={() => {
                        setQuery(term);
                        void performSearch({ query: term, page: 1 });
                      }}
                      type="button"
                    >
                      {term}
                    </button>
                  ))}
                  <button
                    className="text-text-tertiary hover:text-text-primary ml-auto text-[10px]"
                    onClick={clearRecentSearches}
                    type="button"
                  >
                    {t("清除")}
                  </button>
                </div>
              ) : null}

              {/* Filters */}
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <div className="border-divider bg-surface-overlay inline-flex rounded-lg border p-0.5">
                  {kindTabs.map((item) => (
                    <button
                      className={
                        kind === item
                          ? "bg-surface-elevated text-text-primary rounded-md px-2 py-0.5 text-[11px] font-medium shadow-sm"
                          : "text-text-tertiary hover:text-text-primary rounded-md px-2 py-0.5 text-[11px]"
                      }
                      key={item}
                      onClick={() => chooseKind(item)}
                      type="button"
                    >
                      {localizeKindLabel(item, t)}
                    </button>
                  ))}
                </div>
                <label className="text-text-secondary flex cursor-pointer items-center gap-1.5 text-[11px]">
                  <input
                    checked={commercialOnly}
                    onChange={(event) => toggleCommercial(event.target.checked)}
                    type="checkbox"
                  />
                  {t("仅可商用")}
                </label>
                {showOrientationFilter ? (
                  <select
                    aria-label={t("构图方向")}
                    className="border-divider bg-surface-overlay text-text-secondary h-6 rounded-md border px-1.5 text-[10px]"
                    onChange={(event) =>
                      changeOrientation(event.target.value as Orientation)
                    }
                    value={orientation}
                  >
                    <option value="">{t("方向：全部")}</option>
                    <option value="landscape">{t("横向")}</option>
                    <option value="portrait">{t("竖向")}</option>
                    <option value="square">{t("方形")}</option>
                  </select>
                ) : null}
                {showDurationFilter ? (
                  <select
                    aria-label={t("时长范围")}
                    className="border-divider bg-surface-overlay text-text-secondary h-6 rounded-md border px-1.5 text-[10px]"
                    onChange={(event) =>
                      changeDuration(event.target.value as DurationFilter)
                    }
                    value={duration}
                  >
                    <option value="">{t("时长：全部")}</option>
                    <option value="short">{t("15 秒内")}</option>
                    <option value="medium">{t("15–60 秒")}</option>
                    <option value="long">{t("60 秒以上")}</option>
                  </select>
                ) : null}
                {(kind === "all" || kind === "image" || kind === "video") ? (
                  <div className="flex items-center gap-1" title={t("按主色调筛选（Pexels / Pixabay / Unsplash 支持）")}>
                    {COLOR_FILTERS.map((swatch) => {
                      const active = colorFilter === swatch.id;
                      const colorName = localizeColorLabel(swatch.id, swatch.label, t);
                      return (
                        <button
                          aria-label={t("颜色：{color}", { color: colorName })}
                          className={
                            active
                              ? "ring-primary h-4 w-4 shrink-0 rounded-full ring-2 ring-offset-1"
                              : "border-divider h-3.5 w-3.5 shrink-0 rounded-full border opacity-85 hover:opacity-100"
                          }
                          key={swatch.id || "all-color"}
                          onClick={() => changeColorFilter(swatch.id)}
                          style={{
                            background:
                              swatch.id === ""
                                ? "conic-gradient(#e5484d, #f5d90a, #30a46c, #0090ff, #8e4ec6, #e5484d)"
                                : swatch.hex,
                          }}
                          title={t("主色调：{color}", { color: colorName })}
                          type="button"
                        />
                      );
                    })}
                  </div>
                ) : null}
                <span className="text-text-tertiary ml-auto text-[10px] tabular-nums">
                  {searchMeta
                    ? t("约 {n} 条结果", { n: searchMeta.total })
                    : isAllProviders
                      ? t("全部来源 · {n} 个已启用", { n: enabledProviders.length })
                      : activeProvider
                        ? `${activeProvider.name} · ${activeProvider.kinds
                            .map((item) => localizeKindLabel(item, t))
                            .join(" / ")}`
                        : ""}
                </span>
              </div>

              {selectedKeys.size > 0 ? (
                <div className="border-divider bg-surface-overlay mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px]">
                  <span className="text-text-secondary">
                    {t("已选 {n} 项", { n: selectedKeys.size })}
                  </span>
                  <button
                    className="text-text-tertiary hover:text-text-primary text-[10px] underline underline-offset-2"
                    disabled={bulkBusy}
                    onClick={() => setSelectedKeys(new Set())}
                    type="button"
                  >
                    {t("清空")}
                  </button>
                  <span className="text-text-tertiary ml-auto hidden text-[10px] sm:inline">
                    {t("默认规格 · 最多 4 路并发")}
                  </span>
                  <Button
                    disabled={bulkBusy}
                    onClick={() => void importSelectedBatch()}
                    size="compact"
                    variant="secondary"
                  >
                    <Icon name="download" size={12} />
                    {bulkBusy ? t("并行导入中…") : t("并行导入")}
                  </Button>
                </div>
              ) : null}

              {/* Notices / errors */}
              {(error || notice) && (
                <div
                  className={
                    error
                      ? "border-destructive/40 bg-destructive/10 text-destructive mt-2.5 rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed"
                      : "border-divider bg-surface-overlay text-text-secondary mt-2.5 rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed"
                  }
                >
                  {error ?? notice}
                  {error && error.includes("API Key") ? (
                    <button
                      className="ml-1.5 font-medium underline underline-offset-2"
                      onClick={() => setView("settings")}
                      type="button"
                    >
                      {t("去设置")}
                    </button>
                  ) : null}
                </div>
              )}

              {/* Initial state */}
              {showInitial && (activeProvider || isAllProviders) && (
                <div className="border-divider bg-surface-overlay mt-3 flex flex-col items-center gap-3 rounded-xl border px-4 py-8 text-center">
                  <div className="bg-surface-elevated text-text-secondary flex h-10 w-10 items-center justify-center rounded-full">
                    <Icon name="search" size={18} />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-medium">
                      {isAllProviders
                        ? t("搜索全部来源素材（{n} 个已启用）", { n: enabledProviders.length })
                        : t("搜索 {name} 素材", { name: activeProvider?.name ?? "" })}
                    </div>
                    <div className="text-text-tertiary text-[11px] leading-relaxed">
                      {t("输入关键词，查看预览、许可与署名信息后导入素材池")}
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {suggestions.map((term) => (
                      <button
                        className="border-divider bg-background hover:bg-surface-elevated text-text-secondary rounded-full border px-2.5 py-1 text-[11px]"
                        key={term}
                        onClick={() => {
                          setQuery(term);
                          void performSearch({ query: term, page: 1 });
                        }}
                        type="button"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Loading skeleton */}
              {loading && (
                <div
                  className="mt-3"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                    gap: "12px 10px",
                  }}
                >
                  {Array.from({ length: 8 }).map((_, index) => (
                    <div
                      className="border-divider bg-surface-overlay animate-pulse overflow-hidden rounded-xl border"
                      key={index}
                    >
                      <div className="bg-surface-elevated aspect-video w-full" />
                      <div className="space-y-1.5 p-2">
                        <div className="bg-surface-elevated h-2.5 w-4/5 rounded" />
                        <div className="bg-surface-elevated h-2 w-1/2 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Empty results */}
              {!loading && searchMeta && results.length === 0 && (
                <div className="border-divider bg-surface-overlay mt-3 rounded-xl border px-4 py-8 text-center">
                  <div className="text-text-secondary text-xs font-medium">
                    {t("没有找到匹配的素材")}
                  </div>
                  <div className="text-text-tertiary mt-1 text-[11px]">
                    {t("换个关键词或放宽筛选条件试试")}
                  </div>
                </div>
              )}

              {/* Results grid */}
              {showResults && (
                <>
                  <div
                    className="mt-3"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(176px, 1fr))",
                      gap: 10,
                    }}
                  >
                    {results.map((item) => {
                      const key = `${item.provider}:${item.id}`;
                      const importState = importStates[key];
                      const quickBusy = importState?.status === "importing";
                      const quickDone = importState?.status === "done";
                      const quickFailed = importState?.status === "error";
                      const selectedCard = selectedKeys.has(key);
                      return (
                      <div
                        className="group flex min-w-0 cursor-pointer flex-col gap-1 text-left"
                        key={key}
                        onClick={() => openDetail(item)}
                        onKeyDown={(event) => {
                          if (
                            event.target === event.currentTarget &&
                            (event.key === "Enter" || event.key === " ")
                          ) {
                            event.preventDefault();
                            openDetail(item);
                          }
                        }}
                        role="button"
                        tabIndex={0}
                      >
                        <HoverableMedia
                          className="bg-surface-raised relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-control"
                          drag={drag}
                          dragAssetId={
                            (quickDone && importState?.assetId) ||
                            importedAssetIdFor(item)
                          }
                          kind={item.kind}
                          onBlockedDragStart={() =>
                            setToast(
                              t("先点「导入」加入素材池，导入后可直接把卡片拖到时间线"),
                            )
                          }
                          poster={item.thumbnailUrl}
                          previewUrl={item.previewUrl}
                          tDragNeedImport={t("先点「导入」加入素材池，再拖到时间线")}
                          tDragReady={t("拖到时间线轨道即可加入；悬停可预览")}
                          style={{
                            border: selectedCard
                              ? "2px solid var(--primary, #2563eb)"
                              : "1px solid var(--divider)",
                            boxSizing: "border-box",
                            backgroundColor:
                              item.kind === "icon" ? "#f1f5f9" : "#0f172a",
                            backgroundImage:
                              item.kind === "icon"
                                ? "linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%, transparent 75%, rgba(148,163,184,0.14) 75%), linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%, transparent 75%, rgba(148,163,184,0.14) 75%)"
                                : item.kind === "audio"
                                  ? "radial-gradient(circle at 50% 42%, rgba(99,102,241,0.38), rgba(15,23,42,0) 72%)"
                                  : undefined,
                            backgroundPosition:
                              item.kind === "icon" ? "0 0, 8px 8px" : undefined,
                            backgroundSize:
                              item.kind === "icon" ? "16px 16px" : undefined,
                          }}
                        >
                          {item.kind === "audio" ? (
                            <>
                              <AudioWave
                                seed={`${item.provider}:${item.id}`}
                                height={88}
                              />
                              <button
                                aria-label={audioPreviewKey === key && audioPlaying ? t("暂停试听") : t("试听音频")}
                                className="absolute bottom-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full text-[10px] text-white shadow"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  toggleAudioPreview(item);
                                }}
                                style={{ backgroundColor: "rgba(37,99,235,0.88)" }}
                                title={t("面板内直接试听音频")}
                                type="button"
                              >
                                {audioPreviewKey === key && audioPlaying ? "❚❚" : "▶"}
                              </button>
                              {audioPreviewKey === key ? (
                                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/20">
                                  <div
                                    className="h-full bg-sky-400 transition-all"
                                    style={{ width: `${Math.round(audioProgress * 100)}%` }}
                                  />
                                </div>
                              ) : null}
                            </>
                          ) : item.thumbnailUrl ? (
                            <img
                              alt=""
                              className={
                                item.kind === "icon"
                                  ? "h-14 w-14 object-contain"
                                  : "h-full w-full object-cover"
                              }
                              draggable={false}
                              loading="lazy"
                              onError={(event) => {
                                event.currentTarget.style.opacity = "0";
                              }}
                              src={item.thumbnailUrl}
                              style={
                                item.kind === "icon"
                                  ? { color: "#1e293b", filter: "brightness(0.2)" }
                                  : undefined
                              }
                            />
                          ) : item.kind === "video" && item.previewUrl ? (
                            <VideoFrameThumb src={item.previewUrl} />
                          ) : (
                            <span
                              style={{
                                color:
                                  item.kind === "icon" ? "#64748b" : "rgba(255,255,255,0.6)",
                              }}
                            >
                              <Icon
                                name={
                                  item.kind === "video"
                                    ? "video"
                                    : item.kind === "audio"
                                      ? "audio"
                                      : item.kind === "icon"
                                        ? "spark"
                                        : "image"
                                }
                                size={24}
                              />
                            </span>
                          )}
                          <span
                            className="absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur-sm"
                            style={{ backgroundColor: "rgba(15,23,42,0.62)" }}
                          >
                            {localizeKindLabel(item.kind, t)}
                          </span>
                          <input
                            aria-label={t("选择 {title}", { title: item.title })}
                            checked={selectedCard}
                            className="absolute right-1.5 top-1.5 h-3.5 w-3.5 cursor-pointer accent-blue-600"
                            onChange={() => toggleSelect(key)}
                            onClick={(event) => event.stopPropagation()}
                            type="checkbox"
                          />
                          {(() => {
                            const favorite = Boolean(favorites[key]);
                            return (
                              <button
                                aria-label={favorite ? t("取消收藏") : t("收藏")}
                                className="absolute bottom-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full shadow-sm"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  toggleFavorite(item);
                                }}
                                style={{
                                  backgroundColor: "rgba(15,23,42,0.62)",
                                  color: favorite ? "#fb7185" : "#ffffff",
                                }}
                                title={favorite ? t("取消收藏") : t("收藏")}
                                type="button"
                              >
                                <svg
                                  fill={favorite ? "currentColor" : "none"}
                                  height="12"
                                  stroke="currentColor"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth="1.6"
                                  viewBox="0 0 24 24"
                                  width="12"
                                >
                                  <path d={ICON_PATHS.heart} />
                                </svg>
                              </button>
                            );
                          })()}
                          {item.durationMs > 0 ? (
                            <span className="bg-popover/88 text-text-primary ring-divider/55 pointer-events-none absolute right-1 bottom-1 inline-flex h-4 min-w-7 items-center justify-center rounded-control px-1 text-ui-caption leading-none font-normal tabular-nums ring-1">
                              {formatDuration(item.durationMs)}
                            </span>
                          ) : null}
                        </HoverableMedia>
                        <div className="flex min-w-0 flex-col gap-1 px-0.5 pt-0.5">
                          <div className="text-text-primary truncate text-xs font-medium">
                            {item.title}
                          </div>
                          <div className="text-text-tertiary truncate text-[10px]">
                            {item.creator || localizeKindLabel(item.kind, t)}
                            {item.width > 0 && item.height > 0
                              ? ` · ${formatDimensions(item.width, item.height)}`
                              : ""}
                          </div>
                          <div className="mt-auto flex items-center justify-between gap-1 pt-0.5">
                            <LicenseBadge compact license={item.license} t={t} />
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                className="border-divider bg-background hover:bg-surface-elevated text-text-secondary hover:text-text-primary inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium disabled:opacity-70"
                                disabled={insertingKey === key}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void insertItemToPlayhead(item);
                                }}
                                title={t("导入并直接插入当前播放头位置")}
                                type="button"
                              >
                                {insertingKey === key ? "…" : t("⬇ 插头")}
                              </button>
                              {quickDone && importState?.assetId ? (
                                <DragToTimelineHandle
                                  assetId={importState.assetId}
                                  compact
                                  label={t("拖入")}
                                />
                              ) : (
                                <button
                                  className={
                                    quickFailed
                                      ? "border-destructive/40 text-destructive hover:bg-destructive/10 inline-flex shrink-0 items-center gap-1 rounded-md border bg-transparent px-1.5 py-0.5 text-[10px] font-medium disabled:cursor-default disabled:opacity-70"
                                      : "border-divider bg-background hover:bg-surface-elevated text-text-secondary hover:text-text-primary inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium disabled:cursor-default disabled:opacity-70"
                                  }
                                  disabled={quickBusy}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    quickImport(item);
                                  }}
                                  title={
                                    quickFailed
                                      ? t("导入失败：{msg}，点击重试", {
                                          msg: localizeHostMessage(importState?.error ?? "", t) || t("未知错误"),
                                        })
                                      : t("使用默认规格直接导入素材池")
                                  }
                                  type="button"
                                >
                                  <Icon name="download" size={10} />
                                  {quickBusy
                                    ? "…"
                                    : quickFailed
                                      ? t("重试")
                                      : t("导入")}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                  {searchMeta?.hasMore ? (
                    <>
                    <div ref={loadMoreRef} style={{ height: 1 }} />
                    <div className="mt-4 flex justify-center">
                      <Button
                        disabled={loadingMore}
                        onClick={() =>
                          void performSearch({
                            query: searchMeta.query,
                            kind: searchMeta.kind,
                            commercialOnly: searchMeta.commercialOnly,
                            orientation: searchMeta.orientation,
                            duration: searchMeta.duration,
                            color: searchMeta.color,
                            page: searchMeta.page + 1,
                            append: true,
                            rawQuery: true,
                          })
                        }
                        size="compact"
                        variant="outline"
                      >
                        {loadingMore ? t("加载中…") : t("加载更多")}
                      </Button>
                    </div>
                    </>
                  ) : searchMeta ? (
                    <div className="text-text-tertiary mt-4 text-center text-[10px]">
                      {t("已显示全部结果")}
                    </div>
                  ) : null}
                </>
              )}

              <div className="text-text-tertiary mt-5 text-center text-[10px] leading-relaxed">
                {t("素材来自第三方开放资源库；导入前请确认许可与署名要求，来源与许可记录会随项目保存。")}
              </div>
            </div>
          </>
        )}

        {/* Detail modal */}
        {selected && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center p-3"
            style={{ backgroundColor: "rgba(15,23,42,0.48)" }}
            onClick={() => setSelected(null)}
          >
            <div
              className="border-divider bg-background flex max-h-full w-full max-w-[620px] flex-col overflow-hidden rounded-xl border shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="border-divider flex items-center justify-between gap-2 border-b px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{selected.title}</div>
                  <div className="text-text-tertiary truncate text-[10px]">
                    {selected.provider} · {localizeKindLabel(selected.kind, t)}
                  </div>
                </div>
                <button
                  aria-label={t("关闭")}
                  className="text-text-tertiary hover:text-text-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-surface-elevated"
                  onClick={() => setSelected(null)}
                  type="button"
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                <div
                  className="flex items-center justify-center overflow-hidden rounded-lg"
                  style={{
                    maxHeight: 260,
                    minHeight: 120,
                    backgroundColor: selected.kind === "icon" ? "#f1f5f9" : "#0f172a",
                    backgroundImage:
                      selected.kind === "icon"
                        ? "linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%, transparent 75%, rgba(148,163,184,0.14) 75%), linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%, transparent 75%, rgba(148,163,184,0.14) 75%)"
                        : undefined,
                    backgroundPosition:
                      selected.kind === "icon" ? "0 0, 8px 8px" : undefined,
                    backgroundSize: selected.kind === "icon" ? "16px 16px" : undefined,
                  }}
                >
                  {selected.kind === "video" && selected.previewUrl ? (
                    <video
                      className="max-h-[260px] w-full bg-black object-contain"
                      controls
                      key={`${selected.provider}:${selected.id}:${selected.previewUrl}`}
                      muted
                      playsInline
                      poster={selected.thumbnailUrl || undefined}
                      preload="metadata"
                      src={
                        selected.thumbnailUrl
                          ? selected.previewUrl
                          : `${selected.previewUrl}#t=0.1`
                      }
                    />
                  ) : selected.kind === "audio" ? (
                    <div
                      className="flex w-full flex-col items-center gap-3 px-4 py-5"
                      style={{
                        background:
                          "radial-gradient(circle at 50% 30%, rgba(99,102,241,0.32), rgba(15,23,42,0) 70%)",
                      }}
                    >
                      <AudioWave
                        bars={40}
                        height={108}
                        seed={`${selected.provider}:${selected.id}`}
                      />
                      {selected.previewUrl ? (
                        <audio
                          className="w-full"
                          controls
                          preload="none"
                          src={selected.previewUrl}
                        />
                      ) : (
                        <span className="text-[11px] text-white/60">
                          {t("该素材没有可试听预览")}
                        </span>
                      )}
                    </div>
                  ) : selected.kind === "icon" ? (
                    <img
                      alt=""
                      className="h-24 w-24 object-contain"
                      src={selected.previewUrl || selected.thumbnailUrl}
                      style={{ filter: "brightness(0.2)" }}
                    />
                  ) : (
                    <img
                      alt=""
                      className="max-h-[260px] w-full object-contain"
                      src={selected.previewUrl || selected.thumbnailUrl}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <LicenseBadge license={selected.license} t={t} />
                  {selected.creator ? (
                    <span className="text-text-secondary text-[11px]">
                      {t("作者：")}
                      {selected.creatorUrl ? (
                        <a
                          className="underline decoration-dotted underline-offset-2"
                          href={selected.creatorUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          {selected.creator}
                        </a>
                      ) : (
                        selected.creator
                      )}
                    </span>
                  ) : null}
                  {selected.sourcePageUrl ? (
                    <a
                      className="text-text-tertiary hover:text-text-primary ml-auto inline-flex items-center gap-1 text-[10px]"
                      href={selected.sourcePageUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {t("来源页")}
                      <Icon name="external" size={10} />
                    </a>
                  ) : null}
                </div>

                {selected.description ? (
                  <div className="text-text-secondary text-[11px] leading-relaxed">
                    {selected.description}
                  </div>
                ) : null}

                <div className="text-text-tertiary flex flex-wrap gap-x-3 gap-y-1 text-[10px]">
                  {formatDimensions(selected.width, selected.height) ? (
                    <span>{t("尺寸 {val}", { val: formatDimensions(selected.width, selected.height) })}</span>
                  ) : null}
                  {selected.durationMs > 0 ? (
                    <span>{t("时长 {val}", { val: formatDuration(selected.durationMs) })}</span>
                  ) : null}
                  {selected.format ? <span>{t("格式 {val}", { val: selected.format.toUpperCase() })}</span> : null}
                  {selectedVariant && formatBytes(selectedVariant.fileSizeBytes) ? (
                    <span>{t("大小约 {val}", { val: formatBytes(selectedVariant.fileSizeBytes) })}</span>
                  ) : null}
                </div>

                {selected.description === "" && selected.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {selected.tags.map((tag) => (
                      <span
                        className="text-text-tertiary bg-surface-elevated rounded px-1.5 py-0.5 text-[10px]"
                        key={tag}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                ) : null}

                {selected.variants.length > 1 ? (
                  <label className="block space-y-1">
                    <span className="text-text-tertiary text-[10px]">{t("导入规格")}</span>
                    <select
                      className="border-divider bg-surface-overlay text-text-primary h-8 w-full rounded-lg border px-2 text-xs"
                      onChange={(event) => setVariantIndex(Number(event.target.value))}
                      value={variantIndex}
                    >
                      {selected.variants.map((variant, index) => (
                        <option key={`${variant.url}-${index}`} value={index}>
                          {localizeVariantLabel(variant.label, t)}
                          {formatBytes(variant.fileSizeBytes)
                            ? ` · ${formatBytes(variant.fileSizeBytes)}`
                            : ""}
                          {variant.fps ? ` · ${Math.round(variant.fps)}fps` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                {selected.license.attributionRequired || selected.license.shareAlike ? (
                  <div className="border-divider bg-surface-overlay rounded-lg border p-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-text-secondary text-[10px] font-medium">
                        {t("建议署名")}
                      </span>
                      <button
                        className="text-text-tertiary hover:text-text-primary inline-flex items-center gap-1 text-[10px]"
                        onClick={() =>
                          void copyText(selected.license.attributionText, t("已复制署名文本"))
                        }
                        type="button"
                      >
                        <Icon name="copy" size={10} />
                        {t("复制")}
                      </button>
                    </div>
                    <div className="text-text-secondary select-text text-[11px] leading-relaxed">
                      {selected.license.attributionText ||
                        `"${selected.title}" by ${selected.creator || "Unknown"} · ${selected.license.name}`}
                    </div>
                    {selected.license.url ? (
                      <a
                        className="text-text-tertiary hover:text-text-primary mt-1 inline-flex items-center gap-1 text-[10px] underline decoration-dotted underline-offset-2"
                        href={selected.license.url}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {t("查看许可原文 {name}", { name: selected.license.name })}
                        <Icon name="external" size={10} />
                      </a>
                    ) : null}
                  </div>
                ) : null}

                {selected.importNote ? (
                  <div
                    className="rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed"
                    style={{
                      borderColor: "rgba(245,158,11,0.32)",
                      backgroundColor: "rgba(245,158,11,0.1)",
                      color: "rgb(180,83,9)",
                    }}
                  >
                    {localizeImportNote(selected.provider, selected.importNote, t)}
                  </div>
                ) : null}

                {importError ? (
                  <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed">
                    {t("导入失败：{msg}", { msg: localizeHostMessage(importError, t) })}
                  </div>
                ) : null}
                {importedId ? (
                  <div
                    className="rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed"
                    style={{
                      borderColor: "rgba(16,185,129,0.32)",
                      backgroundColor: "rgba(16,185,129,0.13)",
                      color: "rgb(5,150,105)",
                    }}
                  >
                    {importedReused
                      ? t("已在当前项目素材池中，直接复用（assetId: {id}），未重复下载。", { id: importedId })
                      : t("已导入到素材池（assetId: {id}），来源与许可记录已保存。", { id: importedId })}
                  </div>
                ) : null}
              </div>
              <div className="border-divider bg-surface-overlay flex items-center justify-between gap-2 border-t px-3 py-2.5">
                <div className="text-text-tertiary truncate text-[10px]">
                  {selectedVariant
                    ? `${localizeVariantLabel(selectedVariant.label, t)}${formatBytes(selectedVariant.fileSizeBytes) ? ` · ${formatBytes(selectedVariant.fileSizeBytes)}` : ""}`
                    : ""}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    onClick={() => toggleFavorite(selected)}
                    size="compact"
                    variant="outline"
                  >
                    <svg
                      fill={
                        favorites[`${selected.provider}:${selected.id}`]
                          ? "currentColor"
                          : "none"
                      }
                      height="12"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.6"
                      viewBox="0 0 24 24"
                      width="12"
                      style={{
                        color: favorites[`${selected.provider}:${selected.id}`]
                          ? "#fb7185"
                          : undefined,
                      }}
                    >
                      <path d={ICON_PATHS.heart} />
                    </svg>
                    {favorites[`${selected.provider}:${selected.id}`]
                      ? t("已收藏")
                      : t("收藏")}
                  </Button>
                  {importedId ? (
                    <DragToTimelineHandle assetId={importedId} label={t("拖入时间线")} />
                  ) : null}
                  <Button
                    disabled={insertingKey === `${selected.provider}:${selected.id}` || !selectedVariant}
                    onClick={() => void insertItemToPlayhead(selected, variantIndex)}
                    size="compact"
                    variant="secondary"
                  >
                    {insertingKey === `${selected.provider}:${selected.id}` ? t("插入中…") : t("⬇ 插到播放头")}
                  </Button>
                  <Button
                    onClick={() => setSelected(null)}
                    size="compact"
                    variant="ghost"
                  >
                    {t("关闭")}
                  </Button>
                  <Button
                    disabled={importing || !selectedVariant}
                    onClick={() => void importSelected()}
                    size="compact"
                    variant="default"
                  >
                    <Icon name={importedId ? "check" : "download"} size={12} />
                    {importing ? t("导入中…") : importedId ? t("再次导入") : t("导入到素材池")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {audioMeta ? (
          <div className="border-divider bg-surface-overlay sticky bottom-0 z-30 flex flex-wrap items-center gap-2 border-t px-3 py-2 text-[11px] shadow-md">
            <button
              className="border-divider bg-background hover:bg-surface-elevated flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px]"
              onClick={() => toggleAudioPreview(audioMeta.item)}
              title={audioPlaying ? t("暂停试听") : t("继续试听")}
              type="button"
            >
              {audioPlaying ? "❚❚" : "▶"}
            </button>
            <div className="min-w-0 max-w-[140px] flex-1">
              <div className="truncate font-medium">{audioMeta.title}</div>
              <div className="text-text-tertiary truncate text-[9.5px]">
                {audioMeta.provider}
                {audioDuration > 0
                  ? ` · ${Math.floor(audioProgress * audioDuration)}s / ${Math.round(audioDuration)}s`
                  : ""}
              </div>
            </div>
            <div
              className="bg-surface-elevated relative h-1.5 min-w-[72px] flex-1 cursor-pointer overflow-hidden rounded-full"
              onClick={(e) => {
                const el = audioElRef.current;
                if (!el || !el.duration || !Number.isFinite(el.duration)) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                el.currentTime = ratio * el.duration;
                setAudioProgress(ratio);
              }}
              title={t("点击跳转试听进度")}
            >
              <div
                className="bg-primary h-full transition-[width] duration-100"
                style={{ width: `${Math.round(audioProgress * 100)}%` }}
              />
            </div>
            <label className="text-text-tertiary flex shrink-0 items-center gap-1 text-[10px]" title={t("试听音量")}>
              <span>{t("音")}</span>
              <input
                max={100}
                min={0}
                onChange={(e) => setAudioVolume(Number(e.target.value) / 100)}
                style={{ width: 48 }}
                type="range"
                value={Math.round(audioVolume * 100)}
              />
            </label>
            <label
              className="text-text-secondary flex shrink-0 cursor-pointer items-center gap-1 text-[10px]"
              title={t("开启后试听音频时同步播放/暂停主时间线（Artlist 同款对画面试听）")}
            >
              <input
                checked={syncTimelineAudio}
                onChange={(e) => setSyncTimelineAudio(e.target.checked)}
                type="checkbox"
              />
              {t("同步时间线")}
            </label>
            <Button
              disabled={insertingKey === audioMeta.key}
              onClick={() => void insertItemToPlayhead(audioMeta.item)}
              size="compact"
              variant="default"
            >
              {insertingKey === audioMeta.key ? t("插入中…") : t("⬇ 插到播放头")}
            </Button>
            <button
              aria-label={t("关闭试听条")}
              className="text-text-tertiary hover:text-text-primary rounded px-1 py-0.5 text-xs"
              onClick={closeAudioAuditionBar}
              type="button"
            >
              ×
            </button>
          </div>
        ) : null}

        {toast ? (
          <div
            className={`pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 rounded-full px-3 py-1.5 text-[11px] text-white shadow-lg ${audioMeta ? "bottom-16" : "bottom-4"}`}
            style={{ backgroundColor: "rgba(15,23,42,0.92)" }}
          >
            {toast}
          </div>
        ) : null}
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "resource-library",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      ResourceLibraryPanel,
    ),
  );
}
