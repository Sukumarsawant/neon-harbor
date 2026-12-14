/**
 * NPC dialogue. The page retrieves the NPC's memories (memory.ts) and sends them with the
 * player's line. With an LLM, the reply must be JSON matching REPLY_SCHEMA and may only cite
 * memory ids it was given; anything else is rejected and the rules engine answers instead.
 * Without an LLM, the rules engine answers: it picks the most relevant memory and speaks
 * from it in the NPC's mood. The page always shows which one answered.
 */
import Ajv2020 from "ajv/dist/2020";
import { npcById, POLICE_NPCS, SNITCH_TRUST } from "../game/npcs";
import { ago } from "./memory";
import { parseJSON, type ChatMessage } from "./llm";

export const MOODS = ["friendly", "neutral", "wary", "angry", "scared"] as const;
export const ACTIONS = ["none", "call_police", "give_tip", "offer_mission", "refuse_to_talk"] as const;
export type Mood = (typeof MOODS)[number];
export type NpcAction = (typeof ACTIONS)[number];

export const REPLY_SCHEMA = {
  type: "object", additionalProperties: false, required: ["say", "mood", "used_memories", "action"],
  properties: {
    say: { type: "string", minLength: 1, maxLength: 280 },
    mood: { enum: [...MOODS] },
    used_memories: { type: "array", items: { type: "string" }, maxItems: 4 },
    action: { enum: [...ACTIONS] },
  },
} as const;

const checkReply = new Ajv2020({ allErrors: true }).compile(REPLY_SCHEMA);

export type DialogueMemory = { id: string; text: string; ageS: number; kind: string; importance: number };
export type DialogueRequest = { npc: string; playerLine: string; memories: DialogueMemory[]; trust: number; stars: number; history: { who: "player" | "npc"; text: string }[] };
export type DialogueReply = { say: string; mood: Mood; used_memories: string[]; action: NpcAction; source: "llm" | "rules"; note?: string };

export function moodFor(trust: number, stars: number, memories: DialogueMemory[]): Mood {
  const crime = memories.some((m) => m.kind === "witnessed" && m.importance >= 6);
  if (trust <= -40) return crime && stars > 0 ? "scared" : "angry";
  if (trust < -10 || (crime && trust < 10)) return "wary";
  if (trust >= 25) return "friendly";
  return "neutral";
}

/** Rules engine: deterministic reply from the top memories. */
export function rulesReply(req: DialogueRequest): DialogueReply {
  const npc = npcById(req.npc)!;
  const top = req.memories[0];
  const mood = moodFor(req.trust, req.stars, req.memories);
  const line = req.playerLine.toLowerCase();
  const askedWork = /\b(job|work|mission|money|gig)\b/.test(line);
  const askedMemory = /\b(remember|saw|see|know|happened)\b/.test(line);
  const crime = req.memories.find((m) => m.kind === "witnessed" && m.importance >= 6);
  let action: NpcAction = "none";
  let used: DialogueMemory | undefined;
  let say: string;
  if (POLICE_NPCS.has(req.npc) && req.stars > 0) {
    action = "call_police"; used = crime;
    say = crime ? `Citizen, ${ago(crime.ageS)} I watched this: ${crime.text} Stay where you are.` : "Citizen, you match a description on my radio. Stay where you are.";
  } else if (req.trust <= SNITCH_TRUST && crime) {
    used = crime;
    if (req.stars === 0) { action = "call_police"; say = `${cap(ago(crime.ageS))}: ${crime.text} I am calling it in.`; }
    else { action = "refuse_to_talk"; say = `Not a word from me. ${cap(ago(crime.ageS))}: ${crime.text}`; }
  } else if (askedWork && req.trust >= 0 && !crime) {
    action = "offer_mission"; used = top;
    say = top ? `Work? Maybe. ${cap(ago(top.ageS))}: ${top.text} I could use a hand.` : "Work? Maybe. I could use a hand.";
  } else if (askedWork) {
    action = "refuse_to_talk"; used = crime;
    say = crime ? `Work, after this? ${crime.text} Earn it back first.` : "Not today.";
  } else if (top && (askedMemory || top.importance >= 6 || top.ageS < 300)) {
    used = top;
    const open = mood === "friendly" ? "Hey, friend." : mood === "angry" ? "You again." : mood === "wary" ? "Careful." : mood === "scared" ? "Stay back." : "Hm.";
    say = `${open} ${cap(ago(top.ageS))}: ${top.text}`;
    if (top.kind === "favour" && req.trust > 20) action = "give_tip";
  } else {
    say = mood === "angry" ? "I have nothing to say to you." : `I'm ${npc.name}. I ${npc.role}.`;
  }
  return { say: say.slice(0, 280), mood, used_memories: used ? [used.id] : [], action, source: "rules" };
}

