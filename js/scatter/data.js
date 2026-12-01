import { containsCell, selectionAxis } from "./range.mjs";

// Excel / CSV を読み込んで、表 { columns: [名前], rows: [[値]], numeric: [数値の列か] } にする。
// 値は 数値 / 文字列 / null(空)。

let xlsxPromise = null;
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!xlsxPromise) xlsxPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = new URL("../../vendor/xlsx.full.min.js", import.meta.url).href;
    s.onload = () => resolve(window.XLSX);
    s.onerror = () => { xlsxPromise = null; reject(new Error("Excel を読む部品を読み込めませんでした")); };
    document.head.appendChild(s);
  });
  return xlsxPromise;
}

export const isExcel = name => /\.(xlsx|xlsm|xls)$/i.test(name);

// ---------------------------------------------------------------- CSV
// 文字コード:UTF-8 として読めなければ Shift_JIS(Excel で作った CSV に多い)
function decode(buf) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, ""); }
  catch (e) { return new TextDecoder("shift_jis").decode(buf); }
}

// 区切り文字(カンマ・タブ・セミコロン)を、最初の数行で一番そろっているものに決める
function sniff(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 20);
  let best = ",", bestScore = -1;
  for (const d of [",", "\t", ";"]) {
    const counts = lines.map(l => splitLine(l, d).length);
    const top = Math.max(0, ...counts);
    if (top < 2) continue;
    const score = counts.filter(c => c === top).length * 10 + top;
    if (score > bestScore) { best = d; bestScore = score; }
  }
  return best;
}
function splitLine(line, d) { return parseCSV(line, d)[0] || []; }

// " で囲んだ欄(中にカンマや改行があってもよい)にも対応する
function parseCSV(text, d) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === d) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// ---------------------------------------------------------------- 読み込み
export async function sheetNames(item) {
  if (!item.excel) return [];
  const XLSX = await loadXLSX();
  return XLSX.read(item.raw, { type: "array", bookSheets: true }).SheetNames;
}

// シートの中身を、行の並び(セルの値の配列)として読む
export async function readRows(item, sheet) {
  if (item.excel) {
    const XLSX = await loadXLSX();
    const wb = XLSX.read(item.raw, { type: "array" });
    const ws = wb.Sheets[sheet && wb.Sheets[sheet] ? sheet : wb.SheetNames[0]];
    if (!ws || !ws["!ref"]) return [];
    const range = XLSX.utils.decode_range(ws["!ref"]);
    range.s.r = 0; range.s.c = 0;               // 表がシートの途中から始まっていても、上から数える
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, range });
  }
  const text = decode(item.raw);
  return parseCSV(text, sniff(text));
}

// item: { name, excel, raw: ArrayBuffer }。sheet はシートの名前(省略で最初)、skip は上から飛ばす行数
export async function parseFile(item, sheet, skip = 0) {
  return clean((await readRows(item, sheet)).slice(skip));
}

// 表の上にタイトルやメモの行があるとき、列の名前の行を探す(数値の列がいちばん多くなる飛ばし方。同じなら少ない方)
export function guessSkip(rows) {
  let best = 0, bestN = -1;
  for (let k = 0; k <= Math.min(15, rows.length - 2); k++) {
    const t = clean(rows.slice(k));
    const n = t.numeric.filter(Boolean).length;
    if (n > bestN) { best = k; bestN = n; }
  }
  return best;
}

// ---------------------------------------------------------------- 数値に直す
const blank = v => v == null || (typeof v === "string" && v.trim() === "");

// 「1,200」「１２」「−3.5」のような文字も数値にする。数値にできなければ NaN
export function toNumber(v) {
  if (typeof v === "number") return v;
  if (blank(v)) return NaN;
  const s = String(v).normalize("NFKC").replace(/,/g, "").replace(/[−‒–—]/g, "-").trim();
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return NaN;
  return Number(s);
}

