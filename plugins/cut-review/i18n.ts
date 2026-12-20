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
  // === Thorough 5-locale UI, tooltips, toasts & exports ===
  片段: { en: "Clip", "zh-hant": "片段", ja: "クリップ", es: "Clip" },
  关闭: { en: "Close", "zh-hant": "關閉", ja: "閉じる", es: "Cerrar" },
  未命名时间线: { en: "Untitled timeline", "zh-hant": "未命名時間軸", ja: "無題タイムライン", es: "Línea sin título" },
  "确认清理当前时间线上的 {n} 条已处理审阅批注？（待处理批注与其他标记不受影响）": { en: "Clear {n} resolved note(s) on this timeline? Open notes and other markers stay intact.", "zh-hant": "確認清理 {n} 則已處理批註？（待處理與其他標記不受影響）", ja: "解決済みの {n} 件を削除しますか？（未対応・他マーカーは維持）", es: "¿Eliminar {n} nota(s) resuelta(s)? Las pendientes se conservan." },
  "已清理 {n} 条已处理批注": { en: "Cleared {n} resolved note(s)", "zh-hant": "已清理 {n} 則已處理批註", ja: "{n} 件の解決済み注釈を削除しました", es: "Se eliminaron {n} nota(s) resuelta(s)" },
  批注已保存: { en: "Note saved", "zh-hant": "批註已儲存", ja: "注釈を保存しました", es: "Nota guardada" },
  "已批量导入 {n} 条审片意见": { en: "Imported {n} review note(s)", "zh-hant": "已批次匯入 {n} 則意見", ja: "{n} 件のレビューを取込ました", es: "Se importaron {n} nota(s)" },
  "跟随片段({label})": { en: "Follow clip ({label})", "zh-hant": "跟隨片段({label})", ja: "クリップ追従({label})", es: "Seguir clip ({label})" },
  "成片审阅清单 · {name}": { en: "Cut review report · {name}", "zh-hant": "成片審閱清單 · {name}", ja: "カットレビュー一覧 · {name}", es: "Lista de revisión · {name}" },
  "已复制 Markdown 审片单": { en: "Copied Markdown report", "zh-hant": "已複製 Markdown 清單", ja: "Markdown をコピーしました", es: "Markdown copiado" },
  "已复制 CSV 表格内容": { en: "Copied CSV table", "zh-hant": "已複製 CSV 表格", ja: "CSV をコピーしました", es: "CSV copiado" },
  剪贴板复制失败: { en: "Clipboard copy failed", "zh-hant": "剪貼簿複製失敗", ja: "コピーに失敗しました", es: "Error al copiar" },
  "已导出 {ext} 文件": { en: "Exported {ext} file", "zh-hant": "已匯出 {ext} 檔案", ja: "{ext} を書き出しました", es: "Archivo {ext} exportado" },
  已处理并跳转到下一条待处理: { en: "Resolved — jumped to next open note", "zh-hant": "已處理並跳至下一則", ja: "完了して次の未対応へ移動しました", es: "Resuelta; siguiente pendiente" },
  已处理全部待处理批注: { en: "All open notes resolved", "zh-hant": "已處理全部待處理批註", ja: "すべての未対応を完了しました", es: "Todas las notas resueltas" },
  "已把 {n} 条待处理批注发送给 AI，它修改后会回写「已处理」状态。": { en: "Sent {n} open note(s) to AI — it will update statuses when done.", "zh-hant": "已將 {n} 則批註送交 AI，完成後會回寫狀態。", ja: "{n} 件を AI へ送信しました。完了後に状態更新されます。", es: "Se enviaron {n} nota(s) a la IA." },
  "发送超时：当前聊天窗口未连接到插件会话（可点右侧「复制指令」手动粘贴给 AI）": { en: "Timed out connecting to chat. Use Copy prompt to paste manually.", "zh-hant": "傳送逾時：請點右側「複製指令」手動貼給 AI", ja: "タイムアウト：右の「指示をコピー」で手動貼付してください", es: "Tiempo agotado; usa Copiar instrucción." },
  "已复制 {n} 条待处理批注指令，可直接粘贴到左侧 AI 对话框": { en: "Copied prompt for {n} open note(s) — paste into AI chat", "zh-hant": "已複製 {n} 則指令，可貼至左側對話框", ja: "{n} 件の指示をコピーしました", es: "Instrucción copiada para {n} nota(s)" },
  "把当前时间线的待处理批注发送给 AI 修改": { en: "Send open timeline notes to AI", "zh-hant": "將待處理批註交給 AI 修改", ja: "未対応の注釈を AI に依頼", es: "Enviar notas pendientes a la IA" },
  "按时间顺序跳转到下一条待处理批注": { en: "Jump to next open note", "zh-hant": "跳至下一則待處理批註", ja: "次の未対応へ移動", es: "Ir a la siguiente pendiente" },
  "粘贴时间码批注一键导入": { en: "Batch import timecode notes", "zh-hant": "貼上時間碼批註匯入", ja: "タイムコードから一括取込", es: "Importar notas por código de tiempo" },
  "导出 Markdown / CSV 审片清单": { en: "Export Markdown / CSV report", "zh-hant": "匯出 Markdown / CSV 清單", ja: "Markdown / CSV 出力", es: "Exportar Markdown / CSV" },
  "AI 将按 {n} 条待处理批注修改当前时间线，并把对应批注回写为已处理": { en: "AI will apply {n} open note(s) and mark them resolved", "zh-hant": "AI 將依 {n} 則批註修改時間軸並更新狀態", ja: "AI が {n} 件を反映して完了にします", es: "La IA aplicará {n} nota(s) y las resolverá" },
  "项目对话 #{n}": { en: "Project chat #{n}", "zh-hant": "專案對話 #{n}", ja: "チャット #{n}", es: "Chat #{n}" },
  "把当前播放头设为区间入点": { en: "Set playhead as range start", "zh-hant": "將播放頭設為區間入點", ja: "現在位置を開始点に設定", es: "Fijar inicio en cabezal" },
  "把当前播放头设为区间出点": { en: "Set playhead as range end", "zh-hant": "將播放頭設為區間出點", ja: "現在位置を終了点に設定", es: "Fijar final en cabezal" },
  设入点: { en: "In", "zh-hant": "設入點", ja: "開始", es: "In" },
  设出点: { en: "Out", "zh-hant": "設出點", ja: "終了", es: "Out" },
  "入 {tc}": { en: "In {tc}", "zh-hant": "入 {tc}", ja: "開始 {tc}", es: "In {tc}" },
  "出 {tc}": { en: "Out {tc}", "zh-hant": "出 {tc}", ja: "終了 {tc}", es: "Out {tc}" },
  "区间 {start} - {end} ({n}帧)": { en: "Range {start} - {end} ({n}f)", "zh-hant": "區間 {start} - {end} ({n}影格)", ja: "範囲 {start} - {end} ({n}f)", es: "Rango {start} - {end} ({n}f)" },
  " – {end} ({n}帧)": { en: " – {end} ({n}f)", "zh-hant": " – {end} ({n}影格)", ja: " – {end} ({n}f)", es: " – {end} ({n}f)" },
  "粘贴时间码批注（支持 MM:SS / HH:MM:SS / 区间如 00:12-00:18 [分类] 内容）": { en: "Paste timecode notes (MM:SS / HH:MM:SS / 00:12-00:18 [Tag] Note)", "zh-hant": "貼上時間碼批註（支援 00:12-00:18 [分類] 內容）", ja: "タイムコード注釈を貼付（00:12-00:18 [分類] 内容）", es: "Pega notas con código de tiempo (00:12-00:18 [Etiqueta] Nota)" },
  "示例：\n00:12 [画面] 右上角 Logo 稍微偏暗\n00:25-00:31 [字幕] 这一段字幕节奏偏快": { en: "Example:\n00:12 [Visual] Top-right logo looks dim\n00:25-00:31 [Captions] Subtitles feel too fast", "zh-hant": "範例：\n00:12 [畫面] 右上角 Logo 偏暗\n00:25-00:31 [字幕] 字幕節奏偏快", ja: "例：\n00:12 [映像] 右上ロゴが少し暗い\n00:25-00:31 [字幕] テンポが速い", es: "Ejemplo:\n00:12 [Imagen] Logo oscuro\n00:25-00:31 [Subtítulos] Ritmo rápido" },
  "已识别 {n} 条有效意见": { en: "{n} valid note(s) detected", "zh-hant": "已識別 {n} 則有效意見", ja: "{n} 件の有効な注釈を検出", es: "{n} nota(s) válida(s)" },
  "导出当前时间线 {n} 条审片单：": { en: "Export {n} timeline note(s):", "zh-hant": "匯出 {n} 則審片清單：", ja: "{n} 件のレビューを出力：", es: "Exportar {n} nota(s):" },
  "箭头({x1}%,{y1}%→{x2}%,{y2}%)": { en: "Arrow({x1}%,{y1}%→{x2}%,{y2}%)", "zh-hant": "箭頭({x1}%,{y1}%→{x2}%,{y2}%)", ja: "矢印({x1}%,{y1}%→{x2}%,{y2}%)", es: "Flecha({x1}%,{y1}%→{x2}%,{y2}%)" },
  "矩形框({x}%,{y}%)": { en: "Box({x}%,{y}%)", "zh-hant": "矩形框({x}%,{y}%)", ja: "枠({x}%,{y}%)", es: "Caja({x}%,{y}%)" },
  "点({x}%,{y}%)": { en: "Pin({x}%,{y}%)", "zh-hant": "點({x}%,{y}%)", ja: "ピン({x}%,{y}%)", es: "Punto({x}%,{y}%)" },
  "export.summary": { zh: "共 {total} 条（待处理 {open} · 已处理 {done}）", en: "{total} total ({open} open · {done} resolved)", "zh-hant": "共 {total} 則（待處理 {open} · 已處理 {done}）", ja: "全 {total} 件（未対応 {open} · 完了 {done}）", es: "{total} total ({open} pendientes · {done} resueltas)" },
  "export.mdHeader": { zh: "| # | 状态 | 时间码 | 锚点/位置 | 分类 | 画面标注 | 修改意见 |", en: "| # | Status | Timecode | Anchor | Tag | Markup | Note |", "zh-hant": "| # | 狀態 | 時間碼 | 錨點/位置 | 分類 | 畫面標註 | 修改意見 |", ja: "| # | 状態 | 時間 | 位置 | 分類 | 注釈 | 内容 |", es: "| # | Estado | Tiempo | Anclaje | Etiqueta | Marca | Nota |" },
  "export.csvHeader": { zh: "序号,状态,入点时间码,出点时间码,帧号,区间帧数,锚点,分类,画面标注,修改意见,工程来源", en: "#,Status,In,Out,Frame,Duration,Anchor,Tag,Markup,Note,Source", "zh-hant": "序號,狀態,入點時間碼,出點時間碼,影格,區間影格,錨點,分類,畫面標註,修改意見,專案來源", ja: "番号,状態,開始,終了,フレーム,期間,位置,分類,注釈,内容,ソース", es: "#,Estado,Entrada,Salida,Fotograma,Duración,Anclaje,Etiqueta,Marca,Nota,Origen" },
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
