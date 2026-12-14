# cut-fade-review（切口爆音审核）

- **Pr 参照**：AutoPod / AutoCut / TimeBolt（音频切口自动化审核与保护）
- **难度**：低
- **用户故事**：我是口播剪辑师，把 20 分钟访谈剪掉口癖和停顿后，时间线上多了几十个音频硬切口，播放时经常在切口处“啪”地爆音。我想一键扫描所有音频片段首尾有没有电平跳变，在时间线上标出风险点，并一键批量加 1–5 帧短淡入淡出，不满意还能一次 `Cmd+Z` 撤销。
- **涉及能力范围**：
  - **UI Slots**：`workspace.panels`、`timeline.item.overlay`
  - **Client 服务**：`project`（只读）、`playback.editor`、`locale`、`remote`
  - **Host 服务**：`project.read` / `project.update`、`assets.readAudio`、`typert`
