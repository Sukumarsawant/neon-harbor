import { CRIMES, STAR_THRESHOLDS, CIVILIAN_SHARE, CIVILIAN_CALL_DELAY_S, COOLDOWN_BASE_S, COOLDOWN_PER_STAR_S, COOL_RATE } from "../src/game/wanted";
import { DISPATCH } from "../src/game/police";
import { W_SIM, W_RECENCY, W_IMPORTANCE, HALF_LIFE_S, GOSSIP_MAX_RETELLS } from "../src/ai/memory";

/** A Markdown table of every tuning number, built from the code so the README never drifts. */
export const WEIGHTS_TABLE = [
  "| What | Value |", "|---|---|",
  ...Object.entries(CRIMES).map(([id, c]) => `| Heat: ${c.label} (\`${id}\`) | ${c.heat} |`),
  `| Stars 1 to 5 at heat | ${STAR_THRESHOLDS.join(", ")} |`,
  `| Civilian report | ${CIVILIAN_SHARE * 100}% of the heat, after ${CIVILIAN_CALL_DELAY_S} s |`,
  `| Cooling starts after out of sight for | ${COOLDOWN_BASE_S} s + ${COOLDOWN_PER_STAR_S} s per star |`,
  `| Cooling rate | ${COOL_RATE} heat per second |`,
  ...Object.entries(DISPATCH).filter(([s]) => s !== "0").map(([s, d]) => `| Units at ${s} star${s === "1" ? "" : "s"} | ${Object.entries(d).map(([k, v]) => `${v} ${k}`).join(", ")} |`),
  `| Memory score | ${W_SIM} x similarity + ${W_RECENCY} x recency + ${W_IMPORTANCE} x importance/10; recency halves every ${HALF_LIFE_S} s |`,
  `| Gossip | each memory passed on to at most ${GOSSIP_MAX_RETELLS} people |`,
].join("\n");
