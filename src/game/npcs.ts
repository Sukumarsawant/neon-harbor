/** The named people of Neon Harbor. All original characters. */
export type NpcDef = { id: string; name: string; home: string; role: string; persona: string; speech: string; startTrust: number };

export const NPCS: NpcDef[] = [
  { id: "rosa", name: "Rosa Ibarra", home: "rosa_cart", role: "runs the taco cart in Old Port", persona: "Warm, quick-tongued, knows everyone's business and passes it on.", speech: "Short sentences, calls people 'mijo' or 'friend', switches to cold one-word answers when hurt.", startTrust: 10 },
  { id: "deacon", name: "Deacon Price", home: "deacon_garage", role: "mechanic at the garage in Harbor Flats", persona: "Gruff, practical, respects people who keep their word, hates car thieves.", speech: "Few words, engine metaphors, never says please.", startTrust: 0 },
  { id: "juno", name: "Juno Park", home: "pulse_club", role: "DJ at the Pulse club on the Neon Strip", persona: "Playful, nocturnal, loves chaos as long as it is not in her club.", speech: "Slang, music references, teases.", startTrust: 5 },
  { id: "malik", name: "Officer Dana Malik", home: "fountain", role: "beat officer who walks Palm Row", persona: "Tired, fair, by the book; remembers faces.", speech: "Polite and formal, uses 'citizen', gives warnings before acting.", startTrust: 0 },
  { id: "tomas", name: "Old Tomas", home: "pier_end", role: "fisherman at the end of the pier", persona: "Slow, kind, has seen everything happen in this town twice.", speech: "Long pauses, fishing sayings, never raises his voice.", startTrust: 15 },
];

export const NPC_IDS = NPCS.map((n) => n.id);

export function npcById(id: string): NpcDef | undefined {
  return NPCS.find((n) => n.id === id);
}

/** NPCs who will call the police on the player when trust is this low and they remember a crime. */
export const SNITCH_TRUST = -30;
export const POLICE_NPCS = new Set(["malik"]);
