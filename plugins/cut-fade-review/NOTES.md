# cut-fade-review（切口爆音审核）

- **Pr 参照类别**：音频波形与时间线批处理（AutoCut / TimeBolt / 切口防爆音）
- **实现位置**：`host.ts` + `client.tsx`

## 用到的公开契约

- Host：`project.read`、`project.update`（单事务写入 `fadeInDurationFrames` / `fadeOutDurationFrames`）、`assets.readAudio`（读取片段首尾 30ms 16kHz 单声道 PCM 峰值）
- Client：`workspace.panels`、`timeline.item.overlay`、`playback.editor.seek`、`locale`、`@chatcut/ui/button`

## 已知边界 / 待验收项

1. `@Remote` 方法边界类型必须内联，不能直接引用 `host.ts` 内导出的类型别名。
2. 当前仅扫描 `type === "audio"` 的片段；若视频轨道上未分离音频的片段需要单独处理，后续可核对视频 clip 的音频淡入淡出字段。
3. 待在有真实音频剪辑切口的项目里验证：`timeline.item.overlay` 在时间线缩放/滚动时的边缘琥珀色标记位置、`Cmd+Z` 整体撤销表现。
