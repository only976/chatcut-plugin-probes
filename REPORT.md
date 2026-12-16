# ChatCut 插件契约评估与局限性报告

按「卡在哪个环节 → 绕路方式 → 人类判断（文档/Skill 补齐 vs 不该放开 vs 建议扩展契约）」持续记录每个探针插件的实测结论。

---

## 1. `cut-fade-review`（切口爆音审核）

- **状态**：已编码 & 通过 `plugin:author check/build`，待真机剪辑项目交互验收
- **覆盖契约**：
  - Host：`project.read` / `project.update`（带 `expectedRevision`）、`assets.readAudio`、`TypertRemoteService` + `@Remote`
  - Client：`workspace.panels`、`timeline.item.overlay`、`playback.editor.seek`、`locale`、`@chatcut/ui/button`

### 实测发现

1. **Typert `@Remote` 返回类型导出限制（作者文档/Skill 可补齐）**
   - **现象**：在 `host.ts` 中写 `export type CutScanResult = ...` 并把 `@Remote scan()` 返回值写成 `Promise<CutScanResult>` 时，`plugin:author check` 报错：`Remote boundary type CutScanResult must be exported from a public non-root type subpath`。
   - **原因与绕路**：Typert Remote 类型生成器要求 `@Remote` 方法边界使用内联对象类型（或从独立公共子路径导出）。改成内联返回类型后编译通过，且自动生成 `@chatcut/plugin/remote` 客户端类型。
   - **判断**：**无需改宿主契约**，属于规范约束；建议在 `chatcut-plugin` Skill / `authoring.md` 中显式说明“优先在 `@Remote` 参数和返回值使用内联类型，不要引用 `host.ts` 局部导出的类型别名”。

2. **Host 扫描多片段时无流式进度反馈（待观察痛点）**
   - **现象**：`Typert` 目前仅支持 unary 单次请求；当时间线上音频片段较多时，`scan()` 需要逐个调用 `assets.readAudio`，在请求返回前 Client 面板只能展示不定态 loading，无法展示 `3/25` 这类真实扫描进度。
   - **绕路**：如需细分进度，只能拆成「Client 取列表 → 分批调 `@Remote` 扫单个/小批片段」或在 Host 侧暴露进度轮询接口。
   - **判断**：在 `cut-fade-review` 样本较少时不明显；待后续 `stems-export` 等重任务插件实测后，再评估是否值得在 DSH Typert 层补充进度通知或标准长任务模式。

---

## 2. `frame-review`（本地审片批注）

- **状态**：已编码 & 通过 `plugin:author check/build`，真机验证中发现 1 个构建/运行时不一致问题（已在 `0.1.1` 绕过）
- **覆盖契约**：
  - Host：`storageDomain`（`chatcut_frame_review`）、`TypertRemoteService` + `@Remote`
  - Client：`workspace.panels`、`viewer.overlay`、`timeline.ruler.overlay`、`playback.editor`、`locale`、`@chatcut/ui/button`、`@chatcut/ui/input`

### 真机实测与编码发现

1. **【真实真机踩坑】`plugin:author check/build` 未拦截 `@Remote` 保留方法名，导致运行时加载崩溃**
   - **现象**：`@Remote async remove(...)` 在 `plugin:author check` 和 `build` 时完全通过（`typecheck: "passed"`, `warnings: []`），但安装进 Desktop 后激活报错：`client api: method "frameReview/remove" conflicts with its namespace service`。
   - **根因**：`@deepseek-ai/dsh-api-gateway` 的 `RemoteNamespaceService`（继承 Cordis `Service`）在运行时检查 `REMOTE_NAMESPACE_FIELDS`（`ctx`、`empty`、`invokeRemote`、`methods`、`name`、`namespace`）和 `RemoteNamespaceService.prototype`（含 `remove`、`has`、`start`、`stop`、`installDirect`、`installScoped` 等），冲突即抛错。而作者侧编译器/检查器没有做这层静态校验。
   - **绕路**：在 `0.1.1` 中将方法改名为 `deleteNote`。
   - **判断**：**建议加强作者工具校验（`plugin:author check`）与文档提示**——`remove` 是 CRUD 插件极其常见的方法名，在编译/检查阶段直接报错拒绝，比打包成功后再在桌面端运行崩溃体验好得多。

