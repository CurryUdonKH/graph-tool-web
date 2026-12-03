import test from "node:test";
import assert from "node:assert/strict";
import { orderSeries } from "../js/scatter/series.mjs";

const s = (key, color) => ({ key, color });
test("凡例の並び順:色はそのままで、決めた順に並べる。決めていない系列は後ろ", () => {
  const list = [s("a", 1), s("b", 2), s("theory:1", 3), s("c", 4)];
  assert.deepEqual(orderSeries(list, null), list);
  assert.deepEqual(orderSeries(list, ["theory:1", "b"]).map(x => [x.key, x.color]), [["theory:1", 3], ["b", 2], ["a", 1], ["c", 4]]);
  assert.deepEqual(orderSeries(list, ["gone", "c"]).map(x => x.key), ["c", "a", "b", "theory:1"]);
});
