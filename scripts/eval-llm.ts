/**
 * Live LLM evaluation of the mission generator. Needs LLM_API_KEY (and optionally LLM_BASE_URL, LLM_MODEL).
 * Asks each of the five mission givers for missions and counts how many were valid first time,
 * valid after the validator's errors were fed back, or replaced by the procedural fallback.
 * Usage: LLM_API_KEY=... npm run eval:llm [-- 25]   Writes eval/llm-results.json and eval/llm-results.md.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { buildCity } from "../src/game/city";
import { NPC_IDS } from "../src/game/npcs";
import { chatJSON, llmConfigured, llmInfo } from "../src/ai/llm";
import { generateMission } from "../src/ai/missionGen";

async function main() {
  if (!llmConfigured()) { console.error("LLM_API_KEY is not set, so there is no model to measure. Nothing was written."); process.exit(2); }
  const n = Number(process.argv[2] ?? 25);
  const city = buildCity();
  const used = new Set<string>();
  const counts = { llm: 0, llm_repaired: 0, procedural: 0 };
  const rules: Record<string, number> = {};
  const ms: number[] = [];
  const rows = [];
  for (let i = 0; i < n; i++) {
    const giver = NPC_IDS[i % NPC_IDS.length];
    const t0 = Date.now();
    const r = await generateMission(city, giver, { stars: i % 3, trust: 10, recent: [] }, (m) => chatJSON(m), 7000 + i, used);
    ms.push(Date.now() - t0);
    used.add(r.mission.id);
    counts[r.source]++;
    for (const a of r.attempts) for (const e of a.validation?.errors ?? []) { const k = e.message.split(":")[0]; rules[k] = (rules[k] ?? 0) + 1; }
    rows.push({ giver, source: r.source, attempts: r.attempts.length, id: r.mission.id, reason: r.reason ?? null });
    console.log(`${i + 1}/${n} ${giver}: ${r.source} after ${r.attempts.length} attempt(s)`);
  }
  ms.sort((a, b) => a - b);
  const info = llmInfo();
  mkdirSync("eval", { recursive: true });
  writeFileSync("eval/llm-results.json", JSON.stringify({ model: info.model, n, counts, rule_errors: rules, median_ms: ms[Math.floor(ms.length / 2)], rows }, null, 2) + "\n");
  const pct = (x: number) => `${((100 * x) / n).toFixed(1)}%`;
  writeFileSync("eval/llm-results.md", [
    `# Live mission generation with ${info.model}`, "",
    `${n} missions, produced by \`npm run eval:llm\` on ${new Date().toISOString().slice(0, 10)}.`, "",
    "| Outcome | Missions | Share |", "|---|---|---|",
    `| Valid on the first try | ${counts.llm} | ${pct(counts.llm)} |`,
    `| Valid after the validator's errors were sent back | ${counts.llm_repaired} | ${pct(counts.llm_repaired)} |`,
    `| Still invalid, replaced by a procedural mission | ${counts.procedural} | ${pct(counts.procedural)} |`, "",
    `Median time per mission, repairs included: ${(ms[Math.floor(ms.length / 2)] / 1000).toFixed(1)} s.`, "",
    "Errors the validator found in the model's output, by rule:", "",
    ...Object.entries(rules).sort((a, b) => b[1] - a[1]).map(([k, v]) => `- ${k}: ${v}`), "",
  ].join("\n"));
  console.log("Wrote eval/llm-results.md");
}
main();
