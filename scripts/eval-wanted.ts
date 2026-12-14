/** Scripted runs of the game: what each kind of behaviour does to the wanted level and the police response. */
import { act, createWorld, crime, step, type World } from "../src/game/world";
import { placeById } from "../src/game/city";

type Row = { scenario: string; peak_stars: number; units_at_peak: string; seconds_to_clear: number | null; busted: boolean };

function run(name: string, setup: (w: World) => void, hide: { x: number; y: number } | null, maxS = 240): Row {
  const w = createWorld(11);
  setup(w);
  let peak = 0, units = "none", cleared: number | null = null;
  const start = w.t;
  if (hide) { w.player.car = null; w.player.arrestTimer = 0; w.player.pos = hide; }
  for (let i = 0; i < maxS * 10; i++) {
    step(w, { dx: 0, dy: 0 }, 0.1);
    if (w.wanted.stars > peak || (w.wanted.stars === peak && peak > 0 && units === "none")) {
      peak = Math.max(peak, w.wanted.stars);
      const c: Record<string, number> = {}; for (const u of w.units) if (u.mode !== "leave") c[u.kind] = (c[u.kind] ?? 0) + 1;
      units = Object.entries(c).map(([k, v]) => `${v} ${k}`).join(", ") || "none";
    }
    if (w.wanted.peakStars > 0 && w.wanted.stars === 0 && cleared === null && w.wanted.pending.length === 0) { cleared = Math.round(w.t - start); break; }
  }
  return { scenario: name, peak_stars: Math.max(peak, w.wanted.peakStars), units_at_peak: units, seconds_to_clear: cleared, busted: w.player.busted > 0 };
}

const quiet = { x: 1, y: 30 };
const atFountain = (w: World) => { w.player.pos = { x: 24, y: 12 }; };
const nobody = (w: World) => { w.peds.forEach((p) => (p.pos = { x: 30, y: 1 })); };

export function evalWanted(): Row[] {
  return [
    run("Spray paint where nobody can see", (w) => { nobody(w); w.player.pos = { x: 1, y: 30 }; crime(w, "vandalise"); }, null, 20),
    run("Shove Rosa at her cart, seen only by her", (w) => { const r = placeById(w.city, "rosa_cart")!.at; w.player.pos = { x: r.x, y: r.y + 1 }; act(w, "shove"); }, quiet, 60),
    run("Steal a car in front of Officer Malik, then hide", (w) => { atFountain(w); w.cars[0].pos = { x: 23, y: 12 }; act(w, "car"); }, quiet),
    run("Steal a car and ram a police car, then hide", (w) => { atFountain(w); w.cars[0].pos = { x: 23, y: 12 }; act(w, "car"); for (let i = 0; i < 10; i++) step(w, { dx: 0, dy: 0 }, 0.1); crime(w, "ram_police"); }, quiet),
    run("Ram police, knock someone down, run from an arrest, then hide", (w) => { atFountain(w); crime(w, "steal_car"); crime(w, "ram_police"); crime(w, "hit_pedestrian"); crime(w, "flee_officer"); }, quiet),
    run("Everything in front of the police, then hide", (w) => { atFountain(w); for (const c of ["steal_car", "ram_police", "hit_pedestrian", "ram_police", "flee_officer", "ram_police", "ram_police", "hit_pedestrian"] as const) crime(w, c); }, quiet),
    run("Steal a car in front of Malik and stand still", (w) => { atFountain(w); w.cars[0].pos = { x: 23, y: 12 }; act(w, "car"); act(w, "car"); }, null),
  ];
}
