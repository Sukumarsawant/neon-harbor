/**
 * AI mission generation: ask the LLM for one mission as JSON, validate it, and on failure
 * send the exact validator errors back for repair, up to MAX_REPAIRS times. If it still
 * fails, or no LLM is configured, use a procedural mission. Every attempt is returned so
 * the page and the evaluation can show what happened.
 */
import { City } from "../game/city";
import { NPCS, npcById } from "../game/npcs";
import { proceduralMission } from "./procedural";
import { parseJSON, type ChatMessage } from "./llm";
import type { Mission, Validation } from "./types";
import { validateMission } from "./validate";
import schema from "../../schemas/mission.schema.json";

export const MAX_REPAIRS = 2;

export type Attempt = { n: number; raw: string; parsed: boolean; validation: Validation | null; error?: string; ms: number };
export type MissionResult = { mission: Mission; source: "llm" | "llm_repaired" | "procedural"; attempts: Attempt[]; validation: Validation; reason?: string };

export type Chat = (messages: ChatMessage[]) => Promise<{ text: string; ms: number }>;

export function missionPrompt(c: City, giverId: string, context: { stars: number; trust: number; recent: string[] }): ChatMessage[] {
  const giver = npcById(giverId)!;
  const places = c.places.map((p) => `${p.id}: ${p.name} (${p.district.replace("_", " ")})`).join("\n");
  const people = NPCS.map((n) => `${n.id}: ${n.name}, ${n.role}`).join("\n");
  return [
    { role: "system", content: `You design short missions for a top-down city game set in the original city of Neon Harbor. Reply with ONE JSON object and nothing else. It must match this JSON Schema exactly:\n${JSON.stringify(schema)}\n\nRules the game checks:\n- Use only these place ids:\n${places}\n- Use only these people ids:\n${people}\n- Every pickup item must be delivered later; deliveries need an earlier pickup of the same item.\n- "evade" needs start_wanted of at least 1. max_wanted must be at least start_wanted.\n- The first objective must not be at the giver's own spot.\n- time_limit_s must leave room: on foot a player covers about 3.5 tiles a second, by car 7.5; the city is 48 x 32 tiles. Allow generous time.\n- reward.cash must be between 100 and 1000 times the difficulty.\n- Name every place the mission sends the player to in the briefing, written in the giver's voice.\n- Keep it light: courier jobs, races, escapes, meetings. No killing, no weapons.` },
    { role: "user", content: `Giver: ${giver.name} (${giver.id}), ${giver.role}. Personality: ${giver.persona}\nThe player's wanted level now: ${context.stars} stars. ${giver.name.split(" ")[0]}'s trust in the player: ${context.trust} (from -100 to 100).\nWhat ${giver.name.split(" ")[0]} remembers about the player lately:\n${context.recent.length ? context.recent.map((r) => `- ${r}`).join("\n") : "- nothing yet"}\nWrite a mission that fits this person and what they remember. Use an id starting with m_.` },
  ];
}

export async function generateMission(c: City, giverId: string, context: { stars: number; trust: number; recent: string[] }, chat: Chat | null, seed: number, usedIds: Set<string> = new Set()): Promise<MissionResult> {
  const attempts: Attempt[] = [];
  const fallback = (reason: string): MissionResult => {
    let s = seed; let m = proceduralMission(c, s, giverId);
    while (usedIds.has(m.id)) m = proceduralMission(c, ++s, giverId);
    return { mission: m, source: "procedural", attempts, validation: validateMission(c, m, usedIds), reason };
  };
  if (!chat) return fallback("no LLM configured");
  const messages = missionPrompt(c, giverId, context);
  for (let n = 0; n <= MAX_REPAIRS; n++) {
    let raw = "", ms = 0;
    try { ({ text: raw, ms } = await chat(messages)); }
    catch (e) { attempts.push({ n, raw: "", parsed: false, validation: null, error: String((e as Error).message), ms }); return fallback("LLM request failed"); }
    let data: unknown;
    try { data = parseJSON(raw); }
    catch { attempts.push({ n, raw, parsed: false, validation: null, error: "not valid JSON", ms }); messages.push({ role: "assistant", content: raw }, { role: "user", content: "That was not valid JSON. Reply with only the JSON object." }); continue; }
    if (data && typeof data === "object" && (data as Mission).giver !== giverId) (data as Mission).giver = (data as Mission).giver ?? giverId;
    const v = validateMission(c, data, usedIds);
    attempts.push({ n, raw, parsed: true, validation: v, ms });
    if (v.ok) return { mission: data as Mission, source: n === 0 ? "llm" : "llm_repaired", attempts, validation: v };
    messages.push({ role: "assistant", content: raw }, { role: "user", content: `The game rejected it:\n${v.errors.map((e) => `- ${e.path}: ${e.message}`).join("\n")}\nFix every problem and reply with the whole corrected JSON object only.` });
  }
  return fallback(`still invalid after ${MAX_REPAIRS} repairs`);
}