// 空の行・列を消し、1 行目を列の名前にして、ほとんど数値の列を数値の列にする
// blankName(c) を渡すと、名前のない列も消さずにその名前で残す(範囲を選んだときに使う)
export const clean = (rows, blankName) => cleanKeep(rows, blankName).table;
// keep = 表に残した列が、渡した行の何列目だったか
function cleanKeep(rows, blankName) {
  rows = rows.map(r => (r || []).map(v => blank(v) ? null : v));
  const header = rows[0] || [];
  let body = rows.slice(1).filter(r => r.some(v => v != null));
  const ncol = Math.max(header.length, ...body.map(r => r.length), 0);
  let keep = [];
  for (let c = 0; c < ncol; c++) {
    const name = header[c] == null || String(header[c]).trim() === "" ? (blankName ? blankName(c) : "") : String(header[c]).trim();
    if (!name) continue;                                   // 名前のない列は使わない
    if (!body.some(r => r[c] != null)) continue;           // 中身が空の列も使わない
    keep.push({ c, name });
  }
  const seen = {};
  const columns = keep.map(({ name }) => {                 // 同じ名前は「名前.1」のように区別する
    if (seen[name] == null) { seen[name] = 0; return name; }
    return `${name}.${++seen[name]}`;
  });
  body = body.map(r => keep.map(({ c }) => r[c] ?? null));
  const numeric = keep.map((_, j) => {
    const vals = body.map(r => r[j]).filter(v => v != null);
    if (!vals.length) return false;
    const nums = vals.map(toNumber);
    const ok = nums.filter(Number.isFinite).length;
    if (ok < 0.8 * vals.length) return false;
    body.forEach(r => { if (r[j] != null) { const n = toNumber(r[j]); r[j] = Number.isFinite(n) ? n : null; } });
    return true;
  });
  return { table: { columns, rows: body, numeric }, keep: keep.map(({ c }) => c) };
}

export const numericColumns = t => t.columns.filter((_, j) => t.numeric[j]);
export const column = (t, name) => { const j = t.columns.indexOf(name); return j < 0 ? [] : t.rows.map(r => r[j]); };

// ---------------------------------------------------------------- 元のファイルで選んだ範囲
// 列の記号(0 → A、25 → Z、26 → AA)と、範囲の書き方(B3:D20)
export function colLetter(c) {
  let s = "";
  for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s;
  return s;
}
export const rangeLabel = r => {
  if (r.areas) return r.areas.map(rangeLabel).join(", ");
  const box = `${colLetter(r.c0)}${r.r0 + 1}:${colLetter(r.c1)}${r.r1 + 1}`;
  const parts = [];
  const shorten = values => values.length > 8 ? `${values.slice(0, 8).join(", ")} ほか${values.length - 8}件` : values.join(", ");
  if (Array.isArray(r.cols)) parts.push(`列 ${shorten(r.cols.map(colLetter))}`);
  if (Array.isArray(r.rows)) parts.push(`行 ${shorten(r.rows.map(i => i + 1))}`);
  return box + (parts.length ? `（${parts.join("・")}）` : "");
};

// range = { r0, c0, r1, c1, header, rows?, cols? }。行・列の配列がある場合はその番号だけを使う。
// 0 から数える。header = 選んだ最初の行を列の名前にするか。
export const tableFromRange = (rows, range) => rangeKeep(rows, range).table;
function rangeKeep(rows, range) {
  const part = [], selectedRows = selectionAxis(range, "rows"), selectedCols = selectionAxis(range, "cols");
  for (const r of selectedRows) {
    const row = rows[r] || [];
    part.push(selectedCols.map(c => containsCell(range, r, c) ? row[c] ?? null : null));
  }
  const name = k => `列${colLetter(selectedCols[k])}`;
  if (!range.header) part.unshift(part[0] ? part[0].map((_, k) => name(k)) : []);
  const out = cleanKeep(part, name);
  return { table: out.table, keep: out.keep.map(k => selectedCols[k]) };
}

// 表の列が、元のシートの何列目から来たか。[{ c: シートの列番号, name: 表での列の名前 }]
export function sheetColumns(rows, f) {
  const { table, keep } = f.range ? rangeKeep(rows, f.range) : cleanKeep(rows.slice(f.skip || 0));
  return keep.map((c, j) => ({ c, name: table.columns[j] }));
}

