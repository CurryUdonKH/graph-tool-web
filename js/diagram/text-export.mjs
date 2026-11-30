const mermaidText = text => String(text).replace(/[&#"<>|\r\n`\\]/g, c => {
  if (c === "\r" || c === "\n") return " ";
  return `#${c.charCodeAt(0)};`;
});
import { SYMBOLS } from "./symbols.mjs";

// フロー図の記号は、Mermaid の対応する形で書く(なければ四角)。
const MERMAID_SHAPES = {
  terminator: l => `(["${l}"])`, decision: l => `{"${l}"}`, io: l => `[/"${l}"/]`,
  database: l => `[("${l}")]`, predefined: l => `[["${l}"]]`, ellipse: l => `(["${l}"])`,
};
export function mermaidSource(doc) {
  const items = doc.items;
  const shapes = items.filter(item => !["edge", "dot", "circuit-junction"].includes(item.type));
  const nodes = new Set(shapes.map(item => item.id));
  const states = shapes.length > 0 && shapes.every(item => item.type === "ellipse")
    && items.filter(item => item.type === "edge").every(edge => edge.arrow === "end" && nodes.has(edge.from.id) && nodes.has(edge.to.id));
  const lines = [states ? "stateDiagram-v2" : "flowchart LR"];
  for (const item of shapes) {
    const typeName = item.type === "symbol" ? SYMBOLS[item.kind]?.name : item.kind?.toUpperCase();
    const label = mermaidText(item.text || item.name || typeName || item.type);
    const id = `n${item.id}`;
    const shape = MERMAID_SHAPES[item.type === "symbol" ? item.kind : item.type];
    if (states) lines.push(`  state "${label}" as ${id}`);
    else lines.push(`  ${id}${shape ? shape(label) : `["${label}"]`}`);
  }
  // つながっていない端や接続点にも識別子を付け、配線のつながりを残す。
  const added = new Set();
  for (const edge of items.filter(item => item.type === "edge")) {
    const endNode = side => {
      const end = edge[side];
      const id = end.id == null ? `e${edge.id}_${side}` : `n${end.id}`;
      if (!nodes.has(end.id) && !added.has(id)) {
        added.add(id);
        lines.push(`  ${id}((" "))`);
      }
      return id;
    };
    const from = endNode("from"), to = endNode("to");
    const label = mermaidText(edge.label || "");
    if (states) lines.push(`  ${from} --> ${to}${label ? ` : ${label}` : ""}`);
    else {
      const connector = { both: "<-->", end: "-->", start: "-->", none: "---" }[edge.arrow] || "-->";
      const [a, b] = edge.arrow === "start" ? [to, from] : [from, to];
      lines.push(`  ${a} ${connector}${label ? `|"${label}"|` : ""} ${b}`);
    }
  }
  return lines.join("\n") + "\n";
}

const texText = value => String(value).replace(/[\\{}%$#&_^~]/g, c => ({
  "\\": "\\textbackslash{}", "^": "\\textasciicircum{}", "~": "\\textasciitilde{}",
})[c] || "\\" + c);
// $...$ の中は LaTeX の数式としてそのまま残し、外側の記号だけを文字として扱う。
// 閉じていない $ は数式ではないので、文字の $ として書き出す。
const texLabel = value => String(value).split(/(\$[^$\n]+\$)/).map((part, i) => i % 2 ? part : texText(part)).join("");
const length = value => Number(value.toFixed(3));
const point = (x, y) => `(${length(x)},${length(y)})`;
function pathCommands(commands) {
  let current;
  return commands.map(([kind, ...p]) => {
    if (kind === "Z") return "-- cycle";
    const end = p.slice(-2);
    let prefix = "";
    if (kind === "L") prefix = "-- ";
    if (kind === "C") prefix = `.. controls ${point(...p.slice(0, 2))} and ${point(...p.slice(2, 4))} .. `;
    if (kind === "Q") {
      const a = current.map((v, i) => (v + 2 * p[i]) / 3);
      const b = end.map((v, i) => (v + 2 * p[i]) / 3);
      prefix = `.. controls ${point(...a)} and ${point(...b)} .. `;
    }
    current = end;
    return prefix + point(...end);
  }).join(" ");
}

export function tikzSource(prims) {
  const colors = new Map();
  const namedColor = value => {
    if (!value || value === "none") return "none";
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) return "black";
    let hex = value.slice(1).toUpperCase();
    if (hex.length === 3) hex = [...hex].map(c => c.repeat(2)).join("");
    if (!colors.has(hex)) colors.set(hex, `graphcolor${colors.size + 1}`);
    return colors.get(hex);
  };
  const lines = [];
  for (const p of prims) {
    if (p.k === "image") { lines.push("% 配置画像は含まれません。"); continue; }
    if (p.k === "text") {
      const anchor = [p.va === "top" ? "north" : p.va === "bottom" ? "south" : "",
        p.ha === "left" ? "west" : p.ha === "right" ? "east" : ""].filter(Boolean).join(" ") || "center";
      const font = `\\fontsize{${p.size}bp}{${length(p.size * 1.25)}bp}\\selectfont`;
      const label = String(p.s).split("\n").map(texLabel).join("\\\\");
      lines.push(`  \\node[anchor=${anchor},inner sep=0,outer sep=0,align=center,text=${namedColor(p.color || "#000")},font=${font},rotate=${-(p.rot || 0)}] at ${point(p.x, p.y)} {${label}};`);
      continue;
    }
    const options = [
      `draw=${namedColor(p.stroke || "#000")}`, `fill=${namedColor(p.fill)}`,
      `line width=${p.lw || 0}bp`, "line join=round", "line cap=round",
    ];
    if (p.dash && p.lw > 0) options.push(`dash pattern=on ${p.lw * 5}bp off ${p.lw * 3}bp`);
    let geometry;
    if (p.k === "path") geometry = pathCommands(p.cmds);
    if (p.k === "rect") geometry = `${point(p.x, p.y)} rectangle ${point(p.x + p.w, p.y + p.h)}`;
    if (p.k === "ellipse") geometry = `${point(p.cx, p.cy)} ellipse [x radius=${length(p.rx)}bp,y radius=${length(p.ry)}bp]`;
    if (geometry) lines.push(`  \\path[${options.join(",")}] ${geometry};`);
  }
  return [
    "% プリアンブルに \\usepackage{tikz} を追加してください。",
    "% 日本語を含む図は、日本語に対応した LaTeX(LuaLaTeX など)で組版してください。",
    "% $...$ で書いた数式は、そのまま数式として出しています。",
    "\\begin{tikzpicture}[x=1bp,y=-1bp]",
    ...[...colors].map(([hex, name]) => `  \\definecolor{${name}}{HTML}{${hex}}`),
    ...lines,
    "\\end{tikzpicture}",
    "",
  ].join("\n");
}
