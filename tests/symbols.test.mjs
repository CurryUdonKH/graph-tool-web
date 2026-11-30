import test from "node:test";
import assert from "node:assert/strict";
import { LIQUID, SYMBOLS, SYMBOL_SECTIONS, symbolsIn, symbolPrims, symbolOutline, rotateSymbol, clipBelow, symbolDefaults } from "../js/diagram/symbols.mjs";
import { categories, aliases } from "../js/diagram/catalog.mjs";
import { mermaidSource } from "../js/diagram/text-export.mjs";

const place = (kind, rotation = 0) => {
  const s = { type: "symbol", kind, x: 100, y: 200, rotation, ...symbolDefaults(kind) };
  if (rotation % 180) [s.w, s.h] = [s.h, s.w];
  return s;
};
// 記号は直線(M・L)だけで描くので、点をそのまま取り出せば足りる。
const pathPoints = cmds => cmds.filter(c => c[0] === "M" || c[0] === "L").map(c => ({ x: c[1], y: c[2] }));
const pointsOf = p => p.k === "path" ? pathPoints(p.cmds) : p.k === "ellipse"
  ? [{ x: p.cx - p.rx, y: p.cy - p.ry }, { x: p.cx + p.rx, y: p.cy + p.ry }] : [];

test("どの記号も、どの向きでも枠の中に描かれる", () => {
  for (const kind of Object.keys(SYMBOLS)) for (const rotation of [0, 90, 180, 270]) {
    const s = place(kind, rotation), prims = symbolPrims(s);
    assert.ok(prims.length > 0, kind);
    const pad = 2;   // 線の太さぶんのはみ出しだけ許す
    for (const q of prims.flatMap(pointsOf)) {
      assert.ok(Number.isFinite(q.x) && Number.isFinite(q.y), `${kind} ${rotation}`);
      assert.ok(q.x >= s.x - pad && q.x <= s.x + s.w + pad && q.y >= s.y - pad && q.y <= s.y + s.h + pad, `${kind} ${rotation} ${q.x},${q.y}`);
    }
    const outline = symbolOutline(s);
    if (outline) assert.ok(outline.length >= 3 && outline.every(q => q.x >= s.x - 0.01 && q.x <= s.x + s.w + 0.01), kind);
  }
});

test("90 度回すと中心はそのままで、幅と高さが入れ替わる", () => {
  const s = place("spring");
  const c = { x: s.x + s.w / 2, y: s.y + s.h / 2 };
  rotateSymbol(s);
  assert.equal(s.rotation, 90);
  assert.deepEqual([s.w, s.h], [30, 120]);
  assert.deepEqual({ x: s.x + s.w / 2, y: s.y + s.h / 2 }, c);
});

test("液面より下だけを液体として切り出す", () => {
  const body = clipBelow([[0, 0], [10, 0], [10, 10], [0, 10]], 6);
  assert.deepEqual(body.map(p => p[1]).sort((a, b) => a - b), [6, 6, 10, 10]);
  const empty = symbolPrims({ ...place("beaker"), liquid: 0 }), full = symbolPrims(place("beaker"));
  assert.equal(full.length - empty.length, 2);   // 液体の塗りと液面の線
});

test("すべての記号が道具欄の分類に入り、検索用の別名を持つ", () => {
  const ids = categories.filter(c => c.symbols).map(c => c.id);
  assert.deepEqual(ids, SYMBOL_SECTIONS.map(s => s.id));
  assert.equal(ids.flatMap(symbolsIn).length, Object.keys(SYMBOLS).length);
  for (const kind of Object.keys(SYMBOLS)) assert.ok(aliases[kind], kind);
});

test("フロー図の記号は Mermaid の対応する形で書き出す", () => {
  const mmd = mermaidSource({ items: [
    { id: 1, type: "symbol", kind: "decision", text: "x > 0" },
    { id: 2, type: "symbol", kind: "database", text: "" },
  ] });
  assert.match(mmd, /n1\{"x #62; 0"\}/);
  assert.match(mmd, /n2\[\("データベース\(円柱\)"\)\]/);
});

test("器を横に回しても、液体は画面の下側にたまる", () => {
  const s = place("tank", 90), liquid = symbolPrims(s).find(p => p.fill === LIQUID);
  const ys = liquid.cmds.filter(c => c[0] !== "Z").map(c => c[2]);
  assert.ok(Math.max(...ys) > s.y + s.h - 1);           // 液体は枠の下端まで
  assert.ok(Math.min(...ys) > s.y + s.h * 0.3);         // 上の方には入らない
});

test("記号はすべて白黒(灰色を含む)で描く", () => {
  const gray = c => c == null || c === "none" || (/^#([0-9a-f]{2})\1\1$/i).test(c);
  for (const kind of Object.keys(SYMBOLS)) for (const p of symbolPrims(place(kind)))
    assert.ok(gray(p.fill) && gray(p.stroke) && gray(p.color), `${kind} ${p.fill} ${p.stroke}`);
});
