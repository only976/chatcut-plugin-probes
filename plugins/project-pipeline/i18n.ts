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
  看板: { en: "Pipeline", "zh-hant": "看板", ja: "ボード", es: "Tablero" },
  项目看板: { en: "Project Pipeline", "zh-hant": "專案看板", ja: "プロジェクトボード", es: "Tablero de proyectos" },
  项目看板汇总: { en: "Project Pipeline Summary", "zh-hant": "專案看板彙總", ja: "プロジェクトボード一覧", es: "Resumen del tablero" },
  项目状态: { en: "Status", "zh-hant": "專案狀態", ja: "ステータス", es: "Estado" },
  关闭: { en: "Close", "zh-hant": "關閉", ja: "閉じる", es: "Cerrar" },
  编辑: { en: "Edit", "zh-hant": "編輯", ja: "編集", es: "Editar" },
  编辑项目进度: { en: "Edit pipeline status", "zh-hant": "編輯專案進度", ja: "進捗を編集", es: "Editar progreso" },
  打开项目: { en: "Open project", "zh-hant": "開啟專案", ja: "プロジェクトを開く", es: "Abrir proyecto" },
  打开: { en: "Open", "zh-hant": "開啟", ja: "開く", es: "Abrir" },
  保存: { en: "Save", "zh-hant": "儲存", ja: "保存", es: "Guardar" },
  已保存: { en: "Saved", "zh-hant": "已儲存", ja: "保存済", es: "Guardado" },
  清除状态: { en: "Clear metadata", "zh-hant": "清除狀態", ja: "設定をクリア", es: "Limpiar estado" },
  "确认清除该项目的看板状态、标签与备注？（不会删除项目本身）": {
    en: "Clear pipeline status, tags and notes for this project? (The project itself will not be deleted.)",
    "zh-hant": "確認清除此專案的看板狀態、標籤與備註？（不會刪除專案本身）",
    ja: "このプロジェクトのボード状態・タグ・メモを消去しますか？（プロジェクト本体は削除されません）",
    es: "¿Limpiar estado, etiquetas y notas de este proyecto? (El proyecto no se eliminará.)",
  },
  未设置进度: { en: "Untracked", "zh-hant": "未設定進度", ja: "未設定", es: "Sin seguimiento" },

  // === Stages ===
  "stage.backlog": { zh: "待开始", en: "Backlog", "zh-hant": "待開始", ja: "未着手", es: "Pendiente" },
  "stage.ingest": { zh: "素材整理", en: "Ingest", "zh-hant": "素材整理", ja: "素材整理", es: "Ingesta" },
  "stage.editing": { zh: "剪辑中", en: "Editing", "zh-hant": "剪輯中", ja: "編集中", es: "Editando" },
  "stage.review": { zh: "审片改稿", en: "In Review", "zh-hant": "審片改稿", ja: "レビュー中", es: "En revisión" },
  "stage.approved": { zh: "已定稿", en: "Approved", "zh-hant": "已定稿", ja: "承認済", es: "Aprobado" },
  "stage.delivered": { zh: "已交付", en: "Delivered", "zh-hant": "已交付", ja: "納品済", es: "Entregado" },

  // === Priorities ===
  "priority.urgent": { zh: "紧急", en: "Urgent", "zh-hant": "緊急", ja: "緊急", es: "Urgente" },
  "priority.high": { zh: "高", en: "High", "zh-hant": "高", ja: "高", es: "Alta" },
  "priority.normal": { zh: "普通", en: "Normal", "zh-hant": "普通", ja: "通常", es: "Normal" },
  "priority.low": { zh: "低", en: "Low", "zh-hant": "低", ja: "低", es: "Baja" },

  // === Platforms ===
  "platform.none": { zh: "未指定", en: "Unspecified", "zh-hant": "未指定", ja: "未指定", es: "Sin especificar" },
  "platform.douyin": { zh: "抖音", en: "Douyin", "zh-hant": "抖音", ja: "Douyin", es: "Douyin" },
  "platform.xiaohongshu": { zh: "小红书", en: "Xiaohongshu", "zh-hant": "小紅書", ja: "RED", es: "Xiaohongshu" },
  "platform.bilibili": { zh: "B站", en: "Bilibili", "zh-hant": "B站", ja: "Bilibili", es: "Bilibili" },
  "platform.youtube": { zh: "YouTube", en: "YouTube", "zh-hant": "YouTube", ja: "YouTube", es: "YouTube" },
  "platform.wechat": { zh: "视频号", en: "WeChat Channels", "zh-hant": "影片號", ja: "WeChat動画", es: "Canales WeChat" },
  "platform.instagram": { zh: "Reels", en: "Reels", "zh-hant": "Reels", ja: "Reels", es: "Reels" },
  "platform.other": { zh: "其他", en: "Other", "zh-hant": "其他", ja: "その他", es: "Otro" },

  // === Default checklist items ===
  "checklist.rough_cut": { zh: "粗剪定版", en: "Rough cut locked", "zh-hant": "粗剪定版", ja: "ラフカット確定", es: "Corte preliminar" },
  "checklist.subtitles": { zh: "字幕校对", en: "Subtitles proofread", "zh-hant": "字幕校對", ja: "字幕チェック", es: "Revisión de subtítulos" },
  "checklist.audio_mix": { zh: "配乐与音量", en: "Music & audio mix", "zh-hant": "配樂與音量", ja: "BGM・音量調整", es: "Música y mezcla" },
  "checklist.safe_zone": { zh: "画面与安全区检查", en: "Visual & safe-zone check", "zh-hant": "畫面與安全區檢查", ja: "画面・セーフゾーン確認", es: "Revisión visual y zona segura" },
  "checklist.final_export": { zh: "成片导出交付", en: "Final export & delivery", "zh-hant": "成片匯出交付", ja: "最終書き出し・納品", es: "Exportación y entrega final" },

  // === Toolbar filters ===
  筛选状态: { en: "Filter stage", "zh-hant": "篩選狀態", ja: "ステータス絞り込み", es: "Filtrar estado" },
  全部项目: { en: "All projects", "zh-hant": "全部專案", ja: "すべて", es: "Todos" },
  临期或逾期: { en: "Due soon / Overdue", "zh-hant": "臨期或逾期", ja: "期限間近・超過", es: "Por vencer / Vencidos" },
  有待改审片: { en: "Open reviews", "zh-hant": "有待改審片", ja: "未解決レビュー", es: "Con revisiones" },
  星标项目: { en: "Pinned", "zh-hant": "星標專案", ja: "ピン留め", es: "Destacados" },
  隐藏已交付: { en: "Hide delivered", "zh-hant": "隱藏已交付", ja: "納品済を隠す", es: "Ocultar entregados" },
  全部客户: { en: "All clients", "zh-hant": "全部客戶", ja: "すべてのクライアント", es: "Todos los clientes" },
  全部平台: { en: "All platforms", "zh-hant": "全部平台", ja: "すべてのプラットフォーム", es: "Todas las plataformas" },

  // === Views & KPIs ===
  看板视图: { en: "Board", "zh-hant": "看板檢視", ja: "カンバン", es: "Kanban" },
  排期表: { en: "Schedule", "zh-hant": "排期表", ja: "スケジュール", es: "Calendario" },
  总项目: { en: "Total", "zh-hant": "總專案", ja: "合計", es: "Total" },
  进行中: { en: "Active", "zh-hant": "進行中", ja: "進行中", es: "Activos" },
  审片中: { en: "In review", "zh-hant": "審片中", ja: "レビュー中", es: "En revisión" },
  "逾期/今日": { en: "Overdue / Today", "zh-hant": "逾期/今日", ja: "超過・本日期限", es: "Vencidos / Hoy" },
  待改审片: { en: "Open notes", "zh-hant": "待改審片", ja: "未解決ノート", es: "Notas abiertas" },
  "待改 {n}": { en: "{n} open", "zh-hant": "待改 {n}", ja: "未解決 {n}", es: "{n} pend." },
  "搜索项目名、客户、标签或备注…": {
    en: "Search projects, clients, tags or notes…",
    "zh-hant": "搜尋專案名稱、客戶、標籤或備註…",
    ja: "プロジェクト名・クライアント・タグ・メモを検索…",
    es: "Buscar proyectos, clientes, etiquetas o notas…",
  },
  导出Markdown: { en: "Copy Markdown", "zh-hant": "複製 Markdown", ja: "Markdownコピー", es: "Copiar Markdown" },
  导出CSV: { en: "Copy CSV", "zh-hant": "複製 CSV", ja: "CSVコピー", es: "Copiar CSV" },
  "已复制 Markdown 汇总": { en: "Markdown summary copied", "zh-hant": "已複製 Markdown 彙總", ja: "Markdownをコピーしました", es: "Resumen Markdown copiado" },
  "已复制 CSV 表格": { en: "CSV table copied", "zh-hant": "已複製 CSV 表格", ja: "CSVをコピーしました", es: "Tabla CSV copiada" },
  复制失败: { en: "Copy failed", "zh-hant": "複製失敗", ja: "コピー失敗", es: "Error al copiar" },
  拖拽卡片跨列调整阶段: {
    en: "Drag cards across columns to change stage",
    "zh-hant": "拖曳卡片跨欄調整階段",
    ja: "カードをドラッグしてステージ変更",
    es: "Arrastra tarjetas para cambiar de etapa",
  },
  暂无项目: { en: "No projects here", "zh-hant": "暫無專案", ja: "該当プロジェクトなし", es: "Sin proyectos" },
  没有匹配筛选条件的项目: {
    en: "No projects match the current filter",
    "zh-hant": "沒有符合篩選條件的專案",
    ja: "条件に一致するプロジェクトがありません",
    es: "Ningún proyecto coincide con el filtro",
  },
  重置筛选: { en: "Reset filters", "zh-hant": "重設篩選", ja: "フィルタ解除", es: "Restablecer" },

  // === Table headers ===
  项目: { en: "Project", "zh-hant": "專案", ja: "プロジェクト", es: "Proyecto" },
  阶段: { en: "Stage", "zh-hant": "階段", ja: "ステージ", es: "Etapa" },
  优先级: { en: "Priority", "zh-hant": "優先級", ja: "優先度", es: "Prioridad" },
  "客户/频道": { en: "Client / Channel", "zh-hant": "客戶/頻道", ja: "クライアント", es: "Cliente / Canal" },
  平台: { en: "Platform", "zh-hant": "平台", ja: "プラットフォーム", es: "Plataforma" },
  截止日期: { en: "Due date", "zh-hant": "截止日期", ja: "締切日", es: "Fecha límite" },
  交付清单: { en: "Checklist", "zh-hant": "交付清單", ja: "チェックリスト", es: "Lista" },
  标签: { en: "Tags", "zh-hant": "標籤", ja: "タグ", es: "Etiquetas" },
  备注: { en: "Notes", "zh-hant": "備註", ja: "メモ", es: "Notas" },
  操作: { en: "Actions", "zh-hant": "操作", ja: "操作", es: "Acciones" },

  // === Deadlines ===
  "已逾期 {n} 天": { en: "{n}d overdue", "zh-hant": "已逾期 {n} 天", ja: "{n}日超過", es: "Vencido {n}d" },
  今天到期: { en: "Due today", "zh-hant": "今天到期", ja: "本日期限", es: "Vence hoy" },
  "剩 {n} 天": { en: "{n}d left", "zh-hant": "剩 {n} 天", ja: "あと{n}日", es: "Faltan {n}d" },
  今天: { en: "Today", "zh-hant": "今天", ja: "今日", es: "Hoy" },
  明天: { en: "Tomorrow", "zh-hant": "明天", ja: "明日", es: "Mañana" },
  "+3天": { en: "+3d", "zh-hant": "+3天", ja: "+3日", es: "+3d" },
  "+7天": { en: "+7d", "zh-hant": "+7天", ja: "+7日", es: "+7d" },
  清除: { en: "Clear", "zh-hant": "清除", ja: "クリア", es: "Limpiar" },

  // === Detail drawer ===
  星标置顶: { en: "Pin to top", "zh-hant": "星標置頂", ja: "ピン留め", es: "Fijar" },
  取消置顶: { en: "Unpin", "zh-hant": "取消置頂", ja: "ピン解除", es: "Desfijar" },
  "例如：某品牌 / 日更频道": {
    en: "e.g. Brand name / Channel",
    "zh-hant": "例如：品牌名稱 / 日更頻道",
    ja: "例：ブランド名・チャンネル",
    es: "ej. Marca / Canal",
  },
  "输入标签回车添加": { en: "Add tag and press Enter", "zh-hant": "輸入標籤按 Enter 新增", ja: "タグを入力しEnterで追加", es: "Añade etiqueta + Enter" },
  添加: { en: "Add", "zh-hant": "新增", ja: "追加", es: "Añadir" },
  "添加交付项…": { en: "Add checklist item…", "zh-hant": "新增交付項…", ja: "項目を追加…", es: "Añadir tarea…" },
  "记录需求、修改要点、交付要求或链接…": {
    en: "Notes, brief, revision focus, or delivery links…",
    "zh-hant": "記錄需求、修改重點、交付要求或連結…",
    ja: "要望・修正ポイント・納品リンクなど…",
    es: "Notas, brief, cambios o enlaces de entrega…",
  },
  工程摘要: { en: "Project metrics", "zh-hant": "專案摘要", ja: "プロジェクト情報", es: "Métricas" },
  "时长 {dur}": { en: "Duration {dur}", "zh-hant": "時長 {dur}", ja: "長さ {dur}", es: "Dur. {dur}" },
  "{n} 个素材": { en: "{n} assets", "zh-hant": "{n} 個素材", ja: "素材 {n}", es: "{n} recursos" },
  "成片审阅 {n}": { en: "Cut notes {n}", "zh-hant": "成片審閱 {n}", ja: "本編指摘 {n}", es: "Revisión {n}" },
  "素材审阅 {n}": { en: "Asset notes {n}", "zh-hant": "素材審閱 {n}", ja: "素材指摘 {n}", es: "Notas mat. {n}" },
  打开项目后自动同步时长与审片数: {
    en: "Duration & review counts sync automatically once opened",
    "zh-hant": "開啟專案後自動同步時長與審片數",
    ja: "プロジェクトを開くと長さ・指摘数を自動同期します",
    es: "La duración y notas se sincronizan al abrir el proyecto",
  },
  删除检查项: { en: "Remove item", "zh-hant": "刪除檢查項", ja: "項目を削除", es: "Quitar" },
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
