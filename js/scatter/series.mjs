import { numericColumns, column } from './data.js';

export const seriesXRef = (sel, y) => Object.hasOwn(sel.xByY || {}, y) ? sel.xByY[y] : null;

// 各系列の横軸を独立に選ぶ。別データ同士は表の先頭から同じ順番の行を組にする。
export function computeScatterSeries(src, st) {
  const series = [], warns = [];
  st.sel ||= {}; st.labels ||= {};
  for (const f of src) {
    const nums = numericColumns(f.table);
    if (!nums.length) {
      warns.push(`「${f.name}」に数値の列が見つかりません。左の「表・範囲を選ぶ」で、列名と数値がある範囲を指定してください。`);
      continue;
    }
    let sel = st.sel[f.name];
    if (!sel) sel = st.sel[f.name] = {x:nums[0], ys:null};
    if (!nums.includes(sel.x)) sel.x = nums[0];
    sel.xByY ||= {};
    if (!sel.ys) sel.ys = nums.filter(c => c !== sel.x).slice(0,1);
    sel.ys = sel.ys.filter(y => nums.includes(y) && (y !== sel.x || nums.length === 1 || seriesXRef(sel,y)));
    for (const y of sel.ys) {
      const ref = seriesXRef(sel,y), xfile = ref ? src.find(s => s.name === ref.source) : f, x = ref ? ref.column : sel.x;
      if (!xfile || !numericColumns(xfile.table).includes(x)) {
        warns.push(`「${f.name} / ${y}」の横軸「${ref?.source} / ${x}」が見つかりません。データ欄で横軸を選び直してください。`);
        continue;
      }
      const xcol = column(xfile.table,x), ycol = column(f.table,y), xs = [], ys = [];
      const length = Math.min(xcol.length,ycol.length);
      if (xcol.length !== ycol.length) warns.push(`「${f.name} / ${y}」は横軸が${xcol.length}行、縦軸が${ycol.length}行です。先頭から${length}行を対応させ、余った行は使いません。`);
      for (let i=0;i<length;i++) {
        if (Number.isFinite(xcol[i]) && Number.isFinite(ycol[i])) { xs.push(xcol[i]); ys.push(ycol[i]); }
      }
      if (!xs.length) warns.push(`「${f.name} / ${y}」に横軸と縦軸が両方とも数値になる行がありません。`);
      const key = `${f.name}\u0000${y}`;
      // 旧入力欄では HTML 内の区切り文字が置換され、別のキーに保存されていた。
      const legacyKey = key.replaceAll("\u0000", "\ufffd");
      if (!Object.hasOwn(st.labels, key) && Object.hasOwn(st.labels, legacyKey)) st.labels[key] = st.labels[legacyKey];
      const name = f.name.replace(/\.[^.]+$/,'');
      series.push({file:f.name,xFile:xfile.name,x,y,key,xs,ys,label:st.labels[key] ?? (src.length>1 && !f.pair ? `${name}: ${y}` : y),auto:!Object.hasOwn(st.labels,key),where:f.pair ? (f.sheet && f.sheets?.length > 1 ? f.sheet : (f.workbookName || f.name).replace(/\.[^.]+$/,'')) : null});
    }
  }
  // 軸ごとに選んだデータで、凡例の名前が重なるときは、シート名かファイル名を添える
  const dup = series.filter(s => s.auto && s.where && series.some(o => o !== s && o.label === s.label));
  for (const s of dup) s.label = `${s.label} (${s.where})`;
  series.forEach(s => { delete s.auto; delete s.where; });
  return {series,warns};
}

// 凡例の並び順。色と点の形は系列についたまま、並びだけを変える。順番を決めていない系列は後ろに足す
export function orderSeries(series, order) {
  if (!order?.length) return series;
  const at = s => { const i = order.indexOf(s.key); return i < 0 ? Infinity : i; };
  return series.map((s, i) => [s, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([s]) => s);
}
