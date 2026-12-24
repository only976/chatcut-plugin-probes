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
  // === Core chrome ===
  标题: { zh: "本地素材库", en: "Local Vault", "zh-hant": "本地素材庫", ja: "ローカル素材庫", es: "Bóveda local" },
  全屏: { en: "Fullscreen", "zh-hant": "全螢幕", ja: "全画面", es: "Pantalla completa" },
  取消全屏: { en: "Exit fullscreen", "zh-hant": "取消全螢幕", ja: "全画面解除", es: "Salir de pantalla completa" },
  关闭: { en: "Close", "zh-hant": "關閉", ja: "閉じる", es: "Cerrar" },
  保存: { en: "Save", "zh-hant": "儲存", ja: "保存", es: "Guardar" },
  添加: { en: "Add", "zh-hant": "新增", ja: "追加", es: "Añadir" },
  取消: { en: "Cancel", "zh-hant": "取消", ja: "キャンセル", es: "Cancelar" },
  删除: { en: "Delete", "zh-hant": "刪除", ja: "削除", es: "Eliminar" },
  重置筛选: { en: "Reset", "zh-hant": "重設篩選", ja: "リセット", es: "Restablecer" },

  // === Folders & scanning ===
  "添加目录": { en: "Add folder", "zh-hant": "新增目錄", ja: "フォルダ追加", es: "Añadir carpeta" },
  "手动路径": { en: "Path", "zh-hant": "手動路徑", ja: "パス入力", es: "Ruta" },
  "输入本地文件夹绝对路径…": {
    en: "Enter absolute folder path…",
    "zh-hant": "輸入本地資料夾絕對路徑…",
    ja: "ローカルフォルダの絶対パスを入力…",
    es: "Introduce la ruta absoluta…",
  },
  全部目录: { en: "All folders", "zh-hant": "全部目錄", ja: "すべて", es: "Todas" },
  重新扫描: { en: "Rescan", "zh-hant": "重新掃描", ja: "再スキャン", es: "Reescanear" },
  "扫描中…": { en: "Scanning…", "zh-hant": "掃描中…", ja: "スキャン中…", es: "Escaneando…" },
  "扫描完成：共 {scanned} 个，新增 {added}，重连 {relinked}，缺失 {missing}": {
    en: "Scanned {scanned}: +{added} new, {relinked} relinked, {missing} missing",
    "zh-hant": "掃描完成：共 {scanned} 個，新增 {added}，重連 {relinked}，缺失 {missing}",
    ja: "スキャン完了：{scanned} 件（新規 {added} / 再接続 {relinked} / 欠落 {missing}）",
    es: "Escaneados {scanned}: +{added} nuevos, {relinked} reenlazados, {missing} faltantes",
  },
  "移除目录「{name}」及其索引？（不会删除磁盘文件）": {
    en: "Remove folder \"{name}\" from index? (Files on disk will NOT be deleted.)",
    "zh-hant": "移除目錄「{name}」及其索引？（不會刪除磁碟檔案）",
    ja: "フォルダ「{name}」をインデックスから削除しますか？（実ファイルは消えません）",
    es: "¿Quitar \"{name}\" del índice? (No se borrarán archivos del disco.)",
  },
  "扫描失败：{msg}": {
    en: "Scan failed: {msg}",
    "zh-hant": "掃描失敗：{msg}",
    ja: "スキャン失敗：{msg}",
    es: "Error al escanear: {msg}",
  },
  "未检测到 ffmpeg/ffprobe，仅显示基础文件信息": {
    en: "ffmpeg/ffprobe not found — showing basic file info only",
    "zh-hant": "未偵測到 ffmpeg/ffprobe，僅顯示基礎檔案資訊",
    ja: "ffmpeg/ffprobe が見つからないため基本情報のみ表示",
    es: "No se detectó ffmpeg/ffprobe — solo info básica",
  },

  // === Facets ===
  "facet.places": { zh: "地点", en: "Place", "zh-hant": "地點", ja: "場所", es: "Lugar" },
  "facet.subjects": { zh: "人物/主体", en: "Subject", "zh-hant": "人物/主體", ja: "被写体", es: "Sujeto" },
  "facet.actions": { zh: "事件/动作", en: "Action", "zh-hant": "事件/動作", ja: "行動/出来事", es: "Acción" },
  "facet.moods": { zh: "情绪/用途", en: "Mood & Use", "zh-hant": "情緒/用途", ja: "雰囲気/用途", es: "Ánimo / Uso" },
  "facet.tags": { zh: "自定义标签", en: "Tags", "zh-hant": "自訂標籤", ja: "タグ", es: "Etiquetas" },

  "facetPlaceholder.places": { zh: "如：京都、海边、工作室", en: "e.g. Kyoto, beach, studio", "zh-hant": "如：京都、海邊、工作室", ja: "例：京都、海辺、スタジオ", es: "ej. Kioto, playa, estudio" },
  "facetPlaceholder.subjects": { zh: "如：黑猫、咖啡机、自己", en: "e.g. black cat, coffee, host", "zh-hant": "如：黑貓、咖啡機、自己", ja: "例：黒猫、コーヒー、人物", es: "ej. gato, café, presentador" },
  "facetPlaceholder.actions": { zh: "如：拆箱、散步、冲咖啡", en: "e.g. unboxing, walking, brewing", "zh-hant": "如：開箱、散步、沖咖啡", ja: "例：開封、散歩、ドリップ", es: "ej. unboxing, caminar, servir" },
  "facetPlaceholder.moods": { zh: "如：治愈、紧张、开场Hook", en: "e.g. calm, tense, hook", "zh-hant": "如：療癒、緊張、開場Hook", ja: "例：癒し、緊張、冒頭フック", es: "ej. calma, tensión, hook" },
  "facetPlaceholder.tags": { zh: "如：系列名、备选", en: "e.g. series, alt take", "zh-hant": "如：系列名、備選", ja: "例：シリーズ名、別テイク", es: "ej. serie, toma alternativa" },

  // === Mood presets ===
  "mood.治愈": { zh: "治愈", en: "Cozy", "zh-hant": "療癒", ja: "癒し", es: "Acogedor" },
  "mood.孤独": { zh: "孤独", en: "Solitude", "zh-hant": "孤獨", ja: "孤独", es: "Soledad" },
  "mood.紧张": { zh: "紧张", en: "Tense", "zh-hant": "緊張", ja: "緊張", es: "Tenso" },
  "mood.高级感": { zh: "高级感", en: "Premium", "zh-hant": "高級感", ja: "高級感", es: "Premium" },
  "mood.热闹": { zh: "热闹", en: "Lively", "zh-hant": "熱鬧", ja: "賑やか", es: "Animado" },
  "mood.搞笑": { zh: "搞笑", en: "Funny", "zh-hant": "搞笑", ja: "面白い", es: "Gracioso" },
  "mood.开场Hook": { zh: "开场Hook", en: "Hook", "zh-hant": "開場Hook", ja: "冒頭フック", es: "Gancho" },
  "mood.转场空镜": { zh: "转场空镜", en: "B-roll", "zh-hant": "轉場空鏡", ja: "Bロール", es: "B-roll" },
  "mood.产品展示": { zh: "产品展示", en: "Product", "zh-hant": "產品展示", ja: "製品紹介", es: "Producto" },
  "mood.常用音效": { zh: "常用音效", en: "Go-to SFX", "zh-hant": "常用音效", ja: "定番SE", es: "SFX clave" },

  // === Media kinds & filters ===
  全部: { en: "All", "zh-hant": "全部", ja: "すべて", es: "Todo" },
  视频: { en: "Video", "zh-hant": "影片", ja: "動画", es: "Video" },
  图片: { en: "Image", "zh-hant": "圖片", ja: "画像", es: "Imagen" },
  音频: { en: "Audio", "zh-hant": "音訊", ja: "音声", es: "Audio" },
  全部画幅: { en: "Any aspect", "zh-hant": "全部畫幅", ja: "比率すべて", es: "Todo formato" },
  横屏: { en: "Landscape", "zh-hant": "橫屏", ja: "横長", es: "Horizontal" },
  竖屏: { en: "Portrait", "zh-hant": "直屏", ja: "縦長", es: "Vertical" },
  方形: { en: "Square", "zh-hant": "方形", ja: "正方形", es: "Cuadrado" },
  全部时长: { en: "Any length", "zh-hant": "全部時長", ja: "長さすべて", es: "Cualquier dur." },
  "≤5s": { en: "≤5s", "zh-hant": "≤5s", ja: "≤5秒", es: "≤5s" },
  "5–30s": { en: "5–30s", "zh-hant": "5–30s", ja: "5–30秒", es: "5–30s" },
  "30s+": { en: "30s+", "zh-hant": "30s+", ja: "30秒+", es: "30s+" },
  "60fps+": { en: "60fps+", "zh-hant": "60fps+", ja: "60fps+", es: "60fps+" },
  仅星标: { en: "Starred", "zh-hant": "僅星標", ja: "★のみ", es: "Favoritos" },
  未打标: { en: "Untagged", "zh-hant": "未打標", ja: "未タグ", es: "Sin etiquetas" },
  "搜地点、人物、事件、情绪、笔记或文件名…": {
    en: "Search place, subject, action, mood, notes or filename…",
    "zh-hant": "搜地點、人物、事件、情緒、筆記或檔名…",
    ja: "場所・被写体・行動・雰囲気・メモ・ファイル名で検索…",
    es: "Buscar lugar, sujeto, acción, ánimo, notas o archivo…",
  },
  "color.red": { zh: "红", en: "Red", "zh-hant": "紅", ja: "赤", es: "Rojo" },
  "color.orange": { zh: "橙", en: "Orange", "zh-hant": "橙", ja: "橙", es: "Naranja" },
  "color.yellow": { zh: "黄", en: "Yellow", "zh-hant": "黃", ja: "黄", es: "Amarillo" },
  "color.green": { zh: "绿", en: "Green", "zh-hant": "綠", ja: "緑", es: "Verde" },
  "color.teal": { zh: "青", en: "Teal", "zh-hant": "青", ja: "青緑", es: "Turquesa" },
  "color.blue": { zh: "蓝", en: "Blue", "zh-hant": "藍", ja: "青", es: "Azul" },
  "color.purple": { zh: "紫", en: "Purple", "zh-hant": "紫", ja: "紫", es: "Morado" },
  "color.pink": { zh: "粉", en: "Pink", "zh-hant": "粉", ja: "桃", es: "Rosa" },
  "color.neutral": { zh: "灰白", en: "Neutral", "zh-hant": "灰白", ja: "モノトーン", es: "Neutro" },
  "brightness.dark": { zh: "暗调", en: "Dark", "zh-hant": "暗調", ja: "暗め", es: "Oscuro" },
  "brightness.mid": { zh: "适中", en: "Mid", "zh-hant": "適中", ja: "標準", es: "Medio" },
  "brightness.bright": { zh: "明亮", en: "Bright", "zh-hant": "明亮", ja: "明るめ", es: "Luminoso" },
  "temp.warm": { zh: "暖色", en: "Warm", "zh-hant": "暖色", ja: "暖色", es: "Cálido" },
  "temp.cool": { zh: "冷色", en: "Cool", "zh-hant": "冷色", ja: "寒色", es: "Frío" },
  "temp.neutral": { zh: "中性", en: "Neutral", "zh-hant": "中性", ja: "中立", es: "Neutro" },

  // === Empty states ===
  把你的本地素材变成跨项目资产库: {
    en: "Turn local folders into a searchable cross-project vault",
    "zh-hant": "把你的本地素材變成跨專案資產庫",
    ja: "ローカルフォルダをプロジェクト横断の検索可能ライブラリに",
    es: "Convierte carpetas locales en una bóveda reutilizable",
  },
  "添加常备空镜、音效或拍摄目录，自动扫描画幅、帧率、多帧缩略图与主色调；用「地点 / 人物 / 事件 / 情绪」记录内容，以后剪片秒搜复用。": {
    en: "Add footage, B-roll or SFX folders to index aspect, fps, filmstrips and colors automatically. Tag by place, subject, action and mood so every future edit finds clips in seconds.",
    "zh-hant": "新增常備空鏡、音效或拍攝目錄，自動掃描畫幅、幀率、多影格縮圖與主色調；用「地點 / 人物 / 事件 / 情緒」記錄內容，以後剪片秒搜複用。",
    ja: "Bロールや効果音フォルダを追加して解像度・FPS・サムネイル・色味を自動取得。場所・被写体・行動・雰囲気でタグ付けし、どの編集でも秒で検索できます。",
    es: "Añade carpetas de clips o SFX para indexar formato, fps, tiras de fotogramas y color. Etiqueta por lugar, sujeto, acción y ánimo para reutilizar todo al instante.",
  },
  没有找到匹配的素材: {
    en: "No matching clips found",
    "zh-hant": "沒有找到符合的素材",
    ja: "一致する素材がありません",
    es: "Sin coincidencias",
  },
  原文件缺失: { en: "File missing", "zh-hant": "原檔缺失", ja: "元ファイル欠落", es: "Archivo faltante" },

  // === Cards & batch actions ===
  导入: { en: "Import", "zh-hant": "匯入", ja: "取込", es: "Importar" },
  "导入中…": { en: "Importing…", "zh-hant": "匯入中…", ja: "取込中…", es: "Importando…" },
  已导入: { en: "Imported", "zh-hant": "已匯入", ja: "取込済", es: "Importado" },
  导入素材池: { en: "Import to pool", "zh-hant": "匯入素材池", ja: "プールに追加", es: "Importar a la biblioteca" },
  "拖入时间线": { en: "Drag to timeline", "zh-hant": "拖入時間軸", ja: "タイムラインへドラッグ", es: "Arrastrar" },
  "拖入": { en: "Drag", "zh-hant": "拖入", ja: "ドラッグ", es: "Arrastrar" },
  "准备中…": { en: "Preparing…", "zh-hant": "準備中…", ja: "準備中…", es: "Preparando…" },
  "按住拖到时间线轨道放置": { en: "Drag onto a timeline track", "zh-hant": "按住拖到時間軸軌道放置", ja: "タイムラインのトラックへドラッグ", es: "Arrastra a una pista" },
  找相关: { en: "Related", "zh-hant": "找相關", ja: "関連", es: "Similares" },
  标签: { en: "Tag", "zh-hant": "標籤", ja: "タグ", es: "Etiquetar" },
  "批量打标": { en: "Batch tag", "zh-hant": "批次打標", ja: "一括タグ付け", es: "Etiquetar lote" },
  "批量导入": { en: "Import selected", "zh-hant": "批次匯入", ja: "選択を取込", es: "Importar selección" },
  "已选 {n} 项": { en: "{n} selected", "zh-hant": "已選 {n} 項", ja: "{n} 件選択", es: "{n} selec." },
  "✦ 发给 Agent": { en: "✦ Send to AI", "zh-hant": "✦ 傳給 Agent", ja: "✦ AIに送る", es: "✦ Enviar a IA" },
  "✦ AI 辅助补标": { en: "✦ Suggest tags with AI", "zh-hant": "✦ AI 輔助補標", ja: "✦ AIタグ提案", es: "✦ Sugerir con IA" },
  "清空选择": { en: "Clear", "zh-hant": "清空選擇", ja: "選択解除", es: "Limpiar" },
  应用到所选: { en: "Apply to selected", "zh-hant": "套用到所選", ja: "選択に適用", es: "Aplicar" },
  "已批量更新 {n} 条素材": { en: "Updated tags on {n} clip(s)", "zh-hant": "已批次更新 {n} 筆素材", ja: "{n} 件を更新しました", es: "Actualizados {n} clips" },
  "已导入 {n} 条素材": { en: "Imported {n} clip(s)", "zh-hant": "已匯入 {n} 筆素材", ja: "{n} 件を取込済", es: "Importados {n} clips" },
  "已导入素材池": { en: "Imported to media pool", "zh-hant": "已匯入素材池", ja: "メディアプールに追加しました", es: "Importado a la biblioteca" },
  "素材已在素材池中": { en: "Already in media pool (reused)", "zh-hant": "素材已在素材池中", ja: "すでにプールに存在します", es: "Ya estaba en la biblioteca" },
  "导入失败：{msg}": { en: "Import failed: {msg}", "zh-hant": "匯入失敗：{msg}", ja: "取込失敗：{msg}", es: "Error al importar: {msg}" },
  "已发送给 ChatCut Agent": { en: "Sent to ChatCut Agent", "zh-hant": "已傳送給 ChatCut Agent", ja: "ChatCut Agent に送信しました", es: "Enviado a ChatCut Agent" },
  "当前宿主未注入 AI 会话服务": { en: "AI session service unavailable", "zh-hant": "目前宿主未注入 AI 會話服務", ja: "AIセッションが利用できません", es: "Sesión IA no disponible" },
  "请先导入该素材再让 AI 看帧补标": {
    en: "Import this clip first so AI can inspect it",
    "zh-hant": "請先匯入此素材再讓 AI 看影格補標",
    ja: "先に素材を取り込んでからAIタグ提案を使ってください",
    es: "Importa este clip primero para que la IA lo analice",
  },
  "正在按「{name}」查找相关素材": {
    en: "Showing clips related to \"{name}\"",
    "zh-hant": "正在依「{name}」尋找相關素材",
    ja: "「{name}」に関連する素材を表示中",
    es: "Mostrando similares a «{name}»",
  },
  退出相关推荐: { en: "Exit related", "zh-hant": "結束相關推薦", ja: "関連表示を解除", es: "Salir de similares" },
  相关素材推荐: { en: "Related clips", "zh-hant": "相關素材推薦", ja: "関連素材", es: "Clips relacionados" },
  "暂无足够相似的素材，补充更多标签后会更准": {
    en: "No strong matches yet — add more tags to improve matching",
    "zh-hant": "暫無足夠相似的素材，補充更多標籤後會更準",
    ja: "類似素材が見つかりません。タグを追加すると精度が上がります",
    es: "Aún no hay coincidencias fuertes; añade más etiquetas",
  },

  // === Detail drawer ===
  评分: { en: "Rating", "zh-hant": "評分", ja: "評価", es: "Valoración" },
  "从路径/文件名猜的候选词（点一下加入）": {
    en: "Suggested from folder / filename (click to assign)",
    "zh-hant": "從路徑/檔名猜測的候選詞（點擊加入）",
    ja: "パス/ファイル名の候補（クリックで追加）",
    es: "Sugerencias de ruta/nombre (clic para añadir)",
  },
  "内容 / 寓意笔记": { en: "Content & meaning note", "zh-hant": "內容 / 寓意筆記", ja: "内容・ニュアンスメモ", es: "Nota de contenido y sentido" },
  "写下这段素材拍了什么、适合表达什么情绪或放在哪类镜头…": {
    en: "Describe what happens, what emotion it conveys, or where it fits in an edit…",
    "zh-hant": "寫下這段素材拍了什麼、適合表達什麼情緒或放在哪類鏡頭…",
    ja: "何が映っているか、どんな感情・場面に合うかをメモ…",
    es: "Describe qué ocurre, qué transmite o dónde encaja en el montaje…",
  },
  子片段标记: { en: "Subclips / Moments", "zh-hant": "子片段標記", ja: "サブクリップ", es: "Momentos / Subclips" },
  "开始(秒)": { en: "Start(s)", "zh-hant": "開始(秒)", ja: "開始(秒)", es: "Inicio(s)" },
  "结束(秒)": { en: "End(s)", "zh-hant": "結束(秒)", ja: "終了(秒)", es: "Fin(s)" },
  "这段发生了什么…": { en: "What happens here…", "zh-hant": "這段發生了什麼…", ja: "この区間の内容…", es: "Qué pasa aquí…" },
  有音轨: { en: "Audio", "zh-hant": "有音軌", ja: "音声あり", es: "Con audio" },
  无音轨: { en: "Silent", "zh-hant": "無音軌", ja: "無音", es: "Sin audio" },
  已保存: { en: "Saved", "zh-hant": "已儲存", ja: "保存済", es: "Guardado" },
  "大视频请导入素材池播放完整画面": {
    en: "Import to media pool for full video playback",
    "zh-hant": "大影片請匯入素材池播放完整畫面",
    ja: "フル再生はメディアプールに取り込んでからご利用ください",
    es: "Importa a la biblioteca para reproducir el video completo",
  },
  "正在加载预览…": { en: "Loading preview…", "zh-hant": "載入預覽中…", ja: "プレビュー読込中…", es: "Cargando…" },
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
