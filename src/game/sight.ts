import { City, Pt, T, tileAt } from "./city";

/** True when no building tile lies on the straight line between a and b (Bresenham). */
export function lineOfSight(c: City, a: Pt, b: Pt): boolean {
  let x0 = Math.round(a.x), y0 = Math.round(a.y);
  const x1 = Math.round(b.x), y1 = Math.round(b.y);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    if (!(x0 === Math.round(a.x) && y0 === Math.round(a.y)) && !(x0 === x1 && y0 === y1) && tileAt(c, { x: x0, y: y0 }) === T.Building) return false;
    if (x0 === x1 && y0 === y1) return true;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

export function canSee(c: City, from: Pt, to: Pt, range: number, overBuildings = false): boolean {
  if (Math.hypot(from.x - to.x, from.y - to.y) > range) return false;
  return overBuildings || lineOfSight(c, from, to);
}