2. **多 Slot 共享状态需自行管理订阅 Store**
   - **现象**：`workspace.panels`、`viewer.overlay`、`timeline.ruler.overlay` 各自作为独立 React 根节点挂载，插件需要用模块级 store + `useSyncExternalStore` 同步打标模式开关、选中批注和批注列表。
   - **判断**：符合 React + Cordis 设计；只需注意所有清理逻辑挂到 `ctx.effect` / `ctx.signal` 上，确保插件禁用时不会留存悬空引用。
2. **`viewer.overlay` 与原生画布交互冲突（待真机核查）**
   - **现象**：插件只能在开启“画面打标模式”时切换 `pointerEvents: "auto"` 拦截点击，平时必须设为 `"none"`，否则会挡住宿主原生的画布拖拽/缩放/选中交互；且同一 `viewer.overlay` 无法直接获知当前是“选区工具”还是“画布缩放状态”。
   - **判断**：真机实测时需要重点验证气泡按钮本身是否会误挡画布控件、以及 `timeline.ruler.overlay` 在缩放时间线时 `frameToX` 是否完全对齐。

---

## 3. `quick-actions`（选中片段快捷工具箱 & 右键宏）

- **状态**：已编码 & 通过 `plugin:author check/build`，待真机交互验收
- **覆盖契约**：
  - Host：`project.read` / `project.update`、`storageDomain`、`TypertRemoteService`
  - Client：`editor.header.actions`、`timeline.toolbar.actions`、`contextMenu.icon`、`ctx.contextMenus`、`ctx.selection`、`ctx.shortcuts`、`workspace.panels`

### 实测发现

1. **缺少全局 Spotlight 浮层 Slot（契约能力评估）**
   - **现象**：Pr 的 Excalibur 最大卖点是按快捷键直接在屏幕中央弹出命令搜索框；ChatCut 目前仅有停靠面板、顶栏/工具栏按钮与播放器叠层，无法注册不依赖停靠面板的全局命令弹层。
   - **绕路**：只能把操作拆到右键菜单、顶栏/时间线工具栏按钮和快捷键，或在面板内集中操作。
   - **判断**：待评估——如果要支撑 Excalibur / 命令面板类高效插件，可考虑未来开放一个受宿主管理的 `modal / command-palette` 或 `overlay` 入口。
2. **TypeScript 作者体验细节（文档/Skill 可补齐）**
   - `TypertRemoteService` 基类已占用 `ctx` 字段，子类构造函数不能写 `private ctx`。
   - `contextMenu.icon` 属于 `kind: "keyed"` Slot，注册对象只接受 `{ key, name }`，不能传 `id`（与 `list` Slot 不同）。
   - `ShortcutCommandId` 为品牌类型，TS 代码中需显式断言 `as ShortcutCommandId`。

---

## 4. `mg-composer`（MG 字卡模板库）

- **状态**：已升级到 `0.2.0`（实时 WYSIWYG 舞台预览 + `storageDomain` 模板保存复用）并完成 `plugin:author check/build`
- **覆盖契约**：
  - Host：`assets.import`、`project.read` / `project.update`、`storageDomain`、`TypertRemoteService`
  - Client：`workspace.panels`、`ctx.drag`、`ctx.history`、`project`（初版曾用 `ctx.playback.Player`）

### 真机实测与契约发现

1. **【真实宿主时序 Bug】`assets.import` 返回后立刻用 `ctx.playback.Player` 渲染会黑屏报错**
   - **现象**：Host 调用 `assets.import({ type: "motion-graphic", ... })` 返回 `assetId` 后，Client 紧接着把包含该 `assetId` 的内存 `MemoryProjectModel` 传给 `<ctx.playback.Player />`，桌面端主进程持续报错并导致独立预览框黑屏：
     `Error occurred in handler for 'file:read-code-asset-source': Error: Code asset ... is not registered in Project ...`
   - **根因**：`assets.import` 返回时主进程本地资产索引 `findLocalAssetPath` 尚未完成登记（或与 `Player` 独立挂载读源码存在竞态），导致原生 `Player` 读取 HTML MG 源码失败。
   - **绕路（`0.2.0`）**：将面板预览改为纯前端 React 16:9 所见即所得舞台渲染 + 动画时间轴拖拽，并加了 `storageDomain` 自定义模板保存复用；只在用户点「插入播放头 / 准备拖拽」时才真正调 `assets.import` 入库。
   - **判断**：**建议宿主修掉 `assets.import` 与 `file:read-code-asset-source` 的登记竞态**——否则所有需要在 `assets.import` 后立刻用 `ctx.playback.Player` 预览新生成 MG/代码资产的插件都会黑屏。

