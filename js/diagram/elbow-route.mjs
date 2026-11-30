// 直角線の曲がり角を、縦と横の線だけになるようにそろえる(AI の手書き読み取りは少しずれるため)。
// a・b は両端、pts は途中の曲がり角。aDir・bDir は端から出る向き("h" 横 / "v" 縦 / null 不明)。
// ほぼ縦・ほぼ横の区間は曲がり角を少し動かしてそろえ、斜めの区間には曲がり角を足す。両端は動かさない。
export function orthoRoute(a, pts, b, aDir = null, bDir = null) {
  const out = [];
  let prev = { x: a.x, y: a.y }, dir = null;
  const same = (p, q) => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
  const push = p => {
    if (same(p, prev)) return;
    dir = Math.abs(p.x - prev.x) < 1e-6 ? "v" : "h";
    out.push(p); prev = p;
  };
  for (const raw of pts) {
    const q = { x: raw.x, y: raw.y }, dx = Math.abs(q.x - prev.x), dy = Math.abs(q.y - prev.y);
    if (dx <= dy * 0.3) { q.x = prev.x; push(q); }
    else if (dy <= dx * 0.3) { q.y = prev.y; push(q); }
    else {
      const first = dir ? (dir === "v" ? "h" : "v") : (aDir || "h");
      push(first === "v" ? { x: prev.x, y: q.y } : { x: q.x, y: prev.y }); push(q);
    }
  }
  const dx = Math.abs(b.x - prev.x), dy = Math.abs(b.y - prev.y);
  if (dx > 1e-6 && dy > 1e-6) {
    if (out.length && dir === "h" && dx <= dy * 0.3) prev.x = b.x;          // 最後の横線を伸び縮みさせて、縦に入る
    else if (out.length && dir === "v" && dy <= dx * 0.3) prev.y = b.y;     // 最後の縦線を伸び縮みさせて、横に入る
    else if (!out.length && (dx <= dy * 0.3 || dy <= dx * 0.3)) {           // ほぼ一直線:真ん中で小さく段をつける
      if (dy <= dx * 0.3) { const m = (a.x + b.x) / 2; out.push({ x: m, y: a.y }, { x: m, y: b.y }); }
      else { const m = (a.y + b.y) / 2; out.push({ x: a.x, y: m }, { x: b.x, y: m }); }
    } else {
      const enter = !out.length && aDir ? (aDir === "v" ? "h" : "v") : bDir || (dir === "v" ? "h" : "v");
      out.push(enter === "v" ? { x: b.x, y: prev.y } : { x: prev.x, y: b.y });
    }
  }
  // 一直線に並んだ余分な曲がり角を取りのぞく
  const all = [a, ...out, b], keep = [];
  for (let i = 1; i < all.length - 1; i++) {
    const p = all[i - 1], q = all[i], r = all[i + 1];
    const straight = (Math.abs(p.x - q.x) < 1e-6 && Math.abs(q.x - r.x) < 1e-6) || (Math.abs(p.y - q.y) < 1e-6 && Math.abs(q.y - r.y) < 1e-6);
    if (!straight && !same(p, q)) keep.push({ x: q.x, y: q.y });
  }
  return keep;
}
// 端の向き:図形の左右の辺なら横、上下の辺なら縦
export const endDir = end => end?.ax === 0 || end?.ax === 1 ? "h" : end?.ay === 0 || end?.ay === 1 ? "v" : null;
