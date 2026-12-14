/**
 * Memory retrieval: does the NPC bring up the right memory when the player asks about it?
 * Each case gives an NPC 12 to 30 memories (crimes it saw, favours, small talk, gossip),
 * plants one target event at a random age, and asks about it in different words.
 * Compared: our weighted score, similarity only, and the newest memories only.
 */
import { MemoryStore, W_IMPORTANCE, W_RECENCY, W_SIM, HALF_LIFE_S } from "../src/ai/memory";
import { cosine, embed } from "../src/ai/embed";
import { rng, pick, int } from "../src/game/rng";

const EVENTS = [
  { text: "You shoved me at Rosa's taco cart. It hurt, and I have not forgotten it.", asks: ["Do you remember what I did to you?", "Are you still mad I pushed you?", "Sorry about the shove earlier."], kind: "witnessed", imp: 9 },
  { text: "I saw you steal a car near the Pulse club.", asks: ["Did you see me take that car?", "You didn't see me with a stolen ride, right?", "About that car by the club..."], kind: "witnessed", imp: 7 },
  { text: "I saw you spray graffiti on a wall near the night market.", asks: ["Did you see my tag on the wall?", "Who sprayed that graffiti, you think?", "Like my art by the market?"], kind: "witnessed", imp: 5 },
  { text: "You tipped me 20 dollars at the end of the pier. That was kind.", asks: ["Remember the tip I gave you?", "Did that money help?", "I paid you a little something, didn't I?"], kind: "favour", imp: 4 },
  { text: "You finished the job \"Courier run\" for me and did it right.", asks: ["How did that job go?", "Did I do the work right?", "Got more work like the last mission?"], kind: "favour", imp: 7 },
  { text: "I saw you ram a police car near Deacon's garage.", asks: ["Did you see me hit the cop car?", "The police car crash, did you see it?", "About the officers' car by the garage..."], kind: "witnessed", imp: 8 },
] as const;
const SMALL = ["You said to me: \"nice night\". I answered: \"Sure is.\"", "You said to me: \"what's good here\". I answered: \"Everything.\"", "You said to me: \"seen the game\". I answered: \"No.\"", "You said to me: \"how's business\". I answered: \"Slow.\"", "You said to me: \"hello\". I answered: \"Hey.\""];
const HEARD = ["Juno Park told me they saw you run from the police near the Pulse club.", "Old Tomas told me you tipped them at the pier.", "Deacon Price told me they saw you speed past the police."];

type Ranker = (store: MemoryStore, npc: string, q: string, now: number) => string[];
const ours: Ranker = (s, npc, q, now) => s.retrieve(npc, q, now, 3).map((m) => m.id);
const simOnly: Ranker = (s, npc, q) => { const v = embed(q); return s.all(npc).map((m) => ({ id: m.id, sc: cosine(v, m.vec) })).sort((a, b) => b.sc - a.sc).slice(0, 3).map((m) => m.id); };
const newest: Ranker = (s, npc) => s.all(npc).sort((a, b) => b.t - a.t).slice(0, 3).map((m) => m.id);

export function evalMemory(cases = 600) {
  const r = rng(2026);
  const score = { ours: [0, 0], similarity_only: [0, 0], newest_only: [0, 0] } as Record<string, [number, number]>;
  for (let c = 0; c < cases; c++) {
    const store = new MemoryStore(); const now = 900;
    const n = int(r, 12, 30); const targetAt = int(r, 0, n - 1);
    const target = EVENTS[c % EVENTS.length];
    let targetId = "";
    for (let i = 0; i < n; i++) {
      const t = Math.round((i / n) * now);
      if (i === targetAt) { targetId = store.add("npc", t, target.kind, target.text, target.imp).id; continue; }
      const roll = r();
      if (roll < 0.55) store.add("npc", t, "conversation", pick(r, SMALL), 3);
      else if (roll < 0.75) store.add("npc", t, "heard", pick(r, HEARD), 4);
      else { const other = pick(r, EVENTS.filter((e) => e !== target)); store.add("npc", t, other.kind, other.text, other.imp); }
    }
    const q = target.asks[c % target.asks.length];
    for (const [name, rank] of [["ours", ours], ["similarity_only", simOnly], ["newest_only", newest]] as const) {
      const ids = rank(store, "npc", q, now);
      if (ids[0] === targetId) score[name][0]++;
      if (ids.includes(targetId)) score[name][1]++;
    }
  }
  const pct = (x: number) => Math.round((1000 * x) / cases) / 10;
  return { cases, weights: { W_SIM, W_RECENCY, W_IMPORTANCE, HALF_LIFE_S }, recall: Object.fromEntries(Object.entries(score).map(([k, [a, b]]) => [k, { at1: pct(a), at3: pct(b) }])) };
}
