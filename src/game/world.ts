/**
 * The whole game state and its update step, with no browser code, so tests and the
 * evaluation scripts run the same game the page runs.
 */
import { buildCity, City, dist, Pt, placeById, tileAt, walkable, drivable, T, W, H } from "./city";
import { findPath, nearestRoad } from "./path";
import { NPCS, POLICE_NPCS, npcById } from "./npcs";
import { rng, pick } from "./rng";
import { canSee } from "./sight";
import { commitCrime, CrimeId, CRIMES, newWanted, stepWanted, STAR_THRESHOLDS, WantedState, clearWanted } from "./wanted";
import { moveUnits, reconcile, Unit, unitSees, UNIT_SPECS } from "./police";
import { MemoryStore } from "../ai/memory";
import type { Mission } from "../ai/types";

export const FOOT = 3.5;        // tiles per second
export const CAR = 7.5;
export const PED_SPEED = 1.4;
export const NPC_SIGHT = 6;      // named people and pedestrians notice things this far away
export const ARREST_S = 2;       // seconds an officer must stay next to you
export const ARREST_RANGE = 0.9;
export const GOSSIP_EVERY_S = 20;
export const TIP_CASH = 20;
export const TRUST_VICTIM = -35, TRUST_BYSTANDER = -10, TRUST_TIP = 8, TRUST_MISSION = 20, TRUST_HEARD = -5;

export type Car = { id: string; pos: Pt; color: string; stolen: boolean };
export type Ped = { id: string; pos: Pt; path: Pt[]; dazedUntil: number };
export type Npc = { id: string; pos: Pt; home: Pt; trust: number };
export type LogEntry = { t: number; kind: "crime" | "police" | "npc" | "mission" | "info"; text: string };
export type MissionState = { mission: Mission; startedAt: number; step: number; items: string[]; status: "active" | "passed" | "failed"; reason?: string };

export type World = {
  seed: number; t: number; city: City; r: () => number;
  player: { pos: Pt; car: string | null; cash: number; facing: Pt; speed: number; arrestTimer: number; lastFleeAt: number; busted: number };
  cars: Car[]; peds: Ped[]; npcs: Npc[]; units: Unit[];
  wanted: WantedState; memory: MemoryStore; log: LogEntry[];
  mission: MissionState | null; missionIds: Set<string>;
  lastGossip: number; lastReckless: number; talkedTo: Set<string>;
};

const CAR_COLORS = ["#ff5fa2", "#34d1bf", "#ffd166", "#8b80f9", "#ef476f", "#06d6a0", "#f78c6b", "#4cc9f0"];

export function createWorld(seed = 7): World {
  const city = buildCity(); const r = rng(seed);
  const roads: Pt[] = []; const walk: Pt[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = tileAt(city, { x, y }); if (t === T.Road) roads.push({ x, y }); if (walkable(t) && t !== T.Road) walk.push({ x, y }); }
  const cars: Car[] = Array.from({ length: 10 }, (_, i) => ({ id: `car-${i}`, pos: { ...pick(r, roads) }, color: CAR_COLORS[i % CAR_COLORS.length], stolen: false }));
  const peds: Ped[] = Array.from({ length: 16 }, (_, i) => ({ id: `ped-${i}`, pos: { ...pick(r, walk) }, path: [], dazedUntil: 0 }));
  const npcs: Npc[] = NPCS.map((n) => { const home = placeById(city, n.home)!.at; return { id: n.id, pos: { ...home }, home, trust: n.startTrust }; });
  const start = placeById(city, "laundromat")!.at;
  return {
    seed, t: 0, city, r,
    player: { pos: { x: start.x, y: start.y + 1 }, car: null, cash: 200, facing: { x: 1, y: 0 }, speed: 0, arrestTimer: 0, lastFleeAt: -99, busted: 0 },
    cars, peds, npcs, units: [], wanted: newWanted(), memory: new MemoryStore(), log: [], mission: null, missionIds: new Set(),
    lastGossip: 0, lastReckless: -99, talkedTo: new Set(),
  };
}