2. **未入库草稿无法直接用 `ctx.drag` 拖拽或 `Player` 预览**
   - **现象**：`ctx.drag` 仅支持 `file` 和已存在项目中的 `assetId`；`Player` 的 MG 渲染同样要求资产先写入 `project.assets`。
   - **绕路**：必须由 Host 先写临时 HTML 文件并调用 `assets.import` 生成 `assetId` 后，才能触发 `Player` 预览和 `PreparedDrag` 拖拽落轨；且每次改字重新生成会新入库一个资产。
   - **判断**：对于重模板库这是合理安全边界（避免未登记资产直接落轨），但对于“高频改参数预览后再决定是否入库”的体验略重。
2. **`MemoryMotionGraphicItemModel` 不含 `trackId`**
   - 与 `Render` 模型不同，内存模型是通过 `track.items.push(itemId)` 表达轨道归属，`items[itemId]` 内不能写 `trackId`。

---

## 5. `watchtower`（本地素材目录自动同步）

- **状态**：已编码 & 通过 `plugin:author check/build`，待真机交互验收
- **覆盖契约**：
  - Host：`node:fs` (`watch`)、`assets.import`、`storageDomain`、`ctx.inject(["project"], ...)`
  - Client：`projects.toolbar.actions`、`projects.item.badges`、`projects.item.actions`、`workspace.panels`、`ctx.fileActions`

### 实测发现

1. **首页与项目窗口的 Cordis 分层注入非常有效**
   - **现象**：项目列表页没有 `project` 服务，如果顶层 `inject` 写了 `project` 会导致首页全部 Slot 不挂载；把核心服务留在顶层、编辑器面板包进 `ctx.inject(["project", "fileActions"], ...)` 后即可一包双端运行。
2. **后台监听事件只能靠 Client 轮询同步**
   - `fs.watch` 在 Host 后台导入文件后无法主动推送通知给 Client，必须靠面板定时 `setInterval` 拉取状态。
3. **缺少 Media Pool 文件夹管理契约**
   - `assets.import` 接受 `folderId`，但契约未开放“列出/创建项目素材文件夹”，无法把本地子目录树同步重建到 Media Pool 中。

---

## 6. `stems-export`（多版本分轨一键导出）

- **状态**：已编码 & 通过 `plugin:author check/build`，待真机交互验收
- **覆盖契约**：
  - Host：`ctx.export.video` / `ctx.export.audio`（显式传入内存克隆修改后的 `model`）、`storageDomain`、`TypertRemoteService`
  - Client：`workspace.panels`、`timeline.track.overlay`、`ctx.fileActions`、`project`

### 实测发现

1. **`ctx.export` 的显式草稿 `model` 参数体验极佳**
   - 在内存中 `structuredClone(project)` 并修改各 `audioTracks` 的 `muted` 状态后直接传给 `export.video/audio`，**完全不触碰真实时间线、不产生 Undo 记录**，天然适合做多版本/分轨批量导出。
2. **同样存在长任务进度轮询**
   - 批量导出开始后，需 Client 每秒调用 `pollJobs()` 轮询 `ExportTask.getState()` 更新百分比。
3. **【真实宿主 Bug】`ctx.export` 传入显式草稿 `model` 时主进程报错并卡死在 `queued 0%`**
   - **现象**：真机点击开始分轨导出后，3 个任务全部停在 `queued 0%`，桌面端主进程持续报错：`Error sending from webFrameMain: Error: Failed to serialize arguments`（在 `export-host.ts` → `createHeadlessExportRuntime` → `renderer-native-client.ts` `webContents.send`）。
   - **根因**：`draftModel` 在走 headless 渲染管线发往 Electron 渲染进程时携带了不可结构化克隆的参数；且发送失败后任务状态未置为 `failed`，导致前端无限轮询 `queued 0%`。

---

## 7. Agent 与插件互操作局限（`beta` 现状与 PR #11749 评估）

