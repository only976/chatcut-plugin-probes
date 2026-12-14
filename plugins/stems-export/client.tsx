import "@chatcut/plugin/remote";
import type {
  PluginClientContext,
  TimelineTrackOverlayProps,
} from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { useEffect, useState, useSyncExternalStore } from "react";

export const inject = ["project", "slots", "fileActions", "locale", "remote"];

type TrackRole = "voice" | "bgm" | "sfx" | "other";
type StemPreset = "full-video" | "voice-only-wav" | "bgm-only-wav";

type ExportJobView = {
  id: string;
  label: string;
  outputPath: string;
  status: string;
  progress?: number;
  terminal: boolean;
  error?: string;
};

const ROLE_LABELS: Record<TrackRole, { zh: string; color: string }> = {
  voice: { zh: "人声", color: "#3b82f6" },
  bgm: { zh: "BGM", color: "#a855f7" },
  sfx: { zh: "音效", color: "#10b981" },
  other: { zh: "未标记", color: "#64748b" },
};

export function apply(ctx: PluginClientContext) {
  const { fileActions, locale, project, remote, slots } = ctx;
  if (!project || !slots || !fileActions || !locale) return;

  locale.register("chatcut.stems-export", {
    en: {
      标题: "Stems Batch Export",
      副标题: "Tag audio track roles and queue multiple stems exports without editing the live timeline.",
      选择目录: "Output folder",
      开始导出: "Start batch export",
      无音轨: "No audio tracks on the active timeline.",
    },
    zh: {
      标题: "分轨批量导出",
      副标题: "给音轨标好「人声 / BGM / 音效」角色，不改动原时间线直接按内存草稿排队导出多个版本。",
      选择目录: "选择导出目录",
      开始导出: "开始批量导出",
      无音轨: "当前时间线还没有音轨。",
    },
  });
  const t = locale.bind("chatcut.stems-export");

  const listeners = new Set<() => void>();
  let roleMap: Record<string, TrackRole> = {};
  let activeTimelineId: string | null = null;
  const subscribeRoles = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  const setRolesState = (
    timelineId: string,
    roles: Record<string, TrackRole>,
  ) => {
    activeTimelineId = timelineId;
    roleMap = roles;
    for (const fn of listeners) fn();
  };

  function TrackRoleOverlay(props: TimelineTrackOverlayProps) {
    const roles = useSyncExternalStore(subscribeRoles, () => roleMap);
    if (activeTimelineId && activeTimelineId !== props.timelineId) return null;
    const role = roles[props.trackId];
    if (!role || role === "other") return null;
    const meta = ROLE_LABELS[role];
    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          display: "flex",
          alignItems: "flex-start",
          padding: 4,
        }}
      >
        <span
          style={{
            padding: "1px 6px",
            borderRadius: 4,
            backgroundColor: meta.color,
            color: "#ffffff",
            fontSize: 10,
            fontWeight: 600,
            lineHeight: "14px",
            opacity: 0.9,
          }}
        >
          {meta.zh}
        </span>
      </div>
    );
  }

  function StemsExportPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    );
    const roles = useSyncExternalStore(subscribeRoles, () => roleMap);
    const [outputDir, setOutputDir] = useState("");
    const [presets, setPresets] = useState<StemPreset[]>([
      "full-video",
      "voice-only-wav",
      "bgm-only-wav",
    ]);
    const [jobs, setJobs] = useState<ExportJobView[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const timelineId = snap.state.timelineId;
    const timeline = snap.timelines[timelineId];
    const audioTracks = timeline?.audioTracks ?? [];

    useEffect(() => {
      void remote.stemsExport.getRoles({ timelineId }).then((res) => {
        if (res.ok) setRolesState(timelineId, res.value.roles);
      });
    }, [timelineId]);

    useEffect(() => {
      if (!jobs.some((j) => !j.terminal)) return;
      const id = setInterval(() => {
        void remote.stemsExport.pollJobs().then((res) => {
          if (res.ok) setJobs(res.value.jobs);
        });
      }, 1000);
      return () => clearInterval(id);
    }, [jobs]);

    async function handleRoleChange(trackId: string, role: TrackRole) {
      setError(null);
      const res = await remote.stemsExport.setRole({
        timelineId,
        trackId,
        role,
      });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setRolesState(timelineId, res.value.roles);
    }

    function togglePreset(preset: StemPreset) {
      setPresets((prev) =>
        prev.includes(preset)
          ? prev.filter((p) => p !== preset)
          : [...prev, preset],
      );
    }

    async function pickDir() {
      const dir = await fileActions!.openDirectory();
      if (dir) setOutputDir(dir);
    }

    async function runBatch() {
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        const res = await remote.stemsExport.startBatch({
          timelineId,
          presets,
          outputDir,
        });
        if (!res.ok) throw res.error;
        const polled = await remote.stemsExport.pollJobs();
        if (polled.ok) setJobs(polled.value.jobs);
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
          <p className="text-text-secondary text-ui-caption">{t("副标题")}</p>
        </div>

        <div className="border-divider bg-surface-overlay space-y-2 rounded-lg border p-2.5 text-xs">
          <div className="text-text-secondary font-medium">音轨角色标记</div>
          {audioTracks.length === 0 ? (
            <div className="text-text-tertiary py-2">{t("无音轨")}</div>
          ) : (
            <div className="space-y-1.5">
              {audioTracks.map((track, idx) => (
                <div
                  className="flex items-center justify-between gap-2"
                  key={track.id}
                >
                  <span className="truncate">
                    {track.name || `Audio ${idx + 1}`} ({track.items.length})
                  </span>
                  <select
                    className="border-divider-strong bg-background text-text-primary rounded-control h-7 border px-2"
                    onChange={(e) =>
                      void handleRoleChange(
                        track.id,
                        e.target.value as TrackRole,
                      )
                    }
                    value={roles[track.id] ?? "other"}
                  >
                    <option value="other">未标记</option>
                    <option value="voice">人声 (Voice)</option>
                    <option value="bgm">背景音乐 (BGM)</option>
                    <option value="sfx">音效 (SFX)</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-divider bg-surface-overlay space-y-2.5 rounded-lg border p-2.5 text-xs">
          <div className="text-text-secondary font-medium">导出版本与路径</div>
          <div className="space-y-1">
            {(
              [
                ["full-video", "完整成片 (MP4)"],
                ["voice-only-wav", "纯人声分轨 (WAV)"],
                ["bgm-only-wav", "纯 BGM+音效分轨 (WAV)"],
              ] as const
            ).map(([key, label]) => (
              <label className="flex items-center gap-2" key={key}>
                <input
                  checked={presets.includes(key)}
                  onChange={() => togglePreset(key)}
                  type="checkbox"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Button onClick={() => void pickDir()} size="compact" variant="outline">
              {t("选择目录")}
            </Button>
            <span className="text-text-secondary truncate">
              {outputDir || "尚未选择目录"}
            </span>
          </div>

          <Button
            disabled={busy || !outputDir || presets.length === 0}
            onClick={() => void runBatch()}
            size="compact"
          >
            {busy ? "提交中…" : t("开始导出")}
          </Button>
        </div>

        {error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive text-ui-caption rounded-md border p-2">
            {error}
          </div>
        )}

        {jobs.length > 0 && (
          <div className="space-y-2 text-xs">
            {jobs.map((job) => (
              <div
                className="border-divider bg-surface-overlay space-y-1 rounded-lg border p-2.5"
                key={job.id}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{job.label}</span>
                  <span className="text-text-secondary tabular-nums">
                    {job.status}
                    {typeof job.progress === "number"
                      ? ` ${Math.round(job.progress * 100)}%`
                      : ""}
                  </span>
                </div>
                <div className="text-text-tertiary truncate">
                  {job.outputPath}
                </div>
                {job.error && (
                  <div className="text-destructive">{job.error}</div>
                )}
                {!job.terminal && (
                  <Button
                    onClick={() =>
                      void remote.stemsExport
                        .cancelJob({ id: job.id })
                        .then(() => remote.stemsExport.pollJobs())
                        .then((r) => {
                          if (r.ok) setJobs(r.value.jobs);
                        })
                    }
                    size="compact"
                    variant="ghost"
                  >
                    取消
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  slots.inject("workspace.panels", () =>
    slots.register(
      {
        id: "stems-export",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      StemsExportPanel,
    ),
  );

  slots.inject("timeline.track.overlay", () =>
    slots.register(
      {
        id: "stems-export-track",
        name: "timeline.track.overlay",
      },
      TrackRoleOverlay,
    ),
  );
}