export function log(w: World, kind: LogEntry["kind"], text: string) { w.log.push({ t: w.t, kind, text }); if (w.log.length > 200) w.log.shift(); }

export function nearestPlaceName(w: World, p: Pt): string {
  let best = w.city.places[0], bd = Infinity;
  for (const pl of w.city.places) { const d = dist(pl.at, p); if (d < bd) { bd = d; best = pl; } }
  return bd < 4 ? `at ${best.name}` : `near ${best.name}`;
}

export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Who saw something happen at p: police (a unit or Officer Malik), a civilian, or nobody; plus every named person who saw it. */
export function witnesses(w: World, p: Pt): { kind: "police" | "civilian" | "none"; name?: string; npcs: string[] } {
  const npcSaw = w.npcs.filter((n) => canSee(w.city, n.pos, p, NPC_SIGHT)).map((n) => n.id);
  if (w.units.some((u) => canSee(w.city, u.pos, p, UNIT_SPECS[u.kind].sight, UNIT_SPECS[u.kind].overBuildings))) return { kind: "police", name: "a police unit", npcs: npcSaw };
  const cop = npcSaw.find((id) => POLICE_NPCS.has(id));
  if (cop) return { kind: "police", name: npcById(cop)!.name, npcs: npcSaw };
  const named = npcSaw.find((id) => !POLICE_NPCS.has(id));
  if (named) return { kind: "civilian", name: npcById(named)!.name, npcs: npcSaw };
  if (w.peds.some((pd) => pd.dazedUntil <= w.t && canSee(w.city, pd.pos, p, NPC_SIGHT))) return { kind: "civilian", name: "a passer-by", npcs: npcSaw };
  return { kind: "none", npcs: npcSaw };
}

const SEEN_TEXT: Record<CrimeId, (where: string, victim?: string) => string> = {
  shove: (where, victim) => `I saw you shove ${victim ?? "someone"} ${where}.`,
  vandalise: (where) => `I saw you spray graffiti on a wall ${where}.`,
  steal_car: (where) => `I saw you steal a car ${where}.`,
  reckless_driving: (where) => `I saw you tear past the police in a car ${where}.`,
  hit_pedestrian: (where) => `I saw you knock someone down with a car ${where}.`,
  ram_police: (where) => `I saw you ram a police car ${where}.`,
  flee_officer: (where) => `I saw you run from the police ${where}.`,
  reported_by_npc: (where) => `Someone reported you to the police ${where}.`,
};

const IMPORTANCE: Record<CrimeId, number> = { shove: 7, vandalise: 5, steal_car: 7, reckless_driving: 4, hit_pedestrian: 9, ram_police: 8, flee_officer: 6, reported_by_npc: 5 };

/** Commit a crime at the player's position: work out witnesses, add heat, and give every named witness a memory of it. */
export function crime(w: World, id: CrimeId, victimNpc?: string): void {
  const at = { ...w.player.pos };
  const seen = witnesses(w, at);
  const rec = commitCrime(w.wanted, id, w.t, at, seen.kind, seen.name);
  const where = nearestPlaceName(w, at);
  const victimName = victimNpc ? npcById(victimNpc)!.name : undefined;
  for (const nid of seen.npcs) {
    const npc = w.npcs.find((n) => n.id === nid)!;
    if (nid === victimNpc) continue;
    w.memory.add(nid, w.t, "witnessed", SEEN_TEXT[id](where, victimName), IMPORTANCE[id]);
    npc.trust = Math.max(-100, npc.trust + TRUST_BYSTANDER);
  }
  if (victimNpc) {
    const npc = w.npcs.find((n) => n.id === victimNpc)!;
    w.memory.add(victimNpc, w.t, "witnessed", `You shoved me ${where}. It hurt, and I have not forgotten it.`, 9);
    npc.trust = Math.max(-100, npc.trust + TRUST_VICTIM);
  }
  const who = seen.kind === "none" ? "nobody saw it" : seen.kind === "police" ? `${seen.name} saw it` : `${seen.name} saw it and is calling the police`;
  log(w, "crime", `You ${CRIMES[id].label} ${where}; ${who}${rec.heat && seen.kind === "police" ? ` (+${rec.heat} heat)` : ""}.`);
}

