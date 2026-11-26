// 既存の作図データと同じ形式で、読み込むたびに編集可能な新しい図を作る。
// file は最初につける名前のもと(LaTeX で扱いやすいよう英語。state1、state2 … になる)。
const shape = (id, type, x, y, text, extra = {}) => ({
  id, type, x, y, text, w: 160, h: 80, fontSize: 22, lw: 1.5, fill: "#ffffff", ...extra,
});
const arrow = (id, from, to, label = "", extra = {}) => ({
  id, type: "edge", from, to, label, style: "straight", arrow: "end", wire: false,
  fontSize: 17, lw: 1.5, ...extra,
});
const at = (id, ax, ay) => ({ id, ax, ay });

export const templates = [
  {
    name: "状態遷移図", file: "state", description: "待機と実行の2状態。開始・停止で切り替わります。",
    items: () => [
      shape(1, "ellipse", 0, 0, "待機"),
      shape(2, "ellipse", 320, 0, "実行"),
      arrow(3, { id: 1 }, { id: 2 }, "開始", { style: "curve", mx: 0, my: -34 }),
      arrow(4, { id: 2 }, { id: 1 }, "停止", { style: "curve", mx: 0, my: 34 }),
    ],
  },
  {
    name: "基本ゲート回路", file: "logic", description: "ANDとNOTをつないだ回路。入力を切り替えて試せます。",
    items: () => {
      const gate = (id, kind, x) => shape(id, "gate", x, 0, "", { kind, w: 120, fontSize: 16 });
      const wire = (id, from, to, label = "") => arrow(id, from, to, label, {
        style: "elbow", arrow: "none", wire: true, points: [],
      });
      return [
        gate(1, "and", 100), gate(2, "not", 300),
        wire(3, { x: 0, y: 20 }, at(1, 0, .25), "A"),
        wire(4, { x: 0, y: 60 }, at(1, 0, .75), "B"),
        wire(5, at(1, 1, .5), at(2, 0, .5)),
        wire(6, at(2, 1, .5), { x: 520, y: 40 }, "Y"),
      ];
    },
  },
  {
    name: "フィードバック系", file: "feedback", description: "比較器・制御器・制御対象を戻り線でつないだブロック図。",
    items: () => [
      shape(1, "rect", 0, 0, "比較器"),
      shape(2, "rect", 260, 0, "制御器"),
      shape(3, "rect", 520, 0, "制御対象"),
      arrow(4, { x: -100, y: 40 }, at(1, 0, .5), "目標値"),
      arrow(5, at(1, 1, .5), at(2, 0, .5), "偏差"),
      arrow(6, at(2, 1, .5), at(3, 0, .5)),
      arrow(7, at(3, 1, .5), { x: 780, y: 40 }, "出力"),
      arrow(8, at(3, .5, 1), at(1, .5, 1), "負帰還", {
        style: "elbow", points: [{ x: 600, y: 180 }, { x: 80, y: 180 }],
      }),
    ],
  },
];
