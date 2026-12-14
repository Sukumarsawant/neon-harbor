/**
 * Procedural missions: the fallback when no LLM is configured or the LLM's output still
 * fails validation after repair. Each template builds the objectives, then the time limit
 * and reward are computed from the same estimate the validator uses, so the result is
 * valid by construction; tests check 1,000 seeds.
 */
import { City, placeById } from "../game/city";
import { NPCS, npcById } from "../game/npcs";
import { int, pick, rng } from "../game/rng";
import type { Mission, Objective } from "./types";
import { estimateSeconds, TIME_MARGIN } from "./validate";

const ITEMS = ["cooler of fish", "vinyl crate", "spare tyre", "sealed envelope", "camera bag", "box of chillies", "radio part", "neon sign"];
const PLACES = ["docks", "rosa_cart", "deacon_garage", "pulse_club", "fountain", "lucky_motel", "night_market", "pier_end", "radio_tower", "laundromat", "beach_hut"];

type Template = (r: () => number, giverHome: string) => { kind: string; title: (n: (id: string) => string) => string; objectives: Objective[]; start_wanted: number; max_wanted: number; brief: (n: (id: string) => string) => string };

const others = (r: () => number, not: string[], k: number) => {
  const pool = PLACES.filter((p) => !not.includes(p)); const out: string[] = [];
  while (out.length < k) { const p = pick(r, pool); if (!out.includes(p)) out.push(p); }
  return out;
};

const TEMPLATES: Template[] = [
  (r, home) => { const [a, b] = others(r, [home], 2); const item = pick(r, ITEMS); return {
    kind: "courier", start_wanted: 0, max_wanted: 1,
    objectives: [{ type: "pickup", item, place: a }, { type: "deliver", item, place: b }],
    title: () => `Courier run: ${item}`,
    brief: (n) => `Pick up the ${item} at ${n(a)} and get it to ${n(b)}. Keep it quiet; one star is fine, more is not.` }; },
  (r, home) => { const [a] = others(r, [home], 1); const item = pick(r, ITEMS); const s = int(r, 1, 2); return {
    kind: "hot_delivery", start_wanted: s, max_wanted: s + 1,
    objectives: [{ type: "pickup", item, place: home }, { type: "evade" }, { type: "deliver", item, place: a }],
    title: () => `Too hot to hold`,
    brief: (n) => `The police already know about the ${item}. Grab it here at ${n(home)}, shake them off, then drop it at ${n(a)}.` }; },
  (r, home) => { const [a] = others(r, [home, "pier_end", "beach_hut", "fountain"], 1); return {
    kind: "joyride", start_wanted: 0, max_wanted: 2,
    objectives: [{ type: "drive", place: a }],
    title: (n) => `Fast to ${n(a).replace(/^the /, "")}`,
    brief: (n) => `Find a car and drive it to ${n(a)} before the clock runs out. Do not bring more than two stars with you.` }; },
  (r, home) => { const giverFree = NPCS.filter((p) => p.home !== home); const who = pick(r, giverFree); const [a] = others(r, [home, who.home], 1); return {
    kind: "meet", start_wanted: 0, max_wanted: 0,
    objectives: [{ type: "talk", npc: who.id }, { type: "goto", place: a }],
    title: () => `A word with ${who.name.split(" ")[0]}`,
    brief: (n) => `Go and talk to ${who.name}, then meet my contact at ${n(a)}. Stay clean the whole way; no stars.` }; },
  (r, home) => { const [a, b] = others(r, [home], 2); const s = int(r, 1, 3); return {
    kind: "escape", start_wanted: s, max_wanted: Math.min(5, s + 2),
    objectives: [{ type: "goto", place: a }, { type: "evade" }, { type: "goto", place: b }],
    title: () => `Lose them`,
    brief: (n) => `You are already wanted. Run to ${n(a)}, lose the police, and lie low at ${n(b)}.` }; },
];

export function proceduralMission(c: City, seed: number, giverId?: string): Mission {
  const r = rng(seed);
  const giver = giverId ? npcById(giverId)! : pick(r, NPCS);
  const t = pick(r, TEMPLATES)(r, giver.home);
  const name = (id: string) => placeById(c, id)!.name;
  const difficulty = Math.min(5, 1 + t.objectives.length - 1 + t.start_wanted + (t.max_wanted === 0 ? 1 : 0));
  const draft: Mission = {
    id: `m_${t.kind}_${seed.toString(36)}`, title: t.title(name), giver: giver.id, briefing: t.brief(name), difficulty,
    reward: { cash: 0 }, time_limit_s: 30, start_wanted: t.start_wanted, max_wanted: t.max_wanted, objectives: t.objectives,
  };
  const est = estimateSeconds(c, draft) ?? 60;
  draft.time_limit_s = Math.max(30, Math.min(600, Math.ceil(est * (TIME_MARGIN + 0.4 + r() * 0.4))));
  draft.reward.cash = Math.round((difficulty * (250 + r() * 400)) / 10) * 10;
  return draft;
}
