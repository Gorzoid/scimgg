import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EQUIPMENT_PRESETS } from '../../../../data/playerPresets';
import { getPresetById } from '../../../../data/tilePackPresets';
import type { ObjTypeLoader } from '../../../../rs/config/objtype/ObjTypeLoader';
import type { PlayerEquipment } from '../../../../rs/model/PlayerModelLoader';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, loadItemStats, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { exampleTake, runAttempt, scriptedPerformer } from '../../../driver';
import {
  clawSpecialOn,
  EAST_TILES,
  flameWallCastOn,
  flameWallSkippedOn,
  MAGE_HAND,
  MELEE_HAND,
  olmState,
} from '../binding';
import flameSkip from '../flame-skip.tech';
import mageLoop from '../mage-3-0-loop.tech';
import mageSplash from '../mage-3-0-splash.tech';
import meleeCycle from '../melee-4-1-cycle.tech';
import setupAutoAuto from '../melee-4-1-setup-auto-auto.tech';
import setupAutoNull from '../melee-4-1-setup-auto-null.tech';
import setupAutoSpecial from '../melee-4-1-setup-auto-special.tech';
import setupSpecialAuto from '../melee-4-1-setup-special-auto.tech';
import { MAGE_SPLASH_SEEDS } from '../seeds';

const WITH_ITEM_STATS = itemStatsAvailable();
let itemStats: ObjTypeLoader | null = null;
beforeAll(async () => {
  if (WITH_ITEM_STATS) itemStats = await loadItemStats();
}, REAL_CACHE_TEST_TIMEOUT_MS);

let restoreArena: () => void = () => {};
beforeEach(() => {
  restoreArena = saveArena();
});
afterEach(() => {
  restoreArena();
});

function itemMultiset(equipment: PlayerEquipment, inventory: readonly ({ readonly id: number } | null)[]): number[] {
  const ids: number[] = [];
  for (const id of Object.values(equipment)) {
    if (typeof id === 'number') ids.push(id);
  }
  for (const slot of inventory) {
    if (slot !== null) ids.push(slot.id);
  }
  return ids.sort((a, b) => a - b);
}

