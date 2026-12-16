import "@chatcut/plugin/remote";
import type { PluginClientContext } from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

export const inject = ["slots", "locale", "remote"];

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

type SearchMeta = {
  providerId: string;
  query: string;
  kind: SearchKind;
  commercialOnly: boolean;
  page: number;
  hasMore: boolean;
  total: number;
};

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

const KIND_LABEL: Record<string, string> = {
  all: "全部",
  image: "图片",
  video: "视频",
  audio: "音频",
  icon: "图标",
};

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

function licenseShort(license: LicenseView): string {
  if (!license.commercialUse) return "仅非商用";
  if (license.shareAlike) return "署名·相同方式共享";
  if (license.attributionRequired) return "需署名";
  return "可商用";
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
}: {
  license: LicenseView;
  compact?: boolean;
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
      title={`${license.name} · ${licenseShort(license)}`}
    >
      {compact ? licenseShort(license) : `${licenseShort(license)} · ${license.name}`}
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

export function apply(ctx: PluginClientContext) {
  const { locale, remote, slots } = ctx;
  if (!locale || !slots) return;

  const zh: Record<string, string> = {
    标题: "素材资源库",
    搜索: "搜索",
    提供商设置: "提供商设置",
    返回搜索: "返回搜索",
  };
  locale.register("chatcut.resource-library", { en: zh, zh });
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
    freesound: {
      all: ["piano", "rain", "whoosh", "applause", "ambience"],
      audio: ["piano", "rain", "whoosh", "applause", "ambience"],
    },
    iconify: {
      all: ["home", "heart", "star", "settings", "play", "arrow"],
      icon: ["home", "heart", "star", "settings", "play", "arrow"],
    },
  };

  function ResourceLibraryPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const [providers, setProviders] = useState<ProviderInfo[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
    const firstLoadRef = useRef(true);
    const [view, setView] = useState<"search" | "settings">("search");
    const [activeId, setActiveId] = useState("");
    const [query, setQuery] = useState("");
    const [kind, setKind] = useState<SearchKind>("all");
    const [commercialOnly, setCommercialOnly] = useState(false);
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
    const [quickImportingKey, setQuickImportingKey] = useState<string | null>(null);
    const [quickImportedKeys, setQuickImportedKeys] = useState<Set<string>>(
      () => new Set(),
    );
    const [toast, setToast] = useState<string | null>(null);
    const [testingId, setTestingId] = useState<string | null>(null);
    const [testResults, setTestResults] = useState<
      Record<string, { ok: boolean; message: string; latencyMs: number }>
    >({});
    const [showKey, setShowKey] = useState<Record<string, boolean>>({});

    useEffect(() => {
      let cancelled = false;
      void (async () => {
        try {
          const res = await remote.resourceLibrary.getSettings();
          if (!res.ok) throw res.error;
          if (cancelled) return;
          setProviders(res.value.providers);
          const firstEnabled = res.value.providers.find((provider) => provider.enabled);
          if (firstEnabled) setActiveId(firstEnabled.id);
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
    const activeProvider = useMemo(
      () =>
        providers.find((provider) => provider.id === activeId && provider.enabled) ??
        enabledProviders[0] ??
        null,
      [providers, activeId, enabledProviders],
    );

    useEffect(() => {
      if (!loaded || !activeProvider) return;
      if (activeProvider.id !== activeId) setActiveId(activeProvider.id);
      const allowed = ["all", ...activeProvider.kinds];
      if (!allowed.includes(kind)) setKind("all");
    }, [loaded, activeProvider, activeId, kind]);

    useEffect(() => {
      searchSeq.current += 1;
      setResults([]);
      setSearchMeta(null);
      setSelected(null);
      setError(null);
      setNotice("");
      setImportedId(null);
    }, [activeProvider?.id]);

    useEffect(() => {
      if (!toast) return;
      const timer = window.setTimeout(() => setToast(null), 2600);
      return () => window.clearTimeout(timer);
    }, [toast]);

    const kindTabs: SearchKind[] = activeProvider
      ? (["all", ...activeProvider.kinds] as SearchKind[])
      : ["all"];

    async function performSearch(options?: {
      query?: string;
      kind?: SearchKind;
      commercialOnly?: boolean;
      page?: number;
      append?: boolean;
    }) {
      const provider = activeProvider;
      if (!provider) {
        setError("请先在「提供商设置」中启用至少一个素材提供商");
        return;
      }
      const q = (options?.query ?? query).trim();
      const nextKind = options?.kind ?? kind;
      const nextCommercial = options?.commercialOnly ?? commercialOnly;
      const page = options?.page ?? 1;
      const append = Boolean(options?.append);
      if (!q) {
        setError("请输入搜索关键词");
        return;
      }
      if (provider.requiresKey && !provider.apiKey.trim()) {
        setError(`请先在「提供商设置」中填写 ${provider.name} API Key`);
        return;
      }
      const seq = ++searchSeq.current;
      setError(null);
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setResults([]);
        setSearchMeta(null);
        setNotice("");
      }
      try {
        const res = await remote.resourceLibrary.search({
          providerId: provider.id,
          query: q,
          kind: nextKind,
          commercialOnly: nextCommercial,
          page,
          perPage: 24,
        });
        if (seq !== searchSeq.current) return;
        if (!res.ok) throw res.error;
        const value = res.value;
        setResults((prev) =>
          append ? [...prev, ...(value.results as AssetView[])] : (value.results as AssetView[]),
        );
        setSearchMeta({
          providerId: provider.id,
          query: q,
          kind: nextKind,
          commercialOnly: nextCommercial,
          page: value.page,
          hasMore: value.hasMore,
          total: value.total,
        });
        setNotice(value.notice || "");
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

    function selectProvider(id: string) {
      setActiveId(id);
      setView("search");
      setQuery("");
      setKind("all");
      setError(null);
      setNotice("");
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
        setToast("复制失败，请手动选择文本复制");
      }
    }

    function openDetail(item: AssetView) {
      setSelected(item);
      setVariantIndex(0);
      setImportError(null);
      setImportedId(null);
      setImporting(false);
    }

    async function importItem(item: AssetView, index: number): Promise<string> {
      const variant = item.variants[index] ?? item.variants[0];
      if (!variant) throw new Error("该素材没有可导入的文件地址");
      const res = await remote.resourceLibrary.importAsset({
        provider: item.provider,
        sourceId: item.id,
        kind: item.kind,
        title: item.title,
        creator: item.creator,
        creatorUrl: item.creatorUrl,
        sourcePageUrl: item.sourcePageUrl,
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
      return res.value.assetId;
    }

    async function importSelected() {
      if (!selected || importing) return;
      setImporting(true);
      setImportError(null);
      setImportedId(null);
      try {
        const assetId = await importItem(selected, variantIndex);
        setImportedId(assetId);
        setToast(`已导入「${selected.title}」到素材池`);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : String(err));
      } finally {
        setImporting(false);
      }
    }

    async function quickImport(item: AssetView) {
      const key = `${item.provider}:${item.id}`;
      if (quickImportingKey) return;
      setQuickImportingKey(key);
      try {
        await importItem(item, 0);
        setQuickImportedKeys((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });
        setToast(`已导入「${item.title}」到素材池`);
      } catch (err) {
        setToast(`导入失败：${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setQuickImportingKey(null);
      }
    }

    if (!loaded) {
      return (
        <div className="bg-background text-text-primary flex h-full items-center justify-center p-6">
          <div className="text-text-tertiary text-xs">加载素材来源设置…</div>
        </div>
      );
    }

    if (loadError) {
      return (
        <div className="bg-background text-text-primary flex h-full items-center justify-center p-6">
          <div className="border-destructive/40 bg-destructive/10 text-destructive max-w-md rounded-lg border px-3 py-2 text-xs">
            读取设置失败：{loadError}
          </div>
        </div>
      );
    }

    const selectedVariant = selected
      ? (selected.variants[variantIndex] ?? selected.variants[0])
      : undefined;
    const suggestions =
      (activeProvider && (SUGGESTIONS[activeProvider.id]?.[kind] ?? SUGGESTIONS[activeProvider.id]?.all)) ||
      ["nature", "city", "music"];
    const showResults = results.length > 0;
    const showInitial = !loading && !showResults && !error && !searchMeta;

    return (
      <div className="bg-background text-text-primary relative flex h-full min-h-0 flex-col overflow-hidden">
        {/* Header */}
        <div className="border-divider bg-background flex shrink-0 items-center gap-2 border-b px-3 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white shadow-sm"
              style={{
                background: "linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)",
              }}
            >
              <Icon name="spark" size={15} />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold leading-tight">
                {view === "settings" ? t("提供商设置") : t("标题")}
              </div>
              <div className="text-text-tertiary truncate text-[10px] leading-tight">
                {view === "settings"
                  ? "勾选启用的来源并填写 API Key，修改自动保存"
                  : "检索外部开放素材，查看许可并导入素材池"}
              </div>
            </div>
          </div>
          {view === "settings" ? (
            <Button
              onClick={() => setView("search")}
              size="compact"
              variant="outline"
            >
              <Icon name="back" size={12} />
              返回搜索
            </Button>
          ) : (
            <Button
              onClick={() => setView("settings")}
              size="compact"
              variant="outline"
            >
              <Icon name="settings" size={12} />
              提供商设置
            </Button>
          )}
        </div>

        {view === "settings" ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <div className="border-divider bg-surface-overlay mb-3 flex items-start gap-2 rounded-xl border p-2.5 text-[11px] leading-relaxed">
              <span className="text-text-tertiary mt-0.5 shrink-0">
                <Icon name="shield" size={14} />
              </span>
              <div className="text-text-secondary min-w-0 flex-1">
                仅启用需要的来源；API Key 只保存在本机插件存储中，不会随插件分发。素材使用请遵守各来源许可与署名要求。
              </div>
              <span
                className={
                  saveState === "error"
                    ? "text-destructive shrink-0 text-[10px]"
                    : "text-text-tertiary shrink-0 text-[10px]"
                }
              >
                {saveState === "saving"
                  ? "保存中…"
                  : saveState === "saved"
                    ? "已保存"
                    : saveState === "error"
                      ? "保存失败"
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
                              需 API Key
                            </span>
                          ) : (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                              style={{ backgroundColor: "rgba(16,185,129,0.13)", color: "rgb(5,150,105)" }}
                            >
                              免密钥
                            </span>
                          )}
                          {provider.kinds.map((item) => (
                            <span
                              className="text-text-tertiary bg-surface-elevated rounded px-1.5 py-0.5 text-[10px]"
                              key={item}
                            >
                              {KIND_LABEL[item] ?? item}
                            </span>
                          ))}
                        </div>
                        <div className="text-text-tertiary mt-1 text-[11px] leading-relaxed">
                          {provider.description}
                        </div>
                      </div>
                      <button
                        aria-checked={provider.enabled}
                        aria-label={`${provider.name} 启用`}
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
                            placeholder={provider.keyPlaceholder || "填写 API Key"}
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
                            {showKey[provider.id] ? "隐藏" : "显示"}
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-[10px]">
                          <a
                            className="text-text-secondary hover:text-text-primary inline-flex items-center gap-1 underline decoration-dotted underline-offset-2"
                            href={provider.keyUrl}
                            rel="noreferrer"
                            target="_blank"
                          >
                            获取 API Key
                            <Icon name="external" size={10} />
                          </a>
                          <a
                            className="text-text-tertiary hover:text-text-secondary"
                            href={provider.docsUrl}
                            rel="noreferrer"
                            target="_blank"
                          >
                            接口文档
                          </a>
                        </div>
                      </div>
                    ) : (
                      <div className="text-text-tertiary bg-background/60 border-divider rounded-lg border px-2 py-1.5 text-[11px]">
                        无需 API Key，启用后可直接检索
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
                            {test.message}
                            {test.ok && test.latencyMs > 0
                              ? ` · ${test.latencyMs}ms`
                              : ""}
                          </span>
                        ) : missingKey ? (
                          <span className="text-text-tertiary">未填写 Key</span>
                        ) : provider.enabled ? (
                          <span className="text-text-tertiary">已启用</span>
                        ) : (
                          <span className="text-text-tertiary">未启用</span>
                        )}
                      </div>
                      <Button
                        disabled={testing || missingKey}
                        onClick={() => void testProvider(provider)}
                        size="compact"
                        variant="outline"
                      >
                        {testing ? "测试中…" : "测试连接"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {/* Provider picker */}
              <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                {enabledProviders.length === 0 ? (
                  <div className="text-text-tertiary text-[11px]">
                    还没有启用任何提供商，
                    <button
                      className="text-text-primary ml-1 underline underline-offset-2"
                      onClick={() => setView("settings")}
                      type="button"
                    >
                      去设置
                    </button>
                  </div>
                ) : (
                  enabledProviders.map((provider) => {
                    const active = activeProvider?.id === provider.id;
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
                          <span className="text-amber-500 text-[10px]">未配置 Key</span>
                        ) : null}
                      </button>
                    );
                  })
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
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void performSearch({ page: 1 });
                      }
                    }}
                    placeholder="搜索图片、视频、音频、图标…"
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
                  disabled={loading || !activeProvider}
                  onClick={() => void performSearch({ page: 1 })}
                  size="compact"
                  variant="secondary"
                >
                  {loading ? "搜索中…" : "搜索"}
                </Button>
              </div>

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
                      {KIND_LABEL[item] ?? item}
                    </button>
                  ))}
                </div>
                <label className="text-text-secondary flex cursor-pointer items-center gap-1.5 text-[11px]">
                  <input
                    checked={commercialOnly}
                    onChange={(event) => toggleCommercial(event.target.checked)}
                    type="checkbox"
                  />
                  仅可商用
                </label>
                <span className="text-text-tertiary ml-auto text-[10px] tabular-nums">
                  {searchMeta
                    ? `约 ${searchMeta.total} 条结果`
                    : activeProvider
                      ? `${activeProvider.name} · ${activeProvider.kinds
                          .map((item) => KIND_LABEL[item] ?? item)
                          .join(" / ")}`
                      : ""}
                </span>
              </div>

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
                      去设置
                    </button>
                  ) : null}
                </div>
              )}

              {/* Initial state */}
              {showInitial && activeProvider && (
                <div className="border-divider bg-surface-overlay mt-3 flex flex-col items-center gap-3 rounded-xl border px-4 py-8 text-center">
                  <div className="bg-surface-elevated text-text-secondary flex h-10 w-10 items-center justify-center rounded-full">
                    <Icon name="search" size={18} />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-medium">
                      搜索 {activeProvider.name} 素材
                    </div>
                    <div className="text-text-tertiary text-[11px] leading-relaxed">
                      输入关键词，查看预览、许可与署名信息后导入素材池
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
                    gridTemplateColumns: "repeat(auto-fill, minmax(176px, 1fr))",
                    gap: 10,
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
                    没有找到匹配的素材
                  </div>
                  <div className="text-text-tertiary mt-1 text-[11px]">
                    换个关键词或放宽筛选条件试试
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
                      const quickBusy = quickImportingKey === key;
                      const quickDone = quickImportedKeys.has(key);
                      return (
                      <div
                        className="border-divider bg-surface-overlay group flex cursor-pointer flex-col overflow-hidden rounded-xl border text-left shadow-sm transition-all hover:shadow-md"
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
                        <div
                          className="relative flex items-center justify-center overflow-hidden"
                          style={{
                            aspectRatio: "16 / 10",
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
                            <AudioWave
                              seed={`${item.provider}:${item.id}`}
                              height={88}
                            />
                          ) : item.thumbnailUrl ? (
                            <img
                              alt=""
                              className={
                                item.kind === "icon"
                                  ? "h-14 w-14 object-contain transition-transform duration-200 group-hover:scale-105"
                                  : "h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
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
                            {KIND_LABEL[item.kind] ?? item.kind}
                          </span>
                          {item.durationMs > 0 ? (
                            <span
                              className="absolute bottom-1.5 right-1.5 rounded px-1.5 py-0.5 font-mono text-[9px] text-white tabular-nums"
                              style={{ backgroundColor: "rgba(15,23,42,0.66)" }}
                            >
                              {formatDuration(item.durationMs)}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex min-h-0 flex-1 flex-col gap-1 p-2">
                          <div className="text-text-primary line-clamp-2 text-[11px] font-medium leading-snug">
                            {item.title}
                          </div>
                          <div className="text-text-tertiary truncate text-[10px]">
                            {item.creator || KIND_LABEL[item.kind] || item.kind}
                            {item.width > 0 && item.height > 0
                              ? ` · ${formatDimensions(item.width, item.height)}`
                              : ""}
                          </div>
                          <div className="mt-auto flex items-center justify-between gap-1 pt-0.5">
                            <LicenseBadge compact license={item.license} />
                            <button
                              className="border-divider bg-background hover:bg-surface-elevated text-text-secondary hover:text-text-primary inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium disabled:cursor-default disabled:opacity-70"
                              disabled={quickBusy || Boolean(quickImportingKey)}
                              onClick={(event) => {
                                event.stopPropagation();
                                void quickImport(item);
                              }}
                              title="使用默认规格直接导入素材池"
                              type="button"
                            >
                              <Icon
                                name={quickDone ? "check" : "download"}
                                size={10}
                              />
                              {quickBusy ? "导入中…" : quickDone ? "已导入" : "导入"}
                            </button>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                  {searchMeta?.hasMore ? (
                    <div className="mt-4 flex justify-center">
                      <Button
                        disabled={loadingMore}
                        onClick={() =>
                          void performSearch({
                            query: searchMeta.query,
                            kind: searchMeta.kind,
                            commercialOnly: searchMeta.commercialOnly,
                            page: searchMeta.page + 1,
                            append: true,
                          })
                        }
                        size="compact"
                        variant="outline"
                      >
                        {loadingMore ? "加载中…" : "加载更多"}
                      </Button>
                    </div>
                  ) : searchMeta ? (
                    <div className="text-text-tertiary mt-4 text-center text-[10px]">
                      已显示全部结果
                    </div>
                  ) : null}
                </>
              )}

              <div className="text-text-tertiary mt-5 text-center text-[10px] leading-relaxed">
                素材来自第三方开放资源库；导入前请确认许可与署名要求，来源与许可记录会随项目保存。
              </div>
            </div>
          </>
        )}

        {/* Detail modal */}
        {selected && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center p-3"
            style={{ backgroundColor: "rgba(15,23,42,0.48)" }}
            onClick={() => {
              if (!importing) setSelected(null);
            }}
          >
            <div
              className="border-divider bg-background flex max-h-full w-full max-w-[620px] flex-col overflow-hidden rounded-xl border shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="border-divider flex items-center justify-between gap-2 border-b px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{selected.title}</div>
                  <div className="text-text-tertiary truncate text-[10px]">
                    {selected.provider} · {KIND_LABEL[selected.kind] ?? selected.kind}
                  </div>
                </div>
                <button
                  aria-label="关闭"
                  className="text-text-tertiary hover:text-text-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-surface-elevated"
                  disabled={importing}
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
                      className="max-h-[260px] w-full bg-black"
                      controls
                      muted
                      playsInline
                      poster={selected.thumbnailUrl || undefined}
                      preload="metadata"
                      src={selected.previewUrl}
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
                          该素材没有可试听预览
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
                  <LicenseBadge license={selected.license} />
                  {selected.creator ? (
                    <span className="text-text-secondary text-[11px]">
                      作者：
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
                      来源页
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
                    <span>尺寸 {formatDimensions(selected.width, selected.height)}</span>
                  ) : null}
                  {selected.durationMs > 0 ? (
                    <span>时长 {formatDuration(selected.durationMs)}</span>
                  ) : null}
                  {selected.format ? <span>格式 {selected.format.toUpperCase()}</span> : null}
                  {selectedVariant && formatBytes(selectedVariant.fileSizeBytes) ? (
                    <span>大小约 {formatBytes(selectedVariant.fileSizeBytes)}</span>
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
                    <span className="text-text-tertiary text-[10px]">导入规格</span>
                    <select
                      className="border-divider bg-surface-overlay text-text-primary h-8 w-full rounded-lg border px-2 text-xs"
                      onChange={(event) => setVariantIndex(Number(event.target.value))}
                      value={variantIndex}
                    >
                      {selected.variants.map((variant, index) => (
                        <option key={`${variant.url}-${index}`} value={index}>
                          {variant.label}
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
                        建议署名
                      </span>
                      <button
                        className="text-text-tertiary hover:text-text-primary inline-flex items-center gap-1 text-[10px]"
                        onClick={() =>
                          void copyText(selected.license.attributionText, "已复制署名文本")
                        }
                        type="button"
                      >
                        <Icon name="copy" size={10} />
                        复制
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
                        查看许可原文 {selected.license.name}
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
                    {selected.importNote}
                  </div>
                ) : null}

                {importError ? (
                  <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed">
                    导入失败：{importError}
                  </div>
                ) : null}
                {importedId ? (
                  <div
                    className="rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed"
                    style={{
                      borderColor: "rgba(16,185,129,0.32)",
                      backgroundColor: "rgba(16,185,129,0.1)",
                      color: "rgb(5,150,105)",
                    }}
                  >
                    已导入到素材池（assetId: {importedId}），来源与许可记录已保存。
                  </div>
                ) : null}
              </div>
              <div className="border-divider bg-surface-overlay flex items-center justify-between gap-2 border-t px-3 py-2.5">
                <div className="text-text-tertiary truncate text-[10px]">
                  {selectedVariant
                    ? `${selectedVariant.label}${formatBytes(selectedVariant.fileSizeBytes) ? ` · ${formatBytes(selectedVariant.fileSizeBytes)}` : ""}`
                    : ""}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    disabled={importing}
                    onClick={() => setSelected(null)}
                    size="compact"
                    variant="ghost"
                  >
                    关闭
                  </Button>
                  <Button
                    disabled={importing || !selectedVariant}
                    onClick={() => void importSelected()}
                    size="compact"
                    variant="default"
                  >
                    <Icon name={importedId ? "check" : "download"} size={12} />
                    {importing ? "导入中…" : importedId ? "再次导入" : "导入到素材池"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {toast ? (
          <div
            className="pointer-events-none absolute bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full px-3 py-1.5 text-[11px] text-white shadow-lg"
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
