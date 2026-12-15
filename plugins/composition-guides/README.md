# composition-guides（平台安全区参考台）

- **用户故事**：在 Viewer 上叠加 16:9 / 9:16 / 1:1 / 4:5 目标画幅的裁切范围、安全区、三分线与中心线；选平台预设即开启，可调不透明度/显示项，设置持久化且不参与导出。
- **能力范围**：`workspace.panels`, `viewer.overlay`, `storageDomain`
- **说明**：参考线按 Viewer 合成坐标百分比绘制，不读取/修改素材像素。
