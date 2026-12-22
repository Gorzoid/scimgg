/**
 * Pinned Great Olm fights, chosen on the engine with the game's item stats and proved in
 * `__tests__/olmRoutes.test.ts`.
 */

/**
 * 3:0 Mage Hand loop: Sanguinesti staff lands every Hit #1 across four loops with zero splashes,
 * leaving the mage hand alive past two full loops for open-ended practice.
 */
export const MAGE_LOOP_SEEDS = { encounterSeed: 1, combatSeed: 1 } as const;

/**
 * 3:0 Mage Hand splash recovery: Loop 1 Hit #1 splashes naturally on tick 8, so Olm turns RIGHT to
 * MIDDLE on tick 12 and requires running north to Mage Far to pull the head LEFT without taking a hit.
 */
export const MAGE_SPLASH_SEEDS = { encounterSeed: 4, combatSeed: 4 } as const;

/** 4:1 Melee Hand cycle: clean Dragon hunter lance loops with the melee hand alive past two full cycles. */
export const MELEE_CYCLE_SEEDS = { encounterSeed: 1, combatSeed: 1 } as const;

/** 4:1 Melee Hand setup: all four entry cycle offsets (`Auto then Null`, `Auto then Auto`, `Auto then Special`, `Special then Auto`). */
export const MELEE_SETUP_SEEDS = { encounterSeed: 7, combatSeed: 7 } as const;

/**
 * 4:1 Flame Skip: in Flame phase, Olm's fourth head attack (the live cycle's AUTO_1 on tick 39)
 * rolls Flame Wall naturally, trapping a player on Thumb and failing silently on `[37, 35]`.
 */
export const FLAME_SKIP_SEEDS = { encounterSeed: 1, combatSeed: 1 } as const;
