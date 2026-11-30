// 分野ごとの記号(フロー図・力学・光学・実験器具・装置と配管)。
// どれも図形の枠(x, y, w, h)いっぱいに描き、rotation(0 / 90 / 180 / 270)で向きを変える。
// 90・270 のときは枠の幅と高さが入れ替わる(記号の中では W が長い向き、H が短い向きのまま)。
// 描くものは prims.js と同じ形({ k: "path" | "ellipse" | "text", ... })で返す。

export const LIQUID = "#e6e6e6";   // 液体の色。図は白黒で作るので、薄い灰色にする

// 角度(度)で楕円の弧の点を並べる。画面の座標なので、角度が増えると時計回り(下向き)に進む。
function arc(cx, cy, rx, ry, a0, a1, n = 24) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
}
const circlePts = (cx, cy, r, n = 32) => arc(cx, cy, r, r, 0, 360, n).slice(0, -1);

// 多角形を「v が level より下(大きい)の部分」だけに切る(液体の部分を作る)。
export function clipBelow(poly, level) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ina = a[1] >= level, inb = b[1] >= level;
    if (ina) out.push(a);
    if (ina !== inb) {
      const t = (level - a[1]) / (b[1] - a[1]);
      out.push([a[0] + (b[0] - a[0]) * t, level]);
    }
  }
  return out;
}

// 記号の中の座標(u: 0〜W、v: 0〜H)で描くための道具。
function pen(s) {
  const r = [90, 180, 270].includes(s.rotation) ? s.rotation : 0, side = r % 180 !== 0;
  const W = side ? s.h : s.w, H = side ? s.w : s.h;
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const flip = !!s.flip;   // 左右反転(回す前の向きで左右を入れ替える)
  const at = (u, v) => {
    const a = flip ? W / 2 - u : u - W / 2, b = v - H / 2;
    const [x, y] = r === 0 ? [a, b] : r === 90 ? [-b, a] : r === 180 ? [-a, -b] : [b, -a];
    return [cx + x, cy + y];
  };
  const lw = s.lw ?? 1.5, dash = !!s.dash, fill = s.fill && s.fill !== "none" ? s.fill : null;
  const out = [];
  const g = {
    W, H, lw, fill, out, at,
    path(pts, o = {}) {
      const cmds = pts.map(([u, v], i) => [i ? "L" : "M", ...at(u, v)]);
      if (o.close) cmds.push(["Z"]);
      out.push({ k: "path", cmds, lw: o.width ?? lw, fill: o.fill ?? null, dash: o.dash ?? dash, ...(o.stroke ? { stroke: o.stroke } : {}) });
    },
    shape(pts) { g.path(pts, { close: true, fill }); },          // 輪郭(塗りは図形の設定に従う)
    line(u1, v1, u2, v2, o) { g.path([[u1, v1], [u2, v2]], o); },
    ellipse(u, v, rx, ry, o = {}) {
      const [x, y] = at(u, v);
      out.push({ k: "ellipse", cx: x, cy: y, rx: side ? ry : rx, ry: side ? rx : ry, lw: o.width ?? lw, fill: o.fill ?? null, dash });
    },
    text(str, u, v, size = 16) { const [x, y] = at(u, v); out.push({ k: "text", x, y, s: str, size, ha: "center", va: "center" }); },
    // (u1, v1)→(u2, v2) の線の片側に 45° の斜線を並べる(固定面・鏡の裏)。(nu, nv) は斜線を出す側。
    hatch(u1, v1, u2, v2, nu, nv, len = 9, step = 8, start = len) {
      const L = Math.hypot(u2 - u1, v2 - v1) || 1, du = (u2 - u1) / L, dv = (v2 - v1) / L;
      for (let t = start; t <= L + 0.01; t += step) {
        const pu = u1 + du * t, pv = v1 + dv * t;
        g.line(pu, pv, pu + (nu - du) * len, pv + (nv - dv) * len, { width: Math.max(0.6, lw * 0.6), dash: false });
      }
    },
    // 液面(0〜1)まで液体を塗る。inner は器の内側の多角形。
    // 器を回しても液体は画面の下側にたまるように、画面の座標で切る。
    liquid(inner) {
      const k = s.liquid ?? 0;
      if (!(k > 0)) return;
      const world = inner.map(([u, v]) => at(u, v)), ys = world.map(p => p[1]);
      const top = Math.min(...ys), bottom = Math.max(...ys);
      const level = bottom - Math.min(0.95, k) * (bottom - top), body = clipBelow(world, level);
      if (body.length < 3) return;
      const cmds = body.map(([x, y], i) => [i ? "L" : "M", x, y]);
      out.push({ k: "path", cmds: [...cmds, ["Z"]], lw: 0, stroke: "none", fill: LIQUID, dash: false });
      const xs = body.filter(p => Math.abs(p[1] - level) < 1e-6).map(p => p[0]);
      if (xs.length >= 2) out.push({ k: "path", cmds: [["M", Math.min(...xs), level], ["L", Math.max(...xs), level]], lw: Math.max(0.6, lw * 0.6), dash: false });
    },
  };
  return g;
}

const stadium = (W, H) => {
  const r = Math.min(H / 2, W / 2);
  return [...arc(W - r, H / 2, r, H / 2, -90, 90, 16), ...arc(r, H / 2, r, H / 2, 90, 270, 16)];
};
const lensPts = (W, H, n = 24) => {
  const right = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [W / 2 + W / 2 * Math.sin(Math.PI * t), H * t]; });
  return [...right, ...right.slice(1, -1).reverse().map(([u, v]) => [W - u, v])];
};
const concavePts = (W, H, n = 24) => {
  const k = W * 0.32;
  const right = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [W - k * Math.sin(Math.PI * t), H * t]; });
  const left = right.map(([u, v]) => [W - u, v]).reverse();
  return [...right, ...left];
};
const documentPts = (W, H) => {
  const a = H * 0.12, n = 24;
  const wave = Array.from({ length: n + 1 }, (_, i) => { const u = W - W * i / n; return [u, H - a + a * Math.sin(2 * Math.PI * i / n)]; });
  return [[0, 0], [W, 0], ...wave];
};
const tankPts = (W, H, hh) => [...arc(W / 2, hh, W / 2, hh, 180, 360, 16), ...arc(W / 2, H - hh, W / 2, hh, 0, 180, 16)];
const roundFlask = (W, H) => {
  const nw = W * 0.13, R = W / 2, cx = W / 2, cy = H - R, vj = cy - Math.sqrt(R * R - nw * nw);
  const aL = Math.atan2(vj - cy, -nw) * 180 / Math.PI, aR = Math.atan2(vj - cy, nw) * 180 / Math.PI;
  return [[cx - nw, 0], ...arc(cx, cy, R, R, 360 + aL, aR, 40), [cx + nw, 0]];
};
const tubePts = (W, H) => [[0, 0], ...arc(W / 2, H - W / 2, W / 2, W / 2, 180, 0, 16), [W, 0]];
const zigzag = (W, H, n = 8, lead = 0.15) => {
  const a = W * lead, step = (W - 2 * a) / (2 * n);
  const pts = [[0, H / 2], [a, H / 2]];
  for (let i = 0; i < 2 * n; i++) pts.push([a + (i + 0.5) * step, i % 2 ? H * 0.9 : H * 0.1]);
  return [...pts, [W - a, H / 2], [W, H / 2]];
};
const arrowHead = (g, u, v, du, dv, size = 9) => {   // (u, v) が先端、(du, dv) が向き
  const L = Math.hypot(du, dv) || 1, x = du / L, y = dv / L;
  g.path([[u - x * size - y * size * 0.5, v - y * size + x * size * 0.5], [u, v], [u - x * size + y * size * 0.5, v - y * size - x * size * 0.5]], { dash: false });
};

