/**
 * The wanted level.
 *
 * Heat comes only from concrete actions the player takes, and only when someone sees them:
 * a police officer reports the full heat at once; a civilian reports half of it after a short
 * phone call delay; an act nobody sees adds nothing. Stars are thresholds on heat. Heat only
 * cools after the police have lost sight of the player for a while, and the wait grows with
 * the stars. Every number here is named and listed in the README.
 */
export type CrimeId = "shove" | "vandalise" | "steal_car" | "reckless_driving" | "hit_pedestrian" | "ram_police" | "flee_officer" | "reported_by_npc";

export const CRIMES: Record<CrimeId, { heat: number; label: string }> = {
  shove: { heat: 15, label: "shoved someone" },
  vandalise: { heat: 12, label: "sprayed graffiti on a wall" },
  steal_car: { heat: 35, label: "stole a car" },
  reckless_driving: { heat: 6, label: "drove fast past the police" },
  hit_pedestrian: { heat: 55, label: "knocked a pedestrian down with a car" },
  ram_police: { heat: 80, label: "rammed a police car" },
  flee_officer: { heat: 25, label: "ran from an officer" },
  reported_by_npc: { heat: 30, label: "was reported to the police by someone who knows you" },
};

/** Heat needed for 1..5 stars. */
export const STAR_THRESHOLDS = [25, 70, 150, 260, 400] as const;
export const MAX_HEAT = 520;
/** Share of heat a civilian report adds, and how long the call takes. */
export const CIVILIAN_SHARE = 0.5;
export const CIVILIAN_CALL_DELAY_S = 3;
/** Seconds out of police sight before heat starts to cool: base + per star. */
export const COOLDOWN_BASE_S = 6;
export const COOLDOWN_PER_STAR_S = 3;
/** Heat lost per second while cooling. */
export const COOL_RATE = 18;

export function starsFor(heat: number): number {
  let s = 0;
  for (const t of STAR_THRESHOLDS) if (heat >= t) s++;
  return s;
}

export type Witness = "police" | "civilian" | "none";

export type CrimeRecord = { t: number; crime: CrimeId; at: { x: number; y: number }; witness: Witness; heat: number; reportedAt: number | null; witnessName?: string };

export type WantedState = {
  heat: number;
  stars: number;
  lastSeenAt: number; // game time police last saw the player, -Infinity if never
  lastKnown: { x: number; y: number } | null;
  pending: CrimeRecord[]; // civilian reports not yet phoned in
  history: CrimeRecord[];
  peakStars: number;
};

export function newWanted(): WantedState {
  return { heat: 0, stars: 0, lastSeenAt: -Infinity, lastKnown: null, pending: [], history: [], peakStars: 0 };
}

function addHeat(w: WantedState, amount: number) {
  w.heat = Math.min(MAX_HEAT, w.heat + amount);
  w.stars = starsFor(w.heat);
  w.peakStars = Math.max(w.peakStars, w.stars);
}

/** Record a crime. Returns the record (heat may be 0 if nobody saw it). */
export function commitCrime(w: WantedState, crime: CrimeId, t: number, at: { x: number; y: number }, witness: Witness, witnessName?: string): CrimeRecord {
  const base = CRIMES[crime].heat;
  const rec: CrimeRecord = { t, crime, at: { ...at }, witness, heat: 0, reportedAt: null, witnessName };
  if (witness === "police") {
    rec.heat = base; rec.reportedAt = t;
    addHeat(w, base);
    w.lastSeenAt = t; w.lastKnown = { ...at };
  } else if (witness === "civilian") {
    rec.heat = Math.round(base * CIVILIAN_SHARE);
    w.pending.push(rec);
  }
  w.history.push(rec);
  return rec;
}

export function cooldownFor(stars: number): number {
  return COOLDOWN_BASE_S + COOLDOWN_PER_STAR_S * stars;
}

/**
 * Advance the wanted level by dt seconds.
 * seenBy is true if any police unit can see the player right now.
 */
export function stepWanted(w: WantedState, t: number, dt: number, player: { x: number; y: number }, seenByPolice: boolean): void {
  // Civilian reports land after the phone call.
  const due = w.pending.filter((r) => t - r.t >= CIVILIAN_CALL_DELAY_S);
  if (due.length) {
    w.pending = w.pending.filter((r) => t - r.t < CIVILIAN_CALL_DELAY_S);
    for (const r of due) {
      r.reportedAt = t;
      addHeat(w, r.heat);
      // The caller tells the police where the crime happened, not where the player is now.
      w.lastKnown = { ...r.at };
      if (w.lastSeenAt < r.t) w.lastSeenAt = r.t;
    }
  }
  if (w.heat <= 0) return;
  if (seenByPolice) { w.lastSeenAt = t; w.lastKnown = { x: player.x, y: player.y }; return; }
  if (t - w.lastSeenAt > cooldownFor(w.stars)) {
    w.heat = Math.max(0, w.heat - COOL_RATE * dt);
    w.stars = starsFor(w.heat);
    if (w.heat === 0) w.lastKnown = null;
  }
}

/** Clear everything after an arrest. */
export function clearWanted(w: WantedState) {
  w.heat = 0; w.stars = 0; w.pending = []; w.lastKnown = null;
}
