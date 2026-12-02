# Awakened Vardorvis — facts spec

Evidence for the `vardorvis` encounter. The [open questions](./vardorvis-open-questions.md) register lists everything these sources leave unsettled, and [`vardorvis-policy.md`](./vardorvis-policy.md) records the simulator's policy for those rules.

The rules in the sections up to Update history come from the OSRS Wiki, Jagex news posts, the pinned game cache, or RuneLite's gameval constants, and none of them is tick-verified. The [Recorded facts](#recorded-facts-a1-and-a2) section holds what two private Awakened recordings (A1 and A2) show, extracted into [`vardorvisCapture.ts`](../../src/encounters/vardorvis/__tests__/fixtures/vardorvisCapture.ts) and checked by its `fixtures.test.ts`.

## Sources

| Key | Source | Revision |
|---|---|---|
| [V] | [Vardorvis](https://oldschool.runescape.wiki/w/Vardorvis?oldid=15385991) | oldid 15385991 (2026-10-30) |
| [S] | [Vardorvis/Strategies](https://oldschool.runescape.wiki/w/Vardorvis/Strategies?oldid=15404623) | oldid 15404623 (2026-11-17) |
| [H] | [Vardorvis' Head](https://oldschool.runescape.wiki/w/Vardorvis%27_Head?oldid=15302238) | oldid 15302238 (2026-08-15) |
| [T] | [Large Tendril](https://oldschool.runescape.wiki/w/Large_Tendril) | current on 2026-11-28, revision not recorded |
| [J1] | Jagex, [Desert Treasure II - Tweaks and Drop Rates](https://secure.runescape.com/m=news/desert-treasure-ii---tweaks-and-drop-rates?oldschool=1) | 2023-08-03 |
| [J2] | Jagex, [Desert Treasure II - Further Changes](https://secure.runescape.com/m=news/desert-treasure-ii---further-changes?oldschool=1) | 2023-08-09 |
| [J3] | Jagex, [Summer Sweep Up: Combat](https://secure.runescape.com/m=news/summer-sweep-up-combat?oldschool=1) | 2025-06-25 |
| [C] | OpenRS2 cache 2772 (game build 242), the copy `npm run setup` downloads | pinned |
| [RL] | RuneLite `runelite-api/src/main/java/net/runelite/api/gameval/` (BSD-2-Clause) | `ba34df51158d41e86365be1250ae018e62b96d14` |

**Reading caveat.** The Wiki pages were read through a fetch tool that returns a model-written paraphrase, not the raw page text. Numbers stayed consistent across repeated fetches with different prompts. Before any number goes into code, re-read the cited section of the raw page at the pinned revision (`?action=raw&oldid=…`) and mark it verified here.

**Recording caveat.** RuneLite display plugins change what the client shows, and a recorder logs what the client shows: the Vardorvis Projectiles plugin, for one, made recordings log its stand-in projectiles with wrong timing. Keep such plugins off while recording.

Labels: **WIKI** (Wiki text), **JAGEX** (official post), **CACHE** (read from [C]), **RL** (RuneLite gameval names; names hint at roles but do not assign mechanics), **INFERENCE** (derived here, not stated by a source).

## Identity

| Fact | Value | Label |
|---|---|---|
| Boss NPC (post-quest) | 12223 `VARDORVIS`, size 2, combat 784, op Attack, idle 10337, walk 10338 | CACHE, RL |
| Awakened NPC | No separate id in the cache or RuneLite; both Awakened recordings show 12223, so Awakened reuses it with server-side stats | RECORDED |
| Quest NPC | 12224 `VARDORVIS_QUEST`, combat 572 | CACHE, RL |
| Large Tendril (throws the axe) | 12225 `VARDORVIS_BIG_TENTACLE`, size 3, idle 10363, spawn 10364, attack 10365 | CACHE, RL, [T] |
| Travelling axe | 12227 `VARDORVIS_AXE`, size 3, not interactable, idle and walk 10366 | CACHE, RL |
| Static axe tendril | 12229 `VARDORVIS_AXE_STATIC`, size 3, not interactable, sequences 10334–10336 | CACHE, RL |
| Head | 12226 `VARDORVIS_HEAD_TENTACLE` "Vardorvis' Head", size 1, idle 10348 (scream) | CACHE, RL, [H] |
| Spawning | No Vardorvis NPC appears in any static spawn file, so the server spawns every one | CACHE |

The Strategies page's plugin section calls 12225 the static axe and 12227 the moving one. The cache resolves this: 12225 is the Large Tendril and 12229 is the static axe.

## Stats

From the [V] infobox. Where two values are given, the first is at full HP and the second at low HP. **WIKI**, paraphrase-read.

| Stat | Regular | Awakened |
|---|---|---|
| Hitpoints | 700 | 1400 |
| Attack | 280 | 420 |
| Strength | 270 → 360 | 391 → 522 |
| Defence | 215 → 145 | 268 → 181 |
| Magic / Ranged | 215 / 0 | 215 / 0 |
| Attack bonus / Strength bonus | +190 / +10 | +190 / +10 |
| Defence stab / slash / crush | +215 / +65 / +85 | same |
| Defence magic / ranged | +580 / +580 | same |
| Melee max hit | 32 → 43 | 46 → 61 |
| Axe max hit | 35 | 96 |
| Attack style / speed / size | Slash / 5 ticks / 2 | same |
| Elemental weakness | Fire 35% (added 2025-06-25 [J3]) | same |
| Poison / venom resistance | 100% / 100% | same |

The cache params of 12223 match the regular defence bonuses (params 5–8 = 215 / 65 / 85 / 580) and the 5-tick attack speed (param 14 = 5). The param meanings are inferred from those matches, not decoded. **CACHE, INFERENCE**

Other stat rules:
- **HP scaling.** Strength and Defence scale linearly with remaining HP. Defence falls and Strength rises as he takes damage. [V, Fight overview; S, Fight overview] **WIKI**. The footnoted formula `round(0.1021 × damage − 0.2075)` is community data (imgur), and whether it applies per hit or cumulatively is not stated. See the open questions.
- **Stat drains.** Awakened is immune to stat drains [S, Awakened mode]. In regular mode, defence drains work but repeated use cannot reach zero [S, citing a Mod Ash tweet of 2023-07-31 that could not be read directly]. **WIKI**
- **Slayer.** Slayer helmet and black mask bonuses do not apply to Awakened [S; J1]. **WIKI, JAGEX**

## Arena

- **Location.** Map square (17, 53), region 4405 [RL `DiscordGameEventType.java:97`; C], world base (1088, 3392), level 0. The live fight is an instance [V, Trivia]. That the instance copies this square one-to-one is assumed. **CACHE, RL, WIKI**
- **Walls.** `INVISWALL_BLOCKRANGE` (loc 85, which blocks projectiles) encloses local x 31..51, y 16..36 (world 1119..1139, 3408..3428), with chamfered corners cut by diagonal walls. **CACHE**
- **Floor.** The contiguous reachable floor from local (32, 32) is 394 tiles. The centre tile is local (41, 26), world (1129, 3418). **CACHE**
- **Pillars.** Eight blocking 1×1 pillars ring the centre at local (36,24), (36,28), (39,21), (43,21), (46,24), (46,28), (39,31), (43,31). **CACHE**
- **Other blockers.** Strangled trees and corpses near the corners and edges: 48390, 48406 and 48396 (trees), 48414 and 48416 (corpses), 48545 (a plant) and 48574 (a small rock). The entrance is a gap in the west wall at local (31, 36), with the climb-over rocks 49495 just outside at (30, 36). **CACHE**
- **Strategy layout.** The Wiki describes the arena as nine 3×3 quadrants and gives twelve safe tiles for dodging axes: one in each cardinal direction, plus the two in front of each pillar towards the centre [S, Swinging Axes]. **WIKI.** How this maps onto the cache geometry is an open question.
- **Escape tendrils.** Tendrils surround the arena when the fight begins and vanish on his death [S, Fight overview]. Their locs, 47599–47602 (op "Quick-escape"), are server-spawned and appear in no static loc file. **WIKI, CACHE**. The recordings place 47599–47601 on the 48-tile border of x 1123–1135, y 3412–3424 from the first hit until kill + 5; see the [policy](./vardorvis-policy.md#tendril-wall). **RECORDED**

## Mechanics

Each rule is **WIKI** unless marked otherwise. Tick timings are absent wherever the sources give none.

### Melee and movement
- Slash melee only, 5-tick attack speed [V; S]. Melee animation 10340 lasts 60 cycles (2 ticks) [C].
- Protect from Melee reduces the auto by roughly 75% [V; S].
- His autos and specials heal him for 50% of the damage dealt, rounded down [S].
- He routefinds to the player. If he can't reach the player, he either dashes to close the gap or creates an avoidable crack under the player [S]. The dash animation is 10341 (30 cycles, 1 tick) [C].
- He chases at run speed: both recorded moves that needed 2+ steps to reach took 2 tiles, and 47 of 49 that needed one step or none took 1, measured in both recordings with his recorded tile as the north-east corner of his 2x2 (INFERENCE from the recordings, not Wiki text). His pose is walk 10338 on both, and NPC 12223 has no run sequence [C]. He chases "with routefinding" [S, Fight overview]. See [Chase speed](./vardorvis-policy.md#chase-speed).
- Three autos come before the first axes [S, Fight overview].

### Swinging axes
- Large Tendrils rise at the arena edges, throw an axe, and vanish [T].
- **Count, regular.** 1 axe above 690 HP. 2 from 231 to 690 HP, with a chance of a third. 3 below 231 HP [S].
- **Count, Awakened.** 3 guaranteed from 462 to 1,380 HP, with a chance of a fourth. 4 guaranteed below 462 HP (the server packet logs show 3 twice below it). At most 2 axes (and that unlikely) while he has taken under 20 damage [S, Awakened mode].
- **Damage.** Up to 35 regular, 96 Awakened. Protect from Melee halves the initial hit but not the bleed [V; S].
- **Bleed.** 3 damage per hit, 5 in Awakened. [S] gives 14 ticks at one hit every 3 ticks, or every tick while running. [V] gives "3 damage, 5 times, more if moving". The bleed persists through teleports. The packet logs fit neither source ([Server packet logs](#server-packet-logs-p1-and-p2), Bleed).
- **Awakened spawn damage.** Awakened axes also deal damage when they appear, with no bleed, and spawn at regular mode's enrage rate for the whole fight [S, Awakened mode].
- **Paths.** Axes travel straight or diagonally depending on the quadrant they come from [S].
- **Enrage.** During enrage, a new set of axes comes once the previous set has left the arena [S].

### Head Gaze
- Starts below 570 HP, with the pink chat message "Vardorvis' head gazes upon you..." [H; S]. The server sends it as a game message coloured `ff289d` on the first head of every volley (packet logs).
- **Regular.** One green ranged projectile, blocked by Protect from Missiles [H]. It was recoloured from blue on 2023-08-09 [J2]. **WIKI, JAGEX**
- **Awakened.** The head can also fire a blue magic projectile, blocked by Protect from Magic. From 50% HP heads come in pairs one tick apart: the first style is random and the second is always the opposite. At enrage, up to four heads can come in one axe cycle [H; S].
- **Unblocked hit.** Drains 10 prayer points and turns off overheads, blocking them for 3 ticks [H; S].
- **Timing.** He doesn't melee while a head projectile is in flight, and attacks exactly 2 ticks after it lands. The exception is when Darting Spikes causes three consecutive dashes [V; S].
- **Cache ids.** Projectile spotanims are 2520 (magic, sequence 10350) and 2521 (ranged, sequence 10351). The tells on the head are 2549 and 2550, impacts 2551 and 2552 [C, RL]. Flight parameters are server-side and not in the cache.

### Strangle (blood captcha)
- He drives his arm into the ground and tendrils bind the player. Spores appear on screen and must all be clicked away in time, or the tendrils deal high damage [V; S].
- 4 spores minimum, more each use, up to 6 [S].
- **Timer.** [V] says 5 seconds and [S] says 5 game ticks. Awakened is 3 ticks [S]. In every recorded Awakened Strangle clicks count on the 3 ticks after interface 833 opens and it resolves by open + 3; normal mode escapes on open + 3 or + 4 ([policy](./vardorvis-policy.md#strangle-timing)).
- **Damage.** Roughly 25 regular, roughly 40 Awakened [S].
- **Rules.** Only used below 570 HP. Never twice in a row [V; J2]. The player can't attack while bound, but he can [S].
- **Cache and RuneLite ids.** Interface 833 `VARDORVIS_QTE` (children `QTE_MODEL_1..6`), varbits 15071–15076 `VARDORVIS_QTE_1..6`, boss entangle sequences 10342–10344, UI sequences 10367–10375, and the player spore spotanims 2523–2525 [RL, C].
- **Interface 833 components** [C, decoded independently; the IF3 field layout was learned from RuneLite's BSD-2 `cache/src/main/java/net/runelite/cache/definitions/loaders/InterfaceLoader.java` at `ba34df51158d41e86365be1250ae018e62b96d14`]. Twelve components, each decoded to its last byte. 0 is the root layer (fills its parent, an onLoad script 1815). 1 is an empty full-size layer marked no-click-through. 2 is model 48284 (default sequence 10371) and 4 is model 48281 (default 10368), each filling the root, model zoom 220, orthographic, rotations and offsets 0, no action and no listener. 3 is a full-size layer holding 5, the 240×144 spore layer centred in it. 6 to 11 are the spores: model 48285, 48×48, zoom 1400, perspective, rotations and offsets 0, hidden by default, the one action "Destroy". The fixture is `STRANGLE_INTERFACE_833` (`src/encounters/vardorvis/__tests__/fixtures/strangleInterfaceCapture.ts`).
- **The interface's models** [C, INFERENCE from rendering them]. 48284 is a cone receding from the viewer (z 58 at its rim to 424 at its centre, ±580 by about ±390 units) whose faces grow more transparent toward the middle, with red shards around it; its frame-based sequences animate the faces' transparency and turn the shards: 10370 (10 frames, 30 cycles), 10371 (128 frames, 384 cycles) and 10372 (30 cycles). 48281 is four thorned spikes; the skeletal sequences 10367 (30 cycles), 10368 (120) and 10369 (30) curl them into a spiral whose inner turns lie along the edges of the view, closing in on 10367 and drawing back out on 10369. 48285 is the spore, a red square splat with four curled arms about 190 units across; 10373 (20 frames of 1 cycle) grows it from nothing and turns it to face the view, 10374 (60 cycles) is its idle and 10375 (17 frames of 1 cycle) shrinks it away, each also fading its faces.
- **Recorded interface 833** (A1, A2 and the normal-mode kill 20261128-185918, all six Strangles; fixture `STRANGLE_WIDGET_TIMELINES`). Components 2 and 4 play 10370 and 10367 from the open, 10371 and 10368 from 31 cycles after it, and 10372 and 10369 from the tick the Strangle resolves (open + 90 or 91, + 120 for the normal-mode escape on + 4), 30 cycles before the interface closes; their widget transparency stays 0. Each visible spore plays 10373 from the open, 10374 from open + 17, and 10375 from the cycle after its Destroy press, hidden 17 cycles later, its transparency stepping 255 to 0 and back by 15 a cycle. In all 39 presses on a standing spore (these six Strangles and two of 20261129-142100-region-4405, fixture `SPORE_PRESSES`) 10375 starts on the press + 1 and sound 7104 on the press, from the client, before the server tick; a press on a fading spore changes nothing, and a press a tick after A1's failure was still answered (its spore had stood on 10374, opaque, since the failure at + 90). No spore component moves, resizes or appears during a Strangle: the piece that drifts right after a press is 10375 itself, which shrinks the spore to about an eighth and carries it 64 units right and 32 up [C]. The "Attack Vardorvis" entries on the open tick (four of the six) come from menus opened on him before the Strangle. The frame blocks the game view (clicks, menus and hover), and a menu opened before it stays usable ([policy](./vardorvis-policy.md#game-view)).

### Darting Spikes
- He dashes around the player. Cracks appear and release vines "after a few seconds", for up to 25 damage (40 Awakened), healing him for half [V; S].
- Dash count by HP: 1 above about 500 HP, 2 from 231 to 500, 3 below about 130 [S].
- Since 2023-08-09, every dash spawns at least one spike [J2]. Each dash delays his next auto by one tick [S]. **WIKI, JAGEX**
- **Crack pattern.** The first dash makes half an X in a 3×5 area, the second the other half, and the third random tiles in a 5×5 area around the player [S].
- **Recorded random cracks** (server packet logs `vardorvis-awakened-packet-data-1incomplete-death-scrubbed.txt`, `vardorvis-awakened-packet-data-2-scrubbed.txt` and `vardorvis-normal-packet-data-1/2-scrubbed.txt`, with the Scim recordings; [policy](./vardorvis-policy.md#crack-layout)). Every first dart lays its half X exactly. 5 of 28 later crossing darts add one tile of the 5×5 around the player in place of a half X tile the attack already cracked, and the two Awakened third darts, whose half X was all cracked, laid 1 and 2 such tiles and nothing else. Those tiles take their row's delay, at least 6 cycles for a tile 2 to the side. A dart after his chase tick lands beside the player mirrored from the tile his attack began on and lays 0 or 2 tiles of the 5×5, never a half X ([policy](./vardorvis-policy.md#later-darts)).
- **Darts after a Strangle** (the same packet logs; fixture `VARDORVIS_POST_STRANGLE_DARTS`). In all eight recorded Strangles of P1, P2, N1 and N2 he entangled a player on 1131, 3421 from south-west tile 1132, 3421, beside their east, and neither moved before his next dash. In six of the seven Awakened ones (P1 147, 199, 234 and 323, P2 173 and 312, ticks from each log's first tick) his first dart came 8 ticks after the entangle, on the tick of the next axe wave; P2 130 swung there and dashed at 148. In normal mode it came 10 ticks after (N1 103, N2 105). Every one crossed the player to 1129, 3420 with the whole east half X, a second crossed back with the other half, and the third darts laid only random cracks: a dart after a Strangle is an ordinary crossing ([policy](./vardorvis-policy.md#landing)).
- **Cache and RuneLite ids.** Spike spotanims 2508–2518, including warnings 2510/2511 and the short, medium and tall spawns and despawns [C, RL].

### Special selection, phases and enrage
- Specials are picked at random, not in a fixed rotation, and some grow stronger as his HP drops [V; S].
- **Enrage.** At 33% HP (231 regular), starting after his next non-enraged attack, with no visual cue [S]. The Wiki's 33% is for normal mode; 33% of Awakened's health is 462, where the packet logs show no enrage. The server packet logs ([below](#server-packet-logs-p1-and-p2)) put it below a value in (278, 284] if the same one-attack lag applies, or in (207, 259] with no lag; the simulator's 280 with the lag is a policy.
- **HP thresholds, regular:** 690, 570, about 500, 231 and about 130 [S; H].
- **HP thresholds, Awakened:** 1,380, 700 (paired heads) and 462 [S; H]; the packet logs add 1,134 (first head) and an enrage threshold (280 in the policy, open question 10).

## Sounds

Frame sounds attached to the boss sequences (CACHE). Each is listed as sequence:frame → sound:
- **Melee 10340:** 6 → 7075, 21 → 7116, 22 → 7113.
- **Dash 10341:** 2 → 7091, 8 → 7119, 9 → 7071.
- **Entangle start 10342:** 2 → 7133, 3 → 7108, 20 → 7068, 29 → 7063, 33 → 7140.
- **Head scream 10348:** 2 → 7143, 12 → 7120, 16 → 7074.
- **Axe flight 10366:** 1 → 7129.

Also on frames (CACHE): walk 10338 (18 → 7117, 20 → 7092, 21 → 7156, 22 → 7122, 36 → 7073), Strangle end 10344 (7055, 7069), rise 10345 (7134, 7110), death 10346 (7065, 7157, 7052), tendril throw 10365 (7101), static axe sink 10336 (7061, 7123, 7060) and the intro axe's 10335 (2 → 7125, 46 → 7085, 50 → 10197). The interface 833 sequences 10368 and 10371 have none.

Sounds referenced by no frame are probably played by the server. RL names them:
- **Axe impact:** 7083, 7090, 7151.
- **Spikes:** 7126 and 7154 (spawn), 7145 (impact).
- **Boss hit:** 7139.
- **Captcha:** 7056 to 7152.

The recordings settle which the server plays and when (RECORDED, [Recorded sounds](#recorded-sounds)). The sim plays each of those from the encounter, and the canonical table is [audio-sound-ids.md §8](../architecture/audio-sound-ids.md#8-vardorvis).

## Recorded facts (A1 and A2)

Two Awakened attempts recorded with the Scim recorder (schema 4): A1 is `20261128-190810-region-4405.jsonl` and A2 is `20261128-191239-region-4405.jsonl`. Both are the fight inside the instance, so the recorder's world tiles differ from the template tiles the fixture uses. Ticks are relative to the boss's (12223) `npc_spawn` record. A1 covers ticks -32 to 231 and A2 up to 304. Each ends with a teleport out of the arena followed by a death from the axe bleed, which keeps running after the teleport. A1's last in-arena tick is 210, the player is outside from 211, the `actor_death` record for the player is at tick 219 and the "Oh dear, you are dead!" chat at 226. A2's last in-arena tick is 283, the player is outside from 284, `actor_death` is at 286 and the chat at 293. The hits after the teleport have unmapped tiles, so they are in `VARDORVIS_POST_TELEPORT_BLEED` and not in `VARDORVIS_PLAYER_HITS`. The recordings are private and stay out of the repository. Everything below is **RECORDED**, and the export names are in [`vardorvisCapture.ts`](../../src/encounters/vardorvis/__tests__/fixtures/vardorvisCapture.ts).

The boss shows id 12223 in both. Neither attempt reached 462 HP (33%): the lowest boss health-bar ratio seen is 44 out of 100 in A1 and 47 in A2. The server packet logs below reach his enrage.

### Timing
- **Melee** (`VARDORVIS_MELEE_SWINGS`). Anim 10340 gaps are mostly 5 ticks, with longer gaps of 6, 7, 8, 13 and 14 around other actions. The first swing is tick 21 in A1 and tick 14 in A2, so the first-swing delay is not fixed.
- **Melee hit.** The player's hit lands one tick after the swing. The boss heals for half the damage it dealt, rounded down, on the hit's tick (`VARDORVIS_HEALS`, hitsplat type 6 on the boss). A hit of 0 or 1 heals nothing.
- **Dashes** (`VARDORVIS_DASHES`). Anim 10341 takes one tick. Many dashes leave the boss on the same tile ("dashing in place"). Pairs of dashes one tick apart occur in both attempts. Spike warnings (graphic 2510) appear on the dash tick and the spikes (2512) three ticks later. The one spike hit is 40 damage and heals the boss for 20 on the next tick (A2 tick 279).
- **Axe waves** (`VARDORVIS_AXE_WAVES`). Large Tendrils (12225) spawn together, and 3 ticks later they are replaced by the static axe (12229) and the travelling axe (12227). The first wave is tick 29 in A1 and tick 22 in A2. Waves are 8 ticks apart except around a Strangle and one 10-tick gap in A1 (187 to 197). A wave has 3 axes in A1 until tick 163 and 4 from tick 171, while A2 has 3 until tick 168 and then mixes 3 and 4 from tick 176 on. An axe moves 1 tile between its first two snapshots and 2 tiles a tick after, and despawns 5 ticks after `axeTick`.
- **Axe damage** (`VARDORVIS_PLAYER_HITS`). The player standing under a tendril's paired axe on the tendril's spawn tick takes 39 to 45 (`axe-spawn`). A later contact (`axe`) deals 14, 39, 43 or 78 and starts the bleed (chat "You have started bleeding!"). None of the 9 axe hits nor any bleed hit heals him, while every melee hit of 2 or more heals floor(x / 2) and the spike's 40 heals 20. Bleed hits are hitsplat type 67 and deal 5 in A2 and in A1 after the teleport, but 3 in A1's first bleed (ticks 38 to 48). The hits that end each attempt (1 and 3) come with the death, probably capped by remaining HP. From the axe hit both full bleeds have hits on + 6, + 11 and + 16 and none later, with extras between (A1 32: + 7, + 14; A2 42: + 2, + 5, + 9, + 14). The bleed persisted through the teleport in both attempts (`VARDORVIS_POST_TELEPORT_BLEED`).
- **Heads** (`VARDORVIS_HEADS`). A head (12226) spawns on the tick of its projectile. The projectile starts 15 cycles after the record and flies 75 cycles, so it lands 4 ticks after the spawn. Projectile 2521 is the green ranged one and 2520 the blue magic one. Spawns are 14 to 28 ticks apart apart from pairs one tick apart (A1 181 and 182, A2 260 and 261 and 270 and 271) and one gap of 9 in A2. In every pair the second style is the opposite of the first. Pairs appear once the boss ratio is 49 or lower. An unblocked head hit deals 6 (A1) or 5 (A2), and an unblocked head locks protection prayers for three ticks from its impact (`VARDORVIS_PRAYER_LOCKOUT`: 246, 247, 248 in A2, 115, 116, 117 in A1). Each unblocked head sends one red "You've been injured and can't use protection prayers!" on its impact; the white "You've been injured and can't use that prayer!" on the ticks after it answers a refused prayer click, not the lockout itself (P1 334, 335 and 339 red, one per head; P1 335 and 336 white). The impact is spawn + 3, the projectile's end cycle: the 10-prayer drain, the overhead turning off and the red message fall on it. The hitsplat and the projectile_end record follow one tick later. Every first head of a volley spawns on a melee swing tick. The head carries spotanim 2549 (magic) or 2550 (ranged) on its spawn tick, and the player gets 2551 or 2552 90 cycles later.
- **Strangle** (`VARDORVIS_STRANGLES`). Entangle starts (anim 10342) 2 ticks before interface 833 opens, which stays open 4 ticks. 4 spores the first time and 5 the second, in both attempts. Clicks (Destroy, one per spore) land from the second to the fourth tick after opening. A failed Strangle (A1's second) deals 31 on open + 3, the tick before the close, through Protect from Melee and with no heal splat after it. The boss also hits during the Strangle window, with 0 to 4 damage: the entangle swing lands a melee hit, and a swing with no clip 3 ticks after it lands another. Each Strangle replaced the axe wave due before it, and the next wave came 8 ticks after the entangle. The interface's spores sit on a 4 by 3 grid, and the hold (10343), release (10344) and player graphics 2523 to 2525 are detailed in the [policy](./vardorvis-policy.md#strangle).

### Server packet logs (P1 and P2)
Server packet logs of two Awakened kills: P1 `vardorvis-awakened-packet-data-1incomplete-death-scrubbed.txt` (the player died with him at 40 to 64 HP) and P2 `vardorvis-awakened-packet-data-2-scrubbed.txt`. Ticks are relative to each log's first tick (877 and 1399). His exact health is varbit 6099. Two normal-mode kills by the same player corroborate the axe facts: N1 `vardorvis-normal-packet-data-1-scrubbed.txt` (first tick 252) and N2 `vardorvis-normal-packet-data-2-scrubbed.txt` (first tick 428). Facts the tests use are in `VARDORVIS_PACKET_FIGHTS`, `VARDORVIS_PACKET_HEAD_HITS`, `VARDORVIS_PACKET_AXE_HITS`, `VARDORVIS_PACKET_MELEE_THEN_AXE`, `VARDORVIS_PACKET_BLEEDS` and `VARDORVIS_PACKET_AXE_CONTACTS`.
- **First head.** On his first swing whose health after that tick's hits is below 1,134, with no wave needed: P2 62 (1,128) and P1 82 (1,126).
- **Head cadence.** Each later volley before his enrage launches on the first swing in an axe wave's window at least 14 ticks after the last volley, 10 for a pair. Below 700, volleys ride consecutive 8-tick waves (10 of the 14 waves from 700 to 462). From 462 to his enrage only 1 of 6 waves with a swing far enough out carried one.
- **Strangle and heads.** The wave after each of the 7 Strangles carried a volley; a Strangle takes the place of a wave that would have carried one.
- **Enrage.** With the Wiki's one-attack lag, the threshold is in (278, 284]: below it his next attack is ordinary and he is enraged from the one after. With no lag it is in (207, 259]; the logs fit both: P2's dash at 259 (282) laid 2 darts and its next swing (284) a pair; P1's entangle at 278 (315) came before a 3-dart dash (323). In enrage every dash lays 3 darts and 16 of 18 swings outside a Strangle carried a pair (not P2 299, before an entangle, nor P2 335 at 4 HP). He keeps his 5-tick melee, dash clock and Strangles.
- **Axes below 462.** 13 of 15 waves had 4 axes; P1's at 333 (298) and 169 (323, in his enrage) had 3.
- **Head tiles.** All 72 heads rose in the 5 by 5 x 1127 to 1131, y 3416 to 3420; a pair's two heads shared a tile twice (P2 250, P1 336).
- **Head damage.** Unblocked heads hit 4, 5 and 4 (P1 335, 336 and 340).
- **Head impact and removal.** Every impact spotanim on the player (2551 and 2552, all 71 in P1, P2 and N1/N2) is sent at height 124. A single head and the first of a pair are removed on their impact tick (spawn + 3); the second of a pair a tick later (spawn + 4), in all 21 complete pairs (8 in P1, 13 in P2).
- **Chat colors.** "Vardorvis entangles you in some tendrils!" (9 of 9), "You've been injured and can't use protection prayers!" (3 of 3) and "You have started bleeding!" (4 of 4) come as game messages in red `<col=ff3045>`; "You manage to escape from the tendrils." as a spam message in green `<col=229628>` (9 of 9), counted over P1, P2, N1 and N2. The white "You've been injured and can't use that prayer!" answers a refused prayer click (P1 335 and 336).
- **Axe hits.** P1 250, a spawn hit of 45 with no overhead; P2 196, a travelling hit of 36 through Protect from Melee; P2 320, a spawn hit of 35 with Protect from Melee clicked that tick; P1 339, a travelling hit of 68 that killed the player from 68 hitpoints. None heals him.
- **Hit order.** On P2 196 the server sent his melee's 4 (swung on 195) before the axe's 36. On P1 339 it sent "You have started bleeding!" before that tick's head lockout message.
- **Bleed.** Bleed hits come on + 6, + 11 and + 16 after the axe hit, and one more 2 ticks after each tick the player ran 2 tiles from the hit's tick on, one that falls on + 6, + 11 or + 16 merging with it; 1-tile walks add none, and nothing comes after + 16. P2 196: + 6, + 10, + 11, + 14, + 16 with runs on + 4, + 8, + 12, + 16. N2 42: + 2, + 6, + 9, + 11, + 14, + 16 with runs on 0, + 7, + 12. Every P2 bleed hit is 5 and every normal-mode one 3, hitsplat 67, through Protect from Melee.
- **Bleed and his death.** N2's bleed from the hit on 179 had + 5, + 6 and + 11; he died on 194 (+ 15) and the + 16 hit never came.
- **Axe contact on server tiles (normal mode).** N2: running onto `path[0]`'s centre on the axe's spawn tick (178) is a hit on 179 from `path[1]`. N1: the axe stepped onto the player's tile on 63 as they ran diagonally out of its new footprint, through a tile it newly covered, with no hit.
- **Dash cadence.** 20 of the 22 dash attacks came after exactly 5 of his attacks (melee swings, entangles and hidden swings all count; a dash due on an entangle or its hidden swing came on the next slot, 8 ticks after the entangle). The other two came after a sixth swing: P1 118 → 123 and P2 119 → 124, each fight's fourth dash attack, 103 ticks after his first swing (P1 15, P2 16), with the player on (1133, 3423) running to (1131, 3421) on the sixth swing's tick. The count held from 1,316 health down to 131; his health set only the dart count. N1 and N2 (normal mode) dashed after 6 attacks in 7 of 8, N2 137 → 142 after 7. Open question 7.
- **Wave gaps.** Waves are 8 ticks apart outside Strangles, below 462 too, except two 9-tick gaps in P2 (237 to 246 and 254 to 263) while his swings kept their 5-tick cadence.

### Recorded sounds
Extracted into [`vardorvisSoundCapture.ts`](../../src/encounters/vardorvis/__tests__/fixtures/vardorvisSoundCapture.ts) with the normal kill (K) as corroboration. An `area_sound` with an NPC source is a frame sound and every one recorded is on a cached clip above; the unsourced ones are server-sent:
- **Tendril wall.** 7088 and 3906 (synth) on the first-hit tick it rises (A1 20, A2 13, K 8); 7155 (synth) as it goes at kill + 5 (K 183).
- **Axes.** 7078 (synth) on every wave's tendril tick. 7083 (synth) on every axe hit, the tendril-spawn hit included; a travelling axe's hit, which starts the bleed, adds 7081 `BLEED_START`. A2 282 played 7083 on the teleport tick with no hitsplat recorded.
- **Boss hit.** 7139 (`area_sound` range 10 on his south-west tile) once on a tick whose first splat on him is damage; nothing when the first splat is a zero, so he has no block sound.
- **Heads.** 277 for a magic head and 3539 for a ranged one (synth) on its spawn tick, then 4015 (synth) on the impact tick, spawn + 3, whether blocked or not.
- **Darting Spikes.** 7154 (`area_sound` range 10 on the player's tile) with every dash that leaps across the player and never with a dash in place; on each tick spikes land, one 7109 (`area_sound` range 10, delay 30, on the first spike tile) and one 7145 (synth).
- **Strangle.** 565 on the entangle swing, 7099 as the interface opens, 7104 once per press on a standing spore (played by the client on the click's own cycle, even a tick after a failure; fixture `SPORE_PRESSES`), 2414 when cleared and 7086 when failed, on the resolving tick.
- **Not Vardorvis's.** 65535 (sound id -1) on a head's tile the tick after it spawns, and the player's own prayer, weapon, food, equipment, hitsplat and thrall sounds.

### Geometry
- **Entry and spawn** (`ENTRY_TILE`, `VARDORVIS_SPAWN_FACING`). The player enters on template tile [1119, 3428]: both recordings and the normal-mode packet logs (N1, N2) teleport the player there when the boss spawns. The boss spawns facing 768, north-west: orientation 768 on NPC 12426 in both recordings, and `spawnangle=north-west` in the normal logs.
- **Arena** (`VARDORVIS_ARENA_COLLISION`). 397 walkable template tiles inside x 1119 to 1139, y 3408 to 3428, of which 394 are reachable from the centre. This matches the cache floor count above.
- **What a recorded NPC tile means.** The recorder writes `WorldPoint.fromLocal` of the actor's local position, which is the middle of its footprint. For a size-3 tendril or axe that is the centre tile (local = tile × 128 + 64). For the size-2 boss the middle is a tile corner (local (8320, 5376) = (65 × 128, 42 × 128) at the spawn), so the recorded tile [1129, 3418] is the footprint's north-east tile and the south-west tile is [1128, 3417].
- **Axe routes.** Each of the 8 tendril tiles always sends its axe along the same 6 tiles (all 163 recorded axes): one step from the tendril to the first tile, then 1, 2, 2, 2 and 1, ending on the opposite edge of the inner floor. The last tile is the `npc_despawn` record's tile, one step past the last snapshot tile.
- **Tendril and axe tiles** are in the `tendril` and `path` fields. Tendrils spawn on 8 edge tiles: (1124, 3413), (1124, 3418), (1124, 3423), (1129, 3413), (1129, 3423), (1134, 3413), (1134, 3418) and (1134, 3423), with orientations in steps of 256.

## Update history

| Date | Change | Source |
|---|---|---|
| 2023-08-03 | Clickbox improvements. The quest version was rebalanced. Slayer bonuses no longer apply to Awakened | [J1] |
| 2023-08-09 | The head projectile is green (ranged). Every dash spawns at least one spike. No two Strangles in a row | [J2] |
| 2024-02-28, 2024-03-27 | Separate ranged and magic gaze sounds, then a shortened magic head sound | [V, Changes; H] |
| 2025-06-25 | Fire elemental weakness 35% | [V, Changes; J3] |

No source found any change to HP, max hits or timings since release.