// 元のファイルで選んだ列を、グラフに使う範囲に足す。今使っている行・列はそのまま残す。
// chosen = 選んだシートの列番号、selRows = 選んだ行番号(列ごと選んだときは全部の行)。
export function axisPickRange(rows, f, chosen, selRows) {
  const filled = r => chosen.some(c => !blank(rows[r]?.[c]));
  const picked = selRows.filter(filled);
  const prev = f.range
    ? { r0: f.range.r0, r1: f.range.r1, cols: selectionAxis(f.range, "cols"), header: f.range.header !== false }
    : { r0: f.skip || 0, r1: rows.length - 1, cols: sheetColumns(rows, f).map(k => k.c), header: true };
  const cols = [...new Set([...prev.cols, ...chosen])].sort((a, b) => a - b);
  const r0 = Math.min(prev.r0, picked[0] ?? prev.r0), r1 = Math.max(prev.r1, picked.at(-1) ?? prev.r1);
  return { r0, r1, c0: cols[0], c1: cols.at(-1), cols, header: prev.header };
}

// ファイルの行の並びから、グラフに使う表を作る
// (軸ごとに範囲を選んでいればそれ、範囲を選んでいればその範囲、なければ上から skip 行を飛ばす)
export const buildTable = (rows, f) => f.pair ? pairTable(rows, f.pair) : f.range ? tableFromRange(rows, f.range) : clean(rows.slice(f.skip || 0));

// ---------------------------------------------------------------- 軸ごとに選んだ範囲
// pair = { x: {r0,r1,c0,c1}, y: {r0,r1,c0,c1}, header }。X は 1 列か 1 行。
// X が縦(1 列)なら Y の列ごと、横(1 行)なら Y の行ごとに 1 つの系列になる。値は先頭から順に組にする。
export const areaLabel = a => {
  const p = (r, c) => `${colLetter(c)}${r + 1}`;
  return a.r0 === a.r1 && a.c0 === a.c1 ? p(a.r0, a.c0) : `${p(a.r0, a.c0)}:${p(a.r1, a.c1)}`;
};
export const pairLabel = pair => `X ${areaLabel(pair.x)} ・ Y ${areaLabel(pair.y)}`;
export const pairVertical = x => x.c0 === x.c1;
// まちがった選び方なら、そのわけを返す(よければ "")
export function pairProblem(pair) {
  const { x, y } = pair || {};
  if (!x) return "横軸 X の範囲を選んでください";
  if (x.c0 !== x.c1 && x.r0 !== x.r1) return "横軸 X は 1 列(縦に並んだ範囲)か 1 行(横に並んだ範囲)で選んでください";
  if (x.c0 === x.c1 && x.r0 === x.r1) return "横軸 X は 2 つ以上のセルを選んでください";
  if (!y) return "縦軸 Y の範囲を選んでください";
  return "";
}
// 範囲の先頭のセルが文字なら、名前として使うとみなす
export function guessPairHeader(rows, x) {
  const v = rows[x.r0]?.[x.c0];
  return !blank(v) && !Number.isFinite(toNumber(v));
}
export function pairTable(rows, pair) {
  const { x, y, header } = pair, vertical = pairVertical(x);
  const seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const line = (a, k) => vertical ? seq(a.r0, a.r1).map(r => rows[r]?.[a.c0 + k]) : seq(a.c0, a.c1).map(c => rows[a.r0 + k]?.[c]);
  const ny = vertical ? y.c1 - y.c0 + 1 : y.r1 - y.r0 + 1;
  const lines = [line(x, 0), ...Array.from({ length: ny }, (_, k) => line(y, k))];
  const fallback = j => j === 0 ? (vertical ? `列${colLetter(x.c0)}` : `行${x.r0 + 1}`) : vertical ? `列${colLetter(y.c0 + j - 1)}` : `行${y.r0 + j}`;
  const seen = {};
  const columns = lines.map((l, j) => {
    const name = header && !blank(l[0]) ? String(l[0]).trim() : fallback(j);
    if (seen[name] == null) { seen[name] = 0; return name; }
    return `${name}.${++seen[name]}`;
  });
  const values = lines.map(l => (header ? l.slice(1) : l).map(v => { const n = toNumber(v); return blank(v) || !Number.isFinite(n) ? null : n; }));
  const n = Math.max(0, ...values.map(v => v.length));
  const body = Array.from({ length: n }, (_, i) => values.map(v => v[i] ?? null)).filter(r => r.some(v => v != null));
  return { columns, rows: body, numeric: values.map(v => v.some(Number.isFinite)) };
}
