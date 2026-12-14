import { describe, expect, it } from "vitest";
import { act, createWorld, startMission, step, crime } from "../src/game/world";
import { at, placePt, run } from "./helpers";
import { rulesReply } from "../src/ai/dialogue";
import { proceduralMission } from "../src/ai/procedural";
import { placeProblems } from "../src/game/city";
import type { Mission } from "../src/ai/types";

describe("the city game", () => {
  it("an NPC remembers being shoved two minutes later and brings it up", () => {
    const w = createWorld(7);
    const rosa = w.npcs.find((n) => n.id === "rosa")!;
    at(w, { x: rosa.pos.x, y: rosa.pos.y + 1 });
    expect(act(w, "shove")).toContain("Rosa");
    run(w, 130); // two minutes and change pass
    const mems = w.memory.retrieve("rosa", "Do you remember me?", w.t);
    expect(mems[0].text).toMatch(/shoved me/);
    expect(mems[0].ageS).toBeGreaterThanOrEqual(125);
    const reply = rulesReply({ npc: "rosa", playerLine: "Do you remember me?", memories: mems, trust: rosa.trust, stars: w.wanted.stars, history: [] });
    expect(reply.say).toMatch(/2 minutes ago/);
    expect(reply.say).toMatch(/shoved me/);
    expect(reply.used_memories).toEqual([mems[0].id]);
    expect(["wary", "angry"]).toContain(reply.mood);
  });

  it("a crime seen by Officer Malik raises the wanted level and police are dispatched", () => {
    const w = createWorld(7);
    const malik = w.npcs.find((n) => n.id === "malik")!;
    at(w, { x: malik.pos.x + 1, y: malik.pos.y });
    crime(w, "steal_car");
    step(w, { dx: 0, dy: 0 }, 0.1);
    expect(w.wanted.stars).toBeGreaterThanOrEqual(1);
    expect(w.units.length).toBeGreaterThanOrEqual(1);
    expect(w.log.some((l) => l.text.startsWith("Dispatch"))).toBe(true);
  });

  it("an unseen crime changes nothing", () => {
    const w = createWorld(7);
    at(w, { x: 1, y: 30 }); // a quiet corner of Harbor Flats
    w.peds.forEach((p) => (p.pos = { x: 30, y: 1 }));
    crime(w, "vandalise");
    run(w, 5);
    expect(w.wanted.heat).toBe(0);
  });

  it("the wanted level clears once the police lose you", () => {
    const w = createWorld(7);
    w.peds.forEach((p) => (p.pos = { x: 30, y: 1 }));
    at(w, { x: 1, y: 30 });
    w.wanted.heat = 80; w.wanted.stars = 2; w.wanted.lastSeenAt = 0; w.wanted.lastKnown = { x: 39, y: 2 };
    run(w, 60);
    expect(w.wanted.stars).toBe(0);
  });

  it("people gossip: another NPC hears about the shove", () => {
    const w = createWorld(3);
    const rosa = w.npcs.find((n) => n.id === "rosa")!;
    at(w, { x: rosa.pos.x, y: rosa.pos.y + 1 });
    act(w, "shove");
    run(w, 25);
    const heard = w.memory.all().filter((m) => m.kind === "heard");
    expect(heard.length).toBeGreaterThan(0);
    expect(heard[0].text).toMatch(/^Rosa Ibarra told me/);
  });

  it("a courier mission can be played to the end", () => {
    const w = createWorld(7);
    const m: Mission = { id: "m_test_run", title: "Test run", giver: "rosa", briefing: "Take the box from the Docks to the night market.", difficulty: 1, reward: { cash: 300 }, time_limit_s: 300, start_wanted: 0, max_wanted: 1, objectives: [{ type: "pickup", item: "box", place: "docks" }, { type: "deliver", item: "box", place: "night_market" }] };
    startMission(w, m);
    const cash = w.player.cash;
    at(w, placePt(w, "docks")); run(w, 0.2);
    at(w, placePt(w, "night_market")); run(w, 0.2);
    expect(w.mission!.status).toBe("passed");
    expect(w.player.cash).toBe(cash + 300);
    expect(w.memory.all("rosa").some((x) => x.kind === "favour")).toBe(true);
  });

  it("a mission fails when the wanted level goes above its limit", () => {
    const w = createWorld(7);
    startMission(w, proceduralMission(w.city, 3, "deacon"));
    w.mission!.mission.max_wanted = 0;
    w.wanted.heat = 30; w.wanted.stars = 1;
    run(w, 0.2);
    expect(w.mission!.status).toBe("failed");
  });

  it("every named place is somewhere you can stand", () => {
    const w = createWorld(1);
    expect(placeProblems(w.city)).toEqual([]);
  });
});

describe("police on the street", () => {
  it("an officer who sees you on the pavement gets out and arrests you if you stand still", () => {
    const w = createWorld(7);
    w.peds.forEach((p) => (p.pos = { x: 30, y: 1 }));
    at(w, { x: 1, y: 30 });
    w.wanted.heat = 30; w.wanted.stars = 1; w.wanted.lastSeenAt = 0; w.wanted.lastKnown = { x: 1, y: 30 };
    const cash = w.player.cash;
    run(w, 40);
    expect(w.player.busted).toBe(1);
    expect(w.player.cash).toBeLessThan(cash);
    expect(w.wanted.stars).toBe(0);
  });
  it("breaking away from an arrest is a crime of its own", () => {
    const w = createWorld(7);
    at(w, { x: 3, y: 30 });
    w.wanted.heat = 30; w.wanted.stars = 1; w.wanted.lastSeenAt = 0;
    w.units = [{ id: "patrol-x", kind: "patrol", pos: { x: 3, y: 29.5 }, path: [], mode: "hold", target: null, searchUntil: 0 }];
    w.player.arrestTimer = 1;
    at(w, { x: 9, y: 30 });
    run(w, 0.2);
    expect(w.wanted.history.some((c) => c.crime === "flee_officer")).toBe(true);
  });
  it("a memory is passed on to at most two other people", () => {
    const w = createWorld(5);
    const rosa = w.npcs.find((n) => n.id === "rosa")!;
    at(w, { x: rosa.pos.x, y: rosa.pos.y + 1 });
    act(w, "shove");
    run(w, 200);
    const fromShove = w.memory.all().filter((m) => m.kind === "heard" && m.text.startsWith("Rosa Ibarra told me you shoved"));
    expect(fromShove.length).toBe(2);
  });
});
