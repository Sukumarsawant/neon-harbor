/** How well the validator separates broken missions from good ones. */
import { buildCity } from "../src/game/city";
import { NPC_IDS } from "../src/game/npcs";
import { proceduralMission } from "../src/ai/procedural";
import { validateMission } from "../src/ai/validate";
import { MUTATIONS } from "./mutations";

export function evalValidator() {
  const city = buildCity();
  let good = 0, falseReject = 0;
  for (let s = 1; s <= 1000; s++) { good++; if (!validateMission(city, proceduralMission(city, s)).ok) falseReject++; }
  const rows = MUTATIONS.map((mu) => {
    let caught = 0, right = 0, n = 0;
    for (let s = 1; s <= 50; s++) {
      const base = proceduralMission(city, 5000 + s, NPC_IDS[s % NPC_IDS.length]);
      const v = validateMission(city, mu.apply(structuredClone(base) as never, city), new Set(["m_taken_id"]));
      n++; if (!v.ok) caught++; if (v.errors.some((e) => e.message.startsWith(mu.expect))) right++;
    }
    return { mutation: mu.name, rule: mu.expect, cases: n, rejected: caught, by_expected_rule: right };
  });
  const broken = rows.reduce((a, r) => a + r.cases, 0), caught = rows.reduce((a, r) => a + r.rejected, 0);
  return { valid_missions: good, valid_rejected: falseReject, broken_missions: broken, broken_rejected: caught, rows };
}
