# asset-review（素材审阅 v0.4.0）

- **定位**：审素材 / 原片时的逐帧意见，记录**绑定到素材本身**，不随某次剪辑变化；与成片审阅（`cut-review`）分开。
- **核心思路**：写成原生 asset-target marker（`target: { kind: "asset", assetId }`），不存插件私有存储，AI 可通过原生工具读到。
- **能力范围**：`workspace.panels`、`timeline.item.overlay`、`playback.Player`（独立素材预览）、`selection`、`ctx.sessions`（交给 AI 修改）、`project.read/update`（Host，经 `typert` Remote）、Host `assets.readFrames`（缩略图）、`locale`

## 界面与交互（对标 Frame.io / SyncSketch）

- **响应式布局（面板内不产生整页纵向滚动）**：宽 ≥ 900 且高 ≥ 440 时三栏（素材列表｜预览｜意见栏）；宽 ≥ 620 且高 ≥ 400 时两栏（顶部素材条 + 预览｜意见栏）；更窄/更矮时单列紧凑布局：预览框高度按可用高度收缩，播放控制与进度条始终可见，意见列表在内部滚动。
- **选素材**：素材卡片带缩略图、时长、状态（`未审 / 待处理 N / 已清`）和待处理数字角标；默认自动跟随 素材池选中 → 所选片段 → 播放头片段，手动点选后以手动为准（再次在素材池选中会恢复跟随）。
- **预览与逐帧**：面板内嵌独立 `Player`（单素材草稿模型，不切主时间线）；播放/暂停（▶ / ❚❚）、上一帧/下一帧、时间码 + 帧号、可点击也可按住拖动的进度条；进度条上显示所有帧批注点（待处理琥珀色 / 已处理绿色，当前选中带蓝圈），点击跳帧。
- **画面打点（anchored pin）**：点「◎ 在画面上点位置」→ 在预览画面上点击落点 → 写入批注；当前帧有位置的批注以小圆点编号显示在画面上（待处理琥珀色 / 已处理绿色），点击圆点或卡片高亮联动。预览框保持合成比例，位置坐标归一化（0–1）。
- **批注类型**：
  - 帧批注：绑定当前预览帧（源帧），可附带画面位置。
  - 整条素材意见：勾选「整条素材」后不绑定帧、不挂画面位置，显示在意见栏顶部（对应 Frame.io 的时间戳开关 / SyncSketch 的 General Note）。
- **意见栏**：状态进度（待处理/已处理/完成进度条）、全部/待处理/已处理筛选、关键词搜索；卡片显示 编号、状态、源时间码、帧号、去重后的序号 / 画面位置标记；点击卡片跳到该帧并选中；支持 标记已处理/重新打开、删除。新增/修改状态后预览不重置位置。
- **键盘快捷键**（焦点不在输入框时）：`空格` 播放/暂停 · `←/→` 逐帧 · `↑/↓` 上/下一条帧批注 · `N` 聚焦意见输入框。
- **时间线提示**：有未处理素材意见的片段左上角显示「素审 N」小标（`timeline.item.overlay`）；宿主原生时间线不渲染 asset marker，所以由插件小标提示。

## 交给 AI 按标注修改（0.4.0）

- 面板头部「交给 AI 修改 (N)」把**当前素材的待处理标注**（含整条素材意见）打包发送给 ChatCut AI 对话（`ctx.sessions`：可选已有项目对话，或「＋ 新建对话」）。
- 发送内容包含：素材名 / assetId / 类型 / 时长 / 分辨率 / 帧率；当前时间线引用该素材的片段与时间线帧范围；每条标注的源时间码、源帧、归一化画面位置 `pin(x,y)`、正文与 `markerId`。
- 指令要求 AI：用原生工具先按源帧 ↔ 时间线帧定位画面，再逐条修改；无法完成的要说明原因；完成后用 `manage_markers update` 把对应 marker note 前缀「【素材审阅·待处理】」改为「【素材审阅·已处理】」（保留 `@时间码`、`#pin=…`、正文），颜色改 `green`，最后中文逐条汇报。
- 因此标注本身始终是 AI 可读的原生 marker；即使 AI 不看 marker，派单 prompt 里也带完整标注清单。

## 数据约定（AI 可读）

- marker `target`：`{ kind: "asset", assetId }`
- marker `startFrame`：**源素材帧号**（整条素材意见为 0）
- marker `id`：`asset-review:<assetId>:f<sourceFrame>:<uuid>`（整条素材为 `asset-review:<assetId>:g:<uuid>`）
- marker `name`：`素材审阅`
- marker `note`：
  - 帧批注：`【素材审阅·待处理】@00:05.04 #pin=0.48,0.62 正文`（`@时间码` 便于阅读，源帧以 `startFrame` 为准；`#pin=x,y` 为归一化画面位置，可省略）
  - 整条素材：`【素材审阅·待处理】正文`
  - 已处理时把 `待处理` 换成 `已处理`
- marker `color`：待处理 `yellow`，已处理 `green`

### 怎么让 AI 读 / 改

- 首选 `preview_timeline`：返回条目里 `kind: "marker"`、`scope: "asset"`、带 `assetId`、`startFrame`（源帧）与 `note` 的就是绑定到该素材的审阅意见。
- `manage_markers list` 也能看到这些 marker（note 带 `【素材审阅·…】`，id 里带 `assetId` 与源帧）；改状态用 `manage_markers update` 改 note（保留前缀），删除用 `manage_markers delete`。

## 初版边界

- 预览支持视频与音频素材（视频带音频轨；音频素材显示音频播放）；图片/GIF 等其它素材类型暂不在候选列表里。
- 画面位置坐标相对预览画面（Player 容器，按合成比例）记录，不随不同预览尺寸重新投影到裁剪后的视频内容区域。
- 受宿主 Memory Project 模型限制，asset marker 物理上仍存放在**创建时所在时间线**的 `markers` 数组里：
  - 插件面板与预览会跨全部时间线汇总，所以换时间线看同一素材仍能看到全部意见；
  - AI 的 `preview_timeline` 读的是当前时间线，只有位于该时间线里的 asset marker 会被读到；`manage_markers` 可列出当前时间线里的全部标记。**如果要真正的工程级素材意见存储，需要宿主开放项目级 asset marker / 素材注释契约。**
  - 删除创建时所在的时间线会一并带走这些 asset marker。
- `manage_markers` 对 asset marker 的 `scope` 会显示为 `project`、`itemId: null`；识别素材要看 note 前缀 + marker id 里的 `asset-review:<assetId>:`（或改用 `preview_timeline`）。
- `assets.readFrames` 缩略图对音频素材会失败，界面显示 ♪ 占位。
