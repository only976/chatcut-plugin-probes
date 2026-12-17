# ChatCut Plugin Probes

基于 Premiere Pro（Adobe Exchange / aescripts）常见工作流与真实用户需求分类构建的 ChatCut 插件探针仓库，用于系统性验证 ChatCut 插件公开契约（Host / Client / UI Slots / Typert Remote）的能力覆盖度与设计边界。

## 插件矩阵与覆盖进度

| 类别 | Pr 参照 | 探针插件 | 难度 | 状态 | 核心能力范围 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. 音频波形与时间线批处理 | AutoPod / AutoCut / TimeBolt | [cut-fade-review](plugins/cut-fade-review) | 低 | 已构建 | `workspace.panels`, `timeline.item.overlay`, `assets.readAudio`, `project.update`, `playback.editor` |
| 2. 审片批注与画布叠层 | Frame.io 面板 | [frame-review](plugins/frame-review) | 中 | 已构建 | `viewer.overlay`, `timeline.ruler.overlay`, `workspace.panels`, `storageDomain`, `playback.editor` |
| 3. 全局命令台、多步宏与热键效率 | Excalibur / FX Console / Stream Deck | [quick-actions](plugins/quick-actions) | 中～高 | 已构建 (v0.6.0) | `editor.header.actions`, `timeline.toolbar.actions`, `ctx.contextMenus`, `contextMenu.icon`, `ctx.selection`, `ctx.shortcuts`, `ctx.sessions`, `ctx.fileActions`, `capture.readFrames`, `storageDomain`, `project.update` |
| 4. 动效/模板库与拖拽落轨 | Premiere Composer / Motion Bro | [mg-composer](plugins/mg-composer) | 中～高 | 已构建 | `ctx.playback.Player`, `ctx.drag`, `ctx.history`, `assets.import`, 原生 MG |
| 5. 本地素材管理与项目组织 | Watchtower | [watchtower](plugins/watchtower) | 中 | 已构建 | `ctx.fileActions`, Host `fs.watch`, `assets.import`, `projects.*` |
| 6. 分轨多版本一键导出 | Stems Exporter | [stems-export](plugins/stems-export) | 低～中 | 已构建 | `timeline.track.overlay`, `ctx.export`（显式草稿模型）, `storageDomain` |
| 7. 成片质检、响度合规与 AI 派单 | QC / Loudness / 审校自动化 | [qc-dispatch](plugins/qc-dispatch) | 中 | 已构建 | `assets.resolve`, `assets.readFrames`, `ctx.capture`（合成帧与混音/响度）, `timeline.ruler.overlay`, `fileActions`, `ctx.sessions` |
| 8. AI 封面与多平台交付 | 交付打包 / AIGC 工作台 | [delivery-kit](plugins/delivery-kit) | 中 | 已构建 | `ctx.generation`（生图/配乐）, `assets.import(url)`, `export.check/image/subtitles/project`, `ctx.playback.Player` |
| 9. 节拍卡点与对齐 | BeatEdit | [beat-sync](plugins/beat-sync) | 中 | 已构建 | `workspace.panels`, `timeline.ruler.overlay`, `assets.readAudio`, `project.update`, `ctx.selection` |
| 10. 多机位波形同步 | PluralEyes | [waveform-sync](plugins/waveform-sync) | 中～高 | 已构建 | `workspace.panels`, `assets.readAudio`, `project.update`, `ctx.playback.editor` |
| 11. 素材选片与粗剪 | Lightroom / Prelude | [selects](plugins/selects) | 中 | 已构建 | `workspace.panels`, `assets.readFrames/import`, `playback.Player`, `storageDomain`, `project.update` |
| 12. 工程体检与交接打包 | Project Manager / PlumePack | [project-doctor](plugins/project-doctor) | 中 | 已构建 | `workspace.panels`, `assets.resolve`, `project.read`, Host `node:fs`, `fileActions` |
| 13. 场记事件标记 | 场记单 / Live Logger | [live-logger](plugins/live-logger) | 低～中 | 已构建 | `workspace.panels`, `playback.editor`, `storageDomain`, `fileActions.save` |
| 14. 平台安全区参考线 | Safe Areas / Guides | [composition-guides](plugins/composition-guides) | 低 | 已构建 (v0.3.0) | `workspace.panels`, `viewer.overlay`, `capture.readFrames`, `storageDomain`, `ctx.sessions` |
| 15. 多机位手动导播 | Multicam / 导播台 | [multicam-director](plugins/multicam-director) | 中～高 | 已构建 | `workspace.panels`, 多个 `playback.Player` + `createClock()`, `storageDomain`, `project.update` |
| 16. 成片审阅（时间线原生批注） | Frame.io 评论 → marker | [cut-review](plugins/cut-review) | 低 | 已构建 (v0.6.0) | `workspace.panels`, `viewer.overlay`, `selection`, `playback.editor`, `fileActions`, `project.update`（原生 timeline/item marker）, `typert` |
| 17. 素材审阅（绑定素材的原生意见） | 素材池审片意见 | [asset-review](plugins/asset-review) | 低 | 已构建 (v0.8.0) | `workspace.panels`, `timeline.item.overlay`, `selection`, `fileActions`, `project.update`（原生 asset marker）, `typert` |
| 18. 外部素材资源库 | 资源库检索与导入 | [resource-library](plugins/resource-library) | 中 | 已构建 (v0.7.0) | `workspace.panels`, Host `assets.import`（URL/本地 SVG）, `project.update`（直接插到播放头）, `playback.editor`, `storageDomain`, `TypertRemoteService` |

