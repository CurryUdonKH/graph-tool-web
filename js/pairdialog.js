// 「データを追加」のウィンドウ:元の表を見ながら、横軸 X と縦軸 Y の範囲をそれぞれ囲んで選ぶ。
// books = [{ key, label, item }](item は { name, workbookName, excel, raw, sheets })
// 結果は { item, sheet, pair, rows }。やめたときは null。
import { $, esc } from "./ui.js";
import { colLetter, areaLabel, pairProblem, pairTable, guessPairHeader } from "./scatter/data.js";
import { parseCellRange, containsCell } from "./scatter/range.mjs";

const MAXR = 2000;
const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
let zoom = 1;   // 表の大きさ(ウィンドウを閉じても覚えておく)

export function openPairDialog({ books, pick = null, initial = null, readRows, openFile, title = "データを追加", okLabel = "追加" }) {
  return new Promise(resolve => {
    const dlg = document.createElement("dialog");
    dlg.className = "wide pair-dlg";
    dlg.setAttribute("aria-label", title);
    dlg.innerHTML = `<h3>${esc(title)}</h3>
      <div class="pair-src">
        <label>ファイル <select id="pd_book"></select></label>
        <button type="button" class="btn" id="pd_open">ファイルを開く…</button>
        <label id="pd_sheet_wrap">シート <select id="pd_sheet"></select></label>
        <input type="file" id="pd_file" accept=".xlsx,.xls,.xlsm,.csv,.txt,.tsv" hidden>
      </div>
      <div class="pair-fields">
        <label class="pair-field" data-role="x"><span class="pair-step">1</span><span class="pair-field-name">横軸 X の範囲</span><input id="pd_x" type="text" placeholder="例: B3:B20" autocomplete="off"></label>
        <label class="pair-field" data-role="y"><span class="pair-step">2</span><span class="pair-field-name">縦軸 Y の範囲</span><input id="pd_y" type="text" placeholder="例: C3:D20" autocomplete="off"></label>
      </div>
      <p class="pair-hint" id="pd_hint"></p>
      <div class="pair-opts"><label class="ck"><input type="checkbox" id="pd_head">範囲の先頭のセルを名前にする</label><span id="pd_preview" class="sub" role="status"></span>
        <span class="pair-zoom" role="group" aria-label="表の大きさ"><button type="button" class="btn" id="pd_zout" title="表を小さく (⌘ / Ctrl + スクロール、ピンチでも)" aria-label="表を小さく">−</button><button type="button" class="btn" id="pd_zreset" title="100% に戻す"></button><button type="button" class="btn" id="pd_zin" title="表を大きく (⌘ / Ctrl + スクロール、ピンチでも)" aria-label="表を大きく">+</button></span></div>
      <div class="pair-grid-wrap" id="pd_gridwrap"></div>
      <div class="acts"><span id="pd_err" class="pair-err" role="alert"></span><button type="button" class="btn" id="pd_cancel">キャンセル</button><button type="button" class="btn primary" id="pd_ok">${esc(okLabel)}</button></div>`;
    document.body.appendChild(dlg);
    const q = id => dlg.querySelector("#" + id);

    const cache = new Map();
    let book = books.find(b => b.key === (initial?.bookKey ?? pick)) || books[0] || null;
    let sheet = initial?.sheet ?? book?.item.sheets?.[0] ?? null;
    let rows = [];
    let area = { x: initial?.pair.x || null, y: initial?.pair.y || null };
    let role = area.x && !area.y ? "y" : "x";
    let header = initial ? initial.pair.header !== false : true, headerTouched = !!initial;
    let drag = null;   // { r, c, now: {r0,r1,c0,c1} }

    const finish = value => { dlg.close(); dlg.remove(); removeEventListener("mouseup", up); resolve(value); };
    dlg.addEventListener("cancel", e => { e.preventDefault(); finish(null); });
    q("pd_cancel").onclick = () => finish(null);

    function renderBooks() {
      q("pd_book").innerHTML = books.length
        ? books.map(b => `<option value="${esc(b.key)}" ${b === book ? "selected" : ""}>${esc(b.label)}</option>`).join("")
        : `<option value="">(まだファイルがありません)</option>`;
      q("pd_book").disabled = !books.length;
      const sheets = book?.item.excel ? book.item.sheets || [] : [];
      q("pd_sheet_wrap").hidden = sheets.length < 2;
      q("pd_sheet").innerHTML = sheets.map(s => `<option ${s === sheet ? "selected" : ""}>${esc(s)}</option>`).join("");
    }
    async function loadRows() {
      if (!book) { rows = []; renderGrid(); return; }
      const k = `${book.key}\u0000${sheet ?? ""}`;
      try {
        if (!cache.has(k)) cache.set(k, await readRows(book.item, sheet));
        rows = cache.get(k);
        q("pd_err").textContent = "";
      } catch (err) { rows = []; q("pd_err").textContent = `読み込めませんでした:${err.message || err}`; }
      renderGrid();
    }
    q("pd_book").onchange = async e => {
      book = books.find(b => b.key === e.target.value); sheet = book?.item.sheets?.[0] ?? null;
      area = { x: null, y: null }; role = "x"; headerTouched = false;
      renderBooks(); await loadRows();
    };
    q("pd_sheet").onchange = async e => { sheet = e.target.value; area = { x: null, y: null }; role = "x"; headerTouched = false; await loadRows(); };
    q("pd_open").onclick = () => q("pd_file").click();
    q("pd_file").onchange = async e => {
      const file = e.target.files[0]; e.target.value = "";
      if (!file) return;
      try {
        const b = await openFile(file);
        books.push(b); book = b; sheet = b.item.sheets?.[0] ?? null;
        area = { x: null, y: null }; role = "x"; headerTouched = false;
        renderBooks(); await loadRows();
      } catch (err) { q("pd_err").textContent = err.message || String(err); }
    };

    // ---------------------------------------------------------------- 表
    function renderGrid() {
      const nr = Math.min(rows.length, MAXR);
      const nc = Math.max(1, ...rows.slice(0, nr).map(r => (r || []).length));
      if (!book) {
        q("pd_gridwrap").innerHTML = `<div class="pair-empty"><p>「ファイルを開く…」で Excel / CSV を選んでください。</p></div>`;
        update(); return;
      }
      let h = `<table class="tbl rawgrid pair-grid" id="pd_grid"><tr><th class="corner"></th>${Array.from({ length: nc }, (_, c) => `<th class="ch"><button type="button" class="raw-header" data-col="${c}" title="${colLetter(c)} 列の、値が入っている所をまとめて選ぶ">${colLetter(c)}</button></th>`).join("")}</tr>`;
      for (let r = 0; r < nr; r++) {
        const row = rows[r] || [];
        h += `<tr><th class="rn"><button type="button" class="raw-header" data-row="${r}" title="${r + 1} 行目の、値が入っている所をまとめて選ぶ">${r + 1}</button></th>`
          + Array.from({ length: nc }, (_, c) => `<td data-r="${r}" data-c="${c}">${row[c] == null ? "" : esc(row[c])}</td>`).join("") + `</tr>`;
      }
      h += `</table>` + (rows.length > MAXR ? `<div class="sub">(${MAXR} 行目までを表示しています。それより下は「範囲」に入力してください)</div>` : "");
      q("pd_gridwrap").innerHTML = h;
      const grid = q("pd_grid");
      grid.addEventListener("mousedown", e => {
        if (e.button !== 0) return;
        const td = e.target.closest("td[data-r]");
        if (td) {
          e.preventDefault();
          const r = +td.dataset.r, c = +td.dataset.c;
          drag = { r, c, now: { r0: r, r1: r, c0: c, c1: c } };
          paint();
        }
      });
      grid.addEventListener("mouseover", e => {
        if (!drag) return;
        const td = e.target.closest("td[data-r]");
        if (!td) return;
        const r = +td.dataset.r, c = +td.dataset.c;
        drag.now = { r0: Math.min(drag.r, r), r1: Math.max(drag.r, r), c0: Math.min(drag.c, c), c1: Math.max(drag.c, c) };
        paint();
      });
      grid.addEventListener("click", e => {
        const b = e.target.closest(".raw-header");
        if (!b) return;
        const filled = v => v != null && String(v).trim() !== "";
        let a;
        if (b.dataset.col != null) {
          const c = +b.dataset.col, rs = rows.map((row, r) => filled(row?.[c]) ? r : -1).filter(r => r >= 0);
          if (!rs.length) return;
          a = { r0: rs[0], r1: rs.at(-1), c0: c, c1: c };
        } else {
          const r = +b.dataset.row, cs = (rows[r] || []).map((v, c) => filled(v) ? c : -1).filter(c => c >= 0);
          if (!cs.length) return;
          a = { r0: r, r1: r, c0: cs[0], c1: cs.at(-1) };
        }
        setArea(a);
      });
      update();
    }
    function up() {
      if (!drag) return;
      const a = drag.now; drag = null;
      setArea(a);
    }
    addEventListener("mouseup", up);

    function setArea(a) {
      area[role] = a;
      if (role === "x" && !headerTouched) header = guessPairHeader(rows, a);
      if (role === "x" && !area.y) role = "y";
      update();
    }
    function setRole(r) { role = r; update(); }
    for (const field of dlg.querySelectorAll(".pair-field")) field.addEventListener("click", () => setRole(field.dataset.role));
    for (const [id, r] of [["pd_x", "x"], ["pd_y", "y"]]) {
      const input = q(id);
      input.addEventListener("focus", () => { if (role !== r) setRole(r); });
      const apply = () => {
        const text = input.value.trim();
        if (!text) { area[r] = null; update(); return; }
        try { role = r; setArea(parseCellRange(text, rows)); }
        catch (err) { q("pd_err").textContent = err.message; }
      };
      input.addEventListener("change", apply);
      input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); apply(); } });
    }
    // ---------------------------------------------------------------- 表の拡大・縮小
    function setZoom(z) {
      zoom = Math.min(ZOOMS.at(-1), Math.max(ZOOMS[0], z));
      q("pd_gridwrap").style.setProperty("--pair-zoom", zoom);
      q("pd_zreset").textContent = `${Math.round(zoom * 100)}%`;
      q("pd_zout").disabled = zoom <= ZOOMS[0];
      q("pd_zin").disabled = zoom >= ZOOMS.at(-1);
    }
    const step = dir => setZoom(dir > 0 ? ZOOMS.find(z => z > zoom + 1e-6) ?? ZOOMS.at(-1) : [...ZOOMS].reverse().find(z => z < zoom - 1e-6) ?? ZOOMS[0]);
    q("pd_zin").onclick = () => step(1);
    q("pd_zout").onclick = () => step(-1);
    q("pd_zreset").onclick = () => setZoom(1);
    q("pd_gridwrap").addEventListener("wheel", e => {
      if (!e.ctrlKey && !e.metaKey) return;   // ピンチは ctrlKey つきのスクロールとして届く
      e.preventDefault();
      // マウスのホイールは 1 目盛りで 1 段、トラックパッドのピンチはなめらかに
      if (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50) step(-Math.sign(e.deltaY));
      else setZoom(zoom * Math.exp(-e.deltaY * 0.01));
    }, { passive: false });
    dlg.addEventListener("keydown", e => {
      if (!(e.metaKey || e.ctrlKey) || e.target.matches("input[type=text]")) return;
      if (e.key === "+" || e.key === "=" || e.key === ";") { e.preventDefault(); step(1); }
      else if (e.key === "-") { e.preventDefault(); step(-1); }
      else if (e.key === "0") { e.preventDefault(); setZoom(1); }
    });
    setZoom(zoom);

    q("pd_head").onchange = e => { header = e.target.checked; headerTouched = true; update(); };

    function paint() {
      const grid = q("pd_grid");
      if (!grid) return;
      const live = drag?.now;
      grid.querySelectorAll("td[data-r]").forEach(td => {
        const r = +td.dataset.r, c = +td.dataset.c;
        td.classList.toggle("px", containsCell(role === "x" && live ? null : area.x, r, c));
        td.classList.toggle("py", containsCell(role === "y" && live ? null : area.y, r, c));
        td.classList.toggle("pdrag", !!live && containsCell(live, r, c));
      });
      const mark = {};
      for (const k of ["x", "y"]) if (area[k]) for (let c = area[k].c0; c <= area[k].c1; c++) mark[c] = (mark[c] ? mark[c] + "・" : "") + k.toUpperCase();
      grid.querySelectorAll(".raw-header[data-col]").forEach(b => { b.innerHTML = colLetter(+b.dataset.col) + (mark[b.dataset.col] ? ` <span class="axis-mark">${mark[b.dataset.col]}</span>` : ""); });
    }

    function update() {
      for (const field of dlg.querySelectorAll(".pair-field")) field.classList.toggle("on", field.dataset.role === role);
      for (const [id, k] of [["pd_x", "x"], ["pd_y", "y"]]) if (document.activeElement !== q(id)) q(id).value = area[k] ? areaLabel(area[k]) : "";
      q("pd_head").checked = header;
      q("pd_hint").textContent = !book ? "" : role === "x"
        ? "表の上をドラッグして、横軸 X にする範囲を囲んでください(1 列か 1 行)。列記号を押すと、その列の値が入っている所をまとめて選べます。"
        : "次に、縦軸 Y にする範囲を囲んでください。何列か囲むと、列ごとに 1 本ずつの系列になります。";
      const pair = { x: area.x, y: area.y, header };
      const problem = book ? pairProblem(pair) : "ファイルを選んでください";
      let ok = !problem, preview = "";
      if (!problem) {
        const t = pairTable(rows, pair), count = j => t.rows.filter(r => Number.isFinite(r[j])).length;
        if (!t.numeric[0]) { ok = false; preview = "横軸 X の範囲に数値がありません"; }
        else if (!t.numeric.slice(1).some(Boolean)) { ok = false; preview = "縦軸 Y の範囲に数値がありません"; }
        else preview = `横軸「${t.columns[0]}」${count(0)} 個 / 縦軸 ` + t.columns.slice(1).map((name, k) => `「${name}」${count(k + 1)} 個`).join("、")
          + (t.columns.slice(1).some((_, k) => count(k + 1) !== count(0)) ? "(数がちがう所は、先頭から順に組にします)" : "");
      }
      q("pd_preview").textContent = problem && (area.x || area.y) ? problem : preview;
      q("pd_ok").disabled = !ok;
      paint();
    }
    q("pd_ok").onclick = () => {
      const pair = { x: area.x, y: area.y, header };
      if (!book || pairProblem(pair)) return;
      finish({ item: book.item, bookKey: book.key, sheet, pair, rows });
    };

    renderBooks();
    dlg.showModal();
    loadRows();
  });
}
