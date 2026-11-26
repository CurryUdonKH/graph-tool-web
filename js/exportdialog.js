// 書き出す前に、仕上がりの見本を小窓で見せる。形式と保存先はその場で選べる。
// 「保存する」を押したときだけ、ファイルを保存する。
// 保存先(Chrome・Edge だけ):ダウンロード / 決めたフォルダ(同じ名前は上書き)/ 毎回選ぶ。
// Safari・Firefox では、これまでどおりダウンロードに保存する。

import { buildSVG, makeBlob, download, safeName, MIME, pngDimensions, fitsPng } from "./export.js";
import * as store from "./store.js";
import { $, esc, dialog, toast } from "./ui.js";

const FORMATS = {
  pdf: { label: "PDF", use: "LaTeX に入れるならこれ。拡大しても荒れません" },
  png: { label: "PNG", use: "Word や PowerPoint に貼るとき(300 dpi の画像)" },
  svg: { label: "SVG", use: "拡大しても荒れません。あとで手直しするとき" },
};
const canPick = "showDirectoryPicker" in window && "showSaveFilePicker" in window;
const cm = pt => (pt / 72 * 2.54).toFixed(1);
// 前回の形式と保存先(このブラウザだけで覚える小さな設定)
const pref = {
  get: (k, d) => { try { return localStorage.getItem(`export_${k}`) || d; } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem(`export_${k}`, v); } catch (e) {} },
};