## 18 个探针插件简介

### 1. `cut-fade-review` — 切口爆音审核
* **用户故事**：把口播长视频剪掉口癖和停顿后，时间线上多了几十个音频硬切口，播放经常“啪”地爆音。我想一键扫描所有音频入/出点电平跳变，在时间线上标出风险并一键批量加 2 帧短淡入淡出，支持一次 `Cmd+Z` 撤销。
* **能力范围**：`workspace.panels`、`timeline.item.overlay`、`assets.readAudio`、`project.read/update`、`playback.editor`

### 2. `frame-review` — 本地审片批注
* **用户故事**：审片时停在某一帧，直接在播放器画面上点选打标写批注（如“字太小/人物穿帮”），并在时间线标尺上看到所有批注气泡；点气泡秒跳对应帧，改完点“已解决”。
* **能力范围**：`viewer.overlay`、`timeline.ruler.overlay`、`workspace.panels`、`storageDomain`、`playback.editor`

### 3. `quick-actions` — 快捷命令台（Excalibur + FX Console + Stream Deck）
* **用户故事**：我不想每次调画中画、撑满画布、压低 BGM 或贴合片段都要在面板里翻半天，也不想逐条点按钮；希望按 `⌥Space` 弹出全局浮动命令台，直接输入 `duck -18`、`scale 115` 或宏别名 `pip` 毫秒级执行，支持吸取跨工程属性预设、编排多步原子宏（一次 `Cmd+Z` 撤销）、录自定义快捷键并在 Stream Deck 按钮墙一键触发。
* **能力范围**：`editor.header.actions`、`timeline.toolbar.actions`、`ctx.contextMenus`、`contextMenu.icon`、`workspace.panels`、`ctx.selection`、`ctx.shortcuts`、`ctx.sessions`、`ctx.fileActions`、`project.update`、`storageDomain`

### 4. `mg-composer` — MG 字卡模板预览与拖拽库
* **用户故事**：在面板里浏览标题字卡/角标模板，改文案和配色并用独立原生播放器实时预览动画，满意后直接拖进时间线落成原生可编辑 MG。
* **能力范围**：`workspace.panels`、`ctx.playback.Player`、`ctx.drag`、`ctx.history`、`assets.import`、`project.update`

### 5. `watchtower` — 本地素材目录自动同步
* **用户故事**：绑定本机文件夹和项目素材目录，硬盘放入新录屏/拍摄素材后自动导入 Media Pool，并在项目列表页标出已启用同步的项目。
* **能力范围**：`workspace.panels`、`projects.toolbar.actions`、`projects.item.badges`、`projects.item.actions`、`ctx.fileActions`、Host `fs.watch`、`assets.import`、`storageDomain`

### 6. `stems-export` — 多版本分轨一键导出
* **用户故事**：给每条音轨标上「人声 / BGM / 音效」角色，一次排队导出完整版、纯人声无 BGM 版、纯 BGM 分轨，不修改当前编辑中的时间线。
* **能力范围**：`workspace.panels`、`timeline.track.overlay`、`ctx.export`（内存显式草稿模型）、`storageDomain`

### 7. `qc-dispatch` — 成片质检与派单
* **用户故事**：导出前一键核查项目内所有素材是否脱机，从时间线抽取合成帧和混音电平检测黑场与长静音段，并把质检问题单直接发送给 ChatCut AI 对话进行自动修改。
* **能力范围**：`workspace.panels`、`assets.resolve`、`assets.readFrames`、`ctx.capture.readFrames`、`ctx.capture.readAudio`、`ctx.sessions`、`playback.editor`

