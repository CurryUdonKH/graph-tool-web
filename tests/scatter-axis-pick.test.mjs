import test from "node:test";
import assert from "node:assert/strict";
import { sheetColumns, axisPickRange, buildTable } from "../js/scatter/data.js";

// 上 1 行が題名、A〜C が使う表、E が離れた場所の列
const rows = [
  ["実験1"],
  ["時間", "電圧", "電流", null, "温度"],
  [0, 1, 10, null, 20],
  [1, 2, 11, null, 21],
  [2, 3, 12, null, 22],
];

test("自動の読み方でも、表の列がシートの何列目か分かる", () => {
  const f = { skip: 1, range: null };
  assert.deepEqual(sheetColumns(rows, f).map(k => [k.c, k.name]), [[0, "時間"], [1, "電圧"], [2, "電流"], [4, "温度"]]);
});

test("表にない列を選ぶと、今の列を残したまま範囲を広げる", () => {
  const f = { skip: 0, range: { r0: 1, r1: 4, c0: 0, c1: 1, header: true } };
  const range = axisPickRange(rows, f, [4], [0, 1, 2, 3, 4]);
  assert.deepEqual(range, { r0: 1, r1: 4, c0: 0, c1: 4, cols: [0, 1, 4], header: true });
  const t = buildTable(rows, { range });
  assert.deepEqual(t.columns, ["時間", "電圧", "温度"]);
  assert.deepEqual(t.rows.map(r => r[2]), [20, 21, 22]);
  assert.deepEqual(sheetColumns(rows, { range }).map(k => k.c), [0, 1, 4]);
});

test("列ごと選んでも、空のセルしかない行は広げない", () => {
  const f = { skip: 0, range: { r0: 1, r1: 3, c0: 0, c1: 0, header: true } };
  const range = axisPickRange(rows, f, [2], [0, 1, 2, 3, 4]);
  assert.equal(range.r0, 1);
  assert.equal(range.r1, 4);
});
