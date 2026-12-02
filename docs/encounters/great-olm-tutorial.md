# Great Olm — Solo Tutorials

Design notes, code map, and remaining follow-up work for the Great Olm Training course (`great-olm`)
on the `olm-tutorial` branch.

## Current Status (Implemented)

The `olm-tutorial` branch stacks the full Great Olm encounter (`olm-base`, `olm-specials`,
`olm-phase-acid`, `olm-phase-flame`, `olm-phase-crystals`) and the `fwsh/zulrah-tutorial` runtime
enhancements (`fastForwardTicks` while paused, `info.setup`, `checkpoint.seed.fastForwardToTick`,
`completionExits`), and adds two solo-method lessons plus a reusable timed world-cue overlay.

### 1. Timed World Cue Overlay (`Ticks` and `Circles`)

- **Core overlay logic & 60fps DOM/SVG renderer**: [`src/render/overlay/timingCues.ts`](../../src/render/overlay/timingCues.ts)
- **Scene projection & viewports**: [`src/render/scene/SceneCompositor.ts`](../../src/render/scene/SceneCompositor.ts), [`src/render/core/commands.ts`](../../src/render/core/commands.ts), [`src/render/components/RenderViewport3D.tsx`](../../src/render/components/RenderViewport3D.tsx), [`src/render/components/RenderViewport.tsx`](../../src/render/components/RenderViewport.tsx)
- **Tutorial beam toggle & live status hint**: [`src/tutorial/components/TutorialOverlay.tsx`](../../src/tutorial/components/TutorialOverlay.tsx), [`src/tutorial/components/TutorialOverlay.css`](../../src/tutorial/components/TutorialOverlay.css), [`src/App.tsx`](../../src/App.tsx)
- **Two switchable display styles** (toggleable live from the tutorial beam via `Timing: [Ticks] [Circles]`):
  - **`tick-counter` (`Ticks`)**: countdown badge (`3 -> 2 -> 1 -> 0`) directly over the target tile or claw, flashing emerald on the click tick (`dueTick = resolveTick - 1`, `POST_DUE_GRACE_TICKS = 0.85`).
  - **`approach-circle` (`Circles`)**: Osu-style outer approach ring smoothly shrinking at 60fps into a numbered inner target circle (`1`, `2`, `3`).
- **Noise cap**: `selectVisibleTimingCues` strictly caps both the world overlay and tile highlights to **at most 3 simultaneous targets** (`MAX_VISIBLE_TIMING_CUES = 3`), sorted soonest-first and deduplicated by tile/NPC target.

### 2. Lesson 1 — `3:0 Mage Hand` ([`olm-mage-3-0.ts`](../../src/tutorial/content/olm-mage-3-0.ts))

- Explains the East-wall 3:0 tile route (`Mage Far [37,50]`, `Mage Mid / Turn [37,45]`, `Mage Back [37,43]`, `Thumb [37,41]`, `Pinky [37,38]`).
- Plays a deterministic 2-loop scripted replay demo (`olm-setup-mage-3-0-demo`) with world timing cues.
- Drops into live practice (`olm-setup-mage-3-0-practice`) with dynamic cues from [`olmTimingCues.ts`](../../src/tutorial/content/olmTimingCues.ts) (including automatic `Mage Far` splash-recovery cues when a staff cast splashes).
- Requires **3 consecutive 3:0 cycles without taking damage** (`failEventName: 'hit_applied'`, `failResetsProgress: true`) to complete.

### 3. Lesson 2 — `4:1 Melee Hand & Flame Skip` ([`olm-melee-4-1.ts`](../../src/tutorial/content/olm-melee-4-1.ts))

- **Core 4:1 loop**: scripted replay demo (`olm-setup-melee-4-1-synced`) + 2-cycle practice using the `Melee 4:1 (DHL)` preset in [`src/data/playerPresets.ts`](../../src/data/playerPresets.ts).
- **Flame Skip**: explains why standing on `[36, 36]` (`y <= 36`) on `AUTO_1` nulls Flame Wall (`!canSpawnOlmFlameWallAt`), runs a scripted demo (`olm-setup-flame-skip`) where Flame Wall is nulled (chat message `Flame Wall nulled (Flame Skip)!`, zero flame walls spawned) while dragging straight into Hit #1 with zero lost ticks, then drills it live.
- **Entering 4:1 from Olm's last 2 attacks**: displays a live `Last 2:` readout in the tutorial beam and teaches all 4 canonical entry states with a dedicated demo + drill each:
  1. `Auto -> Null` (`olm-setup-melee-4-1-auto-null`): already synced — leave after `Null` (`Mage Mid -> Pinky`).
  2. `Auto -> Auto` (`olm-setup-melee-4-1-auto-auto`): skip `Special` (`Mage Mid -> Pinky`), then do one **3:1** (1 hit on `Thumb`, immediately run `Mage Mid`) to lock 4:1 with zero specials.
  3. `Auto -> Special` (`olm-setup-melee-4-1-auto-special`): dodge Crystal Burst (`[37, 40]`), stay melee through `Auto` + `Null` (2 more actions), then `Mage Mid -> Pinky`.
  4. `Special -> Auto` (`olm-setup-melee-4-1-special-auto`): dodge Crystal Burst, stay melee through `Null` (1 more action), then `Mage Mid -> Pinky`.
