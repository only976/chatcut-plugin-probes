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
