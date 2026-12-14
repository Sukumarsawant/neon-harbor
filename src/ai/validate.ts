/**
 * Mission validation in two layers.
 * 1. JSON Schema (schemas/mission.schema.json) with Ajv: shape, types, enums, ranges.
 * 2. Semantic rules that make a mission playable in this city, each with a rule id:
 *    S1 every pickup is delivered later, and every delivery has an earlier pickup
 *    S2 an "evade" objective needs the police on you: start_wanted >= 1
 *    S3 max_wanted is at least start_wanted
 *    S4 the first objective is not the giver's own spot or the giver themself
 *    S5 no two identical objectives in a row
 *    S6 every place is reachable on foot from the giver
 *    S7 the time limit is at least 1.2 x the estimated time to finish
 *    S8 reward is between 100 and 1000 cash per difficulty point
 *    S9 the mission id is not already used
 *  Warnings (playable, but worth a look): W1 the briefing does not name a place the mission
 *  sends you to; W2 the time limit is over 6 x the estimate.
 */
import Ajv2020 from "ajv/dist/2020";
import schema from "../../schemas/mission.schema.json";
import { City, Pt, placeById } from "../game/city";
import { findPath, nearestRoad } from "../game/path";
import { npcById } from "../game/npcs";
import type { Issue, Mission, Objective, Validation } from "./types";

export const FOOT_SPEED = 3.5; // tiles per second, the same as the game's (a test checks)
export const CAR_SPEED = 7.5;
export const FIND_CAR_S = 10;
export const TALK_S = 5;
export const HANDLE_S = 2;
export const EVADE_BASE_S = 20;
export const EVADE_PER_STAR_S = 10;
export const TIME_MARGIN = 1.2;
export const LOOSE_FACTOR = 6;

const ajv = new Ajv2020({ allErrors: true, strict: true });
const checkSchema = ajv.compile(schema);

export function placeOf(c: City, o: Objective): Pt | null {
  if (o.type === "evade") return null;
  if (o.type === "talk") { const n = npcById(o.npc); return n ? placeById(c, n.home)?.at ?? null : null; }
  return placeById(c, o.place)?.at ?? null;
}

/** Seconds a steady player needs to finish the mission (the S7 estimate). */
export function estimateSeconds(c: City, m: Mission): number | null {
  const giverHome = placeById(c, npcById(m.giver)?.home ?? "")?.at;
  if (!giverHome) return null;
  let cur = giverHome; let total = 0;
  const lastDrive = m.objectives.map((o) => o.type).lastIndexOf("drive");
  let haveCar = false;
  for (let i = 0; i < m.objectives.length; i++) {
    const o = m.objectives[i];
    if (o.type === "evade") { total += EVADE_BASE_S + EVADE_PER_STAR_S * Math.max(m.start_wanted, 1); continue; }
    const to = placeOf(c, o);
    if (!to) return null;
    const byCar = i <= lastDrive;
    if (byCar && !haveCar) { total += FIND_CAR_S; haveCar = true; }
    const path = byCar ? findPath(c, nearestRoad(c, cur), nearestRoad(c, to), "car") : findPath(c, cur, to, "foot");
    if (!path) return null;
    total += (path.length - 1) / (byCar ? CAR_SPEED : FOOT_SPEED);
    total += o.type === "talk" ? TALK_S : o.type === "goto" || o.type === "drive" ? 0 : HANDLE_S;
    cur = to;
  }
  return Math.ceil(total);
}

