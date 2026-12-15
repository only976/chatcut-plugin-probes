# multicam-director（多机位手动导播台）

- **用户故事**：把多机位素材放到不同视频轨道后打开面板，同屏共享时钟预览机位；播放时按 1-4 实时切换并记录切点（Z 撤销上一切点），点击「生成切换剪辑」按切点区间新建切换好的时间线并保留原音频轨。
- **能力范围**：`workspace.panels`, `playback.createClock()`, 多个 `playback.Player`, `storageDomain`, `project.update`
- **说明**：多画面为共享时钟的静音预览；生成切换剪辑会切换当前活动时间线，可 `Cmd+Z` 撤销。
