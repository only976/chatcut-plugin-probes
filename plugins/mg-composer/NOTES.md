# mg-composer 契约验证记录

## 已实测发现

1. **`assets.import` 后立刻挂 `ctx.playback.Player` 触发主进程源码未登记报错（`0.2.0` 已绕开）**：`Error: Code asset ... is not registered in Project ...`（`file:read-code-asset-source` -> `findLocalAssetPath`）。`0.2.0` 改为前端实时 WYSIWYG 预览 + `storageDomain` 模板保存，彻底消除黑屏与频繁生成垃圾资产问题。

## 重点观察项

1. **未入库前无法直接用 `ctx.drag` 拖拽或 `Player` 预览**：`ctx.drag` 仅支持 `file` 和当前项目已有 `assetId`，`Player` 的 MG 渲染也需要 `project.assets` 中已有对应 `motion-graphic` 资产；因此“实时改字即拖即用”必须先由 Host 生成 HTML 调一次 `assets.import`。
2. **`ctx.history.useHandlers` 面板撤销边界**：测试面板内修改标题/配色时按 `Cmd+Z` 是否只撤销面板参数而不误撤时间线。
3. **拖拽落轨体验**：测试从插件面板拖出 `PreparedDrag` 到时间线轨道时，预览光标、吸附和落轨是否正确。
