import {
  canSpawnOlmFlameWallAt,
  isInOlmFov,
  OLM_CYCLE_STEP,
  type OlmHeadDirection,
} from '../../../encounters/greatOlm/constants';
import type {
  Comparability,
  ExampleMatch,
  Goal,
  GroundClickAim,
  Guidance,
  Hazard,
  OffsetInput,
  Opportunity,
  Outcome,
  Sample,
  Situation,
  TickInput,
  Tile,
  Variation,
} from '../../model';
import { beforeOffset, beforeTick, decision, walkTo } from '../../tech';
import {
  ATTACK_MELEE_HAND,
  attackedPart,
  clawSpecialOn,
  crystalBurstHitOn,
  EAST_TILES,
  flameWallCastOn,
  flameWallSkippedOn,
  hasBurstEruptingOn,
  hasDisruptiveSpecial,
  headAttackedOn,
  headTurnedOn,
  leftClawAlive,
  MELEE_HAND,
  olm,
  olmClawSpecial,
  olmState,
  PIETY,
  PROTECT_MAGIC,
  sameTile,
  standsOn,
  targetingNpc,
} from './binding';
import { FLAME_SKIP_SEEDS, MELEE_CYCLE_SEEDS, MELEE_SETUP_SEEDS } from './seeds';

/**
 * The East-wall 4:1 Melee Hand method (Dragon hunter lance, Mage Hand dead):
 * 1. Synced 16-tick 4:1 cycle (`MELEE_CYCLE_*`),
 * 2. Setting up 4:1 from all four real cycle offsets (`MELEE_SETUP_*`),
 * 3. Flame Skip on row 35 (`FLAME_SKIP_*`) in Flame phase.
 *
 * Proved on the engine in `__tests__/olmRoutes.test.ts` and
 * `src/encounters/greatOlm/__tests__/soloMethods.test.ts`.
 */

/** Synced 4:1 loop starts on tick 19 (MIDDLE -> RIGHT skipping SPECIAL, next AUTO_1 on tick 23). */
export const MELEE_CYCLE_OPEN_TICK = 19;
/** Four 4-tick beats per 4:1 cycle: AUTO_1, NULL, AUTO_2 (skipped), SPECIAL (skipped). */
export const MELEE_CYCLE_TICKS = 16;
/** Flame Skip starts on tick 35 (synced into 4:1 after three Flame-phase head attacks in the seek). */
export const FLAME_SKIP_OPEN_TICK = 35;

export const MELEE_CYCLE_PLACES: readonly Tile[] = [EAST_TILES.pinky, EAST_TILES.thumb, EAST_TILES.mageMid];
export const MELEE_SETUP_PLACES: readonly Tile[] = [
  EAST_TILES.pinky,
  EAST_TILES.burstDodge,
  EAST_TILES.thumb,
  EAST_TILES.mageMid,
];
export const FLAME_SKIP_PLACES: readonly Tile[] = [
  EAST_TILES.flameSkip,
  EAST_TILES.pinky,
  EAST_TILES.thumb,
  EAST_TILES.mageMid,
];

const HIT_PROMPT = 'Attack the melee hand.';
const DRAG_PROMPT = 'Attack the melee hand to drag back.';

/* ------------------------------------------------------------------------------------------------
 * Shared checks
 * --------------------------------------------------------------------------------------------- */

function meleeHitCheck(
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
      const hit = attackedPart(sample, MELEE_HAND, 'melee');
      if (hit && (options.fromTile === undefined || standsOn(sample, options.fromTile))) {
        return { passed: true };
      }
      return { passed: false, reason: miss };
    },
  };
}

function arriveCheck(offset: number, tile: Tile, name: string, miss: string, practicedIn?: string): Outcome {
  return {
    name,
    ...(practicedIn === undefined ? {} : { practicedIn }),
    observe: (sample, cycle) => {
      if (cycle.offset !== offset) return null;
      return standsOn(sample, tile) ? { passed: true } : { passed: false, reason: miss };
    },
  };
}

/** Head attack past AUTO_1 (offset 4): in synced 4:1, AUTO_2 and SPECIAL must both be skipped. */
const extraHeadAttack: Hazard = {
  name: 'extra Olm attack',
  observe: (sample, cycle) =>
    cycle.offset > 4 && headAttackedOn(sample)
      ? 'Olm got an extra attack in. Turn the head on Mage Mid and Pinky.'
      : null,
};

const flameWallHazard: Hazard = {
  name: 'Flame Wall',
  observe: (sample) =>
    flameWallCastOn(sample) ? 'Flame Wall spawned. Stand on row 35 before Auto 1 so it fails.' : null,
};

