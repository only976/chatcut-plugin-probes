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
  标题: { zh: "素材审阅", en: "Asset Review", "zh-hant": "素材審閱", ja: "素材レビュー", es: "Revisión de medios" },
  副标题: {
    zh: "逐帧看素材、在画面上标位置、写意见；绑定素材本身，AI 可读。",
    en: "Inspect source clips frame by frame, pin feedback directly to assets for AI.",
    "zh-hant": "逐格檢視素材、標記位置並寫意見；綁定素材本身，AI 可讀。",
    ja: "素材をフレーム単位で確認し、ピン留め注釈を AI と共有。",
    es: "Revisa medios fotograma a fotograma y vincula notas al archivo original.",
  },
  素材: { en: "Assets", "zh-hant": "素材", ja: "素材", es: "Medios" },
  选择素材: { zh: "选择素材…", en: "Pick an asset…", "zh-hant": "選擇素材…", ja: "素材を選択…", es: "Elegir medio…" },
  来源素材池: { zh: "素材池选中", en: "Media pool", "zh-hant": "素材庫選取", ja: "メディアプール", es: "Biblioteca" },
  来源所选片段: { zh: "所选片段", en: "Selected clip", "zh-hant": "所選片段", ja: "選択クリップ", es: "Clip seleccionado" },
  来源播放头: { zh: "播放头片段", en: "At playhead", "zh-hant": "播放頭片段", ja: "再生ヘッド", es: "En el cabezal" },
  来源手动: { zh: "手动选择", en: "Manual", "zh-hant": "手動選擇", ja: "手動選択", es: "Manual" },
  输入意见: {
    zh: "写这一帧的意见…（Enter 提交，Shift+Enter 换行）",
    en: "Write feedback for this frame… (Enter post, Shift+Enter newline)",
    "zh-hant": "寫這一格的意見…（Enter 送出，Shift+Enter 換行）",
    ja: "このフレームへのコメント…（Enter 送信、Shift+Enter 改行）",
    es: "Escribe sobre este fotograma… (Enter envía, Shift+Enter salto)",
  },
  提交批注: { en: "Add note", "zh-hant": "送出批註", ja: "注釈を追加", es: "Añadir nota" },
  提交整条: { zh: "添加到整条素材", en: "Add to whole asset", "zh-hant": "新增至整條素材", ja: "素材全体へ追加", es: "Añadir al medio" },
  记在当前帧: { zh: "标注当前帧", en: "Current frame", "zh-hant": "標註目前影格", ja: "現在フレーム", es: "Fotograma actual" },
  已添加: { zh: "已添加素材审阅", en: "Review note added", "zh-hant": "已新增素材審閱", ja: "レビューを追加しました", es: "Nota añadida" },
  已添加整条: { zh: "已添加整条素材意见", en: "Asset-level note added", "zh-hant": "已新增整條素材意見", ja: "全体レビューを追加しました", es: "Nota general añadida" },
  全部: { en: "All", "zh-hant": "全部", ja: "すべて", es: "Todas" },
  待处理: { en: "Open", "zh-hant": "待處理", ja: "未対応", es: "Pendientes" },
  已处理: { en: "Resolved", "zh-hant": "已處理", ja: "完了", es: "Resueltas" },
  标记已处理: { en: "Resolve", "zh-hant": "標記已處理", ja: "完了にする", es: "Resolver" },
  重新打开: { en: "Reopen", "zh-hant": "重新開啟", ja: "再オープン", es: "Reabrir" },
  删除: { en: "Delete", "zh-hant": "刪除", ja: "削除", es: "Eliminar" },
  暂无: { zh: "这条素材还没有审阅意见。点下方输入框写第一条。", en: "No notes on this asset yet. Write the first one below.", "zh-hant": "此素材尚無審閱意見，於下方新增第一則。", ja: "まだレビューがありません。", es: "Aún no hay notas para este medio." },
  无匹配: { zh: "没有匹配的意见。", en: "No matching notes.", "zh-hant": "沒有符合的意見。", ja: "一致する項目がありません。", es: "Sin coincidencias." },
  无素材: { zh: "项目里还没有视频或音频素材，先在素材池导入一条吧。", en: "No video or audio assets in this project yet.", "zh-hant": "專案尚無影音素材，請先匯入。", ja: "動画・音声素材がありません。", es: "Aún no hay medios en el proyecto." },
  无内容: { zh: "（无文字）", en: "(No text)", "zh-hant": "（無文字）", ja: "（テキストなし）", es: "(Sin texto)" },
  播放: { en: "Play", "zh-hant": "播放", ja: "再生", es: "Reproducir" },
  暂停: { en: "Pause", "zh-hant": "暫停", ja: "一時停止", es: "Pausa" },
  上一帧: { en: "Prev frame", "zh-hant": "上一格", ja: "前フレーム", es: "Fotograma ant." },
  下一帧: { en: "Next frame", "zh-hant": "下一格", ja: "次フレーム", es: "Fotograma sig." },
  跳到该帧: { en: "Jump to frame", "zh-hant": "跳至該格", ja: "フレームへ移動", es: "Ir al fotograma" },
  上一条: { zh: "上一条意见 (↑)", en: "Previous note (↑)", "zh-hant": "上一則意見 (↑)", ja: "前のノート (↑)", es: "Anterior (↑)" },
  下一条: { zh: "下一条意见 (↓)", en: "Next note (↓)", "zh-hant": "下一則意見 (↓)", ja: "次のノート (↓)", es: "Siguiente (↓)" },
  操作失败: { en: "Action failed", "zh-hant": "操作失敗", ja: "操作に失敗しました", es: "Error en la acción" },
  状态已更新: { en: "Status updated", "zh-hant": "狀態已更新", ja: "状態を更新しました", es: "Estado actualizado" },
  已删除: { en: "Deleted", "zh-hant": "已刪除", ja: "削除しました", es: "Eliminada" },
  无法预览: { zh: "该素材暂时无法预览", en: "Preview unavailable for this asset", "zh-hant": "此素材暫時無法預覽", ja: "プレビューできません", es: "Vista previa no disponible" },
  音频素材: { en: "Audio asset", "zh-hant": "音訊素材", ja: "音声素材", es: "Archivo de audio" },
  整条素材: { en: "Whole asset", "zh-hant": "整條素材", ja: "素材全体", es: "Medio completo" },
  当前帧: { en: "Current frame", "zh-hant": "目前影格", ja: "現在フレーム", es: "Fotograma actual" },
  第几帧: { zh: "第", en: "F", "zh-hant": "第", ja: "F", es: "F" },
  帧: { en: "f", "zh-hant": "格", ja: "f", es: "f" },
  在画面上点位置: { en: "Pin frame", "zh-hant": "在畫面上點位置", ja: "位置を指定", es: "Marcar punto" },
  已标位置: { en: "Pinned", "zh-hant": "已標位置", ja: "指定済み", es: "Marcado" },
  重选位置: { en: "Re-pin", "zh-hant": "重選位置", ja: "再指定", es: "Remarcar" },
  点击画面选择位置: { en: "Click the viewer to place a pin", "zh-hant": "點擊畫面選擇批註位置", ja: "画面をクリックしてピン配置", es: "Haz clic para fijar un punto" },
  整条意见: { zh: "整条素材意见（不绑定帧）", en: "Whole-asset note (unpinned)", "zh-hant": "整條素材意見（不綁定影格）", ja: "全体コメント（フレーム非固定）", es: "Nota general (sin fotograma)" },
  当前帧意见: { zh: "意见的帧以提交时的预览帧为准", en: "Attached to the current preview frame", "zh-hant": "意見影格依送出時預覽影格為準", ja: "送信時のプレビューフレームに紐付きます", es: "Se adjunta al fotograma actual" },
  搜索: { zh: "搜索意见…", en: "Search notes…", "zh-hant": "搜尋意見…", ja: "レビュー検索…", es: "Buscar notas…" },
  快捷键: {
    zh: "空格 播放/暂停 · ←/→ 逐帧 · ↑/↓ 上/下一条意见 · N 写意见",
    en: "Space Play/Pause · ←/→ Frame step · ↑/↓ Prev/Next · N compose",
    "zh-hant": "空白鍵 播放/暫停 · ←/→ 逐格 · ↑/↓ 上/下一則 · N 寫意見",
    ja: "Space 再生/停止 · ←/→ コマ送り · ↑/↓ 前後 · N 入力",
    es: "Espacio Reproducir · ←/→ Paso · ↑/↓ Ant./Sig. · N nueva",
  },
  未审: { en: "Unreviewed", "zh-hant": "未審", ja: "未確認", es: "Sin revisar" },
  已清: { en: "Clean", "zh-hant": "已清", ja: "完了", es: "Limpio" },
  存于时间线: { en: "On timeline", "zh-hant": "存於時間軸", ja: "タイムライン保存", es: "En línea" },
  意见: { en: "Notes", "zh-hant": "意見", ja: "ノート", es: "Notas" },
  序号: { zh: "#", en: "#", "zh-hant": "#", ja: "#", es: "#" },
  含位置: { en: "Pinned", "zh-hant": "含位置", ja: "座標あり", es: "Con marca" },
  交给AI修改: { zh: "交给 AI 修改", en: "Send to AI", "zh-hant": "交給 AI 修改", ja: "AI に修正依頼", es: "Enviar a IA" },
  发送给AI: { zh: "发送给 AI", en: "Send to AI", "zh-hant": "傳送給 AI", ja: "AI に送信", es: "Enviar a IA" },
  发送中: { zh: "发送中…", en: "Sending…", "zh-hant": "傳送中…", ja: "送信中…", es: "Enviando…" },
  取消: { en: "Cancel", "zh-hant": "取消", ja: "キャンセル", es: "Cancelar" },
  新建对话: { zh: "＋ 新建对话", en: "+ New chat", "zh-hant": "＋ 新建對話", ja: "+ 新規チャット", es: "+ Nuevo chat" },
  目标对话: { en: "Target chat", "zh-hant": "目標對話", ja: "送信先チャット", es: "Chat destino" },
  没有待处理标注: { zh: "当前素材没有待处理的标注", en: "No open notes on this asset", "zh-hant": "目前素材沒有待處理標註", ja: "未対応のレビューはありません", es: "No hay notas pendientes" },

  // === v0.9+ controls & timeline badge ===
  下一条待处理: { en: "Next open", "zh-hant": "下一則待處理", ja: "次の未対応", es: "Sig. pendiente" },
  清理已处理: { en: "Clear resolved", "zh-hant": "清理已處理", ja: "完了を整理", es: "Limpiar resueltas" },
  处理后跳下一条: { en: "Auto-advance", "zh-hant": "處理後跳下一則", ja: "完了後に次へ", es: "Avanzar al resolver" },
  清除区间: { en: "Clear range", "zh-hant": "清除區間", ja: "範囲解除", es: "Limpiar rango" },
  批量导入到素材: { en: "Import to asset", "zh-hant": "批次匯入到素材", ja: "素材へ取込", es: "Importar al medio" },
  复制Markdown: { zh: "复制 Markdown", en: "Copy Markdown", "zh-hant": "複製 Markdown", ja: "Markdown コピー", es: "Copiar Markdown" },
  复制CSV: { zh: "复制 CSV", en: "Copy CSV", "zh-hant": "複製 CSV", ja: "CSV コピー", es: "Copiar CSV" },
  "保存 .md": { en: "Save .md", "zh-hant": "儲存 .md", ja: ".md を保存", es: "Guardar .md" },
  "保存 .csv": { en: "Save .csv", "zh-hant": "儲存 .csv", ja: ".csv を保存", es: "Guardar .csv" },
  "素审 {n}": { en: "Rev {n}", "zh-hant": "素審 {n}", ja: "確認 {n}", es: "Rev {n}" },
  导入意见: { en: "Import", "zh-hant": "匯入意見", ja: "取込", es: "Importar" },
  导出: { en: "Export", "zh-hant": "匯出", ja: "書出", es: "Exportar" },
  视频: { en: "Video", "zh-hant": "影片", ja: "動画", es: "Video" },
  音频: { en: "Audio", "zh-hant": "音訊", ja: "音声", es: "Audio" },
  未选择素材: { en: "No asset selected", "zh-hant": "未選擇素材", ja: "素材未選択", es: "Sin medio" },
  编辑: { en: "Edit", "zh-hant": "編輯", ja: "編集", es: "Editar" },
  保存: { en: "Save", "zh-hant": "儲存", ja: "保存", es: "Guardar" },
  关闭: { en: "Close", "zh-hant": "關閉", ja: "閉じる", es: "Cerrar" },
  已画箭头: { en: "Arrow", "zh-hant": "已畫箭頭", ja: "矢印", es: "Flecha" },
  已画框: { en: "Box", "zh-hant": "已畫框", ja: "枠", es: "Recuadro" },
  在画面上画框: { en: "Box", "zh-hant": "在畫面上畫框", ja: "枠を描く", es: "Recuadro" },
  "已画框 · 重画框": { en: "Boxed · Redraw", "zh-hant": "已畫框 · 重畫框", ja: "枠あり・再描画", es: "Recuadro · Redibujar" },
  画箭头: { en: "Arrow", "zh-hant": "畫箭頭", ja: "矢印", es: "Flecha" },
  "已画箭头 · 重画": { en: "Arrow · Redraw", "zh-hant": "已畫箭頭 · 重畫", ja: "矢印あり・再描画", es: "Flecha · Redibujar" },
  设入点: { en: "In", "zh-hant": "設入點", ja: "イン", es: "Entrada" },
  设出点: { en: "Out", "zh-hant": "設出點", ja: "アウト", es: "Salida" },
  提交续播: { en: "Resume after post", "zh-hant": "送出續播", ja: "送信後に再生", es: "Reanudar al enviar" },
  "分类…": { en: "Tag…", "zh-hant": "分類…", ja: "分類…", es: "Etiqueta…" },
  复制指令: { en: "Copy prompt", "zh-hant": "複製指令", ja: "指示をコピー", es: "Copiar prompt" },
  已取消发送: { en: "Send cancelled", "zh-hant": "已取消傳送", ja: "送信をキャンセルしました", es: "Envío cancelado" },
  "运镜/构图": { en: "Framing / Camera", "zh-hant": "運鏡/構圖", ja: "カメラ/構図", es: "Encuadre / Cámara" },
  局部修改: { en: "Local edit", "zh-hant": "局部修改", ja: "部分修正", es: "Edición local" },
  画面: { en: "Visual", "zh-hant": "畫面", ja: "映像", es: "Video" },
  字幕: { en: "Captions", "zh-hant": "字幕", ja: "字幕", es: "Subtítulos" },
  声音: { en: "Audio", "zh-hant": "聲音", ja: "音声", es: "Audio" },
  节奏: { en: "Pacing", "zh-hant": "節奏", ja: "テンポ", es: "Ritmo" },
  其他: { en: "Other", "zh-hant": "其他", ja: "その他", es: "Otro" },
  全屏: { en: "Fullscreen", "zh-hant": "全螢幕", ja: "全画面", es: "Pantalla completa" },
  取消全屏: { en: "Exit fullscreen", "zh-hant": "取消全螢幕", ja: "全画面解除", es: "Salir de pantalla completa" },
  推荐全屏: { zh: "推荐", en: "Recommended", "zh-hant": "推薦", ja: "おすすめ", es: "Recomendado" },
  全屏查看画面与标注: {
    zh: "进入全屏，体验完整素材审阅功能",
    en: "Go Fullscreen for full Asset Review & best experience",
    "zh-hant": "進入全螢幕，體驗完整素材審閱功能",
    ja: "全画面で全機能・快適な素材レビューを体験",
    es: "Usa pantalla completa para funciones completas y mejor experiencia",
  },
  暂无精简: {
    zh: "暂无审阅意见。点击上方按钮进入全屏即可播放画面并添加第一条标注。",
    en: "No notes on this asset yet. Enter fullscreen above to preview frames and add the first note.",
    "zh-hant": "此素材尚無審閱意見。點擊上方按鈕進入全螢幕即可播放畫面並新增第一則標註。",
    ja: "この素材にはまだレビューがありません。上のボタンから全画面で再生し、最初のメモを追加できます。",
    es: "Aún no hay notas para este medio. Abre pantalla completa arriba para previsualizar y añadir la primera nota.",
  },
  非全屏精简提示: {
    zh: "当前精简视图仅展示素材列与审阅意见；进入全屏解锁逐帧播放、画面打点/画框/箭头标注与新增意见，获得更好审阅体验",
    en: "Compact view shows assets & notes only. Go fullscreen to unlock frame-by-frame playback, pin/box/arrow canvas markup, and adding notes for the full experience",
    "zh-hant": "目前精簡檢視僅顯示素材列與審閱意見；進入全螢幕解鎖逐格播放、畫面打點/畫框/箭頭標註與新增意見，獲得更佳審閱體驗",
    ja: "簡易表示は素材一覧とメモのみ。全画面でフレーム再生・ピン/枠/矢印注釈・新規作成の全機能が使えます",
    es: "La vista compacta solo muestra medios y notas. Abre pantalla completa para reproducción, anotaciones visuales y creación de notas",
  },
  进入全屏审阅: {
    zh: "全屏获得完整功能",
    en: "Fullscreen for full experience",
    "zh-hant": "全螢幕獲得完整功能",
    ja: "全画面で全機能を使う",
    es: "Pantalla completa",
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
