import { isInOlmFov, type OlmHeadDirection } from '../../../encounters/greatOlm/constants';
import type {
  Comparability,
  ExampleMatch,
  Goal,
  GroundClickAim,
  Guidance,
  OffsetInput,
  Opportunity,
  Outcome,
  Sample,
  Situation,
  Tile,
  Tip,
} from '../../model';
import { beforeOffset, beforeTick, decision, walkTo } from '../../tech';
import {
  ATTACK_MAGE_HAND,
  AUGURY,
  attackedPart,
  EAST_TILES,
  hasBurstEruptingOn,
  hasDisruptiveSpecial,
  MAGE_HAND,
  olm,
  olmClawSpecial,
  olmHeadAttack,
  olmState,
  PROTECT_MAGIC,
  rightClawAlive,
  sameTile,
  standsOn,
  targetingNpc,
} from './binding';

/**
 * The East-wall 3:0 Mage Hand route (Sanguinesti staff on Accurate, range 7) and its splash
 * recovery via Mage Far. Proved on the engine in `__tests__/olmRoutes.test.ts` and
 * `src/encounters/greatOlm/__tests__/soloMethods.test.ts`.
 */

/** P1 parts become attackable on tick 7 (risingTicks hits 0), one tick before the first head action on tick 8. */
export const MAGE_LOOP_OPEN_TICK = 7;
/** Three casts on a 4-tick cadence: 12 ticks per clean 3:0 loop. */
export const MAGE_LOOP_TICKS = 12;
/** Splash recovery adds one 4-tick beat to pull the head from MIDDLE to LEFT on Mage Far. */
export const MAGE_SPLASH_TICKS = 16;
/** End the quiet seek on tick 4 so the learner sees Olm finish rising before tick 7. */
export const MAGE_SEEK_THROUGH = 4;

export const MAGE_LOOP_PLACES: readonly Tile[] = [EAST_TILES.pinky, EAST_TILES.mageMid, EAST_TILES.mageBack];
export const MAGE_SPLASH_PLACES: readonly Tile[] = [
  EAST_TILES.pinky,
  EAST_TILES.mageMid,
  EAST_TILES.mageFar,
  EAST_TILES.mageBack,
];

const CAST_PROMPT = 'Attack the mage hand.';

export function mageSituation(
  seeds: { readonly encounterSeed: number; readonly combatSeed: number },
  options: { readonly mageHandAlwaysHit?: boolean } = {},
): Situation {
  return olm.situation({
    gear: 'mage',
    start: EAST_TILES.pinky,
    encounterSeed: seeds.encounterSeed,
    combatSeed: seeds.combatSeed,
    mageHandDead: false,
    ...(options.mageHandAlwaysHit === true ? { mageHandAlwaysHit: true } : {}),
    element: 'crystal',
    prefix: [beforeTick(1, PROTECT_MAGIC), beforeTick(1, AUGURY)],
    throughTick: MAGE_SEEK_THROUGH,
  });
}

/** Tick 7 (Olm's rise ends and the claws become attackable), and every `every` ticks after while Mage Hand lives. */
export function mageLoopStart(options: { readonly every?: number; readonly within: number }): Opportunity {
  const { every } = options;
  return {
    name: every === undefined ? 'Olm to finish rising' : 'the next loop',
    within: options.within,
    matches: (sample) => {
      if (!rightClawAlive(sample)) return false;
      const since = sample.tick - MAGE_LOOP_OPEN_TICK;
      return every === undefined ? since === 0 : since >= 0 && since % every === 0;
    },
  };
}

interface FloorStep {
  readonly moveOffset: number;
  readonly arrivalOffset: number;
  readonly tile: Tile;
  readonly place: string;
  readonly check: string;
  readonly prompt: string;
}

const LOOP_FLOOR_STEPS: readonly FloorStep[] = [
  {
    moveOffset: 2,
    arrivalOffset: 4,
    tile: EAST_TILES.mageMid,
    place: 'Mage Mid',
    check: 'Mage Mid',
    prompt: 'Run to Mage Mid.',
  },
  {
    moveOffset: 6,
    arrivalOffset: 8,
    tile: EAST_TILES.mageBack,
    place: 'Mage Back',
    check: 'Mage Back',
    prompt: 'Run to Mage Back.',
  },
  {
    moveOffset: 10,
    arrivalOffset: 12,
    tile: EAST_TILES.pinky,
    place: 'Pinky',
    check: 'Pinky',
    prompt: 'Run to Pinky.',
  },
];