export function validateMission(c: City, data: unknown, usedIds: Set<string> = new Set()): Validation {
  const errors: Issue[] = []; const warnings: Issue[] = [];
  if (!checkSchema(data)) {
    for (const e of checkSchema.errors ?? []) errors.push({ path: e.instancePath || "/", message: `schema: ${e.message}${e.params && "allowedValues" in e.params ? ` (${(e.params as { allowedValues: unknown[] }).allowedValues.join(", ")})` : ""}` });
    return { ok: false, errors: dedupe(errors), warnings, estimate_s: null };
  }
  const m = data as Mission;
  const giver = npcById(m.giver)!;
  const giverHome = placeById(c, giver.home)!.at;

  // S1
  const holding = new Map<string, number>();
  m.objectives.forEach((o, i) => {
    if (o.type === "pickup") holding.set(o.item, (holding.get(o.item) ?? 0) + 1);
    if (o.type === "deliver") {
      if (!holding.get(o.item)) errors.push({ path: `/objectives/${i}`, message: `S1: delivers "${o.item}" but nothing picked it up earlier` });
      else holding.set(o.item, holding.get(o.item)! - 1);
    }
  });
  for (const [item, n] of holding) if (n > 0) errors.push({ path: "/objectives", message: `S1: picks up "${item}" but never delivers it` });
  // S2
  m.objectives.forEach((o, i) => { if (o.type === "evade" && m.start_wanted < 1) errors.push({ path: `/objectives/${i}`, message: "S2: evade needs start_wanted of at least 1" }); });
  // S3
  if (m.max_wanted < m.start_wanted) errors.push({ path: "/max_wanted", message: `S3: max_wanted ${m.max_wanted} is below start_wanted ${m.start_wanted}, so the mission fails at once` });
  // S4
  const first = m.objectives[0];
  if ((first.type === "talk" && first.npc === m.giver) || ((first.type === "goto" || first.type === "drive") && first.place === giver.home))
    errors.push({ path: "/objectives/0", message: "S4: the first objective is where the mission starts" });
  // S5
  for (let i = 1; i < m.objectives.length; i++)
    if (JSON.stringify(m.objectives[i]) === JSON.stringify(m.objectives[i - 1])) errors.push({ path: `/objectives/${i}`, message: "S5: same objective twice in a row" });
  // S6
  m.objectives.forEach((o, i) => {
    const p = placeOf(c, o);
    if (p && !findPath(c, giverHome, p, "foot")) errors.push({ path: `/objectives/${i}`, message: "S6: cannot be reached on foot from the giver" });
  });
  // S7
  const est = estimateSeconds(c, m);
  if (est !== null && m.time_limit_s < Math.ceil(est * TIME_MARGIN))
    errors.push({ path: "/time_limit_s", message: `S7: ${m.time_limit_s}s is too short; a steady player needs about ${est}s, so allow at least ${Math.ceil(est * TIME_MARGIN)}s` });
  if (est !== null && m.time_limit_s > est * LOOSE_FACTOR) warnings.push({ path: "/time_limit_s", message: `W2: ${m.time_limit_s}s is over ${LOOSE_FACTOR}x the ${est}s estimate` });
  // S8
  const lo = 100 * m.difficulty, hi = 1000 * m.difficulty;
  if (m.reward.cash < lo || m.reward.cash > hi) errors.push({ path: "/reward/cash", message: `S8: ${m.reward.cash} is outside ${lo}-${hi} for difficulty ${m.difficulty}` });
  // S9
  if (usedIds.has(m.id)) errors.push({ path: "/id", message: `S9: id ${m.id} is already used` });
  // W1
  const brief = m.briefing.toLowerCase();
  for (const o of m.objectives) {
    if (o.type === "evade" || o.type === "talk") continue;
    const name = placeById(c, o.place)!.name.replace(/^the /, "").toLowerCase();
    if (!brief.includes(name)) warnings.push({ path: "/briefing", message: `W1: does not mention ${placeById(c, o.place)!.name}` });
  }
  return { ok: errors.length === 0, errors, warnings: dedupe(warnings), estimate_s: est };
}

function dedupe(xs: Issue[]): Issue[] {
  const seen = new Set<string>();
  return xs.filter((x) => { const k = x.path + x.message; if (seen.has(k)) return false; seen.add(k); return true; });
}
