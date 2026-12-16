# resource-library（素材资源库）

- **用户故事**：不想离开 ChatCut 到处切图库/视频库/音效库。面板里像 Cherry Studio 一样管理外部素材提供商：勾选启用来源、填写各自的 API Key、测试连接；在搜索页按关键词 + 类型（图片/视频/音频/图标）+「仅可商用」筛选，查看缩略图/预览/时长/尺寸/作者/许可徽标，点开详情看许可与建议署名文本，选导入规格后一键导入素材池；来源、许可与署名记录随项目保存。
- **内置提供商**：
  - `Openverse`（免 Key；图片/音频，CC0/CC-BY/CC-BY-SA/CC-BY-NC 等，逐条返回许可与署名）；
  - `Pexels`（API Key；图片/视频，Pexels License；默认 200 req/h、20k req/月）；
  - `Pixabay`（API Key；图片/视频，Pixabay Content License；默认 100 req/60s）；
  - `Freesound`（API Key；音效/环境声；导入高音质预览 MP3，原始文件需 OAuth2）；
  - `Iconify`（免 Key；开源图标 SVG，按图标集返回 SPDX 许可）。
- **设置页体验**：提供商卡片支持开关启用、密码框填写/显示 API Key、直达获取 Key 与接口文档链接、测试连接（显示延迟/错误）、修改自动保存；API Key 只存在本机插件 `storageDomain`，不随插件分发。
- **检索体验**：多来源聚合「全部来源」+ 单提供商 chips 切换；搜索框 Enter/点击搜索；类型分段筛选 + 仅可商用 + 构图方向（横向/竖向/方形）+ 时长范围（15s 内 / 15–60s / 60s+）；最近搜索历史 chips；无限滚动（IntersectionObserver 自动加载 + 手动加载更多兜底）；首屏推荐关键词；加载骨架/空结果/错误提示；密钥缺失时一键跳转设置；部分来源失败时保留其它来源结果并提示；卡片悬停 320ms 弹出悬浮预览（图片/图标大图、视频静音自动播放预览、音频波形图），移开关闭。
- **素材详情与导入**：结果卡片右下角有「导入」快捷按钮（默认规格直接导入素材池，无需打开详情）；卡片右上角勾选框多选后出现「并行导入」批量条，最多 4 路并发导入并逐项显示「导入中/已导入/已复用/重试」；单卡片多次点击互不阻塞；点卡片仍可打开详情；图片/视频/图标预览；音频卡片与详情用波形频谱可视化 + 音频图标占位，详情可试听；显示作者、来源页、尺寸/时长/格式/大小、许可徽标、建议署名（可复制）、许可原文链接；多规格素材（Pexels/Pixabay）可选分辨率/规格；导入后保存来源与许可快照到 `imports` 表；Iconify 图标下载 SVG 到临时文件后按本地 svg 导入。
- **本地缓存与去重（0.2.0）**：外部文件先下载到本地缓存目录（macOS `~/Library/Caches/ChatCut/resource-library`，Linux `~/.cache/chatcut/resource-library`，Windows `%LOCALAPPDATA%/ChatCut/resource-library-cache`，可用 `CHATCUT_RESOURCE_CACHE_DIR` 覆盖），按内容 SHA-256 命名并写 sidecar JSON；同一素材 URL 再次导入直接命中缓存；同一项目重复导入同一素材直接复用已有素材池 assetId，不重复下载也不创建重复副本。设置页「下载缓存」卡片显示缓存目录/文件数/占用空间，支持复制路径、刷新与清空缓存。
- **素材库页**：面板头部「素材库」入口包含「已导入 N」与「收藏 M」两个 tab：已导入列出当前项目通过资源库导入的素材卡片（缩略图/音频波形、标题、提供商、规格、导入时间、许可徽标、素材 ID、署名复制、来源页）；收藏支持卡片/详情爱心收藏（本机 localStorage 持久化），可取消收藏、查看详情、直接导入；让导入结果在插件内可见可追溯，而不是只弹一条 toast。
- **版本 0.3.0 能力补齐**：见 [NOTES.md](./NOTES.md) 的「业界开源参考」：多来源聚合搜索、方向/时长筛选、搜索历史、无限滚动、收藏与素材库双 Tab、缓存/去重/并行导入/悬浮预览。
- **弹窗与并行导入（0.4.1）**：详情弹窗随时可关闭（右上角、底部「关闭」、点击遮罩、Esc 均可），导入进行中关闭不会阻断后台导入，完成后仍会 toast 提示并更新素材库/卡片状态；卡片快捷导入按素材独立状态并行，单个导入中其他卡片仍可导入。
- **拖入时间线（0.4.0）**：注入 `ctx.drag` 后，素材库「已导入」卡片、搜索结果导入完成后的卡片、收藏已导入卡片以及详情弹窗在导入后会显示「⋮⋮ 拖入时间线」拖拽手柄；通过 `drag.actions.prepare([{ kind: "asset", assetId }])` 准备原生 asset 拖拽载荷（与 Media Pool 拖拽同一通道），可直接拖到时间线轨道放置。未导入的搜索结果需先导入素材池才能拖拽（`prepare` 只接受当前项目已有 assetId）。
- **能力范围**：`workspace.panels`、Host `assets.import`（本地缓存文件导入）、`project.read`、`storageDomain`（设置/导入记录/缓存索引）、`TypertRemoteService`、`@chatcut/ui/button`。
- **已知边界 / 限流**：各平台接口额度与条款以官方为准（Openverse 匿名约 100/min、1000/day；Pexels 200/h、20k/月；Pixabay 100/60s 且要求缓存 24h；Freesound 60/min、2000/day）；Freesound 原始文件下载需 OAuth2，首版仅导入预览 MP3；平台类授权素材（如 Pexels/Pixabay）不可原样转售；CC-BY-SA/需署名素材请保留署名记录。
- **安全边界**：外部 API 请求全部走 Host `@Remote`，Client 不直接跨域请求第三方 API；仅允许 `https://` 素材地址，Iconify 仅允许 `api.iconify.design` 下载 SVG；导入时会记录许可快照。URL 导入不传显式 `type`（由宿主探测媒体类型），本地 SVG 文件导入才传 `type: "svg"`。
