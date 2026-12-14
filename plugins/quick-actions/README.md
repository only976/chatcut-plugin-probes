# quick-actions（选中片段快捷工具箱 & 右键宏）

- **Pr 参照**：Excalibur / Quick Menu
- **难度**：低～中
- **用户故事**：我是高频剪辑师，经常需要对选中的一批片段重复执行静音、重置淡变、压低音量 -12dB 当背景音或对齐到播放头等动作，希望在**右键菜单**、**时间线工具栏**、**顶栏**或按一个**快捷键**就能直接触发。
- **涉及能力范围**：
  - **UI Slots**：`editor.header.actions`、`timeline.toolbar.actions`、`contextMenu.icon`、`workspace.panels`
  - **Client 服务**：`ctx.contextMenus`、`ctx.selection`、`ctx.shortcuts`、`project`、`playback.editor`、`remote`
  - **Host 服务**：`project.read` / `project.update`、`storageDomain`、`typert`
