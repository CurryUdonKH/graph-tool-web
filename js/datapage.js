import { duplicateGraphRecord } from "./scatter/copy.mjs";
import { createSheetSource, createRangeSource } from "./scatter/sheets.mjs";
// Excel / CSV を読み込んでグラフを作るページ(散布図)に共通の部分:
// ファイルの読み込みと ⚙ の設定、データの表、軸の設定欄、自動保存・一覧・開く・削除・書き出し。
// ページごとにちがうところ(系列の作り方・グラフ・設定欄の中身)は cfg で受け取る。

import * as store from "./store.js";
import { readRows, guessSkip, buildTable, colLetter, rangeLabel, sheetNames, isExcel, toNumber, sheetColumns, axisPickRange, pairLabel } from "./scatter/data.js";
import { openPairDialog } from "./pairdialog.js";
import { parseCellRanges, selectArea, selectionTSV, containsCell, selectionAxis } from "./scatter/range.mjs";
import { dataRange } from "./scatter/plot.js";
import { primsMarkup } from "./prims.js";
import { layout, loadFont, onTextReady } from "./text.js";
import { exportWithPreview } from "./exportdialog.js";
import { $, esc, hms, hm, mdhm, nextName, toast, setStatus, dialog, bindMoreMenu } from "./ui.js";

