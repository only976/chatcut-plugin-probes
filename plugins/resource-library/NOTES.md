# resource-library 实测与设计记录

## 2026-12 外部资源库调研

- **Openverse**：免 Key（实测响应头匿名额度约 100 req/min、1000 req/day），返回 CC 许可、作者、来源页、attribution、缩略图/音频直链；字段最适合做统一许可模型；不聚合视频。
- **Pexels**：免费 Key，默认 200 req/h、20,000 req/月；照片/视频质量高；Pexels License 可商用无需署名；视频返回多规格 `video_files`。
- **Pixabay**：免费 Key，默认 100 req/60s；图片/视频；文档要求结果缓存 24h、禁止永久热链；视频 `videos` 含 large/medium/small/tiny 规格。
- **Freesound**：免费 Key，默认 60 req/min、2000 req/day；搜索/预览可用 API Key，原始文件下载需 OAuth2；首版导入高音质预览 MP3。
- **Iconify**：免 Key 开放 API；`/search` + `/collections?prefix=` 返回图标集作者与 SPDX 许可；适合 SVG 图标导入（Host 下载 SVG 到临时文件后按本地文件导入，避免远程 URL 下载器不识别）。
- **未纳入首版**：Unsplash（Demo 50 req/h、生产需审批，API 条款要求热链图片 + UTM，和本地导入模式冲突）；商业图库（Getty/Shutterstock/Envato 等）无免费公开 API；NASA/Smithsonian/Wikimedia/Internet Archive 后续可按同一 Provider 接口追加。

## 待真机验证

- 各 API Key 在桌面端 Host `fetch` 环境下的实际连通性（Node fetch 对 Openverse/Iconify 已实测 200，其余需要真实 Key）。
- `assets.import({ source: { type: "url" }, type })` 对 Pexels/Pixabay/Openverse 直链的下载兼容性（尤其 Pexels 视频 CDN、Pixabay 视频 CDN）。
- `storageDomain` 以 `"global"` 为键保存跨项目提供商设置的持久性；如宿主按项目隔离，需要改用其他全局存储或提示用户每个项目配置。

## 真机实测发现

1. **`assets.import({ source: { type: "url" } })` 不能同时传 `type`（0.1.1 修复）**
   - 现象：Openverse 图片导入报错 `URL imports detect downloaded media; source type and dimensions are only supported for file imports`。
   - 原因：`AssetImportInput` 的 `type` / `width` / `height` / `duration` 仅适用于 `source.type === "file"`；URL 导入由宿主自动探测下载后的媒体类型。
   - 修复：URL 导入只传 `{ source: { type: "url", url }, name }`；Iconify SVG 仍下载到临时文件后按 `{ source: { type: "file", path }, type: "svg", name }` 导入。

2. **导入体验割裂与重复下载（0.2.0 修复）**
   - 真机观察：`assets.import({source:{type:"url"}})` 会把同样的 Openverse 图片在项目 `media/` 中落成两个不同 assetId 的副本（`fc1d...-_.jpg` 与 `2f54...-_.jpg`），且面板只有一次性 toast，用户感觉“只是下载了，没导入”；没有本地缓存目录与导入记录。
   - 原因：之前每次导入都直接走宿主 URL 下载 + 每次新 assetId 插入；插件侧没有缓存索引/项目去重，也没有“已导入”可追溯列表。
   - 方案（0.2.0）：Host 自己下载到平台缓存目录（`~/Library/Caches/ChatCut/resource-library` 等），流式计算 SHA-256、写 `<sha256>.<ext>` + `<sha256>.json` sidecar，storageDomain `cache` 表按 provider/sourceId/url 建索引；导入时先查 `imports` 表项目键 `${projectId}:${cacheKey}`，命中且 assetId 仍在项目内则返回 `reused: true`，不再下载也不再插入；未命中则用缓存本地文件 `assets.import({source:{type:"file", path}})` 进入素材池并写入导入记录。设置页显示缓存目录/占用/清空；新增「已导入」页展示当前项目导入记录（缩略图、许可、署名、assetId）。
   - 仍待在真实 app 中验证：`storageDomain` 新增 `cache` 表与旧 `imports` 记录的兼容读写、清除缓存后再次导入行为、并行 4 路导入本地文件时的宿主队列表现。

## 业界开源参考与 v0.3.0 能力补齐

