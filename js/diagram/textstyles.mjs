// 文字の編集に合わせて、部分書式の位置を保つ。
export function remapStyles(before, after, styles) {
  if (!Array.isArray(styles) || !styles.some(Boolean)) return [];
  let a = 0, b = 0;
  while (a < before.length && a < after.length && before[a] === after[a]) a++;
  while (b < before.length - a && b < after.length - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++;
  const insertionStyle = styles[Math.max(0, a - 1)] || null;
  return [...styles.slice(0, a), ...Array(after.length - a - b).fill(insertionStyle), ...styles.slice(before.length - b, before.length)];
}

// 図全体の文字の大きさを、比をそのままに factor 倍する(部分書式の大きさも含む)。
// 6〜96 の範囲に収め、0.5 刻みに丸める。範囲で止まったものがあれば clamped で知らせる。
export function scaleTextSizes(items, factor) {
  let changed = 0, clamped = 0;
  const scale = v => {
    const raw = v * factor, out = Math.round(Math.min(96, Math.max(6, raw)) * 2) / 2;
    if (raw < 6 || raw > 96) clamped++;
    return out;
  };
  for (const it of items) {
    if (typeof it.fontSize === "number" && it.fontSize > 0) {
      const next = scale(it.fontSize);
      if (next !== it.fontSize) { it.fontSize = next; changed++; }
    }
    if (Array.isArray(it.textStyles)) for (const st of it.textStyles) if (st && Number(st.size) > 0) st.size = scale(Number(st.size));
  }
  return { changed, clamped };
}