// section: 道具欄の分類、w・h: 置いたときの大きさ、text: 最初の文字(なしなら置いても文字の入力欄を開かない)
// fill: 最初の塗り、liquid: 最初の液面(液面を変えられる器だけ)、outline: 矢印がつながる輪郭(なければ枠の四角)
export const SYMBOLS = {
  // ---------------------------------------------------------------- フロー図
  terminator: { section: "flow", name: "端子(開始・終了)", w: 160, h: 60, text: "開始", outline: stadium, draw: g => g.shape(stadium(g.W, g.H)) },
  decision: { section: "flow", name: "判断(条件分岐)", w: 160, h: 100, text: "条件", outline: (W, H) => [[W / 2, 0], [W, H / 2], [W / 2, H], [0, H / 2]],
    draw: g => g.shape([[g.W / 2, 0], [g.W, g.H / 2], [g.W / 2, g.H], [0, g.H / 2]]) },
  io: { section: "flow", name: "入出力(データ)", w: 160, h: 70, text: "入力",
    outline: (W, H) => { const k = Math.min(W * 0.25, H * 0.5); return [[k, 0], [W, 0], [W - k, H], [0, H]]; },
    draw: g => { const k = Math.min(g.W * 0.25, g.H * 0.5); g.shape([[k, 0], [g.W, 0], [g.W - k, g.H], [0, g.H]]); } },
  document: { section: "flow", name: "書類", w: 160, h: 80, text: "書類", outline: documentPts, draw: g => g.shape(documentPts(g.W, g.H)) },
  database: { section: "flow", name: "データベース(円柱)", w: 120, h: 100, text: "DB",
    draw: g => {
      const { W, H } = g, ry = Math.min(H * 0.15, W * 0.25);
      g.shape([[0, ry], ...arc(W / 2, H - ry, W / 2, ry, 180, 0, 20), ...arc(W / 2, ry, W / 2, ry, 0, -180, 20)]);
      g.path(arc(W / 2, ry, W / 2, ry, 0, 180, 20));
    } },
  predefined: { section: "flow", name: "定義済み処理", w: 160, h: 70, text: "処理",
    draw: g => { const { W, H } = g; g.shape([[0, 0], [W, 0], [W, H], [0, H]]); g.line(W * 0.09, 0, W * 0.09, H); g.line(W * 0.91, 0, W * 0.91, H); } },
  loop_start: { section: "flow", name: "ループの始まり", w: 160, h: 60, text: "ループ",
    outline: (W, H) => { const c = Math.min(H * 0.35, W * 0.2); return [[c, 0], [W - c, 0], [W, c], [W, H], [0, H], [0, c]]; },
    draw: g => g.shape(SYMBOLS.loop_start.outline(g.W, g.H)) },
  loop_end: { section: "flow", name: "ループの終わり", w: 160, h: 60, text: "ループ",
    outline: (W, H) => { const c = Math.min(H * 0.35, W * 0.2); return [[0, 0], [W, 0], [W, H - c], [W - c, H], [c, H], [0, H - c]]; },
    draw: g => g.shape(SYMBOLS.loop_end.outline(g.W, g.H)) },
  actor: { section: "flow", name: "人(利用者)", w: 60, h: 110, text: "利用者", fontSize: 16, valign: "bottom", fill: "none",
    draw: g => {
      const { W, H } = g, r = Math.min(W, H) * 0.12, hip = H * 0.52;
      g.ellipse(W / 2, r + 2, r, r, { fill: g.fill });
      g.line(W / 2, 2 * r + 2, W / 2, hip); g.line(W * 0.15, H * 0.32, W * 0.85, H * 0.32);
      g.path([[W * 0.2, H * 0.76], [W / 2, hip], [W * 0.8, H * 0.76]]);
    } },

  // ---------------------------------------------------------------- 力学
  spring: { section: "mech", name: "ばね", w: 120, h: 30, fill: "none", draw: g => g.path(zigzag(g.W, g.H)) },
  damper: { section: "mech", name: "ダンパ(減衰器)", w: 120, h: 40, fill: "none",
    draw: g => {
      const { W, H } = g;
      g.line(0, H / 2, W * 0.35, H / 2);
      g.path([[W * 0.75, H * 0.1], [W * 0.35, H * 0.1], [W * 0.35, H * 0.9], [W * 0.75, H * 0.9]]);
      g.line(W * 0.55, H * 0.28, W * 0.55, H * 0.72); g.line(W * 0.55, H / 2, W, H / 2);
    } },
  wall: { section: "mech", name: "固定面(壁・床)", w: 160, h: 14, fill: "none",
    draw: g => { g.line(0, 0, g.W, 0, { width: g.lw * 1.4 }); g.hatch(0, 0, g.W, 0, 0, 1, Math.min(g.H, 10)); } },
  pin_support: { section: "mech", name: "ピン支点", w: 60, h: 50,
    draw: g => {
      const { W, H } = g, base = H * 0.72, r = Math.min(W, H) * 0.09;
      g.shape([[W / 2, r], [W * 0.18, base], [W * 0.82, base]]);
      g.ellipse(W / 2, r, r, r, { fill: "#ffffff" });
      g.line(0, base, W, base); g.hatch(0, base, W, base, 0, 1, Math.min(H - base, 9));
    } },
  roller_support: { section: "mech", name: "ローラー支点", w: 60, h: 56,
    draw: g => {
      const { W, H } = g, r = Math.min(W, H) * 0.08, tri = H * 0.5;
      g.shape([[W / 2, r], [W * 0.2, tri], [W * 0.8, tri]]);
      g.ellipse(W / 2, r, r, r, { fill: "#ffffff" });
      for (const u of [W * 0.33, W * 0.67]) g.ellipse(u, tri + r, r, r, { fill: "#ffffff" });
      const base = tri + 2 * r;
      g.line(0, base, W, base); g.hatch(0, base, W, base, 0, 1, Math.min(H - base, 9));
    } },
  pulley: { section: "mech", name: "滑車", w: 70, h: 70, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => { const r = Math.min(g.W, g.H) / 2; g.ellipse(g.W / 2, g.H / 2, r, r, { fill: g.fill }); g.ellipse(g.W / 2, g.H / 2, 3, 3, { fill: "#000000" }); } },
  incline: { section: "mech", name: "斜面", w: 200, h: 100, outline: (W, H) => [[0, H], [W, H], [W, 0]],
    draw: g => {
      const { W, H } = g, a = Math.atan2(H, W) * 180 / Math.PI, R = Math.min(W, H) * 0.35;
      g.shape([[0, H], [W, H], [W, 0]]);
      g.path(arc(0, H, R, R, 0, -a, 12), { width: Math.max(0.6, g.lw * 0.7) });
      const m = (-a / 2) * Math.PI / 180;
      g.text("θ", R * 1.35 * Math.cos(m), H + R * 1.35 * Math.sin(m), 16);
    } },
  incline_block: { section: "mech", name: "斜面と物体", w: 220, h: 120, outline: (W, H) => [[0, H], [W, H], [W, 0]],
    draw: g => {
      const { W, H } = g, L = Math.hypot(W, H), a = Math.atan2(H, W) * 180 / Math.PI, R = Math.min(W, H) * 0.3;
      g.shape([[0, H], [W, H], [W, 0]]);
      g.path(arc(0, H, R, R, 0, -a, 12), { width: Math.max(0.6, g.lw * 0.7) });
      const m = (-a / 2) * Math.PI / 180;
      g.text("θ", R * 1.35 * Math.cos(m), H + R * 1.35 * Math.sin(m), 16);
      // 斜面の上にのった物体(斜面に沿って傾けた正方形)
      const du = W / L, dv = -H / L, nu = -H / L, nv = -W / L, side = Math.min(W, H) * 0.3, t = 0.55;
      const pu = t * W, pv = H - t * H;
      g.path([[pu - du * side / 2, pv - dv * side / 2], [pu + du * side / 2, pv + dv * side / 2],
        [pu + du * side / 2 + nu * side, pv + dv * side / 2 + nv * side], [pu - du * side / 2 + nu * side, pv - dv * side / 2 + nv * side]], { close: true, fill: "#ffffff" });
    } },
  axes: { section: "mech", name: "座標軸(x・y)", w: 160, h: 140, fill: "none",
    draw: g => {
      const { W, H } = g, ou = W * 0.14, ov = H * 0.84;
      g.line(ou, ov, W, ov); arrowHead(g, W, ov, 1, 0);
      g.line(ou, ov, ou, 0); arrowHead(g, ou, 0, 0, -1);
      g.text("$x$", W - 8, ov + 14); g.text("$y$", ou - 12, 8); g.text("$O$", ou - 11, ov + 13);
    } },

  // ---------------------------------------------------------------- 光学
  convex_lens: { section: "optics", name: "凸レンズ", w: 30, h: 140, outline: lensPts, draw: g => g.shape(lensPts(g.W, g.H)) },
  concave_lens: { section: "optics", name: "凹レンズ", w: 36, h: 140, outline: concavePts, draw: g => g.shape(concavePts(g.W, g.H)) },
  mirror: { section: "optics", name: "鏡(平面鏡)", w: 20, h: 140, fill: "none",
    draw: g => { const u = g.W * 0.3; g.line(u, 0, u, g.H, { width: g.lw * 1.4 }); g.hatch(u, 0, u, g.H, 1, 0, Math.min(g.W - u, 10)); } },
  mirror_diag: { section: "optics", name: "鏡(斜め 45°)", w: 80, h: 80, fill: "none",
    draw: g => { g.line(0, g.H, g.W, 0, { width: g.lw * 1.4 }); g.hatch(0, g.H, g.W, 0, Math.SQRT1_2, Math.SQRT1_2, 9, 9, 18); } },
  half_mirror: { section: "optics", name: "ハーフミラー(斜め)", w: 80, h: 80,
    draw: g => { const t = Math.min(g.W, g.H) * 0.06; g.shape([[0, g.H - t], [g.W - t, 0], [g.W, t], [t, g.H]]); } },
  beam_splitter: { section: "optics", name: "ビームスプリッタ", w: 60, h: 60,
    draw: g => { g.shape([[0, 0], [g.W, 0], [g.W, g.H], [0, g.H]]); g.line(0, g.H, g.W, 0); } },
  slit: { section: "optics", name: "スリット", w: 16, h: 140, fill: "none",
    draw: g => {
      const { W, H } = g;
      g.path([[W * 0.2, 0], [W * 0.8, 0], [W * 0.8, H * 0.45], [W * 0.2, H * 0.45]], { close: true, fill: "#000000" });
      g.path([[W * 0.2, H * 0.55], [W * 0.8, H * 0.55], [W * 0.8, H], [W * 0.2, H]], { close: true, fill: "#000000" });
    } },
  screen: { section: "optics", name: "スクリーン", w: 12, h: 140,
    draw: g => g.path([[0, 0], [g.W, 0], [g.W, g.H], [0, g.H]], { close: true, fill: g.fill ? "#e4e4e4" : null }) },
  light_source: { section: "optics", name: "光源", w: 70, h: 70,
    draw: g => {
      const { W, H } = g, r = Math.min(W, H) * 0.24;
      g.ellipse(W / 2, H / 2, r, r, { fill: g.fill });
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
        g.line(W / 2 + c * r * 1.35, H / 2 + s * r * 1.35, W / 2 + c * r * 2, H / 2 + s * r * 2);
      }
    } },
  laser: { section: "optics", name: "レーザー", w: 120, h: 50, text: "レーザー", fontSize: 16,
    draw: g => g.shape([[0, 0], [g.W, 0], [g.W, g.H], [0, g.H]]) },
  detector: { section: "optics", name: "検出器", w: 50, h: 70,
    outline: (W, H) => [[0, 0], ...arc(0, H / 2, W, H / 2, -90, 90, 20), [0, H]],
    draw: g => g.shape([[0, 0], ...arc(0, g.H / 2, g.W, g.H / 2, -90, 90, 20), [0, g.H]]) },

  // ---------------------------------------------------------------- 実験器具(液面を変えられる)
  beaker: { section: "lab", name: "ビーカー", w: 80, h: 100, fill: "none", liquid: 0.45,
    draw: g => {
      const { W, H } = g, m = W * 0.06;
      g.liquid([[m, 0], [W - m, 0], [W - m, H], [m, H]]);
      g.path([[0, -m * 0.2], [m, m * 1.2], [m, H], [W - m, H], [W - m, 0]]);
      for (const k of [0.3, 0.5, 0.7]) g.line(W - m, H * k, W - m - W * 0.13, H * k, { width: Math.max(0.6, g.lw * 0.6) });
    } },
  erlenmeyer: { section: "lab", name: "三角フラスコ", w: 90, h: 110, fill: "none", liquid: 0.35,
    draw: g => {
      const { W, H } = g, nw = W * 0.15, neck = H * 0.32;
      const pts = [[W / 2 - nw, 0], [W / 2 - nw, neck], [0, H], [W, H], [W / 2 + nw, neck], [W / 2 + nw, 0]];
      g.liquid(pts); g.path(pts);
    } },
  round_flask: { section: "lab", name: "丸底フラスコ", w: 90, h: 130, fill: "none", liquid: 0.3,
    draw: g => { const pts = roundFlask(g.W, g.H); g.liquid(pts); g.path(pts); } },
  test_tube: { section: "lab", name: "試験管", w: 26, h: 120, fill: "none", liquid: 0.35,
    draw: g => { const pts = tubePts(g.W, g.H); g.liquid(pts); g.path(pts); } },
  cylinder: { section: "lab", name: "メスシリンダー", w: 44, h: 150, fill: "none", liquid: 0.5,
    draw: g => {
      const { W, H } = g, tw = W * 0.6, x0 = (W - tw) / 2, foot = H * 0.92;
      const tube = [[x0, 0], [x0, foot], [x0 + tw, foot], [x0 + tw, 0]];
      g.liquid(tube); g.path(tube);
      g.path([[0, H], [W, H], [W * 0.82, foot], [W * 0.18, foot]], { close: true });
      for (let i = 1; i <= 8; i++) { const v = foot * (1 - i / 9); g.line(x0, v, x0 + tw * (i % 2 ? 0.25 : 0.45), v, { width: Math.max(0.6, g.lw * 0.6) }); }
    } },
  distilling_flask: { section: "lab", name: "枝付きフラスコ", w: 150, h: 190, fill: "none", liquid: 0.3,
    draw: g => {
      const { W, H } = g, R = W * 0.34, cx = W * 0.36, cy = H - R, nw = W * 0.08, vj = cy - Math.sqrt(R * R - nw * nw);
      const aL = Math.atan2(vj - cy, -nw) * 180 / Math.PI, aR = Math.atan2(vj - cy, nw) * 180 / Math.PI;
      const armTop = H * 0.16, armBottom = H * 0.24, tipTop = H * 0.38, tipBottom = H * 0.46;
      const body = [[cx - nw, 0], ...arc(cx, cy, R, R, 360 + aL, aR, 40), [cx + nw, 0]];
      g.liquid(body);
      g.path([[cx - nw, 0], ...arc(cx, cy, R, R, 360 + aL, aR, 40), [cx + nw, armBottom], [W, tipBottom]]);
      g.path([[cx + nw, 0], [cx + nw, armTop], [W, tipTop]]);
    } },
  condenser_diag: { section: "lab", name: "冷却管(斜め)", w: 200, h: 90, fill: "none",
    draw: g => {
      // 左上から右下へ傾いた冷却管。傾きは外枠の縦横比で決まる。
      const { W, H } = g, pad = 6, ax = pad, ay = pad, bx = W - pad, by = H - pad, L = Math.hypot(bx - ax, by - ay);
      const du = (bx - ax) / L, dv = (by - ay) / L, nu = -dv, nv = du, t1 = Math.min(W, H) * 0.045 + 1, t2 = Math.min(W, H) * 0.13;
      const at = (s, off) => [ax + du * s + nu * off, ay + dv * s + nv * off];
      for (const off of [-t1, t1]) g.path([at(0, off), at(L, off)]);
      g.path([at(L * 0.15, -t2), at(L * 0.85, -t2), at(L * 0.85, t2), at(L * 0.15, t2)], { close: true });
      const up = at(L * 0.75, -t2), down = at(L * 0.25, t2), port = Math.min(14, H * 0.15);
      g.line(up[0] - 3, up[1] + 1, up[0] - 3, up[1] - port); g.line(up[0] + 3, up[1] + 3, up[0] + 3, up[1] - port);
      g.line(down[0] - 3, down[1] - 3, down[0] - 3, down[1] + port); g.line(down[0] + 3, down[1] - 1, down[0] + 3, down[1] + port);
    } },
  funnel: { section: "lab", name: "ろうと", w: 70, h: 100, fill: "none",
    draw: g => {
      const { W, H } = g;
      g.path([[0, 0], [W * 0.44, H * 0.45], [W * 0.44, H]]); g.path([[W, 0], [W * 0.56, H * 0.45], [W * 0.56, H]]);
    } },
  condenser: { section: "lab", name: "冷却管(リービッヒ)", w: 200, h: 50, fill: "none",
    draw: g => {
      const { W, H } = g;
      g.line(0, H * 0.4, W, H * 0.4); g.line(0, H * 0.6, W, H * 0.6);
      g.path([[W * 0.15, H * 0.15], [W * 0.85, H * 0.15], [W * 0.85, H * 0.85], [W * 0.15, H * 0.85]], { close: true });
      for (const u of [0.72, 0.78]) g.line(W * u, 0, W * u, H * 0.15);
      for (const u of [0.22, 0.28]) g.line(W * u, H * 0.85, W * u, H);
    } },
  burner: { section: "lab", name: "ガスバーナー", w: 60, h: 120, fill: "none",
    draw: g => {
      const { W, H } = g, n = 16;
      const flame = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [W / 2 - W * 0.2 * Math.sin(Math.PI * t) ** 0.8, H * 0.36 * t]; });
      g.path([...flame, ...flame.slice(0, -1).reverse().map(([u, v]) => [W - u, v])], { width: Math.max(0.6, g.lw * 0.8) });
      g.path([[W * 0.38, H * 0.4], [W * 0.62, H * 0.4], [W * 0.62, H * 0.88], [W * 0.38, H * 0.88]], { close: true });
      g.path([[W * 0.1, H], [W * 0.9, H], [W * 0.75, H * 0.88], [W * 0.25, H * 0.88]], { close: true });
    } },
  thermometer: { section: "lab", name: "温度計", w: 18, h: 130, fill: "none",
    draw: g => {
      const { W, H } = g, r = W / 2, tw = W * 0.24, cy = H - r, vj = cy - Math.sqrt(r * r - tw * tw);
      const aL = Math.atan2(vj - cy, -tw) * 180 / Math.PI, aR = Math.atan2(vj - cy, tw) * 180 / Math.PI;
      g.path([[W / 2 - tw, 0], ...arc(W / 2, cy, r, r, 360 + aL, aR, 24), [W / 2 + tw, 0]], { close: true });
      g.line(W / 2, cy, W / 2, H * 0.4, { width: Math.max(1, tw * 0.9) });
    } },

  // ---------------------------------------------------------------- 装置・配管
  pump: { section: "process", name: "ポンプ", w: 60, h: 60, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => {
      const { W, H } = g, r = Math.min(W, H) / 2;
      g.ellipse(W / 2, H / 2, r, r, { fill: g.fill });
      g.path([[W / 2 - r * 0.45, H / 2 - r * 0.55], [W / 2 + r * 0.6, H / 2], [W / 2 - r * 0.45, H / 2 + r * 0.55]], { close: true });
    } },
  compressor: { section: "process", name: "圧縮機", w: 60, h: 60, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => {
      const { W, H } = g, r = Math.min(W, H) / 2;
      g.ellipse(W / 2, H / 2, r, r, { fill: g.fill });
      g.line(W / 2 - r * 0.85, H / 2 - r * 0.5, W / 2 + r * 0.85, H / 2 - r * 0.25);
      g.line(W / 2 - r * 0.85, H / 2 + r * 0.5, W / 2 + r * 0.85, H / 2 + r * 0.25);
    } },
  valve: { section: "process", name: "バルブ", w: 60, h: 50,
    draw: g => {
      // 配管の高さを外枠の真ん中にそろえ、左右の辺の中央に線がつながるようにする
      const { W, H } = g, c = H / 2, k = H * 0.3;
      g.path([[0, c - k], [0, c + k], [W / 2, c]], { close: true, fill: g.fill });
      g.path([[W, c - k], [W, c + k], [W / 2, c]], { close: true, fill: g.fill });
      g.line(W / 2, c, W / 2, H * 0.04); g.line(W * 0.3, H * 0.04, W * 0.7, H * 0.04);
    } },
  tank: { section: "process", name: "タンク", w: 80, h: 140, text: "", liquid: 0.5,
    draw: g => {
      const { W, H } = g, hh = Math.min(W * 0.2, H * 0.15), pts = tankPts(W, H, hh);
      g.shape(pts); g.liquid(pts); g.path(pts, { close: true });
    } },
  heat_exchanger: { section: "process", name: "熱交換器", w: 70, h: 70, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => {
      const { W, H } = g, r = Math.min(W, H) / 2;
      g.ellipse(W / 2, H / 2, r, r, { fill: g.fill });
      g.path([[W / 2 - r, H / 2], [W / 2 - r * 0.5, H / 2], [W / 2 - r * 0.25, H / 2 - r * 0.45], [W / 2 + r * 0.25, H / 2 + r * 0.45], [W / 2 + r * 0.5, H / 2], [W / 2 + r, H / 2]]);
    } },
  column: { section: "process", name: "蒸留塔", w: 60, h: 200, text: "",
    draw: g => {
      const { W, H } = g, hh = W / 2;
      g.shape(tankPts(W, H, hh));
      const n = Math.max(3, Math.floor((H - 2 * hh) / 24));
      for (let i = 1; i <= n; i++) {
        const v = hh + (H - 2 * hh) * i / (n + 1);
        if (i % 2) g.line(0, v, W * 0.72, v, { dash: true }); else g.line(W * 0.28, v, W, v, { dash: true });
      }
    } },

  // ---------------------------------------------------------------- 力学(追加)
  moment: { section: "mech", name: "回転の矢印(モーメント)", w: 70, h: 70, fill: "none",
    draw: g => {
      const { W, H } = g, r = Math.min(W, H) * 0.38, a1 = 300;
      g.path(arc(W / 2, H / 2, r, r, 20, a1, 30));
      const t = a1 * Math.PI / 180;
      arrowHead(g, W / 2 + r * Math.cos(t), H / 2 + r * Math.sin(t), -Math.sin(t), Math.cos(t));
    } },
  pendulum: { section: "mech", name: "振り子", w: 120, h: 160, fill: "none",
    draw: g => {
      const { W, H } = g, top = 10, r = Math.min(W, H) * 0.09, L = H - top - r - 2, a = 20 * Math.PI / 180;
      g.line(W * 0.2, top, W * 0.8, top, { width: g.lw * 1.4 }); g.hatch(W * 0.2, top, W * 0.8, top, 0, -1, 8);
      g.line(W / 2, top, W / 2, top + L * 0.8, { dash: true, width: Math.max(0.6, g.lw * 0.7) });
      const bu = W / 2 + L * Math.sin(a), bv = top + L * Math.cos(a);
      g.line(W / 2, top, bu, bv);
      g.path(arc(W / 2, top, 32, 32, 90, 70, 8), { width: Math.max(0.6, g.lw * 0.7) });
      g.text("θ", W / 2 + 46 * Math.cos(80 * Math.PI / 180), top + 46 * Math.sin(80 * Math.PI / 180), 15);
      g.ellipse(bu, bv, r, r, { fill: "#000000" });
    } },
  gear: { section: "mech", name: "歯車", w: 80, h: 80, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => {
      const { W, H } = g, R = Math.min(W, H) / 2, r = R * 0.8, n = 10, pts = [];
      for (let i = 0; i < n; i++) {
        const a = i * 2 * Math.PI / n, d = Math.PI / n;
        for (const [ang, rad] of [[a - d * 0.55, r], [a - d * 0.35, R], [a + d * 0.35, R], [a + d * 0.55, r]])
          pts.push([W / 2 + rad * Math.cos(ang), H / 2 + rad * Math.sin(ang)]);
      }
      g.shape(pts); g.ellipse(W / 2, H / 2, R * 0.22, R * 0.22, { fill: "#ffffff" });
    } },
  cart: { section: "mech", name: "台車", w: 120, h: 70, text: "",
    draw: g => {
      const { W, H } = g, r = H * 0.15;
      g.shape([[0, 0], [W, 0], [W, H - 2 * r], [0, H - 2 * r]]);
      for (const u of [W * 0.22, W * 0.78]) g.ellipse(u, H - r, r, r, { fill: "#ffffff" });
    } },

  // ---------------------------------------------------------------- 化学・実験器具(追加)
  burette: { section: "lab", name: "ビュレット", w: 30, h: 200, fill: "none", liquid: 0.6,
    draw: g => {
      const { W, H } = g, tw = W * 0.5, x0 = (W - tw) / 2, end = H * 0.8;
      const tube = [[x0, 0], [x0, end], [x0 + tw, end], [x0 + tw, 0]];
      g.liquid(tube); g.path(tube);
      for (let i = 1; i <= 10; i++) { const v = end * i / 11; g.line(x0, v, x0 + tw * (i % 5 ? 0.3 : 0.55), v, { width: Math.max(0.6, g.lw * 0.6) }); }
      g.line(W / 2 - tw * 0.2, end, W / 2 - tw * 0.2, H * 0.9); g.line(W / 2 + tw * 0.2, end, W / 2 + tw * 0.2, H * 0.9);
      g.path([[W / 2 - tw * 0.2, H * 0.9], [W / 2 - tw * 0.08, H], [W / 2 + tw * 0.08, H], [W / 2 + tw * 0.2, H * 0.9]]);
      g.line(0, H * 0.85, W, H * 0.85, { width: g.lw * 1.6 }); g.ellipse(W / 2, H * 0.85, W * 0.16, W * 0.16, { fill: "#ffffff" });
    } },
  separatory_funnel: { section: "lab", name: "分液ろうと", w: 70, h: 160, fill: "none", liquid: 0.4,
    draw: g => {
      const { W, H } = g, cx = W / 2, nw = W * 0.1, t0 = H * 0.08, t1 = H * 0.68, n = 20;
      const side = Array.from({ length: n + 1 }, (_, i) => {
        const v = t0 + (t1 - t0) * i / n, k = Math.sin(Math.PI * i / n) ** 0.8;
        return [cx - (nw + (W * 0.48 - nw) * k), v];
      });
      const body = [[cx - nw, 0], ...side, ...side.slice().reverse().map(([u, v]) => [2 * cx - u, v]), [cx + nw, 0]];
      g.liquid(body); g.path(body);
      g.line(cx - nw * 0.6, t1, cx - nw * 0.6, H); g.line(cx + nw * 0.6, t1, cx + nw * 0.6, H);
      g.line(W * 0.2, H * 0.76, W * 0.8, H * 0.76, { width: g.lw * 1.6 }); g.ellipse(cx, H * 0.76, W * 0.07, W * 0.07, { fill: "#ffffff" });
    } },
  evaporating_dish: { section: "lab", name: "蒸発皿", w: 100, h: 40, fill: "none", liquid: 0.3,
    draw: g => {
      const { W, H } = g, bowl = arc(W / 2, 0, W / 2, H, 180, 0, 24);
      g.liquid(bowl); g.path(bowl);
    } },
  stand: { section: "lab", name: "スタンド", w: 100, h: 200, fill: "none",
    draw: g => {
      const { W, H } = g, rod = W * 0.15;
      g.path([[0, H * 0.93], [W * 0.75, H * 0.93], [W * 0.75, H], [0, H]], { close: true, fill: "#ffffff" });
      g.line(rod, 0, rod, H * 0.93, { width: g.lw * 2 });
      g.path([[rod - 5, H * 0.27], [rod + 5, H * 0.27], [rod + 5, H * 0.33], [rod - 5, H * 0.33]], { close: true, fill: "#ffffff" });
      g.line(rod + 5, H * 0.3, W * 0.82, H * 0.3);
      g.path([[W, H * 0.26], [W * 0.82, H * 0.26], [W * 0.82, H * 0.34], [W, H * 0.34]]);
    } },
  tripod: { section: "lab", name: "三脚と金網", w: 100, h: 90, fill: "none",
    draw: g => {
      const { W, H } = g, top = H * 0.1;
      g.path([[0, 0], [W, 0], [W, top], [0, top]], { close: true });
      for (let u = 6; u < W; u += 6) g.line(u, 0, u, top, { width: Math.max(0.5, g.lw * 0.4) });
      g.line(W * 0.08, top + 3, W * 0.92, top + 3);
      g.line(W * 0.15, top + 3, W * 0.04, H); g.line(W * 0.85, top + 3, W * 0.96, H);
      g.line(W / 2, top + 3, W / 2, H, { dash: true });
    } },
  benzene: { section: "lab", name: "ベンゼン環", w: 80, h: 80,
    outline: (W, H) => { const R = Math.min(W / Math.sqrt(3), H / 2); return Array.from({ length: 6 }, (_, i) => { const a = (-90 + 60 * i) * Math.PI / 180; return [W / 2 + R * Math.cos(a), H / 2 + R * Math.sin(a)]; }); },
    draw: g => {
      const { W, H } = g, R = Math.min(W / Math.sqrt(3), H / 2);
      g.shape(SYMBOLS.benzene.outline(W, H)); g.ellipse(W / 2, H / 2, R * 0.55, R * 0.55);
    } },
  equilibrium: { section: "lab", name: "平衡の矢印(⇌)", w: 100, h: 30, fill: "none",
    draw: g => {
      const { W, H } = g, a = H * 0.35, b = H * 0.65, k = Math.min(12, W * 0.15), d = Math.min(8, H * 0.3);
      g.line(0, a, W, a); g.line(W - k, a - d, W, a);
      g.line(0, b, W, b); g.line(k, b + d, 0, b);
    } },

  // ---------------------------------------------------------------- 生物
  animal_cell: { section: "bio", name: "動物細胞", w: 160, h: 120,
    outline: (W, H) => Array.from({ length: 48 }, (_, i) => { const a = i * 2 * Math.PI / 48, k = 1 - 0.05 * (1 + Math.sin(3 * a)); return [W / 2 + W / 2 * k * Math.cos(a), H / 2 + H / 2 * k * Math.sin(a)]; }),
    draw: g => {
      const { W, H } = g;
      g.shape(SYMBOLS.animal_cell.outline(W, H));
      g.ellipse(W * 0.42, H * 0.5, W * 0.15, H * 0.19, { fill: "#ffffff" });
      g.ellipse(W * 0.44, H * 0.48, W * 0.04, H * 0.05, { fill: "#bbbbbb" });
      g.ellipse(W * 0.72, H * 0.38, W * 0.07, H * 0.05); g.ellipse(W * 0.7, H * 0.66, W * 0.05, H * 0.06);
    } },
  plant_cell: { section: "bio", name: "植物細胞", w: 170, h: 120,
    draw: g => {
      const { W, H } = g, m = 5;
      g.shape([[0, 0], [W, 0], [W, H], [0, H]]);
      g.path([[m, m], [W - m, m], [W - m, H - m], [m, H - m]], { close: true });
      g.path([[W * 0.35, H * 0.2], [W * 0.85, H * 0.2], [W * 0.85, H * 0.8], [W * 0.35, H * 0.8]], { close: true, fill: "#eeeeee" });
      g.ellipse(W * 0.2, H * 0.35, W * 0.08, W * 0.08, { fill: "#ffffff" });
      for (const [u, v] of [[W * 0.16, H * 0.64], [W * 0.24, H * 0.82]]) g.ellipse(u, v, W * 0.06, H * 0.05, { fill: "#cccccc" });
    } },
  neuron: { section: "bio", name: "ニューロン(神経細胞)", w: 220, h: 90, fill: "none",
    draw: g => {
      const { W, H } = g, r = H * 0.18, cu = W * 0.2, cv = H / 2, len = Math.min(H * 0.36, cu - 8);
      for (const a of [150, 200, 240, 120, 90, 270]) {
        const t = a * Math.PI / 180, ex = cu + Math.cos(t) * len, ey = cv + Math.sin(t) * len;
        g.line(cu + Math.cos(t) * r, cv + Math.sin(t) * r, ex, ey);
        g.line(ex, ey, ex + Math.cos(t + 0.6) * 6, ey + Math.sin(t + 0.6) * 6);
      }
      g.ellipse(cu, cv, r, r, { fill: "#ffffff" }); g.ellipse(cu, cv, r * 0.35, r * 0.35, { fill: "#bbbbbb" });
      const end = W * 0.86;
      g.line(cu + r, cv, end, cv);
      for (let u = cu + r + 8; u + 18 < end; u += 26) g.path([[u, cv - 5], [u + 18, cv - 5], [u + 18, cv + 5], [u, cv + 5]], { close: true, fill: "#ffffff" });
      for (const dv of [-H * 0.3, 0, H * 0.3]) { g.line(end, cv, W - 4, cv + dv); g.ellipse(W - 4, cv + dv, 3, 3, { fill: "#000000" }); }
    } },
  dna: { section: "bio", name: "DNA(二重らせん)", w: 200, h: 60, fill: "none",
    draw: g => {
      const { W, H } = g, n = 48, amp = H * 0.45, wave = ph => Array.from({ length: n + 1 }, (_, i) => [W * i / n, H / 2 + amp * Math.sin(2 * Math.PI * 2 * i / n + ph)]);
      for (let i = 1; i < 16; i++) {
        const u = W * i / 16, t = 2 * Math.PI * 2 * i / 16;
        g.line(u, H / 2 + amp * Math.sin(t), u, H / 2 + amp * Math.sin(t + Math.PI), { width: Math.max(0.6, g.lw * 0.6) });
      }
      g.path(wave(0), { width: g.lw * 1.4 }); g.path(wave(Math.PI), { width: g.lw * 1.4 });
    } },
  mitochondrion: { section: "bio", name: "ミトコンドリア", w: 120, h: 60, outline: stadium,
    draw: g => {
      const { W, H } = g;
      g.shape(stadium(W, H));
      const pts = [[W * 0.15, H / 2]];
      for (let i = 0; i < 7; i++) pts.push([W * (0.2 + i * 0.1), i % 2 ? H * 0.78 : H * 0.22]);
      pts.push([W * 0.85, H / 2]); g.path(pts);
    } },
  petri_dish: { section: "bio", name: "シャーレ(ペトリ皿)", w: 140, h: 34, fill: "none",
    draw: g => {
      const { W, H } = g;
      g.path([[W * 0.04, H * 0.3], [W * 0.04, H], [W * 0.96, H], [W * 0.96, H * 0.3]]);
      g.path([[0, H * 0.55], [0, 0], [W, 0], [W, H * 0.55]]);
    } },
  microtube: { section: "bio", name: "マイクロチューブ", w: 34, h: 100, fill: "none", liquid: 0.25,
    draw: g => {
      const { W, H } = g, x0 = W * 0.2, x1 = W * 0.8, top = H * 0.12;
      const body = [[x0, top], [x0, H * 0.7], [W / 2 - 2, H], [W / 2 + 2, H], [x1, H * 0.7], [x1, top]];
      g.liquid(body); g.path(body);
      g.line(x0 - W * 0.12, top, x1 + W * 0.12, top);
      g.path([[x0, top], [x0 - W * 0.15, H * 0.02], [x0 + W * 0.25, 0]]);
    } },
  pipette: { section: "bio", name: "ピペット(駒込)", w: 24, h: 150, fill: "none",
    draw: g => {
      const { W, H } = g, bulbH = H * 0.2;
      g.ellipse(W / 2, bulbH / 2, W / 2, bulbH / 2, { fill: "#ffffff" });
      g.path([[W * 0.3, bulbH], [W * 0.3, H * 0.75], [W * 0.45, H], [W * 0.55, H], [W * 0.7, H * 0.75], [W * 0.7, bulbH]]);
    } },

  // ---------------------------------------------------------------- 電磁気・熱
  charge_pos: { section: "em", name: "正電荷(+)", w: 40, h: 40, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => { const r = Math.min(g.W, g.H) / 2; g.ellipse(g.W / 2, g.H / 2, r, r, { fill: g.fill }); g.line(g.W / 2 - r * 0.5, g.H / 2, g.W / 2 + r * 0.5, g.H / 2); g.line(g.W / 2, g.H / 2 - r * 0.5, g.W / 2, g.H / 2 + r * 0.5); } },
  charge_neg: { section: "em", name: "負電荷(−)", w: 40, h: 40, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => { const r = Math.min(g.W, g.H) / 2; g.ellipse(g.W / 2, g.H / 2, r, r, { fill: g.fill }); g.line(g.W / 2 - r * 0.5, g.H / 2, g.W / 2 + r * 0.5, g.H / 2); } },
  out_of_page: { section: "em", name: "紙面の手前向き(⊙)", w: 36, h: 36, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => { const r = Math.min(g.W, g.H) / 2; g.ellipse(g.W / 2, g.H / 2, r, r, { fill: g.fill }); g.ellipse(g.W / 2, g.H / 2, r * 0.18, r * 0.18, { fill: "#000000" }); } },
  into_page: { section: "em", name: "紙面の奥向き(⊗)", w: 36, h: 36, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => {
      const r = Math.min(g.W, g.H) / 2, d = r * Math.SQRT1_2;
      g.ellipse(g.W / 2, g.H / 2, r, r, { fill: g.fill });
      g.line(g.W / 2 - d, g.H / 2 - d, g.W / 2 + d, g.H / 2 + d); g.line(g.W / 2 - d, g.H / 2 + d, g.W / 2 + d, g.H / 2 - d);
    } },
  bar_magnet: { section: "em", name: "棒磁石", w: 160, h: 40,
    draw: g => {
      const { W, H } = g;
      g.path([[0, 0], [W / 2, 0], [W / 2, H], [0, H]], { close: true, fill: "#d4d4d4" });
      g.path([[W / 2, 0], [W, 0], [W, H], [W / 2, H]], { close: true, fill: "#ffffff" });
      g.text("N", W / 4, H / 2, Math.min(20, H * 0.55)); g.text("S", W * 3 / 4, H / 2, Math.min(20, H * 0.55));
    } },
  solenoid: { section: "em", name: "ソレノイド(コイル)", w: 200, h: 60, fill: "none",
    draw: g => {
      const { W, H } = g, lead = W * 0.08, turns = 8, n = turns * 24, a = (W - 2 * lead) / (turns * 2 * Math.PI + 1.6), b = a * 1.6;
      const pts = Array.from({ length: n + 1 }, (_, i) => {
        const t = turns * 2 * Math.PI * i / n;
        return [lead + b + a * t - b * Math.cos(t), H / 2 - H * 0.42 * Math.sin(t)];
      });
      g.path([[0, H / 2], [pts[0][0], pts[0][1]], ...pts.slice(1), [W, pts[n][1]]]);
    } },
  parallel_plates: { section: "em", name: "平行板と電場", w: 120, h: 120, fill: "none",
    draw: g => {
      const { W, H } = g, p = W * 0.12;
      g.line(p, 0, p, H, { width: g.lw * 2 }); g.line(W - p, 0, W - p, H, { width: g.lw * 2 });
      g.text("+", p / 2, H * 0.08, 14); g.text("−", W - p / 2, H * 0.08, 14);
      for (const v of [H * 0.25, H * 0.5, H * 0.75]) { g.line(p + 6, v, W - p - 6, v); arrowHead(g, W - p - 6, v, 1, 0, 8); }
    } },
  piston: { section: "em", name: "シリンダーとピストン", w: 100, h: 140, fill: "none",
    draw: g => {
      const { W, H } = g, top = H * 0.15, pv = H * 0.42, ph = H * 0.07, m = W * 0.08;
      g.path([[0, top], [0, H], [W, H], [W, top]], { width: g.lw * 1.4 });
      g.path([[m, pv], [W - m, pv], [W - m, pv + ph], [m, pv + ph]], { close: true, fill: "#cccccc" });
      g.line(W / 2, pv, W / 2, 0, { width: g.lw * 1.6 });
      for (let i = 0; i < 6; i++) g.ellipse(W * (0.2 + 0.12 * i), H * (0.62 + 0.1 * (i % 3)), 2, 2, { fill: "#000000" });
    } },
  heater: { section: "em", name: "熱源(加熱)", w: 100, h: 50, fill: "none",
    draw: g => {
      const { W, H } = g;
      g.path([[0, H * 0.7], [W, H * 0.7], [W, H], [0, H]], { close: true, fill: "#ffffff" });
      for (const u of [0.25, 0.5, 0.75]) {
        const pts = Array.from({ length: 13 }, (_, i) => [W * u + W * 0.05 * Math.sin(i * Math.PI / 3), H * 0.62 * (1 - i / 12)]);
        g.path(pts); arrowHead(g, pts[12][0], pts[12][1], 0, -1, 7);
      }
    } },

  // ---------------------------------------------------------------- 情報・ネットワーク
  pc: { section: "info", name: "コンピュータ(PC)", w: 80, h: 70,
    draw: g => {
      const { W, H } = g;
      g.shape([[0, 0], [W, 0], [W, H * 0.7], [0, H * 0.7]]);
      g.path([[W * 0.08, H * 0.08], [W * 0.92, H * 0.08], [W * 0.92, H * 0.62], [W * 0.08, H * 0.62]], { close: true });
      g.line(W / 2, H * 0.7, W / 2, H * 0.9); g.line(W * 0.25, H, W * 0.75, H); g.line(W * 0.4, H * 0.9, W * 0.6, H * 0.9);
      g.line(W * 0.4, H * 0.9, W * 0.25, H); g.line(W * 0.6, H * 0.9, W * 0.75, H);
    } },
  server: { section: "info", name: "サーバー", w: 60, h: 100,
    draw: g => {
      const { W, H } = g;
      g.shape([[0, 0], [W, 0], [W, H], [0, H]]);
      for (let i = 1; i <= 3; i++) {
        const v = H * i / 4; g.line(0, v, W, v);
        g.ellipse(W * 0.8, v - H * 0.125, 3, 3, { fill: "#000000" });
        g.line(W * 0.15, v - H * 0.125, W * 0.55, v - H * 0.125);
      }
    } },
  router: { section: "info", name: "ルーター", w: 90, h: 60,
    draw: g => {
      const { W, H } = g, top = H * 0.45;
      g.shape([[0, top], [W, top], [W, H], [0, H]]);
      for (const u of [W * 0.2, W * 0.8]) { g.line(u, top, u, H * 0.05); g.ellipse(u, H * 0.05, 2.5, 2.5, { fill: "#000000" }); }
      for (const u of [0.55, 0.65, 0.75, 0.85]) g.ellipse(W * u, (top + H) / 2, 2, 2, { fill: "#000000" });
    } },
  cloud: { section: "info", name: "クラウド", w: 160, h: 100, text: "",
    // 楕円のふちを 9 つのふくらみにした雲の形(ふくらみの間が内側にくぼむ)
    outline: (W, H) => Array.from({ length: 108 }, (_, i) => {
      const t = i * 2 * Math.PI / 108, k = 0.84 + 0.16 * Math.abs(Math.sin(4.5 * t));
      return [W / 2 + W / 2 * k * Math.cos(t), H / 2 + H / 2 * k * Math.sin(t)];
    }),
    draw: g => g.shape(SYMBOLS.cloud.outline(g.W, g.H)) },
  smartphone: { section: "info", name: "スマートフォン", w: 48, h: 90,
    draw: g => {
      const { W, H } = g, r = W * 0.15;
      g.shape([...arc(W - r, r, r, r, -90, 0, 6), ...arc(W - r, H - r, r, r, 0, 90, 6), ...arc(r, H - r, r, r, 90, 180, 6), ...arc(r, r, r, r, 180, 270, 6)]);
      g.path([[W * 0.12, H * 0.12], [W * 0.88, H * 0.12], [W * 0.88, H * 0.82], [W * 0.12, H * 0.82]], { close: true });
      g.ellipse(W / 2, H * 0.91, W * 0.06, W * 0.06);
    } },
  firewall: { section: "info", name: "ファイアウォール", w: 80, h: 60,
    draw: g => {
      const { W, H } = g, rows = 4;
      g.shape([[0, 0], [W, 0], [W, H], [0, H]]);
      for (let i = 1; i < rows; i++) g.line(0, H * i / rows, W, H * i / rows, { width: Math.max(0.6, g.lw * 0.7) });
      for (let i = 0; i < rows; i++) for (let k = 1; k < 4; k++) {
        const u = W * (k - (i % 2 ? 0.5 : 0)) / 3;
        if (u > 0 && u < W) g.line(u, H * i / rows, u, H * (i + 1) / rows, { width: Math.max(0.6, g.lw * 0.7) });
      }
    } },
  uml_class: { section: "info", name: "クラス(UML)", w: 160, h: 120, text: "クラス名", valign: "top", fontSize: 18,
    draw: g => { const { W, H } = g; g.shape([[0, 0], [W, 0], [W, H], [0, H]]); g.line(0, H * 0.3, W, H * 0.3); g.line(0, H * 0.65, W, H * 0.65); } },

  // ---------------------------------------------------------------- 信号・制御
  summing: { section: "signal", name: "加え合わせ点(Σ)", w: 44, h: 44, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => { const r = Math.min(g.W, g.H) / 2; g.ellipse(g.W / 2, g.H / 2, r, r, { fill: g.fill }); g.text("Σ", g.W / 2, g.H / 2, r * 1.1); } },
  multiplier: { section: "signal", name: "乗算器(×)", w: 44, h: 44, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2),
    draw: g => {
      const r = Math.min(g.W, g.H) / 2, d = r * Math.SQRT1_2;
      g.ellipse(g.W / 2, g.H / 2, r, r, { fill: g.fill });
      g.line(g.W / 2 - d, g.H / 2 - d, g.W / 2 + d, g.H / 2 + d); g.line(g.W / 2 - d, g.H / 2 + d, g.W / 2 + d, g.H / 2 - d);
    } },
  gain: { section: "signal", name: "増幅器(ゲイン)", w: 80, h: 70, text: "$K$", outline: (W, H) => [[0, 0], [W, H / 2], [0, H]],
    draw: g => g.shape([[0, 0], [g.W, g.H / 2], [0, g.H]]) },
  sine_wave: { section: "signal", name: "正弦波", w: 120, h: 50, fill: "none",
    draw: g => g.path(Array.from({ length: 49 }, (_, i) => [g.W * i / 48, g.H / 2 - g.H * 0.45 * Math.sin(4 * Math.PI * i / 48)])) },
  square_wave: { section: "signal", name: "方形波", w: 120, h: 50, fill: "none",
    draw: g => {
      const { W, H } = g, hi = H * 0.08, lo = H * 0.92, pts = [[0, lo]];
      for (let i = 0; i < 4; i++) { const u = W * (i + 0.5) / 4.5, v1 = i % 2 ? hi : lo, v2 = i % 2 ? lo : hi; pts.push([u, v1], [u, v2]); }
      pts.push([W, pts.at(-1)[1]]); g.path(pts);
    } },
  triangle_wave: { section: "signal", name: "三角波", w: 120, h: 50, fill: "none",
    draw: g => g.path(Array.from({ length: 9 }, (_, i) => [g.W * i / 8, i % 2 ? g.H * 0.08 : g.H * 0.92])) },
  sawtooth_wave: { section: "signal", name: "のこぎり波", w: 120, h: 50, fill: "none",
    draw: g => {
      const { W, H } = g, pts = [];
      for (let i = 0; i < 3; i++) pts.push([W * i / 3, H * 0.92], [W * (i + 1) / 3, H * 0.08]);
      pts.push([W, H * 0.92]); g.path(pts);
    } },
  pulse: { section: "signal", name: "パルス", w: 120, h: 50, fill: "none",
    draw: g => g.path([[0, g.H * 0.92], [g.W * 0.4, g.H * 0.92], [g.W * 0.4, g.H * 0.08], [g.W * 0.6, g.H * 0.08], [g.W * 0.6, g.H * 0.92], [g.W, g.H * 0.92]]) },
  branch_point: { section: "signal", name: "分岐点(黒丸)", w: 12, h: 12, fixedSize: true, outline: (W, H) => circlePts(W / 2, H / 2, Math.min(W, H) / 2, 16),
    draw: g => { const r = Math.min(g.W, g.H) / 2; g.ellipse(g.W / 2, g.H / 2, r, r, { fill: "#000000" }); } },
  step: { section: "signal", name: "ステップ", w: 120, h: 50, fill: "none",
    draw: g => g.path([[0, g.H * 0.92], [g.W * 0.3, g.H * 0.92], [g.W * 0.3, g.H * 0.08], [g.W, g.H * 0.08]]) },
};

