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
  标题: { zh: "素材资源库", en: "Resource Library", "zh-hant": "素材資源庫", ja: "素材ライブラリ", es: "Biblioteca de recursos" },
  搜索: { en: "Search", "zh-hant": "搜尋", ja: "検索", es: "Buscar" },
  素材库: { en: "Library", "zh-hant": "素材庫", ja: "ライブラリ", es: "Biblioteca" },
  设置: { en: "Settings", "zh-hant": "設定", ja: "設定", es: "Ajustes" },
  提供商设置: { en: "Provider settings", "zh-hant": "供應商設定", ja: "プロバイダ設定", es: "Ajustes de proveedores" },
  返回搜索: { en: "Back to search", "zh-hant": "返回搜尋", ja: "検索に戻る", es: "Volver a buscar" },
  全部来源: { en: "All sources", "zh-hant": "全部來源", ja: "すべてのソース", es: "Todas las fuentes" },
  全部: { en: "All", "zh-hant": "全部", ja: "すべて", es: "Todo" },
  视频: { en: "Video", "zh-hant": "影片", ja: "動画", es: "Video" },
  图片: { en: "Images", "zh-hant": "圖片", ja: "画像", es: "Imágenes" },
  "音频/音效": { en: "Audio / SFX", "zh-hant": "音訊/音效", ja: "音声・効果音", es: "Audio / SFX" },
  已导入: { en: "Imported", "zh-hant": "已匯入", ja: "インポート済", es: "Importados" },
  收藏: { en: "Saved", "zh-hant": "收藏", ja: "お気に入り", es: "Guardados" },
  取消收藏: { en: "Unsave", "zh-hant": "取消收藏", ja: "解除", es: "Quitar" },
  导入: { en: "Import", "zh-hant": "匯入", ja: "取込", es: "Importar" },
  "导入中…": { en: "Importing…", "zh-hant": "匯入中…", ja: "取込中…", es: "Importando…" },
  再次导入: { en: "Import again", "zh-hant": "再次匯入", ja: "再インポート", es: "Reimportar" },
  导入到素材池: { en: "Import to media pool", "zh-hant": "匯入至素材池", ja: "メディアプールに追加", es: "Importar a la biblioteca" },
  重试: { en: "Retry", "zh-hant": "重試", ja: "再試行", es: "Reintentar" },
  去设置: { en: "Open settings", "zh-hant": "前往設定", ja: "設定を開く", es: "Ir a ajustes" },
  "还没有启用任何提供商，": {
    en: "No providers enabled yet.",
    "zh-hant": "尚未啟用任何供應商，",
    ja: "有効なプロバイダがありません。",
    es: "Aún no hay proveedores activos.",
  },
  "仅启用需要的来源；API Key 只保存在本机插件存储中，不会随插件分发。素材使用请遵守各来源许可与署名要求。": {
    en: "Enable only the sources you need. API keys stay strictly in local plugin storage. Follow each source's license and attribution terms.",
    "zh-hant": "僅啟用需要的來源；API Key 僅保存在本機外掛儲存空間。使用素材請遵守各來源授權與署名要求。",
    ja: "必要なソースのみ有効化してください。API キーはローカルにのみ保存されます。ライセンスと帰属表示に従ってください。",
    es: "Activa solo las fuentes que necesites. Las claves API se guardan localmente. Respeta las licencias y créditos.",
  },
  "保存中…": { en: "Saving…", "zh-hant": "儲存中…", ja: "保存中…", es: "Guardando…" },
  已保存: { en: "Saved", "zh-hant": "已儲存", ja: "保存済", es: "Guardado" },
  "保存失败": { en: "Save failed", "zh-hant": "儲存失敗", ja: "保存失敗", es: "Error al guardar" },
  "暂停试听": { en: "Pause preview", "zh-hant": "暫停試聽", ja: "試聴を一時停止", es: "Pausar vista previa" },
  "继续试听": { en: "Resume preview", "zh-hant": "繼續試聽", ja: "試聴を再開", es: "Reanudar vista previa" },
  "点击跳转试听进度": { en: "Click to seek audio preview", "zh-hant": "點擊跳轉試聽進度", ja: "クリックで試聴位置を移動", es: "Clic para buscar posición" },
  "试听音量": { en: "Preview volume", "zh-hant": "試聽音量", ja: "試聴音量", es: "Volumen de prueba" },
  音: { en: "Vol", "zh-hant": "音", ja: "音量", es: "Vol" },
  同步时间线: { en: "Sync timeline", "zh-hant": "同步時間軸", ja: "タイムライン同期", es: "Sincronizar" },
  "开启后试听音频时同步播放/暂停主时间线（Artlist 同款对画面试听）": {
    en: "Play/pause the main timeline alongside audio preview",
    "zh-hant": "開啟後試聽音訊時同步播放/暫停主時間軸",
    ja: "音声試聴とメインタイムラインを同期再生/停止",
    es: "Reproduce/pausa la línea de tiempo junto al audio",
  },
  "插入中…": { en: "Inserting…", "zh-hant": "插入中…", ja: "挿入中…", es: "Insertando…" },
  "⬇ 插到播放头": { en: "⬇ Insert at playhead", "zh-hant": "⬇ 插入播放頭", ja: "⬇ 再生ヘッドへ挿入", es: "⬇ Insertar en cabezal" },
  关闭试听条: { en: "Close audio preview", "zh-hant": "關閉試聽條", ja: "試聴バーを閉じる", es: "Cerrar reproductor" },
  "已导入素材同时存在于当前项目素材池中；来源、许可与署名记录随项目保存。": {
    en: "Imported media also lives in the project media pool with source, license, and attribution metadata.",
    "zh-hant": "已匯入素材亦存在於專案素材池中；來源、授權與署名隨專案保存。",
    ja: "インポート素材はプロジェクトにソース・ライセンス情報付きで保存されます。",
    es: "Los medios importados incluyen fuente, licencia y atribución en el proyecto.",
  },
  "收藏保存在本机插件配置中，可随时导入到当前项目素材池。": {
    en: "Saved items are stored locally in plugin settings and can be imported anytime.",
    "zh-hant": "收藏保存在本機外掛設定中，可隨時匯入目前專案。",
    ja: "お気に入りはローカル設定に保存され、いつでも取込できます。",
    es: "Los guardados se almacenan localmente y pueden importarse cuando quieras.",
  },
  "AI 核查版权与署名": {
    en: "Audit licenses with AI",
    "zh-hant": "AI 核查版權與署名",
    ja: "AI で権利・クレジット確認",
    es: "Revisar licencias con IA",
  },
  "可商用": { en: "Commercial OK", "zh-hant": "可商用", ja: "商用可", es: "Uso comercial" },
  "需署名": { en: "Attribution", "zh-hant": "需署名", ja: "要クレジット", es: "Requiere crédito" },
  "非商用NC": { en: "Non-commercial", "zh-hant": "非商用 NC", ja: "非商用 NC", es: "No comercial" },
  "搜索图片、视频、音频、图标…": {
    en: "Search images, video, audio, icons…",
    "zh-hant": "搜尋圖片、影片、音訊、圖示…",
    ja: "画像・動画・音声・アイコンを検索…",
    es: "Buscar imágenes, video, audio, iconos…",
  },
  "搜索中…": { en: "Searching…", "zh-hant": "搜尋中…", ja: "検索中…", es: "Buscando…" },
  还没有导入记录: {
    en: "No imported assets yet",
    "zh-hant": "尚未匯入任何素材",
    ja: "まだインポート履歴がありません",
    es: "Aún no hay medios importados",
  },
  "从搜索页导入的素材会出现在这里，并同步进入当前项目的素材池。": {
    en: "Assets imported from Search appear here and sync to the project media pool.",
    "zh-hant": "從搜尋頁匯入的素材會顯示於此，並同步至目前專案素材池。",
    ja: "検索から取り込んだ素材がここに表示され、メディアプールに同期されます。",
    es: "Los medios importados aparecen aquí y se sincronizan con el proyecto.",
  },
  去搜索素材: { en: "Browse stock", "zh-hant": "前往搜尋素材", ja: "素材を探す", es: "Explorar medios" },
  "版权合规与 AI 协作": {
    en: "Licensing & AI audit",
    "zh-hant": "版權合規與 AI 協作",
    ja: "ライセンス管理・AI 監査",
    es: "Licencias y revisión IA",
  },
  "时间线已用 {used}/{total}": {
    en: "Used on timeline {used}/{total}",
    "zh-hant": "時間軸已用 {used}/{total}",
    ja: "タイムライン使用 {used}/{total}",
    es: "Usados {used}/{total}",
  },
  "需署名 {n}": { en: "Attribution {n}", "zh-hant": "需署名 {n}", ja: "要クレジット {n}", es: "Crédito {n}" },
  "非商用风险 {n}": {
    en: "Non-commercial risk {n}",
    "zh-hant": "非商用風險 {n}",
    ja: "非商用注意 {n}",
    es: "Riesgo NC {n}",
  },
  "未配置 Key": { en: "Key missing", "zh-hant": "未設定 Key", ja: "Key 未設定", es: "Falta clave" },
  "中文词译：": { en: "English query:", "zh-hant": "英文建議：", ja: "英語検索候補：", es: "Sugerencia en inglés:" },
  自动中译英检索: {
    en: "Auto-translate CJK queries",
    "zh-hant": "自動中譯英檢索",
    ja: "自動で英語検索",
    es: "Traducir búsquedas al inglés",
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
