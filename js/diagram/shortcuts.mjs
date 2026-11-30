// 作図画面のショートカットの表記を 1 か所にまとめる。ボタンのツールチップと「？ → ショートカット一覧」は、どちらもここから作る。
// Mac は ⌘、Windows は Ctrl を押す。表記は必ず「Ctrl/⌘+キー」にそろえる。
export const MOD = "Ctrl/⌘";
export const KEYS = {
  undo: `${MOD}+Z`,
  redo: `${MOD}+Shift+Z`,
  redoAlt: `${MOD}+Y`,
  copy: `${MOD}+C`,
  paste: `${MOD}+V`,
  duplicate: `${MOD}+D`,
  selectAll: `${MOD}+A`,
  front: `${MOD}+Shift+]`,
  up: `${MOD}+]`,
  back: `${MOD}+Shift+[`,
  down: `${MOD}+[`,
  del: "Delete",
  zoomIn: "+",
  zoomOut: "−",
  zoomReset: "0",
};
// ツールチップの形:「操作名 (キー)」
export const withKey = (label, key) => key ? `${label} (${key})` : label;

// tools は [キー, 道具の名前] の並び。道具の切りかえキーも一覧にまとめて載せる
export function shortcutRows(tools = []) {
  const k = s => `<span class="kbd">${s}</span>`;
  return [
    [`${k(KEYS.undo)}`, "元に戻す"],
    [`${k(KEYS.redo)} / ${k(KEYS.redoAlt)}`, "やり直す"],
    [`${k(KEYS.copy)} → ${k(KEYS.paste)}`, "コピーして貼り付け(少しずらして貼る)"],
    [k(KEYS.duplicate), "複製"],
    [k(KEYS.selectAll), "すべて選ぶ"],
    [`${k("Delete")} / ${k("Backspace")}`, "削除"],
    [`${k(KEYS.front)} / ${k(KEYS.back)}`, "最前面へ / 最背面へ"],
    [`${k(KEYS.up)} / ${k(KEYS.down)}`, "1 つ前へ / 1 つ後ろへ"],
    ["矢印キー / " + k("Shift") + "+矢印キー", "1 ポイント / グリッド 1 マス分ずつ動かす"],
    [k("Enter"), "選んだ 1 つの文字を編集"],
    [k("Esc"), "描きかけの操作を取り消す、選択を解除、右クリックメニューを閉じる"],
    [`${k(KEYS.zoomIn)} / ${k(KEYS.zoomOut)} / ${k(KEYS.zoomReset)}`, "拡大 / 縮小 / 100% に戻す"],
    [`${k(MOD)}+スクロール、ピンチ`, "拡大・縮小"],
    [`${k("スペース")}+ドラッグ`, "画面を動かす"],
    [`${k("Shift")}+クリック`, "いくつも選ぶ"],
    ...tools.map(([key, name]) => [k(key), `道具「${name}」に切りかえる`]),
  ];
}
export function shortcutListHTML(tools = []) {
  return `<table class="shortcut-table"><tr><th>キー</th><th>すること</th></tr>${shortcutRows(tools).map(([key, what]) => `<tr><td>${key}</td><td>${what}</td></tr>`).join("")}</table>
<p>Mac は ⌘、Windows は Ctrl を押します。文字を入力している間は、文字の入力が優先されます。</p>`;
}
