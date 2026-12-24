import { Button } from "@chatcut/ui/button";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  FACET_KEYS,
  FACET_STYLE,
  QUICK_MOOD_PRESETS,
  type VaultFacetedTags,
  type VaultItem,
  type VaultSubclip,
  type VaultTagFacet,
  collectFacetVocabulary,
  findRelatedVaultItems,
  formatBytesShort,
  formatTimecodeShort,
  suggestPathTokens,
} from "./shared";

export type TranslatorFn = (
  key: string,
  params?: Record<string, string | number>,
) => string;

export function VaultDetailDrawer({
  item,
  allItems,
  thumbs,
  importedAssetId,
  importing,
  renderDragHandle,
  loadPreview,
  onClose,
  onSave,
  onImport,
  onSelectRelated,
  onSendToAgent,
  t,
}: {
  item: VaultItem;
  allItems: readonly VaultItem[];
  thumbs: readonly string[];
  importedAssetId?: string;
  importing: boolean;
  renderDragHandle: (assetId: string) => ReactNode;
  loadPreview: (itemId: string) => Promise<{ dataUrl: string | null; reason: string }>;
  onClose: () => void;
  onSave: (patch: {
    facets: VaultFacetedTags;
    note: string;
    rating: number;
    subclips: VaultSubclip[];
  }) => Promise<void>;
  onImport: () => Promise<void>;
  onSelectRelated: (target: VaultItem) => void;
  onSendToAgent: (mode: "use" | "tag") => void;
  t: TranslatorFn;
}) {
  const [facets, setFacets] = useState<VaultFacetedTags>(item.facets);
  const [facetDrafts, setFacetDrafts] = useState<Record<VaultTagFacet, string>>({
    places: "",
    subjects: "",
    actions: "",
    moods: "",
    tags: "",
  });
  const [suggestTarget, setSuggestTarget] = useState<VaultTagFacet>("places");
  const [note, setNote] = useState(item.note);
  const [rating, setRating] = useState(item.rating);
  const [subclips, setSubclips] = useState<VaultSubclip[]>(item.subclips);
  const [subStart, setSubStart] = useState("");
  const [subEnd, setSubEnd] = useState("");
  const [subLabel, setSubLabel] = useState("");
  const [frameIdx, setFrameIdx] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFacets(item.facets);
    setNote(item.note);
    setRating(item.rating);
    setSubclips(item.subclips);
    setFacetDrafts({ places: "", subjects: "", actions: "", moods: "", tags: "" });
    setSubStart("");
    setSubEnd("");
    setSubLabel("");
    setFrameIdx(0);
    setPreviewUrl(null);
    if (item.kind === "audio" || item.kind === "image") {
      let cancelled = false;
      setPreviewLoading(true);
      void loadPreview(item.id)
        .then((res) => {
          if (!cancelled) setPreviewUrl(res.dataUrl);
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [item.id, item.kind]);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || typeof el.showPopover !== "function") return;
    el.setAttribute("popover", "manual");
    try {
      el.showPopover();
    } catch {
      // already open
    }
    return () => {
      try {
        el.hidePopover?.();
      } catch {
        // ignore
      }
      el.removeAttribute("popover");
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const vocabulary = useMemo(() => collectFacetVocabulary(allItems), [allItems]);
  const pathSuggestions = useMemo(
    () => suggestPathTokens(item.relativePath, item.fileName),
    [item.fileName, item.relativePath],
  );
  const related = useMemo(
    () =>
      findRelatedVaultItems(
        { ...item, facets, note, rating, subclips },
        allItems,
        6,
      ),
    [allItems, facets, item, note, rating, subclips],
  );

  function addFacetValue(facet: VaultTagFacet, rawValue: string) {
    const val = rawValue.trim().slice(0, 32);
    if (!val) return;
    setFacets((prev) => {
      const exists = prev[facet].some((x) => x.toLowerCase() === val.toLowerCase());
      if (exists) return prev;
      return { ...prev, [facet]: [...prev[facet], val].slice(0, 24) };
    });
    setFacetDrafts((prev) => ({ ...prev, [facet]: "" }));
  }

  function removeFacetValue(facet: VaultTagFacet, target: string) {
    setFacets((prev) => ({
      ...prev,
      [facet]: prev[facet].filter((x) => x !== target),
    }));
  }

  function addSubclip() {
    const startSec = Math.max(0, Number(subStart) || 0);
    const endSec = Math.max(startSec, Number(subEnd) || startSec);
    const label = subLabel.trim().slice(0, 120);
    if (!label && endSec <= startSec) return;
    setSubclips((prev) =>
      [
        ...prev,
        {
          id: `sub-${Date.now().toString(36)}-${prev.length}`,
          startSec,
          endSec,
          label,
          tags: [],
        },
      ].sort((a, b) => a.startSec - b.startSec),
    );
    setSubStart("");
    setSubEnd("");
    setSubLabel("");
  }

  async function handleSave() {
    setSaving(true);
    try {
      const merged: VaultFacetedTags = { ...facets };
      for (const f of FACET_KEYS) {
        const pending = facetDrafts[f].trim().slice(0, 32);
        if (
          pending &&
          !merged[f].some((x) => x.toLowerCase() === pending.toLowerCase())
        ) {
          merged[f] = [...merged[f], pending].slice(0, 24);
        }
      }
      await onSave({ facets: merged, note, rating, subclips });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const activeThumb =
    previewUrl && item.kind === "image"
      ? previewUrl
      : thumbs[Math.min(frameIdx, Math.max(0, thumbs.length - 1))] ?? null;

  return (
    <div
      className="fixed inset-0 z-[99950] flex justify-end"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      ref={rootRef}
      style={{
        position: "fixed",
        inset: "40px 0 0 0",
        width: "100vw",
        height: "calc(100vh - 40px)",
        maxWidth: "none",
        maxHeight: "none",
        margin: 0,
        padding: 0,
        border: 0,
        display: "flex",
        justifyContent: "flex-end",
        alignItems: "stretch",
        background: "rgba(0,0,0,0.34)",
        color: "var(--text-primary)",
        boxSizing: "border-box",
        zIndex: 99950,
      }}
    >
      <div
        className="bg-background border-divider flex h-full flex-col border-l shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 460,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "var(--background)",
          borderLeft: "1px solid var(--divider)",
          boxSizing: "border-box",
        }}
      >
        {/* Header */}
        <div className="border-divider flex shrink-0 items-center gap-2 border-b px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold" title={item.fileName}>
              {item.fileName}
            </div>
            <div className="text-text-tertiary truncate text-[10px]" title={item.relativePath}>
              {item.relativePath}
            </div>
          </div>
          <button
            aria-label={t("关闭")}
            className="text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded-control px-2 py-1 text-sm"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        {/* Single scrollable body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
          {/* Preview stage */}
          <div className="space-y-2">
            {item.kind === "audio" ? (
              <div className="border-divider bg-surface-overlay rounded-xl border p-3">
                {previewLoading ? (
                  <div className="text-text-tertiary text-center text-xs">{t("正在加载预览…")}</div>
                ) : previewUrl ? (
                  <audio className="w-full" controls src={previewUrl} />
                ) : (
                  <div className="text-text-tertiary text-center text-xs">
                    {formatTimecodeShort(item.durationSec)} · {item.ext.toUpperCase()}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <div
                  className="border-divider relative flex aspect-video items-center justify-center overflow-hidden rounded-xl border"
                  style={{ maxHeight: 220, backgroundColor: "#111827" }}
                >
                  {activeThumb ? (
                    <img
                      alt={item.fileName}
                      className="h-full w-full object-contain"
                      src={activeThumb}
                    />
                  ) : (
                    <span className="text-xs" style={{ color: "rgba(255,255,255,0.65)" }}>
                      {previewLoading ? t("正在加载预览…") : item.ext.toUpperCase()}
                    </span>
                  )}
                  {item.kind === "video" && item.thumbCount > 0 ? (
                    <span
                      className="absolute bottom-2 left-2 rounded px-1.5 py-0.5 text-[10px]"
                      style={{ backgroundColor: "rgba(0,0,0,0.68)", color: "#fff" }}
                    >
                      {t("大视频请导入素材池播放完整画面")}
                    </span>
                  ) : null}
                </div>
                {item.kind === "video" && thumbs.length > 1 ? (
                  <div className="grid grid-cols-4 gap-1">
                    {thumbs.map((src, idx) => (
                      <button
                        className={`overflow-hidden rounded border transition-all ${
                          frameIdx === idx ? "border-primary ring-1 ring-primary" : "border-divider opacity-75 hover:opacity-100"
                        }`}
                        key={idx}
                        onClick={() => setFrameIdx(idx)}
                        type="button"
                      >
                        <img alt="" className="aspect-video w-full object-cover" src={src} />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            )}

            {/* Objective metadata strip */}
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="bg-surface-overlay border-divider text-text-secondary rounded border px-1.5 py-0.5 uppercase">
                {item.ext.replace(".", "")}
              </span>
              {item.width > 0 && item.height > 0 ? (
                <span className="bg-surface-overlay border-divider text-text-secondary rounded border px-1.5 py-0.5 tabular-nums">
                  {item.width}×{item.height}
                </span>
              ) : null}
              {item.fps > 0 ? (
                <span
                  className="rounded border px-1.5 py-0.5 tabular-nums"
                  style={{
                    backgroundColor:
                      item.fps >= 50 ? "rgba(16,185,129,0.14)" : "var(--surface-overlay)",
                    borderColor:
                      item.fps >= 50 ? "rgba(16,185,129,0.34)" : "var(--divider)",
                    color: item.fps >= 50 ? "#059669" : "var(--text-secondary)",
                  }}
                >
                  {Math.round(item.fps)}fps
                </span>
              ) : null}
              {item.durationSec > 0 ? (
                <span className="bg-surface-overlay border-divider text-text-secondary rounded border px-1.5 py-0.5 tabular-nums">
                  {formatTimecodeShort(item.durationSec)}
                </span>
              ) : null}
              {item.kind === "video" ? (
                <span className="bg-surface-overlay border-divider text-text-secondary rounded border px-1.5 py-0.5">
                  {item.hasAudio ? t("有音轨") : t("无音轨")}
                </span>
              ) : null}
              {item.kind !== "audio" ? (
                <span className="bg-surface-overlay border-divider text-text-secondary inline-flex items-center gap-1 rounded border px-1.5 py-0.5">
                  <span
                    className="inline-block h-2 w-2 rounded-full border border-black/15"
                    style={{ backgroundColor: item.avgHex }}
                  />
                  {t(`color.${item.colorBucket}`)} · {t(`brightness.${item.brightness}`)} · {t(`temp.${item.temp}`)}
                </span>
              ) : null}
              <span className="bg-surface-overlay border-divider text-text-tertiary rounded border px-1.5 py-0.5 tabular-nums">
                {formatBytesShort(item.sizeBytes)}
              </span>
            </div>
          </div>

          {/* Rating */}
          <div className="flex items-center justify-between">
            <span className="text-text-secondary text-[11px] font-medium">
              {t("评分")}
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  className="text-base leading-none transition-transform hover:scale-110"
                  key={star}
                  onClick={() => setRating((prev) => (prev === star ? 0 : star))}
                  style={{ color: star <= rating ? "#f59e0b" : "var(--divider-strong)" }}
                  type="button"
                >
                  ★
                </button>
              ))}
            </div>
          </div>

          {/* Path suggestions */}
          {pathSuggestions.length > 0 ? (
            <div className="border-divider bg-surface-overlay space-y-1.5 rounded-lg border p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary text-[10px] font-medium">
                  {t("从路径/文件名猜的候选词（点一下加入）")}
                </span>
                <select
                  className="border-divider bg-background rounded border px-1.5 py-0.5 text-[10px] outline-none"
                  onChange={(e) => setSuggestTarget(e.target.value as VaultTagFacet)}
                  value={suggestTarget}
                >
                  {FACET_KEYS.map((f) => (
                    <option key={f} value={f}>
                      → {t(`facet.${f}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-1">
                {pathSuggestions.map((token) => (
                  <button
                    className="border-divider bg-background text-text-secondary hover:border-primary hover:text-primary rounded-full border px-2 py-0.5 text-[10px]"
                    key={token}
                    onClick={() => addFacetValue(suggestTarget, token)}
                    type="button"
                  >
                    + {token}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* 5 Structured Content Facets */}
          <div className="space-y-3">
            {FACET_KEYS.map((facet) => {
              const style = FACET_STYLE[facet];
              const listId = `lv-vocab-${facet}`;
              return (
                <div className="space-y-1" key={facet}>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: style.color }}
                    />
                    <label className="text-text-primary text-[11px] font-medium">
                      {t(`facet.${facet}`)}
                    </label>
                  </div>
                  {facets[facet].length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {facets[facet].map((val) => (
                        <span
                          className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"
                          key={val}
                          style={{
                            backgroundColor: style.bg,
                            borderColor: style.border,
                            color: style.color,
                          }}
                        >
                          {val}
                          <button
                            className="opacity-70 hover:opacity-100"
                            onClick={() => removeFacetValue(facet, val)}
                            type="button"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {facet === "moods" ? (
                    <div className="flex flex-wrap gap-1 pb-0.5">
                      {QUICK_MOOD_PRESETS.filter(
                        (m) => !facets.moods.includes(m),
                      ).map((preset) => (
                        <button
                          className="border-divider bg-surface-overlay text-text-tertiary hover:text-text-primary hover:border-divider-strong rounded-full border px-1.5 py-0.5 text-[10px]"
                          key={preset}
                          onClick={() => addFacetValue("moods", preset)}
                          type="button"
                        >
                          + {t(`mood.${preset}`)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <div className="flex gap-1.5">
                    <input
                      className="border-divider bg-surface-overlay text-text-primary focus:border-primary min-w-0 flex-1 rounded-md border px-2 py-1 text-xs outline-none"
                      list={listId}
                      onChange={(e) =>
                        setFacetDrafts((prev) => ({
                          ...prev,
                          [facet]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addFacetValue(facet, facetDrafts[facet]);
                        }
                      }}
                      placeholder={t(`facetPlaceholder.${facet}`)}
                      type="text"
                      value={facetDrafts[facet]}
                    />
                    <datalist id={listId}>
                      {vocabulary[facet].map((val) => (
                        <option key={val} value={val} />
                      ))}
                    </datalist>
                    <Button
                      onClick={() => addFacetValue(facet, facetDrafts[facet])}
                      size="compact"
                      variant="secondary"
                    >
                      {t("添加")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Meaning note */}
          <div className="space-y-1">
            <label className="text-text-primary block text-[11px] font-medium">
              {t("内容 / 寓意笔记")}
            </label>
            <textarea
              className="border-divider bg-surface-overlay text-text-primary focus:border-primary w-full resize-y rounded-md border px-2.5 py-2 text-xs leading-relaxed outline-none"
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("写下这段素材拍了什么、适合表达什么情绪或放在哪类镜头…")}
              rows={3}
              value={note}
            />
          </div>

          {/* Subclips */}
          {item.kind !== "image" ? (
            <div className="space-y-1.5">
              <div className="text-text-primary text-[11px] font-medium">
                {t("子片段标记")} ({subclips.length})
              </div>
              {subclips.map((sub) => (
                <div
                  className="border-divider bg-surface-overlay flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs"
                  key={sub.id}
                >
                  <span className="bg-background text-text-secondary shrink-0 rounded px-1.5 py-0.5 text-[10px] font-mono tabular-nums">
                    {formatTimecodeShort(sub.startSec)}–{formatTimecodeShort(sub.endSec)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{sub.label}</span>
                  <button
                    className="text-text-tertiary hover:text-text-primary px-1 text-xs"
                    onClick={() =>
                      setSubclips((prev) => prev.filter((s) => s.id !== sub.id))
                    }
                    type="button"
                  >
                    ×
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  className="border-divider bg-surface-overlay w-16 rounded-md border px-2 py-1 text-xs tabular-nums outline-none"
                  min={0}
                  onChange={(e) => setSubStart(e.target.value)}
                  placeholder={t("开始(秒)")}
                  step="0.5"
                  type="number"
                  value={subStart}
                />
                <input
                  className="border-divider bg-surface-overlay w-16 rounded-md border px-2 py-1 text-xs tabular-nums outline-none"
                  min={0}
                  onChange={(e) => setSubEnd(e.target.value)}
                  placeholder={t("结束(秒)")}
                  step="0.5"
                  type="number"
                  value={subEnd}
                />
                <input
                  className="border-divider bg-surface-overlay min-w-[120px] flex-1 rounded-md border px-2 py-1 text-xs outline-none"
                  onChange={(e) => setSubLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addSubclip();
                    }
                  }}
                  placeholder={t("这段发生了什么…")}
                  type="text"
                  value={subLabel}
                />
                <Button onClick={addSubclip} size="compact" variant="secondary">
                  {t("添加")}
                </Button>
              </div>
            </div>
          ) : null}

          {/* Related clips */}
          <div className="space-y-1.5">
            <div className="text-text-primary text-[11px] font-medium">
              {t("相关素材推荐")}
            </div>
            {related.length === 0 ? (
              <div className="border-divider bg-surface-overlay text-text-tertiary rounded-lg border px-3 py-3 text-[11px]">
                {t("暂无足够相似的素材，补充更多标签后会更准")}
              </div>
            ) : (
              <div className="space-y-1">
                {related.map(({ item: rel, reasons }) => (
                  <button
                    className="border-divider bg-surface-overlay hover:border-primary/40 flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left"
                    key={rel.id}
                    onClick={() => onSelectRelated(rel)}
                    type="button"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium">{rel.fileName}</div>
                      <div className="text-text-tertiary truncate text-[10px]">
                        {reasons.join(" · ")}
                      </div>
                    </div>
                    <span className="text-text-tertiary shrink-0 text-[10px] tabular-nums">
                      {rel.durationSec > 0 ? formatTimecodeShort(rel.durationSec) : rel.kind}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer — NO insert-at-playhead button */}
        <div className="border-divider bg-background flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {importedAssetId ? (
              renderDragHandle(importedAssetId)
            ) : (
              <Button
                disabled={importing || item.missing}
                onClick={() => void onImport()}
                size="compact"
                variant="secondary"
              >
                {importing ? t("导入中…") : t("导入素材池")}
              </Button>
            )}
            <Button
              onClick={() => onSendToAgent(importedAssetId ? "tag" : "use")}
              size="compact"
              variant="ghost"
            >
              {importedAssetId ? t("✦ AI 辅助补标") : t("✦ 发给 Agent")}
            </Button>
          </div>
          <Button
            disabled={saving}
            onClick={() => void handleSave()}
            size="compact"
            variant="default"
          >
            {t("保存")}
          </Button>
        </div>
      </div>
    </div>
  );
}
