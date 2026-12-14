# mg-composer（MG 字卡模板库）

- **Pr 参照**：Premiere Composer / Motion Bro
- **难度**：中～高
- **用户故事**：我是自媒体博主，经常要加风格统一的标题字卡、角标、金句卡。我希望在面板里改文案和配色并**独立实时预览动画**，满意后直接**拖进时间线**或一键插入到播放头。
- **涉及能力范围**：
  - **UI Slots**：`workspace.panels`
  - **Client 服务**：`ctx.playback.Player`、`ctx.drag`、`ctx.history`、`project`、`locale`、`remote`
  - **Host 服务**：`assets.import`、`project.read` / `project.update`、`typert`
