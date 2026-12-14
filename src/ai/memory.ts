/**
 * NPC memory: a per-NPC vector store of short first-person notes, retrieved by
 *   score = W_SIM * similarity + W_RECENCY * recency + W_IMPORTANCE * importance / 10
 * where recency = 0.5 ^ (age / HALF_LIFE_S). This is the retrieval rule from
 * "Generative Agents" (Park et al., 2023) with our own weights.
 */
import { cosine, embed } from "./embed";

export const W_SIM = 1.0;
export const W_RECENCY = 0.5;
export const W_IMPORTANCE = 0.4;
export const HALF_LIFE_S = 600;
/** Each memory is passed on to at most this many other people. */
export const GOSSIP_MAX_RETELLS = 2;

export type MemoryKind = "witnessed" | "conversation" | "heard" | "favour";

export type Memory = { id: string; npc: string; t: number; kind: MemoryKind; text: string; importance: number; about: "player" | "world"; vec: Float32Array; source?: string; told?: number };

export type Retrieved = { id: string; text: string; ageS: number; kind: MemoryKind; importance: number; score: number; similarity: number };

export class MemoryStore {
  private items: Memory[] = [];
  private n = 0;

  add(npc: string, t: number, kind: MemoryKind, text: string, importance: number, about: "player" | "world" = "player", source?: string): Memory {
    const m: Memory = { id: `mem-${npc}-${++this.n}`, npc, t, kind, text, importance: Math.max(1, Math.min(10, Math.round(importance))), about, vec: embed(text), source };
    this.items.push(m);
    return m;
  }

  all(npc?: string): Memory[] { return npc ? this.items.filter((m) => m.npc === npc) : [...this.items]; }

  get(id: string): Memory | undefined { return this.items.find((m) => m.id === id); }

  retrieve(npc: string, query: string, now: number, k = 4): Retrieved[] {
    const q = embed(query);
    return this.items.filter((m) => m.npc === npc)
      .map((m) => {
        const similarity = cosine(q, m.vec);
        const ageS = Math.max(0, now - m.t);
        const recency = Math.pow(0.5, ageS / HALF_LIFE_S);
        const score = W_SIM * similarity + W_RECENCY * recency + W_IMPORTANCE * (m.importance / 10);
        return { id: m.id, text: m.text, ageS, kind: m.kind, importance: m.importance, score, similarity };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }

  /** The note an NPC would pass on when gossiping: its most important memory about the player it has not heard from this listener. */
  gossip(from: string, now: number): Memory | undefined {
    return this.items.filter((m) => m.npc === from && m.about === "player" && m.kind !== "heard" && now - m.t < 900 && (m.told ?? 0) < GOSSIP_MAX_RETELLS)
      .sort((a, b) => b.importance - a.importance || b.t - a.t)[0];
  }

  heardAlready(npc: string, sourceId: string): boolean {
    return this.items.some((m) => m.npc === npc && m.kind === "heard" && m.source === sourceId);
  }
}

export function ago(s: number): string {
  if (s < 60) return `${Math.round(s)} seconds ago`;
  const m = Math.round(s / 60);
  return m === 1 ? "a minute ago" : `${m} minutes ago`;
}