/* ------------------------------------------------------------------------------------------------
 * 1. Synced 4:1 Melee Cycle
 * --------------------------------------------------------------------------------------------- */

const MELEE_CYCLE_PREFIX: readonly TickInput[] = [
  beforeTick(1, PROTECT_MAGIC),
  beforeTick(1, PIETY),
  beforeTick(7, walkTo(EAST_TILES.mageMid)),
  beforeTick(11, ATTACK_MELEE_HAND),
  beforeTick(17, walkTo(EAST_TILES.pinky)),
];

export const MELEE_CYCLE_SITUATION: Situation = olm.situation({
  gear: 'melee',
  start: EAST_TILES.pinky,
  ...MELEE_CYCLE_SEEDS,
  mageHandDead: true,
  element: 'crystal',
  prefix: MELEE_CYCLE_PREFIX,
  throughTick: MELEE_CYCLE_OPEN_TICK - 1,
});

export function meleeCycleStart(
  openTick: number,
  options: { readonly every?: number; readonly within: number },
): Opportunity {
  const { every } = options;
  return {
    name: every === undefined ? 'Olm to turn right' : 'the next 4:1 cycle',
    within: options.within,
    matches: (sample) => {
      if (!leftClawAlive(sample)) return false;
      const since = sample.tick - openTick;
      return every === undefined ? since === 0 : since >= 0 && since % every === 0;
    },
  };
}

export const MELEE_CYCLE_EXAMPLE: readonly OffsetInput[] = [
  decision(HIT_PROMPT, beforeOffset(1, ATTACK_MELEE_HAND), 'Hit from Pinky, then run to Thumb.'),
  decision('Run to Thumb.', beforeOffset(2, walkTo(EAST_TILES.thumb)), null),
  decision(HIT_PROMPT, beforeOffset(5, ATTACK_MELEE_HAND), 'Hit twice on Thumb through Auto 1 and Null.'),
  decision('Run to Mage Mid.', beforeOffset(10, walkTo(EAST_TILES.mageMid)), 'Run Mage Mid, then drag back.'),
  decision(DRAG_PROMPT, beforeOffset(12, ATTACK_MELEE_HAND), null),
  decision('Run to Pinky.', beforeOffset(14, walkTo(EAST_TILES.pinky)), 'Run to Pinky to skip the special.'),
];

export const MELEE_CYCLE_GOAL: Goal = {
  expect: [
    meleeHitCheck(1, 'Hit 4 from Pinky', 'Attack the melee hand from Pinky after Olm turns right.', {
      fromTile: EAST_TILES.pinky,
    }),
    arriveCheck(3, EAST_TILES.thumb, 'Thumb', 'Run from Pinky to Thumb before Auto 1.'),
    meleeHitCheck(5, 'Hit 1 on Thumb', 'Attack the melee hand one tick after Auto 1.', { fromTile: EAST_TILES.thumb }),
    meleeHitCheck(9, 'Hit 2 on Thumb', 'Stay attacking on Thumb for Hit 2 right after Null.', {
      fromTile: EAST_TILES.thumb,
    }),
    arriveCheck(11, EAST_TILES.mageMid, 'Mage Mid', 'Run to Mage Mid right after Hit 2 to skip Auto 2.'),
    meleeHitCheck(13, 'Hit 3 after drag', 'Click the melee hand on Mage Mid to turn Olm middle and drag back.', {
      fromTile: EAST_TILES.thumb,
    }),
    arriveCheck(15, EAST_TILES.pinky, 'Pinky', 'Run to Pinky right after Hit 3 to skip the special.'),
  ],
  avoid: [olmClawSpecial, extraHeadAttack],
  checkpoints: [],
  within: MELEE_CYCLE_TICKS,
  timeout: 'The 4:1 cycle did not finish.',
};

interface MeleeFloorStep {
  readonly moveOffset: number;
  readonly arrivalOffset: number;
  readonly tile: Tile;
  readonly place: string;
  readonly check: string;
  readonly prompt: string;
}

const CYCLE_FLOOR_STEPS: readonly MeleeFloorStep[] = [
  {
    moveOffset: 2,
    arrivalOffset: 3,
    tile: EAST_TILES.thumb,
    place: 'Thumb',
    check: 'Thumb',
    prompt: 'Run to Thumb.',
  },
  {
    moveOffset: 10,
    arrivalOffset: 11,
    tile: EAST_TILES.mageMid,
    place: 'Mage Mid',
    check: 'Mage Mid',
    prompt: 'Run to Mage Mid.',
  },
  {
    moveOffset: 14,
    arrivalOffset: 15,
    tile: EAST_TILES.pinky,
    place: 'Pinky',
    check: 'Pinky',
    prompt: 'Run to Pinky.',
  },
];

