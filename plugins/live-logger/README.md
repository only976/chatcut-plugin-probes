# live-logger（场记事件标记台）

- **用户故事**：播放长素材时按数字热键（默认 1 好镜头 / 2 高光 / 3 待复盘 / 4 问题）记录当前帧事件；事件列表点击跳转，标签名/颜色/热键可编辑并持久化，支持导出 CSV 场记单。
- **能力范围**：`workspace.panels`, `playback.editor`, `storageDomain`, `fileActions.save`
- **说明**：面板打开期间监听数字键与空格；标签与事件按项目/时间线保存到 `storageDomain`。
