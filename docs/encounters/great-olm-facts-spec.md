# Great Olm — Facts Spec

Authoritative simulation facts for the solo Great Olm encounter (`kind: 'great_olm'`, slug `/olm`),
derived from OSRS Wiki (`/w/Great_Olm`, `/w/Great_Olm/Strategies`), We Do Raids solo guides,
OpenRS2 cache 2772 (build 242, map square `50,89` / region `12889`), crowd-sourced RuneLogs
normal-world captures (25 runs), and RSProx packet captures (`sub-843`, `sub-3282`, `sub-3285`,
`sub-3389`, and `sub-820`).

## Arena & Coordinates (Direct OSRS Space)

- **Map square**: `(50, 89)` (`region 12889`), direct OSRS coordinates (`+X` east, `+Y` north, `+Z` up).
- **Combat floor**: all 183 contiguous walkable tiles of map `50,89` — `x ∈ [28..37]`, `y ∈ [35..52]` (excluding NE crystal rock `(37, 52)`), plus Mystical Barrier entrance `x ∈ [31..34]`, `y = 34`; center symmetry axis `y = 44`.
- **Player start**: `[32, 38]` (south-center entrance inside the barrier).
- **Shadow alcoves**:
  - Olm on **East** wall: `[27, 40]` is walkable (used in 12:0 Shadow cycles); `[38, 48]` is blocked.
  - Olm on **West** wall: `[38, 48]` is walkable (used in 8:1 Shadow cycles); `[27, 40]` is blocked.
- **5×5 NPC clickboxes** (cache 2772 model `32709`, invisible cube):
  - East (`facingAngle = 512`, West): Right Claw (`7553`, Mage) `[38, 47]`, Head (`7554`) `[38, 42]`, Left Claw (`7555`, Melee) `[38, 37]`.
  - West (`facingAngle = 1536`, East): Left Claw (`7555`, Melee) `[23, 47]`, Head (`7554`) `[23, 42]`, Right Claw (`7553`, Mage) `[23, 37]`.
- **Animated wall-pocket LOCs** (`sizeX = 5, sizeY = 8`):
  - East (`rotation = 1`): Head `[38, 42]`, Left Claw `[38, 37]`, Right Claw `[38, 47]`.
  - West (`rotation = 3`): Head `[20, 42]`, Left Claw `[20, 47]`, Right Claw `[20, 37]`.
  - Active/Hidden/Empty LOC IDs: Head `29881/29880/29882`, Left Claw `29884/29883/29885`, Right Claw `29887/29886/29888`.
  - Static empty pockets (`29882`, `29885`, `29888`) are excluded from static map rendering and managed by `OlmSceneObjectController`.

## 4-Tick Cycle & Head Turning

- Olm acts once every **4 ticks** (`AUTO_1 -> NULL -> AUTO_2 -> SPECIAL`), executing in **Band 3** (`completeNpcBand`, pre-player-movement and pre-player-attack, matching live OSRS packet captures): Olm's head turning and attack on tick `T` evaluate the player's start-of-tick tile (where they stood at the end of tick `T - 1`) and prior-tick claw hits before Band 4 executes any movement, drag, or player swing queued for tick `T`.
- Signed lateral offset `s`: `44 - y` when Olm is East; `y - 44` when Olm is West (`s < 0` Mage / `LEFT`, `s = 0` Center / `MIDDLE`, `s > 0` Melee / `RIGHT`).
- **LOS membership** (symmetric around center row `y = 44`):
  - `LEFT` (LHS / Mage): `s <= 0` (East `y >= 44`, West `y <= 44`; first tile outside is `Mage Back` `s = +1`: East `[37, 43]`, West `[28, 45]`)
  - `MIDDLE` (Center): `s ∈ [-5, +5]` (East & West `y ∈ [39..49]`; first tiles outside are `Mage Far` `s = -6`: East `[37, 50]`, West `[28, 38]` and `Pinky` `s = +6`: East `[37, 38]`, West `[28, 50]`)
  - `RIGHT` (RHS / Melee): `s >= 0` (East `y <= 44`, West `y >= 44`; first tile outside is `Mage Mid / Turn` `s = -1`: East `[37, 45]`, West `[28, 43]`, moving onto LHS out of RHS LOS)
