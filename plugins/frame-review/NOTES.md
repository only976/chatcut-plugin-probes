# frame-review 契约验证记录

## 已实测发现

1. **真机激活报错 `conflicts with its namespace service`（已在 0.1.1 修复）**：Host `@Remote` 方法命名为 `remove` 时，`plugin:author check/build` 不报错，但桌面端运行时 `RemoteNamespaceService` 因保留字 `remove` 拒绝挂载。已改名为 `deleteNote`。

## 重点观察项（待桌面端交互验收）

1. **`viewer.overlay` 交互仲裁**：开启画面打标模式后，`pointerEvents: "auto"` 会拦截画面点击；退出打标模式后恢复 `none`，仅气泡按钮本身 `auto`。需要验证在播放器缩放/移动/选中片段时，气泡与画布原生手柄是否有遮挡或误触。
2. **`timeline.ruler.overlay` 定位精度**：使用 `props.frameToX(note.frame)` 绘制标尺圆点，需验证时间线缩放和横向滚动时圆点是否严格跟随播放头刻度。
3. **`storageDomain` 持久化**：批注按 `timelineId` 存在 `chatcut_frame_review` 域下，需验证重启桌面端 / 重新打开项目后批注是否完整恢复。
