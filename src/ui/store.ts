"use client";
/** Zustand store: holds the World (mutated in place by the game loop) and everything the panels show. */
import { create } from "zustand";
import { act as worldAct, applyNpcAction, createWorld, startMission, step, type Action, type Input, type World } from "../game/world";
import { npcById } from "../game/npcs";
import type { DialogueReply } from "../ai/dialogue";
import type { MissionResult } from "../ai/missionGen";

export type ChatLine = { who: "player" | "npc"; text: string; reply?: DialogueReply; memories?: { id: string; text: string }[] };
export type Inspector = { kind: "dialogue" | "mission"; at: number; data: unknown };

type State = {
  world: World; version: number; paused: boolean; toast: string | null; toastAt: number;
  llm: { mode: "llm" | "rules"; model: string | null } | null;
  chatWith: string | null; chats: Record<string, ChatLine[]>; busy: boolean;
  offer: MissionResult | null; inspector: Inspector[];
  tick: (input: Input, dt: number) => void;
  act: (a: Action) => void;
  bump: () => void;
  openChat: (npc: string) => void; closeChat: () => void;
  say: (text: string) => Promise<void>;
  askForWork: (npc: string) => Promise<void>;
  acceptOffer: () => void; declineOffer: () => void;
  reset: () => void;
  setLLM: (l: State["llm"]) => void;
};

export const useGame = create<State>((set, get) => ({
  world: createWorld(7), version: 0, paused: false, toast: null, toastAt: 0, llm: null,
  chatWith: null, chats: {}, busy: false, offer: null, inspector: [],
  tick: (input, dt) => { const s = get(); if (s.paused || s.chatWith || s.offer) return; step(s.world, input, dt); },
  act: (a) => { const msg = worldAct(get().world, a); set({ toast: msg, toastAt: Date.now(), version: get().version + 1 }); },
  bump: () => set({ version: get().version + 1 }),
  openChat: (npc) => set({ chatWith: npc }),
  closeChat: () => set({ chatWith: null }),
  setLLM: (l) => set({ llm: l }),
  reset: () => set({ world: createWorld(Math.floor(Math.random() * 1e6)), chats: {}, offer: null, inspector: [], chatWith: null, toast: "New city.", toastAt: Date.now() }),

  say: async (text) => {
    const s = get(); const npc = s.chatWith; if (!npc || !text.trim() || s.busy) return;
    const w = s.world;
    const n = w.npcs.find((x) => x.id === npc)!;
    const memories = w.memory.retrieve(npc, text, w.t, 4);
    const history = (s.chats[npc] ?? []).map((l) => ({ who: l.who, text: l.text }));
    const lines = [...(s.chats[npc] ?? []), { who: "player" as const, text }];
    set({ busy: true, chats: { ...s.chats, [npc]: lines } });
    try {
      const res = await fetch("/api/dialogue", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ npc, playerLine: text, memories: memories.map(({ id, text: t, ageS, kind, importance }) => ({ id, text: t, ageS, kind, importance })), trust: n.trust, stars: w.wanted.stars, history }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? res.statusText);
      const reply = body.reply as DialogueReply;
      applyNpcAction(w, npc, reply.action, text, reply.say);
      const used = memories.filter((m) => reply.used_memories.includes(m.id)).map((m) => ({ id: m.id, text: m.text }));
      set({
        busy: false,
        chats: { ...get().chats, [npc]: [...lines, { who: "npc", text: reply.say, reply, memories: used }] },
        inspector: [{ kind: "dialogue" as const, at: w.t, data: { npc, retrieved: memories.map(({ id, text: t, score, similarity }) => ({ id, text: t, score: +score.toFixed(3), similarity: +similarity.toFixed(3) })), reply, mode: body.mode, model: body.model, ms: body.ms ?? null, raw: body.raw } }, ...get().inspector].slice(0, 12),
        version: get().version + 1,
      });
      if (reply.action === "offer_mission") await get().askForWork(npc);
    } catch (e) {
      set({ busy: false, chats: { ...get().chats, [npc]: [...lines, { who: "npc", text: `(No answer: ${(e as Error).message})` }] } });
    }
  },

  askForWork: async (npc) => {
    const s = get(); const w = s.world; if (s.busy && s.offer) return;
    const n = w.npcs.find((x) => x.id === npc)!;
    set({ busy: true });
    try {
      const recent = w.memory.retrieve(npc, "the player recently", w.t, 3).map((m) => m.text);
      const res = await fetch("/api/mission", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ giver: npc, stars: w.wanted.stars, trust: n.trust, recent, seed: Math.floor(w.t * 1000) + w.missionIds.size, usedIds: [...w.missionIds] }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? res.statusText);
      set({ busy: false, offer: body as MissionResult, chatWith: null, inspector: [{ kind: "mission" as const, at: w.t, data: body }, ...get().inspector].slice(0, 12) });
    } catch (e) {
      set({ busy: false, toast: `${npcById(npc)!.name} could not think of a job (${(e as Error).message}).`, toastAt: Date.now() });
    }
  },

  acceptOffer: () => { const s = get(); if (!s.offer) return; startMission(s.world, s.offer.mission); set({ offer: null, version: s.version + 1 }); },
  declineOffer: () => set({ offer: null }),
}));
