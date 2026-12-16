# asset-review（素材审阅）

- **定位**：审素材 / 原片时的意见，记录**绑定到素材本身**，不随某次剪辑变化；与成片审阅（`cut-review`）分开。
- **核心思路**：写成原生 asset-target marker（`target: { kind: "asset", assetId }`），不存插件私有存储，AI 可通过原生工具读到。
- **能力范围**：`workspace.panels`、`timeline.item.overlay`、`playback.editor`、`selection`、`project.read/update`（Host，经 `typert` Remote）、`locale`

## 数据约定（AI 可读）

- marker `id`：`asset-review:<assetId>:<uuid>`（id 里就带 assetId）
- marker `name`：`素材审阅`
- marker `note`：`【素材审阅·待处理】<意见正文>` 或 `【素材审阅·已处理】<意见正文>`
- marker `color`：待处理 `yellow`，已处理 `green`
- marker `target`：`{ kind: "asset", assetId }`（宿主编辑/ripple 不动 asset marker；素材被删除时由宿主清理）

### 怎么让 AI 读 / 改

- 首选 `preview_timeline`：返回条目里 `kind: "marker"`、`scope: "asset"`、带 `assetId` 与 `note` 的，就是绑定到该素材的审阅意见。
- `manage_markers list` 也能看到这些 marker（note 带 `【素材审阅·…】`，marker id 里带 `assetId`）；改状态用 `manage_markers update` 改 note（保留前缀），删除用 `manage_markers delete`。

## 面板交互

- 当前审阅的素材自动取：素材池选中 → 所选片段的素材 → 播放头所在片段的素材；也可以在面板顶部下拉框手动切换素材（候选为工程内视频/音频/图片等素材）。
- 输入意见回车/点「添加审阅」：写入当前时间线的 asset marker。
- 面板按素材汇总**所有时间线**里绑定到它的审阅意见（跨时间线共用）；支持 全部 / 待处理 / 已处理 筛选、标记已处理/重新打开、删除。
- 时间线上有未处理素材意见的片段左上角显示「素审 N」小标（`timeline.item.overlay`）；宿主原生时间线不渲染 asset marker，所以由插件小标提示。

## 初版边界

- 受宿主 Memory Project 模型限制，asset marker 物理上仍存放在**创建时所在时间线**的 `markers` 数组里：
  - 插件面板会跨全部时间线读取汇总，所以换时间线看同一素材仍能看到全部意见；
  - AI 的 `preview_timeline` 读的是当前时间线，只有位于该时间线里的 asset marker 会被读到；`manage_markers` 可列出当前时间线里的全部标记。**如果要真正的工程级素材意见存储，需要宿主开放项目级 asset marker / 素材注释契约。**
  - 删除创建时所在的时间线会一并带走这些 asset marker。
- `manage_markers` 对 asset marker 的 `scope` 会显示为 `project`、`itemId: null`；识别素材要看 note 前缀 + marker id 里的 `asset-review:<assetId>:`（或改用 `preview_timeline`）。
