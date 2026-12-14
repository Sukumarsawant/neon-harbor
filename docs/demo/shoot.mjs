// Takes the README screenshots by playing the game through its demo hook (window.neonHarbor).
// Usage: node docs/demo/shoot.mjs http://localhost:3000 docs/screenshots
// Needs Playwright with a Chromium; set CHROMIUM_PATH to use a specific browser binary.
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:3000";
const out = process.argv[3] ?? "docs/screenshots";
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: (process.env.CHROMIUM_ARGS ?? "").split(" ").filter(Boolean) } : {});
const page = await browser.newPage({ viewport: { width: 1600, height: 860 } });
await page.goto(base);
await page.waitForFunction(() => window.neonHarbor);

const game = (fn, arg) => page.evaluate(fn, arg);
// Advance the simulation quickly without real time passing.
const advance = (seconds) => game((s) => { const st = window.neonHarbor.getState(); for (let i = 0; i < s * 10; i++) st.tick({ dx: 0, dy: 0 }, 0.1); st.bump(); }, seconds);
const goTo = (pt) => game((p) => { window.neonHarbor.getState().world.player.pos = p; window.neonHarbor.getState().bump(); }, pt);
const settle = () => page.waitForTimeout(350);

await advance(3); await settle();
await page.screenshot({ path: `${out}/01_city.png` });

// 1. Shove Rosa at her taco cart.
await goTo({ x: 15, y: 4 }); await settle();
await page.keyboard.press("KeyF"); await advance(4); await settle();
await page.screenshot({ path: `${out}/02_shove_rosa.png` });

// 2. Steal a car in front of Officer Malik at the fountain.
await game(() => { const w = window.neonHarbor.getState().world; w.cars[0].pos = { x: 23, y: 12 }; w.player.pos = { x: 24, y: 12 }; });
await page.keyboard.press("KeyG"); await advance(1.5); await settle();
await page.screenshot({ path: `${out}/03_wanted_police.png` });

// 3. Drive away and keep going until the police lose you (about two minutes in game time).
// (Scripted: the player is moved to a quiet corner instead of driving there.)
await game(() => { const w = window.neonHarbor.getState().world; w.player.car = null; w.player.arrestTimer = 0; w.player.pos = { x: 1, y: 30 }; });
await advance(110); await settle();
const stars = await game(() => window.neonHarbor.getState().world.wanted.stars);
if (stars !== 0) throw new Error(`expected the wanted level to have cleared, got ${stars}`);

// 4. Two minutes later, talk to Rosa.
await goTo({ x: 15, y: 4 }); await settle();
await page.keyboard.press("KeyE"); await page.waitForSelector("[data-testid=chat-input]");
await page.fill("[data-testid=chat-input]", "Hey Rosa, do you remember me?");
await page.keyboard.press("Enter");
await page.waitForSelector(".line.npc"); await settle();
await page.screenshot({ path: `${out}/04_rosa_remembers.png` });
await page.keyboard.press("Escape");

// 5. Ask Old Tomas for work: the mission offer with its validation result.
await goTo({ x: 44, y: 16 }); await settle();
await game(() => window.neonHarbor.getState().askForWork("tomas"));
await page.waitForSelector("[data-testid=offer]"); await settle();
await page.screenshot({ path: `${out}/05_mission_offer.png` });
await page.click("text=Accept"); await advance(2); await settle();
await page.screenshot({ path: `${out}/06_mission_active.png` });

// 6. The AI inspector.
await page.click("text=AI inspector"); await page.click(".inspector details summary"); await settle();
await page.locator(".side").screenshot({ path: `${out}/07_inspector.png` });
await browser.close();
console.log("screenshots written to", out);
