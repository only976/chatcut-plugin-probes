# loudness-kit（响度合规台）

- **市场参照**：iZotope RX Loudness Control / Auphonic / Youlean Loudness Meter
- **用户故事**：播客/课程/客户成片交付前，平台要求 -14 LUFS、播客 -16 LUFS 或广播 -24 LUFS 且 true peak ≤ -1dB。我选标准测整条混音，看到综合响度、近似真峰值、短时响度曲线和时间线上超限区间；一键把推荐增益应用到全部音频片段（可撤销），并导出一份 Markdown 测量报告。
- **涉及能力范围**：
  - **UI Slots**：`workspace.panels`、`timeline.ruler.overlay`
  - **Client 服务**：`project`（只读）、`playback.editor`、`fileActions.save`、`locale`、`remote`
  - **Host 服务**：`project.read` / `project.update`、`capture.readAudio`（分块混音 PCM）、`typert`
- **说明**：综合响度按 ITU-R BS.1770 K-weighting + 400ms 重叠分块门限计算；真峰值用 4x Catmull-Rom 过采样估算（近似值，不替代认证表计）。原生已有 `normalize-loudness` / 响度测量工具，本插件增量在平台合规标准、可视化曲线/越限区间、一键修正与报告。