### 8. `delivery-kit` — AI 封面与交付台
* **用户故事**：在面板里独立预览当前工程、通过 AI 生成横版封面或纯音乐 BGM、抓公开 URL 素材入库，并一站式预检权限、导出当前帧 PNG、SRT 字幕与剪映/Pr/达芬奇工程包。
* **能力范围**：`workspace.panels`、`ctx.playback.Player`、`ctx.generation`、`assets.import(url)`、`ctx.export.check/image/subtitles/project`、`ctx.fileActions`

## UI Slot 覆盖追踪

- [x] `workspace.panels` (`cut-fade-review`, `frame-review`, `quick-actions`, `mg-composer`, `watchtower`, `stems-export`)
- [x] `timeline.item.overlay` (`cut-fade-review`)
- [x] `viewer.overlay` (`frame-review`)
- [x] `timeline.ruler.overlay` (`frame-review`)
- [x] `timeline.track.overlay` (`stems-export`)
- [x] `timeline.toolbar.actions` (`quick-actions`)
- [x] `editor.header.actions` (`quick-actions`)
- [x] `contextMenu.icon` (+ `ctx.contextMenus`) (`quick-actions`)
- [x] `projects.toolbar.actions` (`watchtower`)
- [x] `projects.item.badges` (`watchtower`)
- [x] `projects.item.actions` (`watchtower`)

## 构建与安装

在本地通过 ChatCut 主仓的打包工具构建全部插件到 `dist/`：

```bash
./scripts/build-all.sh
```

在 ChatCut Desktop（dev/beta）中打开 **Plugins [dev] → + Install plugin**：
- **本地安装**：选 **Install package**，选择 `dist/<plugin>.chatcutplugin`。
- **GitHub 安装**（多插件仓库用法）：选 **Install from GitHub**，粘贴对应 Release 附件直链：
  `https://github.com/only976/chatcut-plugin-probes/releases/latest/download/<plugin>.chatcutplugin`

详见 [REPORT.md](REPORT.md) 中的契约边界与局限性记录。


## 新增探针简述（与原生/AI 主能力互补）

### 9. `beat-sync` — 节拍卡点工作台
* **市场参照**：Mamoworld BeatEdit 2（$99.99）
* **用户故事**：选择 BGM 片段自动检测 BPM/拍点，在标尺上画出拍点和小节重拍；把选中片段的起点或终点一键吸附到最近拍点，支持最大偏移限制和 Cmd+Z 撤销。
* **能力范围**：`workspace.panels`、`timeline.ruler.overlay`、`assets.readAudio`、`project.update`、`ctx.selection`

### 10. `waveform-sync` — 波形同步对齐
* **市场参照**：PluralEyes（现代 NLE 已原生内置波形同步）
* **用户故事**：多机位 + 外置录音，打开面板点「一键自动对齐」：自动选择波形起点最晚的片段作为参考，输出每个片段的偏移毫秒/帧数和置信度并一次性对齐（支持 Cmd+Z）；高级选项可手动换参考、改偏移帧数。
* **能力范围**：`workspace.panels`、`assets.readAudio`、`project.update`、`ctx.playback.editor`

### 11. `selects` — 素材选片台
* **市场参照**：Lightroom 式选片工作流 / LosslessCut #89 批量看片需求
* **用户故事**：把一批视频导入项目后逐条用快捷键过片：`I/O` 标入出点，`F` 精选，`X` 淘汰，方向键切换；底部缩略图胶卷条一眼看进度；选完一键把所有精选片段的采用区间按顺序拼成一条粗剪时间线。标记与范围自动保存，重开继续。
* **能力范围**：`workspace.panels`、`fileActions.open`、`assets.import/readFrames`、`playback.Player`（草稿预览）、`storageDomain`、`project.update`

### 12. `project-doctor` — 工程体检
* **市场参照**：Premiere Project Manager / PlumePack / OpenShot #728 素材缺失引用提醒
* **用户故事**：归档或交接前点「开始体检」：找出缺失素材、未被任何时间线引用的素材、工程目录外的磁盘依赖，并列出引用关系；选择目录后一键把使用中的本地素材复制打包，生成 `manifest.json` 和《工程体检报告.md》。
* **能力范围**：`workspace.panels`、`assets.resolve`、`project.read`、Host `node:fs`（`stat/copyFile/writeFile`）、`fileActions.openDirectory`

