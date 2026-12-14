import "@chatcut/plugin/remote";
import type {
  LibraryProject,
  PluginClientContext,
  ProjectLibraryView,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useState, useSyncExternalStore } from "react";

export const inject = ["slots", "locale", "remote"];

type BindingSummary = {
  folderPath: string;
  active: boolean;
  importedCount: number;
  lastEvent?: string;
};

export function apply(ctx: PluginClientContext) {
  const { locale, remote, slots } = ctx;
  if (!slots || !locale) return;

  locale.register("chatcut.watchtower", {
    en: {
      标题: "Watchtower",
      副标题: "Bind a local directory and auto-import newly added media into the project.",
      仅看同步项目: "Watchtower only",
      已同步: "Auto-sync",
      已暂停: "Sync paused",
      开启同步: "Resume sync",
      暂停同步: "Pause sync",
      选择目录: "Choose folder",
      立即扫描: "Scan now",
      解除绑定: "Unbind",
      未绑定: "No local folder bound for this project yet.",
    },
    zh: {
      标题: "素材目录同步",
      副标题: "绑定本机文件夹后，新增音视频/图片会自动导入项目素材库（Client 每 3 秒轮询 Host 状态）。",
      仅看同步项目: "只看开启自动同步",
      已同步: "自动同步中",
      已暂停: "同步已暂停",
      开启同步: "开启同步",
      暂停同步: "暂停同步",
      选择目录: "选择本地目录",
      立即扫描: "立即扫描导入",
      解除绑定: "解除绑定",
      未绑定: "当前项目尚未绑定本地监听目录。",
    },
  });
  const t = locale.bind("chatcut.watchtower");

  const listeners = new Set<() => void>();
  let allBindings: Record<string, BindingSummary> = {};
  const subscribeAll = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  const emitAll = () => {
    for (const fn of listeners) fn();
  };

  async function refreshAll() {
    const res = await remote.watchtower.listAll();
    if (res.ok) {
      allBindings = res.value.bindings;
      emitAll();
    }
  }

  void refreshAll();

  function ProjectFilterButton({ view }: { view: ProjectLibraryView }) {
    const map = useSyncExternalStore(subscribeAll, () => allBindings);
    const [onlySynced, setOnlySynced] = useState(false);

    useEffect(() => {
      if (!onlySynced) return;
      return view.setFilter(({ id }) => Boolean(map[id]?.active));
    }, [onlySynced, map, view]);

    return (
      <Button
        onClick={() => {
          void refreshAll();
          setOnlySynced((v) => !v);
        }}
        size="compact"
        variant={onlySynced ? "secondary" : "outline"}
      >
        {t("仅看同步项目")}
      </Button>
    );
  }

  function ProjectSyncBadge({ project }: { project: LibraryProject }) {
    const map = useSyncExternalStore(subscribeAll, () => allBindings);
    const info = map[project.id];
    if (!info) return null;
    return (
      <span className="bg-surface-overlay border-divider-strong text-text-secondary rounded-control border px-1.5 py-0.5 text-[11px]">
        {info.active ? `${t("已同步")} (${info.importedCount})` : t("已暂停")}
      </span>
    );
  }

  function ProjectSyncAction({ project }: { project: LibraryProject }) {
    const map = useSyncExternalStore(subscribeAll, () => allBindings);
    const info = map[project.id];
    if (!info) return null;
    return (
      <Button
        onClick={(e) => {
          e.stopPropagation();
          void remote.watchtower
            .toggleActive({ projectId: project.id, active: !info.active })
            .then(() => refreshAll());
        }}
        size="compact"
        variant="ghost"
      >
        {info.active ? t("暂停同步") : t("开启同步")}
      </Button>
    );
  }

  slots.inject("projects.toolbar.actions", () =>
    slots.register(
      { id: "watchtower-filter", name: "projects.toolbar.actions" },
      ProjectFilterButton,
    ),
  );
  slots.inject("projects.item.badges", () =>
    slots.register(
      { id: "watchtower-badge", name: "projects.item.badges" },
      ProjectSyncBadge,
    ),
  );
  slots.inject("projects.item.actions", () =>
    slots.register(
      { id: "watchtower-toggle", name: "projects.item.actions" },
      ProjectSyncAction,
    ),
  );

  ctx.inject(["project", "fileActions"], (editor) => {
    function WatchtowerPanel() {
      useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
      const snap = useSyncExternalStore(
        editor.project.subscribe,
        editor.project.getSnapshot,
      );
      const [binding, setBinding] = useState<{
        folderPath: string;
        active: boolean;
        importedFiles: string[];
        lastEvent?: string;
      } | null>(null);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState<string | null>(null);

      async function loadProjectBinding() {
        const res = await remote.watchtower.getProject({
          projectId: snap.projectId,
        });
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        setBinding(res.value.binding);
        void refreshAll();
      }

      useEffect(() => {
        void loadProjectBinding();
        const id = setInterval(() => {
          void loadProjectBinding();
        }, 3000);
        return () => clearInterval(id);
      }, [snap.projectId]);

      async function pickAndBind() {
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
          const folderPath = await editor.fileActions.openDirectory();
          if (!folderPath) return;
          const res = await remote.watchtower.bindFolder({
            projectId: snap.projectId,
            folderPath,
          });
          if (!res.ok) throw res.error;
          setBinding(res.value.binding);
          void refreshAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      }

      async function scanNow() {
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
          const res = await remote.watchtower.scanNow({
            projectId: snap.projectId,
          });
          if (!res.ok) throw res.error;
          await loadProjectBinding();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      }

      return (
        <div className="bg-background text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
          <div className="space-y-1">
            <h2 className="text-ui-body font-medium">{t("标题")}</h2>
            <p className="text-text-secondary text-ui-caption">
              {t("副标题")}
            </p>
          </div>

          <div className="border-divider bg-surface-overlay flex flex-wrap items-center gap-2 rounded-lg border p-2.5">
            <Button
              disabled={busy}
              onClick={() => void pickAndBind()}
              size="compact"
            >
              {t("选择目录")}
            </Button>
            {binding && (
              <>
                <Button
                  disabled={busy}
                  onClick={() => void scanNow()}
                  size="compact"
                  variant="secondary"
                >
                  {t("立即扫描")}
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void remote.watchtower
                      .toggleActive({
                        projectId: snap.projectId,
                        active: !binding.active,
                      })
                      .then(() => loadProjectBinding())
                  }
                  size="compact"
                  variant="outline"
                >
                  {binding.active ? t("暂停同步") : t("开启同步")}
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void remote.watchtower
                      .unbind({ projectId: snap.projectId })
                      .then(() => loadProjectBinding())
                  }
                  size="compact"
                  variant="ghost"
                >
                  {t("解除绑定")}
                </Button>
              </>
            )}
          </div>

          {error && (
            <div className="border-destructive/40 bg-destructive/10 text-destructive text-ui-caption rounded-md border p-2">
              {error}
            </div>
          )}

          {!binding ? (
            <div className="text-text-tertiary text-ui-label py-8 text-center">
              {t("未绑定")}
            </div>
          ) : (
            <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-3 text-xs">
              <div className="text-text-secondary break-all">
                监听目录：<span className="text-text-primary">{binding.folderPath}</span>
              </div>
              <div className="text-text-secondary">
                状态：{binding.active ? t("已同步") : t("已暂停")} · 已导入{" "}
                {binding.importedFiles.length} 个文件
              </div>
              {binding.lastEvent && (
                <div className="text-text-tertiary">{binding.lastEvent}</div>
              )}
              {binding.importedFiles.length > 0 && (
                <div className="border-divider max-h-48 space-y-1 overflow-y-auto border-t pt-2">
                  {[...binding.importedFiles]
                    .reverse()
                    .slice(0, 30)
                    .map((file) => (
                      <div className="text-text-secondary truncate" key={file}>
                        • {file}
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    slots.inject("workspace.panels", () =>
      slots.register(
        {
          id: "watchtower",
          label: () => t("标题"),
          name: "workspace.panels",
        },
        WatchtowerPanel,
      ),
    );
  });
}
