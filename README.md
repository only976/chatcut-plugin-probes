# ChatCut Plugin Probes

基于 Premiere Pro（Adobe Exchange / aescripts）常见工作流与真实用户需求分类构建的 ChatCut 插件探针仓库，用于系统性验证 ChatCut 插件公开契约（Host / Client / UI Slots / Typert Remote）的能力覆盖度与设计边界。

## 插件矩阵与覆盖进度

| 类别 | Pr 参照 | 探针插件 | 状态 | 覆盖的 UI Slots & 核心服务 |
| :--- | :--- | :--- | :--- | :--- |
| 1. 音频波形与时间线批处理 | AutoPod / AutoCut / TimeBolt | [cut-fade-review](plugins/cut-fade-review) | 已构建 | `workspace.panels`, `timeline.item.overlay`, `assets.readAudio`, `project.update`, `playback.editor` |
| 2. 审片批注与画布叠层 | Frame.io 面板 | `frame-review` | 待做 | `viewer.overlay`, `timeline.ruler.overlay`, `storageDomain`, `playback.editor` |
| 3. 动效/模板库与拖拽落轨 | Premiere Composer / Motion Bro | `mg-composer` | 待做 | `ctx.drag`, `ctx.playback.Player`, `assets.import`, 原生 MG |
| 4. 快捷效率与右键菜单 | Excalibur / Quick Menu | `quick-actions` | 待做 | `editor.header.actions`, `timeline.toolbar.actions`, `ctx.contextMenus`, `contextMenu.icon`, `ctx.selection`, `ctx.shortcuts` |
| 5. 本地素材管理与项目组织 | Watchtower | `watchtower` | 待做 | `ctx.fileActions`, Host `fs.watch`, `assets.import`, `projects.item.actions` |
| 6. 轨道状态与 AI 批量导出 | Track Presets / Social Clip Creator | `mix-batch-export` | 待做 | `timeline.track.overlay`, `ctx.sessions`, `ctx.export`, `ctx.generation` |

## 11 个 UI Slot 覆盖追踪

- [x] `workspace.panels` (`cut-fade-review`)
- [x] `timeline.item.overlay` (`cut-fade-review`)
- [ ] `viewer.overlay`
- [ ] `timeline.ruler.overlay`
- [ ] `timeline.track.overlay`
- [ ] `timeline.toolbar.actions`
- [ ] `editor.header.actions`
- [ ] `contextMenu.icon` (+ `ctx.contextMenus`)
- [ ] `projects.toolbar.actions`
- [ ] `projects.item.badges`
- [ ] `projects.item.actions`

## 构建与安装

在本地通过 ChatCut 主仓的打包工具构建全部插件到 `dist/`：

```bash
./scripts/build-all.sh
```

在 ChatCut Desktop（dev/beta）中打开 **Plugins [dev] → + Install plugin**：
- **本地安装**：选 **Install package**，选择 `dist/<plugin>.chatcutplugin`。
- **GitHub 安装**（多插件仓库用法）：选 **Install from GitHub**，粘贴对应 Release 附件直链：
  `https://github.com/only976/chatcut-plugin-probes/releases/latest/download/<plugin>.chatcutplugin`

详见 [REPORT.md](REPORT.md) 中的契约边界与局限性记录。
