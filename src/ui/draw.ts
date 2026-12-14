/** Draws the city and everything in it onto a canvas. Pure drawing: reads the World, changes nothing. */
import { H, T, TILE, W, tileAt } from "../game/city";
import { npcById } from "../game/npcs";
import { missionTarget, nearbyNpc, type World } from "../game/world";
import { UNIT_SPECS } from "../game/police";

const COLORS: Record<T, string> = { [T.Water]: "#0b2545", [T.Road]: "#24263a", [T.Ground]: "#3b3f5c", [T.Building]: "#5b3f8c", [T.Park]: "#1d6b4f", [T.Beach]: "#caa56b" };
const ROOFS = ["#6c4ab6", "#8d3fae", "#4f5bd5", "#a1437a", "#3f6fb0"];
const NPC_COLORS: Record<string, string> = { rosa: "#ff9f1c", deacon: "#ffd166", juno: "#f15bb5", malik: "#4cc9f0", tomas: "#9ef01a" };

let base: HTMLCanvasElement | null = null;

function drawBase(w: World): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = W * TILE; c.height = H * TILE;
  const g = c.getContext("2d")!;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = tileAt(w.city, { x, y });
    // One roof colour per city block, so blocks read as buildings rather than a checkerboard.
    g.fillStyle = t === T.Building ? ROOFS[(Math.floor(x / 7) * 3 + Math.floor(y / 7) * 2) % ROOFS.length] : COLORS[t];
    g.fillRect(x * TILE, y * TILE, TILE, TILE);
    if (t === T.Building) {
      const edge = (dx: number, dy: number) => tileAt(w.city, { x: x + dx, y: y + dy }) !== T.Building;
      g.fillStyle = "rgba(255,255,255,0.18)";
      if (edge(0, -1)) g.fillRect(x * TILE, y * TILE, TILE, 2);
      if (edge(-1, 0)) g.fillRect(x * TILE, y * TILE, 2, TILE);
      g.fillStyle = "rgba(0,0,0,0.25)";
      if (edge(0, 1)) g.fillRect(x * TILE, y * TILE + TILE - 3, TILE, 3);
      if (edge(1, 0)) g.fillRect(x * TILE + TILE - 3, y * TILE, 3, TILE);
      if ((x * 3 + y * 5) % 11 === 0) { g.fillStyle = "rgba(255,240,150,0.35)"; g.fillRect(x * TILE + 8, y * TILE + 8, 6, 6); }
    }
    if (t === T.Road) {
      g.fillStyle = "rgba(255,230,120,0.35)";
      const horiz = tileAt(w.city, { x: x - 1, y }) === T.Road && tileAt(w.city, { x: x + 1, y }) === T.Road;
      const vert = tileAt(w.city, { x, y: y - 1 }) === T.Road && tileAt(w.city, { x, y: y + 1 }) === T.Road;
      if (horiz && !vert) g.fillRect(x * TILE + 4, y * TILE + TILE / 2 - 1, TILE - 8, 2);
      if (vert && !horiz) g.fillRect(x * TILE + TILE / 2 - 1, y * TILE + 4, 2, TILE - 8);
    }
    if (t === T.Water && (x + y) % 3 === 0) { g.strokeStyle = "rgba(120,200,255,0.25)"; g.beginPath(); g.moveTo(x * TILE + 4, y * TILE + 12); g.quadraticCurveTo(x * TILE + 12, y * TILE + 6, x * TILE + 20, y * TILE + 12); g.stroke(); }
  }
  g.font = "bold 10px system-ui, sans-serif"; g.textAlign = "center";
  for (const p of w.city.places) {
    g.fillStyle = "rgba(10,10,25,0.75)";
    const label = p.name.replace(/^the /, "");
    const tw = g.measureText(label).width + 8;
    g.fillRect(p.at.x * TILE + TILE / 2 - tw / 2, p.at.y * TILE - 14, tw, 13);
    g.fillStyle = "#e0f7ff"; g.fillText(label, p.at.x * TILE + TILE / 2, p.at.y * TILE - 4);
    g.fillStyle = "rgba(76,201,240,0.35)"; g.beginPath(); g.arc(p.at.x * TILE + TILE / 2, p.at.y * TILE + TILE / 2, 5, 0, Math.PI * 2); g.fill();
  }
  return c;
}