function cap(t: string) { return t.charAt(0).toUpperCase() + t.slice(1); }


export function dialoguePrompt(req: DialogueRequest): ChatMessage[] {
  const npc = npcById(req.npc)!;
  const mem = req.memories.length ? req.memories.map((m) => `[${m.id}] (${ago(m.ageS)}, ${m.kind}, importance ${m.importance}) ${m.text}`).join("\n") : "(none)";
  return [
    { role: "system", content: `You are ${npc.name}, who ${npc.role} in the city of Neon Harbor, talking to the player character face to face.\nPersonality: ${npc.persona}\nWay of speaking: ${npc.speech}\nYour trust in the player: ${req.trust} on a scale of -100 to 100. The player's wanted level: ${req.stars} of 5 stars.\nYour memories that matter right now (most relevant first). They are things you saw, heard or were told; never invent others:\n${mem}\n\nReply with ONE JSON object: {"say": what you say out loud, at most 2 sentences and 280 characters, in character; "mood": one of ${MOODS.join(", ")}; "used_memories": the ids in square brackets of the memories your words draw on, [] if none; "action": one of ${ACTIONS.join(", ")}}.\nIf a memory is about something the player did to you or near you, react to it and mention it. Choose call_police only if you remember the player committing a crime and your trust is below ${SNITCH_TRUST}, or if you are a police officer and the player is wanted. Choose offer_mission only if your trust is at least 0. Keep it PG-13.` },
    ...req.history.slice(-6).map((h): ChatMessage => ({ role: h.who === "player" ? "user" : "assistant", content: h.who === "player" ? h.text : JSON.stringify({ say: h.text }) })),
    { role: "user", content: req.playerLine.slice(0, 300) },
  ];
}

/** Check an LLM reply. Returns the reply, or the reason it was rejected. */
export function checkLLMReply(raw: string, req: DialogueRequest): { reply?: DialogueReply; reason?: string } {
  let data: unknown;
  try { data = parseJSON(raw); } catch { return { reason: "not JSON" }; }
  if (!checkReply(data)) return { reason: `schema: ${checkReply.errors?.map((e) => `${e.instancePath} ${e.message}`).join("; ")}` };
  const d = data as { say: string; mood: Mood; used_memories: string[]; action: NpcAction };
  const known = new Set(req.memories.map((m) => m.id));
  const bad = d.used_memories.filter((id) => !known.has(id));
  if (bad.length) return { reason: `cited memories it was not given: ${bad.join(", ")}` };
  // Grounding rules for actions, the same ones the rules engine follows.
  const crime = req.memories.some((m) => m.kind === "witnessed" && m.importance >= 6);
  if (d.action === "call_police" && !(POLICE_NPCS.has(req.npc) && req.stars > 0) && !(crime && req.trust <= SNITCH_TRUST)) return { reason: "call_police without a remembered crime and low trust" };
  if (d.action === "offer_mission" && req.trust < 0) return { reason: "offer_mission with negative trust" };
  return { reply: { ...d, source: "llm" } };
}