### 13. `live-logger` — 场记事件标记台
* **市场参照**：体育/纪录片场记单、直播高光人工标记流程
* **用户故事**：看长素材时按自定义数字热键（默认 1 好镜头 / 2 高光 / 3 待复盘 / 4 问题）给当前帧打标签，事件实时记入列表；点击事件跳回对应帧；标签名、颜色、热键可在面板内直接编辑并持久化；导出 CSV 场记单。
* **能力范围**：`workspace.panels`、`playback.editor`、`storageDomain`、`fileActions.save`

### 14. `composition-guides` — 平台安全区参考台
* **市场参照**：多平台竖屏/横屏交付的安全区与构图参考线
* **用户故事**：按发布平台（抖音、小红书、视频号、B站、YouTube、Shorts、Reels）下拉选择；面板内提供完整的**平台屏幕播放预览**（真实 Player + 按平台播放策略 contain 适配：横屏进竖屏自动上下黑边、竖屏进横屏左右黑边），**跟随主时间线播放头/播放状态**，整屏绘制安全区/遮挡区与虚线点赞评论等 UI 图标；支持「无遮挡」原始画幅对照；主 Viewer 仅投影与视频重叠的遮挡并带一行可拖动悬浮切平台小窗；按真实视频与 UI 交集检测字幕/文字/MG 碰撞；一键把播放策略/遮挡约束发给 AI 检查。
* **能力范围**：`workspace.panels`、`viewer.overlay`、`storageDomain`

### 15. `multicam-director` — 多机位手动导播台
* **市场参照**：播客/访谈/赛事多机位导播切换台
* **用户故事**：把多机位素材放到不同视频轨道后打开面板，同屏共享时钟预览各个机位；播放时按 `1-4` 实时切换机位并记录切点（`Z` 撤销上一切点）；切完点「生成切换剪辑」按切点区间自动新建一条已被切换好的时间线（保留原音频轨），可继续精修。
* **能力范围**：`workspace.panels`、多个 `playback.Player`（`playback.createClock()` 共享时钟）、`storageDomain`（切点持久化）、`project.update`

### 16. `cut-review` — 成片审阅
* **市场参照**：Frame.io / SyncSketch 评论面板 + 画面打点 + 时间线 marker
* **用户故事**：审成片时停在某一帧写意见，默认「跟随片段」——批注挂在片段上，二次剪辑移动/裁剪/分割时位置自动跟着走；也可以选「时间点」标在绝对帧（ripple 编辑由宿主平移）。可在主 Viewer 画面上点选落点或拖拽画矩形框（当前帧显示带编号的圆点/矩形框并与意见卡片联动）；面板为插件内置 `.cr-*` 样式的工作区：顶部「批注地图」迷你时间线（编号批注点、播放头、点击跳转）、待处理/已处理进度胶囊、宽屏两栏（意见列表｜批注编辑）/窄屏单列；支持 全部/待处理/已处理 + 分类筛选 + 搜索、分类标签、跳转、标记已处理、移到播放头、删除；`↑/↓` 上下条意见、`N` 写意见。
* **AI 可读**：直接写原生时间线 marker，note 为自描述「审阅v3」结构（`对象=成片时间线(timelineId,名称)｜位置=时间线帧(动态，以工具当前返回的 startFrame 为准)｜锚点=跟随片段(itemId,名称,...) / 时间点(...)｜标注=点/矩形框(x,y[,w,h])｜标注说明=坐标定义｜分类=...｜内容=...｜状态更新=...`，id 前缀 `cut-review:`）；item 锚定批注随片段移动/裁剪/分割自动跟随，timeline 锚定批注由宿主 ripple 平移/修剪，note 不写死帧号且旧 v0.4 静态帧号会自动迁移，避免二次剪辑后过期；新版也支持主 Viewer 矩形画框与分类，并支持「交给 AI 修改 (N)」把待处理批注与回写规则打包给 ChatCut AI（`ctx.sessions`）；旧 `#pin=x,y` 批注兼容。
* **能力范围**：`workspace.panels`、`viewer.overlay`、`selection`、`playback.editor`、`ctx.sessions`（交给 AI 修改）、`project.update`（原生 timeline/item marker）、`typert`

