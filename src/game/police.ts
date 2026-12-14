/**
 * The police response: how many units of which kind the current star level calls for,
 * and how each unit moves. Units chase the player while they can see them, drive to the
 * last place the player was seen when they cannot, and search around it.
 */
import { City, Pt, placeById, dist } from "./city";
import { findPath, nearestRoad } from "./path";
import { canSee } from "./sight";

export type UnitKind = "patrol" | "roadblock" | "helicopter" | "swat";

export const UNIT_SPECS: Record<UnitKind, { speed: number; sight: number; overBuildings: boolean; label: string; onRoads: boolean }> = {
  patrol: { speed: 6.5, sight: 7, overBuildings: false, label: "patrol car", onRoads: true },
  roadblock: { speed: 0, sight: 6, overBuildings: false, label: "roadblock", onRoads: true },
  helicopter: { speed: 5, sight: 11, overBuildings: true, label: "helicopter", onRoads: false },
  swat: { speed: 7.5, sight: 7, overBuildings: false, label: "SWAT van", onRoads: true },
};

/** The response for each star level. This is the "proportional" part, in one table. */
export const DISPATCH: Record<number, Partial<Record<UnitKind, number>>> = {
  0: {},
  1: { patrol: 1 },
  2: { patrol: 2 },
  3: { patrol: 3, roadblock: 1 },
  4: { patrol: 4, roadblock: 1, helicopter: 1 },
  5: { patrol: 4, roadblock: 2, helicopter: 1, swat: 2 },
};

/** Officers leave the car and run the last few tiles to reach someone off the road. */
export const FOOT_CHASE_RANGE = 3;
export const OFFICER_FOOT_SPEED = 4.4;

export type Unit = { id: string; kind: UnitKind; pos: Pt; path: Pt[]; mode: "chase" | "search" | "travel" | "hold" | "leave"; target: Pt | null; searchUntil: number };

let counter = 0;

export function unitsWanted(stars: number): Record<UnitKind, number> {
  const d = DISPATCH[Math.max(0, Math.min(5, stars))];
  return { patrol: d.patrol ?? 0, roadblock: d.roadblock ?? 0, helicopter: d.helicopter ?? 0, swat: d.swat ?? 0 };
}

/**
 * Bring the unit list in line with the star level: spawn missing units at Police HQ
 * (roadblocks ahead of the last known position), send surplus units home.
 * Returns the ids of units spawned and sent home, for the event log.
 */
export function reconcile(c: City, units: Unit[], stars: number, lastKnown: Pt | null): { units: Unit[]; spawned: Unit[]; recalled: Unit[] } {
  const want = unitsWanted(stars);
  const hq = nearestRoad(c, placeById(c, "police_hq")!.at);
  const spawned: Unit[] = [], recalled: Unit[] = [];
  const keep: Unit[] = [];
  for (const kind of Object.keys(want) as UnitKind[]) {
    const have = units.filter((u) => u.kind === kind && u.mode !== "leave");
    have.slice(0, want[kind]).forEach((u) => keep.push(u));
    have.slice(want[kind]).forEach((u) => { u.mode = "leave"; u.target = hq; u.path = []; recalled.push(u); keep.push(u); });
    for (let i = have.length; i < want[kind]; i++) {
      let pos: Pt = { ...hq };
      if (kind === "roadblock" && lastKnown) {
        // Place the roadblock on a road a few tiles from the last known position.
        const offset = [{ x: 5, y: 0 }, { x: -5, y: 0 }, { x: 0, y: 5 }, { x: 0, y: -5 }][(counter + i) % 4];
        pos = nearestRoad(c, { x: lastKnown.x + offset.x, y: lastKnown.y + offset.y });
      }
      if (kind === "helicopter") pos = { x: placeById(c, "police_hq")!.at.x, y: placeById(c, "police_hq")!.at.y };
      const u: Unit = { id: `${kind}-${++counter}`, kind, pos, path: [], mode: kind === "roadblock" ? "hold" : "travel", target: lastKnown ? { ...lastKnown } : null, searchUntil: 0 };
      spawned.push(u); keep.push(u);
    }
  }
  // Units that were already leaving and are home disappear.
  const final = keep.filter((u) => !(u.mode === "leave" && dist(u.pos, hq) < 0.6));
  return { units: final, spawned, recalled };
}

export function unitSees(c: City, u: Unit, player: Pt): boolean {
  const s = UNIT_SPECS[u.kind];
  return canSee(c, u.pos, player, s.sight, s.overBuildings);
}

function stepToward(u: Unit, goal: Pt, speed: number, dt: number) {
  const dx = goal.x - u.pos.x, dy = goal.y - u.pos.y;
  const d = Math.hypot(dx, dy);
  const move = speed * dt;
  if (d <= move) { u.pos = { ...goal }; return true; }
  u.pos = { x: u.pos.x + (dx / d) * move, y: u.pos.y + (dy / d) * move };
  return false;
}

/** Move every unit for dt seconds. r is a random source for search wandering. */
export function moveUnits(c: City, units: Unit[], player: Pt, playerVisible: boolean, lastKnown: Pt | null, t: number, dt: number, r: () => number) {
  for (const u of units) {
    const spec = UNIT_SPECS[u.kind];
    if (spec.speed === 0) continue;
    if (u.mode !== "leave") {
      if (playerVisible && unitSees(c, u, player)) { u.mode = "chase"; u.target = { ...player }; }
      else if (u.mode === "chase") { u.mode = "travel"; u.target = lastKnown ? { ...lastKnown } : null; u.path = []; }
      else if (u.mode === "travel" && lastKnown && (!u.target || dist(u.target, lastKnown) > 1)) { u.target = { ...lastKnown }; u.path = []; }
    }
    if (!u.target) continue;
    if (u.mode === "chase" && spec.onRoads && dist(u.pos, player) < FOOT_CHASE_RANGE) { stepToward(u, player, OFFICER_FOOT_SPEED, dt); u.path = []; continue; }
    if (!spec.onRoads) { if (stepToward(u, u.target, spec.speed, dt) && u.mode === "travel") { u.mode = "search"; u.searchUntil = t + 8; } continue; }
    const goal = nearestRoad(c, { x: Math.round(u.target.x), y: Math.round(u.target.y) });
    const here = { x: Math.round(u.pos.x), y: Math.round(u.pos.y) };
    const last = u.path[u.path.length - 1];
    if (!u.path.length || !last || last.x !== goal.x || last.y !== goal.y) {
      const start = nearestRoad(c, here);
      u.path = findPath(c, start, goal, "car") ?? [];
      if (u.path.length && u.path[0].x === here.x && u.path[0].y === here.y) u.path.shift();
    }
    let budget = spec.speed * dt;
    while (budget > 0 && u.path.length) {
      const next = u.path[0];
      const d = dist(u.pos, next);
      if (d <= budget) { u.pos = { ...next }; u.path.shift(); budget -= d; }
      else { stepToward(u, next, budget, 1); budget = 0; }
    }
    if (!u.path.length && u.mode === "travel") { u.mode = "search"; u.searchUntil = t + 8; }
    if (u.mode === "search" && u.path.length === 0) {
      // Pick a nearby road tile to look around.
      const base = lastKnown ?? u.pos;
      u.target = { x: base.x + (r() * 10 - 5), y: base.y + (r() * 10 - 5) };
    }
  }
}