export function draw(g: CanvasRenderingContext2D, w: World, now: number) {
  if (!base) base = drawBase(w);
  g.drawImage(base, 0, 0);
  const px = (v: number) => v * TILE + TILE / 2;
  // Where the police think you are.
  if (w.wanted.stars > 0 && w.wanted.lastKnown && w.t - w.wanted.lastSeenAt > 0.5) {
    g.strokeStyle = "rgba(255,80,80,0.6)"; g.setLineDash([6, 6]); g.lineWidth = 2;
    g.beginPath(); g.arc(px(w.wanted.lastKnown.x), px(w.wanted.lastKnown.y), 4 * TILE, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
  }
  const target = missionTarget(w);
  if (target) {
    const r = 10 + 4 * Math.sin(now / 200);
    g.strokeStyle = "#ffd166"; g.lineWidth = 3; g.beginPath(); g.arc(px(target.x), px(target.y), r, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1;
  }
  for (const c of w.cars) {
    g.fillStyle = c.color; g.fillRect(px(c.pos.x) - 9, px(c.pos.y) - 6, 18, 12);
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(px(c.pos.x) - 4, px(c.pos.y) - 5, 8, 10);
  }
  for (const d of w.peds) {
    g.fillStyle = d.dazedUntil > w.t ? "#777" : "#c9c9d6";
    g.beginPath(); g.arc(px(d.pos.x), px(d.pos.y), d.dazedUntil > w.t ? 3 : 5, 0, Math.PI * 2); g.fill();
  }
  const near = nearbyNpc(w);
  g.font = "bold 11px system-ui, sans-serif"; g.textAlign = "center";
  for (const n of w.npcs) {
    g.fillStyle = NPC_COLORS[n.id] ?? "#fff";
    g.beginPath(); g.arc(px(n.pos.x), px(n.pos.y), 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#111"; g.fillText(npcById(n.id)!.name.replace("Officer ", "")[0], px(n.pos.x), px(n.pos.y) + 4);
    if (near?.id === n.id) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(px(n.pos.x), px(n.pos.y), 12, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1; }
    const mood = n.trust <= -30 ? "#ef476f" : n.trust < 0 ? "#ffd166" : "#06d6a0";
    g.fillStyle = mood; g.fillRect(px(n.pos.x) - 8, px(n.pos.y) + 11, 16 * Math.max(0.1, (n.trust + 100) / 200), 3);
  }
  const flash = Math.floor(now / 250) % 2 === 0;
  for (const u of w.units) {
    const spec = UNIT_SPECS[u.kind];
    if (u.kind === "helicopter") {
      g.fillStyle = "rgba(255,255,200,0.10)"; g.beginPath(); g.arc(px(u.pos.x), px(u.pos.y), spec.sight * TILE, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#e8e8e8"; g.beginPath(); g.arc(px(u.pos.x), px(u.pos.y), 9, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#e8e8e8"; g.beginPath(); g.moveTo(px(u.pos.x) - 14, px(u.pos.y)); g.lineTo(px(u.pos.x) + 14, px(u.pos.y)); g.moveTo(px(u.pos.x), px(u.pos.y) - 14); g.lineTo(px(u.pos.x), px(u.pos.y) + 14); g.stroke();
      continue;
    }
    if (u.kind === "roadblock") { g.fillStyle = flash ? "#ff4d4d" : "#f8f8f8"; for (let i = -1; i <= 1; i++) g.fillRect(px(u.pos.x) - 11 + i * 0, px(u.pos.y) - 3 + i * 5, 22, 3); continue; }
    g.fillStyle = u.kind === "swat" ? "#111827" : "#f8f8f8"; g.fillRect(px(u.pos.x) - 10, px(u.pos.y) - 7, 20, 14);
    g.fillStyle = flash ? "#ff3b3b" : "#3b82ff"; g.fillRect(px(u.pos.x) - 6, px(u.pos.y) - 3, 5, 6);
    g.fillStyle = flash ? "#3b82ff" : "#ff3b3b"; g.fillRect(px(u.pos.x) + 1, px(u.pos.y) - 3, 5, 6);
  }
  const p = w.player;
  if (p.car) { g.strokeStyle = "#00f5d4"; g.lineWidth = 3; g.strokeRect(px(p.pos.x) - 11, px(p.pos.y) - 8, 22, 16); g.lineWidth = 1; }
  else {
    g.fillStyle = "#00f5d4"; g.beginPath(); g.arc(px(p.pos.x), px(p.pos.y), 7, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#00f5d4"; g.lineWidth = 2; g.beginPath(); g.moveTo(px(p.pos.x), px(p.pos.y)); g.lineTo(px(p.pos.x) + p.facing.x * 12, px(p.pos.y) + p.facing.y * 12); g.stroke(); g.lineWidth = 1;
  }
  if (p.arrestTimer > 0) { g.fillStyle = "rgba(255,60,60,0.8)"; g.fillRect(px(p.pos.x) - 12, px(p.pos.y) - 18, 24 * Math.min(1, p.arrestTimer / 2), 3); }
}

export function resetDrawCache() { base = null; }
