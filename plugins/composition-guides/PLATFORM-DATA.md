# 平台安全区与 UI 遮挡数据口径（2026-12 核对）

本插件按「发布平台」建模，所有坐标定义在**目标平台画面**内（0..1 归一化）。平台 UI 会随版本变化；下列为公开可查数据/模板与第三方实测，已在 `platforms.ts` 中记录 `dataSource / dataSourceUrl / dataConfidence`。

## 有官方模板/指南的平台

| 平台 | 参考画幅 | 来源与数值 | 置信度 |
| :--- | :--- | :--- | :--- |
| **TikTok**（同源参考，用于抖音右栏保守近似） | 1080×1920 | TikTok Ads In-Feed 标准安全区模板（2025-04 版，2026 复核）：顶部 **240px**、底部 **660px**、左右各 **120px**；y=840px 以下右侧 **300px** 宽为按钮列。安全区（含右栏）约 x=120..780、y=240..1260（660×1020）。<br>https://shotcraft.video/reference/platform-safe-zones/ · https://viewgum.com/safe-zones/tiktok-template · https://askads.app/tools/safe-zones/tiktok | 官方模板实测 |
| **YouTube Shorts** | 1080×1920 | Google Ads 竖屏模板：顶部 **288px（15%）**、底部 **672px（35%）**、左 **48px（4.4%）**、右 **192px（17.8%）** => 安全区 840×960。<br>第三方对官方模板的测量：Action buttons `x=907, y=806, 162×960`；Title+handle `x=32, y=1517, 853×288`；进度条 y≈1891。<br>https://markstudios.com/tools/youtube-shorts-safe-zone · https://www.socialync.io/tools/safe-zones/youtube-shorts · https://getyoupush.com/tools/packs/safe-zone | 官方模板实测 |
| **Instagram Reels** | 1080×1920 | Meta 广告指南：顶部留 **14%（269px）**、底部留 **35%（672px）**、两侧各 **6%（65px）** => 安全区约 950×979。<br>https://www.storycut.com/tools/instagram-reels-safe-zone · https://kraftoai.com/tools/instagram-reel-safe-zone · https://slidemill.co/instagram-safe-zone | 官方指南 |
| **YouTube（16:9）** | 1920×1080 | 横屏模板：安全区 **1728×778**，从左侧 **96px**、顶部 **140px** 开始（底部 **162px**、左右 **96px**）。片尾卡片遵守约 **10%** 外边距。<br>https://monarcpro.app/tools/safe-zones/youtube · https://creatorsizelab.com/youtube-end-screen-size · https://support.google.com/google-ads/answer/13547298 | 官方指南/第三方对模板实测 |

## 无官方像素规范、按公开实测/资料汇总的平台

| 平台 | 参考画幅 | 采用的公开数据 | 说明 |
| :--- | :--- | :--- | :--- |
| **抖音** | 1080×1920 | 公开中文来源汇总（hubStudio 2026-09）：顶部 **220–288px**、底部 **200–380px**、左右最大 **108px**；右侧按钮栏无公开中文数据，按实测约从 52% 高度开始、宽约 18%（约 200px）；安全区取 x=108..800、y=288..1536（10%..74%, 15%..80%）。<br>https://www.hubstudio.ai/zh/resources/insights/douyin-video-specs-safe-zones · https://programpt.com/tools/douyin-cover-size/ | 抖音无官方安全区像素；不同来源有分歧，本插件取保守上限并标注为“公开资料推导” |
| **小红书** | 1080×1440（3:4） | 第三方指南：顶部约 **150px（10.4%）**、底部约 **200px（13.9%）**、两侧约 **60px（5.6%）**、右侧互动按钮列约 **120px（11.1%）**。<br>https://resouci.com/xiaohongshu-image-size-guide-2026 · https://lunxiao.com/article.html?id=6395 · https://www.hubstudio.ai/zh/resources/insights/meta-tiktok-against-douyin-rednote | 无官方数值；按第三方实测取整 |
| **微信视频号** | 1080×1920 | 第三方实测：互动按钮在底部、无右侧竖排栏；底部预留约 **450px（23.4%）**、左右约 **100px（9.3%）**、右上角有关注按钮；早年封面口径有居中 **6:7（1080×1260）**。<br>https://mtbyy.com/cpzbdzandzzmyzplqdpt.html · https://noobclaw.com/cn/blog/shipinhao-video-size-aspect-ratio-2026 | 无官方安全区像素；底部 450px/侧 100px 来自第三方实测指南 |
| **B站** | 1920×1080 | 从业者实测：PC 播放器底部悬浮控制条约占画面高度 **8–10%**（字幕放底部 5% 内会与进度条/音量按钮重叠），左右各留约 **80px（4.2%）** 安全边距；弹幕区按常见覆盖上半部示意。<br>https://lunxiao.com/article.html?id=24023 | 无官方像素规范；弹幕区为 caution 示意 |

## 代码映射

- 源码：`plugins/composition-guides/platforms.ts`（每个 profile 含 `referenceFrame`、`dataConfidence`、`dataSource`、`dataSourceUrl`、`safeZone`、`zones`、`uiElements`）
- 面板会显示当前平台的数据口径；「导出平台规范 JSON」包含所有来源与归一化坐标，可直接交给 AI 或团队复用。
- UI 图标位置（`uiElements`）：官方模板有像素坐标的（Shorts 右侧按钮/底部标题区）直接按测量值换算；其他平台按官方/第三方描述的 UI 区域边缘（顶部栏、右侧互动栏、底部文案/按钮区）对齐到对应遮挡区。


## 播放策略（重要）

平台播放器默认采用 **contain（保持源比例，不足处补黑边）**：
- 横屏（如 16:9）视频进入竖屏平台（9:16 / 3:4）：视频按宽度撑满、垂直居中，上下自动补黑边（16:9 → 9:16 时视频仅占屏幕高度约 31.6%，上下黑边各约 34.2%）；平台顶部/底部 UI 落在黑边上，不遮挡视频；只有右侧互动栏等与视频相交的区域才覆盖视频。
- 竖屏（如 9:16）视频进入横屏平台（16:9）：视频按高度撑满、水平居中，左右自动补黑边（约 31.6% 宽），左右黑边上的平台 UI 不遮挡视频。
- 同比例：铺满屏幕。
插件在面板「平台播放预览」中按此策略渲染完整平台视口（含黑边与整屏 UI），并在碰撞检测里只计算与视频内容相交的平台遮挡区。`platformProfilesJson()` 导出的 JSON 也包含 `playbackPolicy`。
