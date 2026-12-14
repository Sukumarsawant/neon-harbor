# Evaluation results

Produced by `npm run eval` (scripts/eval-all.ts). Every run uses fixed seeds, so it gives these exact numbers again.

## 1. Mission validator

- Good missions accepted: 1000 of 1000 procedural missions (100.0%).
- Broken missions rejected: 750 of 750 (100.0%), 50 per kind of fault below.

| Fault put into a good mission | Rule that should catch it | Rejected | Caught by that rule |
|---|---|---|---|
| place that does not exist | schema | 50/50 | 50/50 |
| person who does not exist | schema | 50/50 | 50/50 |
| extra field | schema | 50/50 | 50/50 |
| missing field | schema | 50/50 | 50/50 |
| wrong type | schema | 50/50 | 50/50 |
| unknown objective type | schema | 50/50 | 50/50 |
| delivery with no pickup | S1 | 50/50 | 50/50 |
| pickup never delivered | S1 | 50/50 | 50/50 |
| evade with no police | S2 | 50/50 | 50/50 |
| limit below starting stars | S3 | 50/50 | 50/50 |
| starts where it already is | S4 | 50/50 | 50/50 |
| same objective twice | S5 | 50/50 | 50/50 |
| not enough time | S7 | 50/50 | 50/50 |
| reward out of range | S8 | 50/50 | 50/50 |
| id already used | S9 | 50/50 | 50/50 |

## 2. NPC memory retrieval

600 cases. Each NPC holds 12 to 30 memories; one planted event is asked about in other words. Recall@1 means the right memory came first; recall@3 means it was in the three the NPC is given to answer from.

| Retrieval | Recall@1 | Recall@3 |
|---|---|---|
| Newest memories only (baseline) | 5.7% | 15% |
| Text similarity only | 69.5% | 81.5% |
| Similarity + recency + importance (used in the game) | 61.3% | 81.2% |

Similarity alone ranks the asked-about memory first more often, because the recency and importance terms sometimes lift another serious event above it. Both give the NPC the right memory in its top three about four times in five. The game keeps the weighted score because it lets a vague question like "Do you remember me?" bring up the most recent serious thing the player did, which similarity alone cannot do; this table does not measure that case.

## 3. Wanted level and police response

Scripted runs of the real game loop. After the act, the player hides in a quiet corner unless the row says otherwise.

| Scenario | Peak stars | Units sent at the peak | Seconds until the wanted level cleared | Busted |
|---|---|---|---|---|
| Spray paint where nobody can see | 0 | none | never wanted | no |
| Shove Rosa at her cart, seen only by her | 0 | none | never wanted | no |
| Steal a car in front of Officer Malik, then hide | 1 | 1 patrol | 10 | no |
| Steal a car and ram a police car, then hide | 2 | 2 patrol | 17 | no |
| Ram police, knock someone down, run from an arrest, then hide | 3 | 3 patrol, 1 roadblock | 25 | no |
| Everything in front of the police, then hide | 5 | 4 patrol, 2 roadblock, 1 helicopter, 2 swat | 47 | no |
| Steal a car in front of Malik and stand still | 1 | 1 patrol | 5 | yes |

## Numbers the game uses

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

## Not measured here

How often a live LLM writes a valid mission first time, after repair, or not at all: run `LLM_API_KEY=... npm run eval:llm` with your own key. It writes eval/llm-results.md. No such run is included, because the build machine had no LLM key.
