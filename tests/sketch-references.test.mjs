// 論文・レポートでよく見る図を、AI 向けの説明文どおりに書いた JSON から再現できるかを確かめる。
// JSON は手書きの読み取りらしく、座標を少しずらして書いてある。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseSketch, SKETCH_PROMPT } from "../js/diagram/sketch-import.mjs";
import { gridSketch } from "../js/diagram/sketch-grid.mjs";
import { tidySketch } from "../js/diagram/sketch-tidy.mjs";
import { orthoRoute } from "../js/diagram/elbow-route.mjs";
import { SYMBOLS } from "../js/diagram/symbols.mjs";

const dir = new URL("./fixtures/sketch-references/", import.meta.url);
const files = fs.readdirSync(dir).filter(f => f.endsWith(".json"));
const orthogonal = pts => pts.every((p, i) => i === 0 || Math.abs(p.x - pts[i - 1].x) < 1e-6 || Math.abs(p.y - pts[i - 1].y) < 1e-6);

test("参考にした図をすべて取り込め、グリッド調整と清書案も作れる", () => {
  assert.ok(files.length >= 11);
  for (const f of files) {
    const { doc } = parseSketch(fs.readFileSync(new URL(f, dir), "utf8"));
    if (doc.circuitSketch) continue;   // 回路は取り込み時に 20 間隔へそろえる
    const grid = gridSketch(doc);
    const proposal = tidySketch(doc, { align: true, nested: true, symmetric: true });
    gridSketch(proposal.doc, proposal.constraints);
    for (const n of grid.items.filter(i => i.type !== "edge" && !(i.type === "symbol" && SYMBOLS[i.kind].fixedSize)))
      assert.ok([n.x, n.y, n.w, n.h].every(v => v % 20 === 0), `${f} の図形がグリッドに乗っていない`);
  }
});

test("直角線は、取り込み後もグリッド調整後も縦と横の線だけになる", () => {
  for (const f of ["feedback.json", "flowchart.json", "piping.json"]) {
    const { doc } = parseSketch(fs.readFileSync(new URL(f, dir), "utf8"));
    const grid = gridSketch(doc);
    for (const e of grid.items.filter(i => i.style === "elbow")) {
      const end = k => { const ref = e[k]; if (ref.id == null) return ref; const n = grid.items.find(i => i.id === ref.id); return { x: n.x + n.w * ref.ax, y: n.y + n.h * ref.ay }; };
      assert.ok(orthogonal([end("from"), ...e.points, end("to")]), `${f} の直角線 ${e.id}`);
      assert.ok(e.points.every(p => p.x % 10 === 0 && p.y % 10 === 0), `${f} の曲がり角がグリッドからずれている`);
    }
  }
});

test("記号の種類・向き・液面を取り込む", () => {
  const { doc } = parseSketch(fs.readFileSync(new URL("michelson.json", dir), "utf8"));
  const m2 = doc.items.find(i => i.kind === "mirror" && i.rotation === 270);
  assert.ok(m2);
  const flask = parseSketch(fs.readFileSync(new URL("distillation.json", dir), "utf8")).doc.items.find(i => i.kind === "distilling_flask");
  assert.equal(flask.liquid, 0.3);
});

test("記号の誤りは理由つきで断る", () => {
  const base = k => ({ version: 1, nodes: [{ id: "a", type: "symbol", x: 0, y: 0, w: 40, h: 40, text: "", ...k }], edges: [], uncertain: [] });
  assert.throws(() => parseSketch(JSON.stringify(base({ kind: "unicorn" }))), /未対応の記号/);
  assert.throws(() => parseSketch(JSON.stringify(base({ kind: "spring", liquid: 0.5 }))), /液体の入る器/);
  assert.throws(() => parseSketch(JSON.stringify(base({ kind: "gear", flip: true }))), /左右反転できる/);
  assert.throws(() => parseSketch(JSON.stringify(base({ kind: "spring", rotation: 45 }))), /rotation/);
});

test("ずれた曲がり角を、両端を動かさずに縦横だけの線へそろえる", () => {
  const a = { x: 0, y: 0 }, b = { x: 100, y: 102 };
  const pts = orthoRoute(a, [{ x: 98, y: 3 }], b, "h", "v");
  assert.ok(orthogonal([a, ...pts, b]));
  assert.deepEqual(orthoRoute({ x: 0, y: 0 }, [], { x: 50, y: 80 }, "v", null), [{ x: 0, y: 80 }]);
});

test("説明文に記号の一覧と直角線の書き方があり、グリッドの指示は残っている", () => {
  for (const kind of Object.keys(SYMBOLS)) assert.ok(SKETCH_PROMPT.includes(kind), kind);
  assert.match(SKETCH_PROMPT, /style を elbow/);
  assert.match(SKETCH_PROMPT, /できるだけ 20 の倍数にしてください/);
});
