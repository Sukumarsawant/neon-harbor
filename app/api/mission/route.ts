import { chatJSON, llmConfigured, llmInfo } from "@/src/ai/llm";
import { generateMission } from "@/src/ai/missionGen";
import { buildCity } from "@/src/game/city";
import { NPC_IDS } from "@/src/game/npcs";
import { allow } from "@/src/server/guard";

export const dynamic = "force-dynamic";
const city = buildCity();

export async function POST(req: Request) {
  if (!allow(req)) return Response.json({ error: "Too many requests; wait a minute." }, { status: 429 });
  const b = await req.json().catch(() => null) as { giver?: string; stars?: number; trust?: number; recent?: string[]; seed?: number; usedIds?: string[] } | null;
  if (!b || !b.giver || !NPC_IDS.includes(b.giver)) return Response.json({ error: "Bad request" }, { status: 400 });
  const ctx = { stars: Math.max(0, Math.min(5, Number(b.stars) || 0)), trust: Math.max(-100, Math.min(100, Number(b.trust) || 0)), recent: (b.recent ?? []).slice(0, 4).map((s) => String(s).slice(0, 200)) };
  const chat = llmConfigured() ? (m: Parameters<typeof chatJSON>[0]) => chatJSON(m, { temperature: 0.9, maxTokens: 700 }) : null;
  const result = await generateMission(city, b.giver, ctx, chat, Number(b.seed) || Date.now() % 100000, new Set((b.usedIds ?? []).slice(0, 200).map(String)));
  return Response.json({ ...result, ...llmInfo() });
}
