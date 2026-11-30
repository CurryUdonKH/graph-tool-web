import test from "node:test";
import assert from "node:assert/strict";
import { scaleTextSizes } from "../js/diagram/textstyles.mjs";

test("図全体の文字を比をそのままに何倍かにする", () => {
  const items = [{ fontSize: 20, text: "A" }, { fontSize: 16, label: "x", textStyles: [null, { size: 30 }] }, { w: 10 }];
  const r = scaleTextSizes(items, 1.5);
  assert.equal(items[0].fontSize, 30);
  assert.equal(items[1].fontSize, 24);
  assert.equal(items[1].textStyles[1].size, 45);
  assert.equal(items[2].fontSize, undefined);
  assert.deepEqual(r, { changed: 2, clamped: 0 });
});

test("上限・下限で止まったものを知らせる", () => {
  const items = [{ fontSize: 80 }, { fontSize: 8 }];
  assert.equal(scaleTextSizes(items, 2).clamped, 1);
  assert.equal(items[0].fontSize, 96);
  assert.equal(items[1].fontSize, 16);
  const small = [{ fontSize: 7 }];
  assert.equal(scaleTextSizes(small, 0.5).clamped, 1);
  assert.equal(small[0].fontSize, 6);
});
