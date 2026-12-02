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
- **5×5 NPC clickboxes** (cache 2772 model `32709`, invisible cube; Head and Right Claw sit one tile deeper than the wall pocket LOCs):
  - East (`facingAngle = 512`, West): Right Claw (`7553`, Mage) `[39, 47]`, Head (`7554`) `[39, 42]`, Left Claw (`7555`, Melee) `[38, 37]`.
  - West (`facingAngle = 1536`, East): Left Claw (`7555`, Melee) `[23, 47]`, Head (`7554`) `[22, 42]`, Right Claw (`7553`, Mage) `[22, 37]`.
- **Animated wall-pocket LOCs** (`sizeX = 5, sizeY = 8`):
  - East (`rotation = 1`): Head `[38, 42]`, Left Claw `[38, 37]`, Right Claw `[38, 47]`.
  - West (`rotation = 3`): Head `[20, 42]`, Left Claw `[20, 47]`, Right Claw `[20, 37]`.
  - Active/Hidden/Empty LOC IDs: Head `29881/29880/29882`, Left Claw `29884/29883/29885`, Right Claw `29887/29886/29888`.
  - Static empty pockets (`29882`, `29885`, `29888`) are excluded from static map rendering and managed by `OlmSceneObjectController`.

## 4-Tick Cycle & Head Turning

- Olm acts once every **4 ticks** (`AUTO_1 -> NULL_1 -> AUTO_2 -> NULL_2` in the base encounter), executing in **Band 3** (`completeNpcBand`, pre-player-movement and pre-player-attack, matching live OSRS packet captures): Olm's head turning and attack on tick `T` evaluate the player's start-of-tick tile (where they stood at the end of tick `T - 1`) and prior-tick claw hits before Band 4 executes any movement, drag, or player swing queued for tick `T`.
- Signed lateral offset `s`: `44 - y` when Olm is East; `y - 44` when Olm is West (`s < 0` Mage / `LEFT`, `s = 0` Center / `MIDDLE`, `s > 0` Melee / `RIGHT`).
- **LOS membership** (symmetric around center row `y = 44`):
  - `LEFT` (LHS / Mage): `s <= 0` (East `y >= 44`, West `y <= 44`; first tile outside is `Mage Back` `s = +1`: East `[37, 43]`, West `[28, 45]`)
  - `MIDDLE` (Center): `s ∈ [-5, +5]` (East & West `y ∈ [39..49]`; first tiles outside are `Mage Far` `s = -6`: East `[37, 50]`, West `[28, 38]` and `Pinky` `s = +6`: East `[37, 38]`, West `[28, 50]`)
  - `RIGHT` (RHS / Melee): `s >= 0` (East `y <= 44`, West `y >= 44`; first tile outside is `Mage Mid / Turn` `s = -1`: East `[37, 45]`, West `[28, 43]`, moving onto LHS out of RHS LOS)
