import test from "node:test";
import assert from "node:assert/strict";
import { logicNetwork, stepLogic } from "../js/diagram/simulation.mjs";
import { templates } from "../js/diagram/templates.mjs";
import { matchesTool } from "../js/diagram/catalog.mjs";
import { mermaidSource, tikzSource } from "../js/diagram/text-export.mjs";

test("ゲートの接続と開放端を判定し、入力の組合せに応じて出力を反転する", () => {
  const items = templates[1].items(), gates = items.filter(item => item.type === "gate");
  const pinsOf = g => g.kind === "and" ? [{ ax: 0, ay: .25 }, { ax: 0, ay: .75 }, { ax: 1, ay: .5 }]
    : [{ ax: 0, ay: .5 }, { ax: 1, ay: .5 }];
  const pointOf = end => {
    const gate = gates.find(g => g.id === end.id);
    return { x: gate.x + gate.w * end.ax, y: gate.y + gate.h * end.ay };
  };
  const wires = items.filter(item => item.type === "edge").map(w => ({ ...w, from: w.to, to: w.from }));
  const network = logicNetwork(gates, wires, pinsOf, pointOf);
  assert.deepEqual([...network.inputs.values()], ["A", "B"]);
  const input = new Map([...network.inputs.keys()].map(id => [id, 0]));
  assert.equal(stepLogic(network, input, new Map()).values.get(network.nets.get(6)), 1);
  for (const id of input.keys()) input.set(id, 1);
  assert.equal(stepLogic(network, input, new Map()).values.get(network.nets.get(6)), 0);
});

test("D-FFは立ち上がりでDを取り込み、その後は保持する", () => {
  const gates = [{ id: 1, inputs: ["d", "clk", "set", "rst"], kind: "dff", output: "q" }];
  const n = { gates, outputs: new Map([["q", 1]]), connected: new Set(["d", "clk", "rst", "q"]) };
  const i = new Map([["d", 1], ["clk", 0], ["rst", 1]]);
  let result = stepLogic(n, i, new Map());
  assert.equal(result.values.get("q"), undefined);
  i.set("clk", 1);
  result = stepLogic(n, i, result.memory);
  assert.equal(result.values.get("q"), 1);
  i.set("d", 0);
  result = stepLogic(n, i, result.memory);
  assert.equal(result.values.get("q"), 1);
  i.set("rst", 0);
  assert.equal(stepLogic(n, i, result.memory).values.get("q"), 0);
});

test("別名の表記ゆれを吸収し、前後を入れ替えた複数語でも部品を探せる", () => {
  assert.ok(matchesTool("ｍｏｓｆｅｔ  Ｎ", "NMOS MOSFET Nチャネル"));
  assert.ok(!matchesTool("MOSFET 抵抗", "NMOS MOSFET Nチャネル"));
});

test("ソース書き出しでは区切り文字をラベルの文字として扱う", () => {
  const mmd = mermaidSource({ items: [{ id: 1, type: "rect", text: 'A"]\nB --> C' }] });
  assert.equal(mmd.split("\n").length, 3);
  assert.match(mmd, /#34;/);
  const tikz = tikzSource([{ k: "text", x: 0, y: 0, s: "A_1% & $B$", size: 11 }]);
  assert.ok(tikz.includes(String.raw`A\_1\% \& $B$`));
  const math = tikzSource([{ k: "text", x: 0, y: 0, s: "電圧 $V_{in}$ と 5$", size: 11 }]);
  assert.ok(math.includes(String.raw`{電圧 $V_{in}$ と 5\$}`));
});

test("テンプレートの最初の名前は LaTeX で扱いやすい英語にする", () => {
  for (const t of templates) assert.match(t.file, /^[a-z][a-z-]*$/);
});