调研了以下开源/公开仓库的交互能力（2026-12 查看 README/源码结构）：

- **BlenderKit/BlenderKit**（GPL，Blender 资产商店插件）：搜索/分类/许可筛选、收藏与评分、下载队列与步骤进度/取消重试、变体规格、拖拽落地、错误诊断与日志。
- **iconify/iconify-figma**（公开代码/文档）：图标集列表、收藏与最近、按分类/网格/许可过滤、无限滚动虚拟列表、多选与快速导入、许可/署名详情、颜色样式与拖放。
- **rubix-studios-pty-ltd/payload-media**（MIT，CMS 素材插件）：多提供商（Unsplash/Pexels/Pixabay/Openverse）统一搜索、按提供商/许可过滤、可选保存作者/来源/许可元数据、服务端密钥/限流/缓存、Unsplash 下载追踪、Openverse OAuth 注册。
- **cosmicjs/cosmic-media-extension**（MIT）：Photos/Videos/Vectors/Illustrations/GIFs 多 Tab 搜索、服务密钥配置、结果保存到项目。
- **aivrar/mediabuddy**（MIT）：多源搜索、按提供商游标分页、批量并发下载、本地库 SQLite、元数据/标签/来源记录、设置里 Test & save。
- **Erehr/curio**（GPL，Eagle 风格本地资产库）：网格/瀑布流/列表、收藏/标签/智能文件夹、哈希/感知去重、批量导入、收藏/最近、缺失/离线状态。

据此 v0.3.0 补齐的「成熟产品基础面」：
1. 多来源聚合搜索（「全部来源」与单提供商切换，部分来源失败不拖垮其它来源，结果交错排序）；
2. 类型 + 仅可商用 + 构图方向 + 时长范围筛选；搜索历史；无限滚动自动加载；
3. 收藏系统（卡片/详情爱心，持久化到 localStorage）+「素材库」页（已导入 / 收藏双 Tab）；
4. 并保持 0.2.0 已有：Provider 开关/Key/Test & save/自动保存、下载缓存目录与 SHA-256 索引、项目内去重复用、4 路并行导入/多选批量、悬浮预览、音频波形占位、备案许可/署名复制。
5. 拖入时间线（0.4.0 已支持）：公开契约的 `ctx.drag.actions.prepare([{kind:"asset", assetId}], signal)` 会把已有项目素材打包成与 Media Pool 相同的 `LibraryAssetDragData` 拖拽载荷，时间线原生外部素材 drop 逻辑可接收并放置；插件在已导入卡片/导入完成状态/详情弹窗提供拖拽手柄。限制：`prepare` 只接受当前项目已有 `assetId`，因此未导入的搜索结果必须先导入（或不支持直接从远端 URL 拖拽）。
6. 明确不纳入本轮：AI 视觉打标（Florence-2 等本地模型）、本地 REST/MCP 自动化接口、素材上传/社区评分、付费商业图库接入。

## 0.4.1 真机反馈修复

- 用户截图右上只有「提供商设置」且卡片快捷导入全局禁用，属于 0.1.x 旧安装包（0.2.0 起已改为按素材独立 importStates 并行导入；0.3.0 起头部为「素材库 / 设置」）。新增头部版本号 v0.4.1 便于确认已更新。
- 修复详情弹窗在 `importing` 时禁用关闭按钮/遮罩的问题：现在任意关闭入口与 Esc 都可用，导入仍在后台继续并在完成时通过 toast 与刷新更新导入记录/卡片状态。

## 0.4.2 交互收敛

- 移除卡片悬停放大弹窗（hoverPreview）与缩略图 hover scale：悬停弹窗会盖住相邻卡片并与拖拽准备/拖拽起点竞争，用户反馈预览会放大且与「拖入时间线」冲突；现在卡片内保持静态缩略图，点击卡片进入详情预览/播放/试听。
- `DragToTimelineHandle` 增加 `onPointerDown` 阻止冒泡，准备中显示「准备中…」，准备完成后才可拖拽；避免拖拽手势被卡片点击/悬浮逻辑打断。

## 0.4.3 设计语言对齐与来源链接 + 并发存储修复