- **Head turning (solo, verified across East and West walls in RSProx `sub-843`, `sub-3282`, `sub-3285`, `sub-3389`)**:
  - **Outside current LOS (`!visible`)**: Olm skips the scheduled attack/special and turns (setting `shiftedAuto = true` when the skipped slot is `AUTO_1` or `AUTO_2`):
    - From `MIDDLE` (or when exclusively outside `MIDDLE` LOS `|s| >= 6`): turns toward the player's outer side (`Mage Far -> LEFT`, `Pinky -> RIGHT`).
    - From `RIGHT` into LHS/MIDDLE overlap (`Mage Mid / Turn` `s <= -1`): snaps `RIGHT -> LEFT` (`7343`/`7379`) if Mage Hand (Right Claw) took a non-splash hit since the last cycle action (canonical 12-tick 3:0 Mage Hand); otherwise turns `RIGHT -> MIDDLE` (`7342`/`7378`, e.g., when 3:0 Hit #1 splashes or during 4:1 Melee Turn).
    - From `LEFT` into RHS/MIDDLE overlap (`s >= +1`): snaps `LEFT -> RIGHT` (`7344`/`7380`) if Melee Hand (Left Claw) took a non-splash hit; otherwise turns `LEFT -> MIDDLE` (`7340`/`7382`).
  - **Inside current LOS (`visible`) on Auto slots** (`AUTO_1`, `AUTO_2`, or deferred `shiftedAuto` firing on `NULL`/`SPECIAL`): Olm always keeps its current facing, attacks, and preserves pending claw-damage flags across the tick.
  - **Inside current LOS (`visible`) on non-auto slots** (unshifted `NULL` or unshifted `SPECIAL`):
    - Scheduled Left Claw specials still fire on `SPECIAL` even if Olm turns on the same tick (`!visible` skips the special).
    - From `MIDDLE` (`s ∈ [-5, +5]`): non-splash Mage Hand damage with `s <= 0` turns `MIDDLE -> LEFT`; non-splash Melee Hand damage with `s >= 0` turns `MIDDLE -> RIGHT`; claw damage from strictly the opposite half (`s > 0` for Mage, `s < 0` for Melee) keeps `MIDDLE`.
    - On the center axis `s = 0` (`y = 44`): non-splash damage to the opposite claw snaps directly across (`RIGHT -> LEFT` on Mage hit, `LEFT -> RIGHT` on Melee hit).
    - In Head Phase (after both claws fall): non-auto slots return `LEFT`/`RIGHT -> MIDDLE` when standing near center (`|s| <= 2` without fresh claw damage).
- **Double Auto (`shiftedAuto`)**: Turning while `!visible` on `AUTO_1` or `AUTO_2` sets `shiftedAuto = true`, deferring the skipped Head auto onto the following slot (`NULL` or `SPECIAL`). On `SPECIAL`, a deferred `AUTO_2` Head auto co-fires with any scheduled Left Claw special (`4/4` RSProx); leaving LOS on `SPECIAL` skips both.

## Combat & Specials

- **NPC Stats (Solo)**: Head `7554` (800 HP, Magic 250, Ranged def 50, Melee/Magic def 200), Right Claw `7553` (600 HP, Magic 87, Magic def 50, Melee/Ranged def 200), Left Claw `7555` (600 HP, Melee def 50, Magic/Ranged def 200), all tagged `dragon`.
- **Style damage rules**:
  - Right Claw (`7553`): full Magic damage; Melee/Ranged reduced to `floor(dmg / 3)`.
  - Left Claw (`7555`): full Melee damage; Magic/Ranged reduced to `floor(dmg / 3)`; `0` while clenched (`blockStatDrains: true`); inverted to heal during Auto-Heal.
  - Head (`7554`): invulnerable (`0`) until Head Phase; full Ranged damage in Head Phase; Melee/Magic reduced to `floor(dmg / 3)`.
- **CoX Combat Extensions**:
  - Twisted Bow Magic cap: `350` in Great Olm (`encounterRules.twistedBowMagicCap`).
  - Dragonbane: Dragon hunter lance (`22978`, `+20%` accuracy / `+20%` damage), Dragon hunter crossbow (`21012`, `+30%` accuracy / `+25%` damage) vs `'dragon'` targets.
  - Overload(+) (`20996..20993`): 500 ticks, `5 × 10` self-damage ticks (requires ≥ 51 HP; skipped on Auto-Prepot), re-boosts combat stats every 25 ticks, heals 50 HP and resets boosted combat stats on expiry.
- **Left Claw Clench**: When the Right Claw is alive and the Left Claw takes ≥ 30 Melee damage within 8 ticks, it clenches for 44 ticks (immune to damage and defence/stat drains from DWH/Elder Maul).
- **Standard Auto Timing & Projectiles (RSProx `MAP_PROJANIM`)**:
  - Head autos (`1339` Magic / `1340` Ranged) launch with `startDelayCycles = 32`, `slope = 5`, `startOffset = 0`, `startHeight = 340` (`MIDDLE`) / `355` (`RIGHT`) / `360` (`LEFT`), `endHeight = 160`, and distance-scaled `endDelayCycles = 41 + 5 * dist` (Chebyshev distance to 5×5 Head); hitsplat impact lands at `max(1, floor((endDelayCycles - 1) / 30))` (`dist <= 3 -> 1t`, `dist 4..9 -> 2t`, `dist >= 10 -> 3t`).
- **Left Claw Special Rotation & Solo Variants**:
  - Rotation: `Crystal Burst (LOC 30033 -> 30034 + 1353 shatter after 4t, 20–30 typeless + shove, discarding walk target) -> Lightning (1356, 15–25 typeless + 5t movement freeze + 5t protection prayer disable) -> Teleport Portals (solo 1 portal, 1359/1363, 8t countdown, min(50, 10 + 5 * dist) typeless + warp + boss heal, discarding walk target) -> [P3 only] Left-Hand Auto-Heal (16t damage inversion)`.
  - When Right Claw is dead or crippled, Left Claw transitions to `crippledIdle` (`7365`, via `7363`/`7364`) and plays solo special animations `7366` (Crystal Burst), `7368` (Lightning), `7369` (Portals), and `7367` (Auto-Heal).
- **Elemental & Head Specials**:
  - **Prayer Spheres** (`1341..1346`): `startDelayCycles = 32`, `endDelayCycles = 180` (**6 ticks** in solo), `slope = 5`; drops active overhead prayer on launch, halves prayer points if matched (respecting `infinitePrayer` and clean `1 -> 0` depletion), or deals 50% current HP typeless if missed.
  - **Acid (`acid`)**: Acid Drip (13t trail of LOC `30032` pools) and Acid Spray (6 distance-scaled `1354` projectiles -> 16t pools, 3–6 typeless + poison `20` per tick).
  - **Flame (`flame`)**:
    - **Flame Wall**: Two horizontal rows (`corridorY ± 1`, valid `corridorY ∈ [37..50]` / `wallYs ∈ [36..51]`) launch `1347` (`startDelayCycles = 32 -> 60`) + two 9-tile `1348` waves (`60 -> 90`, slopes `50 -> 5`) from the far wall. At **T+2**, invisible blocking spawns (trapping N/S while leaving E/W open) and players on spawning wall rows leap 1 tile outside (or inside if unwalkable, e.g., NE rock `(37, 52)`), discarding walk target and taking 7–10 typeless. At **T+4**, 20 `Fire` NPCs (`7558`) spawn for **7 active ticks** (dousable via `npcInteraction` / `Douse` when cardinally adjacent with `85` splash; simulator policy skips water-rune inventory checks). At **T+11**, walls expire (`3750` sound) and deal 50–65 typeless if trapped.
    - **Flame Skip**: Standing on the southernmost 2 rows (`y <= 36`, including `[36, 36]`) or northernmost 2 rows (`y >= 51`, including `[29, 51]`) causes Flame Wall to fail with no walls, projectiles, messages, auto fallback, or catch-up.
    - **Deep Burn**: `1349` projectile (`slope = 0`) applies 32-tick burn pulsing every **8 ticks** (`1351` spotanim + `740` sfx + 5 typeless + `-2` all combat stats).
  - **Crystal (`crystal`)**:
    - **Targeted Falling Crystals**: `1352` (`slope = 10`, `startHeight = 1000`, `startOffset = 64`, `endDelayCycles = 60` / **2t** drop) + warning `246` -> shatter `1353`, dropping every 2 ticks on the player's current tile.
    - **Crystal Bomb**: `1357` head projectile (`startDelayCycles = 32`, `slope = 5`, distance-scaled) landing as LOC **`29766`** with a **7-tick post-impact fuse** (simulator policy vs `6–8t` RSProx) -> `40` explode (35 typeless direct / 20 adjacent).
  - **Transition & Head-Phase Ceiling Crystals**: `1357` (`slope = 10`, `startHeight = 1000`, `startOffset = 64`, `endDelayCycles = 120`) + `1447` shadow -> `1358` shatter (`+3t`), dropping every **2 ticks** during both phase transitions and Head Phase (16–25 typeless direct / 10–16 adjacent).
  - **Life Siphon (Head Phase)**: `1355` (`startDelayCycles = 32`, `slope = 5`, distance-scaled travel -> 2 cyan `1363` healing pools for 5t; standing off deals 20 typeless + heals Head 100 HP).
- **Verified Audio (`src/audio/olmAudioRules.ts`, RSProx + cache 2772)**:
  - Magic auto `3749` (12c delay, range 13), Ranged/Sphere/Acid/Siphon launch `1784` (range 13), Deep Burn launch `585` / pulse `740`, Left Claw specials `1551` (range 15), Crystal Burst/Targeted shatter (`1337`/`1338`/`1353`) `3821`, Ceiling shatter `1021`, Rise `3405` + `1021`, Fall `3405`, Flame Wall launch & expiry `3750`.
- **Phase Progression**:
  - `P1 -> P2 -> P3 -> Head -> Victory`.
  - In `P1`/`P2`, killing both hands triggers a **35-tick** fall-to-rise transition (`32t` head-despawn to rise across `53/54` RuneLogs; `44t` invariant `headFall -> firstAction` across `16/16` RSProx transitions) with ceiling falling crystals every 2 ticks, after which Olm re-emerges on the opposite wall (`east` ↔ `west`).
  - In `P3`, killing one hand cripples it for **34 ticks (20.4 s)** (`2/2` RuneLogs); if the other hand is not killed within 34 ticks, the crippled hand revives at full HP. Killing both within the window enters **Head Phase**.
  - Defeating the Head (`7554`) in Head Phase completes the encounter (`GREAT OLM DEFEATED`).
