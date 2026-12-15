# project-doctor（工程体检）

- **用户故事**：归档/交接前扫描工程，查看缺失素材、未使用素材、外部磁盘依赖及大小；选择输出目录后一键复制使用中的本地素材并生成 `manifest.json` 与《工程体检报告.md》。
- **能力范围**：`workspace.panels`, `assets.resolve`, `project.read`, Host `node:fs`, `fileActions.openDirectory`
- **说明**：只读取工程快照与素材解析结果，复制操作不修改原工程；大工程复制期间只能显示“复制中…”。
