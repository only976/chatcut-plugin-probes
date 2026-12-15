# selects（素材选片台）

- **用户故事**：导入一批视频后用键盘快速过片：`I/O` 标入出点，`F` 精选，`X` 淘汰，`←/→` 切换，空格播放；底部缩略图胶卷条与状态统计；选完点击「创建粗剪」把所有精选采用区间按顺序生成新时间线。
- **能力范围**：`workspace.panels`, `fileActions.open`, `assets.import/readFrames`, `playback.Player`, `storageDomain`, `project.update`, `playback.editor`
- **说明**：标记自动保存到 `storageDomain`；预览使用克隆的独立草稿模型，不改动当前工程；创建粗剪为一次 `project.update` 事务，可 `Cmd+Z` 撤销。