export type Action = "shove" | "vandalise" | "car" | "tip";

/** A key press from the player. Returns a short message for the page, or null. */
export function act(w: World, a: Action): string | null {
  const p = w.player;
  if (a === "car") {
    if (p.car) { const car = w.cars.find((c) => c.id === p.car)!; p.car = null; p.speed = 0; p.pos = { ...car.pos }; nudgeOffRoad(w); return "You got out of the car."; }
    const car = w.cars.filter((c) => dist(c.pos, p.pos) < 1.6).sort((a2, b) => dist(a2.pos, p.pos) - dist(b.pos, p.pos))[0];
    if (!car) return "No car close enough.";
    p.car = car.id; p.pos = { ...car.pos };
    if (!car.stolen) { car.stolen = true; crime(w, "steal_car"); }
    return "You got into the car.";
  }
  if (p.car) return "Get out of the car first.";
  if (a === "shove") {
    const npc = w.npcs.filter((n) => dist(n.pos, p.pos) < 1.6).sort((x, y) => dist(x.pos, p.pos) - dist(y.pos, p.pos))[0];
    const ped = w.peds.filter((d) => d.dazedUntil <= w.t && dist(d.pos, p.pos) < 1.6)[0];
    if (!npc && !ped) return "Nobody close enough to shove.";
    if (npc) { crime(w, "shove", npc.id); return `You shoved ${npcById(npc.id)!.name}.`; }
    ped!.dazedUntil = w.t + 3; crime(w, "shove"); return "You shoved a passer-by.";
  }
  if (a === "vandalise") {
    const x = Math.round(p.pos.x), y = Math.round(p.pos.y);
    const wall = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(w.city, { x: x + dx, y: y + dy }) === T.Building);
    if (!wall) return "Stand next to a building to spray it.";
    crime(w, "vandalise"); return "You sprayed a tag on the wall.";
  }
  if (a === "tip") {
    const npc = w.npcs.filter((n) => dist(n.pos, p.pos) < 1.6)[0];
    if (!npc) return "Nobody close enough to tip.";
    if (p.cash < TIP_CASH) return "You cannot afford a tip.";
    p.cash -= TIP_CASH; npc.trust = Math.min(100, npc.trust + TRUST_TIP);
    w.memory.add(npc.id, w.t, "favour", `You tipped me ${TIP_CASH} dollars ${nearestPlaceName(w, npc.pos)}. That was kind.`, 4);
    log(w, "npc", `You tipped ${npcById(npc.id)!.name} $${TIP_CASH}.`);
    return `You tipped ${npcById(npc.id)!.name} $${TIP_CASH}.`;
  }
  return null;
}

function nudgeOffRoad(w: World) {
  const p = w.player.pos;
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const q = { x: Math.round(p.x) + dx, y: Math.round(p.y) + dy }; if (walkable(tileAt(w.city, q)) && tileAt(w.city, q) !== T.Road) { w.player.pos = q; return; } }
}

export function nearbyNpc(w: World, range = 1.8): Npc | undefined {
  return w.npcs.filter((n) => dist(n.pos, w.player.pos) < range).sort((a, b) => dist(a.pos, w.player.pos) - dist(b.pos, w.player.pos))[0];
}

