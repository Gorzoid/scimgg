# Great Olm — Open Questions

Tracked fidelity gaps, resolved verification items, and follow-ups for `great_olm`.

Evidence sources:
- **"The recordings"**: outside.wiki encounter recordings (local archive, revisions 242/243): nine
  raids, one solo (P1 only) and the rest groups of 2–5.
- **RuneLogs CoX batch**: 228 Normal-mode Chambers of Xeric Olm encounters from `api.runelogs.com`
  (`content=Chambers of Xeric`), including **101 verified unscaled solo Normal** kills
  (`partySize = 1`, claw HP `~600`, head HP `~800`) plus 2–5 player scaled raids (`212` full 3+ phase
  raids).
- **RSProx database batch**: all 5 Great Olm packet captures on `rsprox.net/database` (`sub-843`,
  `sub-3282`, `sub-3285`, `sub-3389` at solo 600-HP claw scale; `sub-820` at high scale with
  10,200-HP claws; recorded on Grid Master worlds rev 234–235).

Chambers of Xeric scaling changes Olm's offensive stats, max hit, and claw/head HP with party size
(`weirdgloop/osrs-dps-calc` `src/lib/scaling/ChambersOfXeric.ts`), so damage magnitudes from scaled
group raids do not give base-scale (solo) values. Timing, cadence, and message facts carry over.

## Resolved on `olm-base`

