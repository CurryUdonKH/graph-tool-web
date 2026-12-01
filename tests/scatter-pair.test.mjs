import test from "node:test";
import assert from "node:assert/strict";
import { pairTable, pairProblem, guessPairHeader, pairLabel, buildTable } from "../js/scatter/data.js";

const rows = [
  ["メモ"],
  ["電圧", "電流A", "電流B", null, "温度"],
  [0, 0, 0, null, 20],
  [1, 2, 3, null, 21],
  [2, 4, "abc", null, 22],
];
const area = (r0, r1, c0, c1) => ({ r0, r1, c0, c1 });

test("縦の範囲:X の列と Y の列ごとに、先頭から順に組にする", () => {
  const pair = { x: area(1, 4, 0, 0), y: area(1, 4, 1, 2), header: true };
  const t = pairTable(rows, pair);
  assert.deepEqual(t.columns, ["電圧", "電流A", "電流B"]);
  assert.deepEqual(t.rows, [[0, 0, 0], [1, 2, 3], [2, 4, null]]);
  assert.deepEqual(t.numeric, [true, true, true]);
  assert.deepEqual(buildTable(rows, { pair }), t);
  assert.equal(pairLabel(pair), "X A2:A5 ・ Y B2:C5");
});

test("離れた列・ずれた行でも組にでき、名前がなければ列の記号を使う", () => {
  const t = pairTable(rows, { x: area(2, 4, 0, 0), y: area(3, 4, 4, 4), header: false });
  assert.deepEqual(t.columns, ["列A", "列E"]);
  assert.deepEqual(t.rows, [[0, 21], [1, 22], [2, null]]);
});

test("横の範囲:X の行と Y の行ごとに系列にする", () => {
  const side = [["x", 1, 2, 3], ["y1", 10, 20, 30], ["y2", 5, 6, 7]];
  const t = pairTable(side, { x: area(0, 0, 0, 3), y: area(1, 2, 0, 3), header: true });
  assert.deepEqual(t.columns, ["x", "y1", "y2"]);
  assert.deepEqual(t.rows, [[1, 10, 5], [2, 20, 6], [3, 30, 7]]);
});

test("選び方のまちがいと、名前の行の見当", () => {
  assert.match(pairProblem({ x: area(0, 3, 0, 1), y: area(0, 3, 2, 2) }), /1 列/);
  assert.match(pairProblem({ x: area(0, 0, 0, 0), y: area(0, 3, 2, 2) }), /2 つ以上/);
  assert.match(pairProblem({ x: area(0, 3, 0, 0) }), /縦軸 Y/);
  assert.equal(pairProblem({ x: area(0, 3, 0, 0), y: area(0, 3, 1, 1) }), "");
  assert.equal(guessPairHeader(rows, area(1, 4, 0, 0)), true);
  assert.equal(guessPairHeader(rows, area(2, 4, 0, 0)), false);
});
