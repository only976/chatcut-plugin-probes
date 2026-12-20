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
  // === Thorough 5-locale UI, tooltips, toasts & exports ===
  视频: { en: "Video", "zh-hant": "影片", ja: "動画", es: "Video" },
  音频: { en: "Audio", "zh-hant": "音訊", ja: "音声", es: "Audio" },
  全: { en: "All", "zh-hant": "全", ja: "全", es: "T" },
  分类: { en: "Tag", "zh-hant": "分類", ja: "分類", es: "Etiqueta" },
  区间标记: { en: "Range marker", "zh-hant": "區間標記", ja: "範囲マーカー", es: "Marcador de rango" },
  "确认清理当前素材的 {n} 条已处理审阅意见？（待处理意见与其他标记不受影响）": { en: "Clear {n} resolved note(s) on this asset? Open notes and other markers stay intact.", "zh-hant": "確認清理 {n} 則已處理意見？（待處理與其他標記不受影響）", ja: "解決済みの {n} 件を削除しますか？（未対応・他マーカーは維持）", es: "¿Eliminar {n} nota(s) resuelta(s)? Las pendientes se conservan." },
  "已清理 {n} 条已处理意见": { en: "Cleared {n} resolved note(s)", "zh-hant": "已清理 {n} 則已處理意見", ja: "{n} 件の解決済みメモを削除しました", es: "Se eliminaron {n} nota(s) resuelta(s)" },
  意见已保存: { en: "Note saved", "zh-hant": "意見已儲存", ja: "メモを保存しました", es: "Nota guardada" },
  "已批量导入 {n} 条素材审阅意见": { en: "Imported {n} asset review note(s)", "zh-hant": "已批次匯入 {n} 則意見", ja: "{n} 件のレビューを取込ました", es: "Se importaron {n} nota(s)" },
  源帧位置: { en: "Source frame", "zh-hant": "來源影格", ja: "ソースフレーム", es: "Fotograma fuente" },
  "素材审阅清单 · {name}": { en: "Asset review report · {name}", "zh-hant": "素材審閱清單 · {name}", ja: "素材レビュー一覧 · {name}", es: "Lista de revisión · {name}" },
  "已复制 Markdown 审阅清单": { en: "Copied Markdown report", "zh-hant": "已複製 Markdown 清單", ja: "Markdown をコピーしました", es: "Markdown copiado" },
  "已复制 CSV 表格内容": { en: "Copied CSV table", "zh-hant": "已複製 CSV 表格", ja: "CSV をコピーしました", es: "CSV copiado" },
  剪贴板复制失败: { en: "Clipboard copy failed", "zh-hant": "剪貼簿複製失敗", ja: "コピーに失敗しました", es: "Error al copiar" },
  "已导出 {ext} 文件": { en: "Exported {ext} file", "zh-hant": "已匯出 {ext} 檔案", ja: "{ext} を書き出しました", es: "Archivo {ext} exportado" },
  已处理并跳转到下一条待处理: { en: "Resolved — jumped to next open note", "zh-hant": "已處理並跳至下一則", ja: "完了して次の未対応へ移動しました", es: "Resuelta; siguiente pendiente" },
  已处理全部待处理意见: { en: "All open notes resolved", "zh-hant": "已處理全部待處理意見", ja: "すべての未対応を完了しました", es: "Todas las notas resueltas" },
  "已把 {n} 条待处理标注发送给 AI，它修改后会回写「已处理」状态。": { en: "Sent {n} open note(s) to AI — it will update statuses when done.", "zh-hant": "已將 {n} 則標註送交 AI，完成後會回寫狀態。", ja: "{n} 件を AI へ送信しました。完了後に状態更新されます。", es: "Se enviaron {n} nota(s) a la IA." },
  "发送超时：当前聊天窗口未连接到插件会话（可点右侧「复制指令」手动粘贴给 AI）": { en: "Timed out connecting to chat. Use Copy prompt to paste manually.", "zh-hant": "傳送逾時：請點右側「複製指令」手動貼給 AI", ja: "タイムアウト：右の「指示をコピー」で手動貼付してください", es: "Tiempo agotado; usa Copiar instrucción." },
  "已复制 {n} 条待处理标注指令，可直接粘贴到左侧 AI 对话框": { en: "Copied prompt for {n} open note(s) — paste into AI chat", "zh-hant": "已複製 {n} 則指令，可貼至左側對話框", ja: "{n} 件の指示をコピーしました", es: "Instrucción copiada para {n} nota(s)" },
  "在画面上按住拖拽画箭头": { en: "Drag on frame to draw arrow", "zh-hant": "在畫面上拖曳畫箭頭", ja: "ドラッグして矢印を描画", es: "Arrastra para dibujar flecha" },
  "在画面上按住拖拽画框": { en: "Drag on frame to draw box", "zh-hant": "在畫面上拖曳畫框", ja: "ドラッグして枠を描画", es: "Arrastra para dibujar caja" },
  "请选择上方视频或音频素材开始审阅": { en: "Select a video or audio asset above to start reviewing", "zh-hant": "請選擇上方影片或音訊素材開始審閱", ja: "上の動画・音声素材を選択してください", es: "Selecciona un video o audio arriba" },
  "↗ 在画面上按住拖拽画箭头指向问题区域": { en: "↗ Drag on frame to point an arrow at the issue", "zh-hant": "↗ 拖曳畫箭頭指向問題區域", ja: "↗ ドラッグして問題箇所へ矢印", es: "↗ Arrastra para señalar con flecha" },
  "把当前帧设为区间入点": { en: "Set current frame as range start", "zh-hant": "設為區間入點", ja: "開始点に設定", es: "Fijar inicio" },
  "把当前帧设为区间出点": { en: "Set current frame as range end", "zh-hant": "設為區間出點", ja: "終了点に設定", es: "Fijar final" },
  "区间 {start}-{end}": { en: "Range {start}-{end}", "zh-hant": "區間 {start}-{end}", ja: "範囲 {start}-{end}", es: "Rango {start}-{end}" },
  "已画箭头 · 写意见后提交": { en: "Arrow drawn — add note & submit", "zh-hant": "已畫箭頭 · 輸入意見送出", ja: "矢印あり・メモを入力して送信", es: "Flecha lista; añade nota" },
  "已框选区域 · 写意见后提交": { en: "Box drawn — add note & submit", "zh-hant": "已框選 · 輸入意見送出", ja: "枠あり・メモを入力して送信", es: "Caja lista; añade nota" },
  "把当前素材的待处理标注发送给 AI 修改": { en: "Send open asset notes to AI", "zh-hant": "將待處理標註交給 AI 修改", ja: "未対応メモを AI へ依頼", es: "Enviar notas pendientes a la IA" },
  "跳转到下一条待处理的素材意见": { en: "Jump to next open note", "zh-hant": "跳至下一則待處理意見", ja: "次の未対応へ移動", es: "Ir a la siguiente pendiente" },
  "粘贴时间码批注批量导入": { en: "Batch import timecode notes", "zh-hant": "貼上時間碼意見批次匯入", ja: "タイムコードから一括取込", es: "Importar notas por código de tiempo" },
  "导出 Markdown / CSV 审阅清单": { en: "Export Markdown / CSV report", "zh-hant": "匯出 Markdown / CSV 清單", ja: "Markdown / CSV 出力", es: "Exportar Markdown / CSV" },
  "粘贴源素材时间码意见（支持 MM:SS / HH:MM:SS / 区间 00:12-00:18 [分类] 内容）": { en: "Paste source timecode notes (MM:SS / HH:MM:SS / 00:12-00:18 [Tag] Note)", "zh-hant": "貼上時間碼意見（支援 00:12-00:18 [分類] 內容）", ja: "ソースタイムコード注釈を貼付（00:12-00:18 [分類] 内容）", es: "Pega notas con código de tiempo (00:12-00:18 [Etiqueta] Nota)" },
  "示例：\n00:08 [画面] 这个机位曝光略暗\n00:15-00:22 [声音] 背景电流声明显": { en: "Example:\n00:08 [Visual] Exposure looks dark\n00:15-00:22 [Audio] Background hum noticeable", "zh-hant": "範例：\n00:08 [畫面] 曝光略暗\n00:15-00:22 [聲音] 背景雜音明顯", ja: "例：\n00:08 [映像] 露出が少し暗い\n00:15-00:22 [音声] ノイズが目立つ", es: "Ejemplo:\n00:08 [Imagen] Exposición oscura\n00:15-00:22 [Audio] Ruido de fondo" },
  "已识别 {n} 条有效意见": { en: "{n} valid note(s) detected", "zh-hant": "已識別 {n} 則有效意見", ja: "{n} 件の有効なメモを検出", es: "{n} nota(s) válida(s)" },
  "导出「{name}」的 {n} 条审阅清单：": { en: "Export {n} note(s) for \"{name}\":", "zh-hant": "匯出「{name}」的 {n} 則清單：", ja: "「{name}」の {n} 件を出力：", es: "Exportar {n} nota(s) de «{name}»:" },
  "AI 将按「{name}」的 {n} 条待处理标注修改，并把对应意见回写为已处理": { en: "AI will apply {n} open note(s) for \"{name}\" and mark them resolved", "zh-hant": "AI 將依「{name}」的 {n} 則標註修改並更新狀態", ja: "AI が「{name}」の {n} 件を反映して完了にします", es: "La IA aplicará {n} nota(s) de «{name}»" },
  "项目对话 #{n}": { en: "Project chat #{n}", "zh-hant": "專案對話 #{n}", ja: "チャット #{n}", es: "Chat #{n}" },
  "箭头({x1}%,{y1}%→{x2}%,{y2}%)": { en: "Arrow({x1}%,{y1}%→{x2}%,{y2}%)", "zh-hant": "箭頭({x1}%,{y1}%→{x2}%,{y2}%)", ja: "矢印({x1}%,{y1}%→{x2}%,{y2}%)", es: "Flecha({x1}%,{y1}%→{x2}%,{y2}%)" },
  "矩形框({x}%,{y}%)": { en: "Box({x}%,{y}%)", "zh-hant": "矩形框({x}%,{y}%)", ja: "枠({x}%,{y}%)", es: "Caja({x}%,{y}%)" },
  "点({x}%,{y}%)": { en: "Pin({x}%,{y}%)", "zh-hant": "點({x}%,{y}%)", ja: "ピン({x}%,{y}%)", es: "Punto({x}%,{y}%)" },
  "export.summary": { zh: "共 {total} 条（待处理 {open} · 已处理 {done}）", en: "{total} total ({open} open · {done} resolved)", "zh-hant": "共 {total} 則（待處理 {open} · 已處理 {done}）", ja: "全 {total} 件（未対応 {open} · 完了 {done}）", es: "{total} total ({open} pendientes · {done} resueltas)" },
  "export.mdHeader": { zh: "| # | 状态 | 时间码 | 位置类型 | 分类 | 画面标注 | 修改意见 |", en: "| # | Status | Timecode | Location | Tag | Markup | Note |", "zh-hant": "| # | 狀態 | 時間碼 | 位置類型 | 分類 | 畫面標註 | 修改意見 |", ja: "| # | 状態 | 時間 | 位置 | 分類 | 注釈 | 内容 |", es: "| # | Estado | Tiempo | Ubicación | Etiqueta | Marca | Nota |" },
  "export.csvHeader": { zh: "序号,状态,入点时间码,出点时间码,源帧号,区间帧数,位置类型,分类,画面标注,修改意见,素材来源", en: "#,Status,In,Out,Source Frame,Duration,Location,Tag,Markup,Note,Asset", "zh-hant": "序號,狀態,入點時間碼,出點時間碼,來源影格,區間影格,位置類型,分類,畫面標註,修改意見,素材來源", ja: "番号,状態,開始,終了,フレーム,期間,位置,分類,注釈,内容,素材", es: "#,Estado,Entrada,Salida,Fotograma,Duración,Ubicación,Etiqueta,Marca,Nota,Medio" },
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
