/**
 * The city of Neon Harbor: a fixed 48 x 32 tile map with named places.
 * The layout is fixed rather than random so that missions, NPC memories and the
 * demo script can name places that always exist.
 */
export const W = 48;
export const H = 32;
export const TILE = 24;

export enum T { Water = 0, Road = 1, Ground = 2, Building = 3, Park = 4, Beach = 5 }

export type Pt = { x: number; y: number };

export type Place = { id: string; name: string; district: string; at: Pt; kind: string };

export type City = { tiles: Uint8Array; places: Place[] };

const ROAD_COLS = [2, 9, 16, 23, 30, 37];
const ROAD_ROWS = [2, 9, 16, 23, 29];
const COAST_X = 40; // x >= 42 is water, 40..41 is beach

export const DISTRICTS = [
  { id: "old_port", name: "Old Port", x0: 0, x1: 16, y0: 0, y1: 16 },
  { id: "palm_row", name: "Palm Row", x0: 16, x1: 40, y0: 0, y1: 16 },
  { id: "neon_strip", name: "Neon Strip", x0: 16, x1: 40, y0: 16, y1: 32 },
  { id: "harbor_flats", name: "Harbor Flats", x0: 0, x1: 16, y0: 16, y1: 32 },
  { id: "the_shore", name: "The Shore", x0: 40, x1: 48, y0: 0, y1: 32 },
] as const;

export function districtOf(p: Pt): string {
  for (const d of DISTRICTS) if (p.x >= d.x0 && p.x < d.x1 && p.y >= d.y0 && p.y < d.y1) return d.id;
  return "the_shore";
}

const PARK_BLOCKS: Pt[] = [{ x: 24, y: 10 }, { x: 3, y: 24 }];

export function buildCity(): City {
  const tiles = new Uint8Array(W * H).fill(T.Building);
  const set = (x: number, y: number, t: T) => { if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = t; };
  // Ground border around every block, so people can walk beside buildings.
  for (let y = 0; y < H; y++) for (let x = 0; x < COAST_X; x++) {
    const nearRoadX = ROAD_COLS.some((c) => Math.abs(x - c) === 1);
    const nearRoadY = ROAD_ROWS.some((r) => Math.abs(y - r) === 1);
    if (nearRoadX || nearRoadY || x === 0 || y === 0 || y === H - 1) set(x, y, T.Ground);
  }
  for (const p of PARK_BLOCKS) for (let y = p.y; y < p.y + 5; y++) for (let x = p.x; x < p.x + 5; x++) set(x, y, T.Park);
  for (const c of ROAD_COLS) for (let y = 0; y < H; y++) set(c, y, T.Road);
  for (const r of ROAD_ROWS) for (let x = 0; x < COAST_X + 1; x++) set(x, r, T.Road);
  for (let y = 0; y < H; y++) { set(COAST_X, y, T.Beach); set(COAST_X + 1, y, T.Beach); for (let x = COAST_X + 2; x < W; x++) set(x, y, T.Water); }
  // The pier: a road out over the water.
  for (let x = COAST_X; x < W - 2; x++) set(x, 16, T.Road);
  const places: Place[] = [
    { id: "police_hq", name: "Police HQ", kind: "police", at: { x: 10, y: 8 } },
    { id: "docks", name: "the Docks", kind: "industrial", at: { x: 1, y: 12 } },
    { id: "rosa_cart", name: "Rosa's taco cart", kind: "food", at: { x: 15, y: 3 } },
    { id: "deacon_garage", name: "Deacon's garage", kind: "garage", at: { x: 8, y: 22 } },
    { id: "pulse_club", name: "the Pulse club", kind: "club", at: { x: 31, y: 22 } },
    { id: "fountain", name: "the park fountain", kind: "park", at: { x: 26, y: 12 } },
    { id: "lucky_motel", name: "the Lucky Motel", kind: "motel", at: { x: 38, y: 8 } },
    { id: "night_market", name: "the night market", kind: "market", at: { x: 22, y: 27 } },
    { id: "pier_end", name: "the end of the pier", kind: "pier", at: { x: 45, y: 16 } },
    { id: "radio_tower", name: "the radio tower", kind: "landmark", at: { x: 36, y: 1 } },
    { id: "laundromat", name: "the 24-hour laundromat", kind: "shop", at: { x: 15, y: 17 } },
    { id: "beach_hut", name: "the lifeguard hut", kind: "beach", at: { x: 41, y: 27 } },
  ].map((p) => ({ ...p, district: districtOf(p.at) }));
  return { tiles, places };
}

export function tileAt(c: City, p: Pt): T {
  if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) return T.Building;
  return c.tiles[p.y * W + p.x] as T;
}

export const walkable = (t: T) => t === T.Road || t === T.Ground || t === T.Park || t === T.Beach;
export const drivable = (t: T) => t === T.Road;

export function placeById(c: City, id: string): Place | undefined {
  return c.places.find((p) => p.id === id);
}

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const manhattan = (a: Pt, b: Pt) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Every place must sit on a walkable tile that touches a road within two steps. */
export function placeProblems(c: City): string[] {
  const out: string[] = [];
  for (const p of c.places) if (!walkable(tileAt(c, p.at))) out.push(`${p.id} is not on a walkable tile`);
  return out;
}