export const clone = o => JSON.parse(JSON.stringify(o));
export const stem = name => name.replace(/\.[^.]+$/, "");
export const opts = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? "selected" : ""}>${esc(l)}</option>`).join("");
export const numVal = v => v == null || !Number.isFinite(v) ? "" : String(parseFloat(v.toPrecision(10)));
export const num = v => { const n = toNumber(v); return Number.isFinite(n) ? n : null; };
export const defaultAxis = () => ({ log: false, auto: true, min: null, max: null, fmt: "auto", digits: 2 });

// Python の "{:.4g}" と同じ書き方
export function g4(v) {
  if (!Number.isFinite(v)) return v == null || Number.isNaN(v) ? "—" : String(v);
  if (v === 0) return "0";
  const e = Math.floor(Math.log10(Math.abs(v)));
  if (e < -4 || e >= 4) {
    let [m, ex] = v.toExponential(3).split("e");
    m = m.replace(/\.?0+$/, "");
    const n = Number(ex);
    return `${m}e${n < 0 ? "-" : "+"}${String(Math.abs(n)).padStart(2, "0")}`;
  }
  return String(Number(v.toPrecision(4)));
}

// 軸の設定から、図に渡す範囲を決める(おかしな値のときは自動にして注意を出す)
export function axisOpt(o, vals, warns, name) {
  const out = { log: o.log, fmt: o.fmt, digits: o.digits, range: null };
  if (o.log && vals.some(v => v <= 0)) warns.push(`${name}:0 以下の値は対数目盛りでは表示されません`);
  if (!o.auto) {
    if (o.min == null || o.max == null) [o.min, o.max] = dataRange(vals, o.log);
    if (!(o.min < o.max)) warns.push(`${name}:最小は最大より小さくしてください`);
    else if (o.log && o.min <= 0) warns.push(`${name}:対数目盛りでは、最小を 0 より大きくしてください`);
    else out.range = [o.min, o.max];
  }
  return out;
}

// cfg = {
//   kind: 保存の種類("graph" など)、noun: 画面での呼び名("グラフ" など)、prefix: 最初の名前の頭("plot" なら plot1、plot2 …)、lastKey: 前回開いていたものを覚える名前
//   store: { list, get, put, del }、defaultState()、fixState(st)(古い保存に足りない設定を足す)
//   computeSeries(page) → { series, warns }(series は xs, ys を持つ)
//   draw(page, series, warns, info) → { prims, W, H, box?(書き出す範囲), html?(グラフの下に出すもの) }
//   panels: { タブの名前: page => HTML }、bind(page, tab, body, series)
//   onFilesAdded(page)(省略可)
// }
export function createDataPage(cfg) {
  const page = {
    S: { id: null, seen: null, sig: null, defaultName: null, files: [], st: cfg.defaultState() },
    tab: "data", dataTab: 0, last: { prims: [], series: [] },
  };
  const sources = page.sources = () => page.S.files;
  const hasContent = () => cfg.hasContent ? cfg.hasContent(page) : page.S.files.length > 0;
  const axisValues = (series, a) => cfg.axisValues ? cfg.axisValues(page, series, a) : series.flatMap(s => a === "x" ? s.xs : s.ys);
  // ファイルの中身(行の並び)。保存はせず、使うときに読み直す
  const rowsOf = async f => f._rows || (f._rows = await readRows(f, f.sheet));
  const sigOf = name => JSON.stringify([name, page.S.st, page.S.files.map(f => [f.name, f.sheet, f.skip, f.range, f.pair, f.table])]);

  // ---------------------------------------------------------------- 描く
  page.renderPlot = () => {
    // データや理論曲線を追加するまでは、グラフの代わりに案内を出す
    const empty = !hasContent();
    if ($("f_dup")) $("f_dup").disabled = !!page.copying || (empty && !page.S.id);
    $("empty").hidden = !empty;
    $("plot_wrap").hidden = empty;
    if (empty) { $("warns").innerHTML = $("below").innerHTML = ""; const summary = $("result_summary"); if (summary) { summary.innerHTML = ""; summary.hidden = true; } page.last = { prims: [], series: [] }; return; }
    const { series, warns } = cfg.computeSeries(page);
    const info = [];
    const out = cfg.draw(page, series, warns, info);
    page.last = { prims: out.prims, series, box: out.box };
    const svg = $("plot");
    svg.setAttribute("viewBox", `0 0 ${out.W} ${out.H}`);
    svg.style.maxWidth = out.screenW ? out.screenW + "px" : "";
    svg.innerHTML = `<rect width="${out.W}" height="${out.H}" fill="#fff"/>` + primsMarkup(out.prims);
    for (const p of out.prims) if (p.k === "text") for (const e of layout(p.s, p.size, p.ha, p.va, p.font).errors)
      warns.push(`数式 <code>$${esc(e.tex)}$</code> を読めませんでした(${esc(e.msg)})。そのままの文字で表示しています`);
    $("warns").innerHTML = [...new Set(warns)].map(w => `<div class="w">⚠ ${w.includes("<code>") ? w : esc(w)}</div>`).join("")
      + info.map(w => `<div class="i">${esc(w)}</div>`).join("");
    $("below").innerHTML = out.html || "";
    const summary = $("result_summary");
    if (summary) { summary.innerHTML = out.summary || ""; summary.hidden = !out.summary; }
    if (out.bindBelow) out.bindBelow();
  };

  // ---------------------------------------------------------------- 右の設定欄
  page.renderPanel = () => {
    document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === page.tab));
    const { series } = cfg.computeSeries(page);
    const body = $("tab_body"), scroll = body.scrollTop;
    body.innerHTML = cfg.panels[page.tab](page, series);
    body.scrollTop = scroll;
    if (page.tab === "data") bindFiles(body);
    if (page.tab === "axis") bindAxis(body, series);
    cfg.bind(page, page.tab, body, series);
  };

  // 変わったら:図を描き直して保存する。structure = true なら設定欄も作り直す
  page.changed = structure => {
    page.renderPlot();
    if (structure) { page.renderPanel(); renderDataTable(); }
    scheduleSave();
  };

  // 読み込みの欄と、ファイルごとの ⚙(シート・飛ばす行数・取り外し)
  page.dropHTML = () => `<button type="button" id="drop" class="btn primary add-data"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>データを追加</button>${sources().length ? "" : `<p class="sub add-data-note">Excel / CSV を開き、横軸 X と縦軸 Y の範囲を表の上で囲んで追加します。ファイルをこの画面にドロップしても始められます。</p>`}`;

  // ---------------------------------------------------------------- ほかのグラフ・図で読み込んだファイルを使う
  // (手元版では、読み込んだファイルをどの画面でも使えた。その代わり)
  page.library = [];
  const fileKey = f => `${f.name}|${f.raw ? f.raw.byteLength : 0}|${f.sheet || ""}|${JSON.stringify(f.range || null)}`;
  async function loadLibrary() {
    const recs = (await store.listGraphs()).map(r => [r, "散布図"]);
    const seen = new Set(), lib = [];
    for (const [r, kind] of recs) for (const f of r.files || []) {
      const k = fileKey(f);
      if (seen.has(k)) continue;
      seen.add(k);
      lib.push({ ...f, from: `${kind}「${r.name}」` });
    }
    page.library = lib;
  }
  // 「データを追加」のウィンドウで選べるファイル:このグラフのファイル、ほかのグラフで読み込んだファイル、今開いたファイル
  page.openedBooks = [];
  const bookKey = f => `${f.workbookName || f.name}|${f.raw ? f.raw.byteLength : 0}`;
  function bookChoices() {
    const out = [], seen = new Set();
    const add = (f, from) => {
      const k = bookKey(f);
      if (!f.raw || seen.has(k)) return;
      seen.add(k);
      const item = { name: f.workbookName || f.name, workbookName: f.workbookName || f.name, excel: f.excel, raw: f.raw, sheets: f.sheets || [] };
      out.push({ key: k, label: (f.workbookName || f.name) + (from ? `(${from})` : ""), item });
    };
    page.openedBooks.forEach(f => add(f));
    page.S.files.forEach(f => add(f));
    page.library.forEach(f => add(f, f.from));
    return out;
  }
  async function openBook(file) {
    if (!/\.(xlsx|xlsm|xls|csv|txt|tsv)$/i.test(file.name)) throw new Error(`「${file.name}」は Excel / CSV ではないようです`);
    const item = { name: file.name, workbookName: file.name, excel: isExcel(file.name), raw: await file.arrayBuffer() };
    item.sheets = await sheetNames(item);
    page.openedBooks.unshift(item);
    return { key: bookKey(item), label: item.name, item };
  }
  // 軸ごとに範囲を選んで、データを追加する(edit を渡すと、そのデータの範囲を選び直す)
  page.openAddData = async ({ pick = null, edit = null } = {}) => {
    const books = bookChoices();
    const res = await openPairDialog({
      books, pick, readRows, openFile: openBook,
      initial: edit ? { bookKey: bookKey(edit), sheet: edit.sheet, pair: edit.pair } : null,
      title: edit ? "範囲を選び直す" : "データを追加", okLabel: edit ? "この範囲にする" : "追加",
    });
    if (!res) return;
    const { item, sheet, pair, rows } = res;
    let f = edit && page.S.files.includes(edit) ? edit : null;
    if (f) Object.assign(f, { workbookName: item.workbookName, excel: item.excel, raw: item.raw, sheets: item.sheets || [], sheet, pair, range: null, skip: 0, _rows: rows });
    else {
      const base = stem(item.workbookName) + (sheet && (item.sheets || []).length > 1 ? ` [${sheet}]` : "");
      let name = `${base} ${pairLabel(pair)}`, n = 2;
      while (page.S.files.some(x => x.name === name)) name = `${base} ${pairLabel(pair)} (${n++})`;
      f = { name, workbookName: item.workbookName, excel: item.excel, raw: item.raw, sheet, sheets: item.sheets || [], skip: 0, range: null, pair, _rows: rows };
      page.S.files.push(f);
    }
    f.table = buildTable(rows, f);
    if (cfg.onPairAdded) cfg.onPairAdded(page, f);
    if (!edit && cfg.onFilesAdded) cfg.onFilesAdded(page, [f.name]);
    toast(edit ? "範囲を選び直しました" : `「${f.table.columns.slice(1).join("」「")}」を追加しました`);
    page.tab = "data";
    page.changed(true);
  };
  const hasOtherSheets = f => f.excel && (f.sheets || []).some(sheet => sheet !== f.sheet);
  page.sheetPickerHTML = (f, fi) => hasOtherSheets(f)
    ? `<label class="fld2 source-sheet-picker"><span>使用するシート</span><select data-f="${fi}" data-k="sheet">${opts(f.sheets.map(s => [s, s]), f.sheet)}</select></label>`
    : "";
  page.addSheetHTML = (f, fi) => hasOtherSheets(f) ? `<div class="source-add-sheet">
    <label class="fld2"><span>別シートから追加</span><select data-f="${fi}" data-k="sheet-add-pick" aria-label="${esc(f.name)}から追加するシート">
      <option value="">シートを選ぶ</option>${opts(f.sheets.filter(s => s !== f.sheet).map(s => [s, s]), "")}
    </select></label>
    <button type="button" class="btn" data-f="${fi}" data-k="sheet-add" disabled>このシートを追加</button>
  </div>` : "";
  page.sourceReadingHTML = (f, fi) => f.range
    ? `<div class="source-reading-range"><span>使用中の範囲 <strong>${rangeLabel(f.range)}</strong></span>
        <button type="button" class="source-text-button" data-f="${fi}" data-k="unrange" title="列の名前の行を自動で探す読み方に戻す">自動読み込みに戻す</button></div>`
    : `<label class="fld2"><span>上から飛ばす行数</span><input type="number" min="0" max="100" value="${f.skip || 0}" data-f="${fi}" data-k="skip">
        <small class="sub">列名が最初の行になるように調整します。</small></label>`;

  function bindFiles(body) {
    const drop = $("drop");
    if (drop) drop.onclick = () => page.openAddData();
    body.querySelectorAll("[data-k=pair-edit]").forEach(n => n.addEventListener("click", e => page.openAddData({ edit: page.S.files[+e.currentTarget.dataset.f] })));
    body.querySelectorAll("[data-k=sheet-add-pick]").forEach(pick => pick.addEventListener("change", () => {
      body.querySelector(`[data-k="sheet-add"][data-f="${pick.dataset.f}"]`).disabled = !pick.value;
    }));
    body.querySelectorAll("[data-k=sheet-add]").forEach(button => button.addEventListener("click", async () => {
      const originalState = page.S, f = originalState.files[+button.dataset.f];
      const sheet = body.querySelector(`[data-k="sheet-add-pick"][data-f="${button.dataset.f}"]`).value;
      if (!sheet || !f) return;
      button.disabled = true;
      try {
        const rows = await readRows(f, sheet);
        if (page.S !== originalState || !page.S.files.includes(f)) return;
        const added = createSheetSource(f, sheet, rows, page.S.files.map(item => item.name));
        page.S.files.push(added);
        page.fileExpanded?.add(added.name);
        if (cfg.onFilesAdded) cfg.onFilesAdded(page, [added.name]);
        toast(`「${sheet}」を別のデータとして追加しました`);
        page.changed(true);
        [...body.querySelectorAll(".file-card")].find(card => card.dataset.name === added.name)
          ?.querySelector("summary")?.focus();
      } catch (err) { dialog("シートを追加できませんでした", `<p>${esc(err.message || err)}</p>`); }
      finally { button.disabled = false; }
    }));
    body.querySelectorAll("[data-k=sheet], [data-k=skip]").forEach(n => n.addEventListener("change", async e => {
      const t = e.target, f = page.S.files[+t.dataset.f];
      try {
        if (t.dataset.k === "sheet") {          // シートを変えたら、選んだ範囲はやめて、列の名前の行も探し直す
          f.sheet = t.value; f._rows = null; f.range = null; sel = null;
          const rows = await rowsOf(f);
          f.skip = guessSkip(rows);
          f.table = buildTable(rows, f);
        } else {
          f.skip = Math.max(0, Math.min(100, Math.round(+t.value || 0)));
          f.table = buildTable(await rowsOf(f), f);
        }
      } catch (err) { dialog("読み込めませんでした", `<p>${esc(err.message || err)}</p>`); }
      page.changed(true);
    }));
    body.querySelectorAll("[data-k=unrange]").forEach(n => n.addEventListener("click", async e => {
      const f = page.S.files[+e.target.dataset.f], rows = await rowsOf(f);
      f.range = null; f.skip = guessSkip(rows); f.table = buildTable(rows, f); sel = null;
      toast("列の名前の行を自動で探す読み方に戻しました");
      page.changed(true);
    }));
    body.querySelectorAll("[data-k=range-add]").forEach(n => n.addEventListener("click", e => showRaw(page.S.files[+e.currentTarget.dataset.f], true)));
    body.querySelectorAll("[data-k=showraw]").forEach(n => n.addEventListener("click", e => showRaw(page.S.files[+e.currentTarget.dataset.f])));
    body.querySelectorAll("[data-k=remove]").forEach(n => n.addEventListener("click", e => {
      const f = page.S.files[+e.target.dataset.f];
      page.S.files = page.S.files.filter(x => x !== f);
      if (page.S.st.sel) delete page.S.st.sel[f.name];
      toast(`「${f.name}」を外しました`);
      page.changed(true);
    }));
  }

  // ---------------------------------------------------------------- 軸・目盛りの設定欄
  page.axisHTML = series => {
    const st = page.S.st;
    let h = "";
    for (const [a, name] of [["x", "横軸"], ["y", "縦軸"]]) {
      const o = st.axes[a], vals = axisValues(series, a);
      const range = dataRange(vals, o.log);
      if (!o.auto && (o.min == null || o.max == null)) [o.min, o.max] = range;
      h += `<section class="card axis-settings"><h4>${name}（${a.toUpperCase()}）</h4>
        <label class="ck axis-log"><input type="checkbox" aria-label="${name}を対数目盛りにする" data-a="${a}" data-k="log" ${o.log ? "checked" : ""}>対数目盛り（10倍ずつ）</label>
        <label class="fld2"><select aria-label="${name}の範囲の決め方" data-a="${a}" data-k="auto">${opts([["auto", "データに合わせる（自動）"], ["manual", "最小・最大を指定する"]], o.auto ? "auto" : "manual")}</select></label>
        <div class="grid2"><label class="fld2"><span>最小値</span><input aria-label="${name}の最小値" type="number" step="any" data-a="${a}" data-k="min" value="${numVal(o.auto ? range[0] : o.min)}" ${o.auto ? "disabled" : ""}></label>
        <label class="fld2"><span>最大値</span><input aria-label="${name}の最大値" type="number" step="any" data-a="${a}" data-k="max" value="${numVal(o.auto ? range[1] : o.max)}" ${o.auto ? "disabled" : ""}></label></div>`;
      if (!o.auto) h += `<button class="btn" data-a="${a}" data-k="fitdata" title="最小・最大を、今のデータが全部入る範囲にします">現在のデータから範囲を入れる</button>`;
      if (o.log && vals.some(v => v <= 0)) h += `<div class="warn">0 以下の値は対数目盛りでは表示されません</div>`;
      h += `<details class="gear axis-format"><summary>目盛りの設定</summary><div>
        <div class="grid2" style="grid-template-columns:3fr 2fr;margin-top:8px"><label class="fld2"><span>目盛りの数字</span>
        <select data-a="${a}" data-k="fmt">${opts([["auto", "自動"], ["dec", "小数点以下の桁数"], ["sig", "有効数字の桁数"]], o.fmt)}</select></label>
        <label class="fld2"><span>桁数</span><input type="number" min="${o.fmt === "dec" ? 0 : 1}" max="10" value="${o.digits}" data-a="${a}" data-k="digits" ${o.fmt === "auto" ? "disabled" : ""}></label></div>`;
      if (o.log && o.fmt !== "auto") h += `<div class="sub">対数目盛りでは 10ⁿ の形で表示するので、桁数の指定は使いません</div>`;
      h += `</div></details></section>`;
    }
    return h + `<label class="ck"><input type="checkbox" id="p_grid" ${st.grid ? "checked" : ""}>グリッドを表示</label>
      <label class="ck"><input type="checkbox" id="p_sci" ${st.sci ? "checked" : ""}>目盛りを指数表記にする（× 10ⁿ）</label>`;
  };
  function bindAxis(body, series) {
    const st = page.S.st, on = (sel, ev, fn) => body.querySelectorAll(sel).forEach(n => n.addEventListener(ev, fn));
    on("#p_grid", "change", e => { st.grid = e.target.checked; page.changed(); });
    on("#p_sci", "change", e => { st.sci = e.target.checked; page.changed(); });
    on("[data-a]", "change", e => {
      const t = e.target, o = st.axes[t.dataset.a], k = t.dataset.k;
      if (k === "log") { o.log = t.checked; o.min = o.max = null; page.changed(true); }
      else if (k === "auto") { o.auto = t.value === "auto"; page.changed(true); }
      else if (k === "fmt") { o.fmt = t.value; o.digits = t.value === "dec" ? 1 : 2; page.changed(true); }
      else if (k === "digits") { const v = Math.round(+t.value); if (v >= 0 && v <= 10) { o.digits = v; page.changed(); } }
    });
    on("[data-k=min], [data-k=max]", "input", e => {
      const t = e.target, v = num(t.value);
      if (v != null) { st.axes[t.dataset.a][t.dataset.k] = v; page.changed(); }
    });
    on("[data-k=fitdata]", "click", e => {
      const a = e.target.dataset.a, o = st.axes[a];
      [o.min, o.max] = dataRange(axisValues(series, a), o.log);
      page.changed(true);
    });
  }

  // ---------------------------------------------------------------- データの表(直しても元のファイルは変わらない)
  // 「グラフに使う表」と「元のファイル(範囲を選ぶ)」の 2 つの見方がある
  page.dataMode = "table";
  function renderDataTable() {
    const src = sources();
    $("data_box").hidden = !src.length;
    $("data_sum").textContent = `(${src.length})`;
    if (page.dataTab >= src.length) page.dataTab = 0;
    $("data_tabs").innerHTML = src.map((f, i) => `<button data-i="${i}" class="${i === page.dataTab ? "on" : ""}">${esc(f.name)}</button>`).join("")
      + `<span class="sp"></span><div class="seg mode"><button data-mode="table" class="${page.dataMode === "table" ? "on" : ""}">グラフに使う表</button>`
      + `<button data-mode="raw" class="${page.dataMode === "raw" ? "on" : ""}" title="元のファイルをそのまま見て、グラフに使う範囲をマウスで選べます">元のファイル</button></div>`;
    $("data_tabs").querySelectorAll("[data-i]").forEach(b => b.onclick = () => { page.dataTab = +b.dataset.i; sel = null; addingRange = false; renderDataTable(); });
    $("data_tabs").querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { page.dataMode = b.dataset.mode; addingRange = false; renderDataTable(); });
    const f = src[page.dataTab];
    if (!f) { $("data_table").innerHTML = ""; return; }
    if (page.dataMode === "raw") return renderRaw(f);
    const t = f.table;
    const MAX = 2000;   // 多すぎると重くなるので、表に出すのは 2000 行まで
    let h = `<div class="sub" style="margin-bottom:6px">${t.rows.length} 行 × ${t.columns.length} 列${f.range ? `(元のファイルの ${rangeLabel(f.range)} から)` : ""}。数字をクリックすると直せます。</div>
      <div class="scroll"><table class="tbl"><tr><th></th>${t.columns.map(c => `<th>${esc(c)}</th>`).join("")}<th></th></tr>`;
    t.rows.slice(0, MAX).forEach((r, i) => {
      h += `<tr><td class="rn">${i + 1}</td>` + r.map((v, j) => `<td contenteditable="plaintext-only" data-r="${i}" data-c="${j}" class="${t.numeric[j] ? "" : "txt"}">${v == null ? "" : esc(v)}</td>`).join("")
        + `<td><button class="del" data-del="${i}" title="この行を消す">×</button></td></tr>`;
    });
    h += `</table></div>` + (t.rows.length > MAX ? `<div class="sub">(${MAX} 行目までを表示しています)</div>` : "")
      + `<button class="btn" id="add_row" style="margin-top:8px">＋ 行を足す</button>`;
    $("data_table").innerHTML = h;
    $("data_table").querySelectorAll("td[contenteditable]").forEach(td => {
      td.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); td.blur(); } });
      td.addEventListener("blur", () => {
        const i = +td.dataset.r, j = +td.dataset.c, txt = td.textContent.trim();
        let v = txt === "" ? null : txt;
        if (t.numeric[j] && v != null) {       // 全角の数字やカンマつきも数値に直して、直した値を表に出す
          const n = toNumber(v), ok = Number.isFinite(n);
          td.classList.toggle("bad", !ok);
          td.title = ok ? "" : "数値として読めません(グラフには使いません)";
          if (ok) td.textContent = String(n);
          v = ok ? n : null;
        }
        if (t.rows[i][j] === v) return;
        t.rows[i][j] = v;
        page.changed(false);
        page.renderPanel();
      });
    });
    $("data_table").querySelectorAll("[data-del]").forEach(b => b.onclick = () => { t.rows.splice(+b.dataset.del, 1); page.changed(true); });
    $("add_row").onclick = () => { t.rows.push(t.columns.map(() => null)); renderDataTable(); };
  }

  // ---------------------------------------------------------------- 元のファイルを Excel のように見て、範囲を選ぶ
  let sel = null;          // 選んでいる範囲 { r0, c0, r1, c1, header, rows?, cols? }
  let addingRange = false; // 元のデータを残して、別の範囲を追加する
  let addSelection = false; // キーを押さずに離れた列・行を選ぶ
  let drag = null;         // ドラッグを始めた所 { ar, ac }
  addEventListener("mouseup", () => { drag = null; });
  addEventListener("blur", () => { drag = null; });
  async function showRaw(f, asNew = false) {
    if (!f) return;
    addingRange = asNew; addSelection = false;
    page.dataTab = sources().indexOf(f); page.dataMode = "raw"; sel = !asNew && f.range ? clone(f.range) : null;
    $("data_box").open = true;
    await renderDataTable();
    if (sources()[page.dataTab] !== f || page.dataMode !== "raw") return;
    $("data_box").scrollIntoView({ block: "start" });
    $("raw_address")?.focus({ preventScroll: true });
  }
  const norm = q => ({ r0: Math.min(q.ar, q.br), r1: Math.max(q.ar, q.br), c0: Math.min(q.ac, q.bc), c1: Math.max(q.ac, q.bc) });

  async function renderRaw(f) {
    if (!addingRange && !sel && f.range) sel = clone(f.range);
    const rows = await rowsOf(f);
    const MAXR = 2000, nr = Math.min(rows.length, MAXR);
    const nc = Math.max(1, ...rows.slice(0, nr).map(r => (r || []).length));
    const cell = v => v == null ? "" : esc(v);
    // 今グラフに使っている横軸・縦軸の列に、見出しで X / Y の印をつける
    const axisNow = cfg.rawAxis && !addingRange && !f.pair ? cfg.rawAxis(page, f) : null, mark = {};
    if (axisNow) for (const { c, name } of sheetColumns(rows, f)) {
      if (name === axisNow.x) mark[c] = "X";
      else if (axisNow.ys.includes(name)) mark[c] = "Y";
    }
    let h = `<div class="rawbar" id="rawbar"></div>
      <div class="scroll raw"><table class="tbl rawgrid" id="rawgrid" role="grid" tabindex="0" aria-label="元のシート。矢印キーで移動、Shiftで範囲選択"><tr><th class="corner"><button type="button" class="raw-all" aria-label="シート全体を選択">◢</button></th>${Array.from({ length: nc }, (_, c) => `<th class="ch" scope="col"><button type="button" class="raw-header" data-col="${c}" aria-label="列 ${colLetter(c)}${mark[c] ? (mark[c] === "X" ? "(横軸)" : "(縦軸)") : ""}">${colLetter(c)}${mark[c] ? ` <span class="axis-mark">${mark[c]}</span>` : ""}</button></th>`).join("")}</tr>`;
    for (let r = 0; r < nr; r++) {
      const row = rows[r] || [];
      h += `<tr><th class="rn" scope="row"><button type="button" class="raw-header" data-row="${r}" aria-label="行 ${r + 1}">${r + 1}</button></th>` + Array.from({ length: nc }, (_, c) => `<td role="gridcell" id="raw-cell-${r}-${c}" data-r="${r}" data-c="${c}">${cell(row[c])}</td>`).join("") + `</tr>`;
    }
    h += `</table></div>` + (rows.length > MAXR ? `<div class="sub">(${MAXR} 行目までを表示しています)</div>` : "");
    $("data_table").innerHTML = h;
    const grid = $("rawgrid");
    let anchor = { r: Math.min(sel?.r0 || 0, nr - 1), c: Math.min(sel?.c0 || 0, nc - 1), kind: "cell" };
    let cursor = { ...anchor }, base = null;
    const allRows = Math.max(0, rows.length - 1);
    const areaBetween = (a, b) => a.kind === "cols" ? {r0:0, r1:allRows, c0:Math.min(a.c,b.c), c1:Math.max(a.c,b.c)}
      : a.kind === "rows" ? {r0:Math.min(a.r,b.r), r1:Math.max(a.r,b.r), c0:0, c1:nc-1}
      : norm({ ar:a.r, ac:a.c, br:b.r, bc:b.c });
    const focusCell = () => {
      grid.focus({preventScroll:true});
      grid.querySelector(`[data-r="${cursor.r}"][data-c="${cursor.c}"]`)?.scrollIntoView({block:"nearest", inline:"nearest"});
    };

    // 色をつける:使っている範囲(緑の枠)と、選んでいる範囲(青)
    const paint = () => {
      const used = f.pair ? { areas: [f.pair.x, f.pair.y] } : f.range || null;
      grid.querySelectorAll("td[data-r]").forEach(td => {
        const r = +td.dataset.r, c = +td.dataset.c;
        td.classList.toggle("sel", containsCell(sel, r, c));
        td.setAttribute("aria-selected", String(containsCell(sel, r, c)));
        td.classList.toggle("active-cell", !!sel && r === cursor.r && c === cursor.c);
        td.classList.toggle("used", containsCell(used, r, c));
        td.classList.toggle("head", !!used?.header && r === used.r0 && containsCell(used, r, c));
      });
      grid.querySelectorAll(".raw-header").forEach(button => {
        const axis = button.dataset.col != null ? "cols" : "rows";
        const index = +(button.dataset.col ?? button.dataset.row);
        button.setAttribute("aria-pressed", String(!!sel?.[axis]?.includes(index)));
      });
      if (nr) grid.setAttribute("aria-activedescendant", `raw-cell-${cursor.r}-${cursor.c}`);
      bar();
    };
    const bar = () => {
      const n = sel ? `<b>${rangeLabel(sel)}</b>(${sel.rows?.length ?? sel.r1 - sel.r0 + 1} 行 × ${sel.cols?.length ?? sel.c1 - sel.c0 + 1} 列)` : "まだ選んでいません";
      $("rawbar").innerHTML = `${addingRange ? `<p><b>${esc(f.sheet || f.name)}の別範囲を追加</b> — 今のグラフを残して重ねます。</p>` : ""}<div class="sub">ドラッグで範囲選択。⌘ / Ctrl を押しながら別の範囲を追加、Shift で選択を拡張できます。矢印キーで移動、⌘ / Ctrl＋C でコピー。
          ${f.range ? `今使っている範囲は <span class="usedmark">${rangeLabel(f.range)}</span> です。` : "今は、列の名前の行を自動で探して読んでいます。"}</div>
        <div class="row" style="margin-top:6px"><label>セル範囲 <input id="raw_address" type="text" aria-label="セル範囲" placeholder="例: A1:A10, C1:C10" value="${sel ? esc(sel.areas ? rangeLabel(sel) : `${colLetter(sel.c0)}${sel.r0 + 1}:${colLetter(sel.c1)}${sel.r1 + 1}`) : ""}"></label>
          <button class="btn" id="raw_select">範囲を選択</button><span id="raw_address_error" role="status"></span></div>
        <div class="row" style="margin-top:6px"><label class="ck"><input type="checkbox" id="raw_multi" ${addSelection ? "checked" : ""}>追加選択（キー不要）</label>選んだ範囲:${n}${sel?.areas?.length > 1 ? `<span class="sub">選んでいないセルは空欄として扱います</span>` : ""}
          <label class="ck" style="margin-left:8px"><input type="checkbox" id="raw_head" ${!sel || sel.header !== false ? "checked" : ""}>選んだ最初の行を列の名前にする</label></div>
        ${axisNow ? `<div class="row raw-axis" style="margin-top:6px"><span>グラフの軸:横軸 X <b>${axisNow.x ? esc(axisNow.x) : "未選択"}</b> ・ 縦軸 Y <b>${axisNow.ys.length ? axisNow.ys.map(esc).join("、") : "未選択"}</b></span>
          <button class="btn" id="raw_x" ${sel ? "" : "disabled"} title="選んだ列(1 列)を横軸にします">選んだ列を横軸 X にする</button>
          <button class="btn" id="raw_y" ${sel ? "" : "disabled"} title="選んだ列を縦軸にします。⌘ / Ctrl を押しながら選ぶと、いくつも選べます">選んだ列を縦軸 Y にする</button></div>` : ""}
        <div class="row" style="margin-top:6px">
          <button class="btn" id="raw_copy" ${sel ? "" : "disabled"}>選択範囲をコピー</button>
          ${!addingRange ? `<button class="btn primary" id="raw_use" ${sel ? "" : "disabled"}>この範囲をグラフに使う</button>` : ""}
          <button class="btn${addingRange ? " primary" : ""}" id="raw_add" ${sel ? "" : "disabled"} title="1 つのシートに表がいくつも並んでいるときに。別のデータとして重ねて描けます">この範囲を別のデータとして追加</button>
          ${addingRange ? `<button class="btn" id="raw_cancel">追加をやめる</button>` : ""}
          ${f.range && !addingRange ? `<button class="btn" id="raw_auto">自動に戻す</button>` : ""}</div>`;
      $("raw_multi").onchange = e => { addSelection = e.target.checked; };
      $("raw_head").onchange = e => setHeader(f, e.target.checked);
      const selectAddress = () => {
        try {
          const q = parseCellRanges($("raw_address").value, rows);
          sel = { ...q, header: $("raw_head").checked };
          anchor = {r:sel.r0,c:sel.c0,kind:"cell"}; cursor = {...anchor}; base = null;
          paint();
          $("raw_address").focus();
        } catch (err) { $("raw_address_error").textContent = err.message; }
      };
      $("raw_select").onclick = selectAddress;
      $("raw_address").onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); selectAddress(); } };
      $("raw_copy").onclick = copySelection;
      if ($("raw_x")) $("raw_x").onclick = () => pickAxis(f, "x");
      if ($("raw_y")) $("raw_y").onclick = () => pickAxis(f, "y");
      if ($("raw_use")) $("raw_use").onclick = () => useRange(f, false);
      if ($("raw_cancel")) $("raw_cancel").onclick = () => showRaw(f);
      $("raw_add").onclick = () => useRange(f, true);
      if ($("raw_auto")) $("raw_auto").onclick = async () => {
        f.range = null; f.skip = guessSkip(rows); f.table = buildTable(rows, f); sel = null;
        toast("列の名前の行を自動で探す読み方に戻しました"); page.changed(true);
      };
    };

    async function copySelection() {
      if (!sel) return;
      try { await navigator.clipboard.writeText(selectionTSV(rows, sel)); toast("選択範囲をコピーしました。Excelにも貼り付けられます"); }
      catch { toast("コピーできませんでした。シート上で ⌘ / Ctrl＋C をお試しください"); }
    }
    const at = el => {
      const cell = el.closest("td[data-r]");
      if (cell) return {r:+cell.dataset.r,c:+cell.dataset.c,kind:"cell"};
      const button = el.closest(".raw-header");
      if (!button) return null;
      return button.dataset.col != null ? {r:0,c:+button.dataset.col,kind:"cols"} : {r:+button.dataset.row,c:0,kind:"rows"};
    };
    const begin = (p, e) => {
      const header = $("raw_head").checked;
      if (!(e.shiftKey && sel && anchor.kind === p.kind)) {
        anchor = {...p}; base = (e.metaKey || e.ctrlKey || addSelection) ? sel : null;
      }
      cursor = {...p};
      sel = selectArea(base, areaBetween(anchor, cursor), !!base); sel.header = header;
      paint();
    };
    const selectAll = () => {
      anchor = {r:0,c:0,kind:"cell"}; cursor = {...anchor}; base = null;
      sel = selectArea(sel, {r0:0,r1:allRows,c0:0,c1:nc-1}); paint(); focusCell();
    };
    grid.addEventListener("click", e => {
      if (e.target.closest(".raw-all")) { selectAll(); return; }
      // キーボードやタッチ補助機能が発生させるクリック。
      if (e.detail === 0) { const p = at(e.target); if (p) { begin(p, e); focusCell(); } }
    });
    grid.addEventListener("mousedown", e => {
      if (e.button !== 0) return;
      const p = at(e.target); if (!p) return;
      e.preventDefault(); begin(p, e); drag = {grid}; grid.focus({preventScroll:true});
    });
    grid.addEventListener("mouseover", e => {
      if (drag?.grid !== grid) return;
      const p = at(e.target); if (!p || p.kind !== anchor.kind) return;
      cursor = {...p};
      sel = {...selectArea(base, areaBetween(anchor, cursor), !!base), header:sel.header}; paint();
    });
    grid.addEventListener("keydown", e => {
      if (e.isComposing || e.target.closest("button")) return;
      const command = e.metaKey || e.ctrlKey;
      if (command && e.key.toLowerCase() === "a") { e.preventDefault(); selectAll(); return; }
      if (command && e.key.toLowerCase() === "c") return; // 標準のcopyイベントを使う。
      if (e.key === "Escape") { e.preventDefault(); addSelection = false; begin({...cursor,kind:"cell"}, {}); $("raw_copy").focus(); return; }
      const moves = {ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0],Enter:[e.shiftKey?-1:1,0],Tab:[0,e.shiftKey?-1:1]};
      let delta = moves[e.key];
      if (!delta && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      const p = {r:cursor.r,c:cursor.c,kind:"cell"};
      if (e.key === "Tab") {
        const next = p.r * nc + p.c + delta[1];
        if (next < 0 || next >= nr * nc) { $("raw_copy").focus(); return; }
        p.r = Math.floor(next / nc); p.c = next % nc;
      }
      else if (e.key === "Home") { p.c = 0; if (command) p.r = 0; }
      else if (e.key === "End") { p.c = nc-1; if (command) p.r = nr-1; }
      else { p.r = Math.max(0, Math.min(nr-1, p.r + delta[0])); p.c = Math.max(0, Math.min(nc-1, p.c + delta[1])); }
      if (!e.shiftKey || e.key === "Enter" || e.key === "Tab") { anchor = {...p}; base = null; }
      cursor = p;
      sel = {...selectArea(base, areaBetween(anchor, cursor), !!base),header:sel?.header !== false};
      paint(); focusCell();
    });
    grid.addEventListener("copy", e => {
      if (!sel || !e.clipboardData) return;
      e.preventDefault(); e.clipboardData.setData("text/plain", selectionTSV(rows, sel));
      toast("選択範囲をコピーしました");
    });
    paint();
  }

  // 「選んだ最初の行を列の名前にする」を切りかえたら、今使っている範囲にもすぐ反映する。
  // 列の名前が変わっても、横軸・縦軸は同じシートの列のままにする
  async function setHeader(f, header) {
    if (sel) sel.header = header;
    if (addingRange || f.pair) return;  // 別範囲の追加中と、軸ごとに選んだデータは、選んでいる範囲だけに効かせる
    const originalState = page.S;
    const rows = await rowsOf(f);
    if (page.S !== originalState || !page.S.files.includes(f)) return;
    const before = sheetColumns(rows, f), now = cfg.rawAxis?.(page, f);
    const colOf = name => before.find(k => k.name === name)?.c;
    const axis = now && { x: colOf(now.x), ys: now.ys.map(colOf) };
    if (f.range) f.range = { ...f.range, header };
    else {                        // 自動の読み方のときは、今読んでいる行と列を範囲にする
      const nc = Math.max(1, ...rows.map(r => (r || []).length));
      f.range = { r0: Math.min(f.skip || 0, Math.max(0, rows.length - 1)), r1: Math.max(0, rows.length - 1), c0: 0, c1: nc - 1, header };
    }
    f.table = buildTable(rows, f);
    if (axis) {
      const after = sheetColumns(rows, f), nameOf = c => after.find(k => k.c === c)?.name;
      const x = nameOf(axis.x), ys = axis.ys.map(nameOf).filter(Boolean);
      if (x) cfg.onAxisPick(page, f, { x, ys: ys.filter(y => y !== x) });
    }
    toast(header ? "選んだ最初の行を列の名前にしました" : "最初の行もデータとして使います(列の名前は「列A」のようになります)");
    page.changed(true);
  }

  // 元のファイルで選んだ列を、横軸・縦軸にする。今の表にない列なら、使う範囲を広げて足す
  async function pickAxis(f, role) {
    if (!sel || !cfg.rawAxis) return;
    const originalState = page.S;
    const rows = await rowsOf(f);
    if (page.S !== originalState || !page.S.files.includes(f)) return;
    const chosen = selectionAxis(sel, "cols");
    let map = sheetColumns(rows, f);
    if (chosen.some(c => !map.some(k => k.c === c))) {
      f.range = axisPickRange(rows, f, chosen, selectionAxis(sel, "rows"));
      f.table = buildTable(rows, f);
      map = sheetColumns(rows, f);
    }
    const t = f.table, isNum = name => t.numeric[t.columns.indexOf(name)];
    const names = chosen.map(c => map.find(k => k.c === c)?.name).filter(Boolean);
    const nums = names.filter(isNum);
    const now = cfg.rawAxis(page, f);
    const done = msg => { toast(msg); page.changed(true); };
    if (!nums.length) return done(`選んだ列(${chosen.map(colLetter).join("、")})に数値が見つかりません。列の名前の行と数値が入った列を選んでください`);
    if (role === "x") {
      cfg.onAxisPick(page, f, { x: nums[0], ys: now.ys.filter(y => y !== nums[0] && isNum(y)) });
      return done(`横軸を「${nums[0]}」にしました${nums.length > 1 ? "(いくつか選んだときは左の 1 列だけを使います)" : ""}`);
    }
    if (!now.x || !isNum(now.x)) return done("先に横軸 X にする列を選んでください");
    const ys = nums.filter(y => y !== now.x);
    if (!ys.length) return done(`「${now.x}」は横軸に使っています。縦軸にはほかの列を選んでください`);
    cfg.onAxisPick(page, f, { x: now.x, ys });
    done(`縦軸を「${ys.join("」「")}」にしました`);
  }

  // 選んだ範囲を使う(asNew = true なら、同じファイルの別のデータとして足す)
  async function useRange(f, asNew) {
    if (!sel) return;
    const range = { r0: sel.r0, c0: sel.c0, r1: sel.r1, c1: sel.c1, header: sel.header !== false,
      ...(sel.rows ? { rows: [...sel.rows] } : {}), ...(sel.cols ? { cols: [...sel.cols] } : {}),
      ...(sel.areas ? {areas: clone(sel.areas)} : {}) };
    const originalState = page.S;
    const rows = await rowsOf(f);
    if (page.S !== originalState || !page.S.files.includes(f)) return;
    let target = f;
    if (asNew) {
      target = createRangeSource(f, rows, range, page.S.files.map(item => item.name));
      page.S.files.push(target);
      page.dataTab = page.S.files.length - 1;
    }
    target.range = range; delete target.pair;
    target.table = buildTable(rows, target);
    const t = target.table;
    if (!t.numeric.some(Boolean)) toast("選んだ範囲に数値の列が見つかりません。範囲や「選んだ最初の行を列の名前にする」を見直してください");
    else toast(asNew ? `「${target.name}」として追加しました` : `${rangeLabel(range)} をグラフに使います`);
    if (cfg.onFilesAdded && asNew) cfg.onFilesAdded(page, [target.name]);
    sel = clone(range); addingRange = false;
    page.changed(true);
  }

  // ---------------------------------------------------------------- ファイルを読み込む
  async function addFiles(list) {
    let first = null;
    for (const file of list) {
      try { const b = await openBook(file); first ||= b; }
      catch (e) {
        console.error(e);
        dialog("読み込めませんでした", `<p>「${esc(file.name)}」を読み込めませんでした。</p><p><small>${esc(e.message || e)}</small></p>`);
      }
    }
    if (first) await page.openAddData({ pick: first.key });
  }

  // ---------------------------------------------------------------- 一覧・開く・保存
  let chain = Promise.resolve();
  function queue(fn) {
    const p = chain.then(fn);
    chain = p.catch(e => { console.error(e); setStatus(`⚠ 保存できませんでした`, true, String(e.message || e)); });
    return p;
  }
  const currentName = page.currentName = () => $("d_name").value.trim() || page.S.defaultName || `${cfg.prefix}1`;

  async function refreshList() {
    const list = await cfg.store.list();
    const sel = $("d_pick");
    sel.innerHTML = `<option value="__new__">＋ 新しい${cfg.noun}</option>` +
      list.map(r => `<option value="${esc(r.id)}">${esc(r.name)}(${mdhm(new Date(r.updated))})</option>`).join("");
    sel.value = page.S.id && list.some(r => r.id === page.S.id) ? page.S.id : "__new__";
    $("d_delete").disabled = !page.S.id;
    loadLibrary().catch(e => console.error(e));
    // 名前を決めていない新しいものには、plot1、plot2 … のうち空いている番号の名前をつける(手元版と同じ)
    if (!page.S.id && !page.S.defaultName) page.S.defaultName = nextName(cfg.prefix, list.map(r => r.name));
    $("d_name").placeholder = page.S.id ? "" : `${page.S.defaultName}(データや曲線を追加すると自動で保存)`;
  }

  let saveTimer = null, nameTimer = null;
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(() => queue(doSave), 400); }
  function flushSave() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; return queue(doSave); } return chain; }

  async function doSave() {
    saveTimer = null;
    const S = page.S;
    if (!hasContent() && !S.id) return;          // まだ何も読み込んでいない新しいものは保存しない
    let name = currentName();
    if (sigOf(name) === S.sig) return;
    let rec = S.id ? await cfg.store.get(S.id) : null;
    if (rec && S.seen && rec.updated !== S.seen) {
      name = `${name}-copy`; rec = null;
      toast(`同じ${cfg.noun}が別の画面で変更されていたため、こちらは名前に -copy をつけた別の${cfg.noun}として保存しました`);
    }
    const now = store.nowISO(), created = !rec;
    if (!rec) rec = { id: store.newId(), created: now };
    const renamed = rec.name !== name;
    Object.assign(rec, { name, updated: now, state: clone(S.st),
      files: S.files.map(f => ({ name: f.name, workbookName: f.workbookName || f.name, excel: f.excel, raw: f.raw, sheet: f.sheet, skip: f.skip, range: f.range || null, ...(f.pair ? { pair: clone(f.pair) } : {}), sheets: f.sheets || [], table: clone(f.table) })) });
    await cfg.store.put(rec);
    S.id = rec.id; S.seen = now; S.sig = sigOf(name);
    if (document.activeElement !== $("d_name") && $("d_name").value.trim() !== name) $("d_name").value = name;
    setStatus(`✓ 保存済み ${hm(new Date())}`, false, "自動で保存しました");
    store.notify({ type: "saved", kind: cfg.kind, id: rec.id });
    if (created) await store.setSetting(cfg.lastKey, rec.id);
    if (created || renamed) await refreshList();
  }

  function loadState(rec) {
    sel = null; drag = null; addSelection = false; addingRange = false;
    const st = rec ? { ...cfg.defaultState(), ...clone(rec.state) } : cfg.defaultState();
    st.axes = { x: { ...defaultAxis(), ...(st.axes || {}).x }, y: { ...defaultAxis(), ...(st.axes || {}).y } };
    if (cfg.fixState) cfg.fixState(st);
    page.S = { id: rec ? rec.id : null, seen: rec ? rec.updated : null, sig: null, defaultName: null,
               files: rec ? rec.files.map(f => ({ ...f, table: clone(f.table) })) : [], st };
    $("d_name").value = rec ? rec.name : "";
    setStatus(rec ? `✓ 保存済み` : "", false, rec ? `${mdhm(new Date(rec.updated))} に保存した${cfg.noun}` : "");
    page.renderPlot(); page.renderPanel(); renderDataTable();
    // 開いた直後の値で印をつける(自動で補った設定だけで保存し直さないように)
    if (rec) page.S.sig = sigOf(rec.name);
  }

  async function openRec(id) {
    await flushSave();
    const rec = await cfg.store.get(id);
    if (!rec) { toast(`その${cfg.noun}が見つかりませんでした`); await refreshList(); return; }
    loadState(rec);
    await store.setSetting(cfg.lastKey, rec.id);
    await refreshList();
  }
  async function newRec() {
    await flushSave();
    loadState(null);
    await store.setSetting(cfg.lastKey, null);
    await refreshList();
  }
  async function duplicateCurrent() {
    if (page.copying || (!hasContent() && !page.S.id)) return;
    const sourceState = page.S;
    page.copying = true;
    $("f_dup").disabled = true;
    clearTimeout(nameTimer); clearTimeout(saveTimer); saveTimer = null;
    try {
      await queue(async () => {
        // 自動保存の待ち時間内の編集・名前も、複製する前に確定する。
        if (page.S !== sourceState) return;
        await doSave();
        const src = sourceState.id ? await cfg.store.get(sourceState.id) : null;
        if (!src) throw new Error("複製するグラフが見つかりませんでした");
        const rec = duplicateGraphRecord(src, {
          id: store.newId(), now: store.nowISO(), names: (await cfg.store.list()).map(r => r.name),
        });
        await cfg.store.put(rec);
        store.notify({ type: "saved", kind: cfg.kind, id: rec.id });
        if (page.S === sourceState) {
          loadState(rec);
          await store.setSetting(cfg.lastKey, rec.id);
          toast(`「${rec.name}」として複製しました。今はこちらを開いています`);
        } else toast(`「${rec.name}」として複製しました`);
        await refreshList();
      });
    } catch (e) {
      await dialog("複製できませんでした", `<p>${esc(e.message || e)}</p><p>元のグラフはそのまま残っています。</p>`);
    } finally {
      page.copying = false;
      $("f_dup").disabled = !hasContent() && !page.S.id;
    }
  }
  async function deleteCurrent() {
    if (!page.S.id) return;
    const name = currentName();
    const ok = await dialog(`${cfg.noun}を削除`, `<p>「${esc(name)}」を削除します。読み込んだデータのコピーも消えます(元のファイルは消えません)。<b>元に戻せません。</b></p>`,
      [{ label: "やめる", value: false }, { label: "削除する", cls: "danger", value: true }]);
    if (!ok) return;
    clearTimeout(saveTimer); saveTimer = null;
    const id = page.S.id;
    await queue(async () => { await cfg.store.del(id); store.notify({ type: "deleted", kind: cfg.kind, id }); });
    loadState(null);
    await store.setSetting(cfg.lastKey, null);
    await refreshList();
    toast(`🗑 「${name}」を削除しました`);
  }

  async function doExport(fmt = null) {
    if (!hasContent()) { toast("データを読み込むか、理論曲線を追加してください"); return; }
    if (!page.last.series.length) { toast("縦軸の列を選ぶか、理論曲線の数式を確認してください"); return; }
    const busy = setTimeout(() => $("busy").classList.add("show"), 250);
    try {
      await exportWithPreview(fmt, page.last.prims, currentName(), page.last.box, "画面のグラフをそのまま書き出します。",
        () => { clearTimeout(busy); $("busy").classList.remove("show"); });
    }
    catch (e) { console.error(e); dialog("書き出せませんでした", `<p>${esc(e.message || e)}</p>`); }
    finally { clearTimeout(busy); $("busy").classList.remove("show"); }
  }

  // ---------------------------------------------------------------- はじめ
  page.start = async () => {
    document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => { page.tab = b.dataset.tab; page.renderPanel(); });
    $("empty_pick").onclick = () => $("f_data").click();
    $("f_data").onchange = e => { const fs = [...e.target.files]; e.target.value = ""; addFiles(fs); };
    // ページのどこにファイルを落としても読み込む
    let depth = 0;
    addEventListener("dragenter", e => { if ([...e.dataTransfer.types].includes("Files")) { depth++; $("drop_cover").classList.add("show"); } });
    addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; $("drop_cover").classList.remove("show"); } });
    addEventListener("dragover", e => e.preventDefault());
    addEventListener("drop", e => { e.preventDefault(); depth = 0; $("drop_cover").classList.remove("show"); if (e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]); });

    $("d_pick").onchange = e => e.target.value === "__new__" ? newRec() : openRec(e.target.value);
    $("d_name").addEventListener("input", () => { clearTimeout(nameTimer); nameTimer = setTimeout(scheduleSave, 300); });
    $("d_name").addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) e.target.blur(); });
    $("d_delete").onclick = deleteCurrent;
    $("f_new").onclick = () => newRec();
    $("f_dup").onclick = duplicateCurrent;
    $("d_export").onclick = () => doExport();
    bindMoreMenu({ beforeBackup: flushSave, onImported: refreshList });
    addEventListener("pagehide", () => flushSave());
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushSave(); });
    store.onNotify(() => refreshList());

    onTextReady(() => page.renderPlot());   // フォント・数式の準備ができたら描き直す
    loadFont();
    try { await loadLibrary(); } catch (e) { console.error(e); }
    loadState(null);
    try {
      const list = await cfg.store.list();
      const lastId = await store.getSetting(cfg.lastKey);
      const pick = list.find(r => r.id === lastId) || (lastId === null ? null : list[0]);
      if (pick) await openRec(pick.id); else await refreshList();
    } catch (e) {
      console.error(e);
      dialog("保存の機能が使えません", `<p>このブラウザでは${cfg.noun}を保存できないようです(プライベートブラウズでは使えないことがあります)。${cfg.noun}を作ることと書き出しはできます。</p><p><small>${esc(e.message || e)}</small></p>`);
    }
  };
  return page;
}