// 向きが決まっている記号の、回転 0 のときの向き(AI に渡す説明と右の欄で使う)。
// flip は左右反転。回転と組み合わせて、すべての向きを作れる。
const POSE = {
  spring: "回転0で左右に伸びる横向き", damper: "回転0で横向き(左の線が筒、右の線がピストンの棒)",
  wall: "回転0は面が上で斜線が下(床)、90は面が右で斜線が左、180は面が下で斜線が上(天井)、270は面が左で斜線が右",
  pin_support: "回転0で三角が上、地面が下", roller_support: "回転0で三角が上、地面が下",
  incline: "回転0で左下が角θ、右下が直角で右へ上る。左へ上る斜面は flip:true",
  incline_block: "回転0で右へ上る斜面の中ほどに、斜面に沿って傾いた物体がのる。物体の中心は斜面の底辺の左端から横 55%・斜面に垂直な向きへ物体の半分の所。左へ上る斜面は flip:true",
  axes: "回転0で x が右、y が上、原点が左下", moment: "回転0で時計回り。反時計回りは flip:true",
  pendulum: "回転0で天井が上、おもりが右下。左下は flip:true", cart: "回転0で車輪が下",
  convex_lens: "回転0で縦向き(光軸は左右)", concave_lens: "回転0で縦向き(光軸は左右)",
  mirror: "回転0で縦向き、反射面が左で斜線が右", mirror_diag: "回転0で左下から右上への斜め、斜線は右下側。逆の斜めは flip:true",
  half_mirror: "回転0で左下から右上への斜め。逆の斜めは flip:true", beam_splitter: "回転0で対角線が左下から右上。逆は flip:true",
  slit: "回転0で縦向き", screen: "回転0で縦向き", detector: "回転0で平らな面が左(左から光を受ける)",
  beaker: "回転0で口が上", erlenmeyer: "回転0で口が上", round_flask: "回転0で口が上", test_tube: "回転0で口が上",
  cylinder: "回転0で口が上", funnel: "回転0で広い口が上", burette: "回転0で口が上、コックが下", separatory_funnel: "回転0で口が上、コックが下",
  evaporating_dish: "回転0で口が上", condenser: "回転0で横向き、水の出入口が右上と左下",
  distilling_flask: "回転0で口が上、枝が右下へ出て、枝の先は外枠の右辺の上から約42%の高さ。左右逆は flip:true",
  condenser_diag: "回転0で外枠の左上の角付近から右下の角付近へ下る。水の出入口は上側(右寄り)と下側(左寄り)。右上へ上る向きは flip:true", burner: "回転0で炎が上",
  thermometer: "回転0で液だめ(球)が下", stand: "回転0で棒が左、腕と留め具が右。逆は flip:true", tripod: "回転0で金網が上",
  equilibrium: "回転0で上の矢印が右向き、下の矢印が左向き",
  pump: "回転0で三角が右向き(右へ送る)", compressor: "回転0で左が入口、右が出口", valve: "回転0で配管が左右、ハンドルが上",
  tank: "回転0で縦置き", column: "回転0で縦置き",
  neuron: "回転0で細胞体が左、軸索の先が右", dna: "回転0で横向き", petri_dish: "回転0で横から見た形(ふたが上)",
  microtube: "回転0で口が上", pipette: "回転0でゴム球が上",
  bar_magnet: "回転0で左がN、右がS", solenoid: "回転0で横向き", parallel_plates: "回転0で左が+、右が−の縦の板、電場の矢印は右向き",
  piston: "回転0でピストンの棒が上", heater: "回転0で熱源が下、熱の矢印が上向き",
  gain: "回転0で右向き(左が入力、右が出力)", sine_wave: "横向き", square_wave: "横向き", triangle_wave: "横向き",
  sawtooth_wave: "横向き", pulse: "横向き", step: "横向き",
};
for (const [kind, pose] of Object.entries(POSE)) SYMBOLS[kind].pose = pose;

