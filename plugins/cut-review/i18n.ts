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
  标题: { zh: "成片审阅", en: "Cut Review", "zh-hant": "成片審閱", ja: "カットレビュー", es: "Revisión de montaje" },
  副标题: {
    zh: "时间线原生批注：画面打点、逐帧定位、跟随片段；AI 可读可改。",
    en: "Native timeline notes: pin frames, track clips, and hand off directly to AI.",
    "zh-hant": "時間軸原生批註：畫面打點、逐格定位、跟隨片段；AI 可讀可改。",
    ja: "タイムライン注釈：フレーム指定・クリップ追従・AI 連携。",
    es: "Notas nativas en la línea de tiempo: fija fotogramas y envíalas a la IA.",
  },
  跟随片段: { en: "Follow clip", "zh-hant": "跟隨片段", ja: "クリップ追従", es: "Seguir clip" },
  时间点: { en: "Timecode", "zh-hant": "時間點", ja: "タイムコード", es: "Código de tiempo" },
  标在时间点: { zh: "标在播放头位置", en: "Pin to playhead", "zh-hant": "標在播放頭位置", ja: "再生ヘッドに配置", es: "Fijar en el cabezal" },
  无片段回退: { zh: "此处无片段，将标在时间点", en: "No clip here; pinned to timecode", "zh-hant": "此處無片段，將標在時間點", ja: "クリップなし：時間に固定", es: "Sin clip aquí; se fija al tiempo" },
  输入批注: {
    zh: "写审片意见…（Enter 提交，Shift+Enter 换行）",
    en: "Write a review note… (Enter to post, Shift+Enter newline)",
    "zh-hant": "寫審片意見…（Enter 送出，Shift+Enter 換行）",
    ja: "レビューを入力…（Enter 送信、Shift+Enter 改行）",
    es: "Escribe una nota… (Enter envía, Shift+Enter salto)",
  },
  添加审阅: { zh: "添加批注", en: "Add note", "zh-hant": "新增批註", ja: "注釈を追加", es: "Añadir nota" },
  已添加跟随: { zh: "已添加（跟随片段）", en: "Added (follows clip)", "zh-hant": "已新增（跟隨片段）", ja: "追加しました（クリップ追従）", es: "Añadida (sigue al clip)" },
  已添加时间点: { zh: "已添加（标在时间点）", en: "Added (at timecode)", "zh-hant": "已新增（標在時間點）", ja: "追加しました（時間固定）", es: "Añadida (en tiempo)" },
  回退时间点: { zh: "已添加（此处无法跟随片段，已标在时间点）", en: "Added at timecode (no clip to attach)", "zh-hant": "已新增（無法跟隨片段，改標時間點）", ja: "時間に固定して追加しました", es: "Añadida en tiempo (sin clip)" },
  全部: { en: "All", "zh-hant": "全部", ja: "すべて", es: "Todas" },
  待处理: { en: "Open", "zh-hant": "待處理", ja: "未対応", es: "Pendientes" },
  已处理: { en: "Resolved", "zh-hant": "已處理", ja: "完了", es: "Resueltas" },
  标记已处理: { en: "Resolve", "zh-hant": "標記已處理", ja: "完了にする", es: "Resolver" },
  重新打开: { en: "Reopen", "zh-hant": "重新開啟", ja: "再オープン", es: "Reabrir" },
  跳转: { en: "Jump", "zh-hant": "跳轉", ja: "移動", es: "Ir" },
  移到播放头: { en: "Move to playhead", "zh-hant": "移到播放頭", ja: "再生ヘッドへ", es: "Mover al cabezal" },
  删除: { en: "Delete", "zh-hant": "刪除", ja: "削除", es: "Eliminar" },
  暂无: { zh: "当前时间线还没有成片审阅意见。", en: "No review notes on this timeline yet.", "zh-hant": "目前時間軸尚無成片審閱意見。", ja: "まだレビューがありません。", es: "Aún no hay notas en esta línea de tiempo." },
  当前裁剪后不可见: { en: "Hidden by trim", "zh-hant": "目前裁切後不可見", ja: "トリム範囲外", es: "Oculta por recorte" },
  空内容: { zh: "（无文字）", en: "(No text)", "zh-hant": "（無文字）", ja: "（テキストなし）", es: "(Sin texto)" },
  操作失败: { en: "Action failed", "zh-hant": "操作失敗", ja: "操作に失敗しました", es: "Error en la acción" },
  已移到播放头: { en: "Moved to playhead", "zh-hant": "已移到播放頭", ja: "再生ヘッドへ移動しました", es: "Movida al cabezal" },
  状态已更新: { en: "Status updated", "zh-hant": "狀態已更新", ja: "状態を更新しました", es: "Estado actualizado" },
  已删除: { en: "Deleted", "zh-hant": "已刪除", ja: "削除しました", es: "Eliminada" },
  片段: { en: "Clip", "zh-hant": "片段", ja: "クリップ", es: "Clip" },
  在画面上点位置: { en: "Pin frame", "zh-hant": "在畫面上點位置", ja: "位置を指定", es: "Marcar punto" },
  已标位置: { en: "Pinned", "zh-hant": "已標位置", ja: "指定済み", es: "Marcado" },
  重选位置: { en: "Re-pin", "zh-hant": "重選位置", ja: "再指定", es: "Remarcar" },
  点击画面选择位置: { en: "Click the viewer to place a pin", "zh-hant": "點擊畫面選擇批註位置", ja: "画面をクリックしてピン配置", es: "Haz clic en el visor para fijar punto" },
  在画面上画框: { en: "Draw box", "zh-hant": "在畫面上畫框", ja: "枠を描く", es: "Dibujar cuadro" },
  已画框: { en: "Boxed", "zh-hant": "已畫框", ja: "枠指定済", es: "Con cuadro" },
  重画框: { en: "Redraw box", "zh-hant": "重畫框", ja: "枠を描き直す", es: "Redibujar" },
  画框提示: { en: "Drag on the viewer to draw a box", "zh-hant": "在畫面上按住拖曳畫框", ja: "画面をドラッグして枠指定", es: "Arrastra en el visor para dibujar cuadro" },
  已框选区域: { zh: "已框选区域 · 写意见后提交", en: "Box added · add note to submit", "zh-hant": "已框選區域 · 寫意見後送出", ja: "枠指定済み · コメント入力後に送信", es: "Área marcada · escribe y envía" },
  在画面上画箭头: { zh: "画箭头", en: "Draw arrow", "zh-hant": "畫箭頭", ja: "矢印", es: "Flecha" },
  已画箭头: { en: "Arrow added", "zh-hant": "已畫箭頭", ja: "矢印指定済", es: "Con flecha" },
  重画箭头: { en: "Redraw arrow", "zh-hant": "重畫箭頭", ja: "矢印を描き直す", es: "Redibujar flecha" },
  箭头提示: { zh: "在画面上按住拖拽画箭头指向问题区域", en: "Drag on the viewer to draw an arrow", "zh-hant": "在畫面上拖曳畫箭頭指向問題", ja: "ドラッグして矢印を描く", es: "Arrastra para dibujar una flecha" },
  已画箭头区域: { zh: "已画箭头 · 写意见后提交", en: "Arrow added · add note to submit", "zh-hant": "已畫箭頭 · 寫意見後送出", ja: "矢印指定済み · コメント入力後に送信", es: "Flecha añadida · escribe y envía" },
  编辑: { en: "Edit", "zh-hant": "編輯", ja: "編集", es: "Editar" },
  保存: { en: "Save", "zh-hant": "儲存", ja: "保存", es: "Guardar" },
  导入意见: { en: "Import", "zh-hant": "匯入意見", ja: "インポート", es: "Importar" },
  导出审片单: { zh: "导出", en: "Export", "zh-hant": "匯出", ja: "エクスポート", es: "Exportar" },
  分类: { en: "Tag", "zh-hant": "分類", ja: "分類", es: "Etiqueta" },
  整条素材: { en: "Whole clip", "zh-hant": "整條素材", ja: "素材全体", es: "Clip completo" },
  含位置: { en: "Pinned", "zh-hant": "含位置", ja: "座標あり", es: "Con marca" },
  搜索: { zh: "搜索意见…", en: "Search notes…", "zh-hant": "搜尋意見…", ja: "レビュー検索…", es: "Buscar notas…" },
  无匹配: { zh: "没有匹配的意见。", en: "No matching notes.", "zh-hant": "沒有符合的意見。", ja: "一致する項目がありません。", es: "Sin coincidencias." },
  意见: { en: "Notes", "zh-hant": "意見", ja: "ノート", es: "Notas" },
  进度: { zh: "已处理", en: "Resolved", "zh-hant": "已處理", ja: "完了", es: "Resueltas" },
  第几帧: { zh: "第", en: "F", "zh-hant": "第", ja: "F", es: "F" },
  帧: { en: "f", "zh-hant": "格", ja: "f", es: "f" },
  当前帧: { en: "Current frame", "zh-hant": "目前影格", ja: "現在フレーム", es: "Fotograma actual" },
  快捷键: {
    zh: "↑/↓ 上/下一条意见 · N 写意见 · 点击画面标记位置后可直接输入",
    en: "↑/↓ Prev/Next note · N compose · Click viewer to pin and type",
    "zh-hant": "↑/↓ 上/下一則 · N 寫意見 · 點擊畫面標記後直接輸入",
    ja: "↑/↓ 前後へ · N 入力 · 画面クリックでピン指定",
    es: "↑/↓ Ant./Sig. · N nueva · Clic en visor para marcar",
  },
  序号: { zh: "#", en: "#", "zh-hant": "#", ja: "#", es: "#" },
  添加了位置: { zh: "已标画面位置", en: "Pinned frame", "zh-hant": "已標畫面位置", ja: "位置を指定済み", es: "Posición fijada" },
  等待写内容: { zh: "位置已标，写意见后提交", en: "Pin placed — write note to submit", "zh-hant": "位置已標，寫意見後送出", ja: "ピン配置済み — コメント入力後に送信", es: "Punto fijado — escribe y envía" },
  写意见: { en: "Write note", "zh-hant": "寫意見", ja: "入力", es: "Escribir" },
  上一条: { zh: "上一条意见 (↑)", en: "Previous note (↑)", "zh-hant": "上一則意見 (↑)", ja: "前のノート (↑)", es: "Anterior (↑)" },
  下一条: { zh: "下一条意见 (↓)", en: "Next note (↓)", "zh-hant": "下一則意見 (↓)", ja: "次のノート (↓)", es: "Siguiente (↓)" },
  当前时间线: { en: "Timeline", "zh-hant": "目前時間軸", ja: "タイムライン", es: "Línea de tiempo" },
  批注地图: { en: "Review map", "zh-hant": "批註地圖", ja: "レビューマップ", es: "Mapa de notas" },
  点击跳转: { en: "Click to jump", "zh-hant": "點擊跳轉", ja: "クリックで移動", es: "Clic para ir" },
  点击时间线跳转: { en: "Click timeline to seek", "zh-hant": "點擊時間軸跳轉", ja: "クリックでシーク", es: "Clic para buscar" },
  交给AI修改: { zh: "交给 AI 修改", en: "Send to AI", "zh-hant": "交給 AI 修改", ja: "AI に修正依頼", es: "Enviar a IA" },
  发送给AI: { zh: "发送给 AI", en: "Send to AI", "zh-hant": "傳送給 AI", ja: "AI に送信", es: "Enviar a IA" },
  发送中: { zh: "发送中…", en: "Sending…", "zh-hant": "傳送中…", ja: "送信中…", es: "Enviando…" },
  取消: { en: "Cancel", "zh-hant": "取消", ja: "キャンセル", es: "Cancelar" },
  新建对话: { zh: "＋ 新建对话", en: "+ New chat", "zh-hant": "＋ 新建對話", ja: "+ 新規チャット", es: "+ Nuevo chat" },
  目标对话: { en: "Target chat", "zh-hant": "目標對話", ja: "送信先チャット", es: "Chat destino" },
  没有待处理标注: { zh: "当前时间线没有待处理的批注", en: "No open notes on this timeline", "zh-hant": "目前時間軸沒有待處理批註", ja: "未対応のレビューはありません", es: "No hay notas pendientes" },

  // === v0.7+ extra controls ===
  下一条待处理: { en: "Next open", "zh-hant": "下一則待處理", ja: "次の未対応", es: "Sig. pendiente" },
  清理已处理: { en: "Clear resolved", "zh-hant": "清理已處理", ja: "完了を整理", es: "Limpiar resueltas" },
  处理后跳下一条: { en: "Auto-advance", "zh-hant": "處理後跳下一則", ja: "完了後に次へ", es: "Avanzar al resolver" },
  提交后继续播放: { en: "Resume play", "zh-hant": "送出後繼續播放", ja: "送信後に再生", es: "Reanudar al enviar" },
  清除区间: { en: "Clear range", "zh-hant": "清除區間", ja: "範囲解除", es: "Limpiar rango" },
  关闭: { en: "Close", "zh-hant": "關閉", ja: "閉じる", es: "Cerrar" },
  批量导入到时间线: { en: "Import to timeline", "zh-hant": "批次匯入到時間軸", ja: "タイムラインへ取込", es: "Importar a línea" },
  复制Markdown: { zh: "复制 Markdown", en: "Copy Markdown", "zh-hant": "複製 Markdown", ja: "Markdown コピー", es: "Copiar Markdown" },
  复制CSV: { zh: "复制 CSV", en: "Copy CSV", "zh-hant": "複製 CSV", ja: "CSV コピー", es: "Copiar CSV" },
  "保存 .md": { en: "Save .md", "zh-hant": "儲存 .md", ja: ".md を保存", es: "Guardar .md" },
  "保存 .csv": { en: "Save .csv", "zh-hant": "儲存 .csv", ja: ".csv を保存", es: "Guardar .csv" },
  "运镜/构图": { en: "Framing / Camera", "zh-hant": "運鏡/構圖", ja: "カメラ/構図", es: "Encuadre / Cámara" },
  局部修改: { en: "Local edit", "zh-hant": "局部修改", ja: "部分修正", es: "Edición local" },
  画面: { en: "Visual", "zh-hant": "畫面", ja: "映像", es: "Video" },
  字幕: { en: "Captions", "zh-hant": "字幕", ja: "字幕", es: "Subtítulos" },
  声音: { en: "Audio", "zh-hant": "聲音", ja: "音声", es: "Audio" },
  节奏: { en: "Pacing", "zh-hant": "節奏", ja: "テンポ", es: "Ritmo" },
  其他: { en: "Other", "zh-hant": "其他", ja: "その他", es: "Otro" },
  复制指令: { en: "Copy prompt", "zh-hant": "複製指令", ja: "指示をコピー", es: "Copiar prompt" },
  已取消发送: { en: "Send cancelled", "zh-hant": "已取消傳送", ja: "送信をキャンセルしました", es: "Envío cancelado" },
  全屏: { en: "Fullscreen", "zh-hant": "全螢幕", ja: "全画面", es: "Pantalla completa" },
  取消全屏: { en: "Exit fullscreen", "zh-hant": "取消全螢幕", ja: "全画面解除", es: "Salir de pantalla completa" },
  推荐全屏: { zh: "推荐", en: "Recommended", "zh-hant": "推薦", ja: "おすすめ", es: "Recomendado" },
  全屏展开完整成片审片台: {
    zh: "进入全屏，体验完整成片审阅功能",
    en: "Go Fullscreen for full Cut Review & best experience",
    "zh-hant": "進入全螢幕，體驗完整成片審閱功能",
    ja: "全画面で全機能・快適な成片レビューを体験",
    es: "Usa pantalla completa para funciones completas y mejor experiencia",
  },
  "非全屏仅展示批注列表以节省空间；进入全屏查看时间线批注地图与左右分栏编辑": {
    zh: "当前精简视图仅展示审阅意见列表；进入全屏解锁时间线批注地图、新建批注与左右分栏工作台，获得更好审阅体验",
    en: "Compact view shows review notes only. Go fullscreen to unlock the timeline map, note composer, and side-by-side workspace for the full experience",
    "zh-hant": "目前精簡檢視僅顯示審閱意見清單；進入全螢幕解鎖時間軸批註地圖、新增批註與左右分欄工作台，獲得更佳審閱體驗",
    ja: "簡易表示は注釈一覧のみ。全画面でタイムラインマップ・新規作成・左右2ペインの全機能が使えます",
    es: "La vista compacta solo muestra notas. Abre pantalla completa para desbloquear el mapa de línea de tiempo, el editor y la vista lateral",
  },
  进入全屏审片: {
    zh: "全屏获得完整功能",
    en: "Fullscreen for full experience",
    "zh-hant": "全螢幕獲得完整功能",
    ja: "全画面で全機能を使う",
    es: "Pantalla completa",
  },
  暂无精简: {
    zh: "当前时间线暂无审阅意见。点击上方按钮进入全屏即可展开完整审片台并添加第一条批注。",
    en: "No notes on this timeline yet. Enter fullscreen above to open the full workspace and add the first note.",
    "zh-hant": "目前時間軸尚無審閱意見。點擊上方按鈕進入全螢幕即可展開完整審片台並新增第一則批註。",
    ja: "このタイムラインにはまだレビューがありません。上のボタンから全画面で最初の注釈を追加できます。",
    es: "Aún no hay notas en esta línea de tiempo. Abre pantalla completa arriba para añadir la primera nota.",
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
