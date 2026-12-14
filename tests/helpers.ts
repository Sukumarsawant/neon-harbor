import { createWorld, step, World } from "../src/game/world";
import { placeById, Pt } from "../src/game/city";

export function run(w: World, seconds: number, input = { dx: 0, dy: 0 }, dt = 0.1) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) step(w, input, dt);
}

export function at(w: World, p: Pt) { w.player.pos = { ...p }; }
export function placePt(w: World, id: string) { return placeById(w.city, id)!.at; }
export { createWorld };