- **Random Scenarios Exam**: 3-round randomized entry drill (`olm-setup-melee-4-1-random-entry`) that hides the reaction spoiler in the status hint & timing cues (`examMode: true`, `revealReaction: false`) and auto-rotates to a different random scenario after each clean 4:1 lock (`autoAdvanceRandom: true`).

### 4. Tests & Verification

- [`src/render/overlay/__tests__/timingCues.test.ts`](../../src/render/overlay/__tests__/timingCues.test.ts): verifies `<= 3` cap, deduplication, sorting, approach-circle interpolation, and tick-counter urgency states.
- [`src/tutorial/content/__tests__/olm-tutorials.test.ts`](../../src/tutorial/content/__tests__/olm-tutorials.test.ts): replays all 7 scripted demos against the real `SimulationEngine` (asserting cycle completions, 0 player damage, and nulled Flame Wall on Flame Skip) and tests the randomized 4:1 entry exam.

---

## Remaining Work / TODO

Items still to build, playtest, or polish before opening a PR:

1. **Great Olm Basics Lesson (`olm-basics`)**
   - Add an introductory basics lesson before `3:0 Mage Hand` covering:
     - Standard Magic/Ranged autos and Prayer Spheres (prayer switching on the 6-tick sphere drop).
     - Head turning & LOS zones (`LEFT` / `MIDDLE` / `RIGHT` and why standing outside LOS skips an attack).
     - Left Claw specials (Crystal Burst dodge, Lightning prayer/movement recovery, Teleport Portals, P3 Auto-Heal).
     - Elemental phase attacks (Acid Drip / Acid Spray, Flame Wall + Douse + Deep Burn, Crystal Bomb + Targeted Falling Crystals).
     - Phase 3 34-tick claw-cripple sync and Head Phase (ceiling crystals, Life Siphon, Ranged damage).
2. **Playtest & Tune `Ticks` vs `Circles` Timing Cues**
   - Play through both `3:0 Mage Hand` and `4:1 Melee Hand & Flame Skip` live to compare feel between **Ticks** and Osu-style **Circles** at 600ms tick cadence.
   - Decide whether to keep both modes (and persist the user's choice in `localStorage` / Settings) or pick one primary style.
   - Tune approach-circle lead-in (`DEFAULT_APPROACH_LEAD_TICKS = 4`), ring diameter/stroke, and anchor height/offsets on claws and tiles if badges obscure HP bars, hitsplats, or tile labels during active clicks.
3. **Interactive Playtest of Edge Cases & Recovery Flows**
   - Verify real RNG splash recovery in `3:0 Mage Hand` practice (running to `Mage Far [37, 50]` when Hit #1 splashes and resuming cleanly).
   - Verify all 4 `4:1` entry drills and the **Random Scenarios Exam** feel crisp — check whether `tutorialAutoAdvanceRandomEntry` should add a short confirmation beat/feedback banner before teleporting back to `Thumb [37, 41]` for the next random round.
   - Verify Flame Skip practice when the player misses `[36, 36]` (falls into a real Flame Wall) and retries cleanly.
4. **Demo Cursor & Intro Visual Polish**
   - Add `DemoStep.cursor` animated pointer cues to the 7 scripted Olm demos (matching `zulrah-basics.ts`) so learners see cursor clicks in addition to the world timing cues.
   - Consider adding visual mini-diagrams or tile legends on the intro cards for the 3:0 route and 4:1 entry decision tree.
5. **Additional Solo Methods & Variants (Future Lessons)**
   - **West-wall Olm** mirror variants (or East/West toggle) for 3:0 Mage and 4:1 Melee.
   - **3:1 / 1:0 Melee** fallback techniques and **12:0 / 8:1 Shadow** Mage methods.
   - **Head Phase running** (3:0 / 4:0 Twisted Bow or Bowfa).
   - Dedicated **Acid Walk** and **Flame Wall Douse** micro-drills.
6. **Loadout Preset Cleanup (Pre-PR)**
   - Review `melee_dhl` (`Melee 4:1 (DHL)`) in [`src/data/playerPresets.ts`](../../src/data/playerPresets.ts) against [`docs/design/loadout-presets.md`](../design/loadout-presets.md): either scope it as a tutorial-only loadout override or expand it into a full Wiki-sourced solo CoX inventory with switches if it stays in the public preset picker.
7. **Rebase & PR Stack Hygiene**
   - Once the `olm-base` -> `olm-specials` -> phase PRs and `fwsh/zulrah-tutorial` merge into `scimgg/scimgg` `main`, rebase `olm-tutorial` onto updated `origin/main` (dropping the cherry-picked base commits and audio manifest fixup `acb83a4`) and re-verify `great_olm` `replayVersion` and compatibility digests.
