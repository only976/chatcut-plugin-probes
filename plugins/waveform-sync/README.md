# waveform-sync（波形同步对齐）

- **市场参照**：PluralEyes（Maxon，现已因现代 NLE 原生波形同步而进入维护模式）
- **用户故事**：我拍了两机位访谈并单独录了外置麦，手动找波形偏移很烦。插件对每个片段和参考片段做包络互相关，给出偏移毫秒/帧数与置信度；我可以手动改某个片段的偏移帧数、勾选要移动的片段，确认后一次性对齐（支持 Cmd+Z 撤销）。
- **涉及能力范围**：
  - **UI Slots**：`workspace.panels`
  - **Client 服务**：`project`（只读）、`playback.editor`、`locale`、`remote`
  - **Host 服务**：`project.read` / `project.update`、`assets.readAudio`（音频包络互相关）、`typert`
- **注意**：原生 Agent 工具 `analyze_multicam_sync` 已覆盖算法层；本插件的增量是人工可核验的置信度面板、手动覆盖与选择性应用。
