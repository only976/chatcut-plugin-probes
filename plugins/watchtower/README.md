# watchtower（本地素材目录自动同步）

- **Pr 参照**：Knights of the Editing Table · Watchtower
- **难度**：中
- **用户故事**：我是纪录片/团队剪辑师，录屏或素材工具会不断往本机文件夹里写入新素材。我想把这个目录绑定到项目，新文件出现后自动导入 Media Pool，并在项目列表页直接看到哪些项目开启了自动同步。
- **涉及能力范围**：
  - **UI Slots**：`workspace.panels`、`projects.toolbar.actions`、`projects.item.badges`、`projects.item.actions`
  - **Client 服务**：`ctx.fileActions`、`project`、`locale`、`remote`
  - **Host 服务**：Node `fs.watch`、`assets.import`、`storageDomain`、`typert`
