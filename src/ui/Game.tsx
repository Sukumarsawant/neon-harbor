"use client";
import { useEffect, useRef, useState } from "react";
import { H, TILE, W, placeById } from "../game/city";
import { npcById } from "../game/npcs";
import { clock, nearbyNpc, objectiveText } from "../game/world";
import { useGame } from "./store";
import { draw } from "./draw";
import { UNIT_SPECS } from "../game/police";

const KEYS: Record<string, [number, number]> = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };

export default function Game() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const held = useRef(new Set<string>());
  const s = useGame();
  const w = s.world;

  // Demo hook: lets the screenshot and recording scripts (docs/demo) drive the same store the keyboard drives.
  useEffect(() => { (window as unknown as { neonHarbor: typeof useGame }).neonHarbor = useGame; }, []);

  useEffect(() => { fetch("/api/status").then((r) => r.json()).then(s.setLLM).catch(() => s.setLLM({ mode: "rules", model: null })); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let last = performance.now(); let lastUi = 0; let raf = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      let dx = 0, dy = 0; for (const k of held.current) { const v = KEYS[k]; if (v) { dx += v[0]; dy += v[1]; } }
      const st = useGame.getState();
      st.tick({ dx, dy }, dt);
      const g = canvas.current?.getContext("2d"); if (g) draw(g, st.world, now);
      if (now - lastUi > 120) { lastUi = now; st.bump(); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const st = useGame.getState();
      if (KEYS[e.code]) { held.current.add(e.code); e.preventDefault(); return; }
      if (st.chatWith || st.offer) { if (e.code === "Escape") { st.closeChat(); } return; }
      if (e.code === "KeyE") { const n = nearbyNpc(st.world); if (n) { st.openChat(n.id); e.preventDefault(); } }
      if (e.code === "KeyF") st.act("shove");
      if (e.code === "KeyV") st.act("vandalise");
      if (e.code === "KeyG") st.act("car");
      if (e.code === "KeyT") st.act("tip");
    };
    const up = (e: KeyboardEvent) => held.current.delete(e.code);
    const blur = () => held.current.clear();
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  const near = nearbyNpc(w);
  const ms = w.mission;
  const left = ms && ms.status === "active" ? Math.max(0, Math.ceil(ms.mission.time_limit_s - (w.t - ms.startedAt))) : 0;

  return (
    <div className="shell">
      <header className="top">
        <h1>Neon Harbor <span>Wanted</span></h1>
        <div className="hud" data-testid="hud">
          <div className="stars" aria-label={`Wanted level ${w.wanted.stars} of 5`} data-testid="stars">{[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < w.wanted.stars ? "on" : ""}>★</span>)}</div>
          <div className="heat"><div style={{ width: `${Math.min(100, (w.wanted.heat / 400) * 100)}%` }} /></div>
          <div className="stat">${w.player.cash}</div>
          <div className="stat">{clock(w.t)}</div>
          <div className={`badge ${s.llm?.mode === "llm" ? "llm" : ""}`}>{s.llm ? (s.llm.mode === "llm" ? `AI: ${s.llm.model}` : "AI: rules engine (no LLM key)") : "…"}</div>
        </div>
      </header>
      <main className="main">
        <div className="stage">
          <canvas ref={canvas} width={W * TILE} height={H * TILE} data-testid="city" />
          {s.toast && Date.now() - s.toastAt < 3000 && <div className="toast">{s.toast}</div>}
          {near && !s.chatWith && !s.offer && <div className="prompt">E: talk to {npcById(near.id)!.name} · T: tip ${20}</div>}
          {s.chatWith && <Chat />}
          {s.offer && <Offer />}
        </div>
        <aside className="side">
          <section>
            <h2>Mission</h2>
            {!ms && <p className="muted">Talk to someone and ask for work, or press a name below.</p>}
            {ms && (
              <div className={`mission ${ms.status}`} data-testid="mission">
                <b>{ms.mission.title}</b> <small>from {npcById(ms.mission.giver)!.name}</small>
                {ms.status === "active" ? <><p>{objectiveText(w, ms)}</p><p className="muted">{left}s left · max {ms.mission.max_wanted}★{ms.items.length ? ` · carrying ${ms.items.join(", ")}` : ""}</p></> : <p>{ms.status === "passed" ? `Passed: +$${ms.mission.reward.cash}` : `Failed: ${ms.reason}`}</p>}
              </div>
            )}
            <div className="givers">{w.npcs.map((n) => <button key={n.id} disabled={s.busy || (ms?.status === "active")} onClick={() => s.askForWork(n.id)} title={`Ask ${npcById(n.id)!.name} for a job (trust ${n.trust})`}>{npcById(n.id)!.name.replace("Officer ", "")}</button>)}</div>
          </section>
          <section>
            <h2>Police</h2>
            <p className="muted" data-testid="police">{policeSummary(w)}
              {w.wanted.stars > 0 && ` · ${w.t - w.wanted.lastSeenAt < 0.5 ? "they know where you are" : `last saw you ${Math.round(w.t - w.wanted.lastSeenAt)}s ago`}`}</p>
          </section>
          <section className="log">
            <h2>What happened</h2>
            <ul data-testid="log">{[...w.log].reverse().slice(0, 14).map((l, i) => <li key={i} className={l.kind}><span>{clock(l.t)}</span> {l.text}</li>)}</ul>
          </section>
          <section>
            <h2>People</h2>
            <ul className="people">{w.npcs.map((n) => <li key={n.id}><b>{npcById(n.id)!.name}</b> trust {n.trust} · {w.memory.all(n.id).length} memories <small>({placeById(w.city, npcById(n.id)!.home)!.name})</small></li>)}</ul>
          </section>
          <Inspector />
          <section className="keys"><b>Keys</b> WASD or arrows move · E talk · T tip · F shove · V spray paint · G get in or out of a car</section>
          <button className="reset" onClick={s.reset}>New city</button>
        </aside>
      </main>
    </div>
  );
}

