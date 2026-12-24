import "@chatcut/plugin/remote";
import type { Drag, PluginClientContext, PreparedDrag } from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { VaultDetailDrawer } from "./detail-drawer";
import { CATALOGS } from "./i18n";
import {
  COLOR_BUCKETS,
  EMPTY_VAULT_FILTER,
  FACET_KEYS,
  FACET_STYLE,
  type VaultAspect,
  type VaultColorBucket,
  type VaultFacetedTags,
  type VaultFolder,
  type VaultItem,
  type VaultMediaKind,
  type VaultSearchFilter,
  type VaultSubclip,
  type VaultTagFacet,
  buildVaultAgentHandoffPrompt,
  collectFacetVocabulary,
  findRelatedVaultItems,
  formatTimecodeShort,
  matchesVaultFilter,
} from "./shared";

export const inject = [
  "slots",
  "locale",
  "remote",
  "fileActions",
  "drag",
  "project",
  "sessions",
];

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_SESSIONS_SNAPSHOT = (): ReturnType<
  NonNullable<PluginClientContext["sessions"]>["list"]["getSnapshot"]
> => ({
  phase: "ready",
  chats: [],
  error: null,
});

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

function FilmstripTile({
  item,
  thumbs,
  onClick,
}: {
  item: VaultItem;
  thumbs: readonly string[];
  onClick: () => void;
}) {
  const [hoverIdx, setHoverIdx] = useState(0);
  const activeSrc = thumbs[Math.min(hoverIdx, Math.max(0, thumbs.length - 1))];

  return (
    <div
      className="bg-surface-elevated relative aspect-video w-full cursor-pointer overflow-hidden rounded-t-lg"
      onClick={onClick}
      onMouseLeave={() => setHoverIdx(0)}
      onMouseMove={(e) => {
        if (thumbs.length <= 1) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width));
        setHoverIdx(Math.floor(ratio * thumbs.length));
      }}
    >
      {item.kind === "audio" ? (
        <div
          className="flex h-full w-full items-center justify-center gap-0.5 px-4"
          style={{
            background: "linear-gradient(135deg, rgba(79,70,229,0.16), rgba(14,165,233,0.14))",
          }}
        >
          {[0.32, 0.72, 0.45, 0.9, 0.58, 0.85, 0.38, 0.76, 0.5, 0.68, 0.36, 0.82, 0.52].map(
            (lvl, idx) => (
              <span
                key={idx}
                style={{
                  width: 4,
                  height: `${Math.round(lvl * 62)}%`,
                  borderRadius: 999,
                  background: "linear-gradient(180deg, #6366f1, #38bdf8)",
                  display: "inline-block",
                }}
              />
            ),
          )}
        </div>
      ) : activeSrc ? (
        <img
          alt={item.fileName}
          className="h-full w-full object-cover"
          draggable={false}
          src={activeSrc}
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center text-[11px] font-medium uppercase text-white/75"
          style={{ backgroundColor: item.avgHex || "#334155" }}
        >
          {item.ext.replace(".", "") || item.kind}
        </div>
      )}

      {item.kind === "video" && thumbs.length > 1 ? (
        <div className="pointer-events-none absolute right-1 bottom-1 left-1 flex gap-0.5">
          {thumbs.map((_, idx) => (
            <span
              className="h-0.5 flex-1 rounded-full"
              key={idx}
              style={{
                backgroundColor:
                  idx === hoverIdx ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.35)",
              }}
            />
          ))}
        </div>
      ) : null}

      <div className="pointer-events-none absolute right-1.5 bottom-1.5 flex items-center gap-1">
        {item.fps >= 50 ? (
          <span
            className="rounded px-1 py-0.5 text-[9px] font-medium tabular-nums"
            style={{ backgroundColor: "rgba(5,150,105,0.92)", color: "#fff" }}
          >
            {Math.round(item.fps)}fps
          </span>
        ) : null}
        {item.durationSec > 0 ? (
          <span
            className="rounded px-1 py-0.5 text-[9px] tabular-nums"
            style={{ backgroundColor: "rgba(15,23,42,0.78)", color: "#fff" }}
          >
            {formatTimecodeShort(item.durationSec)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function apply(ctx: PluginClientContext) {
  const { drag, locale, remote, slots, fileActions, sessions } = ctx;
  if (!locale || !slots) return;

  locale.register("chatcut.local-vault", CATALOGS);
  const t = locale.bind("chatcut.local-vault");

  function DragToTimelineHandle({
    assetId,
    compact = false,
  }: {
    assetId: string;
    compact?: boolean;
  }) {
    const { ready, preparedRef } = usePreparedAssetDrag(drag, assetId);
    if (!drag) return null;
    return (
      <span
        className="border-divider bg-background text-text-secondary hover:bg-surface-elevated hover:text-text-primary inline-flex cursor-grab items-center gap-0.5 rounded-md border font-medium select-none active:cursor-grabbing"
        draggable={ready}
        onClick={(e) => e.stopPropagation()}
        onDragStart={(e) => {
          const prepared = preparedRef.current;
          if (!prepared || !prepared.start(e.dataTransfer, e.currentTarget)) {
            e.preventDefault();
            drag.actions.reportFailure();
          }
        }}
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          padding: compact ? "2px 5px" : "2px 6px",
          fontSize: 10,
          opacity: ready ? 1 : 0.55,
        }}
        title={ready ? t("按住拖到时间线轨道放置") : t("准备中…")}
      >
        <span style={{ letterSpacing: -1 }}>⋮⋮</span>
        {ready ? (compact ? t("拖入") : t("拖入时间线")) : t("准备中…")}
      </span>
    );
  }

  function LocalVaultPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const sessionsSnap = useSyncExternalStore(
      sessions ? sessions.list.subscribe : EMPTY_SUBSCRIBE,
      sessions ? sessions.list.getSnapshot : EMPTY_SESSIONS_SNAPSHOT,
    );

    const [folders, setFolders] = useState<VaultFolder[]>([]);
    const [items, setItems] = useState<VaultItem[]>([]);
    const [importedMap, setImportedMap] = useState<Record<string, string>>({});
    const [hasFfmpeg, setHasFfmpeg] = useState(true);
    const [hasFfprobe, setHasFfprobe] = useState(true);
    const [scanning, setScanning] = useState(false);
    const [showPathInput, setShowPathInput] = useState(false);
    const [manualPath, setManualPath] = useState("");
    const [filter, setFilter] = useState<VaultSearchFilter>(EMPTY_VAULT_FILTER);
    const [relatedTargetId, setRelatedTargetId] = useState<string | null>(null);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
    const [showBatchTagBar, setShowBatchTagBar] = useState(false);
    const [batchFacet, setBatchFacet] = useState<VaultTagFacet>("places");
    const [batchValue, setBatchValue] = useState("");
    const [activeItemId, setActiveItemId] = useState<string | null>(null);
    const [importingIds, setImportingIds] = useState<Set<string>>(() => new Set());
    const [thumbsByFp, setThumbsByFp] = useState<Record<string, string[]>>({});
    const requestedFpsRef = useRef<Set<string>>(new Set());
    const [toast, setToast] = useState<string | null>(null);
    const [fullscreen, setFullscreen] = useState(false);
    const panelRef = useRef<HTMLDivElement | null>(null);

    async function refreshState() {
      try {
        const res = await remote.localVault.listState();
        if (!res.ok) return;
        setFolders(res.value.folders as VaultFolder[]);
        setItems(res.value.items as VaultItem[]);
        setImportedMap(res.value.importedByItemId);
        setHasFfmpeg(res.value.hasFfmpeg);
        setHasFfprobe(res.value.hasFfprobe);
      } catch {
        // ignore transient refresh failure
      }
    }

    useEffect(() => {
      void refreshState();
    }, []);

    useEffect(() => {
      if (!toast) return;
      const timer = window.setTimeout(() => setToast(null), 2600);
      return () => window.clearTimeout(timer);
    }, [toast]);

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
            // already open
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
        if (event.key !== "Escape") return;
        if (activeItemId) return;
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT")
        ) {
          return;
        }
        setFullscreen(false);
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [activeItemId, fullscreen]);

    const vocabulary = useMemo(() => collectFacetVocabulary(items), [items]);
    const relatedTarget = useMemo(
      () =>
        relatedTargetId
          ? items.find((i) => i.id === relatedTargetId) ?? null
          : null,
      [items, relatedTargetId],
    );

    const visibleItems = useMemo(() => {
      if (relatedTarget) {
        return findRelatedVaultItems(relatedTarget, items, 48).map((r) => ({
          item: r.item,
          reasons: r.reasons,
        }));
      }
      return items
        .filter((item) => matchesVaultFilter(item, filter))
        .map((item) => ({ item, reasons: [] as string[] }));
    }, [filter, items, relatedTarget]);

    // Lazy-load thumbnails for visible items
    useEffect(() => {
      const missingFps: string[] = [];
      for (const { item } of visibleItems) {
        if (item.kind === "audio" || item.thumbCount <= 0) continue;
        if (thumbsByFp[item.fingerprint] || requestedFpsRef.current.has(item.fingerprint)) {
          continue;
        }
        missingFps.push(item.fingerprint);
        requestedFpsRef.current.add(item.fingerprint);
        if (missingFps.length >= 30) break;
      }
      if (missingFps.length === 0) return;
      void remote.localVault
        .getThumbnails({ fingerprints: missingFps })
        .then((res) => {
          if (!res.ok) return;
          setThumbsByFp((prev) => ({ ...prev, ...res.value.thumbnails }));
        });
    }, [thumbsByFp, visibleItems]);

    const activeItem = useMemo(
      () => (activeItemId ? items.find((i) => i.id === activeItemId) ?? null : null),
      [activeItemId, items],
    );

    async function handleAddFolderPath(dirPath: string) {
      const trimmed = dirPath.trim();
      if (!trimmed || scanning) return;
      setScanning(true);
      try {
        const res = await remote.localVault.addFolder({ path: trimmed });
        if (!res.ok) throw res.error;
        setShowPathInput(false);
        setManualPath("");
        setToast(
          t("扫描完成：共 {scanned} 个，新增 {added}，重连 {relinked}，缺失 {missing}", {
            scanned: res.value.scanned,
            added: res.value.added,
            relinked: res.value.relinked,
            missing: res.value.missing,
          }),
        );
        await refreshState();
      } catch (err) {
        setToast(
          t("扫描失败：{msg}", {
            msg: err instanceof Error ? err.message : String(err),
          }),
        );
      } finally {
        setScanning(false);
      }
    }

    async function handlePickFolder() {
      if (fileActions?.openDirectory) {
        const picked = await fileActions.openDirectory();
        if (picked) {
          await handleAddFolderPath(picked);
        }
        return;
      }
      setShowPathInput(true);
    }

    async function handleRescan(folderId?: string) {
      if (scanning) return;
      setScanning(true);
      try {
        const res = await remote.localVault.scanFolder({ folderId });
        if (!res.ok) throw res.error;
        setToast(
          t("扫描完成：共 {scanned} 个，新增 {added}，重连 {relinked}，缺失 {missing}", {
            scanned: res.value.scanned,
            added: res.value.added,
            relinked: res.value.relinked,
            missing: res.value.missing,
          }),
        );
        await refreshState();
      } catch (err) {
        setToast(
          t("扫描失败：{msg}", {
            msg: err instanceof Error ? err.message : String(err),
          }),
        );
      } finally {
        setScanning(false);
      }
    }

    async function handleRemoveFolder(folder: VaultFolder) {
      if (
        !window.confirm(
          t("移除目录「{name}」及其索引？（不会删除磁盘文件）", {
            name: folder.label,
          }),
        )
      ) {
        return;
      }
      await remote.localVault.removeFolder({ folderId: folder.id });
      if (filter.folderId === folder.id) {
        setFilter((prev) => ({ ...prev, folderId: "__all__" }));
      }
      await refreshState();
    }

    async function handleImportOne(itemId: string) {
      setImportingIds((prev) => new Set(prev).add(itemId));
      try {
        const res = await remote.localVault.importToProject({ itemId });
        if (!res.ok) throw res.error;
        setImportedMap((prev) => ({ ...prev, [itemId]: res.value.assetId }));
        setToast(
          res.value.reused ? t("素材已在素材池中") : t("已导入素材池"),
        );
      } catch (err) {
        setToast(
          t("导入失败：{msg}", {
            msg: err instanceof Error ? err.message : String(err),
          }),
        );
      } finally {
        setImportingIds((prev) => {
          const next = new Set(prev);
          next.delete(itemId);
          return next;
        });
      }
    }

    async function handleSaveMeta(
      itemId: string,
      patch: {
        facets: VaultFacetedTags;
        note: string;
        rating: number;
        subclips: VaultSubclip[];
      },
    ) {
      const res = await remote.localVault.updateItemMeta({
        itemId,
        ...patch,
      });
      if (res.ok) {
        const updated = res.value.item as VaultItem;
        setItems((prev) => prev.map((it) => (it.id === itemId ? updated : it)));
        setToast(t("已保存"));
      }
    }

    async function handleBatchApplyTag() {
      const val = batchValue.trim();
      const ids = [...selectedIds];
      if (!val || ids.length === 0) return;
      const res = await remote.localVault.batchTagItems({
        itemIds: ids,
        addFacets: { [batchFacet]: [val] },
      });
      if (res.ok) {
        setBatchValue("");
        setToast(t("已批量更新 {n} 条素材", { n: res.value.updated }));
        await refreshState();
      }
    }

    async function handleBatchImport() {
      const ids = [...selectedIds];
      let done = 0;
      for (const id of ids) {
        try {
          const res = await remote.localVault.importToProject({ itemId: id });
          if (res.ok) {
            setImportedMap((prev) => ({ ...prev, [id]: res.value.assetId }));
            done += 1;
          }
        } catch {
          // continue others
        }
      }
      setToast(t("已导入 {n} 条素材", { n: done }));
    }

    async function sendItemsToAgent(targetItems: VaultItem[], mode: "use" | "tag") {
      if (!sessions) {
        setToast(t("当前宿主未注入 AI 会话服务"));
        return;
      }
      if (mode === "tag" && targetItems.length === 1 && !importedMap[targetItems[0]!.id]) {
        setToast(t("请先导入该素材再让 AI 看帧补标"));
        return;
      }
      const prompt = buildVaultAgentHandoffPrompt(
        targetItems.map((it) => ({ item: it, assetId: importedMap[it.id] })),
        mode,
      );
      if (!prompt) return;
      try {
        let chatId = sessionsSnap.chats[0]?.chatId || "";
        if (!chatId) chatId = await sessions.create();
        const res = await sessions.using(
          chatId,
          { source: "chatcut.local-vault", signal: ctx.signal },
          async (reference) => {
            const binding = await reference.ready;
            return binding.session.prompt([{ type: "text", text: prompt }], "queue");
          },
        );
        if (!res.ok) throw res.error;
        setToast(t("已发送给 ChatCut Agent"));
      } catch (err) {
        setToast(err instanceof Error ? err.message : String(err));
      }
    }

    const hasActiveFilters =
      Boolean(filter.query.trim()) ||
      filter.kind !== "all" ||
      Boolean(filter.aspect) ||
      Boolean(filter.color) ||
      Boolean(filter.brightness) ||
      Boolean(filter.duration) ||
      filter.highFpsOnly ||
      filter.starredOnly ||
      filter.untaggedOnly ||
      filter.place !== "__all__" ||
      filter.subject !== "__all__" ||
      filter.action !== "__all__" ||
      filter.mood !== "__all__" ||
      filter.tag !== "__all__";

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
                zIndex: 99900,
                boxSizing: "border-box",
              }
            : undefined
        }
      >
        {/* Top bar */}
        <div className="border-divider bg-background flex shrink-0 flex-wrap items-center gap-1.5 border-b px-2.5 py-1.5">
          <span className="text-xs font-semibold">{t("标题")}</span>
          <span className="text-text-tertiary text-[10px] tabular-nums">
            {items.length} · v0.1.1
          </span>
          <div className="ml-auto flex items-center gap-1">
            <Button
              disabled={scanning}
              onClick={() => void handlePickFolder()}
              size="compact"
              variant="secondary"
            >
              + {t("添加目录")}
            </Button>
            <button
              className="border-divider text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded-control border px-1.5 py-1 text-[10px]"
              onClick={() => setShowPathInput((v) => !v)}
              type="button"
            >
              {t("手动路径")}
            </button>
            {folders.length > 0 ? (
              <button
                className="border-divider text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded-control border px-1.5 py-1 text-[10px] disabled:opacity-60"
                disabled={scanning}
                onClick={() =>
                  void handleRescan(
                    filter.folderId !== "__all__" ? filter.folderId : undefined,
                  )
                }
                type="button"
              >
                {scanning ? t("扫描中…") : t("重新扫描")}
              </button>
            ) : null}
            <button
              className="text-text-secondary hover:bg-surface-tint hover:text-text-primary rounded-control px-1.5 py-1 text-[10px]"
              onClick={() => setFullscreen((v) => !v)}
              type="button"
            >
              {fullscreen ? `⤡ ${t("取消全屏")}` : `⤢ ${t("全屏")}`}
            </button>
          </div>
        </div>

        {/* Manual path bar */}
        {showPathInput ? (
          <div className="border-divider bg-surface-overlay flex shrink-0 items-center gap-1.5 border-b px-2.5 py-1.5">
            <input
              className="border-divider bg-background min-w-0 flex-1 rounded-md border px-2 py-1 text-xs outline-none"
              onChange={(e) => setManualPath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAddFolderPath(manualPath);
              }}
              placeholder={t("输入本地文件夹绝对路径…")}
              type="text"
              value={manualPath}
            />
            <Button
              disabled={scanning || !manualPath.trim()}
              onClick={() => void handleAddFolderPath(manualPath)}
              size="compact"
              variant="default"
            >
              {t("添加")}
            </Button>
            <Button
              onClick={() => setShowPathInput(false)}
              size="compact"
              variant="ghost"
            >
              {t("取消")}
            </Button>
          </div>
        ) : null}

        {/* Single scrollable body */}
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-2.5">
          {!hasFfmpeg || !hasFfprobe ? (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700">
              {t("未检测到 ffmpeg/ffprobe，仅显示基础文件信息")}
            </div>
          ) : null}

          {folders.length === 0 ? (
            <div className="border-divider bg-surface-overlay flex flex-col items-center gap-3 rounded-xl border px-5 py-12 text-center">
              <div className="space-y-1.5">
                <div className="text-sm font-semibold">
                  {t("把你的本地素材变成跨项目资产库")}
                </div>
                <div className="text-text-tertiary max-w-[380px] text-[11px] leading-relaxed">
                  {t("添加常备空镜、音效或拍摄目录，自动扫描画幅、帧率、多帧缩略图与主色调；用「地点 / 人物 / 事件 / 情绪」记录内容，以后剪片秒搜复用。")}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  disabled={scanning}
                  onClick={() => void handlePickFolder()}
                  size="compact"
                  variant="default"
                >
                  + {t("添加目录")}
                </Button>
                <Button
                  onClick={() => setShowPathInput(true)}
                  size="compact"
                  variant="secondary"
                >
                  {t("手动路径")}
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Folder chips */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  className={
                    filter.folderId === "__all__"
                      ? "bg-surface-elevated border-divider-strong text-text-primary rounded-full border px-2 py-0.5 text-[10px] font-medium"
                      : "bg-surface-overlay border-divider text-text-secondary hover:text-text-primary rounded-full border px-2 py-0.5 text-[10px]"
                  }
                  onClick={() => {
                    setRelatedTargetId(null);
                    setFilter((prev) => ({ ...prev, folderId: "__all__" }));
                  }}
                  type="button"
                >
                  {t("全部目录")} ({items.length})
                </button>
                {folders.map((folder) => {
                  const active = filter.folderId === folder.id;
                  return (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${
                        active
                          ? "bg-surface-elevated border-divider-strong text-text-primary font-medium"
                          : "bg-surface-overlay border-divider text-text-secondary"
                      }`}
                      key={folder.id}
                      title={folder.path}
                    >
                      <button
                        onClick={() => {
                          setRelatedTargetId(null);
                          setFilter((prev) => ({ ...prev, folderId: folder.id }));
                        }}
                        type="button"
                      >
                        {folder.label} ({folder.itemCount})
                      </button>
                      <button
                        className="text-text-tertiary hover:text-red-500"
                        onClick={() => void handleRemoveFolder(folder)}
                        type="button"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>

              {/* Search & filters */}
              <div className="border-divider bg-surface-overlay space-y-2 rounded-xl border p-2">
                <input
                  className="border-divider bg-background text-text-primary focus:border-primary w-full rounded-md border px-2.5 py-1.5 text-xs outline-none"
                  onChange={(e) => {
                    setRelatedTargetId(null);
                    setFilter((prev) => ({ ...prev, query: e.target.value }));
                  }}
                  placeholder={t("搜地点、人物、事件、情绪、笔记或文件名…")}
                  type="text"
                  value={filter.query}
                />

                {/* Content facet filters */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["places", "subjects", "actions", "moods"] as const).map(
                    (facet) => {
                      const filterKey =
                        facet === "places"
                          ? "place"
                          : facet === "subjects"
                            ? "subject"
                            : facet === "actions"
                              ? "action"
                              : "mood";
                      const vocab = vocabulary[facet];
                      return (
                        <select
                          className="border-divider bg-background text-text-primary rounded-md border px-2 py-1 text-[11px] outline-none"
                          key={facet}
                          onChange={(e) => {
                            setRelatedTargetId(null);
                            setFilter((prev) => ({
                              ...prev,
                              [filterKey]: e.target.value,
                            }));
                          }}
                          style={{
                            borderColor:
                              filter[filterKey] !== "__all__"
                                ? FACET_STYLE[facet].color
                                : undefined,
                          }}
                          value={filter[filterKey]}
                        >
                          <option value="__all__">
                            {t(`facet.${facet}`)}
                          </option>
                          {vocab.map((val) => (
                            <option key={val} value={val}>
                              {val}
                            </option>
                          ))}
                        </select>
                      );
                    },
                  )}
                </div>

                {/* Technical & color filters */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <select
                    className="border-divider bg-background rounded border px-1.5 py-0.5 text-[10px] outline-none"
                    onChange={(e) =>
                      setFilter((prev) => ({
                        ...prev,
                        kind: e.target.value as "all" | VaultMediaKind,
                      }))
                    }
                    value={filter.kind}
                  >
                    <option value="all">{t("全部")}</option>
                    <option value="video">{t("视频")}</option>
                    <option value="image">{t("图片")}</option>
                    <option value="audio">{t("音频")}</option>
                  </select>
                  <select
                    className="border-divider bg-background rounded border px-1.5 py-0.5 text-[10px] outline-none"
                    onChange={(e) =>
                      setFilter((prev) => ({
                        ...prev,
                        aspect: e.target.value as "" | VaultAspect,
                      }))
                    }
                    value={filter.aspect}
                  >
                    <option value="">{t("全部画幅")}</option>
                    <option value="landscape">{t("横屏")}</option>
                    <option value="portrait">{t("竖屏")}</option>
                    <option value="square">{t("方形")}</option>
                  </select>
                  <select
                    className="border-divider bg-background rounded border px-1.5 py-0.5 text-[10px] outline-none"
                    onChange={(e) =>
                      setFilter((prev) => ({
                        ...prev,
                        duration: e.target.value as "" | "short" | "medium" | "long",
                      }))
                    }
                    value={filter.duration}
                  >
                    <option value="">{t("全部时长")}</option>
                    <option value="short">{t("≤5s")}</option>
                    <option value="medium">{t("5–30s")}</option>
                    <option value="long">{t("30s+")}</option>
                  </select>

                  <div className="flex items-center gap-1 px-0.5">
                    {COLOR_BUCKETS.map((c) => {
                      const active = filter.color === c.id;
                      return (
                        <button
                          className="h-3.5 w-3.5 rounded-full border transition-transform hover:scale-110"
                          key={c.id}
                          onClick={() =>
                            setFilter((prev) => ({
                              ...prev,
                              color:
                                prev.color === c.id
                                  ? ""
                                  : (c.id as VaultColorBucket),
                            }))
                          }
                          style={{
                            backgroundColor: c.hex,
                            borderColor: active ? "var(--text-primary)" : "rgba(0,0,0,0.2)",
                            transform: active ? "scale(1.2)" : undefined,
                          }}
                          title={t(`color.${c.id}`)}
                          type="button"
                        />
                      );
                    })}
                  </div>

                  <button
                    className="rounded-full border px-2 py-0.5"
                    onClick={() =>
                      setFilter((prev) => ({ ...prev, highFpsOnly: !prev.highFpsOnly }))
                    }
                    style={{
                      borderColor: filter.highFpsOnly ? "#059669" : "var(--divider)",
                      backgroundColor: filter.highFpsOnly ? "rgba(16,185,129,0.14)" : "var(--background)",
                      color: filter.highFpsOnly ? "#059669" : "var(--text-secondary)",
                      fontWeight: filter.highFpsOnly ? 600 : 400,
                    }}
                    type="button"
                  >
                    {t("60fps+")}
                  </button>
                  <button
                    className="rounded-full border px-2 py-0.5"
                    onClick={() =>
                      setFilter((prev) => ({ ...prev, starredOnly: !prev.starredOnly }))
                    }
                    style={{
                      borderColor: filter.starredOnly ? "#d97706" : "var(--divider)",
                      backgroundColor: filter.starredOnly ? "rgba(245,158,11,0.14)" : "var(--background)",
                      color: filter.starredOnly ? "#d97706" : "var(--text-secondary)",
                      fontWeight: filter.starredOnly ? 600 : 400,
                    }}
                    type="button"
                  >
                    {t("仅星标")}
                  </button>
                  <button
                    className={`rounded-full border px-2 py-0.5 ${
                      filter.untaggedOnly
                        ? "border-primary bg-primary/15 text-primary font-medium"
                        : "border-divider bg-background text-text-secondary"
                    }`}
                    onClick={() =>
                      setFilter((prev) => ({ ...prev, untaggedOnly: !prev.untaggedOnly }))
                    }
                    type="button"
                  >
                    {t("未打标")}
                  </button>
                  {hasActiveFilters ? (
                    <button
                      className="text-text-tertiary hover:text-text-primary ml-auto underline"
                      onClick={() => {
                        setRelatedTargetId(null);
                        setFilter({ ...EMPTY_VAULT_FILTER, folderId: filter.folderId });
                      }}
                      type="button"
                    >
                      {t("重置筛选")}
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Related mode banner */}
              {relatedTarget ? (
                <div className="border-primary/35 bg-primary/10 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px]">
                  <span className="truncate font-medium">
                    {t("正在按「{name}」查找相关素材", { name: relatedTarget.fileName })}
                  </span>
                  <button
                    className="text-primary shrink-0 underline"
                    onClick={() => setRelatedTargetId(null)}
                    type="button"
                  >
                    {t("退出相关推荐")}
                  </button>
                </div>
              ) : null}

              {/* Batch bar */}
              {selectedIds.size > 0 ? (
                <div className="border-divider bg-surface-elevated space-y-2 rounded-lg border p-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">
                      {t("已选 {n} 项", { n: selectedIds.size })}
                    </span>
                    <Button
                      onClick={() => setShowBatchTagBar((v) => !v)}
                      size="compact"
                      variant="secondary"
                    >
                      {t("批量打标")}
                    </Button>
                    <Button
                      onClick={() => void handleBatchImport()}
                      size="compact"
                      variant="secondary"
                    >
                      {t("批量导入")}
                    </Button>
                    <Button
                      onClick={() =>
                        void sendItemsToAgent(
                          items.filter((i) => selectedIds.has(i.id)),
                          "use",
                        )
                      }
                      size="compact"
                      variant="default"
                    >
                      {t("✦ 发给 Agent")}
                    </Button>
                    <button
                      className="text-text-tertiary hover:text-text-primary ml-auto"
                      onClick={() => {
                        setSelectedIds(new Set());
                        setShowBatchTagBar(false);
                      }}
                      type="button"
                    >
                      {t("清空选择")}
                    </button>
                  </div>
                  {showBatchTagBar ? (
                    <div className="flex items-center gap-1.5">
                      <select
                        className="border-divider bg-background rounded border px-1.5 py-1 text-[11px] outline-none"
                        onChange={(e) => setBatchFacet(e.target.value as VaultTagFacet)}
                        value={batchFacet}
                      >
                        {FACET_KEYS.map((f) => (
                          <option key={f} value={f}>
                            {t(`facet.${f}`)}
                          </option>
                        ))}
                      </select>
                      <input
                        className="border-divider bg-background min-w-0 flex-1 rounded border px-2 py-1 text-xs outline-none"
                        onChange={(e) => setBatchValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleBatchApplyTag();
                        }}
                        placeholder={t(`facetPlaceholder.${batchFacet}`)}
                        type="text"
                        value={batchValue}
                      />
                      <Button
                        disabled={!batchValue.trim()}
                        onClick={() => void handleBatchApplyTag()}
                        size="compact"
                        variant="default"
                      >
                        {t("应用到所选")}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Cards grid */}
              {visibleItems.length === 0 ? (
                <div className="border-divider bg-surface-overlay text-text-tertiary rounded-xl border py-10 text-center text-xs">
                  {t("没有找到匹配的素材")}
                </div>
              ) : (
                <div
                  className="grid gap-2.5"
                  style={{
                    gridTemplateColumns: "repeat(auto-fill, minmax(176px, 1fr))",
                  }}
                >
                  {visibleItems.map(({ item, reasons }) => {
                    const checked = selectedIds.has(item.id);
                    const assetId = importedMap[item.id];
                    const busy = importingIds.has(item.id);
                    const thumbs = thumbsByFp[item.fingerprint] ?? [];
                    const pillList: { facet: VaultTagFacet; value: string }[] = [];
                    for (const f of FACET_KEYS) {
                      for (const v of item.facets[f]) {
                        pillList.push({ facet: f, value: v });
                        if (pillList.length >= 4) break;
                      }
                      if (pillList.length >= 4) break;
                    }
                    return (
                      <div
                        className={`border-divider bg-surface-overlay hover:border-divider-strong relative flex flex-col rounded-lg border transition-colors ${
                          checked ? "ring-primary border-primary ring-1" : ""
                        }`}
                        key={item.id}
                      >
                        <input
                          checked={checked}
                          className="absolute top-1.5 left-1.5 z-10 h-3.5 w-3.5 accent-indigo-600"
                          onChange={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(item.id)) next.delete(item.id);
                              else next.add(item.id);
                              return next;
                            })
                          }
                          onClick={(e) => e.stopPropagation()}
                          type="checkbox"
                        />
                        {item.rating > 0 ? (
                          <span className="pointer-events-none absolute top-1.5 right-1.5 z-10 rounded bg-black/60 px-1 text-[9px] text-amber-400">
                            ★{item.rating}
                          </span>
                        ) : null}

                        <FilmstripTile
                          item={item}
                          onClick={() => setActiveItemId(item.id)}
                          thumbs={thumbs}
                        />

                        <div className="flex flex-1 flex-col gap-1 p-2">
                          <div
                            className="cursor-pointer truncate text-[11px] font-medium"
                            onClick={() => setActiveItemId(item.id)}
                            title={item.fileName}
                          >
                            {item.fileName}
                          </div>

                          {item.missing ? (
                            <span className="w-fit rounded bg-red-500/15 px-1.5 py-0.5 text-[9px] text-red-600">
                              {t("原文件缺失")}
                            </span>
                          ) : null}

                          {reasons.length > 0 ? (
                            <div className="text-primary truncate text-[10px]">
                              {reasons.join(" · ")}
                            </div>
                          ) : pillList.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {pillList.map((p, idx) => (
                                <span
                                  className="rounded px-1 py-0.5 text-[9px] font-medium"
                                  key={`${p.facet}-${p.value}-${idx}`}
                                  style={{
                                    backgroundColor: FACET_STYLE[p.facet].bg,
                                    color: FACET_STYLE[p.facet].color,
                                  }}
                                >
                                  {p.value}
                                </span>
                              ))}
                            </div>
                          ) : null}

                          {item.note ? (
                            <div className="text-text-tertiary line-clamp-1 text-[10px]">
                              {item.note}
                            </div>
                          ) : null}

                          <div className="mt-auto flex items-center justify-between gap-1 pt-1">
                            <div className="flex items-center gap-1">
                              {assetId ? (
                                <DragToTimelineHandle assetId={assetId} compact />
                              ) : (
                                <button
                                  className="border-divider bg-background text-text-secondary hover:bg-surface-elevated hover:text-text-primary rounded border px-1.5 py-0.5 text-[10px] disabled:opacity-60"
                                  disabled={busy || item.missing}
                                  onClick={() => void handleImportOne(item.id)}
                                  type="button"
                                >
                                  {busy ? "…" : t("导入")}
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                className="text-text-tertiary hover:text-text-primary rounded px-1 py-0.5 text-[10px]"
                                onClick={() => setRelatedTargetId(item.id)}
                                type="button"
                              >
                                {t("找相关")}
                              </button>
                              <button
                                className="text-text-tertiary hover:text-text-primary rounded px-1 py-0.5 text-[10px]"
                                onClick={() => setActiveItemId(item.id)}
                                type="button"
                              >
                                {t("标签")}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Detail Drawer */}
        {activeItem ? (
          <VaultDetailDrawer
            allItems={items}
            importedAssetId={importedMap[activeItem.id]}
            importing={importingIds.has(activeItem.id)}
            item={activeItem}
            loadPreview={async (itemId) => {
              const res = await remote.localVault.getPreviewDataUrl({ itemId });
              return res.ok ? res.value : { dataUrl: null, reason: "error" };
            }}
            onClose={() => setActiveItemId(null)}
            onImport={() => handleImportOne(activeItem.id)}
            onSave={(patch) => handleSaveMeta(activeItem.id, patch)}
            onSelectRelated={(target) => setActiveItemId(target.id)}
            onSendToAgent={(mode) => void sendItemsToAgent([activeItem], mode)}
            renderDragHandle={(assetId) => <DragToTimelineHandle assetId={assetId} />}
            t={t}
            thumbs={thumbsByFp[activeItem.fingerprint] ?? []}
          />
        ) : null}

        {toast ? (
          <div
            className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 rounded-full px-3.5 py-1.5 text-[11px] text-white shadow-lg"
            style={{ backgroundColor: "rgba(15,23,42,0.92)", zIndex: 99980 }}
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
        id: "local-vault",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      LocalVaultPanel,
    ),
  );
}
