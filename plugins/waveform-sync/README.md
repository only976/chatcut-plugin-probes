# waveform-sync（波形同步对齐）

- **市场参照**：PluralEyes（Maxon，现已因现代 NLE 原生波形同步而进入维护模式）
- **用户故事**：我拍了两机位访谈并单独录了外置麦，手动找波形偏移很烦。打开面板点「一键自动对齐」：插件自动选择波形起点最晚的片段作为参考，算出其他片段的偏移毫秒/帧数与置信度并一次性移动对齐（支持 Cmd+Z 撤销）；需要时展开高级选项手动选参考、改偏移帧数。
- **涉及能力范围**：
  - **UI Slots**：`workspace.panels`
  - **Client 服务**：`project`（只读）、`playback.editor`、`locale`、`remote`
  - **Host 服务**：`project.read` / `project.update`、`assets.readAudio`（音频包络互相关）、`typert`
- **注意**：原生 Agent 工具 `analyze_multicam_sync` 已覆盖算法层；本插件的增量是人工可核验的置信度面板、手动覆盖与选择性应用。

- **默认参考策略**：自动选择时间线上波形起点最晚（最晚出现声音）的片段为参考，其余片段向后移动，避免越过第 0 帧；若手动选参考导致需要前移超过起点，会连同参考整体右移并在界面提示。