1. **Protection reduction (implemented: 75%, `floor(raw / 4)`)**:
   - *Implemented*: `OLM_AUTO_PROTECTED_SHARE = 0.25` (`floor(raw / 4)`).
   - *Evidence*: Both solo Normal RuneLogs (`101` kills) and high-scale RSProx (`sub-820`) rule out
     80% and fit **75% (`floor(raw / 4)`)**:
     - Solo Normal RuneLogs (`PROT_ON`, damages `1..9`):
       - P1: `1:115, 2:90, 3:124, 4:100, 5:122, 6:79 | 7:16, 8:12, 9:16` (protected cliff at **`6`**)
       - P2: `1:103, 2:110, 3:93, 4:87, 5:129, 6:79 | 7:14, 8:16, 9:10` (protected cliff at **`6`**)
       - P3: `1:110, 2:104, 3:123, 4:122, 5:134, 6:111, 7:42 | 8:21, 9:17` (protected cliff jumps to **`7`**)
       - Head: `1:75, 2:85, 3:80, 4:83, 5:77, 6:88, 7:45 | 8:22, 9:18` (protected cliff at **`7`**)
       Under 80% (`floor(raw * 0.2)`), solo max hits of `27/28/29` could never exceed **`5`**.
     - RSProx `sub-820`: P1–P8 unprayed auto max is `46` with `13` prayed hits of **`11`**
       (`floor(46 / 4) = 11`; 80% would cap at `9`), and P9/Head prayed hits jump to **`12`** (`5×`).
     - Matches the outside.wiki recordings (protected `7` alongside unprotected `~29`) and OSRS Wiki
       ([`Great_Olm#Standard_Attacks`](https://oldschool.runescape.wiki/w/Great_Olm#Standard_Attacks): "roughly 75-80%").

2. **Solo Normal max hit (implemented: phase-scaled `27` / `28` / `29`)**:
   - *Implemented*: P1/P2 **`27`**, P3 **`28`**, Head Phase **`29`** (replacing flat `33`, which was
     a ~4–5 man scaled Normal value).
   - *Evidence*: Matches the OSRS Wiki [`Great_Olm`](https://oldschool.runescape.wiki/w/Great_Olm)
     Normal infobox (`27 / 28 / 29`) and `101` verified unscaled solo Normal RuneLogs kills (`99` HP,
     filtering overload/burn/sphere-miss/shoves):
     - **Head Phase**: `24:12, 25:13, 26:7, 27:6, 28:5, 29:9 | 30:0, 31:0, 33:0` (lone `32` in
       `728cd24c@83325` was a sphere miss at `64 HP -> floor(64/2) = 32`). Protected cliff **`7`**
       (`floor(29 / 4) = 7`).
     - **P3**: `24:8, 25:12, 26:12, 27:9, 28:6 | 29:0`. Protected cliff **`7`** (`floor(28 / 4) = 7`).
     - **P1 & P2**: `24:21, 25:24, 26:17, 27:3`, protected cliff **`6`** (`floor(27 / 4) = 6`).
       *(Minor open nuance: protected `6` bucket counts and the standard NPC formula
       `floor(((250 + 9) * 64 + 320) / 640) = 26` slightly favour `26` vs Wiki's `27` for P1/P2;
       `27` is used per the Wiki infobox and gives the same `floor(27 / 4) = 6` protected max.)*

3. **Style switch (implemented: `1/5` on every head attack — autos, Prayer Spheres, Life Siphon, and phase attacks; not turns)**:
   - *Implemented*: `rollHeadAttackStyle()` runs at the start of every head attack (`AUTO_1`, `AUTO_2`,
     and deferred `shiftedAuto` catch-ups), including Prayer Spheres and Life Siphon, and never on turns
     or free `NULL`/`SPECIAL` steps.
   - *Evidence*: Mod Ash ([`1287733801398009857`](https://twitter.com/JagexAsh/status/1287733801398009857)):
     *"the head has a 1/5 chance of switching, each time it performs an attack from the head."*
     Model comparison across `N = 502` consecutive same-phase auto pairs in RSProx (`121/502 = 24.10%`
     overall):
     - `k = 0` intervening spheres/phase attacks: **`75/355 = 21.13% ± 2.17%`** (theory `20.00%`;
       `dt == 8`: `73/347 = 21.04%`; with `>= 1` turn and `k = 0`: `9/65 = 13.85%`, ruling out turns
       rolling).
     - `k = 1` intervening sphere or phase attack: **`44/136 = 32.35% ± 4.01%`** (theory
       `2 * 0.2 * 0.8 = 32.00%`; `1` sphere only `7/26 = 26.92%`, `1` phase attack only
       `37/110 = 33.64%`; `dt == 16`: `42/129 = 32.56%`).
     - Two-proportion z-test (`k >= 1` vs `k = 0`): `21.13%` vs `31.29%`, `z = 2.423` (`p = 0.0154`).
     - AIC comparison (0-param `p = 0.20` theoretical models): all head attacks (`m = 1 + spheres +
       phaseAtks`) `AIC = 550.31` (expected `118.8` vs `121` observed) beats constant `p_MLE` (`556.48`,
       `ΔAIC = +6.17`), autos+spheres only (`559.51`), autos only (`559.52`), and all head attacks +
       turns (`561.86`, `ΔAIC = +11.55`).

4. **Head attack roll, Prayer Sphere frequency & cooldown (implemented: `1/3` / `1/2` special roll + `1/12` Sphere fallback on `20t` CD)**:
   - *Implemented*: Every head attack first rolls `1/3` (P1/P2) or `1/2` (P3/Head) for the special
     pool (elemental phase-specific attacks gated by a shared `20t` cooldown and a 3-attack phase-start
     lockout, plus Head Phase `Life Siphon` on its independent `80t` cooldown / `76t` lockout). On a
     failed roll or while no special is eligible, the standard-attack branch rolls **`1/12`** for a
     Prayer Sphere when its own `20t` cooldown is off.
   - *Evidence*:
     - **Base special roll**: Mod Ash ([`1434921194860519431`](https://twitter.com/JagexAsh/status/1434921194860519431),
       [`1562157994384805888`](https://twitter.com/JagexAsh/status/1562157994384805888)) confirmed `1/3`
       normally and `1/2` in the enraged final phase subject to cooldowns. In RSProx (`N = 693`),
       conditioning on the shared 16-tick elemental cooldown being off (excluding Sphere/Siphon) gives
       `37.1%` (`56/151`) when `1/2` elemental attacks are off individual cooldown and `34.4%` (`32/93`)
       when `2/2` are unlocked (`36.1%` combined, confirming filter-then-pick), jumping to `51.4%`
       (`37/72`, `p = 0.020`) in Penultimate + Head Phase (`0/55` when `0/2` are unlocked; `0/63` on
       `atk #0–#2` at phase start).
     - **Prayer Sphere decoupling & `1/12` fallback**: RSProx shows **26** `Sphere ↔ PhaseSpec` pairs
       within `≤ 16t` (`10` at `8t`, `16` at `16t`) and **`0`** `PhaseSpec → PhaseSpec` or
       `Sphere → Sphere` pairs within `≤ 16t`; Sphere rate is flat whether the elemental `16t` CD is
       locked (`17/285 = 5.96%`) or unlocked (`23/337 = 6.82%`). Across **212 full RuneLogs raids
       (`1,381` spheres)**, P3 Penultimate Sphere rate is **`0.926×`** of P1/P2 (`0.950×` in 41 team
       raids, `0.917×` in team Head — rejecting putting Sphere inside the `1/3 -> 1/2` branch at
       `z = -7.17` and matching the standard-attack `1/12` fallback model's `0.935×` ratio at
       `z = -0.15`). Monte Carlo simulation (4,000 trials over all 21 RSProx phase schedules) matches
       every slice within `|z| ≤ 1.0` (All Basic `75.7%` vs `75.5%`, Sphere `6.1%` vs `5.8%`, PS
       `17.4%` vs `18.0%`).
     - **Prayer Sphere cooldown (`20t` minimum spacing = `16t` CD)**: Across **`1,385` Prayer Sphere
       saps in 228 RuneLogs fights**, inter-sphere gaps are `4t: 0`, `8t: 0`, `12t: 0`, `16t: 0`,
       **`20t: 8`** unique same-phase solo pairs (via `shiftedAuto`), **`24t: 24`**, `28t: 26`, `32t: 27`
       (RSProx min `24t`).
     - **Follow-up notes for elemental & Life Siphon**: RSProx (`N = 693`) + RuneLogs (`720+`
       Fire Wall & solo Deep Burn pairs) show elemental repeats are independent of the Left Claw special
       cycle (`rsprox-3285 P1` repeats `Acid Spray` in `48t` with only `CrystalBurst` fired;
       `rsprox-820 P9` Penultimate repeats `Acid Spray` in `48t` before `AutoHeal`) and split cleanly
       into two per-attack tick-cooldown tiers (Fisher exact `p = 5.0 × 10^-7`):
       - **`> 40t` (`44t`–`48t`)**: `Acid Spray` & `Crystal Bomb` (min `48t` unshifted).
       - **`> 72t` (`76t`–`80t`)**: `Acid Drip`, `Targeted Crystals`, `Flame Wall` (RuneLogs `N = 393`,
         min `75t–80t`), & `Deep Burn` (RuneLogs `N = 327`, min `76t–80t`).
       - **`Life Siphon` (Head Phase)**: not blocked by the shared `16t` elemental cooldown (`3/4`
         observed casts in RSProx fired `8–16t` after an elemental attack when the elemental pool was
         empty; separate `76t` CD / `80t` min spacing matches `4.85–5.59` expected vs `4` observed with
         `~80–83%` firing within `≤ 16t` of an elemental).

5. **Clench window & trigger step (implemented: fixed 8-tick buckets checked & reset on `NULL` / `SPECIAL`)**:
   - *Implemented*: Fixed 8-tick Melee damage accumulator (`leftClawWindowHits`) checked and reset on
     every `NULL` (`m16 = 4`) and `SPECIAL` (`m16 = 12`) step (`>= 30` solo threshold), carrying any
     hit on the check tick itself into the next bucket so a clench never fires on the hit tick itself.
   - *Evidence*:
     - Threshold is `floor(baseClawHp / 20)` (Mod Ash [`1298675860111798274`](https://twitter.com/JagexAsh/status/1298675860111798274):
       solo `600 -> 30`, duo `900 -> 45`, trio `1200 -> 60`, 4-man `1500 -> 75`, 5-man `1800 -> 90`);
       clench duration is **44 ticks** (3/3 RSProx `7360 -> 7362`, Synq [`klhBxOH8reQ`](https://www.youtube.com/watch?v=klhBxOH8reQ)).
     - RSProx (`sub-3282`, `sub-3285`, 600-HP claw) shows clenches on **both `NULL` (`m16 = 4`) and
       `SPECIAL` (`m16 = 12`)**: `sub-3282@7092` (`m16 = 4`), `sub-3285@16322` (`m16 = 12`, hit `39`
       at `-5` did not clench on `AUTO_2` at `-4`, clenched at `SPECIAL`), and `sub-3285@16378`
       (`m16 = 4`).
     - RuneLogs duo fight `b62734a2` P2 (`900` HP claw -> threshold `45`) discriminates all three window
       models: `20 + 25 = 45` inside one 8-tick bucket (`m16 = 7, 12`) clenched (`+49t` gap), while
       `29 + 15 = 44` inside one bucket did not clench; rolling 8-tick sums `>= 45` straddling a check
       boundary did not clench (`16 + 33 = 49` at `m16 = 9, 14`; `20 + 27 = 47` at `m16 = 4, 9`); and
       16-tick `NULL`-to-`NULL` buckets of `51`, `50`, `79`, and `49` did not clench. This also explains
       the `75` and `91` non-clenching rolling 8-tick totals in the 2–5 player recordings (scaled
       thresholds + fixed 8-tick reset on `NULL`/`SPECIAL`, matching OSRS Wiki
       [`Chambers_of_Xeric/Strategies#Great_Olm`](https://oldschool.runescape.wiki/w/Chambers_of_Xeric/Strategies#Great_Olm):
       "specifically the eight ticks between null and special").
     - *Open nuance*: Whether non-melee damage contributes to the clench threshold remains unverified in
       packet logs (solo/duo players overwhelmingly melee Left Claw); solo P1/P2 `e8795d96` confirms
       exact `26 + 4 = 30` melee clench.

6. **Off-style damage (verified empirically as `floor(dmg / 3)`)**:
   - *Implemented*: `floor(dmg / 3)` on off-style hits against claws and head.
   - *Evidence*: Documented on OSRS Wiki ([`Great_Olm#Miscellaneous_Attacks/Traits`](https://oldschool.runescape.wiki/w/Great_Olm#Miscellaneous_Attacks/Traits):
     "66% damage mitigation") and implemented as integer `divisionTransformer(3)` (`floor(dmg / 3)`) in
     `weirdgloop/osrs-dps-calc` (`src/lib/PlayerVsNPCCalc.ts`). Verified directly in RuneLogs using
     same-player, same-weapon, same-fight attack-animation-matched hits:
     - Eclipse atlatl (`29000`, Ranged): on-style Head max `30` (`N = 36`, `floor(30 / 3) = 10`) vs
       off-style Left Claw max **`9`** (`N = 26`, fight `ac4c0d62`).
     - Eye of Ayak (`31113`, Magic): on-style Right Claw max `37` (`N = 179`, `floor(37 / 3) = 12`) vs
       off-style Head max **`12`** (`N = 4`, fight `4cadcee2`); also max `42` (`floor / 3 = 14`) vs
       off-style Left Claw max **`12`** (`N = 10`, `07f38ea1` and `N = 7`, `ed1ebd48`).
     - Twisted bow (`20997`, Ranged): off-style Right Claw (Magic 87, on-style max `~40`) max **`13`**
       (`N = 9`, fight `283fbe2f`).
     - Tonalztics of Ralos (`28922`, Ranged): on-style Head max `22` (`floor / 3 = 7`) vs off-style
       Left Claw max **`6`** (`N = 3`, fight `c24b61ee`).
   - *Open nuance*: Melee vs Right Claw / Head had no clean non-gear-switch samples in the RuneLogs
     batch; kept at `floor(dmg / 3)` per OSRS Wiki.

7. **P1 opening (first head action implemented at `+7`; barrier/rise intro remains policy)**:
   - *Implemented*: P1 opens with `headActionTimer = 7` (first P1 head action on tick `7`, matching
     the `+7` offset after spawn; parts still start risen/targetable so solo drills begin immediately
     until Mystical Barrier entry / P1 rise intro is modelled).
   - *Evidence*: **5/5 RSProx P1 openings** (`sub-820`, `sub-843`, `sub-3282`, `sub-3285`, `sub-3389`),
     7/9 outside.wiki recordings, and outside.wiki recording `d3mGPAE2M9C0wqIw0EclVA` (`spawn 4482 ->
     npc_changed 4488 (+6) -> Magic auto 1339 + sound 3749 at 4489 (+7)`, with `AUTO_2` Prayer Sphere
     at `4497 (+15)` and P2/P3 first actions at `+10`) all match identically:
     - `t = 0`: `7550–7552` (`*_spawning`) spawn (`loc_anim` rise plays at `+1` or `+2`, which is why
       an earlier note measuring from `loc_anim` read `5–6t`).
     - `t = +6`: all three parts transform to active attackable IDs (`7553–7555`).
     - `t = +7`: **first player attack clicks (`opnpc2`)** AND **first P1 head action** (`5/5` RSProx;
       earliest player damage hitsplat lands at `t = +8`, confirmed across `22/22` P1 and `203/203`
       P2/P3 RuneLogs rises where `firstAnim` relative to `7551->7554` is `>= +1` and `firstPosDmg` is
       `>= +2`, zero hits at `+0`/`+1`).
     - By contrast, P2/P3+ transitions keep transform `+6` / attackable `+7` but delay the first head
       action to **`t = +10`** (`16/16` RSProx, `16/16` recordings, `d3mGPAE2M9C0wqIw0EclVA`).

## Remaining Open Items

8. **Sphere chat colour**: `@mes_hl_blu@` renders as `#0000ff` (`CHAT_HIGHLIGHT_COLORS.blue`), the
   example expansion in RuneLite's `macroExpand` documentation (provisional); no capture shows the
   expanded colour, nor a transparent-chatbox variant.

9. **Group scaling**: only solo values are implemented: `800` head / `600` claw HP, solo 1-portal
   behavior (`8t` duration vs `9–10t` paired group portals in RSProx `sub-820`), `6t` sphere flight
   (group raids also show `4t` for a second sphere launched the same tick), solo clench threshold
   (`30` = `floor(600 / 20)`), and solo auto max hits (`27`/`28`/`29`).

10. **Right Claw Death / Clench `+8t` Special-Slot Shift**: RSProx `sub-3282` and `sub-820` observed
    remaining specials in that phase shifting by `+8` ticks (`SPECIAL -> NULL`) when Left Claw plays
    `crippleFromOpen` (`7363`) or `crippleFromClench` (`7364`) on `SPECIAL` / near a special; exact
    condition requires further packet verification.

11. **Flame Wall Douse Water-Spell Requirement**: Clicking `Douse` on a Fire Wall NPC (`7558`) routes
    cleanly through `npcInteraction` (walking cardinally adjacent and extinguishing the tile with
    `douseSplash` `85`), but checking for water runes / Humidify / manual water-spell casts remains
    unimplemented (currently simulator policy allows dousing without inventory water runes).

12. **Crystal Bomb Fuse Variance**: RSProx observed bomb fuses of `6–8t` (`10–11t` total
    launch-to-detonation); `scimgg` uses a fixed `7`-tick post-impact fuse.
