# live-logger（场记事件标记台）

- **用户故事**：播放长素材时按数字热键（默认 1 好镜头 / 2 高光 / 3 待复盘 / 4 问题）记录当前帧事件；点击事件跳回并给它补备注（`N` 快捷键聚焦备注框，Enter 保存）；事件自动同步为原生时间线标记并在标尺显示彩色编号；标签名/颜色/热键可编辑并持久化，支持导出带备注列的 CSV 场记单。
- **能力范围**：`workspace.panels`, `timeline.ruler.overlay`, `playback.editor`, `storageDomain`, `project.update`（同步原生 marker）, `fileActions.save`
- **说明**：面板打开期间监听数字键与空格；标签与事件按项目/时间线保存到 `storageDomain`。