/** Move the player by input (dx, dy in -1..1) for dt seconds, sliding along walls. */
function movePlayer(w: World, dx: number, dy: number, dt: number) {
  const p = w.player;
  const len = Math.hypot(dx, dy);
  if (!len) { p.speed = 0; return; }
  const speed = p.car ? CAR : FOOT;
  p.facing = { x: dx / len, y: dy / len };
  const ok = (q: Pt) => { const t = tileAt(w.city, { x: Math.round(q.x), y: Math.round(q.y) }); return p.car ? drivable(t) : walkable(t); };
  const step = speed * dt;
  const nx = { x: p.pos.x + (dx / len) * step, y: p.pos.y };
  if (ok(nx)) p.pos = nx;
  const ny = { x: p.pos.x, y: p.pos.y + (dy / len) * step };
  if (ok(ny)) p.pos = ny;
  p.speed = speed;
  if (p.car) { const car = w.cars.find((c) => c.id === p.car)!; car.pos = { ...p.pos }; }
}

function movePeds(w: World, dt: number) {
  for (const d of w.peds) {
    if (d.dazedUntil > w.t) continue;
    if (!d.path.length) {
      const goal = { x: Math.round(d.pos.x + (w.r() * 12 - 6)), y: Math.round(d.pos.y + (w.r() * 12 - 6)) };
      const t = tileAt(w.city, goal);
      if (walkable(t) && t !== T.Road) d.path = findPath(w.city, { x: Math.round(d.pos.x), y: Math.round(d.pos.y) }, goal, "foot") ?? [];
      continue;
    }
    let budget = PED_SPEED * dt;
    while (budget > 0 && d.path.length) {
      const n = d.path[0]; const dd = dist(d.pos, n);
      if (dd <= budget) { d.pos = { ...n }; d.path.shift(); budget -= dd; }
      else { d.pos = { x: d.pos.x + ((n.x - d.pos.x) / dd) * budget, y: d.pos.y + ((n.y - d.pos.y) / dd) * budget }; budget = 0; }
    }
  }
}

/** Named people tell each other about you. */
function gossip(w: World) {
  if (w.t - w.lastGossip < GOSSIP_EVERY_S) return;
  w.lastGossip = w.t;
  for (const teller of w.npcs) {
    const m = w.memory.gossip(teller.id, w.t);
    if (!m || m.importance < 5) continue;
    const listeners = w.npcs.filter((n) => n.id !== teller.id && !w.memory.heardAlready(n.id, m.id));
    if (!listeners.length) continue;
    const to = pick(w.r, listeners);
    const tellerName = npcById(teller.id)!.name;
    const retold = m.text.replace(/^I saw you/, "they saw you").replace(/^You /, "you ").replace(/\bme\b/g, "them").replace(/\bI have\b/g, "they have").replace(/\bIt hurt\b/, "it hurt");
    w.memory.add(to.id, w.t, "heard", `${tellerName} told me ${retold}`, m.importance - 2, "player", m.id);
    m.told = (m.told ?? 0) + 1;
    if (m.kind === "witnessed") to.trust = Math.max(-100, to.trust + TRUST_HEARD);
    log(w, "npc", `${tellerName} told ${npcById(to.id)!.name} about you.`);
  }
}

/**
 * Arrest and resisting it. An officer next to you while you are on foot (or stopped in a car)
 * fills the arrest bar; ARREST_S seconds of it and you are busted. Breaking away from an
 * officer who had started to arrest you is a crime of its own.
 */
function policeContact(w: World, dt: number) {
  const p = w.player;
  if (w.wanted.stars === 0) { p.arrestTimer = 0; return; }
  const near = w.units.some((u) => u.kind !== "helicopter" && dist(u.pos, p.pos) < ARREST_RANGE);
  const slow = !p.car || p.speed < 1;
  if (near && slow) {
    p.arrestTimer += dt;
    if (p.arrestTimer >= ARREST_S) bust(w);
    return;
  }
  if (p.arrestTimer <= 0) return;
  const escaped = w.units.every((u) => u.kind === "helicopter" || dist(u.pos, p.pos) > 2.5);
  if (escaped && p.arrestTimer >= 0.5 && w.t - p.lastFleeAt > 15) { p.lastFleeAt = w.t; p.arrestTimer = 0; crime(w, "flee_officer"); return; }
  p.arrestTimer = escaped ? 0 : Math.max(0, p.arrestTimer - dt);
}

