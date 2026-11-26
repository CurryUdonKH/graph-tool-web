// Dagre はボタンが押されたときにだけ読み込む。
let loading;
export function loadDagre() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("../../vendor/dagre-1.1.5.min.js", import.meta.url).href;
    script.onload = () => resolve(window.dagre);
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error("自動整列を読み込めませんでした"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

// 戻り線(右から左へ戻る矢印)を見分ける。今の位置で左・上にあるものから順にたどり、
// たどっている途中の図形へ戻る矢印を戻り線とみなす。
export function backLinks(nodes, links) {
  const order = [...nodes].sort((a, b) => (a.x - b.x) || (a.y - b.y));
  const out = new Map(order.map(n => [n.id, []]));
  for (const link of links) if (out.has(link.source) && out.has(link.target)) out.get(link.source).push(link);
  const pos = new Map(order.map((n, i) => [n.id, i]));
  for (const list of out.values()) list.sort((a, b) => pos.get(a.target) - pos.get(b.target));
  const state = new Map(), back = new Set();
  const visit = id => {
    state.set(id, "open");
    for (const link of out.get(id)) {
      if (link.source === link.target) continue;
      const s = state.get(link.target);
      if (s === "open") back.add(link.id);
      else if (!s) visit(link.target);
    }
    state.set(id, "done");
  };
  for (const n of order) if (!state.has(n.id)) visit(n.id);
  return back;
}

export function arrange(nodes, links, dagre) {
  const back = backLinks(nodes, links);
  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: "LR", ranksep: 100, nodesep: 60 });
  for (const node of nodes) graph.setNode(String(node.id), { width: node.w, height: node.h });
  const forward = links.filter(link => !back.has(link.id) && link.source !== link.target);
  for (const link of forward) {
    graph.setEdge(String(link.source), String(link.target), { width: link.labelWidth || 0, height: 22 }, String(link.id));
  }
  dagre.layout(graph);
  const positions = new Map(nodes.map(node => [node.id, graph.node(String(node.id))]));
  const routes = new Map(forward.map(link => [link.id,
    graph.edge(String(link.source), String(link.target), String(link.id)).points]));
  return { positions, routes, back };
}
