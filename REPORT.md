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

- **状态**：已编码 & 通过 `plugin:author check/build`，待真机剪辑项目交互验收
- **覆盖契约**：
  - Host：`storageDomain`（`chatcut_frame_review`）、`TypertRemoteService` + `@Remote`
  - Client：`workspace.panels`、`viewer.overlay`、`timeline.ruler.overlay`、`playback.editor`、`locale`、`@chatcut/ui/button`、`@chatcut/ui/input`

### 初步契约观察（编码阶段）

1. **多 Slot 共享状态需自行管理订阅 Store**
   - **现象**：`workspace.panels`、`viewer.overlay`、`timeline.ruler.overlay` 各自作为独立 React 根节点挂载，插件需要用模块级 store + `useSyncExternalStore` 同步打标模式开关、选中批注和批注列表。
   - **判断**：符合 React + Cordis 设计；只需注意所有清理逻辑挂到 `ctx.effect` / `ctx.signal` 上，确保插件禁用时不会留存悬空引用。
2. **`viewer.overlay` 与原生画布交互冲突（待真机核查）**
   - **现象**：插件只能在开启“画面打标模式”时切换 `pointerEvents: "auto"` 拦截点击，平时必须设为 `"none"`，否则会挡住宿主原生的画布拖拽/缩放/选中交互；且同一 `viewer.overlay` 无法直接获知当前是“选区工具”还是“画布缩放状态”。
   - **判断**：真机实测时需要重点验证气泡按钮本身是否会误挡画布控件、以及 `timeline.ruler.overlay` 在缩放时间线时 `frameToX` 是否完全对齐。
