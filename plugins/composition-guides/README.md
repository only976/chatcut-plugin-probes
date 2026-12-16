# composition-guides（平台安全区参考台）

- **用户故事**：不同平台的简介、评论、点赞按钮会盖住画面不同位置。打开面板按**发布平台**（抖音 / 小红书 / 微信视频号 / B站 / YouTube / YouTube Shorts / Instagram Reels）选择，Viewer 叠加该平台的目标画幅裁切范围、绿色安全区、平台 UI 遮挡区和三分线/中心线；不需要回面板时直接拖拽/操作 Viewer 上的悬浮小窗切换平台；字幕/文字/MG 元素落入遮挡区或裁切线会被标红并在面板列出碰撞；可导出平台规范 JSON 或一键把遮挡区发给 AI 检查调整。
- **平台维度（不是单纯比例）**：
  - 9:16 竖屏：抖音、微信视频号、YouTube Shorts、Instagram Reels —— 比例相同但右侧互动栏/底部信息区/顶部栏的遮挡位置和说明分别建模；
  - 3:4 竖屏：小红书；
  - 16:9 横屏：B站、YouTube（底部控制栏、顶部提示、弹幕区/片尾卡片等不同）。
- **归一化坐标**：所有 `safeZone` / `zones[].rect` 都定义在**目标平台画面**的 `0..1` 坐标系内（x,y,w,h），源码见 [platforms.ts](./platforms.ts)；各平台数据来源、官方模板像素与日期见 [PLATFORM-DATA.md](./PLATFORM-DATA.md)。平台 UI 会随版本微调，这些是实操预设。
- **隐藏 ≠ 关闭插件**：`configured`（是否已配置平台）与 `visible`（是否在 Viewer 显示参考线）是两个状态；点悬浮窗「− 隐藏」或面板「隐藏参考线」只把 `visible=false`，插件仍保持启用、已选平台与设置，面板可随时点「显示参考线」恢复。
- **能力范围**：`workspace.panels`, `viewer.overlay`（含可交互悬浮小窗）, `playback.editor`, `fileActions.save`, `ctx.sessions`, `storageDomain`
- **说明**：参考线只用于 Viewer 预览，不会进入导出画面；悬浮小窗可拖动、直接切平台、显示碰撞数量、可一键关闭参考线。
