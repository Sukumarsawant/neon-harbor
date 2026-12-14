import { describe, expect, it } from "vitest";
import { commitCrime, cooldownFor, newWanted, starsFor, stepWanted, STAR_THRESHOLDS, CIVILIAN_CALL_DELAY_S, CRIMES } from "../src/game/wanted";
import { DISPATCH, unitsWanted } from "../src/game/police";

describe("wanted level", () => {
  it("maps heat to stars at the documented thresholds", () => {
    expect(starsFor(0)).toBe(0);
    STAR_THRESHOLDS.forEach((t, i) => { expect(starsFor(t - 1)).toBe(i); expect(starsFor(t)).toBe(i + 1); });
  });
  it("adds the full heat at once when the police see the crime", () => {
    const w = newWanted();
    commitCrime(w, "steal_car", 1, { x: 3, y: 3 }, "police");
    expect(w.heat).toBe(CRIMES.steal_car.heat);
    expect(w.stars).toBe(1);
  });
  it("adds half the heat after the phone call when a civilian sees it", () => {
    const w = newWanted();
    commitCrime(w, "ram_police", 0, { x: 3, y: 3 }, "civilian");
    expect(w.heat).toBe(0);
    stepWanted(w, CIVILIAN_CALL_DELAY_S - 0.5, 0.1, { x: 9, y: 9 }, false);
    expect(w.heat).toBe(0);
    stepWanted(w, CIVILIAN_CALL_DELAY_S, 0.1, { x: 9, y: 9 }, false);
    expect(w.heat).toBe(CRIMES.ram_police.heat / 2);
    expect(w.lastKnown).toEqual({ x: 3, y: 3 }); // where the crime was, not where the player is
  });
  it("adds nothing when nobody sees it", () => {
    const w = newWanted();
    commitCrime(w, "vandalise", 0, { x: 1, y: 1 }, "none");
    stepWanted(w, 10, 0.1, { x: 1, y: 1 }, false);
    expect(w.heat).toBe(0);
    expect(w.history).toHaveLength(1);
  });
  it("does not cool while the police can see you, and cools after the cooldown", () => {
    const w = newWanted();
    commitCrime(w, "ram_police", 0, { x: 0, y: 0 }, "police");
    const heat = w.heat;
    for (let t = 0; t < 30; t += 0.1) stepWanted(w, t, 0.1, { x: 0, y: 0 }, true);
    expect(w.heat).toBe(heat);
    const seenAt = w.lastSeenAt;
    const cd = cooldownFor(w.stars);
    stepWanted(w, seenAt + cd - 0.5, 0.1, { x: 0, y: 0 }, false);
    expect(w.heat).toBe(heat);
    for (let t = seenAt + cd + 0.1; t < seenAt + cd + 60; t += 0.1) stepWanted(w, t, 0.1, { x: 0, y: 0 }, false);
    expect(w.heat).toBe(0);
    expect(w.stars).toBe(0);
  });
  it("sends more police for more stars, never fewer", () => {
    let prev = -1;
    for (let s = 0; s <= 5; s++) {
      const total = Object.values(unitsWanted(s)).reduce((a, b) => a + b, 0);
      expect(total).toBeGreaterThan(prev);
      prev = total;
    }
    expect(DISPATCH[4].helicopter).toBe(1);
    expect(DISPATCH[5].swat).toBe(2);
  });
});
