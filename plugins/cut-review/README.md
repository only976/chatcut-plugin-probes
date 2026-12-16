# cut-review（成片审阅 v0.3.1）

- **定位**：审成片 / 精剪时的批注，和「素材审阅」（`asset-review`）分开；使用主 Viewer + 时间线，不另做独立预览。
- **核心思路**：不另存私有数据，直接写进**时间线原生 marker**——AI 用现有的 `manage_markers` / `preview_timeline` 就能读到，也能直接改状态和位置。
- **能力范围**：`workspace.panels`、`viewer.overlay`、`playback.editor`、`selection`、`ctx.sessions`（交给 AI 修改）、`project.read/update`（Host，经 `typert` Remote）、`locale`

## 界面与交互（对标 Frame.io / SyncSketch）

- **画面打点（`viewer.overlay`）**：点意见栏里的「◎ 在画面上点位置」→ 主 Viewer 画面出现十字光标遮罩与提示 → 点击画面落点（此过程会暂停主时间线）→ 自动回到输入框；提交后批注带归一化画面坐标。当主 Viewer 播放头停在该批注帧时，画面上显示带编号的圆点（待处理红色 / 已处理绿色，选中项带蓝圈），点圆点可与意见卡片联动。坐标与字号按 Viewer 宽度等比缩放（composition pixels）。
- **批注栏（`workspace.panels`）**：宽屏（≥ 720px）时为 列表｜批注编辑 两栏，窄屏单列紧凑布局（面板内不整页滚动，意见列表在内部滚动，编辑框始终可见）；头部显示 待处理/已处理 数量与处理进度条；筛选（全部/待处理/已处理）+ 关键词搜索；卡片显示 `#编号`、状态、时间线时间码、帧号、锚定方式（跟随片段：片段名 / 时间点）、画面位置标记、裁剪后不可见提示；点击卡片会选中并跳转到该帧，支持 跳转、标记已处理/重新打开、移到播放头（把批注挪到当前播放头，跟随片段的会换算源帧）、删除。
- **批注编辑**：显示当前播放头时间码/帧号 / 锚定切换（跟随片段 / 时间点）；默认整帧（多行文本，Enter 提交、Shift+Enter 换行）；`◎ 在画面上点位置` 进入画面打点；播放头移动会作废尚未提交的落点，避免批注帧和落点不一致。
- **键盘快捷键**（焦点不在输入框时）：`↑/↓` 上/下一条意见并跳转 · `N` 聚焦意见输入框。
- **时间线原生显示**：批注本身就是原生 marker——时间点批注显示为标尺 chip，跟随片段批注显示为片段上的 marker 图标；颜色区分状态（待处理红 / 已处理绿）。

## 交给 AI 按批注修改（0.3.0）

- 头部「交给 AI 修改 (N)」把当前时间线的**待处理批注**打包发送给 ChatCut AI 对话（`ctx.sessions`：可选已有项目对话，或「＋ 新建对话」）。
- 发送内容包含：时间线名 / timelineId / 帧率；每条批注的锚定方式（跟随片段 + 片段名 / 时间点）、时间线时间码与帧号、归一化画面位置 `pin(x,y)`、是否当前裁剪后不可见、正文与 `markerId`。
- 指令要求 AI：用原生工具定位并逐条修改；无法完成的说明原因，不删除 marker；完成后用 `manage_markers update` 把 note 前缀「【成片审阅·待处理】」改为「【成片审阅·已处理】」（保留 `#pin=…`、正文），颜色改 `green`，再中文逐条汇报。
- 原有「AI 直接用 `manage_markers` / `preview_timeline` 读写 marker」的方式保持不变；派单只是把批注清单和回写规则显式交给 AI，避免 AI 需要自己猜哪些批注待处理。

## 0.3.1 宽屏两栏布局修复

- 宽屏两栏的列宽改为内联 `gridTemplateColumns`，不再依赖宿主 Tailwind 不会扫描到的任意类 `grid-cols-[minmax(0,1fr)_320px]`，最大化面板后意见列表与编辑区不再竖排挤压。

## 数据约定（AI 可读）

- marker `id`：`cut-review:<uuid>`（即使用户/AI 改了 note，插件仍能靠 id 找到它）
- marker `name`：`成片审阅`
- marker `note`：
  - `【成片审阅·待处理】<意见正文>`
  - `【成片审阅·待处理】#pin=0.48,0.62 <意见正文>`（`#pin=x,y` 为 Viewer 画面归一化坐标，可省略）
  - `【成片审阅·已处理】…`（已处理时替换状态词）
- marker `color`：待处理 `red`，已处理 `green`
- marker `target`：
  - `{ kind: "item", itemId }`：**跟随片段**（默认）。`startFrame` 用片段自己的 marker 时钟（视频/音频/GIF 是源素材帧，其他片段是片段内局部帧），由宿主的剪辑逻辑自动跟随片段移动、裁剪、分割、复制；位置随二次剪辑自动更新。
  - `{ kind: "timeline" }`：**时间点**。`startFrame` 是时间线绝对帧；ripple / 关空隙等剪辑会由宿主自动平移或移除。

### 怎么让 AI 读 / 改

- 读：`manage_markers list`（或 `preview_timeline`），note 里带 `【成片审阅·待处理/已处理】` 的就是审片意见；`scope: "item"` 表示跟随片段；`#pin=x,y` 表示画面落点。
- 改状态：`manage_markers update` 改 note，把 `待处理` 改成 `已处理`（保留前缀与 `#pin=…`）；插件也兼容只看 `color === "green"` 判已处理。
- 改位置：`manage_markers update` 传 `fromFrame`（时间线帧）；跟随片段的 marker 由工具内部换算成片段源帧。
- 删除：`manage_markers delete`。

## 初版边界

- 跟随片段仅支持常量速度、正向的片段；带变速曲线（speed curve）或倒放的片段会自动回退为时间点 marker（避免算错源帧）；已有跟随片段批注若在变速/倒放片段上，位置显示按常量速度近似换算。
- 画面打点为持久显示在对应帧的 Viewer 叠加层；播放经过该帧时会短暂显示（与原生 marker 一致），不会影响导出画面。
- 若 AI 用 `manage_markers` 改写 note 时去掉了 `【…】` 前缀，插件仍会按 id 前缀识别，状态回退为按 marker 颜色判断，正文取整条 note。
- 批注存在当前时间线的 `markers` 里，随工程持久化；需保留该时间线。
