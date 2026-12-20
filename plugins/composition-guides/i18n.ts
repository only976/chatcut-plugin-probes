export const SUPPORTED_LOCALES = ["en", "zh", "es", "ja", "zh-hant"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

type Entry = {
  en: string;
  "zh-hant": string;
  ja: string;
  es: string;
  zh?: string;
};

const MESSAGES: Record<string, Entry> = {
  // === Core panel & legacy keys ===
  标题: {
    zh: "平台安全区参考台",
    en: "Platform Safe Zones",
    "zh-hant": "平台安全區參考台",
    ja: "プラットフォーム安全領域",
    es: "Zonas seguras",
  },
  平台安全区参考台: {
    en: "Platform Safe Zones",
    "zh-hant": "平台安全區參考台",
    ja: "プラットフォーム安全領域",
    es: "Zonas seguras",
  },
  副标题: {
    zh: "",
    en: "",
    "zh-hant": "",
    ja: "",
    es: "",
  },
  空标题: {
    zh: "选择发布平台，查看平台播放效果",
    en: "Pick a target platform to preview playback",
    "zh-hant": "選擇發布平台，查看平台播放效果",
    ja: "配信先を選んで再生プレビューを確認",
    es: "Elige una plataforma para previsualizar",
  },
  空说明: {
    zh: "不同平台的屏幕比例、黑边策略和简介/评论/点赞/导航栏位置都不同。选一个平台后，可以在平台屏幕播放预览里看到真实播放效果，并在 Viewer 悬浮小窗随时切换平台。",
    en: "Each platform uses different aspect ratios, letterboxing, and UI overlays (captions, comments, likes, nav bars). Pick one to preview playback inside its frame and switch quickly from the floating Viewer bar.",
    "zh-hant": "不同平台的螢幕比例、黑邊策略與簡介/評論/按讚/導覽列位置都不同。選一個平台後，可在平台螢幕播放預覽中查看真實效果，並在 Viewer 懸浮小窗隨時切換平台。",
    ja: "各プラットフォームでアスペクト比やレターボックス、UI オーバーレイ（説明文・コメント・いいね・ナビバー）の位置が異なります。選択して再生プレビューを確認し、Viewer のフローティングバーで素早く切り替えられます。",
    es: "Cada plataforma usa distinta relación de aspecto, bandas negras y controles superpuestos. Elige una para ver la reproducción real y cambiar rápidamente desde la barra flotante del visor.",
  },
  隐藏参考线: {
    en: "Hide guides",
    "zh-hant": "隱藏參考線",
    ja: "ガイドを非表示",
    es: "Ocultar guías",
  },
  隐藏: {
    en: "Hide",
    "zh-hant": "隱藏",
    ja: "非表示",
    es: "Ocultar",
  },
  显示参考线: {
    en: "Show guides",
    "zh-hant": "顯示參考線",
    ja: "ガイドを表示",
    es: "Mostrar guías",
  },
  已隐藏提示: {
    zh: "Viewer 参考线已隐藏（插件仍在运行，可勾选上方「在 Viewer 显示参考线」恢复）。",
    en: "Viewer guides are hidden (plugin is still running — check \"Show guides in Viewer\" below to restore).",
    "zh-hant": "Viewer 參考線已隱藏（外掛仍在執行，可勾選下方「在 Viewer 顯示參考線」恢復）。",
    ja: "Viewer ガイドは非表示です（プラグインは稼働中。「Viewer にガイドを表示」をオンにすると復元できます）。",
    es: "Las guías del visor están ocultas (el complemento sigue activo; marca \"Mostrar guías en el visor\" para restaurarlas).",
  },
  平台: {
    zh: "发布平台",
    en: "Platform",
    "zh-hant": "發布平台",
    ja: "配信先",
    es: "Plataforma",
  },
  遮挡区: {
    zh: "平台遮挡区 & UI 图标",
    en: "Occlusion zones & UI",
    "zh-hant": "平台遮擋區 & UI 圖示",
    ja: "UI 干渉領域 & アイコン",
    es: "Zonas ocultas y UI",
  },
  安全区: {
    en: "Safe zone",
    "zh-hant": "安全區",
    ja: "セーフゾーン",
    es: "Zona segura",
  },
  三分线: {
    en: "Rule of thirds",
    "zh-hant": "三分線",
    ja: "三分割線",
    es: "Regla de tercios",
  },
  中心线: {
    en: "Center lines",
    "zh-hant": "中心線",
    ja: "中心線",
    es: "Líneas centrales",
  },
  不透明度: {
    en: "Opacity",
    "zh-hant": "不透明度",
    ja: "不透明度",
    es: "Opacidad",
  },
  UI示意图例: {
    zh: "虚线图标是平台 UI 示意（点赞、评论、收藏、分享、导航栏、进度条等），帮助你直观看到观众刷到时画面会被哪些控件盖住。",
    en: "Dashed icons show platform UI chrome (likes, comments, saves, shares, nav bars, scrubbers) so you can see what covers your frame.",
    "zh-hant": "虛線圖示為平台 UI 示意（按讚、評論、收藏、分享、導覽列、進度條等），協助直觀確認哪些區域會被遮擋。",
    ja: "破線アイコンはプラットフォームの UI（いいね・コメント・保存・共有・ナビバーなど）を示し、画面が隠れる範囲を確認できます。",
    es: "Los iconos punteados muestran la interfaz de la plataforma para ver qué controles cubrirán el fotograma.",
  },
  平台遮挡说明: {
    zh: "平台 UI 遮挡位置（归一化坐标）",
    en: "Platform UI occlusion (normalized)",
    "zh-hant": "平台 UI 遮擋位置（正規化座標）",
    ja: "UI 干渉位置（正規化座標）",
    es: "Oclusión de UI (normalizada)",
  },
  安全区说明: {
    zh: "保留主要人物/字幕/标题的绿色安全区。",
    en: "Keep faces, captions, and titles inside the green safe zone.",
    "zh-hant": "將主要人物、字幕與標題保留在綠色安全區內。",
    ja: "人物・字幕・タイトルは緑のセーフゾーン内に収めてください。",
    es: "Mantén rostros, subtítulos y títulos dentro de la zona verde segura.",
  },
  碰撞检查: {
    zh: "当前画面碰撞检查",
    en: "Overlap check",
    "zh-hant": "目前畫面碰撞檢查",
    ja: "重なりチェック",
    es: "Revisión de solapamiento",
  },
  无碰撞: {
    zh: "",
    en: "",
    "zh-hant": "",
    ja: "",
    es: "",
  },
  无法定位: {
    zh: "无法读取元素位置",
    en: "Unable to read item bounds",
    "zh-hant": "無法讀取元素位置",
    ja: "要素の位置を読み取れません",
    es: "No se pudo leer la posición del elemento",
  },
  让AI检查: {
    zh: "让 AI 检查遮挡",
    en: "Check with AI",
    "zh-hant": "讓 AI 檢查遮擋",
    ja: "AI で確認",
    es: "Revisar con IA",
  },
  发送中: {
    zh: "发送中…",
    en: "Sending…",
    "zh-hant": "傳送中…",
    ja: "送信中…",
    es: "Enviando…",
  },
  已发送AI: {
    zh: "已把当前平台的遮挡区与碰撞结果发给 AI 检查",
    en: "Sent occlusion zones and overlap results to AI",
    "zh-hant": "已將目前平台的遮擋區與碰撞結果送交 AI 檢查",
    ja: "干渉領域と重なり結果を AI に送信しました",
    es: "Se enviaron las zonas y solapamientos a la IA",
  },
  发送失败: {
    en: "Send failed",
    "zh-hant": "傳送失敗",
    ja: "送信に失敗しました",
    es: "Error al enviar",
  },
  保存失败: {
    zh: "保存设置失败",
    en: "Failed to save settings",
    "zh-hant": "儲存設定失敗",
    ja: "設定の保存に失敗しました",
    es: "Error al guardar los ajustes",
  },
  仅预览: {
    zh: "面板左侧是跟随时间线的完整平台屏幕播放预览（含自动黑边）；主 Viewer 只显示与视频画面重叠的部分，不会进入导出。平台 UI 以归一化坐标表示，实际版本可能略有调整。",
    en: "The left stage previews the full platform viewport synced to the timeline (with letterboxing). The main Viewer shows only the overlap on the video and never affects exports.",
    "zh-hant": "面板左側是跟隨時間軸的完整平台螢幕播放預覽（含自動黑邊）；主 Viewer 只顯示與影片重疊的部分，不會進入匯出。",
    ja: "左側のステージはタイムラインに同期した配信先ビューポート全体を表示します。メイン Viewer には映像と重なる部分のみ表示され、書き出しには含まれません。",
    es: "El escenario izquierdo muestra la pantalla completa sincronizada con la línea de tiempo. El visor principal solo superpone el área del video y no afecta la exportación.",
  },
  安全: {
    zh: "安全区",
    en: "Safe zone",
    "zh-hant": "安全區",
    ja: "セーフゾーン",
    es: "Zona segura",
  },
  安全短: {
    zh: "安全",
    en: "Safe",
    "zh-hant": "安全",
    ja: "安全",
    es: "OK",
  },
  遮挡: {
    zh: "被遮挡",
    en: "Blocked",
    "zh-hant": "被遮擋",
    ja: "干渉",
    es: "Bloqueado",
  },
  裁切: {
    zh: "被裁切",
    en: "Cropped",
    "zh-hant": "被裁切",
    ja: "切り抜き",
    es: "Recortado",
  },
  悬浮标题: {
    zh: "平台遮挡预览",
    en: "Platform overlay",
    "zh-hant": "平台遮擋預覽",
    ja: "UI オーバーレイ",
    es: "Superposición",
  },
  处遮挡: {
    zh: "处碰撞",
    en: "overlaps",
    "zh-hant": "處碰撞",
    ja: "件の干渉",
    es: "solapamientos",
  },
  无碰撞短: {
    en: "Clear",
    "zh-hant": "無碰撞",
    ja: "問題なし",
    es: "Sin cruces",
  },
  播放预览: {
    zh: "平台播放预览",
    en: "Platform preview",
    "zh-hant": "平台播放預覽",
    ja: "配信先プレビュー",
    es: "Vista de plataforma",
  },
  跟随时间线: {
    en: "Synced to timeline",
    "zh-hant": "跟隨時間軸",
    ja: "タイムライン同期",
    es: "Sincronizado",
  },
  开始预览: {
    en: "Start preview",
    "zh-hant": "開始預覽",
    ja: "プレビュー開始",
    es: "Iniciar vista previa",
  },
  在Viewer显示: {
    zh: "在 Viewer 显示参考线",
    en: "Show guides in Viewer",
    "zh-hant": "在 Viewer 顯示參考線",
    ja: "Viewer にガイドを表示",
    es: "Mostrar guías en el visor",
  },
  平台说明: {
    zh: "平台遮挡位置说明",
    en: "Zone details",
    "zh-hant": "平台遮擋位置說明",
    ja: "干渉領域の詳細",
    es: "Detalles de zonas",
  },
  预览加载失败: {
    en: "Preview failed to load",
    "zh-hant": "預覽載入失敗",
    ja: "プレビューの読み込みに失敗",
    es: "Error al cargar la vista previa",
  },
  播放: {
    en: "Play",
    "zh-hant": "播放",
    ja: "再生",
    es: "Reproducir",
  },
  暂停: {
    en: "Pause",
    "zh-hant": "暫停",
    ja: "一時停止",
    es: "Pausa",
  },

  // === Tabs & top controls ===
  播放页安全区: {
    en: "Stage & safe zones",
    "zh-hant": "播放頁安全區",
    ja: "再生画面と安全領域",
    es: "Reproductor y zonas",
  },
  多平台同屏对比: {
    en: "Compare 4 platforms",
    "zh-hant": "多平台同屏對比",
    ja: "4プラットフォーム比較",
    es: "Comparar 4 plataformas",
  },
  信息流封面预览: {
    en: "Feed cover preview",
    "zh-hant": "資訊流封面預覽",
    ja: "フィード表紙プレビュー",
    es: "Vista previa de portada",
  },
  一键通用竖屏交集: {
    en: "Universal 9:16",
    "zh-hant": "一鍵通用直式交集",
    ja: "共通縦型セーフゾーン",
    es: "9:16 universal",
  },
  捕获当前帧: {
    en: "Capture frame",
    "zh-hant": "擷取目前影格",
    ja: "現在フレームを取得",
    es: "Capturar fotograma",
  },
  "抓帧中…": {
    en: "Capturing…",
    "zh-hant": "擷取中…",
    ja: "取得中…",
    es: "Capturando…",
  },
  "刷新抓帧 ({frame}f)": {
    en: "Refresh ({frame}f)",
    "zh-hant": "重新擷取 ({frame}f)",
    ja: "再取得 ({frame}f)",
    es: "Actualizar ({frame}f)",
  },

  // === Dynamic toggles & actions ===
  文案展开: {
    en: "Expanded caption",
    "zh-hant": "文案展開",
    ja: "説明文を展開",
    es: "Texto expandido",
  },
  电商挂车: {
    en: "Shop cart card",
    "zh-hant": "電商購物車",
    ja: "商品カート",
    es: "Tarjeta de tienda",
  },
  "推广/广告位": {
    en: "Ad CTA slot",
    "zh-hant": "推廣/廣告位",
    ja: "広告 CTA 枠",
    es: "Espacio de anuncio",
  },
  "一键移入安全区 ({n})": {
    en: "Fit into safe zone ({n})",
    "zh-hant": "一鍵移入安全區 ({n})",
    ja: "安全領域へ移動 ({n})",
    es: "Ajustar a zona segura ({n})",
  },
  "调整中…": {
    en: "Moving…",
    "zh-hant": "調整中…",
    ja: "移動中…",
    es: "Moviendo…",
  },
  移入: {
    en: "Fit",
    "zh-hant": "移入",
    ja: "移動",
    es: "Ajustar",
  },
  "移入安全区失败：{msg}": {
    en: "Failed to fit items into safe zone: {msg}",
    "zh-hant": "移入安全區失敗：{msg}",
    ja: "安全領域への移動に失敗しました：{msg}",
    es: "Error al mover a zona segura: {msg}",
  },
  "已将 {n} 个越界图层移入安全区（支持 ⌘Z 撤销）": {
    en: "Moved {n} layer(s) into the safe zone (undoable with ⌘Z)",
    "zh-hant": "已將 {n} 個越界圖層移入安全區（支援 ⌘Z 撤銷）",
    ja: "{n} 件のレイヤーをセーフゾーンへ移動しました（⌘Z で取り消し可）",
    es: "Se movieron {n} capas a la zona segura (deshacer con ⌘Z)",
  },
  当前越界图层为全屏层或已在安全边界内: {
    en: "Flagged items are full-canvas or already inside the safe bounds",
    "zh-hant": "目前越界圖層為全螢幕層或已在安全邊界內",
    ja: "対象レイヤーは全画面サイズか、すでに安全領域内です",
    es: "Las capas marcadas ocupan todo el lienzo o ya están dentro de la zona segura",
  },
  超出安全区: {
    en: "Outside safe zone",
    "zh-hant": "超出安全區",
    ja: "セーフゾーン外",
    es: "Fuera de zona segura",
  },
  "与「{label}」重叠": {
    en: "Overlaps \"{label}\"",
    "zh-hant": "與「{label}」重疊",
    ja: "「{label}」と重なり",
    es: "Solapa «{label}»",
  },
  收起碰撞列表: {
    en: "Collapse list",
    "zh-hant": "收合碰撞清單",
    ja: "リストを折りたたむ",
    es: "Contraer lista",
  },
  "展开其余 {n} 处碰撞": {
    en: "Show {n} more overlap(s)",
    "zh-hant": "展開其餘 {n} 處碰撞",
    ja: "残り {n} 件の干渉を表示",
    es: "Mostrar {n} más",
  },
  "展开其余 {n} 处碰撞（共 {total} 处）": {
    en: "Show {n} more ({total} total)",
    "zh-hant": "展開其餘 {n} 處碰撞（共 {total} 處）",
    ja: "残り {n} 件を表示（全 {total} 件）",
    es: "Mostrar {n} más ({total} en total)",
  },
  "全屏 MG ×{n} 需看预览确认": {
    en: "{n} full-canvas MG layer(s) need visual check",
    "zh-hant": "全螢幕 MG ×{n} 需看預覽確認",
    ja: "全画面 MG ×{n} はプレビューで確認",
    es: "{n} capa(s) MG completas requieren revisión visual",
  },
  "未发现字幕/文字/MG 遮挡": {
    en: "No subtitle, text, or MG overlaps",
    "zh-hant": "未發現字幕/文字/MG 遮擋",
    ja: "字幕・テキスト・MG の干渉はありません",
    es: "Sin solapamientos en subtítulos, texto o MG",
  },

  // === Compare & Feed tabs ===
  "同屏对比 4 大竖屏平台遮挡区与安全框（点击任意卡片可切换主 Viewer 参考线；勾选「文案展开 / 电商挂车」时同步叠加模拟）。": {
    en: "Compare occlusion zones and safe frames across 4 vertical platforms. Click any card to switch the main Viewer overlay.",
    "zh-hant": "同屏對比 4 大直式平台遮擋區與安全框（點擊任意卡片可切換主 Viewer 參考線；勾選動態開關時同步疊加）。",
    ja: "4つの縦型プラットフォームの干渉領域と安全枠を並べて比較。カードをクリックするとメイン Viewer を切り替えます。",
    es: "Compara zonas ocultas y seguras en 4 plataformas verticales. Haz clic en cualquier tarjeta para cambiar el visor.",
  },
  点击右上角捕获当前帧: {
    en: "Click \"Capture frame\" above",
    "zh-hant": "點擊右上角擷取目前影格",
    ja: "右上の「現在フレームを取得」をクリック",
    es: "Haz clic en «Capturar fotograma»",
  },
  "{n} 碰撞": {
    en: "{n} overlaps",
    "zh-hant": "{n} 碰撞",
    ja: "{n} 干渉",
    es: "{n} cruces",
  },
  "封面/信息流标题：": {
    en: "Cover / feed title:",
    "zh-hant": "封面/資訊流標題：",
    ja: "表紙・フィードタイトル：",
    es: "Título de portada:",
  },
  "输入拟定发布标题以预览 1–2 行截断效果…": {
    en: "Enter a draft title to preview 1–2 line truncation…",
    "zh-hant": "輸入擬定發布標題以預覽 1–2 行截斷效果…",
    ja: "タイトルを入力して 1〜2 行の省略表示を確認…",
    es: "Escribe un título para ver el recorte de 1–2 líneas…",
  },
  同步模拟文案: {
    en: "Sync mock caption",
    "zh-hant": "同步模擬文案",
    ja: "モック本文と同期",
    es: "Sincronizar texto",
  },
  "✦ 让 AI 优化封面/标题": {
    en: "✦ Optimize cover & title with AI",
    "zh-hant": "✦ 讓 AI 最佳化封面/標題",
    ja: "✦ AI で表紙・タイトル改善",
    es: "✦ Optimizar portada y título con IA",
  },
  已将信息流封面与标题发给AI生成优化建议: {
    en: "Sent feed cover & title to AI for optimization suggestions",
    "zh-hant": "已將資訊流封面與標題傳給 AI 產生最佳化建議",
    ja: "表紙とタイトルを AI に送信して改善案を依頼しました",
    es: "Se enviaron portada y título a la IA",
  },
  "点上方「捕获当前帧」预览裁切效果": {
    en: "Capture a frame above to preview crop",
    "zh-hant": "點上方「擷取目前影格」預覽裁切效果",
    ja: "上の「現在フレームを取得」でトリミングを確認",
    es: "Captura un fotograma arriba para ver el recorte",
  },
  "请输入标题…": {
    en: "Enter a title…",
    "zh-hant": "請輸入標題…",
    ja: "タイトルを入力…",
    es: "Escribe un título…",
  },
  创作者示例: {
    en: "Sample creator",
    "zh-hant": "創作者範例",
    ja: "サンプル投稿者",
    es: "Creador de ejemplo",
  },
  "{author} · 刚刚": {
    en: "{author} · Just now",
    "zh-hant": "{author} · 剛剛",
    ja: "{author} · たった今",
    es: "{author} · Ahora",
  },
  "最多 {n} 行": {
    en: "Max {n} lines",
    "zh-hant": "最多 {n} 行",
    ja: "最大 {n} 行",
    es: "Máx. {n} líneas",
  },
  一条让人忍不住点进来的高完播率视频标题示例: {
    en: "A scroll-stopping video title that keeps viewers watching",
    "zh-hant": "一條讓人忍不住點進來的高完播率影片標題範例",
    ja: "思わずタップしたくなる高視聴維持率タイトルのサンプル",
    es: "Un título irresistible para maximizar la retención",
  },

  // === Mock profile preset card ===
  "模拟内容预设（可选）": {
    en: "Mock profile & caption (optional)",
    "zh-hant": "模擬內容預設（可選）",
    ja: "モック投稿内容（任意）",
    es: "Perfil y texto simulado (opcional)",
  },
  已启用真实预览: {
    en: "Custom preview on",
    "zh-hant": "已啟用真實預覽",
    ja: "実表示オン",
    es: "Vista real activa",
  },
  默认线框: {
    en: "Wireframe",
    "zh-hant": "預設線框",
    ja: "ワイヤーフレーム",
    es: "Esquema",
  },
  清空还原: {
    en: "Reset wireframe",
    "zh-hant": "清空還原",
    ja: "リセット",
    es: "Restaurar",
  },
  上传头像: {
    en: "Upload avatar",
    "zh-hant": "上傳頭像",
    ja: "アイコン登録",
    es: "Subir avatar",
  },
  "处理中…": {
    en: "Processing…",
    "zh-hant": "處理中…",
    ja: "処理中…",
    es: "Procesando…",
  },
  "或粘贴头像 URL（可选）": {
    en: "Or paste avatar URL (optional)",
    "zh-hant": "或貼上頭像 URL（可選）",
    ja: "または画像 URL（任意）",
    es: "O pega URL del avatar (opcional)",
  },
  移除: {
    en: "Remove",
    "zh-hant": "移除",
    ja: "削除",
    es: "Quitar",
  },
  昵称: {
    en: "Handle / name",
    "zh-hant": "暱稱",
    ja: "アカウント名",
    es: "Nombre / usuario",
  },
  "留空显示默认线框，如：@创作者名": {
    en: "Leave empty for wireframe, e.g. @creator",
    "zh-hant": "留空顯示預設線框，如：@創作者名",
    ja: "空欄なら破線表示（例：@creator）",
    es: "Vacío = esquema, ej. @creador",
  },
  "文案 / 标题": {
    en: "Caption / title",
    "zh-hant": "文案 / 標題",
    ja: "キャプション / タイトル",
    es: "Descripción / título",
  },
  "留空显示默认占位文案；填写后实时预览遮挡与换行": {
    en: "Leave empty for default placeholder; type to preview real wrapping & overlap",
    "zh-hant": "留空顯示預設佔位文案；填寫後即時預覽遮擋與換行",
    ja: "空欄なら既定表示。入力すると折り返しや干渉を即時確認",
    es: "Vacío = marcador; escribe para ver ajuste y solapamiento real",
  },
  "简介 / 话题 / 音乐": {
    en: "Bio / hashtags / audio",
    "zh-hant": "簡介 / 話題 / 音樂",
    ja: "タグ / BGM 情報",
    es: "Bio / hashtags / audio",
  },
  "留空不覆盖，如：#剪辑技巧 · 原声BGM": {
    en: "Optional, e.g. #editing · Original audio",
    "zh-hant": "留空不覆蓋，如：#剪輯技巧 · 原聲BGM",
    ja: "任意（例：#編集テク · オリジナル音源）",
    es: "Opcional, ej. #edición · Audio original",
  },
  "全部留空即恢复默认虚线线框；设置按当前工程自动保存。": {
    en: "Leaving all fields blank restores the dashed wireframe. Saved per project.",
    "zh-hant": "全部留空即恢復預設虛線線框；設定依目前專案自動儲存。",
    ja: "すべて空欄にすると破線表示に戻ります。プロジェクトごとに自動保存されます。",
    es: "Si dejas todo vacío vuelve el esquema punteado. Se guarda por proyecto.",
  },
  口播博主: {
    en: "Talking head",
    "zh-hant": "口播創作者",
    ja: "トーク系",
    es: "Creador hablando",
  },
  带货种草: {
    en: "Product review",
    "zh-hant": "帶貨種草",
    ja: "商品紹介",
    es: "Reseña de producto",
  },
  "探店 Vlog": {
    en: "Cafe Vlog",
    "zh-hant": "探店 Vlog",
    ja: "カフェ Vlog",
    es: "Vlog de café",
  },

  // === Platforms & confidence labels ===
  无遮挡: {
    en: "None",
    "zh-hant": "無遮擋",
    ja: "なし",
    es: "Sin overlay",
  },
  原始画幅: {
    en: "Source",
    "zh-hant": "原始畫幅",
    ja: "元サイズ",
    es: "Original",
  },
  官方模板实测: {
    en: "Official template",
    "zh-hant": "官方模板實測",
    ja: "公式テンプレート",
    es: "Plantilla oficial",
  },
  官方指南: {
    en: "Official guide",
    "zh-hant": "官方指南",
    ja: "公式ガイド",
    es: "Guía oficial",
  },
  第三方实测: {
    en: "3rd-party measured",
    "zh-hant": "第三方實測",
    ja: "サードパーティ実測",
    es: "Medición externa",
  },
  公开资料推导: {
    en: "Derived estimate",
    "zh-hant": "公開資料推導",
    ja: "公開資料から推定",
    es: "Estimación pública",
  },
  "platform.douyin.name": {
    zh: "抖音",
    en: "Douyin",
    "zh-hant": "抖音",
    ja: "Douyin",
    es: "Douyin",
  },
  "platform.douyin.summary": {
    zh: "全屏竖版；顶部频道栏、右侧互动栏、底部作者/文案/音乐和导航最容易遮挡。",
    en: "Full-screen vertical; top tabs, right action rail, bottom caption/audio, and nav bar commonly cover content.",
    "zh-hant": "全螢幕直式；頂部頻道列、右側互動欄、底部作者/文案/音樂與導覽列最易遮擋。",
    ja: "全画面縦型。上部タブ、右アクション列、下部キャプション・音源、ナビバーが干渉しやすいです。",
    es: "Vertical a pantalla completa; las pestañas, botones derechos, texto inferior y barra de navegación suelen cubrir contenido.",
  },
  "platform.xiaohongshu.name": {
    zh: "小红书",
    en: "Xiaohongshu",
    "zh-hant": "小紅書",
    ja: "Xiaohongshu",
    es: "Xiaohongshu",
  },
  "platform.xiaohongshu.summary": {
    zh: "3:4 笔记信息流；顶部约 150px、底部约 200px、右侧互动栏约 120px 宽。",
    en: "3:4 vertical feed; ~150px top bar, ~200px bottom info, ~120px right action rail.",
    "zh-hant": "3:4 筆記資訊流；頂部約 150px、底部約 200px、右側互動欄約 120px 寬。",
    ja: "3:4 縦型フィード。上部約 150px、下部約 200px、右アクション列約 120px。",
    es: "Feed vertical 3:4; ~150px arriba, ~200px abajo y columna derecha de ~120px.",
  },
  "platform.wechat-channels.name": {
    zh: "微信视频号",
    en: "WeChat Channels",
    "zh-hant": "微信影片號",
    ja: "WeChat Channels",
    es: "WeChat Channels",
  },
  "platform.wechat-channels.summary": {
    zh: "全屏竖版；没有右侧竖排互动栏，互动按钮/文案/评论都在底部（约 450px），右上角有关注按钮。",
    en: "Full-screen vertical; actions sit along the bottom (~450px reserve) with a follow button top-right.",
    "zh-hant": "全螢幕直式；無右側直排互動欄，按鈕/文案/評論皆在底部（約 450px），右上角有關注按鈕。",
    ja: "全画面縦型。右列ボタンはなく、操作と説明は下部（約 450px）、右上にフォローボタンがあります。",
    es: "Vertical a pantalla completa; sin columna derecha, acciones abajo (~450px) y botón de seguir arriba a la derecha.",
  },
  "platform.bilibili.name": {
    zh: "B站",
    en: "Bilibili",
    "zh-hant": "B站",
    ja: "Bilibili",
    es: "Bilibili",
  },
  "platform.bilibili.summary": {
    zh: "横屏播放页；底部约 10% 控制栏、左右约 80px 边距、顶部标题栏，以及可能飘过的弹幕层。",
    en: "Landscape player; ~10% bottom bar, ~80px side margins, top title, and floating danmaku overlay.",
    "zh-hant": "橫式播放頁；底部約 10% 控制列、左右約 80px 邊距、頂部標題列與彈幕懸浮層。",
    ja: "横型プレイヤー。下部約 10% の操作バー、左右約 80px 余白、上部タイトル、弾幕レイヤーがあります。",
    es: "Reproductor horizontal; barra inferior ~10%, márgenes laterales ~80px, título superior y capa danmaku.",
  },
  "platform.youtube.name": {
    zh: "YouTube",
    en: "YouTube",
    "zh-hant": "YouTube",
    ja: "YouTube",
    es: "YouTube",
  },
  "platform.youtube.summary": {
    zh: "横屏播放器；顶部约 140px、底部约 162px、左右约 96px 安全边距，底部控制条与片尾推荐卡片遮挡。",
    en: "Landscape player; ~140px top, ~162px bottom, ~96px side margins; controls and end-screen cards overlap.",
    "zh-hant": "橫式播放器；頂部約 140px、底部約 162px、左右約 96px 安全邊距，需避開控制條與片尾卡片。",
    ja: "横型プレイヤー。上約 140px・下約 162px・左右約 96px の安全余白、操作バーや終了画面カードに注意。",
    es: "Reproductor horizontal; márgenes de ~140px arriba, ~162px abajo y ~96px laterales; evita controles y tarjetas finales.",
  },
  "platform.youtube-shorts.name": {
    zh: "YouTube Shorts",
    en: "YouTube Shorts",
    "zh-hant": "YouTube Shorts",
    ja: "YouTube Shorts",
    es: "YouTube Shorts",
  },
  "platform.youtube-shorts.summary": {
    zh: "竖屏 Shorts；官方模板：顶部 288px、底部 672px、左 48px、右 192px；右侧竖排按钮 + 底部标题/频道 + 进度条。",
    en: "Vertical Shorts; official template reserves 288px top, 672px bottom, 48px left, 192px right.",
    "zh-hant": "直式 Shorts；官方模板：頂部 288px、底部 672px、左 48px、右 192px。",
    ja: "縦型 Shorts。公式テンプレート：上 288px、下 672px、左 48px、右 192px。",
    es: "Shorts vertical; plantilla oficial: 288px arriba, 672px abajo, 48px izquierda, 192px derecha.",
  },
  "platform.instagram-reels.name": {
    zh: "Instagram Reels",
    en: "Instagram Reels",
    "zh-hant": "Instagram Reels",
    ja: "Instagram Reels",
    es: "Instagram Reels",
  },
  "platform.instagram-reels.summary": {
    zh: "竖屏 Reels；官方边距：顶部 14%（269px）、底部 35%（672px）、两侧 6%（65px）；右侧互动栏与底部文案区遮挡。",
    en: "Vertical Reels; official margins: 14% top, 35% bottom, 6% sides; right rail & bottom caption overlap.",
    "zh-hant": "直式 Reels；官方邊距：頂部 14%（269px）、底部 35%（672px）、兩側 6%（65px）。",
    ja: "縦型 Reels。公式余白：上 14%（269px）・下 35%（672px）・左右 6%（65px）。",
    es: "Reels vertical; márgenes oficiales: 14% arriba, 35% abajo y 6% a los lados.",
  },
  "platform.universal-vertical.name": {
    zh: "通用竖屏交集",
    en: "Universal 9:16",
    "zh-hant": "通用直式交集",
    ja: "共通縦型セーフゾーン",
    es: "9:16 universal",
  },
  "platform.universal-vertical.summary": {
    zh: "四平台（抖音/小红书/视频号/Reels）安全区最大交集，一稿多发防遮挡。",
    en: "Strict safe-zone intersection across Douyin, Xiaohongshu, WeChat Channels, and Reels.",
    "zh-hant": "四平台（抖音/小紅書/影片號/Reels）安全區最大交集，一稿多發防遮擋。",
    ja: "Douyin・Xiaohongshu・WeChat Channels・Reels の共通安全領域。マルチ投稿向け。",
    es: "Intersección segura para Douyin, Xiaohongshu, WeChat Channels y Reels.",
  },

  // === Feed mockup names ===
  "feed.xhs-dual.name": {
    zh: "小红书双列",
    en: "Xiaohongshu grid",
    "zh-hant": "小紅書雙列",
    ja: "Xiaohongshu 2列",
    es: "Cuadrícula Xiaohongshu",
  },
  "feed.xhs-dual.aspect": {
    zh: "3:4 竖图",
    en: "3:4 portrait",
    "zh-hant": "3:4 直圖",
    ja: "3:4 縦",
    es: "3:4 vertical",
  },
  "feed.bili-home.name": {
    zh: "B站首页推荐",
    en: "Bilibili home",
    "zh-hant": "B站首頁推薦",
    ja: "Bilibili ホーム",
    es: "Inicio Bilibili",
  },
  "feed.bili-home.aspect": {
    zh: "16:9 横版",
    en: "16:9 landscape",
    "zh-hant": "16:9 橫版",
    ja: "16:9 横",
    es: "16:9 horizontal",
  },
  "feed.douyin-grid.name": {
    zh: "抖音主页 3 列",
    en: "Douyin profile 3-col",
    "zh-hant": "抖音主頁 3 列",
    ja: "Douyin 3列",
    es: "Perfil Douyin 3 col.",
  },
  "feed.douyin-grid.aspect": {
    zh: "3:4 主页裁切",
    en: "3:4 profile crop",
    "zh-hant": "3:4 主頁裁切",
    ja: "3:4 プロフィール枠",
    es: "Recorte 3:4",
  },
  "feed.yt-feed.name": {
    zh: "YouTube 推荐流",
    en: "YouTube feed",
    "zh-hant": "YouTube 推薦流",
    ja: "YouTube フィード",
    es: "Feed de YouTube",
  },
  "feed.yt-feed.aspect": {
    zh: "16:9 横版",
    en: "16:9 landscape",
    "zh-hant": "16:9 橫版",
    ja: "16:9 横",
    es: "16:9 horizontal",
  },

  // === Playback summary templates ===
  "summary.none": {
    zh: "源画面 {source} → {platform} {ratio}：画幅一致，铺满屏幕，无黑边。",
    en: "Source {source} → {platform} {ratio}: exact match, full frame with no black bars.",
    "zh-hant": "來源畫面 {source} → {platform} {ratio}：畫幅一致，鋪滿螢幕，無黑邊。",
    ja: "元映像 {source} → {platform} {ratio}：比率一致、黒帯なしの全画面表示。",
    es: "Origen {source} → {platform} {ratio}: ajuste exacto, pantalla completa sin bandas.",
  },
  "summary.letterbox": {
    zh: "源画面 {source} → {platform} {ratio}：平台自动上下补黑边，视频居中占屏幕高 {pct}%（上下黑边各 {bar}%）。顶部/底部平台 UI 在视频外黑边上，不计入遮挡；只标注与视频重叠的 UI 区域。",
    en: "Source {source} → {platform} {ratio}: letterboxed, video fills {pct}% of height ({bar}% bars top/bottom). UI over black bars is excluded from overlaps.",
    "zh-hant": "來源畫面 {source} → {platform} {ratio}：自動上下補黑邊，影片置中占高 {pct}%（上下各 {bar}%）。黑邊上的 UI 不計入遮擋。",
    ja: "元映像 {source} → {platform} {ratio}：上下黒帯（映像高 {pct}%、帯各 {bar}%）。黒帯上の UI は干渉対象外。",
    es: "Origen {source} → {platform} {ratio}: bandas arriba/abajo (video {pct}% de alto, {bar}% cada banda). La UI sobre bandas no cuenta como solapamiento.",
  },
  "summary.pillarbox": {
    zh: "源画面 {source} → {platform} {ratio}：平台自动左右补黑边，视频居中占屏幕宽 {pct}%（左右黑边各 {bar}%）。只标注与视频重叠的平台 UI 区域。",
    en: "Source {source} → {platform} {ratio}: pillarboxed, video fills {pct}% of width ({bar}% bars left/right). Only UI overlapping the video is flagged.",
    "zh-hant": "來源畫面 {source} → {platform} {ratio}：自動左右補黑邊，影片置中占寬 {pct}%（左右各 {bar}%）。僅標註與影片重疊區域。",
    ja: "元映像 {source} → {platform} {ratio}：左右黒帯（映像幅 {pct}%、帯各 {bar}%）。映像に重なる UI のみ表示。",
    es: "Origen {source} → {platform} {ratio}: bandas laterales (video {pct}% de ancho, {bar}% cada lado). Solo se marca la UI sobre el video.",
  },
  全屏: {
    en: "Fullscreen",
    "zh-hant": "全螢幕",
    ja: "全画面",
    es: "Pantalla completa",
  },
  取消全屏: {
    en: "Exit fullscreen",
    "zh-hant": "取消全螢幕",
    ja: "全画面解除",
    es: "Salir de pantalla completa",
  },
};

export const CATALOGS: Record<SupportedLocale, Record<string, string>> = (() => {
  const catalogs: Record<SupportedLocale, Record<string, string>> = {
    en: {},
    zh: {},
    es: {},
    ja: {},
    "zh-hant": {},
  };
  for (const [key, entry] of Object.entries(MESSAGES)) {
    catalogs.zh[key] = entry.zh ?? key;
    catalogs.en[key] = entry.en;
    catalogs["zh-hant"][key] = entry["zh-hant"];
    catalogs.ja[key] = entry.ja;
    catalogs.es[key] = entry.es;
  }
  return catalogs;
})();

export function translateFor(
  locale: string | undefined,
  key: string,
  params?: Record<string, string | number>,
): string {
  const loc = (SUPPORTED_LOCALES as readonly string[]).includes(locale ?? "")
    ? (locale as SupportedLocale)
    : "en";
  const template = CATALOGS[loc]?.[key] ?? CATALOGS.en[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}