function meleeFloorAim(
  step: MeleeFloorStep,
  sample: Sample,
): GroundClickAim | { readonly kind: 'not-applicable'; readonly reason: string } {
  if (!leftClawAlive(sample)) return { kind: 'not-applicable', reason: 'The melee hand is down.' };
  if (hasDisruptiveSpecial(sample)) return { kind: 'not-applicable', reason: 'A claw special is active on the floor.' };
  const readsThrough = sample.tick + (step.arrivalOffset - (step.moveOffset - 1));
  if (hasBurstEruptingOn(sample, step.tile, readsThrough)) {
    return { kind: 'not-applicable', reason: `A crystal burst is under ${step.place}.` };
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

function meleeAttackApplies(beat: Parameters<NonNullable<Guidance['applies']>>[0]) {
  const { resolved, sample } = beat;
  if (
    resolved.kind === 'action' &&
    resolved.action.type === 'attackTarget' &&
    resolved.action.targetId === MELEE_HAND
  ) {
    if (!leftClawAlive(sample)) return { kind: 'not-applicable' as const, reason: 'The melee hand is down.' };
    if (targetingNpc(sample, MELEE_HAND)) {
      return { kind: 'satisfied' as const, reason: 'You are already targeting the melee hand.' };
    }
  }
  return undefined;
}

export const MELEE_CYCLE_GUIDANCE: Guidance = {
  applies: meleeAttackApplies,
  groundClickAim: (beat) => {
    if (beat.sectionId !== 'cycle') return undefined;
    const step = CYCLE_FLOOR_STEPS.find((candidate) => candidate.moveOffset === beat.offset);
    return step === undefined ? undefined : meleeFloorAim(step, beat.sample);
  },
};

function expectedMeleeFacing(offset: number): OlmHeadDirection {
  return offset >= 12 && offset <= 15 ? 'MIDDLE' : 'RIGHT';
}

export function meleeCycleComparability(openTick: number): Comparability {
  return {
    diverged: () => null,
    matchAt: ({ sample }): Extract<ExampleMatch, { readonly kind: 'aligned' | 'hidden' | 'reference' }> => {
      const state = olmState(sample);
      if (state === null || !leftClawAlive(sample)) return { kind: 'hidden', reason: 'The melee hand is down.' };
      const since = sample.tick - openTick;
      if (since < 0) return { kind: 'aligned' };
      const offset = since % MELEE_CYCLE_TICKS;
      if (state.headDirection !== expectedMeleeFacing(offset)) {
        return { kind: 'reference', reason: "Olm's head facing changed. Restart to try the 4:1 cycle again." };
      }
      return { kind: 'aligned' };
    },
  };
}

/* ------------------------------------------------------------------------------------------------
 * 2. Setting up 4:1 from all four cycle offsets
 * --------------------------------------------------------------------------------------------- */

/**
 * Quietly bounces between Pinky and Mage Mid through Olm's early ticks so the four setup variations
 * open on disjoint ticks (`11`, `63`, `115`, `151`) with Olm facing RIGHT, the player on Thumb,
 * Crystal Burst up next for both Special variations, and fewer than three head attacks fired before
 * the setup completes (so no random Crystal phase attack interrupts the drill).
 */
function bounceSkipPrefix(firstTurnTick: number, lastBounceTick: number, startWithMageMid: boolean): TickInput[] {
  const steps: TickInput[] = [];
  let toMageMid = startWithMageMid;
  for (let tick = firstTurnTick; tick <= lastBounceTick; tick += 4) {
    steps.push(beforeTick(tick, walkTo(toMageMid ? EAST_TILES.mageMid : EAST_TILES.pinky)));
    toMageMid = !toMageMid;
  }
  return steps;
}

function setupSituation(throughTick: number, prefix: readonly TickInput[]): Situation {
  return olm.situation({
    gear: 'melee',
    start: EAST_TILES.pinky,
    ...MELEE_SETUP_SEEDS,
    mageHandDead: true,
    element: 'crystal',
    prefix: [beforeTick(1, PROTECT_MAGIC), beforeTick(1, PIETY), ...prefix],
    throughTick,
  });
}

/**
 * Disjoint start ticks for the four variations (no variation's 24-tick window reaches another's
 * start tick, so `MELEE_SETUP_START` matches once per run):
 * - Auto then Auto:    tick 11 (shifted NULL -> AUTO_2, locks 4:1 on tick 35)
 * - Auto then Special: tick 63 (AUTO_2 -> SPECIAL #3 Crystal Burst, locks 4:1 on tick 83)
 * - Special then Auto: tick 115 (SPECIAL #6 Crystal Burst -> AUTO_1, locks 4:1 on tick 131)
 * - Auto then Null:    tick 151 (AUTO_1 -> NULL, locks 4:1 on tick 163)
 */
export const SETUP_OPEN_TICKS = {
  autoNull: 151,
  autoAuto: 11,
  autoSpecial: 63,
  specialAuto: 115,
} as const;

const SETUP_START_TICK_SET: ReadonlySet<number> = new Set(Object.values(SETUP_OPEN_TICKS));

// Auto then Null (start 151): take 1 shifted auto on tick 11, then bounce Mage Mid (15) <-> Pinky (19..147),
// leaving Olm facing RIGHT with shiftedAuto=false after skipping SPECIAL #8 on tick 147.
export const SETUP_AUTO_NULL_SITUATION = setupSituation(SETUP_OPEN_TICKS.autoNull - 1, [
  beforeTick(7, walkTo(EAST_TILES.thumb)),
  beforeTick(12, walkTo(EAST_TILES.mageMid)),
  ...bounceSkipPrefix(15, 143, false),
  beforeTick(147, walkTo(EAST_TILES.thumb)),
]);

// Auto then Auto (start 11): turn MIDDLE -> RIGHT on tick 7 (shiftedAuto=true), arrive Thumb for tick 11.
const SETUP_AUTO_AUTO_SITUATION = setupSituation(SETUP_OPEN_TICKS.autoAuto - 1, [
  beforeTick(7, walkTo(EAST_TILES.thumb)),
]);

// Auto then Special (start 63): bounce Pinky (7) -> Mage Mid (11) -> ... -> Pinky (55, MIDDLE -> RIGHT
// with shiftedAuto=true), walk Thumb on 55 so tick 59 clears shiftedAuto, opening tick 63 AUTO_2 -> 67 Crystal Burst.
const SETUP_AUTO_SPECIAL_SITUATION = setupSituation(SETUP_OPEN_TICKS.autoSpecial - 1, [
  ...bounceSkipPrefix(7, 51, true),
  beforeTick(55, walkTo(EAST_TILES.thumb)),
]);

// Special then Auto (start 115): bounce through tick 103 (AUTO_1 on Pinky -> MIDDLE -> RIGHT, shiftedAuto=true),
// walk Thumb on 103 so tick 107 clears shiftedAuto and tick 111 fires AUTO_2, opening tick 115 Crystal Burst -> 119 AUTO_1.
const SETUP_SPECIAL_AUTO_SITUATION = setupSituation(SETUP_OPEN_TICKS.specialAuto - 1, [
  ...bounceSkipPrefix(7, 99, true),
  beforeTick(103, walkTo(EAST_TILES.thumb)),
]);

export const SETUP_AUTO_NULL_EXAMPLE: readonly OffsetInput[] = [
  decision(HIT_PROMPT, beforeOffset(1, ATTACK_MELEE_HAND), 'Auto then Null: you are already in 4:1.'),
  decision('Run to Mage Mid.', beforeOffset(6, walkTo(EAST_TILES.mageMid)), 'Run Mage Mid, then drag back.'),
  decision(DRAG_PROMPT, beforeOffset(8, ATTACK_MELEE_HAND), null),
  decision('Run to Pinky.', beforeOffset(10, walkTo(EAST_TILES.pinky)), 'Run to Pinky to lock in 4:1.'),
];

const SETUP_AUTO_AUTO_EXAMPLE: readonly OffsetInput[] = [
  decision(HIT_PROMPT, beforeOffset(1, ATTACK_MELEE_HAND), 'Two autos: skip the special, then do a 3:1.'),
  decision('Run to Mage Mid.', beforeOffset(6, walkTo(EAST_TILES.mageMid)), 'Run Mage Mid, then drag back.'),
  decision(DRAG_PROMPT, beforeOffset(8, ATTACK_MELEE_HAND), null),
  decision('Run to Pinky.', beforeOffset(10, walkTo(EAST_TILES.pinky)), 'Run to Pinky to turn Olm right.'),
  decision(HIT_PROMPT, beforeOffset(13, ATTACK_MELEE_HAND), 'Hit from Pinky, then run to Thumb.'),
  decision('Run to Thumb.', beforeOffset(14, walkTo(EAST_TILES.thumb)), null),
  decision(HIT_PROMPT, beforeOffset(17, ATTACK_MELEE_HAND), 'One hit on Thumb, then run Mage Mid and drag.'),
  decision('Run to Mage Mid.', beforeOffset(18, walkTo(EAST_TILES.mageMid)), null),
  decision(DRAG_PROMPT, beforeOffset(20, ATTACK_MELEE_HAND), null),
  decision('Run to Pinky.', beforeOffset(22, walkTo(EAST_TILES.pinky)), 'Run to Pinky to lock in 4:1.'),
];

const SETUP_AUTO_SPECIAL_EXAMPLE: readonly OffsetInput[] = [
  decision(HIT_PROMPT, beforeOffset(1, ATTACK_MELEE_HAND), 'Auto then Special: dodge the crystal and stay melee.'),
  decision('Step off the crystal burst.', beforeOffset(6, walkTo(EAST_TILES.burstDodge)), 'Step off the crystal.'),
  decision(HIT_PROMPT, beforeOffset(9, ATTACK_MELEE_HAND), 'Hit after Auto 1, then step back to Thumb.'),
  decision('Step back to Thumb.', beforeOffset(10, walkTo(EAST_TILES.thumb)), null),
  decision(HIT_PROMPT, beforeOffset(13, ATTACK_MELEE_HAND), 'Hit after Null, then run Mage Mid and drag.'),
  decision('Run to Mage Mid.', beforeOffset(14, walkTo(EAST_TILES.mageMid)), null),
  decision(DRAG_PROMPT, beforeOffset(16, ATTACK_MELEE_HAND), null),
  decision('Run to Pinky.', beforeOffset(18, walkTo(EAST_TILES.pinky)), 'Run to Pinky to lock in 4:1.'),
];

const SETUP_SPECIAL_AUTO_EXAMPLE: readonly OffsetInput[] = [
  decision(HIT_PROMPT, beforeOffset(1, ATTACK_MELEE_HAND), 'Special then Auto: dodge the crystal, wait for Null.'),
  decision('Step off the crystal burst.', beforeOffset(2, walkTo(EAST_TILES.burstDodge)), null),
  decision(HIT_PROMPT, beforeOffset(5, ATTACK_MELEE_HAND), 'Hit after Auto 1, then step back to Thumb.'),
  decision('Step back to Thumb.', beforeOffset(6, walkTo(EAST_TILES.thumb)), null),
  decision(HIT_PROMPT, beforeOffset(9, ATTACK_MELEE_HAND), 'Hit after Null, then run Mage Mid and drag.'),
  decision('Run to Mage Mid.', beforeOffset(10, walkTo(EAST_TILES.mageMid)), null),
  decision(DRAG_PROMPT, beforeOffset(12, ATTACK_MELEE_HAND), null),
  decision('Run to Pinky.', beforeOffset(14, walkTo(EAST_TILES.pinky)), 'Run to Pinky to lock in 4:1.'),
];

export const MELEE_SETUP_VARIATIONS: Variation[] = [
  { name: 'Auto then Null' },
  {
    name: 'Auto then Auto',
    situation: SETUP_AUTO_AUTO_SITUATION,
    example: { setup: SETUP_AUTO_AUTO_EXAMPLE },
  },
  {
    name: 'Auto then Special',
    situation: SETUP_AUTO_SPECIAL_SITUATION,
    example: { setup: SETUP_AUTO_SPECIAL_EXAMPLE },
  },
  {
    name: 'Special then Auto',
    situation: SETUP_SPECIAL_AUTO_SITUATION,
    example: { setup: SETUP_SPECIAL_AUTO_EXAMPLE },
  },
];

export const MELEE_SETUP_START: Opportunity = {
  name: "Olm's opening action",
  within: 5,
  matches: (sample) => leftClawAlive(sample) && SETUP_START_TICK_SET.has(sample.tick),
};

interface SetupProgress {
  auto2SkippedAt: number | null;
  lockedAt: number | null;
}

const setupProgress = new WeakMap<Sample, SetupProgress>();

function progressFor(cycleStart: Sample): SetupProgress {
  let state = setupProgress.get(cycleStart);
  if (state === undefined) {
    state = { auto2SkippedAt: null, lockedAt: null };
    setupProgress.set(cycleStart, state);
  }
  return state;
}

function isAuto2SkipTurn(sample: Sample): boolean {
  const state = olmState(sample);
  return (
    state !== null &&
    headTurnedOn(sample) &&
    state.headDirection === 'MIDDLE' &&
    state.cycleStep === OLM_CYCLE_STEP.SPECIAL
  );
}

function isSpecialSkipLock(sample: Sample): boolean {
  const state = olmState(sample);
  return (
    state !== null &&
    headTurnedOn(sample) &&
    state.headDirection === 'RIGHT' &&
    state.cycleStep === OLM_CYCLE_STEP.AUTO_1 &&
    !state.shiftedAuto
  );
}

const SETUP_WITHIN = 24;
const PRACTICE_CYCLE = 'olm-melee-4-1-cycle';

/**
 * Shared goal for all four 4:1 setup variations: uses Outcomes only (no `avoid` hazards) so each
 * variation settles immediately on the tick it locks 4:1 (offset 12, 16, 20, or 24).
 */
export const MELEE_SETUP_GOAL: Goal = {
  expect: [
    {
      name: 'Auto 2 skip',
      practicedIn: PRACTICE_CYCLE,
      observe: (sample, cycle) => {
        const progress = progressFor(cycle.start);
        if (isAuto2SkipTurn(sample)) {
          progress.auto2SkippedAt = sample.tick;
          return { passed: true };
        }
        return cycle.offset >= SETUP_WITHIN
          ? { passed: false, reason: 'Run to Mage Mid right after Null to turn Olm middle on Auto 2.' }
          : null;
      },
    },
    {
      name: '4:1 lock',
      practicedIn: PRACTICE_CYCLE,
      observe: (sample, cycle) => {
        const progress = progressFor(cycle.start);
        if (isSpecialSkipLock(sample)) {
          progress.lockedAt = sample.tick;
          return { passed: true };
        }
        return cycle.offset >= SETUP_WITHIN
          ? { passed: false, reason: 'Run to Pinky after dragging back so Olm skips the special.' }
          : null;
      },
    },
    {
      name: 'crystal burst',
      observe: (sample, cycle) => {
        if (crystalBurstHitOn(sample)) {
          return { passed: false, reason: 'The crystal burst hit you. Step off the crystal before it erupts.' };
        }
        const progress = progressFor(cycle.start);
        if ((progress.lockedAt !== null && sample.tick >= progress.lockedAt) || cycle.offset >= SETUP_WITHIN) {
          return { passed: true };
        }
        return null;
      },
    },
    {
      name: 'no extra specials',
      observe: (sample, cycle) => {
        if (cycle.offset > 4 && clawSpecialOn(sample)) {
          return { passed: false, reason: 'Olm used another special. Leave Thumb on the right beat to skip it.' };
        }
        const progress = progressFor(cycle.start);
        if ((progress.lockedAt !== null && sample.tick >= progress.lockedAt) || cycle.offset >= SETUP_WITHIN) {
          return { passed: true };
        }
        return null;
      },
    },
  ],
  avoid: [],
  checkpoints: [],
  within: SETUP_WITHIN,
  timeout: 'You did not lock into 4:1.',
};

const DODGE_PREFERENCES: readonly Tile[] = [EAST_TILES.burstDodge, EAST_TILES.thumb, [37, 39], [36, 40], [36, 41]];

function crystalDodgeAim(
  sample: Sample,
): GroundClickAim | { readonly kind: 'not-applicable'; readonly reason: string } {
  const state = olmState(sample);
  if (state === null || !leftClawAlive(sample)) return { kind: 'not-applicable', reason: 'The melee hand is down.' };
  const active = state.crystalBursts.filter((burst) => !burst.erupted);
  if (active.length === 0) return { kind: 'not-applicable', reason: 'No crystal burst is active.' };
  const eruptTick = Math.min(...active.map((burst) => sample.tick + burst.ticksRemaining));
  const readsThrough = eruptTick - 1;
  if (readsThrough <= sample.tick) return { kind: 'not-applicable', reason: 'The crystal is already erupting.' };
  const isBurstTile = (tile: Tile) => active.some((burst) => burst.x === tile[0] && burst.y === tile[1]);
  const marks = DODGE_PREFERENCES.filter((tile) => !isBurstTile(tile));
  return {
    instruction: 'Step off the crystal burst.',
    readsThrough,
    checks: ['crystal burst'],
    marks,
    answeredBy: (move) => {
      const dest = move.at(readsThrough);
      return !isBurstTile(dest)
        ? { accepted: true }
        : { accepted: false, reason: 'The crystal burst will hit you there. Step onto a clear tile.' };
    },
  };
}

function setupRouteAim(
  sample: Sample,
  to: Tile,
  place: string,
  instruction: string,
  travelTicks: number,
  checks: readonly string[],
  requiredFacing?: OlmHeadDirection,
): GroundClickAim | { readonly kind: 'not-applicable'; readonly reason: string } {
  const state = olmState(sample);
  if (state === null || !leftClawAlive(sample)) return { kind: 'not-applicable', reason: 'The melee hand is down.' };
  if (hasDisruptiveSpecial(sample)) return { kind: 'not-applicable', reason: 'A claw special is active on the floor.' };
  if (requiredFacing !== undefined && state.headDirection !== requiredFacing) {
    return { kind: 'not-applicable', reason: `Olm is not facing ${requiredFacing.toLowerCase()}.` };
  }
  const readsThrough = sample.tick + travelTicks;
  if (hasBurstEruptingOn(sample, to, readsThrough)) {
    return { kind: 'not-applicable', reason: `A crystal burst is under ${place}.` };
  }
  return {
    instruction,
    readsThrough,
    checks,
    marks: [to],
    answeredBy: (move) => {
      const dest = move.at(readsThrough);
      if (hasBurstEruptingOn(sample, dest, readsThrough)) {
        return { accepted: false, reason: 'A crystal burst will erupt on that tile.' };
      }
      return sameTile(dest, to)
        ? { accepted: true }
        : { accepted: false, reason: `That click will not put you on ${place} in time.` };
    },
  };
}

export const MELEE_SETUP_GUIDANCE: Guidance = {
  applies: meleeAttackApplies,
  groundClickAim: (beat) => {
    if (beat.sectionId !== 'setup' || beat.resolved.kind !== 'walk') return undefined;
    const { sample, input } = beat;
    const prompt = input.decision ?? '';
    if (prompt === 'Step off the crystal burst.') return crystalDodgeAim(sample);
    if (prompt === 'Step back to Thumb.') {
      return setupRouteAim(sample, EAST_TILES.thumb, 'Thumb', prompt, 1, ['crystal burst', 'no extra specials']);
    }
    if (prompt === 'Run to Thumb.') {
      return setupRouteAim(sample, EAST_TILES.thumb, 'Thumb', prompt, 2, ['crystal burst', 'no extra specials']);
    }
    if (prompt === 'Run to Mage Mid.') {
      const state = olmState(sample);
      const checks =
        state?.cycleStep === OLM_CYCLE_STEP.SPECIAL ? ['no extra specials'] : ['Auto 2 skip', 'no extra specials'];
      return setupRouteAim(sample, EAST_TILES.mageMid, 'Mage Mid', prompt, 2, checks, 'RIGHT');
    }
    if (prompt === 'Run to Pinky.') {
      const state = olmState(sample);
      const checks =
        state?.cycleStep === OLM_CYCLE_STEP.SPECIAL ? ['4:1 lock', 'no extra specials'] : ['no extra specials'];
      return setupRouteAim(sample, EAST_TILES.pinky, 'Pinky', prompt, 2, checks, 'MIDDLE');
    }
    return undefined;
  },
};

/* ------------------------------------------------------------------------------------------------
 * 3. Flame Skip in 4:1
 * --------------------------------------------------------------------------------------------- */

const FLAME_SKIP_PREFIX: readonly TickInput[] = [
  beforeTick(1, PROTECT_MAGIC),
  beforeTick(1, PIETY),
  beforeTick(7, walkTo(EAST_TILES.thumb)),
  beforeTick(20, walkTo(EAST_TILES.burstDodge)),
  beforeTick(24, walkTo(EAST_TILES.thumb)),
  beforeTick(29, walkTo(EAST_TILES.mageMid)),
  beforeTick(31, ATTACK_MELEE_HAND),
  beforeTick(33, walkTo(EAST_TILES.pinky)),
];

export const FLAME_SKIP_SITUATION: Situation = olm.situation({
  gear: 'melee',
  start: EAST_TILES.pinky,
  ...FLAME_SKIP_SEEDS,
  mageHandDead: true,
  element: 'flame',
  prefix: FLAME_SKIP_PREFIX,
  throughTick: FLAME_SKIP_OPEN_TICK - 1,
});

export const FLAME_SKIP_EXAMPLE: readonly OffsetInput[] = [
  decision(HIT_PROMPT, beforeOffset(1, ATTACK_MELEE_HAND), 'Hit from Pinky, then run to Flame Skip.'),
  decision('Run to Flame Skip.', beforeOffset(2, walkTo(EAST_TILES.flameSkip)), null),
  decision(HIT_PROMPT, beforeOffset(4, ATTACK_MELEE_HAND), 'Flame Wall fails. Drag in, then step to Thumb.'),
  decision('Run to Thumb.', beforeOffset(6, walkTo(EAST_TILES.thumb)), null),
  decision(HIT_PROMPT, beforeOffset(9, ATTACK_MELEE_HAND), 'Hit on Thumb, then run Mage Mid and drag.'),
  decision('Run to Mage Mid.', beforeOffset(10, walkTo(EAST_TILES.mageMid)), null),
  decision(DRAG_PROMPT, beforeOffset(12, ATTACK_MELEE_HAND), null),
  decision('Run to Pinky.', beforeOffset(14, walkTo(EAST_TILES.pinky)), 'Run to Pinky to skip the special.'),
];

export const FLAME_SKIP_GOAL: Goal = {
  expect: [
    meleeHitCheck(1, 'Hit 4 from Pinky', 'Attack the melee hand from Pinky after Olm turns right.', {
      fromTile: EAST_TILES.pinky,
      practicedIn: PRACTICE_CYCLE,
    }),
    {
      name: 'Flame Skip',
      observe: (sample, cycle) => {
        if (cycle.offset !== 4) return null;
        return flameWallSkippedOn(sample)
          ? { passed: true }
          : { passed: false, reason: 'Flame Wall was not skipped. Stand on row 35 before Auto 1.' };
      },
    },
    meleeHitCheck(5, 'Hit 1 after Flame Skip', 'Click the melee hand on Auto 1 to drag back in without losing a tick.'),
    arriveCheck(7, EAST_TILES.thumb, 'Thumb', 'Run up to Thumb before Null.', PRACTICE_CYCLE),
    meleeHitCheck(9, 'Hit 2 on Thumb', 'Attack the melee hand on Thumb after Null.', {
      fromTile: EAST_TILES.thumb,
      practicedIn: PRACTICE_CYCLE,
    }),
    arriveCheck(
      11,
      EAST_TILES.mageMid,
      'Mage Mid',
      'Run to Mage Mid right after Hit 2 to skip Auto 2.',
      PRACTICE_CYCLE,
    ),
    meleeHitCheck(13, 'Hit 3 after drag', 'Click the melee hand on Mage Mid to turn Olm middle and drag back.', {
      fromTile: EAST_TILES.thumb,
      practicedIn: PRACTICE_CYCLE,
    }),
    arriveCheck(15, EAST_TILES.pinky, 'Pinky', 'Run to Pinky right after Hit 3 to skip the special.', PRACTICE_CYCLE),
  ],
  avoid: [flameWallHazard, olmClawSpecial, extraHeadAttack],
  checkpoints: [],
  within: MELEE_CYCLE_TICKS,
  timeout: 'The Flame Skip cycle did not finish.',
};

const FLAME_FLOOR_STEPS: readonly MeleeFloorStep[] = [
  {
    moveOffset: 6,
    arrivalOffset: 7,
    tile: EAST_TILES.thumb,
    place: 'Thumb',
    check: 'Thumb',
    prompt: 'Run to Thumb.',
  },
  {
    moveOffset: 10,
    arrivalOffset: 11,
    tile: EAST_TILES.mageMid,
    place: 'Mage Mid',
    check: 'Mage Mid',
    prompt: 'Run to Mage Mid.',
  },
  {
    moveOffset: 14,
    arrivalOffset: 15,
    tile: EAST_TILES.pinky,
    place: 'Pinky',
    check: 'Pinky',
    prompt: 'Run to Pinky.',
  },
];

function flameSkipAim(sample: Sample): GroundClickAim | { readonly kind: 'not-applicable'; readonly reason: string } {
  const state = olmState(sample);
  if (state === null || !leftClawAlive(sample)) return { kind: 'not-applicable', reason: 'The melee hand is down.' };
  if (hasDisruptiveSpecial(sample)) return { kind: 'not-applicable', reason: 'A claw special is active on the floor.' };
  if (state.headDirection !== 'RIGHT') return { kind: 'not-applicable', reason: 'Olm is not facing right.' };
  const readsThrough = sample.tick + 2;
  if (hasBurstEruptingOn(sample, EAST_TILES.flameSkip, readsThrough)) {
    return { kind: 'not-applicable', reason: 'A crystal burst is under Flame Skip.' };
  }
  return {
    instruction: 'Run to Flame Skip.',
    readsThrough,
    checks: ['Flame Wall', 'Flame Skip'],
    marks: [EAST_TILES.flameSkip],
    answeredBy: (move) => {
      const dest = move.at(readsThrough);
      const valid =
        isInOlmFov(state.headDirection, state.side, dest) &&
        !canSpawnOlmFlameWallAt(dest, state.headDirection, state.side) &&
        !hasBurstEruptingOn(sample, dest, readsThrough);
      return valid
        ? { accepted: true }
        : { accepted: false, reason: 'Flame Wall can still spawn there. Stand on row 35 before Auto 1.' };
    },
  };
}

export const FLAME_SKIP_GUIDANCE: Guidance = {
  applies: meleeAttackApplies,
  groundClickAim: (beat) => {
    if (beat.sectionId !== 'flame-skip') return undefined;
    if (beat.offset === 2) return flameSkipAim(beat.sample);
    const step = FLAME_FLOOR_STEPS.find((candidate) => candidate.moveOffset === beat.offset);
    return step === undefined ? undefined : meleeFloorAim(step, beat.sample);
  },
};
