import { chatJSON, llmConfigured, llmInfo } from "@/src/ai/llm";
import { checkLLMReply, dialoguePrompt, rulesReply, type DialogueRequest } from "@/src/ai/dialogue";
import { NPC_IDS } from "@/src/game/npcs";
import { allow } from "@/src/server/guard";

export const dynamic = "force-dynamic";

function parse(body: unknown): DialogueRequest | null {
  const b = body as DialogueRequest;
  if (!b || typeof b !== "object" || !NPC_IDS.includes(b.npc) || typeof b.playerLine !== "string" || !Array.isArray(b.memories) || !Array.isArray(b.history)) return null;
  if (typeof b.trust !== "number" || typeof b.stars !== "number" || b.memories.length > 6) return null;
  return {
    npc: b.npc, playerLine: b.playerLine.slice(0, 300), trust: Math.max(-100, Math.min(100, b.trust)), stars: Math.max(0, Math.min(5, Math.round(b.stars))),
    memories: b.memories.map((m) => ({ id: String(m.id).slice(0, 40), text: String(m.text).slice(0, 300), ageS: Number(m.ageS) || 0, kind: String(m.kind).slice(0, 20), importance: Number(m.importance) || 1 })),
    history: b.history.slice(-6).map((h) => ({ who: h.who === "npc" ? "npc" : "player", text: String(h.text).slice(0, 300) })),
  };
}

export async function POST(req: Request) {
  if (!allow(req)) return Response.json({ error: "Too many requests; wait a minute." }, { status: 429 });
  const r = parse(await req.json().catch(() => null));
  if (!r) return Response.json({ error: "Bad request" }, { status: 400 });
  const info = llmInfo();
  if (!llmConfigured()) return Response.json({ reply: rulesReply(r), ...info, prompt: null, raw: null });
  const prompt = dialoguePrompt(r);
  try {
    const { text, ms } = await chatJSON(prompt, { temperature: 0.8, maxTokens: 300 });
    const checked = checkLLMReply(text, r);
    if (checked.reply) return Response.json({ reply: checked.reply, ...info, ms, prompt, raw: text });
    return Response.json({ reply: { ...rulesReply(r), note: `LLM reply rejected (${checked.reason}); the rules engine answered.` }, ...info, ms, prompt, raw: text });
  } catch (e) {
    return Response.json({ reply: { ...rulesReply(r), note: `LLM unavailable (${(e as Error).message.slice(0, 120)}); the rules engine answered.` }, ...info, prompt, raw: null });
  }
}
