// 表示順、分類、別名はここで管理する。記号の描画はそれぞれの部品モデルが担当する。
export const categories = [
  { id: "shape", label: "図形", tools: ["ellipse", "rect", "trap", "poly", "note", "text", "point"] },
  { id: "line", label: "線", tools: ["wire", "straight", "curve", "elbow"] },
  { id: "gate", label: "論理ゲート", tools: ["wire"], quick: "wire" },
  { id: "circuit", label: "電気回路", tools: ["circuit-wire", "circuit-junction"], quick: "circuit-wire" },
];
export const circuitSections = [
  ["基本部品", ["resistor", "resistor_zigzag", "variable_resistor", "capacitor", "inductor", "switch"]],
  ["半導体・増幅", ["opamp", "optocoupler", "diode", "nmos", "pmos"]],
  ["電源・信号", ["battery", "voltage_dc", "voltage_ac", "voltage_triangle", "current_source"]],
  ["接地・接続", ["ground", "circuit-junction"]],
];
export const aliases = {
  ellipse: "状態 円 楕円 state circle",
  rect: "ブロック 長方形 四角 process block rectangle",
  trap: "台形 trapezoid",
  poly: "三角形 ひし形 polygon diamond",
  note: "注釈 コメント annotation",
  text: "ラベル text label",
  point: "座標 点 point",
  straight: "矢印 直線 arrow",
  curve: "曲線 矢印 自己ループ curve",
  elbow: "直角 矢印 折れ線 elbow",
  wire: "論理ゲート 配線 wire",
  "circuit-wire": "電気回路 配線 wire",
  "circuit-junction": "分岐 接続点 junction",
  dff: "フリップフロップ DFF flip flop",
  buf: "バッファ BUF buffer",
  opamp: "オペアンプ コンパレータ op amp comparator",
  optocoupler: "フォトカプラ photocoupler optocoupler PC817",
  resistor_zigzag: "抵抗 resistor",
  battery: "電池 バッテリー battery",
  voltage_triangle: "三角波 信号源 triangle",
  nmos: "NMOS Nチャネル MOSFET",
  pmos: "PMOS Pチャネル MOSFET",
};
const normalize = value => value.normalize("NFKC").trim().toLowerCase();
export function matchesTool(query, searchable) {
  const text = normalize(searchable);
  return normalize(query).split(/\s+/).every(word => text.includes(word));
}
