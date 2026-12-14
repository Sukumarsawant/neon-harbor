/** Ways to break a valid mission, each with the rule that must catch it. Used by the tests and by eval-validator. */
import type { City } from "../src/game/city";
import { npcById } from "../src/game/npcs";
import type { Mission } from "../src/ai/types";

type Any = Record<string, unknown> & Mission;
export type Mutation = { name: string; expect: string; apply: (m: Any, c: City) => unknown };

const courier = (m: Any) => { m.objectives = [{ type: "pickup", item: "spare tyre", place: "docks" }, { type: "deliver", item: "spare tyre", place: "beach_hut" }]; m.start_wanted = 0; m.max_wanted = 1; m.time_limit_s = 400; m.difficulty = 2; m.reward = { cash: 600 }; return m; };

export const MUTATIONS: Mutation[] = [
  { name: "place that does not exist", expect: "schema", apply: (m) => { courier(m); (m.objectives[0] as { place: string }).place = "airport"; return m; } },
  { name: "person who does not exist", expect: "schema", apply: (m) => { m.giver = "bob"; return m; } },
  { name: "extra field", expect: "schema", apply: (m) => ({ ...m, weapon: "rocket" }) },
  { name: "missing field", expect: "schema", apply: (m) => { delete (m as Partial<Mission>).time_limit_s; return m; } },
  { name: "wrong type", expect: "schema", apply: (m) => ({ ...m, difficulty: "3" }) },
  { name: "unknown objective type", expect: "schema", apply: (m) => { m.objectives = [{ type: "fly", place: "docks" } as never]; return m; } },
  { name: "delivery with no pickup", expect: "S1", apply: (m) => { courier(m); m.objectives.shift(); return m; } },
  { name: "pickup never delivered", expect: "S1", apply: (m) => { courier(m); m.objectives.push({ type: "pickup", item: "camera bag", place: "radio_tower" }); return m; } },
  { name: "evade with no police", expect: "S2", apply: (m) => { courier(m); m.objectives.splice(1, 0, { type: "evade" }); m.start_wanted = 0; return m; } },
  { name: "limit below starting stars", expect: "S3", apply: (m) => { courier(m); m.start_wanted = 2; m.max_wanted = 1; return m; } },
  { name: "starts where it already is", expect: "S4", apply: (m) => { courier(m); m.objectives.unshift({ type: "goto", place: npcById(m.giver)!.home }); return m; } },
  { name: "same objective twice", expect: "S5", apply: (m) => { courier(m); m.objectives.splice(1, 0, { type: "goto", place: "fountain" }, { type: "goto", place: "fountain" }); return m; } },
  { name: "not enough time", expect: "S7", apply: (m) => { courier(m); m.objectives = ["docks", "beach_hut", "radio_tower", "night_market", "docks"].map((place) => ({ type: "goto" as const, place })); m.time_limit_s = 30; return m; } },
  { name: "reward out of range", expect: "S8", apply: (m) => { courier(m); m.difficulty = 1; m.reward = { cash: 5000 }; return m; } },
  { name: "id already used", expect: "S9", apply: (m) => { m.id = "m_taken_id"; return m; } },
];