describe('Great Olm solo training routes and pinned presets', () => {
  it('pins EAST_TILES to the great_olm_standard_east tile pack with Mage Back two tiles closer to Pinky', () => {
    const pack = getPresetById('great_olm_standard_east');
    expect(pack).toBeDefined();
    const byLabel = (label: string) => {
      const marker = pack!.markers.find((m) => m.label === label);
      expect(marker, label).toBeDefined();
      return [marker!.x, marker!.y];
    };
    expect(EAST_TILES.pinky).toEqual(byLabel('Pinky'));
    expect(EAST_TILES.thumb).toEqual(byLabel('Thumb'));
    expect(EAST_TILES.mageBack).toEqual([byLabel('Mage Back')[0], byLabel('Mage Back')[1] - 2]);
    expect(EAST_TILES.mageBack).toEqual(EAST_TILES.thumb);
    expect(EAST_TILES.mageMid).toEqual(byLabel('Mage Mid / Turn'));
    expect(EAST_TILES.mageFar).toEqual(byLabel('Mage Far'));
  });

  it('derives the Mage and Melee loadouts directly from EQUIPMENT_PRESETS.great_olm.max_sang_tbow', () => {
    const preset = EQUIPMENT_PRESETS.great_olm.max_sang_tbow;
    const expected = itemMultiset(preset.equipment, preset.inventory);
    expect(itemMultiset(mageLoop.situation.baseline.equipment, mageLoop.situation.baseline.inventory)).toEqual(
      expected,
    );
    expect(itemMultiset(meleeCycle.situation.baseline.equipment, meleeCycle.situation.baseline.inventory)).toEqual(
      expected,
    );
  });

  it.skipIf(!WITH_ITEM_STATS)('proves 3:0 Step 1 never splashes on Pinky while Step 2 splashes naturally', () => {
    const loopEngine = plainEngineFor(mageLoop, itemStats);
    const loopAttempt = runAttempt(loopEngine, mageLoop, scriptedPerformer(exampleTake(mageLoop), mageLoop));
    expect(loopAttempt.verdict.passed).toBe(true);
    expect(loopEngine.getState().npcs.find((n) => n.id === MAGE_HAND)?.alive).toBe(true);

    // Even under the splash seed (where Hit 1 naturally splashes), Step 1's olmMageHandAlwaysHit guarantees Hit 1 lands.
    const noSplashOnSplashSeed = {
      ...mageLoop,
      situation: {
        ...mageLoop.situation,
        baseline: {
          ...mageLoop.situation.baseline,
          seeds: { encounterSeed: MAGE_SPLASH_SEEDS.encounterSeed },
          combatSeed: MAGE_SPLASH_SEEDS.combatSeed,
        },
      },
    };
    const forcedAccurateEngine = plainEngineFor(noSplashOnSplashSeed, itemStats);
    const forcedAccurateAttempt = runAttempt(
      forcedAccurateEngine,
      noSplashOnSplashSeed,
      scriptedPerformer(exampleTake(mageLoop), noSplashOnSplashSeed),
    );
    expect(forcedAccurateAttempt.verdict.passed).toBe(true);

    const splashEngine = plainEngineFor(mageSplash, itemStats);
    let sawMiddleAfterHit1 = false;
    const splashAttempt = runAttempt(
      splashEngine,
      mageSplash,
      scriptedPerformer(exampleTake(mageSplash), mageSplash),
      ({ sample }) => {
        if (sample.tick === 12 && olmState(sample)?.headDirection === 'MIDDLE') sawMiddleAfterHit1 = true;
      },
    );
    expect(splashAttempt.verdict.passed).toBe(true);
    expect(sawMiddleAfterHit1).toBe(true);
  });

  it.skipIf(!WITH_ITEM_STATS)(
    'proves 4:1 Step 1 disables specials and all four individual 4:1 setup steps start behind Thumb and lock 4:1',
    () => {
      expect(meleeCycle.situation.baseline.mechanics.olmSpecials).toBe(false);
      const cycleEngine = plainEngineFor(meleeCycle, itemStats);
      let sawSpecial = false;
      const cycleAttempt = runAttempt(
        cycleEngine,
        meleeCycle,
        scriptedPerformer(exampleTake(meleeCycle), meleeCycle),
        ({ sample }) => {
          if (clawSpecialOn(sample)) sawSpecial = true;
        },
      );
      expect(cycleAttempt.verdict.passed).toBe(true);
      expect(sawSpecial).toBe(false);
      expect(cycleEngine.getState().npcs.find((n) => n.id === MELEE_HAND)?.alive).toBe(true);

      const expectedLocks: readonly [typeof setupAutoNull, number][] = [
        [setupAutoNull, 35],
        [setupAutoAuto, 35],
        [setupSpecialAuto, 35],
        [setupAutoSpecial, 51],
      ];
      for (const [setupLesson, expectedTick] of expectedLocks) {
        const engine = plainEngineFor(setupLesson, itemStats);
        let firstSamplePos: readonly number[] | null = null;
        const attempt = runAttempt(
          engine,
          setupLesson,
          scriptedPerformer(exampleTake(setupLesson), setupLesson),
          ({ sample }) => {
            if (firstSamplePos === null) firstSamplePos = [...sample.state.playerPosition];
          },
        );
        expect(firstSamplePos, `${setupLesson.id} starts one tile behind Thumb`).toEqual(EAST_TILES.behindThumb);
        expect(attempt.verdict.passed, setupLesson.id).toBe(true);
        expect(attempt.verdict.tick, setupLesson.id).toBe(expectedTick);
      }
    },
  );

  it.skipIf(!WITH_ITEM_STATS)('proves Flame Skip rolls Flame Wall naturally on Auto 1 and nulls it on row 35', () => {
    const skipEngine = plainEngineFor(flameSkip, itemStats);
    let skippedOn39 = false;
    let castOn39 = false;
    const attempt = runAttempt(
      skipEngine,
      flameSkip,
      scriptedPerformer(exampleTake(flameSkip), flameSkip),
      ({ sample }) => {
        if (sample.tick === 39) {
          skippedOn39 = flameWallSkippedOn(sample);
          castOn39 = flameWallCastOn(sample);
        }
      },
    );
    expect(attempt.verdict.passed).toBe(true);
    expect(skippedOn39).toBe(true);
    expect(castOn39).toBe(false);
  });
});