function bust(w: World) {
  const p = w.player;
  const fine = Math.max(100, Math.round(p.cash * 0.1));
  p.cash = Math.max(0, p.cash - fine);
  if (p.car) p.car = null;
  p.pos = { ...placeById(w.city, "police_hq")!.at, y: placeById(w.city, "police_hq")!.at.y + 1 };
  p.arrestTimer = 0; p.busted++;
  clearWanted(w.wanted);
  log(w, "police", `Busted. You paid a $${fine} fine and walked out of Police HQ.`);
  if (w.mission?.status === "active") failMission(w, "you were arrested");
}

function carCollisions(w: World) {
  const p = w.player;
  if (!p.car || p.speed < 4) return;
  for (const d of w.peds) if (d.dazedUntil <= w.t && dist(d.pos, p.pos) < 0.7) { d.dazedUntil = w.t + 10; crime(w, "hit_pedestrian"); }
  for (const u of w.units) if (u.kind !== "helicopter" && dist(u.pos, p.pos) < 0.8 && !(u as Unit & { rammedAt?: number }).rammedAt) { (u as Unit & { rammedAt?: number }).rammedAt = w.t; crime(w, "ram_police"); }
  if (w.wanted.stars === 0 && w.t - w.lastReckless > 10) {
    const cop = w.units.some((u) => dist(u.pos, p.pos) < 5) || w.npcs.some((n) => POLICE_NPCS.has(n.id) && dist(n.pos, p.pos) < 5);
    if (cop) { w.lastReckless = w.t; crime(w, "reckless_driving"); }
  }
}

/* ---------- missions ---------- */

export function startMission(w: World, m: Mission): void {
  w.mission = { mission: m, startedAt: w.t, step: 0, items: [], status: "active" };
  w.missionIds.add(m.id);
  if (m.start_wanted > w.wanted.stars) {
    w.wanted.heat = STAR_THRESHOLDS[m.start_wanted - 1];
    w.wanted.stars = m.start_wanted; w.wanted.peakStars = Math.max(w.wanted.peakStars, m.start_wanted);
    w.wanted.lastSeenAt = w.t; w.wanted.lastKnown = { ...w.player.pos };
  }
  log(w, "mission", `Mission started: ${m.title}.`);
}

function failMission(w: World, reason: string) {
  if (!w.mission) return;
  w.mission.status = "failed"; w.mission.reason = reason;
  log(w, "mission", `Mission failed: ${reason}.`);
}

export function objectiveText(w: World, ms: MissionState): string {
  const o = ms.mission.objectives[ms.step];
  if (!o) return "Done";
  const name = (id: string) => placeById(w.city, id)?.name ?? id;
  switch (o.type) {
    case "goto": return `Go to ${name(o.place)}`;
    case "drive": return `Drive a car to ${name(o.place)}`;
    case "talk": return `Talk to ${npcById(o.npc)?.name}`;
    case "pickup": return `Pick up the ${o.item} at ${name(o.place)}`;
    case "deliver": return `Deliver the ${o.item} to ${name(o.place)}`;
    case "evade": return "Lose the police";
  }
}

export function missionTarget(w: World): Pt | null {
  const ms = w.mission; if (!ms || ms.status !== "active") return null;
  const o = ms.mission.objectives[ms.step]; if (!o) return null;
  if (o.type === "evade") return null;
  if (o.type === "talk") return w.npcs.find((n) => n.id === o.npc)!.pos;
  return placeById(w.city, o.place)!.at;
}

