import test from "node:test";
import assert from "node:assert/strict";
import { circuitPins, circuitPrimitives, circuitBox } from "../js/diagram/circuit-model.mjs";

const R = extra => ({ type: "resistor", x: 0, y: 0, rotation: 0, name: "R1", value: "", ...extra });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test("大きさ・傾きを指定しなければ今までどおり", () => {
  assert.deepEqual(circuitPins(R()), { a: { x: -60, y: 0 }, b: { x: 60, y: 0 } });
  assert.deepEqual(circuitBox(R()), { w: 120, h: 80 });
  assert.deepEqual(circuitBox(R({ rotation: 90 })), { w: 80, h: 120 });
  assert.deepEqual(circuitPins(R({ rotation: 90 })), { a: { x: 0, y: -60 }, b: { x: 0, y: 60 } });
});

test("拡大すると端子と外枠が広がる", () => {
  const pins = circuitPins(R({ scaleX: 2, scaleY: 1.5 }));
  assert.deepEqual(pins, { a: { x: -120, y: 0 }, b: { x: 120, y: 0 } });
  assert.deepEqual(circuitBox(R({ scaleX: 2, scaleY: 1.5 })), { w: 240, h: 120 });
});

test("45 度傾けると端子が斜めに並び、外枠は回転後の広がりになる", () => {
  const { a, b } = circuitPins(R({ tilt: 45 }));
  near(a.x, -60 / Math.SQRT2); near(a.y, -60 / Math.SQRT2);
  near(b.x, 60 / Math.SQRT2); near(b.y, 60 / Math.SQRT2);
  const box = circuitBox(R({ tilt: 45 }));
  near(box.w, 200 / Math.SQRT2); near(box.h, 200 / Math.SQRT2);
  // 90 度ごとの向きと傾きは足し合わさる(135 度 = 90 + 45)
  const p = circuitPins(R({ rotation: 90, tilt: 45 }));
  near(p.a.x, 60 / Math.SQRT2); near(p.a.y, -60 / Math.SQRT2);
});

test("向き・傾き・倍率がおかしいときは受け付けない", () => {
  assert.throws(() => circuitPins(R({ rotation: 45 })));
  assert.throws(() => circuitPins(R({ tilt: 90 })));
  assert.throws(() => circuitPins(R({ scaleX: 0 })));
});

test("その部品だけ文字の倍率を掛ける", () => {
  const size = c => circuitPrimitives(c).filter(p => p.k === "text").map(p => p.size);
  assert.deepEqual(size(R({ fontSize: 16 })), [16]);
  assert.deepEqual(size(R({ fontSize: 16, textScale: 2 })), [32]);
  const meter = { type: "voltmeter", x: 0, y: 0, rotation: 0, name: "", value: "", textScale: 0.5 };
  assert.ok(size(meter).includes(11));   // 記号の中の V(22)も半分になる
});

test("縦横の比を変えた丸は楕円の線で描き、同じ比なら丸のまま大きくなる", () => {
  const meter = extra => ({ type: "voltmeter", x: 0, y: 0, rotation: 0, name: "", value: "", ...extra });
  const round = circuitPrimitives(meter({ scaleX: 2, scaleY: 2 })).find(p => p.k === "ellipse");
  assert.equal(round.rx, 60);
  const stretched = circuitPrimitives(meter({ scaleX: 2 }));
  assert.ok(!stretched.some(p => p.k === "ellipse"));
  assert.ok(stretched.some(p => p.k === "path" && p.cmds.some(c => c[0] === "C")));
});

test("名前は拡大した外枠から同じすき間をあけて置く", () => {
  const label = c => circuitPrimitives(c).find(p => p.k === "text");
  assert.equal(label(R()).y, 48);
  assert.equal(label(R({ scaleY: 2 })).y, 88);
});
