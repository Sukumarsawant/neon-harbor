import { describe, expect, it } from "vitest";
import schema from "../schemas/mission.schema.json";
import { buildCity } from "../src/game/city";
import { NPC_IDS } from "../src/game/npcs";
import { proceduralMission } from "../src/ai/procedural";
import { validateMission, estimateSeconds, FOOT_SPEED, CAR_SPEED } from "../src/ai/validate";
import { FOOT, CAR } from "../src/game/world";
import { generateMission } from "../src/ai/missionGen";
import { checkLLMReply, rulesReply, type DialogueRequest } from "../src/ai/dialogue";
import { MemoryStore } from "../src/ai/memory";
import { MUTATIONS } from "../scripts/mutations";

const city = buildCity();

describe("mission schema and validator", () => {
  it("the schema's place and NPC lists match the game", () => {
    expect(new Set(schema.$defs.place.enum)).toEqual(new Set(city.places.map((p) => p.id)));
    expect(new Set(schema.$defs.npc.enum)).toEqual(new Set(NPC_IDS));
  });
  it("1,000 procedural missions are all valid", () => {
    const bad: string[] = [];
    for (let s = 1; s <= 1000; s++) { const v = validateMission(city, proceduralMission(city, s)); if (!v.ok) bad.push(`${s}: ${v.errors.map((e) => e.message).join("; ")}`); }
    expect(bad).toEqual([]);
  });
  it("catches every kind of broken mission", () => {
    const base = proceduralMission(city, 11, "deacon");
    for (const mu of MUTATIONS) {
      const broken = mu.apply(structuredClone(base), city);
      const v = validateMission(city, broken, new Set(["m_taken_id"]));
      expect(v.ok, mu.name).toBe(false);
      expect(v.errors.some((e) => e.message.startsWith(mu.expect)), `${mu.name}: ${v.errors.map((e) => e.message).join(" | ")}`).toBe(true);
    }
  });
  it("estimates more time for longer routes, at the game's own speeds", () => {
    const base = { ...proceduralMission(city, 5, "rosa"), objectives: [{ type: "goto" as const, place: "docks" }] };
    const longer = { ...base, objectives: [...base.objectives, { type: "goto" as const, place: "beach_hut" }] };
    expect(estimateSeconds(city, longer)!).toBeGreaterThan(estimateSeconds(city, base)!);
    expect(FOOT_SPEED).toBe(FOOT);
    expect(CAR_SPEED).toBe(CAR);
  });
});

describe("AI mission generation", () => {
  const good = { id: "m_fish_run", title: "Fish run", giver: "tomas", briefing: "Take my cooler from the end of the pier to Rosa's taco cart before it spoils.", difficulty: 2, reward: { cash: 600 }, time_limit_s: 200, start_wanted: 0, max_wanted: 1, objectives: [{ type: "pickup", item: "cooler", place: "docks" }, { type: "deliver", item: "cooler", place: "rosa_cart" }] };
  it("accepts a valid LLM mission on the first try", async () => {
    const r = await generateMission(city, "tomas", { stars: 0, trust: 0, recent: [] }, async () => ({ text: JSON.stringify(good), ms: 1 }), 1);
    expect(r.source).toBe("llm");
    expect(r.attempts).toHaveLength(1);
  });
  it("sends the validator's errors back and accepts the repaired mission", async () => {
    const replies = [JSON.stringify({ ...good, reward: { cash: 5000 } }), JSON.stringify(good)];
    const seen: string[] = [];
    const r = await generateMission(city, "tomas", { stars: 0, trust: 0, recent: [] }, async (msgs) => { seen.push(msgs[msgs.length - 1].content); return { text: replies.shift()!, ms: 1 }; }, 1);
    expect(r.source).toBe("llm_repaired");
    expect(seen[1]).toMatch(/S8/);
  });
  it("falls back to a procedural mission when the LLM keeps failing", async () => {
    const r = await generateMission(city, "juno", { stars: 0, trust: 0, recent: [] }, async () => ({ text: "{\"title\": \"nope\"}", ms: 1 }), 9);
    expect(r.source).toBe("procedural");
    expect(r.attempts).toHaveLength(3);
    expect(r.validation.ok).toBe(true);
  });
  it("uses a procedural mission when no LLM is configured", async () => {
    const r = await generateMission(city, "rosa", { stars: 0, trust: 0, recent: [] }, null, 4);
    expect(r.source).toBe("procedural");
    expect(r.mission.giver).toBe("rosa");
  });
});

describe("NPC memory and dialogue", () => {
  it("retrieves the relevant memory ahead of newer small talk", () => {
    const m = new MemoryStore();
    m.add("deacon", 0, "witnessed", "I saw you steal a car near Deacon's garage.", 7);
    for (let i = 0; i < 10; i++) m.add("deacon", 60 + i * 5, "conversation", `You said to me: "nice weather ${i}". I answered: "Sure."`, 3);
    const top = m.retrieve("deacon", "Did you see me take that car?", 120);
    expect(top[0].text).toMatch(/steal a car/);
  });
  const req = (over: Partial<DialogueRequest> = {}): DialogueRequest => ({ npc: "rosa", playerLine: "hi", memories: [{ id: "mem-rosa-1", text: "You shoved me at Rosa's taco cart.", ageS: 120, kind: "witnessed", importance: 9 }], trust: -40, stars: 0, history: [], ...over });
  it("rejects an LLM reply that cites a memory it was not given", () => {
    const r = checkLLMReply(JSON.stringify({ say: "I know", mood: "angry", used_memories: ["mem-rosa-99"], action: "none" }), req());
    expect(r.reason).toMatch(/not given/);
  });
  it("rejects calling the police with no remembered crime", () => {
    const r = checkLLMReply(JSON.stringify({ say: "Police!", mood: "angry", used_memories: [], action: "call_police" }), req({ memories: [], trust: -50 }));
    expect(r.reason).toMatch(/call_police/);
  });
  it("accepts a grounded LLM reply", () => {
    const r = checkLLMReply("```json\n" + JSON.stringify({ say: "You shoved me. I am calling the cops.", mood: "angry", used_memories: ["mem-rosa-1"], action: "call_police" }) + "\n```", req());
    expect(r.reply?.source).toBe("llm");
  });
  it("the rules engine calls the police when trust is low and it remembers a crime", () => {
    const r = rulesReply(req());
    expect(r.action).toBe("call_police");
    expect(r.say).toMatch(/shoved me/);
  });
  it("the rules engine offers work to someone it trusts", () => {
    const r = rulesReply(req({ playerLine: "Got any work?", memories: [], trust: 20 }));
    expect(r.action).toBe("offer_mission");
  });
});