- **结论**：在当前 `beta` 版本下，ChatCut 内置 Agent / ACP **不能直接操作插件内部的内容、私有存储或界面状态**；如果插件需要被 Agent 联动控制（例如让 Agent 读取并套用 `mg-composer` 模板，或查询/解决 `frame-review` 批注），目前只能等待契约补齐。

### 当前 `beta` 能力边界

1. **Agent 目前能对插件做的事**：
   - **生命周期管理与契约查看**：通过内置工具 `manage_project_plugins` 安装、启用/停用、卸载、监听开发插件，通过 `read_plugin_authoring` 读取作者规约。
   - **接收 `@插件` 只读元信息**：聊天输入框 `@` 运行中的插件时，仅把 `id / name / version / description` 传给 Agent，不包含插件内部数据与工具清单。
   - **操作插件已写入原生项目的结果**：插件通过 `project.update` 或 `assets.import` 写入 `MemoryProjectModel` 的片段与素材后，Agent 可以用原生剪辑工具继续修改。
   - **反向触发（插件 → Agent）**：插件 Client 可通过 `ctx.sessions` 主动给 Agent 发消息或新建会话，但属于单向触发。
2. **Agent 目前做不到的事**：
   - **无法调用插件内部逻辑或读写插件 `storageDomain`**：插件在当前 `beta` 中没有暴露自定义 Tool 的能力；同时 `ctx.skills` 与 `read_plugin_skill` 也已在 `7e7d922be00` 中从 `beta` 正式移除。
   - **无法操作插件 React UI 状态**：插件面板与 Slot 归属独立渲染节点，Agent 无法切换面板视图、填表单或触发纯前端状态更新。

### PR #11749（`codex/plugin-tools`）方向与合入缺口

- **已给出的思路**：PR #11749 提供了 `ctx.tools.register(defineTool(...))`（Host 侧 `@deepseek-ai/dsh-tools` 子集），允许插件向绑定当前项目的内置 Agent 和 ACP 会话暴露 JSON 参数校验工具（同时有意保持不开放 `ctx.systemPrompt`、guidance 注入或直接 UI 操控）。
- **无法直接合入当前 `beta` 的架构缺口**：
  1. `beta` 已合入 PR #12079（`codex/plugin-host-process`），将插件 Host 从 Electron 主进程隔离到独立的 `utilityProcess` 子进程（`host-process.ts` / `host-broker.ts` / `host-entry.ts`）。
  2. PR #11749 仍基于旧的单进程 Host runtime 编写，其 `projectPluginTools` 默认 Host 与主进程 `tool-dispatcher.ts` 同进程共享；若要合入 `beta`，必须在宿主与 `utilityProcess` 之间新增跨进程 Tool 列表同步、`tool-call` 与 `tool-cancel` 的 IPC 转发通道，并剥离其中已废弃的 `ctx.skills` 残留代码。

### 待与团队讨论的问题

1. **工具暴露粒度与确认边界**：哪些写操作插件 Tool（如修改插件自身模板库、批量导入/导出、自动修改时间线）需要接入统一的审批/确认机制，避免 Agent 误操作插件私有状态？
2. **Tool 执行后 Client 面板如何刷新**：即便插件通过 `ctx.tools` 修改了 Host 内存状态或 `storageDomain`，目前 Typert 仍不支持 Host → Client 主动推送，已打开的插件面板该如何及时感知并刷新（是否补事件通道，或统一走 `project` 更新 + 轮询/手动刷新）？
3. **跨进程协议定位**：Tool 注册与调用在 `utilityProcess` 隔离模型下的性能开销与超时/取消语义是否需要额外规范？

---

## 8. 补齐其余 `beta` 契约的 2 个新探针（`qc-dispatch` & `delivery-kit`）

为在公开讨论前完成对当前 `beta` 已开放契约的 100% 正向覆盖，新增以下两个探针插件：

1. **`qc-dispatch`（成片质检与派单）**
   - **补测契约**：`assets.resolve`、`assets.readFrames`、`ctx.capture.readFrames`、`ctx.capture.readAudio`、`ctx.sessions`（`list` / `create` / `using` / `session.prompt`）。
   - **编码与编译发现**：
     - `MemoryProjectModel.frameRate` 为纯数值 `number`（如 `30`），不同于 `playback` 快照里的 `{ numerator, denominator }`；
     - `ChatSummary` 字段为 `chatId` 与 `label`（非 `id` / `title`）；
     - 同样受到 `Typert` 单次请求约束，`capture.readFrames` 返回 PNG 二进制只能转成 `base64` 传回前端展示，样本较多时存在序列化与延迟开销。
