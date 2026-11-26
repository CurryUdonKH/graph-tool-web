const known = value => value === 0 || value === 1;
const invert = value => known(value) ? 1 - value : undefined;

function gateValue(kind, inputs) {
  const complete = inputs.every(known);
  switch (kind) {
    case "and": case "nand": {
      const value = inputs.includes(0) ? 0 : complete ? 1 : undefined;
      return kind === "and" ? value : invert(value);
    }
    case "or": case "nor": {
      const value = inputs.includes(1) ? 1 : complete ? 0 : undefined;
      return kind === "or" ? value : invert(value);
    }
    case "xor": case "xnor": {
      const value = complete ? inputs.reduce((a, b) => a ^ b, 0) : undefined;
      return kind === "xor" ? value : invert(value);
    }
    case "not": return invert(inputs[0]);
    case "buf": return inputs[0];
  }
}

// 端点と端子が共有する信号をまとめる。途中で交差するだけの線は別の信号。
export function logicNetwork(gates, wires, pinsOf, pointOf) {
  const parent = new Map();
  const root = key => {
    if (!parent.has(key)) parent.set(key, key);
    let r = key;
    while (parent.get(r) !== r) r = parent.get(r);
    while (parent.get(key) !== r) {
      const next = parent.get(key);
      parent.set(key, r);
      key = next;
    }
    return r;
  };
  const pinKey = ({ x, y }) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  // フリー端を重ねただけでは接続しない。接続点や実際のゲート端子でつなぐ。
  const endpoints = wires.map(w => [w, ...["from", "to"].map(side => {
    const end = w[side];
    return end.id == null ? `free:${w.id}:${side}` : pinKey(pointOf(end));
  })]);
  for (const [, a, b] of endpoints) parent.set(root(a), root(b));

  const outputs = new Map(), inputNets = new Set();
  const gateList = gates.map(g => {
    const pins = pinsOf(g).map(pin => root(pinKey({ x: g.x + pin.ax * g.w, y: g.y + pin.ay * g.h })));
    const outputIndex = g.kind === "dff" ? 2 : pins.length - 1;
    const output = pins[outputIndex];
    const inputs = pins.filter((_, i) => i !== outputIndex);
    inputs.forEach(id => inputNets.add(id));
    outputs.set(output, (outputs.get(output) || 0) + 1);
    return { id: g.id, kind: g.kind || "and", output, inputs };
  });
  const inputs = new Map(), nets = new Map();
  for (const [wire, a, b] of endpoints) {
    const net = root(a);
    nets.set(wire.id, net);
    if (outputs.has(net) || !inputNets.has(net) || inputs.has(net)) continue;
    if (a.startsWith("free:") || b.startsWith("free:")) inputs.set(net, wire.label || `入力 ${inputs.size + 1}`);
  }
  return { gates: gateList, outputs, inputs, nets, connected: new Set(nets.values()) };
}

export function evaluateLogic(network, external, memory) {
  const values = new Map(external);
  const reading = gate => gate.inputs.map(id => values.get(id));
  const drive = (gate, value) => {
    if (network.outputs.get(gate.output) !== 1 || !known(value) || values.has(gate.output)) return false;
    values.set(gate.output, value);
    return true;
  };
  const unconnected = id => !network.connected.has(id) && !network.outputs.has(id);
  const control = (gate, index) => unconnected(gate.inputs[index]) ? 1 : values.get(gate.inputs[index]);
  let changed = true;
  // 値が分かった信号だけを順に伝える。駆動元が複数ある線や未解決のループは不定。
  while (changed) {
    changed = false;
    for (const gate of network.gates) {
      let value;
      if (gate.kind !== "dff") value = gateValue(gate.kind, reading(gate));
      else {
        const set = control(gate, 2), reset = control(gate, 3);
        if (set === 0 && reset === 1) value = 1;
        else if (reset === 0 && set === 1) value = 0;
        else if (set === 1 && reset === 1) value = memory.get(gate.id)?.q;
      }
      if (drive(gate, value)) changed = true;
    }
  }
  return { values, control };
}

// 操作1回につき、すべての D-FF が同じ時点の D と CLK を読む。
export function stepLogic(network, inputs, memory) {
  const { values, control } = evaluateLogic(network, inputs, memory);
  const next = new Map();
  for (const gate of network.gates.filter(g => g.kind === "dff")) {
    const previous = memory.get(gate.id);
    const clock = values.get(gate.inputs[1]), set = control(gate, 2), reset = control(gate, 3);
    let q = values.get(gate.output);
    if (set === 1 && reset === 1 && previous?.clock === 0 && clock === 1) q = values.get(gate.inputs[0]);
    next.set(gate.id, { q, clock });
  }
  return { memory: next, values: evaluateLogic(network, inputs, next).values };
}
