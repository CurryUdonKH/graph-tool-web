// 移動先の辺・中心を、近くの図形の辺・中心にそろえる。
// グリッドにも吸着する場合は、呼び出し側が初期位置にグリッド上の値を渡す。
export function snapToGuides(raw, initial, size, others, tolerance) {
  let x = initial.x, y = initial.y, guideX = null, guideY = null;
  let bestX = tolerance + 1e-9, bestY = tolerance + 1e-9;   // しきい値ちょうども吸着する
  for (const o of others) {
    for (const mine of [0, size.w / 2, size.w]) {
      for (const target of [o.x, o.x + o.w / 2, o.x + o.w]) {
        const d = Math.abs(raw.x + mine - target);
        if (d < bestX) { bestX = d; x = target - mine; guideX = target; }
      }
    }
    for (const mine of [0, size.h / 2, size.h]) {
      for (const target of [o.y, o.y + o.h / 2, o.y + o.h]) {
        const d = Math.abs(raw.y + mine - target);
        if (d < bestY) { bestY = d; y = target - mine; guideY = target; }
      }
    }
  }
  return { x, y, guideX, guideY };
}

// ドラッグの移動量を決める。box は選んだもの全体の外枠、anchor は先頭の図形の左上。
// raw は手の動きどおりの移動量、grid はグリッドに合わせた移動量。edge が真なら縁・中心への整列を優先する。
// 全員に同じ移動量を使うので相対位置は変わらない。先頭の図形の左上が整数になるよう丸める。
export function alignedMove(box, anchor, raw, grid, others, tolerance, edge = true) {
  let dx = grid.dx, dy = grid.dy, guideX = null, guideY = null;
  if (edge) {
    const r = snapToGuides({ x: box.x + raw.dx, y: box.y + raw.dy }, { x: box.x + dx, y: box.y + dy }, box, others, tolerance);
    dx = r.x - box.x; dy = r.y - box.y; guideX = r.guideX; guideY = r.guideY;
  }
  dx = Math.round(anchor.x + dx) - anchor.x; dy = Math.round(anchor.y + dy) - anchor.y;
  return { dx, dy, guideX, guideY };
}