const SPLASH_FLOOR_STEPS: readonly FloorStep[] = [
  {
    moveOffset: 2,
    arrivalOffset: 4,
    tile: EAST_TILES.mageMid,
    place: 'Mage Mid',
    check: 'Mage Mid',
    prompt: 'Run to Mage Mid.',
  },
  {
    moveOffset: 6,
    arrivalOffset: 8,
    tile: EAST_TILES.mageFar,
    place: 'Mage Far',
    check: 'Mage Far',
    prompt: 'Run to Mage Far.',
  },
  {
    moveOffset: 9,
    arrivalOffset: 12,
    tile: EAST_TILES.mageBack,
    place: 'Mage Back',
    check: 'Mage Back',
    prompt: 'Run toward Mage Back.',
  },
  {
    moveOffset: 14,
    arrivalOffset: 16,
    tile: EAST_TILES.pinky,
    place: 'Pinky',
    check: 'Pinky',
    prompt: 'Run to Pinky.',
  },
];

/** Clean 12-tick 3:0 Mage Hand loop example. */
export const MAGE_LOOP_EXAMPLE: readonly OffsetInput[] = [
  decision(CAST_PROMPT, beforeOffset(1, ATTACK_MAGE_HAND), 'Hit from Pinky, then run to Mage Mid.'),
  decision('Run to Mage Mid.', beforeOffset(2, walkTo(EAST_TILES.mageMid)), null),
  decision(CAST_PROMPT, beforeOffset(5, ATTACK_MAGE_HAND), 'Hit on Mage Mid, then run to Mage Back.'),
  decision('Run to Mage Back.', beforeOffset(6, walkTo(EAST_TILES.mageBack)), null),
  decision(CAST_PROMPT, beforeOffset(9, ATTACK_MAGE_HAND), 'Hit on Mage Back, then run to Pinky.'),
  decision('Run to Pinky.', beforeOffset(10, walkTo(EAST_TILES.pinky)), null),
];

/** 16-tick 3:0 splash recovery: Hit #1 splashes -> Olm turns MIDDLE -> pull LEFT on Mage Far -> return south for Hit #3. */
const SPLASH_RETURN_TILE: Tile = [37, 42];

export const MAGE_SPLASH_EXAMPLE: readonly OffsetInput[] = [
  decision(CAST_PROMPT, beforeOffset(1, ATTACK_MAGE_HAND), 'Hit from Pinky, then run to Mage Mid.'),
  decision('Run to Mage Mid.', beforeOffset(2, walkTo(EAST_TILES.mageMid)), null),
  decision(CAST_PROMPT, beforeOffset(5, ATTACK_MAGE_HAND), 'Hit 1 splashed. Run north to Mage Far.'),
  decision('Run to Mage Far.', beforeOffset(6, walkTo(EAST_TILES.mageFar)), null),
  decision('Run toward Mage Back.', beforeOffset(9, walkTo(SPLASH_RETURN_TILE)), 'Pull the head left, then run south.'),
  decision(CAST_PROMPT, beforeOffset(13, ATTACK_MAGE_HAND), 'Hit south of Olm, then run to Pinky.'),
  decision('Run to Pinky.', beforeOffset(14, walkTo(EAST_TILES.pinky)), null),
];

function castCheck(
  offset: number,
  name: string,
  miss: string,
  options: { readonly fromTile?: Tile; readonly practicedIn?: string } = {},
): Outcome {
  return {
    name,
    ...(options.practicedIn === undefined ? {} : { practicedIn: options.practicedIn }),
    observe: (sample, cycle) => {
      if (cycle.offset !== offset) return null;
      const cast = attackedPart(sample, MAGE_HAND, 'magic');
      if (cast && (options.fromTile === undefined || standsOn(sample, options.fromTile))) {
        return { passed: true };
      }
      if (cast) return { passed: false, reason: miss, untipped: true };
      return { passed: false, reason: miss };
    },
  };
}

