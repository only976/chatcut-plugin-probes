# stems-export（多版本分轨一键导出）

- **Pr 参照**：Stems Exporter / Mix Presets
- **难度**：低～中
- **用户故事**：一条片子剪完后，常需要同时导出「完整成片 MP4」「纯人声干声 WAV」「纯 BGM+音效分轨 WAV」。我想给音轨标上角色标签，选好输出目录一键排队导出，且不破坏当前编辑中的时间线状态。
- **涉及能力范围**：
  - **UI Slots**：`workspace.panels`、`timeline.track.overlay`
  - **Client 服务**：`project`（只读）、`ctx.fileActions`、`locale`、`remote`
  - **Host 服务**：`ctx.export`（显式内存草稿 `model`）、`storageDomain`、`typert`
