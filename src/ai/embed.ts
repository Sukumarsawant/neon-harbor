/**
 * A small, local text embedding: hashed unigrams and bigrams of stemmed words into 512
 * signed buckets, then L2-normalised. It needs no model or network, gives the same vector
 * every time, and is good enough to match "you pushed me" with "shoved Rosa" only when the
 * words overlap, which is why NPC memories are written with plain, repeated words
 * (see memory.ts). Swap in a model embedding by replacing embed().
 */
export const DIMS = 512;

const STOP = new Set("a an the and or but of to in on at for with by from is are was were be been am i you me my your we it this that there here do did does have has had what who when where why how near".split(" "));

const SYNONYMS: Record<string, string> = {
  push: "shove", pushed: "shove", pushing: "shove", shoved: "shove", shoving: "shove", shove: "shove", knocked: "shove",
  car: "car", cars: "car", ride: "car", wheels: "car", vehicle: "car", stole: "steal", steal: "steal", stolen: "steal", took: "steal", jacked: "steal",
  cop: "police", cops: "police", police: "police", officer: "police", officers: "police",
  graffiti: "graffiti", spray: "graffiti", sprayed: "graffiti", tag: "graffiti", tagged: "graffiti", vandalise: "graffiti",
  money: "cash", cash: "cash", tip: "cash", tipped: "cash", paid: "cash", dollars: "cash",
  help: "help", helped: "help", helping: "help", favour: "help", favor: "help", job: "mission", work: "mission", mission: "mission", missions: "mission",
  remember: "remember", recall: "remember", saw: "see", seen: "see", see: "see", watched: "see",
};

export function tokens(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean)
    .map((w) => w.replace(/'s$/, ""))
    .filter((w) => !STOP.has(w))
    .map((w) => SYNONYMS[w] ?? w.replace(/(ing|ed|es|s)$/, (m, _g, off) => (off > 2 ? "" : m)));
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function embed(text: string): Float32Array {
  const v = new Float32Array(DIMS);
  const tk = tokens(text);
  const feats = [...tk, ...tk.slice(1).map((w, i) => `${tk[i]}_${w}`)];
  for (const f of feats) {
    const h = fnv1a(f);
    v[h % DIMS] += (h & 0x80000000) ? -1 : 1;
  }
  let n = 0; for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < DIMS; i++) v[i] /= n;
  return v;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
