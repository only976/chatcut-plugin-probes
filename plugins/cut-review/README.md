# cut-review（成片审阅）

- **定位**：审成片 / 精剪时的批注，和「素材审阅」（`asset-review`）分开。
- **核心思路**：不另存私有数据，直接写进**时间线原生 marker**——AI 用现有的 `manage_markers` / `preview_timeline` 就能读到，也能直接改状态和位置。
- **能力范围**：`workspace.panels`、`playback.editor`、`selection`、`project.read/update`（Host，经 `typert` Remote）、`locale`

## 数据约定（AI 可读）

- marker `id`：`cut-review:<uuid>`（即使用户/AI 改了 note，插件仍能靠 id 找到它）
- marker `name`：`成片审阅`
- marker `note`：`【成片审阅·待处理】<意见正文>` 或 `【成片审阅·已处理】<意见正文>`
- marker `color`：待处理 `red`，已处理 `green`
- marker `target`：
  - `{ kind: "item", itemId }`：**跟随片段**（默认）。`startFrame` 用片段自己的 marker 时钟（视频/音频/GIF 是源素材帧，其他片段是片段内局部帧），由宿主的字幕/剪辑逻辑自动跟随片段移动、裁剪、分割、复制；位置随二次剪辑自动更新。
  - `{ kind: "timeline" }`：**时间点**。`startFrame` 是时间线绝对帧；ripple / 关空隙等剪辑会由宿主自动平移或移除。

### 怎么让 AI 读 / 改

- 读：`manage_markers list`（或 `preview_timeline`），note 里带 `【成片审阅·待处理/已处理】` 的就是审片意见；`scope: "item"` 表示跟随片段。
- 改状态：`manage_markers update` 改 note，把 `待处理` 改成 `已处理`（保留前缀）；插件也兼容只看 `color === "green"` 判已处理。
- 改位置：`manage_markers update` 传 `fromFrame`（时间线帧）；跟随片段的 marker 由工具内部换算成片段源帧。
- 删除：`manage_markers delete`。

## 面板交互

- 打开面板，播放头停在要批注的位置，输入意见回车/点「添加审阅」。
- 方式和位置：`跟随片段`（优先取选中片段，否则取播放头所在的视频片段）/ `时间点`。
- 列表按时间线帧排序，可按 全部 / 待处理 / 已处理 筛选；每条支持 跳转、标记已处理/重新打开、移到播放头（把批注挪到当前播放头）、删除。
- 时间线上直接显示原生 marker：时间点是标尺 chip，跟随片段是片段上的 marker 图标；颜色区分状态。

## 初版边界

- 跟随片段仅支持常量速度、正向的片段；带变速曲线（speed curve）或倒放的片段会自动回退为时间点 marker（避免算错源帧）。
- 若 AI 用 `manage_markers` 改写 note 时去掉了 `【…】` 前缀，插件仍会按 id 前缀识别，状态回退为按 marker 颜色判断，正文取整条 note。
- 批注存在当前时间线的 `markers` 里，随工程持久化；需保留该时间线。