### 17. `asset-review` — 素材审阅
* **市场参照**：Frame.io / SyncSketch 逐帧审阅 + Lightroom/Prelude 素材过片
* **用户故事**：响应式三栏/两栏/单列布局：素材卡片列表（缩略图、时长、状态与待处理角标）选素材，面板内独立 `Player` 预览播放/逐帧/拖动；可暂停在某一帧写批注并「在画面上点位置」落点（画面显示编号圆点、进度条显示意见点），也可勾选「整条素材」写不绑定帧的意见；意见栏带进度条、状态筛选、关键词搜索、点击跳帧、标记已处理/删除；快捷键 空格播放、`←/→` 逐帧、`↑/↓` 上下条意见、`N` 写意见。意见绑定到素材 + 源帧，同一素材被剪多次、用在多条时间线共用；有未处理意见的片段在时间线显示「素审 N」小标。
* **AI 可读**：写原生 asset-target marker（`target: { kind: "asset", assetId }`，`startFrame` = 源素材帧），note 为自描述「审阅v3」结构（`对象=素材(assetId,名称)｜位置=源帧f(时间码@fps)/整条素材｜标注=点/矩形框(x,y[,w,h])｜标注说明=坐标定义｜分类=...｜内容=...｜状态更新=...`，id 形如 `asset-review:<assetId>:f154:<uuid>`）；新版支持画面矩形画框、分类与「交给 AI 修改 (N)」（`ctx.sessions`），`preview_timeline` 返回 `scope: "asset"` 条目，`manage_markers` 也可读；旧 `#pin/#box` 批注兼容。
* **能力范围**：`workspace.panels`、`timeline.item.overlay`、`playback.Player`（独立素材预览）、`selection`、`ctx.sessions`（交给 AI 修改）、`project.update`（原生 asset marker）、Host `assets.readFrames`（缩略图）、`typert`

> 说明：本仓库同时保留/新增完整可运行探针，但定位与既有 `frame-review` 审片批注重复的「审片意见台」未纳入本轮提交；新增插件均只使用公开插件契约，未修改 ChatCut 宿主代码。
> 新审阅拆分：人工审阅按对象拆为 `asset-review`（素材，原生 asset marker）与 `cut-review`（成片，原生时间线/片段 marker）；旧的 `frame-review`（画面坐标气泡 + 私有存储）与 `live-logger`（热键场记事件流）保留作契约探针。


### 18. `resource-library` — 外部素材资源库
* **市场参照**：Cherry Studio 式 Provider 配置 + 外部图库/视频库/音效库检索面板
* **用户故事**：像 Cherry Studio 管理模型提供商一样在插件里管理外部素材来源：勾选启用 Openverse / Pexels / Pixabay / Freesound / Iconify，填写并测试各自的 API Key（免 Key 来源可直接用），修改自动保存；在搜索页选提供商、搜索关键词、按图片/视频/音频/图标与「仅可商用」筛选，看缩略图、时长、尺寸、作者、许可徽标，点开详情预览并查看建议署名文本，选规格后一键导入素材池，来源与许可快照随项目记录。
* **能力范围**：`workspace.panels`、Host `assets.import`（URL 下载 / Iconify SVG 临时文件导入）、`storageDomain`（提供商设置与导入许可记录）、`TypertRemoteService`（Host 代理外部 API，避免 Client 跨域与密钥暴露）、`@chatcut/ui/button`


## 功能定位去重记录

- **已合并：`loudness-kit` → `qc-dispatch`**。两者都属于成片交付质检；响度测量（BS.1770 综合响度、近似真峰值、短时越限）、应用增益修正、导出报告与标尺越限叠层已合并进 `qc-dispatch`，插件统一度更高，用户只开一个质检面板即可。
- **已删除：`review`（审片意见台）**。与既有 `frame-review`（审片批注、Viewer/标尺叠层）定位重复，未提交。
- **保留为独立插件但明确边界：**
  - `frame-review`（审片批注/画布气泡） vs `live-logger`（播放中热键记录场记事件 + CSV 导出）：前者是画面坐标批注，后者是事件流记录，数据与交互不同；
  - `waveform-sync`（多机位波形对齐，前置步骤） vs `multicam-director`（对齐后的多机位实时切换与生成时间线）：顺序互补而非重复；
  - `qc-dispatch`（交付前成片质检/派单） vs `project-doctor`（归档交接前工程体检/打包）：前者看成片，后者看工程素材引用；
  - `watchtower`（文件夹监听自动入库） vs `selects`（导入后逐条过片选片与粗剪）；
  - `delivery-kit`（综合交付/AI 生成/工程导出） vs `stems-export`（多版本分轨音频导出）。


## 测试素材

分组合成测试素材（视频/节拍/多机位/响度/质检演示等）默认生成在 `~/Downloads/chatcut-plugin-test-media/`，使用说明见该目录 `README.md`；需要重新生成时运行：

```bash
python3 scripts/generate-test-media.py
```