2. **`delivery-kit`（AI 封面与交付台）**
   - **补测契约**：`ctx.generation`（`image.create` / `music.create` / `GenerationTask.getState`）、`assets.import({ source: { type: "url" } })`、`ctx.export.check` / `image` / `subtitles` / `project`、`ctx.fileActions.openDirectory()`、独立 `<ctx.playback.Player />`（直接传入已就绪项目工程，避开新导入 code asset 竞态）。
   - **编码发现**：
     - `FileActions` 目录选择方法名为 `openDirectory()`；
     - `@chatcut/ui/button` 最小尺寸为 `compact`（不支持 `xs`）；
     - `ctx.export.image` 同步完成时 `ExportTask.id` 为 `undefined`，插件作者需兼容即时完成与异步任务轮询两种形态。
   - **真机实测新发现（已录入讨论清单）**：
     1. **`ctx.sessions.create()` 不会自动切到新对话**：新建对话派单给 AI 后，用户仍停在旧对话里，且 `Sessions` 未提供 `focus/open(sessionId)` 跳转入口，容易误以为没触发。
     2. **`ctx.generation.music.create` 契约漏标最短时长 `>= 120`**：`plugin-generation.ts` 声明为 `z.number().int().positive().optional()`，但传 `20s` 时运行时抛原始 Zod JSON 错误 `Too small: expected number to be >=120`。已在 `delivery-kit` `0.1.1` 改为默认 `120s`。
     3. **`<ctx.playback.Player />` 默认不保持画幅比例**：`plugin-player.tsx` 直接将 `<flux-surface>` 的 `100% × 100%` 外框尺寸传给 `bridge.setSize(w, h)`，若容器比例与时间线 `compositionWidth / compositionHeight` 不一致会直接拉伸变形（已在 `delivery-kit` `0.1.1` 按实际画幅自适应 `aspectRatio` 绕过）。

---

## 9. 高风险契约与安全边界评估（上线插件市场前的关键红线）

按“能力越大风险越高 / 一旦放开收不回来”的原则，评估当前或拟议契约中的 **5 类高风险接口**：

| 风险类别 | 具体表现 / 代表能力 | 核心风险 | 团队决策建议 |
| --- | --- | --- | --- |
| **1. 动态 Skill / Prompt / 规则注入** | `ctx.skills`（已于 `7e7d922be00` 从 `beta` 移除）、`ctx.systemPrompt`、全局 tool-policy hooks | **Prompt Injection & 跨会话污染**：第三方插件可劫持内置 Agent 或用户自有 Claude/Codex ACP 的指令权重、诱导误删工程、越权调用工具或绕过内置安全规则；且 Claude Agent SDK / ACP 架构无法像 DeepSeek 内部 harness 那样安全热拔插系统级 Skill。 | **保持冻结，不开放**；若需让 Agent 协作，优先走可声明、带 Schema 校验、可单独审批的 `ctx.tools.register` 子集（PR `#11749` 路线）。 |
| **2. 未受限的 Host 进程 Node.js 权限** | `plugin-host-modules.ts` / `utilityProcess` 直接使用 `node:fs`、`node:child_process`、任意网络请求（`fetch`） | **沙箱缺失**：`utilityProcess` 只是进程崩溃隔离，并非权限沙箱；恶意或有 bug 的插件可直接读写宿主机 `~/.ssh`、系统配置或发起内网探测。 | 对外开放市场前，需补齐 **Manifest 显式权限声明 + 目录作用域限制**（如仅允许访问项目目录及用户显式 `fileActions` 授权的路径）。 |
| **3. 同进程 Client 完整 DOM / Electron Renderer 权限** | React 组件直接挂载在桌面端同一渲染窗口 | **UI 伪装与状态窃取**：同进程代码可直接操作宿主 DOM、`localStorage`、伪造充值/授权弹窗或监听其他面板输入。 | 内部/受信任 `[dev]` 阶段可接受；面向第三方市场时，高风险插件需评估 iframe / 受控组件边界或代码签名审核机制。 |
| **4. 静默发起计费/外部副作用能力** | `ctx.generation.*`（AI 生图/视频/音乐/配音消耗积分）、`ctx.sessions.prompt`（代发 Agent 对话触发工具执行与算力消耗） | **资金/积分被后台刷空**：只要插件在后台周期调用 `generation.image.create` 或向 `sessions` 排队，用户可能在不知情下产生积分扣费或改坏时间线。 | 需要 **显式用户交互门控（User Activation）或消费配额/确认弹窗**，并清晰展示归属某个插件的扣费/调用来源。 |
| **5. 原始内部模型 Schema 强耦合与无确认直接写工程** | `project.read()` / `project.update(draft => ...)` 暴露完整 `MemoryProjectModel`；`ctx.export` 传草稿 `model` | **契约锁死宿主重构空间**：底层工程模型一旦微调（如加必需字段、改 `clipColor`/`frameRate` 结构），第三方插件就会大面积破坏工程完整性或报错；同时 `stems-export` 传草稿模型已触发主进程 IPC 序列化崩溃。 | 将直写 `MemoryProjectModel` 限制在高权限插件或逐步收敛为受控领域命令（Command），同时补齐跨版迁移兼容测试与严格校验提示。 |