// fmt:最初に選んでおく形式(省略すると前回の形式)、note:見本の下に出す説明、onShown:小窓を出すときに呼ぶ
export async function exportWithPreview(fmt, prims, name, box, note = "", onShown = () => {}, maxWidthPt = null, diagramFormats = null) {
  const r = await buildSVG(prims, box, maxWidthPt);   // 書き出すものと同じ絵(文字は線にしたもの)
  let dir = null;
  if (canPick) { try { dir = (await store.getSetting("exportDir")) || null; } catch (e) {} }
  onShown();
  if (!r) return false;
  const url = URL.createObjectURL(new Blob([r.svg], { type: MIME.svg }));
  const base = safeName(name);
  const formats = diagramFormats ? { ...FORMATS,
    mmd: { label: "Mermaid", use: "図形のつながりだけを文字で書いた形式。位置や見た目は Mermaid 側で決まります" },
    tex: { label: "TikZ", use: "LaTeX に貼って直せる図。$...$ の数式はそのまま数式になります。配置した画像は入りません" },
  } : FORMATS;
  let cur = formats[fmt] ? fmt : pref.get("fmt", "pdf");
  if (!formats[cur]) cur = "pdf";
  let multiplier = diagramFormats && pref.get("png2x", "1") === "2" ? 2 : 1;
  const transparent = { png: Boolean(diagramFormats && pref.get("png_bg", "white") === "clear"), svg: !diagramFormats || pref.get("svg_bg", "clear") === "clear" };
  let dest = canPick ? pref.get("dest", "download") : "download";
  if (dest === "folder" && !dir) dest = "download";

  const body = `<div class="xprev"><img src="${url}" alt="書き出す図の見本"></div>
    <div class="xsrc" id="x_src_box" hidden><pre id="x_src" tabindex="0" aria-label="書き出す文字の中身"></pre>
      <button type="button" class="btn" id="x_copy">文字をコピー</button></div>
    <div class="xrow"><span class="xlbl">形式</span><div class="seg xfmt">${Object.entries(formats).map(([k, f]) => `<button data-f="${k}">${f.label}</button>`).join("")}</div></div>` +
    (diagramFormats ? `<div class="xrow" id="x_raster">
      <label>PNG解像度 <select id="x_resolution"><option value="1">標準（300 dpi相当）</option><option value="2">2倍（600 dpi相当）</option></select></label>
    </div><div class="xrow" id="x_background"><label><input type="checkbox" id="x_transparent"> 背景を透過</label></div>` : "") +
    (canPick ? `<div class="xrow"><span class="xlbl">保存先</span><div class="seg xdest">
      <button data-d="download">ダウンロード</button><button data-d="folder" id="x_folder"></button><button data-d="ask">毎回選ぶ</button></div>
      <button class="linkbtn" id="x_rechoose">別のフォルダにする</button></div>` : "") +
    `<table class="xinfo">
      <tr><th>ファイル名</th><td id="x_fname"></td></tr>
      <tr><th>大きさ</th><td>${cm(r.w)} × ${cm(r.h)} cm<span id="x_px"></span></td></tr>
      <tr><th>保存先</th><td id="x_where"></td></tr>
      <tr><th>使い道</th><td id="x_use"></td></tr>
    </table>` + (note ? `<p class="sub" style="margin:8px 0 0">${esc(note)}</p>` : "");
  const answer = dialog("書き出す", body, [{ label: "やめる", value: false }, { label: "⬇ 保存する", cls: "primary", value: true }]);
  $("dlg").classList.add("wide");

  const sources = {};
  const sourceText = k => (sources[k] ??= diagramFormats[k]());
  const update = () => {
    $("dlg_b").querySelectorAll(".xfmt button").forEach(b => b.classList.toggle("on", b.dataset.f === cur));
    $("dlg_b").querySelectorAll(".xdest button").forEach(b => b.classList.toggle("on", b.dataset.d === dest));
    if ($("x_folder")) $("x_folder").textContent = dir ? `📁 ${dir.name}` : "📁 フォルダを選ぶ…";
    if ($("x_rechoose")) $("x_rechoose").hidden = !(dest === "folder" && dir);
    $("x_fname").textContent = `${base}.${cur}`;
    const size = pngDimensions(r, 300 * multiplier);
    const tooBig = cur === "png" && !fitsPng(size);
    $("x_px").textContent = cur === "png" ? `（${size.width} × ${size.height} ピクセル）` : "";
    const sourceCode = cur === "mmd" || cur === "tex";
    $("x_px").closest("tr").hidden = sourceCode;
    // Mermaid・TikZ は文字で書き出すので、絵の代わりに中身の文字を見せる。
    $("dlg_b").querySelector(".xprev").hidden = sourceCode;
    $("x_src_box").hidden = !sourceCode;
    if (sourceCode) $("x_src").textContent = sourceText(cur);
    $("dlg_b").querySelector(".xprev").classList.toggle("is-transparent", !sourceCode && Boolean(transparent[cur]));
    if (diagramFormats) {
      $("x_raster").hidden = cur !== "png";
      $("x_resolution").value = String(multiplier);
      $("x_background").hidden = !(cur in transparent);
      $("x_transparent").checked = Boolean(transparent[cur]);
    }
    $("dlg_a").querySelector(".primary").disabled = tooBig;
    $("x_where").textContent = dest === "folder" ? `「${dir.name}」フォルダ(同じ名前のファイルは上書きします)`
      : dest === "ask" ? "保存するときに、場所と名前を選びます" : "ダウンロードフォルダ";
    $("x_use").textContent = tooBig ? "PNGの範囲が大きすぎます。標準解像度かSVGを選んでください。"
      : cur === "png" ? `${300 * multiplier} dpi相当の画像`
      : !sourceCode && prims.some(p => p.k === "image") ? "図形と文字は拡大できます。配置画像の画質は元の解像度によります"
      : formats[cur].use;
  };
  // フォルダを選ぶ(ボタンを押したその場で、Chrome のフォルダ選びの画面を出す)
  const chooseFolder = async () => {
    try {
      dir = await window.showDirectoryPicker({ id: "graph-tool-export", mode: "readwrite" });
      try { await store.setSetting("exportDir", dir); } catch (e) {}
      dest = "folder";
    } catch (e) { /* やめたときは何もしない */ }
    update();
  };
  $("dlg_b").querySelectorAll(".xfmt button").forEach(b => b.onclick = () => { cur = b.dataset.f; update(); });
  $("dlg_b").querySelectorAll(".xdest button").forEach(b => b.onclick = () => {
    if (b.dataset.d === "folder" && !dir) return chooseFolder();
    dest = b.dataset.d; update();
  });
  if ($("x_rechoose")) $("x_rechoose").onclick = chooseFolder;
  $("x_copy").onclick = async () => {
    try { await navigator.clipboard.writeText(sourceText(cur)); toast("📋 コピーしました"); }
    catch (e) { toast("コピーできませんでした。文字を選んでコピーしてください"); }
  };
  if (diagramFormats) {
    $("x_resolution").onchange = e => { multiplier = Number(e.target.value); update(); };
    $("x_transparent").onchange = e => { transparent[cur] = e.target.checked; update(); };
  }
  update();

  const ok = await answer;
  $("dlg").classList.remove("wide");
  URL.revokeObjectURL(url);
  if (!ok) return false;
  pref.set("fmt", cur); if (canPick) pref.set("dest", dest);
  if (diagramFormats && cur === "png") pref.set("png2x", String(multiplier));
  if (diagramFormats && cur in transparent) pref.set(`${cur}_bg`, transparent[cur] ? "clear" : "white");
  const mime = MIME[cur] || "text/plain";
  const filename = `${base}.${cur}`;

  // 保存先の許可・場所を先に決める(ボタンを押した直後でないと、ブラウザが聞いてくれないため)
  let handle = null, where = "";
  if (dest === "folder") {
    let perm = await dir.queryPermission({ mode: "readwrite" });
    if (perm !== "granted") perm = await dir.requestPermission({ mode: "readwrite" });
    if (perm !== "granted") { toast("フォルダへの保存が許可されなかったので、ダウンロードに保存します"); }
    else {
      let existed = false;
      try { await dir.getFileHandle(filename); existed = true; } catch (e) {}
      handle = await dir.getFileHandle(filename, { create: true });
      where = `「${dir.name}」フォルダに ${filename} を${existed ? "上書き" : ""}保存しました`;
    }
  } else if (dest === "ask") {
    try {
      handle = await window.showSaveFilePicker({ suggestedName: filename, id: "graph-tool-export",
        types: [{ description: formats[cur].label, accept: { [mime]: [`.${cur}`] } }] });
      where = `${handle.name} を保存しました`;
    } catch (e) { if (e && e.name === "AbortError") return false; throw e; }
  }
  const blob = MIME[cur]
    ? await makeBlob(cur, r, 300 * multiplier, transparent[cur])
    : new Blob([sourceText(cur)], { type: mime });
  if (handle) {
    const w = await handle.createWritable();
    await w.write(blob); await w.close();
    toast(`💾 ${where}`);
  } else download(blob, filename);
  return true;
}