export const SYMBOL_SECTIONS = [
  { id: "flow", label: "フロー図" },
  { id: "mech", label: "力学" },
  { id: "optics", label: "光学" },
  { id: "lab", label: "化学・実験器具" },
  { id: "process", label: "装置・配管" },
  { id: "bio", label: "生物" },
  { id: "em", label: "電磁気・熱" },
  { id: "info", label: "情報・ネットワーク" },
  { id: "signal", label: "信号・制御" },
];
// 左右反転して意味が変わる記号(右の欄に「左右反転」を出す)
export const canFlip = kind => !!SYMBOLS[kind] && !["terminator", "decision", "database", "predefined", "pulley", "gear", "benzene", "charge_pos", "charge_neg", "out_of_page", "into_page", "summing", "multiplier", "branch_point", "light_source", "heat_exchanger"].includes(kind);
export const symbolsIn = section => Object.keys(SYMBOLS).filter(kind => SYMBOLS[kind].section === section);

// 図形として置くときの最初の値
export function symbolDefaults(kind) {
  const spec = SYMBOLS[kind];
  return {
    w: spec.w, h: spec.h, text: spec.text ?? "", fontSize: spec.fontSize ?? 20, lw: 1.5,
    fill: spec.fill ?? "#ffffff", ...(spec.valign ? { valign: spec.valign } : {}),
    ...(spec.liquid != null ? { liquid: spec.liquid } : {}),
  };
}
export const hasLiquid = s => s?.type === "symbol" && SYMBOLS[s.kind]?.liquid != null;
// 置いたときに文字の入力欄を開くか(文字を入れる記号だけ)
export const takesText = kind => SYMBOLS[kind]?.text != null;

export function symbolPrims(s) {
  const spec = SYMBOLS[s.kind];
  if (!spec) return [{ k: "rect", x: s.x, y: s.y, w: s.w, h: s.h, lw: s.lw ?? 1.5, dash: true }];
  const g = pen(s);
  spec.draw(g);
  return g.out;
}

// 矢印がつながる輪郭(図形の座標)。四角でよい記号は null。
export function symbolOutline(s) {
  const spec = SYMBOLS[s.kind];
  if (!spec?.outline) return null;
  const g = pen(s);
  return spec.outline(g.W, g.H).map(([u, v]) => { const [x, y] = g.at(u, v); return { x, y }; });
}

// 90 度回す。中心を動かさず、枠の幅と高さを入れ替える。
export function rotateSymbol(s) {
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  s.rotation = ((s.rotation || 0) + 90) % 360;
  [s.w, s.h] = [s.h, s.w];
  s.x = cx - s.w / 2; s.y = cy - s.h / 2;
}