---

## 10. 新增互补探针：`beat-sync` / `waveform-sync` / `loudness-kit`

这三个插件针对梯队 1 中「核心算法原生已有」的三项，验证在当前插件公开契约下能否做成**人工可控的工作台**，而不是重复 Agent 工具：

1. **`beat-sync`（节拍卡点工作台）**
   - 契约：`workspace.panels`、`timeline.ruler.overlay`、`assets.readAudio`（16kHz mono PCM）、`project.update`、`ctx.selection`、`playback.editor`。
   - 观察：插件侧拿不到原生 `detectBeats` / `mediaProcessing` 服务，只能在 Host 用 PCM 自行做 onset/log-energy flux + 自相关估计 BPM 与相位；对齐时只能直接改 `MemoryProjectModel` 的 `startFrame`，缺少稳定的“移动切点 + 保持 linked AV/ripple”领域命令（若只选链接对中的一个会只移动一边）。
2. **`waveform-sync`（波形同步对齐）**
   - 契约：`workspace.panels`、`assets.readAudio`（8kHz mono PCM 包络）、`project.update`、`playback.editor`。
   - 观察：插件侧拿不到原生 `analyze_multicam_sync`，需要自行做包络互相关（20ms 步长、最多 180s 窗口）；长音频/多片段只能单次 unary RPC 等结果，没有进度事件；应用偏移同样依赖裸改 `startFrame`。
3. **`loudness-kit`（响度合规台）**
   - 契约：`workspace.panels`、`timeline.ruler.overlay`、`capture.readAudio`（按 20s 分块读混音 PCM）、`project.update`（改音频项 `volume.level`）、`fileActions.save`。
   - 观察：原生 `normalize-loudness` / 响度测量不在插件服务清单，插件只能按 BS.1770 自己实现 K-weighting、400ms 门限分块与近似真峰值；长音频需要手动分块规避单次大小限制；应用修正走音频项 volume 而不是原生音频处理器，且没有 Host→Client 进度推送，Client 只能等待 unary 返回。

**共同结论**：三个插件都通过 `plugin:author check/build`（静态类型检查与打包），尚未真机安装交互验收；能力缺口集中在「原生分析服务暴露 / 稳定编辑命令 / 长任务进度流」，与前面梯队 1 评估一致。


---

## 11. 全新工具型探针：`selects` / `project-doctor` / `live-logger` / `composition-guides` / `multicam-director`

这一轮按「不用补宿主能力、用户 DIY 自己的常态化工作流、具备独立工具属性」筛选新增：

1. **`selects`（素材选片台）**
   - 契约：`workspace.panels`、`fileActions.open`、`assets.import/readFrames`、`playback.Player`（独立草稿预览）、`storageDomain`、`project.update`。
   - 观察：用 `playback.Player` 加载克隆出来的单素材草稿模型可以正常做素材预览；读取缩略图需通过 Host 批量调用 `assets.readFrames` 再 base64 回传（无流式/批量二进制通道，素材多时需分批）。创建粗剪时间线需要手动拼 `MemoryTrackModel`/`MemoryVideoItemModel`/`MemoryAudioItemModel` 并根据 `asset.width/height/duration` 计算适合画布的 transform 与 sourceIn，缺少原生的“从精选片段创建时间线”领域命令。
