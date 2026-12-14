# frame-review（本地审片批注）

- **Pr 参照**：Frame.io 审片面板
- **难度**：中
- **用户故事**：我是后期/导演，审片时需要停在某一帧，直接在播放器画面上点选打标写一条“这里字太小/人物穿帮”，并在时间线标尺上看到所有批注气泡；剪辑师点气泡就能秒跳对应帧，改完后点“已解决”收起。
- **涉及能力范围**：
  - **UI Slots**：`workspace.panels`、`viewer.overlay`、`timeline.ruler.overlay`
  - **Client 服务**：`project`（只读）、`playback.editor`、`locale`、`remote`
  - **Host 服务**：`storageDomain`、`typert`
