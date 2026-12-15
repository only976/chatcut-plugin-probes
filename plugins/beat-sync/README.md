# beat-sync（节拍卡点工作台）

- **市场参照**：Mamoworld BeatEdit 2（aescripts $99.99 / Editing Essentials 套装）
- **用户故事**：我是短视频剪辑师，选好 BGM 后想在时间线标尺上看到拍点，并把选中的镜头/音频片段起点或终点一键吸附到最近的拍点，试听不满意可以一次 Cmd+Z 撤销。
- **涉及能力范围**：
  - **UI Slots**：`workspace.panels`、`timeline.ruler.overlay`
  - **Client 服务**：`project`（只读）、`selection`、`playback.editor`、`locale`、`remote`
  - **Host 服务**：`project.read` / `project.update`、`assets.readAudio`（PCM 节拍分析）、`typert`
- **和 AI 主能力的边界**：原生的 `detect_beats` 等工具负责“能检测到拍点”；本插件做的是人类可控的**可视化打点 + 偏移上限 + 逐拍跳转 + 事务式对齐**，并可作为 Agent 工具的 UI 前哨（后续可暴露 `scanBeats` / `alignItems` 给 `ctx.tools`）。