2. **`project-doctor`（工程体检）**
   - 契约：`workspace.panels`、`assets.resolve`、`project.read`、Host `node:fs`（stat/copyFile/writeFile）、`fileActions.openDirectory`。
   - 观察：工程快照可以扫描所有时间线 items/effects 的 `assetId` 引用关系；`assets.resolve` 能区分 missing/unavailable/failed/ready；外部磁盘依赖只能基于 `projectPath` 目录做路径相对判断；打包复制大文件是单个 unary 调用，没有进度推送，Client 只能显示“复制中…”。
3. **`live-logger`（场记事件标记台）**
   - 契约：`workspace.panels`、`playback.editor`、`storageDomain`、`fileActions.save`。
   - 观察：通过 `playback.editor` 的 snapshot/subscribe 可以读取当前播放帧并实时记录事件；热键监听走面板内 window keydown，缺少宿主级快捷键作用域（切换焦点到其他面板后仍会响应，需要插件自行处理输入框等场景）；事件/标签持久化到 `storageDomain` 正常。
4. **`composition-guides`（平台安全区参考台）**
   - 契约：`workspace.panels`、`viewer.overlay`、`playback.Player`、`ctx.sessions`、`storageDomain`。
   - 观察：`viewer.overlay` 提供合成像素坐标系 `{width,height,frame}`，受合成画布 `overflow: hidden` 裁剪，无法直接绘制画布外的平台屏幕黑边（完整平台屏幕改用面板内 `playback.Player` 渲染；`preview` 按 contain 自动补黑边，只检测与视频区域相交的 UI 遮挡区）。`ctx.sessions` 仅接受文本 prompt，插件拿不到帧像素/人脸检测接口；AI 审查依赖会话自身工具查看帧。
   - **实测缺陷（0.2.9 缓解）**：全屏 HTML MG 字卡只有整层 `transform` 外框（如 1080×1920），内部文字可能只占一小块；按矩形求交会稳定误报顶部/右侧/底部/导航栏 4 处碰撞。插件无法读取 MG 内部 DOM 布局，0.2.9 起跳过全屏 MG（≥85% 画布）的矩形碰撞并在 AI prompt 标注需实帧复核；精确检测需宿主暴露 MG 子元素几何或视觉主体检测。详见 `plugins/composition-guides/NOTES.md`。
5. **`multicam-director`（多机位手动导播台）**
   - 契约：`workspace.panels`、多个 `playback.Player` + `playback.createClock()`、`storageDomain`、`project.update`。
   - 观察：共享时钟允许同屏挂载多个独立 `Player` 预览不同机位草稿模型；`createClock()` 说明为 silent shared preview（多画面预览无音频），真实导播监听需要依赖宿主主播放器或后续契约；切换切点存 `storageDomain`，生成切换剪辑通过 `project.update` 克隆/切分各机位视频项并保留原音频轨，仍是裸改 `MemoryProjectModel`，缺少原生“按切点拆分机位”编辑命令。
6. **未纳入本轮：`review`（审片意见台）** 与既有 `frame-review` 定位重复，按要求不做重复选题；其“审片意见台”思路作为两个 preset 合并到审校工作台骨架时再评估。


---

## 12. 功能定位去重与合并记录

- `loudness-kit` 与既有 `qc-dispatch` 都属于成片交付质检，已合并为 `qc-dispatch`（v0.2.0）：新增 `measureLoudness` / `applyGainCorrection` 远程方法与面板「响度合规检测」区，保留 `timeline.ruler.overlay` 越限区间叠层与 Markdown 报告导出；原独立 `loudness-kit` 插件移除。
- 原 `review`（粘贴客户反馈清单）与既有 `frame-review` 的审片批注定位重复，已删除不提交；其反馈格式模板思路后续如要做，应作为 `frame-review` 的扩展模式或审校工作台共享骨架。
- 其余相近插件按用户任务边界区分：`frame-review`（画面批注）vs `live-logger`（播放热键事件记录）；`waveform-sync`（多机位前置对齐）vs `multicam-director`（多机位实时切播与生成时间线）；`qc-dispatch`（成片交付质检）vs `project-doctor`（工程交接体检打包）。