- **Head turning (solo, verified across East and West walls in RSProx `sub-843`, `sub-3282`, `sub-3285`, `sub-3389`)**:
  - **Outside current LOS (`!visible`)**: Olm skips the scheduled attack and turns (setting `shiftedAuto = true` when the skipped slot is `AUTO_1` or `AUTO_2`):
    - From `MIDDLE` (or when exclusively outside `MIDDLE` LOS `|s| >= 6`): turns toward the player's outer side (`Mage Far -> LEFT`, `Pinky -> RIGHT`).
    - From `RIGHT` into LHS/MIDDLE overlap (`Mage Mid / Turn` `s <= -1`): snaps `RIGHT -> LEFT` (`7343`/`7379`) if Mage Hand (Right Claw) took a non-splash hit since the last cycle action (canonical 12-tick 3:0 Mage Hand); otherwise turns `RIGHT -> MIDDLE` (`7342`/`7378`, e.g., when 3:0 Hit #1 splashes or during 4:1 Melee Turn).
    - From `LEFT` into RHS/MIDDLE overlap (`s >= +1`): snaps `LEFT -> RIGHT` (`7344`/`7380`) if Melee Hand (Left Claw) took a non-splash hit; otherwise turns `LEFT -> MIDDLE` (`7340`/`7382`).
  - **Inside current LOS (`visible`) on Auto slots** (`AUTO_1`, `AUTO_2`, or deferred `shiftedAuto` firing on `NULL_1`/`NULL_2`): Olm always keeps its current facing, attacks, and preserves pending claw-damage flags across the tick.
  - **Inside current LOS (`visible`) on non-auto slots** (unshifted `NULL_1` or `NULL_2`):
    - From `MIDDLE` (`s ∈ [-5, +5]`): non-splash Mage Hand damage with `s <= 0` turns `MIDDLE -> LEFT`; non-splash Melee Hand damage with `s >= 0` turns `MIDDLE -> RIGHT`; claw damage from strictly the opposite half (`s > 0` for Mage, `s < 0` for Melee) keeps `MIDDLE`.
    - On the center axis `s = 0` (`y = 44`): non-splash damage to the opposite claw snaps directly across (`RIGHT -> LEFT` on Mage hit, `LEFT -> RIGHT` on Melee hit).
    - In Head Phase (after both claws fall): non-auto slots return `LEFT`/`RIGHT -> MIDDLE` when standing near center (`|s| <= 2` without fresh claw damage).
- **Double Auto (`shiftedAuto` catchup)**: Turning while `!visible` on `AUTO_1` or `AUTO_2` sets `shiftedAuto = true`, deferring the skipped Head auto onto the following `NULL_1` or `NULL_2` slot; leaving LOS on that catchup slot skips the deferred auto.

## Combat & Attacks (Base)

- **NPC Stats (Solo)**: Head `7554` (800 HP, Magic 250, Ranged def 50, Melee/Magic def 200), Right Claw `7553` (600 HP, Magic 87, Magic def 50, Melee/Ranged def 200), Left Claw `7555` (600 HP, Melee def 50, Magic/Ranged def 200), all tagged `dragon` and `xerician`.
- **Style damage rules**:
  - Right Claw (`7553`): full Magic damage; Melee/Ranged reduced to `floor(dmg / 3)`.
  - Left Claw (`7555`): full Melee damage; Magic/Ranged reduced to `floor(dmg / 3)`; `0` while clenched (`blockStatDrains: true`).
  - Head (`7554`): invulnerable (`0`) until Head Phase; full Ranged damage in Head Phase; Melee/Magic reduced to `floor(dmg / 3)`.
- **Left Claw Clench**: When the Right Claw is alive and the Left Claw takes ≥ 30 Melee damage within 8 ticks, it clenches for 44 ticks (immune to damage and defence/stat drains from DWH/Elder Maul).
- **Standard Auto Timing & Projectiles (RSProx `MAP_PROJANIM`)**:
  - Head autos (`1339` Magic / `1340` Ranged) launch with `startDelayCycles = 32`, `slope = 5`, `startOffset = 0`, `startHeight = 340` (`MIDDLE`) / `355` (`RIGHT`) / `360` (`LEFT`), `endHeight = 160`, and distance-scaled `endDelayCycles = 41 + 5 * dist` (Chebyshev distance to 5×5 Head); hitsplat impact lands at `max(1, floor((endDelayCycles - 1) / 30))` (`dist <= 3 -> 1t`, `dist 4..9 -> 2t`, `dist >= 10 -> 3t`).
- **Prayer Spheres**:
  - Magic (`1341`/`1342`), Ranged (`1343`/`1344`), and Melee (`1345`/`1346`): `startDelayCycles = 32`, `endDelayCycles = 180` (**6 ticks** in solo), `slope = 5`; drops active overhead prayer on launch, halves prayer points if matched on impact, or deals 50% current HP typeless damage if missed.
- **Verified Audio (`src/audio/olmAudioRules.ts`, RSProx + cache 2772)**:
  - Magic auto `3749` (12c delay, range 13), Ranged/Prayer Sphere launch `1784` (range 13), Rise `3405` + `1021`, Fall `3405`.
- **Phase Progression**:
  - `P1 -> P2 -> P3 -> Head -> Victory`.
  - In `P1`/`P2`, killing both hands triggers a **35-tick** fall-to-rise transition (`44t` invariant `headFall -> firstAction` across `16/16` RSProx transitions), after which Olm re-emerges on the opposite wall (`east` ↔ `west`).
  - In `P3`, killing one hand cripples it for **34 ticks (20.4 s)** (`2/2` RuneLogs); if the other hand is not killed within 34 ticks, the crippled hand revives at full HP. Killing both within the window enters **Head Phase**.
  - Defeating the Head (`7554`) in Head Phase completes the encounter (`GREAT OLM DEFEATED`).
