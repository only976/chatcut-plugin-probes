import "@chatcut/plugin/remote";
import type { PlayerController, PluginClientContext } from "@chatcut/plugin";
import { Button } from "@chatcut/ui/button";
import { Input } from "@chatcut/ui/input";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export const inject = [
  "project",
  "slots",
  "playback",
  "fileActions",
  "locale",
  "remote",
];

type GenJobView = {
  id: string;
  status: string;
  progress?: number;
  assetIds: string[];
  error?: string;
};

type ExportResultView = {
  jobId: string;
  label: string;
  status: string;
  progress?: number;
  terminal: boolean;
  outputPath?: string;
  error?: string;
};

export function apply(ctx: PluginClientContext) {
  const { fileActions, locale, playback, project, remote, slots } = ctx;
  if (!project || !slots || !playback || !fileActions || !locale) return;

  const zh = {
    标题: "AI 封面与交付台",
    副标题:
      "验证 ctx.generation (图/乐)、assets.import(url)、export.check/image/subtitles/project 与独立 <Player /> 预览。",
    打开独立预览: "开启独立 Player 预览",
    关闭独立预览: "收起独立 Player",
    生成封面: "生成 AI 封面 (16:9)",
    生成配乐: "生成 AI 配乐 (120s)",
    导入链接: "抓取 URL 入库",
    选择目录: "选择导出目录",
    导出预检: "预检权限",
    导出静帧: "导出当前帧 PNG",
    导出字幕: "导出 SRT 字幕",
    导出工程: "导出工程文件",
  };
  locale.register("chatcut.delivery-kit", { en: zh, zh });
  const t = locale.bind("chatcut.delivery-kit");

  const Player = playback.Player;

  function DeliveryKitPanel() {
    useSyncExternalStore(locale!.subscribe, locale!.getSnapshot);
    const snap = useSyncExternalStore(
      project!.subscribe,
      project!.getSnapshot,
    );
    const editorPlay = useSyncExternalStore(
      playback!.editor.subscribe,
      playback!.editor.getSnapshot,
    );

    const playerRef = useRef<PlayerController | null>(null);
    const [showPlayer, setShowPlayer] = useState(false);

    const [coverPrompt, setCoverPrompt] = useState(
      "极简科技感播客视频封面，暖橙与深灰对比，留白大字区域",
    );
    const [musicPrompt, setMusicPrompt] = useState(
      "轻松温暖的钢琴与原声吉他背景纯音乐，适合对话视频衬底",
    );
    const [genTaskId, setGenTaskId] = useState<string | null>(null);
    const [genKind, setGenKind] = useState<"cover" | "music" | null>(null);
    const [genTerminal, setGenTerminal] = useState(true);
    const [genJobs, setGenJobs] = useState<GenJobView[]>([]);
    const [genBusy, setGenBusy] = useState(false);
    const [coverPreview, setCoverPreview] = useState<{
      assetId: string;
      base64Png: string;
    } | null>(null);
    const [coverNotice, setCoverNotice] = useState<string | null>(null);

    const [urlInput, setUrlInput] = useState("");
    const [urlBusy, setUrlBusy] = useState(false);
    const [urlImportedId, setUrlImportedId] = useState<string | null>(null);

    const [outputDir, setOutputDir] = useState("");
    const [projectFormat, setProjectFormat] = useState<
      "jianying" | "capcut" | "premiere" | "resolve" | "finalCut"
    >("jianying");
    const [preflightInfo, setPreflightInfo] = useState<string | null>(null);
    const [deliverable, setDeliverable] = useState<ExportResultView | null>(
      null,
    );
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
      if (!genTaskId || genTerminal) return;
      const timer = setInterval(() => {
        void remote.deliveryKit.pollGeneration({ taskId: genTaskId }).then(
          (res) => {
            if (!res.ok) return;
            setGenJobs(res.value.jobs);
            setGenTerminal(res.value.terminal);
          },
        );
      }, 1500);
      return () => clearInterval(timer);
    }, [genTaskId, genTerminal]);

    useEffect(() => {
      if (!deliverable || deliverable.terminal) return;
      const timer = setInterval(() => {
        void remote.deliveryKit
          .pollDeliverable({ jobId: deliverable.jobId })
          .then((res) => {
            if (!res.ok) return;
            setDeliverable((prev) =>
              prev ? { ...prev, ...res.value } : prev,
            );
          });
      }, 1000);
      return () => clearInterval(timer);
    }, [deliverable]);

    useEffect(() => {
      if (genKind !== "cover" || !genTerminal) return;
      const assetId = genJobs.find((j) => j.assetIds.length > 0)?.assetIds[0];
      if (!assetId || coverPreview?.assetId === assetId) return;
      void remote.deliveryKit.previewAsset({ assetId }).then((res) => {
        if (res.ok) setCoverPreview({ assetId, base64Png: res.value.base64Png });
      });
    }, [coverPreview?.assetId, genJobs, genKind, genTerminal]);

    async function handleGenerate(kind: "cover" | "music") {
      setGenBusy(true);
      setError(null);
      setCoverNotice(null);
      try {
        const res =
          kind === "cover"
            ? await remote.deliveryKit.generateCover({
                prompt: coverPrompt,
                aspectRatio: "16:9",
              })
            : await remote.deliveryKit.generateMusic({
                prompt: musicPrompt,
                durationSeconds: 120,
              });
        if (!res.ok) throw res.error;
        setGenKind(kind);
        setGenTaskId(res.value.taskId);
        setGenJobs(res.value.jobs);
        setGenTerminal(res.value.terminal);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setGenBusy(false);
      }
    }

    async function handleInsertCover(assetId: string, startFrame: number) {
      setError(null);
      setCoverNotice(null);
      try {
        const res = await remote.deliveryKit.insertCoverToTimeline({
          timelineId: snap.state.timelineId,
          assetId,
          startFrame,
        });
        if (!res.ok) throw res.error;
        setCoverNotice(
          `已将 AI 封面插入时间线 @${res.value.startFrame}f（时长 ${res.value.durationFrames} 帧）`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }

    async function handleImportUrl() {
      if (!urlInput.trim()) return;
      setUrlBusy(true);
      setError(null);
      setUrlImportedId(null);
      try {
        const res = await remote.deliveryKit.importFromUrl({
          url: urlInput.trim(),
        });
        if (!res.ok) throw res.error;
        setUrlImportedId(res.value.assetId);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setUrlBusy(false);
      }
    }

    async function handlePickDir() {
      const picked = await fileActions!.openDirectory();
      if (picked) {
        setOutputDir(picked);
      }
    }

    async function handlePreflight(
      kind: "video" | "image" | "subtitles" | "project",
    ) {
      setError(null);
      try {
        const res = await remote.deliveryKit.preflightExport({
          timelineId: snap.state.timelineId,
          kind,
          projectFormat,
          frame: editorPlay.frame,
        });
        if (!res.ok) throw res.error;
        const { status, requiredFeatures, blockers } = res.value;
        setPreflightInfo(
          status === "allowed"
            ? `预检通过 (${kind})，所需权益：${requiredFeatures.join(", ") || "无"}`
            : `预检状态=${status}：${blockers.map((b) => b.message).join("; ")}`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }

    async function handleExport(
      kind: "image" | "subtitles" | "project",
      label: string,
    ) {
      setError(null);
      try {
        let dir = outputDir;
        if (!dir) {
          const picked = await fileActions!.openDirectory();
          if (!picked) return;
          dir = picked;
          setOutputDir(dir);
        }
        const res = await remote.deliveryKit.startDeliverable({
          timelineId: snap.state.timelineId,
          kind,
          outputDir: dir,
          frame: editorPlay.frame,
          subtitleFormat: "srt",
          projectFormat,
        });
        if (!res.ok) throw res.error;
        setDeliverable({
          jobId: res.value.jobId,
          label,
          status: res.value.status,
          progress: res.value.progress,
          terminal: res.value.terminal,
          outputPath: res.value.outputPath,
          error: res.value.error,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }

    return (
      <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
        <div>
          <div className="text-sm font-medium">{t("标题")}</div>
          <div className="text-muted-foreground mt-0.5 text-[11px]">
            {t("副标题")}
          </div>
        </div>

        {error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive rounded border px-2 py-1.5 text-[11px]">
            {error}
          </div>
        )}

        <div className="border-border flex flex-col gap-2 rounded border p-2.5">
          <div className="flex items-center justify-between">
            <span className="font-medium">独立播放器组件（&lt;Player /&gt;）</span>
            <Button
              onClick={() => setShowPlayer((v) => !v)}
              size="compact"
              variant="outline"
            >
              {showPlayer ? t("关闭独立预览") : t("打开独立预览")}
            </Button>
          </div>
          {showPlayer && (() => {
            const tl = snap.timelines[snap.state.timelineId];
            const compW = tl?.compositionWidth || 1920;
            const compH = tl?.compositionHeight || 1080;
            return (
              <>
                <div className="flex w-full justify-center overflow-hidden rounded bg-black">
                  <div
                    className="h-full max-w-full"
                    style={{
                      aspectRatio: `${compW} / ${compH}`,
                      maxHeight: 240,
                      width: compW >= compH ? "100%" : "auto",
                      height: compW < compH ? 240 : "auto",
                    }}
                  >
                    <Player
                      ref={playerRef}
                      className="h-full w-full"
                      model={snap}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>
                    画幅 {compW}×{compH}（已按原比例自适应）
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    onClick={() => void playerRef.current?.play()}
                    size="compact"
                    variant="outline"
                  >
                    播放
                  </Button>
                  <Button
                    onClick={() => void playerRef.current?.pause()}
                    size="compact"
                    variant="outline"
                  >
                    暂停
                  </Button>
                  <Button
                    onClick={() => void playerRef.current?.seek(editorPlay.frame)}
                    size="compact"
                    variant="outline"
                  >
                    同步到播放头 ({editorPlay.frame}f)
                  </Button>
                </div>
              </>
            );
          })()}
        </div>

        <div className="border-border flex flex-col gap-2 rounded border p-2.5">
          <div className="font-medium">AI 生成素材（ctx.generation）</div>
          <Input
            onChange={(e) => setCoverPrompt(e.target.value)}
            placeholder="封面描述..."
            value={coverPrompt}
          />
          <Input
            onChange={(e) => setMusicPrompt(e.target.value)}
            placeholder="配乐风格..."
            value={musicPrompt}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={genBusy}
              onClick={() => handleGenerate("cover")}
              size="sm"
              variant="outline"
            >
              {t("生成封面")}
            </Button>
            <Button
              disabled={genBusy}
              onClick={() => handleGenerate("music")}
              size="sm"
              variant="outline"
            >
              {t("生成配乐")}
            </Button>
          </div>
          {genJobs.length > 0 && (
            <div className="flex flex-col gap-1">
              {genJobs.map((job) => (
                <div
                  key={job.id}
                  className="border-border rounded border px-2 py-1 text-[11px]"
                >
                  <div>
                    状态：{job.status}
                    {typeof job.progress === "number"
                      ? ` (${Math.round(job.progress * 100)}%)`
                      : ""}
                  </div>
                  {job.assetIds.length > 0 && (
                    <div className="text-emerald-600">
                      已入库素材 ID：{job.assetIds.join(", ")}
                    </div>
                  )}
                  {job.error && (
                    <div className="text-destructive">{job.error}</div>
                  )}
                </div>
              ))}
            </div>
          )}
          {(() => {
            const projectImages = Object.values(snap.assets)
              .filter((a) => a.type === "image")
              .reverse();
            const activeCoverId =
              coverPreview?.assetId ?? projectImages[0]?.id ?? null;
            if (!activeCoverId) return null;
            return (
              <div className="border-border flex flex-col gap-2 rounded border p-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium">AI 封面预览与应用</span>
                  {coverPreview?.assetId !== activeCoverId && (
                    <Button
                      onClick={() =>
                        void remote.deliveryKit
                          .previewAsset({ assetId: activeCoverId })
                          .then((res) => {
                            if (res.ok) {
                              setCoverPreview({
                                assetId: activeCoverId,
                                base64Png: res.value.base64Png,
                              });
                            }
                          })
                      }
                      size="compact"
                      variant="ghost"
                    >
                      加载封面预览
                    </Button>
                  )}
                </div>
                {coverPreview?.assetId === activeCoverId && (
                  <img
                    alt="AI 生成封面"
                    className="max-h-36 w-full rounded bg-black object-contain"
                    src={`data:image/png;base64,${coverPreview.base64Png}`}
                  />
                )}
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    onClick={() => void handleInsertCover(activeCoverId, 0)}
                    size="compact"
                    variant="outline"
                  >
                    设为片头封面 (0f · 3s)
                  </Button>
                  <Button
                    onClick={() =>
                      void handleInsertCover(activeCoverId, editorPlay.frame)
                    }
                    size="compact"
                    variant="default"
                  >
                    插入播放头 ({editorPlay.frame}f)
                  </Button>
                </div>
                {coverNotice && (
                  <div className="text-[11px] text-emerald-600">
                    {coverNotice}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        <div className="border-border flex flex-col gap-2 rounded border p-2.5">
          <div className="font-medium">URL 素材抓取入库（assets.import）</div>
          <div className="flex gap-1.5">
            <Input
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="输入公开视频/音频/图片 URL..."
              value={urlInput}
            />
            <Button
              disabled={urlBusy || !urlInput.trim()}
              onClick={handleImportUrl}
              size="sm"
              variant="outline"
            >
              {urlBusy ? "抓取中..." : t("导入链接")}
            </Button>
          </div>
          {urlImportedId && (
            <div className="text-[11px] text-emerald-600">
              已入库素材 ID：{urlImportedId}
            </div>
          )}
        </div>

        <div className="border-border flex flex-col gap-2 rounded border p-2.5">
          <div className="font-medium">多平台交付与预检（ctx.export）</div>
          <div className="flex items-center gap-2">
            <Button onClick={handlePickDir} size="compact" variant="outline">
              {t("选择目录")}
            </Button>
            <span className="text-muted-foreground min-w-0 flex-1 truncate text-[11px]">
              {outputDir || "未选择导出目录"}
            </span>
          </div>
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground shrink-0">工程格式</span>
            <select
              className="border-border bg-background h-7 flex-1 rounded border px-2 text-xs"
              onChange={(e) =>
                setProjectFormat(
                  e.target.value as
                    | "jianying"
                    | "capcut"
                    | "premiere"
                    | "resolve"
                    | "finalCut",
                )
              }
              value={projectFormat}
            >
              <option value="jianying">剪映工程 (.jianying)</option>
              <option value="capcut">CapCut (.capcut)</option>
              <option value="premiere">Premiere XML (.xml)</option>
              <option value="resolve">DaVinci XML (.xml)</option>
              <option value="finalCut">Final Cut (.fcpxml)</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-1.5">
            <Button
              onClick={() => handlePreflight("project")}
              size="compact"
              variant="ghost"
            >
              {t("导出预检")}
            </Button>
            <Button
              onClick={() => handleExport("image", "当前帧 PNG")}
              size="compact"
              variant="outline"
            >
              {t("导出静帧")}
            </Button>
            <Button
              onClick={() => handleExport("subtitles", "SRT 字幕")}
              size="compact"
              variant="outline"
            >
              {t("导出字幕")}
            </Button>
            <Button
              onClick={() => handleExport("project", `工程 (${projectFormat})`)}
              size="compact"
              variant="default"
            >
              {t("导出工程")}
            </Button>
          </div>
          {preflightInfo && (
            <div className="text-muted-foreground text-[11px]">
              {preflightInfo}
            </div>
          )}
          {deliverable && (
            <div className="border-border rounded border px-2 py-1.5 text-[11px]">
              <div>
                {deliverable.label} · {deliverable.status}
                {typeof deliverable.progress === "number"
                  ? ` ${Math.round(deliverable.progress * 100)}%`
                  : ""}
              </div>
              {deliverable.outputPath && (
                <div className="text-muted-foreground truncate">
                  {deliverable.outputPath}
                </div>
              )}
              {deliverable.error && (
                <div className="text-destructive">{deliverable.error}</div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  ctx.slots.inject("workspace.panels", () =>
    ctx.slots.register(
      {
        id: "delivery-kit",
        label: () => t("标题"),
        name: "workspace.panels",
      },
      DeliveryKitPanel,
    ),
  );
}