function arrivalCheck(offset: number, tile: Tile, name: string, miss: string, practicedIn?: string): Outcome {
  return {
    name,
    ...(practicedIn === undefined ? {} : { practicedIn }),
    observe: (sample, cycle) => {
      if (cycle.offset !== offset) return null;
      return standsOn(sample, tile) ? { passed: true } : { passed: false, reason: miss };
    },
  };
}

export const MAGE_LOOP_GOAL: Goal = {
  expect: [
    castCheck(1, 'first cast', 'You did not attack the mage hand from Pinky on time.'),
    arrivalCheck(4, EAST_TILES.mageMid, 'Mage Mid', 'You did not reach Mage Mid before Olm acted.'),
    castCheck(5, 'second cast', 'You did not attack from Mage Mid on time.', { fromTile: EAST_TILES.mageMid }),
    arrivalCheck(8, EAST_TILES.mageBack, 'Mage Back', 'You did not reach Mage Back before Olm acted.'),
    castCheck(9, 'third cast', 'You did not attack from Mage Back on time.', { fromTile: EAST_TILES.mageBack }),
    arrivalCheck(12, EAST_TILES.pinky, 'Pinky', 'You did not reach Pinky in time for the next loop.'),
  ],
  avoid: [olmHeadAttack, olmClawSpecial],
  checkpoints: [],
  within: MAGE_LOOP_TICKS,
  timeout: 'The 3:0 loop did not finish.',
};

const PRACTICE_LOOP = 'olm-mage-3-0-loop';

/** South of center (outside LEFT FOV, inside MIDDLE FOV) and in Sanguinesti range of Mage Hand. */
function isSplashReturnTile(tile: readonly number[]): boolean {
  return (
    tile[0] >= 35 &&
    tile[0] <= 37 &&
    tile[1] >= EAST_TILES.mageBack[1] &&
    !isInOlmFov('LEFT', 'east', [tile[0], tile[1]]) &&
    isInOlmFov('MIDDLE', 'east', [tile[0], tile[1]])
  );
}

export const MAGE_SPLASH_GOAL: Goal = {
  expect: [
    castCheck(1, 'first cast', 'You did not attack the mage hand from Pinky on time.', { practicedIn: PRACTICE_LOOP }),
    arrivalCheck(4, EAST_TILES.mageMid, 'Mage Mid', 'You did not reach Mage Mid before Olm acted.', PRACTICE_LOOP),
    castCheck(5, 'second cast', 'You did not attack from Mage Mid on time.', {
      fromTile: EAST_TILES.mageMid,
      practicedIn: PRACTICE_LOOP,
    }),
    arrivalCheck(8, EAST_TILES.mageFar, 'Mage Far', 'Run north to Mage Far when Hit 1 splashes and Olm turns middle.'),
    {
      name: 'Mage Back',
      observe: (sample, cycle) => {
        if (cycle.offset !== 12) return null;
        return isSplashReturnTile(sample.state.playerPosition)
          ? { passed: true }
          : { passed: false, reason: 'Run from Mage Far toward Mage Back once Olm turns left.' };
      },
    },
    castCheck(13, 'third cast', 'You did not attack after turning Olm middle on time.', {
      practicedIn: PRACTICE_LOOP,
    }),
    arrivalCheck(16, EAST_TILES.pinky, 'Pinky', 'You did not reach Pinky in time for the next loop.', PRACTICE_LOOP),
  ],
  avoid: [olmHeadAttack, olmClawSpecial],
  checkpoints: [],
  within: MAGE_SPLASH_TICKS,
  timeout: 'The splash recovery did not finish.',
};

/** Rhythm rule for the clean 3:0 loop: cast every four ticks from tick 7. */
export const MAGE_RHYTHM_TIP: Tip = {
  text: 'Cast every four ticks, starting as Olm finishes rising.',
  checks: ['first cast', 'second cast', 'third cast'],
  decisions: [CAST_PROMPT],
  follow: (sample) => {
    if (!rightClawAlive(sample)) return [];
    const since = sample.tick - MAGE_LOOP_OPEN_TICK;
    return since >= 0 && since % 4 === 0 ? [ATTACK_MAGE_HAND] : [];
  },
};

