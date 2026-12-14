# watchtower 契约验证记录

## 重点观察项

1. **首页 vs 项目窗口的注入分层**：`projects.*` Slot 挂载在项目首页（此时无 `project` 服务）；若误在顶层 `inject` 里写 `"project"` 会导致首页插件根本不激活。必须顶层只声明通用服务，再用 `ctx.inject(["project", "fileActions"], ...)` 条件挂载编辑器侧能力。
2. **Host 后台变化无法主动通知 Client**：`fs.watch` 在 Host 自动导入新素材后，因 Typert 只有 unary 请求，Client 面板只能靠 `setInterval` 轮询同步最新状态；`projects.*` 列表页也要在打开/切换时刷新一次。
3. **`assets.import` 无 `folderId` 创建文件夹接口**：`assets.import` 可传 `folderId`，但目前契约没有公开“创建/列出 Media Pool 文件夹”的原生接口，无法把硬盘子目录结构完整映射到项目文件夹树。
