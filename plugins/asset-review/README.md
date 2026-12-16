# asset-review（素材审阅）

- **定位**：审素材 / 原片时的逐帧意见，记录**绑定到素材本身**，不随某次剪辑变化；与成片审阅（`cut-review`）分开。
- **核心思路**：写成原生 asset-target marker（`target: { kind: "asset", assetId }`），不存插件私有存储，AI 可通过原生工具读到。
- **能力范围**：`workspace.panels`、`timeline.item.overlay`、`playback.Player`（独立素材预览）、`selection`、`project.read/update`（Host，经 `typert` Remote）、Host `assets.readFrames`（缩略图）、`locale`

## 面板交互（v0.2）

- **选素材**：顶部缩略图条列出项目内视频/音频素材，有未处理意见的角标显示数量；点击切换审阅对象。默认自动跟随 素材池选中 → 所选片段 → 播放头所在片段，手动点选后以手动为准（再次在素材池选东西会恢复跟随）。
- **展示**：面板内嵌独立 `Player` 预览当前素材（`playback.Player` + 单素材草稿模型，不切主时间线）；支持 播放/暂停、上一帧/下一帧、时间码与帧号、点击/拖动进度条、**意见点标记**（待处理琥珀色 / 已处理绿色，可直接点标记跳到该帧）。
- **标时间点/帧**：播放或逐帧到某一帧，在输入框写意见回车或点「标注当前帧」——记录绑定到该素材 + 该素材帧（`startFrame = 源帧`）。
- **意见列表**：按 全部 / 待处理 / 已处理 筛选；每条显示状态、源时间码、帧号；支持 跳到该帧（驱动面板预览）、标记已处理/重新打开、删除。
- 时间线上有未处理素材意见的片段左上角显示「素审 N」小标（`timeline.item.overlay`）；宿主原生时间线不渲染 asset marker，所以由插件小标提示。

## 数据约定（AI 可读）

- marker `target`：`{ kind: "asset", assetId }`
- marker `startFrame`：**源素材帧号**（素材自己的时钟，不是时间线帧）
- marker `id`：`asset-review:<assetId>:f<sourceFrame>:<uuid>`（id 里带 assetId 与源帧）
- marker `name`：`素材审阅`
- marker `note`：`【素材审阅·待处理】@00:05.12 <意见正文>` / `【素材审阅·已处理】@00:05.12 <意见正文>`（`@时间码` 方便阅读，源帧以 `startFrame` 为准）
- marker `color`：待处理 `yellow`，已处理 `green`

### 怎么让 AI 读 / 改

- 首选 `preview_timeline`：返回条目里 `kind: "marker"`、`scope: "asset"`、带 `assetId`、`startFrame`（源帧）与 `note` 的就是绑定到该素材的审阅意见。
- `manage_markers list` 也能看到这些 marker（note 带 `【素材审阅·…】`，id 里带 `assetId` 与源帧）；改状态用 `manage_markers update` 改 note（保留前缀），删除用 `manage_markers delete`。

## 初版边界

- 预览支持视频与音频素材（视频带音频轨；音频素材显示音频播放）；图片/GIF 等其它素材类型暂不在候选列表里。
- 受宿主 Memory Project 模型限制，asset marker 物理上仍存放在**创建时所在时间线**的 `markers` 数组里：
  - 插件面板与预览会跨全部时间线汇总，所以换时间线看同一素材仍能看到全部意见；
  - AI 的 `preview_timeline` 读的是当前时间线，只有位于该时间线里的 asset marker 会被读到；`manage_markers` 可列出当前时间线里的全部标记。**如果要真正的工程级素材意见存储，需要宿主开放项目级 asset marker / 素材注释契约。**
  - 删除创建时所在的时间线会一并带走这些 asset marker。
- `manage_markers` 对 asset marker 的 `scope` 会显示为 `project`、`itemId: null`；识别素材要看 note 前缀 + marker id 里的 `asset-review:<assetId>:`（或改用 `preview_timeline`）。
- `assets.readFrames` 缩略图对音频素材会失败，界面显示 ♪ 占位。
