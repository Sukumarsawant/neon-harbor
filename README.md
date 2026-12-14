<p align="center"><img src="docs/logo.svg" width="128" alt="Neon Harbor logo"></p>

<h1 align="center">Neon Harbor</h1>

<p align="center"><em>A city that remembers you, and police who answer in proportion.</em></p>

<p align="center"><a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a></p>

A top-down browser city where the people remember you and the police answer in proportion to what you did.

- **NPCs who remember.** Five named characters keep their own memories of what they saw you do, what you said to them and what they heard from each other. When you talk to them, the memories that matter most are retrieved and used in the reply, and they can act on them: call the police, refuse to talk, give a tip or offer you work.
- **A wanted level built from concrete actions.** Every crime has a heat value. Heat only counts when someone saw it: police see it at once, a civilian phones it in a few seconds later at half the heat, and nobody seeing it means nothing happens. Stars come from heat, and each star level sends a fixed, larger police response that searches where you were last seen.
- **Missions written as structured JSON and checked before you can play them.** A mission giver writes a mission with an LLM. It must match a JSON Schema and pass nine game rules (reachable, enough time, a sane reward and more). If it fails, the errors are sent back to the model to fix, twice at most, and then a procedural generator takes over. A broken mission never reaches the player.

Built for HACK CITY (hack2skill). Primary problem statement: **AI Wanted Level & Police Response**. It also covers **AI NPC Interaction** and **AI Dynamic Mission Generator**.

![Rosa remembers being shoved two minutes earlier and calls the police](docs/screenshots/04_rosa_remembers.png)

## Quickstart

One command, from a clean clone:

```bash
docker compose up --build
```

Then open http://localhost:3000. With no key set, dialogue and missions come from the built-in rules engine and procedural generator, so the game is fully playable offline.

To use an LLM, copy `.env.example` to `.env` and fill it in before running the command above. Any OpenAI-compatible chat completions server works, including a local Ollama or llama.cpp server.

```bash
cp .env.example .env    # then set LLM_API_KEY, and LLM_BASE_URL / LLM_MODEL if not OpenAI
```

Without Docker (Node 20 or newer):

```bash
npm install
npm run build && npm start      # or: npm run dev
```

Other commands:

| Command | What it does |
|---|---|
| `npm test` | 31 unit tests: wanted level, police, arrests, gossip, memory, schema, validator, LLM repair and fallback |
| `npm run eval` | Runs every offline evaluation and rewrites `eval/results.md` and `eval/results.json` |
| `npm run eval:llm` | Measures a live LLM writing missions (needs `LLM_API_KEY`); writes `eval/llm-results.md` |
| `npm run typecheck` | TypeScript check |

## How to play

| Key | Action |
|---|---|
| WASD or arrows | Move |
| E | Talk to the person next to you |
| F | Shove the person next to you |
| V | Spray graffiti on the wall next to you |
| G | Get into or out of a car (taking one that is not yours is stealing) |
| T | Tip the person next to you $20 |
| Esc | Close a conversation |

The side panel shows the current mission, what the police are doing, a log of everything that happened, each person's trust and memory count, and an **AI inspector** with the exact prompt, raw model output and validation result for every AI call.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Canvas renderer + HUD<br/>src/ui] --> Store[Zustand store]
    Store --> World[Game world<br/>src/game]
    World --> Wanted[Wanted level<br/>heat, witnesses, cooling]
    World --> Police[Police dispatch + unit AI<br/>A* paths, line of sight]
    World --> Mem[NPC memory store<br/>embeddings + scored retrieval + gossip]
  end
  Store -- "player line + top 4 memories" --> DAPI[/api/dialogue/]
  Store -- "giver, stars, trust, recent memories" --> MAPI[/api/mission/]
  DAPI --> LLM[(OpenAI-compatible LLM)]
  MAPI --> LLM
  DAPI --> Check[Reply check:<br/>JSON schema, cited memory ids,<br/>action grounding]
  MAPI --> Val[Mission validator:<br/>JSON Schema + rules S1 to S9]
  Val -- errors --> LLM
  Val -- "still invalid after 2 repairs" --> Proc[Procedural generator]
  Check -- rejected or no key --> Rules[Rules engine]