function policeSummary(w: ReturnType<typeof useGame.getState>["world"]): string {
  if (!w.units.length) return w.wanted.stars > 0 ? "Units being sent." : "No units out.";
  const counts: Record<string, number> = {};
  for (const u of w.units) if (u.mode !== "leave") counts[UNIT_SPECS[u.kind].label] = (counts[UNIT_SPECS[u.kind].label] ?? 0) + 1;
  const out = Object.entries(counts).map(([k, v]) => `${v} ${k}${v > 1 ? "s" : ""}`).join(", ");
  return out || "Units heading home.";
}

function Chat() {
  const s = useGame(); const npc = s.chatWith!; const def = npcById(npc)!;
  const n = s.world.npcs.find((x) => x.id === npc)!;
  const [text, setText] = useState("");
  const lines = s.chats[npc] ?? [];
  return (
    <div className="chat" data-testid="chat">
      <div className="chat-head"><b>{def.name}</b> <small>{def.role} · trust {n.trust}</small><button onClick={s.closeChat} aria-label="Close">✕</button></div>
      <div className="chat-body">
        {!lines.length && <p className="muted">Say something. They answer from what they remember about you.</p>}
        {lines.map((l, i) => (
          <div key={i} className={`line ${l.who}`}>
            <p>{l.text}</p>
            {l.reply && <div className="meta"><span className={`mood ${l.reply.mood}`}>{l.reply.mood}</span>{l.reply.action !== "none" && <span className="act">{l.reply.action.replace(/_/g, " ")}</span>}<span className="src">{l.reply.source === "llm" ? "LLM" : "rules engine"}</span>{l.reply.note && <span className="note">{l.reply.note}</span>}</div>}
            {!!l.memories?.length && <div className="mems">{l.memories.map((m) => <span key={m.id} title={m.id}>remembers: {m.text}</span>)}</div>}
          </div>
        ))}
        {s.busy && <p className="muted">…</p>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); s.say(text); setText(""); }}>
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Do you remember me?" maxLength={300} data-testid="chat-input" />
        <button disabled={s.busy}>Say</button>
        <button type="button" disabled={s.busy || n.trust < 0} onClick={() => s.askForWork(npc)}>Ask for work</button>
      </form>
    </div>
  );
}

function Offer() {
  const s = useGame(); const o = s.offer!; const m = o.mission; const w = s.world;
  const src = o.source === "llm" ? "Written by the LLM, passed on the first try" : o.source === "llm_repaired" ? `Written by the LLM, fixed after ${o.attempts.length - 1} round${o.attempts.length > 2 ? "s" : ""} of validator feedback` : `Procedural mission (${o.reason})`;
  return (
    <div className="offer" data-testid="offer">
      <h3>{m.title}</h3>
      <p className="muted">From {npcById(m.giver)!.name} · difficulty {m.difficulty} · ${m.reward.cash} · {m.time_limit_s}s · max {m.max_wanted}★{m.start_wanted ? ` · starts at ${m.start_wanted}★` : ""}</p>
      <p>{m.briefing}</p>
      <ol>{m.objectives.map((ob, i) => <li key={i}>{objectiveText(w, { mission: m, startedAt: 0, step: i, items: [], status: "active" })}</li>)}</ol>
      <p className="check">{src}. Checked: schema and rules S1 to S9 passed{o.validation.estimate_s ? `, about ${o.validation.estimate_s}s needed` : ""}{o.validation.warnings.length ? `; ${o.validation.warnings.length} warning${o.validation.warnings.length > 1 ? "s" : ""}` : ""}.</p>
      <div className="row"><button onClick={s.acceptOffer} className="primary">Accept</button><button onClick={s.declineOffer}>Decline</button></div>
    </div>
  );
}

function Inspector() {
  const s = useGame();
  const [open, setOpen] = useState(false);
  return (
    <section className="inspector">
      <h2><button onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} AI inspector ({s.inspector.length})</button></h2>
      {open && s.inspector.map((x, i) => <details key={i}><summary>{clock(x.at)} {x.kind}</summary><pre>{JSON.stringify(x.data, null, 2)}</pre></details>)}
    </section>
  );
}
