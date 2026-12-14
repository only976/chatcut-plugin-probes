# quick-actions 契约验证记录

## 重点观察项

1. **没有全局 Spotlight 浮层 Slot**：Excalibur 最核心的交互是“按快捷键在编辑器居中弹出命令搜索框”，目前 ChatCut 契约只有停靠面板（`workspace.panels`）和编辑器顶栏/工具栏按钮，不支持无窗口锚点的全局命令面板浮层。
2. **工具栏响应式/折叠态表现**：`timeline.toolbar.actions` 与 `editor.header.actions` 在窄窗口下会进入折叠菜单，需实测按钮文案与禁用态是否清晰。
3. **右键菜单注入与快捷键设置联动**：验证在时间线片段右键是否出现带闪电图标的「快捷工具箱」子菜单，以及在快捷键设置里搜索绑定 `quick-actions` 是否生效。