- 参照内置 Media Pool（`asset-tile-styles.ts` / `asset-card.tsx` / `toolbar.tsx`）：统一为紧凑文字工具栏 tabs、无卡片外框的 16:9 缩略图瓦片（`rounded-control` + 1px divider 边框、悬停/选中描边、`bg-popover/88` 时长徽标、标题+元信息在瓦片下方）；设置页使用 `rounded-control` 卡片。
- 免 API Key 提供商（Openverse、Iconify）在设置页也显示官网与接口文档链接；新增「更多素材站（外链直达）」区块（Mixkit / Coverr / Videvo / Unsplash / BBC Sound Effects / Free Music Archive），标注类型与许可提示。
- 真机报错修复：多来源并行搜索时多个 `remote.search` 同时进入 Host 的 `readConfig()` → `storageDomain.open(spec)`，触发 `domain 'chatcut_resource_library' is already open`（搜索页提示「1 个来源失败: Iconify」）。现在 Host 用 `storageTail` 队列串行化所有 storageDomain open/operation/close，覆盖并行搜索、导入后并行刷新 imports/cache、并行导入等所有路径。

## 0.5.0 API Key 链路核查（2026-12-16）

| 来源 | 核查结果 | 接入方式 |
| --- | --- | --- |
| Pexels | **官方 API 页明示新 Key 发放暂停（2026-09-30 起，无时间表）**；已有 Key 仍可调用，200 req/h、20k/月不变 | 保留提供商但设置页显示暂停提示，链接改为「查看官方说明」，placeholder 改为「已有 Pexels API Key」 |
| Pixabay | 官方 API 文档页仍正常（登录/注册后显示 key），未见暂停公告（有社区传闻但官方无通知） | 保留 API Key 接入，获取链接指向 docs 页 |
| Freesound | `/apiv2/apply/` 可访问（未登录跳登录），需先注册/登录 Freesound 账号再申请 API 凭证 | 保留 API Key 接入，原始文件下载仍需 OAuth2（预览导入） |
| Openverse | 免 Key 可用（匿名约 100/min、1000/day）；官网改为 openverse.org，文档 docs.openverse.org | 保留免 Key 接入，OAuth 可选 |
| Iconify | 免 Key 官方 API 可用 | 保留免 Key 接入 |
| Unsplash | 开发者页可注册应用获取 Access Key；Demo 50 req/h、生产 1000 req/h 需申请；API 要求 hotlink 显示、署名与 download_location 下载追踪 | 0.5.0 新增提供商：搜索图片，展示 API 返回的 hotlink URL；导入前调用 photo detail + download_location；署名/链接带 UTM |
| Jamendo | 开发者门户需注册后申请 client_id（仍有 OAuth 授权流程） | 暂未接入（外部链接/后续可加音乐） |

同时提供无 API/条款受限站点外链：Mixkit、Coverr、Videvo、BBC Sound Effects、Free Music Archive。

## 0.5.1 Pixabay 访问受限（Cloudflare）排查

- 现场核查（2026-12-16）：`https://pixabay.com/api/docs/` 返回 200 且页面仍显示登录后可见 key；`https://pixabay.com/accounts/login/?next=/api/docs/`、`https://pixabay.com/zh/api/docs/`、`https://pixabay.com/` 对非浏览器请求返回 403 `Just a moment...`（Cloudflare 挑战）。`https://pixabay.com/api/?key=invalid...` 返回 400 `[ERROR 400] Invalid or missing API key`。公开 issue（MoneyPrinterTurbo #1136）也报告 Pixabay API 返回 429 + Cloudflare `Just a moment...` HTML。
- 结论：用户看到的「访问受限」不是插件封禁也不是 Key 失效，而是 Pixabay 的 Cloudflare 人机验证/区域网络限制，浏览器登录/注册页与 API 请求都可能被临时拦截；图片 CDN `cdn.pixabay.com` 正常。
- 修复：`fetchJson` 改为先读文本再解析 JSON，识别 Cloudflare 挑战页（403/429/200 HTML）并给出明确中文提示（含域名与 HTTP 状态，说明不是 Key 问题）；`invalid api key` 类 400 统一提示「API Key 无效或未填写」。设置页 Pixabay 卡片增加取 Key 路径与受限说明。`plugin.json` 描述补上 Unsplash。

## 0.6.0 视频缩略图/预览策略 + 来源筛选语义