function floorAim(
  step: FloorStep,
  sample: Sample,
  splashReturn = false,
): GroundClickAim | { readonly kind: 'not-applicable'; readonly reason: string } {
  if (!rightClawAlive(sample)) return { kind: 'not-applicable', reason: 'The mage hand is down.' };
  if (hasDisruptiveSpecial(sample)) return { kind: 'not-applicable', reason: 'A claw special is active on the floor.' };
  // Tell sample is offset `step.moveOffset - 1`; arrival is judged on `step.arrivalOffset`.
  const readsThrough = sample.tick + (step.arrivalOffset - (step.moveOffset - 1));
  if (hasBurstEruptingOn(sample, step.tile, readsThrough)) {
    return { kind: 'not-applicable', reason: `A crystal burst is under ${step.place}.` };
  }
  if (splashReturn) {
    return {
      instruction: step.prompt,
      readsThrough,
      checks: [step.check],
      marks: [step.tile, [37, 42] as Tile],
      answeredBy: (move) =>
        isSplashReturnTile(move.at(readsThrough))
          ? { accepted: true }
          : { accepted: false, reason: "That click will not clear Olm's left vision in time." },
    };
  }
  return {
    instruction: step.prompt,
    readsThrough,
    checks: [step.check],
    marks: [step.tile],
    answeredBy: (move) =>
      sameTile(move.at(readsThrough), step.tile)
        ? { accepted: true }
        : { accepted: false, reason: `That click will not put you on ${step.place} in time.` },
  };
}

export function mageGuidance(sectionId: string, mode: 'loop' | 'splash'): Guidance {
  const steps = mode === 'loop' ? LOOP_FLOOR_STEPS : SPLASH_FLOOR_STEPS;
  return {
    applies: (beat) => {
      const { resolved, sample } = beat;
      if (
        resolved.kind === 'action' &&
        resolved.action.type === 'attackTarget' &&
        resolved.action.targetId === MAGE_HAND
      ) {
        if (!rightClawAlive(sample)) return { kind: 'not-applicable', reason: 'The mage hand is down.' };
        if (targetingNpc(sample, MAGE_HAND)) {
          return { kind: 'satisfied', reason: 'You are already targeting the mage hand.' };
        }
      }
      return undefined;
    },
    groundClickAim: (beat) => {
      if (beat.sectionId !== sectionId) return undefined;
      const step = steps.find((candidate) => candidate.moveOffset === beat.offset);
      return step === undefined ? undefined : floorAim(step, beat.sample, mode === 'splash' && step.moveOffset === 9);
    },
  };
}

function expectedLoopFacing(offset: number): OlmHeadDirection {
  if (offset >= 1 && offset <= 4) return 'RIGHT';
  if (offset >= 5 && offset <= 8) return 'LEFT';
  return 'MIDDLE';
}

function expectedSplashFacing(offset: number): OlmHeadDirection {
  if (offset >= 1 && offset <= 4) return 'RIGHT';
  if (offset >= 5 && offset <= 8) return 'MIDDLE';
  if (offset >= 9 && offset <= 12) return 'LEFT';
  return 'MIDDLE';
}

function mageMatch(
  sample: Sample,
  mode: 'loop' | 'splash',
): Extract<ExampleMatch, { readonly kind: 'aligned' | 'hidden' | 'reference' }> {
  const state = olmState(sample);
  if (state === null || !rightClawAlive(sample)) return { kind: 'hidden', reason: 'The mage hand is down.' };
  const since = sample.tick - MAGE_LOOP_OPEN_TICK;
  if (since < 0) return { kind: 'aligned' };
  const period = mode === 'loop' ? MAGE_LOOP_TICKS : MAGE_SPLASH_TICKS;
  const offset = since % period;
  const expected = mode === 'loop' ? expectedLoopFacing(offset) : expectedSplashFacing(offset);
  if (state.headDirection !== expected) {
    return { kind: 'reference', reason: "Olm's head facing changed. Restart to try the cycle again." };
  }
  return { kind: 'aligned' };
}

export function mageComparability(mode: 'loop' | 'splash'): Comparability {
  return {
    diverged: () => null,
    matchAt: ({ sample }) => mageMatch(sample, mode),
  };
}
