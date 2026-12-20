# ChatCut Flagship Plugins

聚焦 5 个重点打磨的 ChatCut Desktop 核心插件（基于 ChatCut 插件公开契约 Host / Client / UI Slots / Typert Remote 构建，对标商用 NLE 主流插件工作流）。

> 其余 13 个早期契约探针插件与历史报告 [`REPORT.md`](../../blob/legacy/REPORT.md) 已归档至 [`legacy`](../../tree/legacy) 分支。

## 主分枝 5 个重点插件

| 插件 | 版本 | 商用参照 | 核心亮点与能力范围 |
| :--- | :--- | :--- | :--- |
| [quick-actions](plugins/quick-actions) | `v0.8.0` | Excalibur / FX Console / Stream Deck | 全局浮动命令台（默认 `⌘⇧P`）、**热键冲突检测抽屉**（精确识别原生冲突动作名 / 其他插件 / 系统键拦截风险 / `试按测冲突` / `一键修复全部冲突`）、**全局浮动 HUD 按键反馈**、双标签极简工作台、卡片原位捕获阶段录键、选中视频自动联动伴随音频、智能作用域、参数芯片直跑与记忆、多步原子宏（单事务一次 `⌘Z` 撤销）、样式预设 (`editor.header.actions`, `timeline.toolbar.actions`, `ctx.contextMenus`, `ctx.shortcuts`, `ctx.selection`, `ctx.sessions`, `ctx.fileActions`, `storageDomain`, `project.update`) |
| [resource-library](plugins/resource-library) | `v0.8.0` | Envato / Motion Array / Artlist | 6 大开放素材提供商聚合检索（Openverse / Pexels / Pixabay / Unsplash / Freesound / Iconify）、80+ 中文剪辑词自动英译提示、9 色主色调筛选、卡片内直接试听音频与进度条、收藏画板分类管理、整张瓦片拖入时间线及一键「⬇ 插头 / 插到播放头」、本地 SHA-256 缓存与去重、入库文件名版权标签 + 原生资产版权标记 + 一键派单 AI 核查版权与生成片尾署名 (`workspace.panels`, Host `assets.import`, `project.update`, `playback.editor`, `storageDomain`, `ctx.drag`, `ctx.sessions`) |
| [cut-review](plugins/cut-review) | `v0.6.0` | Frame.io / SyncSketch | 成片时间线原生审阅工作台（写回原生 timeline/item marker）：Viewer 画面打点 / 矩形框 / 矢量箭头标注、区间标记（`设入点`/`设出点`）与批注地图区间高亮、聚焦自动暂停与提交续播、原位编辑、时间码文本批量导入、Markdown/CSV 审片单导出、一键交给 AI 按批注修改并回写状态 (`workspace.panels`, `viewer.overlay`, `playback.editor`, `selection`, `fileActions`, `ctx.sessions`, `project.update`) |
| [asset-review](plugins/asset-review) | `v0.8.0` | Frame.io / Vimeo Review | 绑定素材本身的逐帧审阅台（写回原生 asset marker）：三栏工作区 + 独立素材预览播放器、画面打点 / 矩形框 / 矢量箭头标注、区间标记、聚焦暂停与提交续播、原位编辑、时间码批量导入与 Markdown/CSV 导出、时间线片段「素审 N」角标、一键交给 AI 修改 (`workspace.panels`, `timeline.item.overlay`, `playback.Player`, `selection`, `fileActions`, `ctx.sessions`, `assets.readFrames`, `project.update`) |
| [composition-guides](plugins/composition-guides) | `v0.3.0` | Safe Areas / Social Previews | 多平台播放预览与安全区检查（抖音 / 小红书 / 微信视频号 / B站 / YouTube / Shorts / Reels / **通用竖屏交集**）、`文案展开` / `电商挂车` 动态遮挡模拟、2×2 多平台同屏对比、小红书/B站/抖音主页/YouTube 信息流封面裁切与标题截断预览（含 AI 优化封面/标题）、Viewer 遮挡叠加与可拖拽悬浮切换 (`workspace.panels`, `viewer.overlay`, `playback.Player`, `capture.readFrames`, `ctx.sessions`, `storageDomain`) |

## 构建与安装

在本地通过 ChatCut 主仓打包工具一键构建全部 5 个插件到 `dist/`：

```bash
./scripts/build-all.sh
```

在 ChatCut Desktop（dev / beta）中打开 **Plugins [dev] → + Install plugin → Install package**，选择 `dist/<plugin>.chatcutplugin` 安装即可。