- **来源 chips 是筛选器**：`selectProvider` 不再清空 `query/kind/orientation/duration/commercialOnly`；移除 `[activeId]` 重置 effect；点击来源时若已有搜索结果，按新来源范围（`performSearch({ providerId })`）保留关键词与筛选重跑搜索；新来源不支持当前 kind 时才回退 `all`。最近搜索、切类型、切筛选行为不变。
- **Pixabay 视频全黑根因**：2026-12 实测 `GET /api/videos/` 的每个 hit 不再有顶层 `picture_id`（旧代码用它拼 Vimeo 640×360 缩略图，所以 `thumbnailUrl` 为空 → 卡片黑底图标），改为返回 `videos.{large,medium,small,tiny}.thumbnail`（如 `..._tiny.jpg` 720×1280 264KB，可直接加载）。现在优先取最小清晰度的 `thumbnail`，旧 `picture_id` 保留兜底；所有卡片在无图且有 `previewUrl` 时用 `<video preload="metadata" src="...#t=0.1">` 显示首帧。
- **预览清晰度策略**：实测 Pixabay 视频 `large` 常为 4K/8K（例：2160×3840 20s 211MB），旧逻辑 `variants.find(width>=640)` 从 large 开始找 → 预览选中超大文件，播放慢/卡顿导致观感差；Pexels 旧逻辑选最小 ≥480 → 常是 640×360 糊。现在 `pickPreviewVariant(targetLongEdge=1280)` 在 MP4 里选长边 ≥1280 的最小档，否则选最大档：Pixabay 通常选中 `tiny`/`small`（720p 级），Pexels 选中 1280×720 HD。
- **导入默认规格**：视频按长边接近 1920 选默认（Pixabay 即 `small` 1080p 档，而不是默认 4K 大文件），详情下拉仍可手动选任意规格；`importAsset` 记录可选 `previewUrl` 供已导入卡片无缩略图时兜底。

## 0.6.1 原位悬停预览 + 拖拽准备重试

- 悬停预览在 0.4.2 为消除「放大遮挡 + 与拖拽冲突」被整体移除；0.6.1 以不放大、不弹浮层的方式恢复：`HoverableMedia` 包装搜索结果/收藏/已导入三类瓦片，仅视频在悬停 180ms 后在瓦片内原位挂载 `HoverVideo`（muted/loop/playsInline/autoPlay、pointer-events-none、z-10 覆盖在静态缩略图之上、onPlaying 后淡入；离开/出错即卸载或回退缩略图）。不改变瓦片尺寸、不遮住相邻卡片；拖拽手柄在瓦片下方卡片正文中，指针移向手柄即触发父级 pointerleave 停止预览，因此不会与拖拽竞争。
- `DragToTimelineHandle` 的 `prepare()` 增加最多 12 次 × 250ms 的失败重试：刚导入的素材在 Host 返回 assetId 后可能尚未同步到 renderer project store，旧逻辑一次失败即永久停用拖拽并显示「准备中…」。
- 拖到时间线仍走公开 `ctx.drag`（与内置 Media Pool 同一条 HTML5 drag 通道：`buildLibraryAssetDrag` + `beginLocalDrag` + `ASSET_DRAG_MIME`）；可拖动的是已进入当前项目素材池的 asset（已导入卡片、详情导入后、搜索结果导入成功后），未导入远程结果受公开契约限制（DragItem 只接受已有项目 asset 或 File）需先导入。

## 0.6.2 瓦片整体可拖入时间线 + 未导入拖动提示

- 用户反馈「拖动没有生效」：检查 ChatCut Dev 项目与插件存储，当前项目里只有 0.3 时代的旧 Openverse 导入记录（无 projectId/assetId，已被 listImports 过滤），0.4+ 之后没有新的 import 记录 —— 即用户拖的是搜索结果卡片本身。远程结果不是项目 asset，`ctx.drag.actions.prepare` 只接受已有项目 asset 或本地 File，拖起来原本完全没有反应。
- 改进：抽出 `usePreparedAssetDrag`（保留准备失败重试）；`HoverableMedia`（三类瓦片：已导入/收藏/搜索结果）自身变为可拖拽面，已导入的 asset（当前会话导入状态或 `importsList` 里按 provider+sourceId 查到的 assetId）可直接按住缩略图拖到时间线；拖拽开始时停止悬停预览。未导入的瓦片 `draggable=true`，dragstart 时 `preventDefault()` 并 toast「先点导入加入素材池，导入后可直接把卡片拖到时间线」。
- `DragToTimelineHandle` 复用同一 hook，行为不变。
