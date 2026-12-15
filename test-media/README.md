# ChatCut 插件探针测试素材

这些素材全部由 `scripts/generate-test-media.py` 用 ffmpeg + numpy 合成（可重复生成，无版权问题），按**功能类型 / 插件**分组，方便逐个插件真机试用。

- 总大小约 34 MB；视频均为 H.264 yuv420p（`640×360` 或 `1280×720`），音频为 PCM WAV / AAC。
- 重新生成：`python3 scripts/generate-test-media.py`
- 需要验证插件行为时，用 ChatCut Desktop 新建一个测试项目，导入对应分组的素材即可。

| 分组目录 | 对应插件 | 测试步骤与预期结果 |
| :--- | :--- | :--- |
| `01-selects/` | `selects`（素材选片台） | 导入 8 条 `select-08..` 视频；打开选片台，用 `←/→` 切换、`I/O` 标入出点、`F` 收藏几条、`X` 淘汰几条；关闭再打开面板确认标记还在；点「创建粗剪」应生成新时间线并包含所有收藏区间。 |
| `02-multicam-director/` | `multicam-director`（多机位手动导播台） | 导入 `cam-a/b/c.mp4`，分别放在 3 条视频轨道上且起点对齐 0；导入 `program-audio.wav` 放到音轨；打开面板应同屏看到 3 个机位；播放时按 `1/2/3` 切换、`Z` 撤销；点「生成切换剪辑」应新建一条按切点切换的时间线并保留音轨。 |
| `03-live-logger/` | `live-logger`（场记事件标记台） | 导入 `live-event-60s.mp4`；打开面板播放，在 5s、12s、23s、34s、47s、55s 附近出现白色闪屏和 `EVENT A..F` 字样时按数字键 `1/2/3/4` 打标；事件列表应实时记录并可点击跳回；可编辑标签和导出 CSV。 |
| `04-composition-guides/` | `composition-guides`（平台安全区参考台） | 导入 `safe-area-16x9.mp4`；打开面板选 `9:16 竖屏`，Viewer 上应叠加 9:16 裁切框、绿色安全区、中心线/三分线；视频中间蓝块 `CENTER SUBJECT` 应在安全区内，边缘 `TITLE NEAR EDGE` 和底部 `SUBTITLE NEAR BOTTOM` 会落在安全区外；切换 1:1 / 4:5 观察参考线变化。 |
| `05-beat-sync/` | `beat-sync`（节拍卡点工作台） | 导入 BGM 放到音频轨并加入若干视频片段；选 `beat-100bpm-20s.wav` 点分析节拍，应显示约 **100 BPM**；选 `beat-128bpm-12s.wav` 应显示约 **128 BPM**；标尺显示拍点（橙色为重拍）；选中片段后可起点/终点对齐拍点。 |
| `06-waveform-sync/` | `waveform-sync`（波形同步对齐） | 将 `ref-mic-lead3.0s.wav`、`camera-a-lead0s.mp4`、`camera-b-lead1.2s.mp4`、`recorder-c-lead1.8s.wav` 全部放到不同轨道、起点都放在第 0 帧；选 `ref-mic-lead3.0s.wav` 作为参考分析。预期偏移：`camera-a ≈ +3.0s`、`camera-b ≈ +1.8s`、`recorder-c ≈ +1.2s`（正数=向后移），置信度应为中高；可改帧数并应用对齐。 |
| `07-qc-dispatch-loudness/` | `qc-dispatch`（成片质检、响度合规与派单） | 单独导入三个响度 WAV 并放到时间线音频轨，分别测量：`loudness-26LUFS-quiet.wav` ≈ **-25.9 LUFS**（偏低）、`loudness-16LUFS-target.wav` ≈ **-15.9 LUFS**（用播客标准 -16 达标）、`loudness-9LUFS-loud.wav` ≈ **-8.9 LUFS**（偏高，推荐负增益）；`loudness-clipped-peak.wav` 为**硬削波峰值超标**样本（综合响度约 +1.3 LUFS、采样峰值 0 dBFS），用于测试真峰值超限告警与推荐负增益。配合 `09-qc-dispatch/qc-black-silence-demo.mp4` 测黑场/长静音与派单。 |
| `08-project-doctor/` | `project-doctor`（工程体检） | 把一个测试工程放在某目录下：将 `used-assets/` 和 `unused-assets/` 文件复制进工程目录并导入项目；`used-assets` 两条放到时间线上，`unused-assets/clip-unused-extra.mp4` 只导入不放到时间线；`external-disk/clip-external.mp4` 从工程目录外导入并放到时间线。运行体检应报告：未使用 1 条、外部磁盘依赖 1 条；点打包使用素材应只复制实际引用的本地素材并生成报告与 manifest。 |
| `09-qc-dispatch/` | `qc-dispatch`（成片质检） | 导入 `qc-black-silence-demo.mp4` 放到时间线；点「扫描合成画面与混音」：4s–7s 应为黑场/空白帧（抽样命中或接近纯黑），13s–16s 音频应为静音段。 |
| `10-frame-review/` | `frame-review`（审片批注） | 导入 `review-demo-20s.mp4`；打开审片面版在 Viewer 点击画面写批注，检查标尺气泡、点击跳帧、已解决状态。 |

**说明**
- 视频文件为无版权合成画面（`testsrc2`/纯色 + 文字标签），不是真实拍摄素材，但编码格式、音视频流、时长与响度/BPM/偏移指标都按上述预期校准过，可直接用于功能验证。
- `02-multicam-director` 的机位视频本身不含音轨，音轨由 `program-audio.wav` 单独提供；`multicam-director` 生成切换剪辑时会保留时间线已有音频轨。
- 若需要恢复素材：删除 `test-media/` 后重新运行 `python3 scripts/generate-test-media.py`。
