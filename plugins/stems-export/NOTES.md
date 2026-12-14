# stems-export 契约验证记录

## 重点观察项

1. **显式草稿 `model` 导出能力非常干净**：`ctx.export.video/audio` 允许传内存克隆并修改静音状态的 `MemoryProjectModel`，完全不碰当前编辑时间线、不污染 Undo 栈。
2. **`timeline.track.overlay` 对音频轨 vs 视频轨的区分**：`TimelineTrackOverlayProps` 只提供 `{ timelineId, trackId, width, height, frameToX, xToFrame }`，插件可以正常用 `trackId` 匹配 `audioTracks` 渲染「人声/BGM/音效」小徽章，但不改动左侧轨道头（track header）本身。
3. **导出进度同样依赖 Client 轮询**：Host 拿到 `ExportTask` 后，通过 `pollJobs()` 每秒轮询 `task.getState()` 回传进度。
