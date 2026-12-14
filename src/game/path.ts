import { City, Pt, W, H, tileAt, walkable, drivable } from "./city";

export type Mode = "foot" | "car";

const ok = (c: City, p: Pt, mode: Mode) => (mode === "car" ? drivable(tileAt(c, p)) : walkable(tileAt(c, p)));

/** A* on the tile grid with 4-way moves. Returns the path from start to goal inclusive, or null. */
export function findPath(c: City, start: Pt, goal: Pt, mode: Mode = "foot"): Pt[] | null {
  if (!ok(c, start, mode) || !ok(c, goal, mode)) return null;
  const key = (p: Pt) => p.y * W + p.x;
  const g = new Map<number, number>([[key(start), 0]]);
  const came = new Map<number, number>();
  const h = (p: Pt) => Math.abs(p.x - goal.x) + Math.abs(p.y - goal.y);
  // Binary heap of [f, key]
  const heap: [number, number][] = [[h(start), key(start)]];
  const push = (n: [number, number]) => {
    heap.push(n);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0]; const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  const goalK = key(goal);
  while (heap.length) {
    const [, k] = pop();
    if (k === goalK) {
      const path: Pt[] = []; let cur: number | undefined = k;
      while (cur !== undefined) { path.push({ x: cur % W, y: Math.floor(cur / W) }); cur = came.get(cur); }
      return path.reverse();
    }
    const p = { x: k % W, y: Math.floor(k / W) };
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: p.x + dx, y: p.y + dy };
      if (n.x < 0 || n.y < 0 || n.x >= W || n.y >= H || !ok(c, n, mode)) continue;
      const ng = g.get(k)! + 1; const nk = key(n);
      if (ng < (g.get(nk) ?? Infinity)) { g.set(nk, ng); came.set(nk, k); push([ng + h(n), nk]); }
    }
  }
  return null;
}

/** Nearest road tile to a point (for cars and police spawning). */
export function nearestRoad(c: City, p: Pt): Pt {
  let best = p, bd = Infinity;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!drivable(tileAt(c, { x, y }))) continue;
    const d = Math.abs(x - p.x) + Math.abs(y - p.y);
    if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}
