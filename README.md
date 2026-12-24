# ChatCut Flagship Plugins

聚焦 7 个重点打磨的 ChatCut Desktop 核心插件（基于 ChatCut 插件公开契约 Host / Client / UI Slots / Typert Remote 构建，对标商用 NLE 主流插件工作流）。

> 全部 7 个重点插件现已通过 `ctx.locale` 支持与 ChatCut 主程序 `@chatcut/i18n` 一致的 5 种语言（`en` / `zh` / `zh-hant` / `ja` / `es`），默认自动跟随主程序语言切换。
>
> 其余 13 个早期契约探针插件与历史报告 [`REPORT.md`](../../blob/legacy/REPORT.md) 已归档至 [`legacy`](../../tree/legacy) 分支。

## 主分枝 7 个重点插件

| 插件 | 版本 | 商用参照 | 核心亮点与能力范围 |
| :--- | :--- | :--- | :--- |
| [local-vault](plugins/local-vault) | `v0.1.1` | Eagle / Kyno / Jumper | **5 语言跟随主程序**；**跨项目本地素材语义资产库**：递归扫描本地目录提取画幅/帧率/音轨/4 帧悬停缩略图条/主色调明暗色温（头尾指纹防改名丢标），5 维结构化内容标签（地点 / 人物主体 / 事件动作 / 情绪用途 / 自定义）、路径候选词建议、批量打标、内容寓意笔记、子片段标记、多词秒搜、加权「找相关素材」、一键导入/拖入时间线/发给 Agent 选用或补标 (`workspace.panels`, `ctx.fileActions.openDirectory`, `ctx.drag`, `ctx.sessions`, Host `assets.import`, `project`, `storageDomain`, `locale`) |
| [project-pipeline](plugins/project-pipeline) | `v0.1.1` | Krock.io / Frame.io Projects / Linear | **5 语言跟随主程序**；**首页项目库双作用域看板**：首页项目列表原生融合筛选下拉、阶段/客户/DDL/待改审片徽标与快速编辑按钮；全屏拖拽式 6 阶段 Kanban 看板 + 排期表双视图、KPI 汇总、交付检查清单、一键复制 Markdown/CSV；编辑器顶栏状态徽标与 `cut-review` / `asset-review` 待改审片数自动同步 (`projects.toolbar.actions`, `projects.item.badges`, `projects.item.actions`, `editor.header.actions`, `ctx.projects`, `storageDomain`, `project`, `locale`) |
| [quick-actions](plugins/quick-actions) | `v0.12.0` | Excalibur / FX Console / KBar | **5 语言跟随主程序**；全局浮动命令台（默认 `⌘⇧P`、空框 Top 8 精简态、Excalibur `→` 键盘二级参数菜单）、**热键冲突检测抽屉**（精确识别原生冲突动作名 / 系统键拦截风险 / `试按测冲突` / **`✦ Agent 智能匹配`** 闭环自动复核应用 / `一键修复全部冲突`）、**全局浮动 HUD 按键反馈**、KBar **紧凑模式 / 编键模式**双态切换、原位捕获阶段录键、选中视频联动伴随音频、多步原子宏（单事务一次 `⌘Z` 撤销）、样式预设 (`editor.header.actions`, `timeline.toolbar.actions`, `ctx.contextMenus`, `ctx.shortcuts`, `ctx.selection`, `ctx.sessions`, `ctx.fileActions`, `storageDomain`, `project.update`, `locale`) |
| [resource-library](plugins/resource-library) | `v0.11.2` | Envato / Motion Array / Artlist | **5 语言跟随主程序**；6 大开放素材提供商聚合检索、80+ 中文剪辑词自动英译提示、9 色主色调筛选、**底部常驻音频试听条 + 同步主时间线对画面试听**（音量/进度/一键导入或拖拽）、收藏画板分类、整张瓦片拖入时间线、SHA-256 缓存与去重、入库文件名版权简标 + 原生资产版权标记 + 一键派单 AI 核查版权与生成片尾署名 (`workspace.panels`, Host `assets.import`, `project.update`, `playback.editor`, `storageDomain`, `ctx.drag`, `ctx.sessions`, `locale`) |
| [cut-review](plugins/cut-review) | `v0.9.0` | Frame.io V4 / SyncSketch | **5 语言跟随主程序**；成片时间线原生审阅工作台（写回原生 timeline/item marker）：打点 / 矩形框 / 矢量箭头标注、区间标记、**「下一条待处理」+「处理后跳下一条」+「清理已处理」**、聚焦自动暂停与提交续播、原位编辑、批量导入、Markdown/CSV 审片单导出、一键交给 AI 修改并回写状态 (`workspace.panels`, `viewer.overlay`, `playback.editor`, `selection`, `fileActions`, `ctx.sessions`, `project.update`, `locale`) |
| [asset-review](plugins/asset-review) | `v0.11.0` | Frame.io / Vimeo Review | **5 语言跟随主程序**；绑定素材本身的逐帧审阅台（写回原生 asset marker）：三栏工作区 + 独立素材预览播放器、打点 / 矩形框 / 矢量箭头标注、区间标记、**「下一条待处理」+「处理后跳下一条」+「清理已处理」**、聚焦暂停与提交续播、原位编辑、批量导入导出、时间线片段「素审 N」角标、一键交给 AI 修改 (`workspace.panels`, `timeline.item.overlay`, `playback.Player`, `selection`, `fileActions`, `ctx.sessions`, `assets.readFrames`, `project.update`, `locale`) |
| [composition-guides](plugins/composition-guides) | `v0.10.1` | Safe Zones / Filmit Studio | **5 语言跟随主程序**；多平台播放预览与安全区检查（抖音 / 小红书 / 微信视频号 / B站 / YouTube / Shorts / Reels / **通用竖屏交集**）、**顶栏平台/设备并列下拉切换**（标准 / iPhone 16 Pro / 安卓 20:9 / iPhone SE / 折叠屏 / iPad / 桌面网页）、**可选模拟内容预设（昵称/文案/话题音乐/头像上传，留空保持默认线框）**、`文案展开` / `电商挂车` / **`推广/广告位`（ad-cta）** 动态遮挡模拟、**「一键移入安全区」**、2×2 多平台同屏对比、信息流封面裁切与标题截断预览（含 AI 优化封面/标题）、Viewer 遮挡叠加与可拖拽悬浮切换 (`workspace.panels`, `viewer.overlay`, `playback.Player`, `capture.readFrames`, `ctx.sessions`, `storageDomain`, `locale`) |

## 构建与安装

在本地通过 ChatCut 主仓打包工具一键构建全部 5 个插件到 `dist/`：

```bash
./scripts/build-all.sh
```

在 ChatCut Desktop（dev / beta）中打开 **Plugins [dev] → + Install plugin → Install package**，选择 `dist/<plugin>.chatcutplugin` 安装即可。
