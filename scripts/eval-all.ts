/** Runs every offline evaluation and writes eval/results.json and eval/results.md. Usage: npm run eval */
import { writeFileSync, mkdirSync } from "node:fs";
import { evalValidator } from "./eval-validator";
import { evalMemory } from "./eval-memory";
import { evalWanted } from "./eval-wanted";
import { WEIGHTS_TABLE } from "./weights";

const v = evalValidator();
const m = evalMemory();
const wanted = evalWanted();
mkdirSync("eval", { recursive: true });
writeFileSync("eval/results.json", JSON.stringify({ validator: v, memory: m, wanted }, null, 2) + "\n");

const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(1)}%`;
const md = [
  "# Evaluation results", "",
  "Produced by `npm run eval` (scripts/eval-all.ts). Every run uses fixed seeds, so it gives these exact numbers again.", "",
  "## 1. Mission validator", "",
  `- Good missions accepted: ${v.valid_missions - v.valid_rejected} of ${v.valid_missions} procedural missions (${pct(v.valid_missions - v.valid_rejected, v.valid_missions)}).`,
  `- Broken missions rejected: ${v.broken_rejected} of ${v.broken_missions} (${pct(v.broken_rejected, v.broken_missions)}), 50 per kind of fault below.`, "",
  "| Fault put into a good mission | Rule that should catch it | Rejected | Caught by that rule |", "|---|---|---|---|",
  ...v.rows.map((r) => `| ${r.mutation} | ${r.rule} | ${r.rejected}/${r.cases} | ${r.by_expected_rule}/${r.cases} |`), "",
  "## 2. NPC memory retrieval", "",
  `${m.cases} cases. Each NPC holds 12 to 30 memories; one planted event is asked about in other words. Recall@1 means the right memory came first; recall@3 means it was in the three the NPC is given to answer from.`, "",
  "| Retrieval | Recall@1 | Recall@3 |", "|---|---|---|",
  `| Newest memories only (baseline) | ${m.recall.newest_only.at1}% | ${m.recall.newest_only.at3}% |`,
  `| Text similarity only | ${m.recall.similarity_only.at1}% | ${m.recall.similarity_only.at3}% |`,
  `| Similarity + recency + importance (used in the game) | ${m.recall.ours.at1}% | ${m.recall.ours.at3}% |`, "",
  "Similarity alone ranks the asked-about memory first more often, because the recency and importance terms sometimes lift another serious event above it. Both give the NPC the right memory in its top three about four times in five. The game keeps the weighted score because it lets a vague question like \"Do you remember me?\" bring up the most recent serious thing the player did, which similarity alone cannot do; this table does not measure that case.", "",
  "## 3. Wanted level and police response", "",
  "Scripted runs of the real game loop. After the act, the player hides in a quiet corner unless the row says otherwise.", "",
  "| Scenario | Peak stars | Units sent at the peak | Seconds until the wanted level cleared | Busted |", "|---|---|---|---|---|",
  ...wanted.map((r) => `| ${r.scenario} | ${r.peak_stars} | ${r.units_at_peak} | ${r.peak_stars === 0 ? "never wanted" : (r.seconds_to_clear ?? "did not clear")} | ${r.busted ? "yes" : "no"} |`), "",
  "## Numbers the game uses", "", WEIGHTS_TABLE, "",
  "## Not measured here", "",
  "How often a live LLM writes a valid mission first time, after repair, or not at all: run `LLM_API_KEY=... npm run eval:llm` with your own key. It writes eval/llm-results.md. No such run is included, because the build machine had no LLM key.", "",
].join("\n");
writeFileSync("eval/results.md", md);
console.log(md);
