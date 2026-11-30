import test from 'node:test';
import assert from 'node:assert/strict';
import { snapToGuides } from '../js/diagram/snap.mjs';
const target = [{ x: 100, y: 180, w: 80, h: 40 }], size = { w: 40, h: 40 };
test('辺の近くではグリッド位置より図形の辺を優先', () => {
  const r = snapToGuides({ x: 61, y: 50 }, { x: 60, y: 40 }, size, target, 7);
  assert.equal(r.x, 60); assert.equal(r.guideX, 100); assert.equal(r.y, 40);
});
test('グリッド外の縁にも独立して吸着する', () => {
  const r = snapToGuides({ x: 64, y: 45 }, { x: 60, y: 40 }, size, [{ ...target[0], x: 103 }], 7);
  assert.equal(r.x, 63); assert.equal(r.guideX, 103);
});
test('縁が遠ければ指定位置をそのまま使う', () => {
  const r = snapToGuides({ x: 40, y: 30 }, { x: 40, y: 20 }, size, target, 7);
  assert.deepEqual(r, { x: 40, y: 20, guideX: null, guideY: null });
});

import { alignedMove } from '../js/diagram/snap.mjs';

test('しきい値ちょうど(6)は吸着し、それより遠いと吸着しない', () => {
  const others = [{ x: 200, y: 0, w: 40, h: 40 }], size = { w: 40, h: 40 };
  assert.equal(snapToGuides({ x: 194, y: 300 }, { x: 194, y: 300 }, size, others, 6).guideX, 200);
  assert.equal(snapToGuides({ x: 193, y: 300 }, { x: 193, y: 300 }, size, others, 6).guideX, null);
});

test('複数選択は外枠で判定し、全員に同じ移動量を使う', () => {
  // 3 つの外枠は x 100〜260。右端 260 を相手の左端 400 にそろえる
  const box = { x: 100, y: 100, w: 160, h: 100 }, anchor = { x: 100, y: 120 };
  const m = alignedMove(box, anchor, { dx: 137, dy: 3 }, { dx: 140, dy: 0 }, [{ x: 400, y: 500, w: 50, h: 50 }], 6);
  assert.equal(m.guideX, 400);
  assert.equal(m.dx, 140);
  assert.equal(m.guideY, null);
  assert.equal(m.dy, 0);
});

test('整列はグリッドより優先し、移動先は整数に丸める', () => {
  // 相手の中心が 215.5(幅が奇数)でも、移動先は整数になる
  const box = { x: 0, y: 0, w: 40, h: 40 };
  const m = alignedMove(box, box, { dx: 194, dy: 0 }, { dx: 200, dy: 0 }, [{ x: 200, y: 300, w: 31, h: 20 }], 6);
  assert.equal(m.guideX, 215.5);
  assert.ok(Number.isInteger(m.dx));
  assert.ok(Math.abs(m.dx + 20 - 215.5) <= 0.5);
});

test('縁への吸着を切るとグリッドだけ', () => {
  const box = { x: 0, y: 0, w: 40, h: 40 };
  const m = alignedMove(box, box, { dx: 197, dy: 3 }, { dx: 200, dy: 0 }, [{ x: 197, y: 0, w: 40, h: 40 }], 6, false);
  assert.deepEqual(m, { dx: 200, dy: 0, guideX: null, guideY: null });
});