```

| Folder | Contents |
|---|---|
| `src/game` | City grid and places, A* pathfinding, line of sight, wanted level, police dispatch and unit behaviour, NPC definitions, the world step function |
| `src/ai` | Text embeddings, NPC memory, dialogue (LLM and rules engine), mission prompt, validator, procedural missions, LLM client |
| `src/ui` | Canvas drawing, game store, React HUD and panels |
| `app/api` | `dialogue`, `mission` and `status` routes (30 requests a minute per IP on the AI routes) |
| `schemas/mission.schema.json` | The mission JSON Schema |
| `scripts` | Evaluations and the mutation set used to test the validator |

### Wanted level

1. A crime adds heat only if it was witnessed. A police unit or Officer Malik seeing it adds the full heat at once. A named NPC or passer-by seeing it adds half the heat after a 3 second delay, as a phoned-in report. With no witness it adds nothing.
2. Stars come from heat thresholds. The police are sent to the last place a crime was seen or reported.
3. Units see with line of sight; buildings block it, except for the helicopter. While any unit sees you, the last known position updates and heat does not cool.
4. Once you are out of sight long enough, heat cools until the stars reach zero, and surplus units drive back to HQ.
5. An officer who reaches you starts an arrest. Stand still for 2 seconds and you are busted: a fine, a respawn at Police HQ and a cleared wanted level. Breaking away is itself a crime.

### NPC memory

Each memory is stored with an embedding (hashed word and word-pair features, 512 dimensions, with a small synonym map so "pushed" finds "shoved"). When you speak, the four memories with the highest score are given to the NPC:

`score = 1.0 x similarity + 0.5 x recency + 0.4 x importance/10`, where recency halves every 10 minutes of game time.

Every 20 seconds each NPC passes its most important memory to someone else, so news of what you did spreads. Each memory is passed on at most twice.

### Numbers the game uses

These come straight from the code (`scripts/weights.ts` builds this table).

| What | Value |
|---|---|
| Heat: shoved someone (`shove`) | 15 |
| Heat: sprayed graffiti on a wall (`vandalise`) | 12 |
| Heat: stole a car (`steal_car`) | 35 |
| Heat: drove fast past the police (`reckless_driving`) | 6 |
| Heat: knocked a pedestrian down with a car (`hit_pedestrian`) | 55 |
| Heat: rammed a police car (`ram_police`) | 80 |
| Heat: ran from an officer (`flee_officer`) | 25 |
| Heat: was reported to the police by someone who knows you (`reported_by_npc`) | 30 |
| Stars 1 to 5 at heat | 25, 70, 150, 260, 400 |
| Civilian report | 50% of the heat, after 3 s |
| Cooling starts after out of sight for | 6 s + 3 s per star |
| Cooling rate | 18 heat per second |
| Units at 1 star | 1 patrol |
| Units at 2 stars | 2 patrol |
| Units at 3 stars | 3 patrol, 1 roadblock |
| Units at 4 stars | 4 patrol, 1 roadblock, 1 helicopter |
| Units at 5 stars | 4 patrol, 2 roadblock, 1 helicopter, 2 swat |
| Memory score | 1 x similarity + 0.5 x recency + 0.4 x importance/10; recency halves every 600 s |
| Gossip | each memory passed on to at most 2 people |

## Which parts are AI-generated, and how they are checked

| Part | Who writes it | How it is checked before the player sees it |
|---|---|---|
| NPC replies, mood and action | LLM when `LLM_API_KEY` is set; otherwise the rules engine | Must be JSON matching the reply schema. Every memory id it cites must be one it was given, so it cannot invent a past. `call_police` is only allowed when the NPC remembers a serious crime and distrusts you, or is police and you are wanted; `offer_mission` is not allowed when trust is negative. A rejected reply is replaced by the rules engine's reply and the inspector shows why. |
| Missions | LLM when a key is set; otherwise the procedural generator | JSON Schema (`schemas/mission.schema.json`), then rules S1 to S9 below. Invalid output is sent back with the errors, up to 2 times, then the procedural generator is used. |
| Wanted level, police response, city, pathfinding | Hand-written code | No AI involved; covered by unit tests. |
| Procedural missions | Hand-written templates with seeded randomness | Pass the same validator; 1,000 of 1,000 pass in the evaluation. |

Mission rules after the schema:

| Rule | Checks |
|---|---|
| S1 | Every delivery has an earlier pickup of the same item, and every pickup is delivered |
| S2 | An evade objective needs the mission to start with at least 1 star |
| S3 | The highest allowed wanted level is not below the starting one |
| S4 | The first objective is not where the mission starts |
| S5 | No objective repeats the one before it |
| S6 | Every place can be reached from the giver |
| S7 | The time limit is at least 1.2 times the estimated time to finish |
| S8 | The reward is between $100 and $1,000 per point of difficulty |
| S9 | The mission id is not already used |

Two warnings do not block a mission: the briefing should name every place it sends you, and a time limit over 6 times the estimate is flagged as too loose.

## Evaluation

Full results, produced by `npm run eval`, are in [eval/results.md](eval/results.md). The headline numbers:

**Mission validator**

- Good missions accepted: 1000 of 1000 procedural missions (100.0%).
- Broken missions rejected: 750 of 750 (100.0%), 50 per kind of fault below.

**NPC memory retrieval** (600 cases, the asked-about memory among 12 to 30 others)

| Retrieval | Recall@1 | Recall@3 |
|---|---|---|
| Newest memories only (baseline) | 5.7% | 15% |
| Text similarity only | 69.5% | 81.5% |
| Similarity + recency + importance (used in the game) | 61.3% | 81.2% |

Similarity alone puts the asked-about memory first more often. The game still uses the weighted score, because it lets a vague question like "Do you remember me?" bring up the most recent serious thing you did; this table does not measure that case.

**Wanted level** (scripted runs of the real game loop)

| Scenario | Peak stars | Units sent at the peak | Seconds until the wanted level cleared | Busted |
|---|---|---|---|---|
| Spray paint where nobody can see | 0 | none | never wanted | no |
| Shove Rosa at her cart, seen only by her | 0 | none | never wanted | no |
| Steal a car in front of Officer Malik, then hide | 1 | 1 patrol | 10 | no |
| Steal a car and ram a police car, then hide | 2 | 2 patrol | 17 | no |
| Ram police, knock someone down, run from an arrest, then hide | 3 | 3 patrol, 1 roadblock | 25 | no |
| Everything in front of the police, then hide | 5 | 4 patrol, 2 roadblock, 1 helicopter, 2 swat | 47 | no |
| Steal a car in front of Malik and stand still | 1 | 1 patrol | 5 | yes |

**Not measured here:** how often a live LLM writes a valid mission. The build machine had no LLM key, so no live numbers are included. Run `LLM_API_KEY=... npm run eval:llm` to produce them for your model; the LLM paths themselves are covered by unit tests with a scripted model.

## Screenshots

| | |
|---|---|
| ![City](docs/screenshots/01_city.png) The city | ![Shove](docs/screenshots/02_shove_rosa.png) Shoving Rosa at her taco cart |
| ![Police](docs/screenshots/03_wanted_police.png) Stealing a car in front of Officer Malik: 1 star, a patrol sent | ![Remembers](docs/screenshots/04_rosa_remembers.png) Two minutes later Rosa remembers and calls the police |
| ![Offer](docs/screenshots/05_mission_offer.png) A mission offer with its source and validation | ![Mission](docs/screenshots/06_mission_active.png) A mission under way |
| ![Inspector](docs/screenshots/07_inspector.png) The AI inspector | |

The screenshots were taken with the rules engine (no LLM key). `docs/demo/shoot.mjs` retakes them with Playwright.

## Deploying

The app is a standard Next.js app, so it deploys to Vercel as is: import the repository, add `LLM_API_KEY` (and `LLM_BASE_URL`, `LLM_MODEL` if needed) as environment variables, and deploy. The Docker image also runs on any container host (Render, Railway, Fly.io).

## Demo

A 60 second script is in [docs/DEMO.md](docs/DEMO.md).

## Limits

- The city is a fixed grid; only the missions and dialogue are generated.
- NPC memory lives in the browser and resets when the page reloads.
- The embedding is a hashed bag of words, not a neural model. It is fast and runs offline, but it misses paraphrases outside its small synonym map.
- No live LLM results are included (see Evaluation).
- All characters, places and art are original to this project.

## License

MIT. See [LICENSE](LICENSE).