function stepMission(w: World) {
  const ms = w.mission; if (!ms || ms.status !== "active") return;
  const m = ms.mission;
  if (w.t - ms.startedAt > m.time_limit_s) return failMission(w, "time ran out");
  if (w.wanted.stars > m.max_wanted) return failMission(w, `the wanted level went above ${m.max_wanted}`);
  const o = m.objectives[ms.step];
  const here = (id: string) => dist(placeById(w.city, id)!.at, w.player.pos) < 1.6;
  let done = false;
  if (o.type === "goto") done = here(o.place);
  else if (o.type === "drive") done = here(o.place) && !!w.player.car;
  else if (o.type === "talk") done = w.talkedTo.has(o.npc);
  else if (o.type === "pickup") { done = here(o.place); if (done) ms.items.push(o.item); }
  else if (o.type === "deliver") { done = here(o.place) && ms.items.includes(o.item); if (done) ms.items.splice(ms.items.indexOf(o.item), 1); }
  else if (o.type === "evade") done = w.wanted.stars === 0;
  if (!done) return;
  log(w, "mission", `Done: ${objectiveText(w, ms)}.`);
  ms.step++; w.talkedTo.clear();
  if (ms.step >= m.objectives.length) {
    ms.status = "passed"; w.player.cash += m.reward.cash;
    const giver = w.npcs.find((n) => n.id === m.giver)!;
    giver.trust = Math.min(100, giver.trust + TRUST_MISSION);
    w.memory.add(m.giver, w.t, "favour", `You finished the job "${m.title}" for me and did it right.`, 7);
    log(w, "mission", `Mission passed: ${m.title}. +$${m.reward.cash}.`);
  }
}

/** Mark that the player talked to an NPC (for talk objectives). */
export function talked(w: World, npc: string) { w.talkedTo.add(npc); }

/* ---------- main step ---------- */

export type Input = { dx: number; dy: number };

export function step(w: World, input: Input, dt: number): void {
  w.t += dt;
  movePlayer(w, input.dx, input.dy, dt);
  movePeds(w, dt);
  carCollisions(w);
  const before = w.wanted.stars;
  const visible = w.units.some((u) => unitSees(w.city, u, w.player.pos)) || (w.wanted.stars > 0 && w.npcs.some((n) => POLICE_NPCS.has(n.id) && canSee(w.city, n.pos, w.player.pos, NPC_SIGHT)));
  stepWanted(w.wanted, w.t, dt, w.player.pos, visible);
  const rec = reconcile(w.city, w.units, w.wanted.stars, w.wanted.lastKnown);
  w.units = rec.units;
  if (rec.spawned.length) log(w, "police", `Dispatch: ${rec.spawned.map((u) => UNIT_SPECS[u.kind].label).join(", ")} sent for ${w.wanted.stars} star${w.wanted.stars === 1 ? "" : "s"}.`);
  if (rec.recalled.length) log(w, "police", `${rec.recalled.length} unit${rec.recalled.length === 1 ? "" : "s"} called off.`);
  if (w.wanted.stars !== before) log(w, "police", w.wanted.stars > before ? `Wanted level up: ${w.wanted.stars} star${w.wanted.stars === 1 ? "" : "s"}.` : w.wanted.stars === 0 ? "The police lost you. Wanted level cleared." : `Wanted level down: ${w.wanted.stars} star${w.wanted.stars === 1 ? "" : "s"}.`);
  moveUnits(w.city, w.units, w.player.pos, visible, w.wanted.lastKnown, w.t, dt, w.r);
  policeContact(w, dt);
  gossip(w);
  stepMission(w);
}

/** Apply what an NPC decided to do after a conversation. */
export function applyNpcAction(w: World, npcId: string, action: string, playerLine: string, say: string): void {
  const name = npcById(npcId)!.name;
  w.memory.add(npcId, w.t, "conversation", `You said to me: "${playerLine.slice(0, 120)}". I answered: "${say.slice(0, 160)}"`, 3);
  talked(w, npcId);
  if (action === "call_police") {
    commitCrime(w.wanted, "reported_by_npc", w.t, w.player.pos, "police", name);
    log(w, "police", `${name} called the police on you.`);
  }
}

export { nearestRoad };
