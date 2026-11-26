import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { arrange, backLinks } from "../js/diagram/auto-layout.mjs";

const dagre = createRequire(import.meta.url)("../vendor/dagre-1.1.5.min.js");
const box = (id, x) => ({ id, x, y: 0, w: 160, h: 80 });

test("左から右へ流れる図では、右から左へ戻る矢印を戻り線とみなす", () => {
  const nodes = [box(1, 0), box(2, 260), box(3, 520)];
  const links = [{ id: 5, source: 1, target: 2 }, { id: 6, source: 2, target: 3 }, { id: 8, source: 3, target: 1 }];
  assert.deepEqual([...backLinks(nodes, links)], [8]);
});

test("戻り線があっても、一列に流れるブロックは同じ高さにそろう", () => {
  const nodes = [box(1, 0), box(2, 260), box(3, 520)];
  const links = [{ id: 5, source: 1, target: 2 }, { id: 6, source: 2, target: 3 }, { id: 8, source: 3, target: 1, labelWidth: 50 }];
  const { positions, back } = arrange(nodes, links, dagre);
  const ys = [1, 2, 3].map(id => positions.get(id).y), xs = [1, 2, 3].map(id => positions.get(id).x);
  assert.ok(ys.every(y => Math.abs(y - ys[0]) < 1));
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2]);
  assert.ok(back.has(8));
});

test("行き来する2状態では、片方だけを戻り線にする", () => {
  const nodes = [box(1, 0), box(2, 320)];
  const back = backLinks(nodes, [{ id: 3, source: 1, target: 2 }, { id: 4, source: 2, target: 1 }]);
  assert.deepEqual([...back], [4]);
});
