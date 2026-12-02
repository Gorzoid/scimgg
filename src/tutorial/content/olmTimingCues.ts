import { isGreatOlmSnapshot } from '../../core/encounters/snapshot';
import {
  OLM_CYCLE_STEP,
  OLM_EAST_SOLO_TILES,
  type OlmMeleeEntryScenarioId,
  type OlmObservedAction,
} from '../../encounters/greatOlm/constants';
import type { GreatOlmPublicState } from '../../encounters/greatOlm/snapshot';
import { OLM_LEFT_CLAW_ACTOR_ID, OLM_RIGHT_CLAW_ACTOR_ID } from '../../npcs/olm/constants';
import type { Coordinate, SimulationState } from '../../types/simulation';
import type { TutorialTimingCue } from '../types';

const TILES = OLM_EAST_SOLO_TILES;
const MAGE_HAND_TARGET = { kind: 'npc', actorId: OLM_RIGHT_CLAW_ACTOR_ID } as const;
const MELEE_HAND_TARGET = { kind: 'npc', actorId: OLM_LEFT_CLAW_ACTOR_ID } as const;

function getOlmState(state: SimulationState): GreatOlmPublicState | null {
  if (!isGreatOlmSnapshot(state.encounter)) return null;
  return state.encounter.state;
}

function sameTile(a: Readonly<Coordinate>, b: Readonly<Coordinate>): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

function tileTarget(tile: Coordinate) {
  return { kind: 'tile', tile } as const;
}

/**
 * Click tick for an action that must execute on `resolveTick`:
 * in OSRS / scimgg, clicking during tick `resolveTick - 1` queues the action onto `resolveTick`.
 */
function clickTickFor(resolveTick: number): number {
  return Math.max(1, resolveTick - 1);
}

/**
 * Live timing cues for East 3:0 Mage hand (`Pinky -> Mage Mid / Turn -> Mage Back -> Pinky`,
 * plus automatic `Mage Far` splash recovery if Hit #1 splashes and Olm turns `MIDDLE`).
 *
 * Returns at most 3 soonest clicks; the overlay layer also enforces the 3-target cap.
 */
export function getOlmMage30TimingCues(state: SimulationState): readonly TutorialTimingCue[] {
  const olm = getOlmState(state);
  if (!olm || olm.rightClaw.state !== 'active') return [];

  const tick = state.currentTick;
  const nextTurn = tick + olm.headActionTimer;
  const [, py] = state.playerPosition;

  // Splash recovery: Olm turned RIGHT -> MIDDLE while the player is on the north side (y >= 44).
  // Run to Mage Far [37, 50] before nextTurn so Olm turns MIDDLE -> LEFT, then back to Mage Back.
  if (olm.headDirection === 'MIDDLE' && py >= TILES.mageMidTurn[1]) {
    const cues: TutorialTimingCue[] = [];
    if (!sameTile(state.playerPosition, TILES.mageFar)) {
      cues.push({
        id: `mage30-splash-far-${nextTurn}`,
        target: tileTarget(TILES.mageFar),
        dueTick: Math.max(tick, nextTurn - 3),
        leadTicks: 4,
        label: 'Mage Far',
        tone: 'special',
      });
    }
    cues.push(
      {
        id: `mage30-splash-back-${nextTurn}`,
        target: tileTarget(TILES.mageBack),
        dueTick: clickTickFor(nextTurn + 1),
        leadTicks: 4,
        label: 'Mage Back',
        tone: 'move',
      },
      {
        id: `mage30-splash-hit3-${nextTurn + 4}`,
        target: MAGE_HAND_TARGET,
        dueTick: clickTickFor(nextTurn + 4),
        leadTicks: 4,
        label: 'Hit Mage',
        tone: 'attack',
      },
    );
    return cues;
  }

  // Head facing MIDDLE on the south side: stand on Pinky, click Mage Hand on turn tick (drags + Hit #1),
  // then immediately run to Mage Mid / Turn.
  if (olm.headDirection === 'MIDDLE') {
    const cues: TutorialTimingCue[] = [];
    if (!sameTile(state.playerPosition, TILES.pinky)) {
      cues.push({
        id: `mage30-to-pinky-${nextTurn}`,
        target: tileTarget(TILES.pinky),
        dueTick: Math.max(tick, nextTurn - 3),
        leadTicks: 4,
        label: 'Pinky',
        tone: 'move',
      });
    }
    cues.push(
      {
        id: `mage30-hit1-${nextTurn}`,
        target: MAGE_HAND_TARGET,
        dueTick: clickTickFor(nextTurn),
        leadTicks: 4,
        label: 'Hit Mage',
        tone: 'attack',
      },
      {
        id: `mage30-to-mid-${nextTurn + 1}`,
        target: tileTarget(TILES.mageMidTurn),
        dueTick: clickTickFor(nextTurn + 1),
        leadTicks: 4,
        label: 'Mage Mid',
        tone: 'move',
      },
      {
        id: `mage30-hit2-${nextTurn + 4}`,
        target: MAGE_HAND_TARGET,
        dueTick: clickTickFor(nextTurn + 4),
        leadTicks: 4,
        label: 'Hit Mage',
        tone: 'attack',
      },
    );
    return cues;
  }

  // Head facing RIGHT: run to Mage Mid / Turn, click Mage Hand on nextTurn (Hit #2), then run to Mage Back.
  if (olm.headDirection === 'RIGHT') {
    const cues: TutorialTimingCue[] = [];
    if (!sameTile(state.playerPosition, TILES.mageMidTurn)) {
      cues.push({
        id: `mage30-run-mid-${nextTurn}`,
        target: tileTarget(TILES.mageMidTurn),
        dueTick: Math.max(tick, nextTurn - 3),
        leadTicks: 4,
        label: 'Mage Mid',
        tone: 'move',
      });
    }
    cues.push(
      {
        id: `mage30-hit2-${nextTurn}`,
        target: MAGE_HAND_TARGET,
        dueTick: clickTickFor(nextTurn),
        leadTicks: 4,
        label: 'Hit Mage',
        tone: 'attack',
      },
      {
        id: `mage30-run-back-${nextTurn + 1}`,
        target: tileTarget(TILES.mageBack),
        dueTick: clickTickFor(nextTurn + 1),
        leadTicks: 4,
        label: 'Mage Back',
        tone: 'move',
      },
      {
        id: `mage30-hit3-${nextTurn + 4}`,
        target: MAGE_HAND_TARGET,
        dueTick: clickTickFor(nextTurn + 4),
        leadTicks: 4,
        label: 'Hit Mage',
        tone: 'attack',
      },
    );
    return cues;
  }

  // Head facing LEFT: step onto Mage Back, click Mage Hand on nextTurn (Hit #3 -> turns LEFT -> MIDDLE),
  // then run back to Pinky.
  const cues: TutorialTimingCue[] = [];
  if (!sameTile(state.playerPosition, TILES.mageBack)) {
    cues.push({
      id: `mage30-step-back-${nextTurn}`,
      target: tileTarget(TILES.mageBack),
      dueTick: Math.max(tick, nextTurn - 3),
      leadTicks: 4,
      label: 'Mage Back',
      tone: 'move',
    });
  }
  cues.push(
    {
      id: `mage30-hit3-${nextTurn}`,
      target: MAGE_HAND_TARGET,
      dueTick: clickTickFor(nextTurn),
      leadTicks: 4,
      label: 'Hit Mage',
      tone: 'attack',
    },
    {
      id: `mage30-run-pinky-${nextTurn + 1}`,
      target: tileTarget(TILES.pinky),
      dueTick: clickTickFor(nextTurn + 1),
      leadTicks: 4,
      label: 'Pinky',
      tone: 'move',
    },
    {
      id: `mage30-next-hit1-${nextTurn + 4}`,
      target: MAGE_HAND_TARGET,
      dueTick: clickTickFor(nextTurn + 4),
      leadTicks: 4,
      label: 'Hit Mage',
      tone: 'attack',
    },
  );
  return cues;
}

/**
 * Picks a safe tile adjacent to Thumb if a Crystal Burst is armed under the player's feet.
 */
function findBurstDodgeTile(olm: GreatOlmPublicState, playerPos: Readonly<Coordinate>): Coordinate | null {
  const armedUnderPlayer = olm.crystalBursts.some(
    (burst) => !burst.erupted && burst.x === playerPos[0] && burst.y === playerPos[1],
  );
  if (!armedUnderPlayer) return null;
  const candidate: Coordinate = playerPos[1] === TILES.thumb[1] ? [37, 40] : [...TILES.thumb];
  return candidate;
}

export interface Melee41CueOptions {
  /**
   * When true (used in the random-scenario exam), hides directional solution cues during
   * the 2-attack observation phase and shows only a neutral attack beat on Melee Hand.
   */
  readonly examMode?: boolean;
}

/**
 * Live timing cues for East 4:1 Melee hand, handling both the steady 16-tick 4:1 loop
 * and all 4 entry adjustments (`Auto -> Null`, `Auto -> Auto` 3:1 fix, `Auto -> Special`,
 * and `Special -> Auto`).
 */
export function getOlmMelee41TimingCues(
  state: SimulationState,
  options: Melee41CueOptions = {},
): readonly TutorialTimingCue[] {
  const olm = getOlmState(state);
  if (!olm || olm.leftClaw.state !== 'active') return [];

  const tick = state.currentTick;
  const nextAction = tick + olm.headActionTimer;
  const lastAction = nextAction - 4;
  const cues: TutorialTimingCue[] = [];

  // Always cue dodging a Crystal Burst right under the player's feet first.
  const dodgeTile = findBurstDodgeTile(olm, state.playerPosition);
  if (dodgeTile) {
    cues.push({
      id: `melee41-dodge-burst-${tick}`,
      target: tileTarget(dodgeTile),
      dueTick: tick,
      leadTicks: 3,
      label: 'Dodge Crystal',
      tone: 'special',
    });
  }

  // Random-scenario exam mode: do not spoil the adjustment — only cue the basic 1-tick-after-Olm
  // attack cadence on Melee Hand while Olm is facing RIGHT so the player decides when to move.
  if (options.examMode) {
    const nextHitResolve = tick < lastAction + 1 ? lastAction + 1 : nextAction + 1;
    cues.push({
      id: `melee41-exam-hit-${nextHitResolve}`,
      target: MELEE_HAND_TARGET,
      dueTick: clickTickFor(nextHitResolve),
      leadTicks: 4,
      label: 'Hit Melee',
      tone: 'attack',
    });
    return cues;
  }

  // Head facing MIDDLE (just turned off Mage Mid / Turn): drag hit on Thumb (+1 after turn),
  // then run to Pinky (+2 after turn) so nextAction turns MIDDLE -> RIGHT!
  if (olm.headDirection === 'MIDDLE') {
    if (tick < lastAction + 1) {
      cues.push({
        id: `melee41-mid-hit3-${lastAction + 1}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(lastAction + 1),
        leadTicks: 4,
        label: 'Hit Melee',
        tone: 'attack',
      });
    }
    if (!sameTile(state.playerPosition, TILES.pinky)) {
      cues.push({
        id: `melee41-to-pinky-${lastAction + 2}`,
        target: tileTarget(TILES.pinky),
        dueTick: Math.max(tick, clickTickFor(lastAction + 2)),
        leadTicks: 4,
        label: 'Pinky',
        tone: 'move',
      });
    }
    cues.push(
      {
        id: `melee41-pinky-hit4-${nextAction + 1}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(nextAction + 1),
        leadTicks: 4,
        label: 'Hit Melee',
        tone: 'attack',
      },
      {
        id: `melee41-to-thumb-${nextAction + 2}`,
        target: tileTarget(TILES.thumb),
        dueTick: clickTickFor(nextAction + 2),
        leadTicks: 4,
        label: 'Thumb',
        tone: 'move',
      },
    );
    return cues;
  }

  // Head facing RIGHT: determine what the upcoming slot (`olm.cycleStep` + `olm.shiftedAuto`) is!
  // 1) Next slot is AUTO_2: run to Mage Mid / Turn NOW so nextAction turns RIGHT -> MIDDLE (skips AUTO_2)!
  //    EXCEPT during the initial `auto-special` entry where `AUTO_2` is the first observation attack on Thumb.
  const waitingForInitialAutoSpecialRead = olm.activeEntryScenario === 'auto-special' && olm.entryObservationCount < 1;

  if (olm.cycleStep === OLM_CYCLE_STEP.AUTO_2 && !waitingForInitialAutoSpecialRead) {
    if (tick < lastAction + 1) {
      cues.push({
        id: `melee41-hit2-${lastAction + 1}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(lastAction + 1),
        leadTicks: 4,
        label: 'Hit Melee',
        tone: 'attack',
      });
    }
    if (!sameTile(state.playerPosition, TILES.mageMidTurn)) {
      cues.push({
        id: `melee41-to-mid-${lastAction + 2}`,
        target: tileTarget(TILES.mageMidTurn),
        dueTick: Math.max(tick, clickTickFor(lastAction + 2)),
        leadTicks: 4,
        label: 'Mage Mid',
        tone: 'move',
      });
    }
    cues.push(
      {
        id: `melee41-drag-hit3-${nextAction}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(nextAction),
        leadTicks: 4,
        label: 'Attack Claw',
        tone: 'attack',
      },
      {
        id: `melee41-after-drag-pinky-${nextAction + 2}`,
        target: tileTarget(TILES.pinky),
        dueTick: clickTickFor(nextAction + 2),
        leadTicks: 4,
        label: 'Pinky',
        tone: 'move',
      },
    );
    return cues;
  }

  // 2) Next slot is SPECIAL (unshifted):
  //    - During `auto-auto` recovery (`entryObservationCount >= 2` and lastTwoActions = ['auto', 'auto']),
  //      run to Mage Mid NOW to skip SPECIAL, then Pinky, then do a 3:1!
  //    - During `auto-special` initial read (`entryObservationCount === 1`), stay on Thumb to observe the Special!
  if (
    olm.cycleStep === OLM_CYCLE_STEP.SPECIAL &&
    !olm.shiftedAuto &&
    olm.activeEntryScenario === 'auto-auto' &&
    olm.entryObservationCount >= 2
  ) {
    if (tick < lastAction + 1) {
      cues.push({
        id: `melee41-aa-hit-${lastAction + 1}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(lastAction + 1),
        leadTicks: 4,
        label: 'Hit Melee',
        tone: 'attack',
      });
    }
    if (!sameTile(state.playerPosition, TILES.mageMidTurn)) {
      cues.push({
        id: `melee41-aa-mid-${lastAction + 2}`,
        target: tileTarget(TILES.mageMidTurn),
        dueTick: Math.max(tick, clickTickFor(lastAction + 2)),
        leadTicks: 4,
        label: 'Mage Mid (3:1)',
        tone: 'special',
      });
    }
    cues.push(
      {
        id: `melee41-aa-drag-${nextAction}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(nextAction),
        leadTicks: 4,
        label: 'Attack Claw',
        tone: 'attack',
      },
      {
        id: `melee41-aa-pinky-${nextAction + 2}`,
        target: tileTarget(TILES.pinky),
        dueTick: clickTickFor(nextAction + 2),
        leadTicks: 4,
        label: 'Pinky',
        tone: 'move',
      },
    );
    return cues;
  }

  // 3) Next slot is NULL with `shiftedAuto = true` (the 3:1 cycle right after skipping SPECIAL in `auto-auto`!):
  //    Hit #1 on Pinky -> Thumb -> tank shifted Auto -> Hit #2 on Thumb, then IMMEDIATELY run to Mage Mid (3:1)!
  if (olm.cycleStep === OLM_CYCLE_STEP.NULL && olm.shiftedAuto) {
    const onPinky = sameTile(state.playerPosition, TILES.pinky);
    if (onPinky && tick < lastAction + 1) {
      cues.push({
        id: `melee41-31-pinky-hit-${lastAction + 1}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(lastAction + 1),
        leadTicks: 4,
        label: 'Hit Melee',
        tone: 'attack',
      });
    }
    if (!sameTile(state.playerPosition, TILES.thumb)) {
      cues.push({
        id: `melee41-31-to-thumb-${lastAction + 2}`,
        target: tileTarget(TILES.thumb),
        dueTick: Math.max(tick, clickTickFor(lastAction + 2)),
        leadTicks: 4,
        label: 'Thumb',
        tone: 'move',
      });
    }
    cues.push({
      id: `melee41-31-thumb-hit-${nextAction + 1}`,
      target: MELEE_HAND_TARGET,
      dueTick: clickTickFor(nextAction + 1),
      leadTicks: 4,
      label: olm.entryObservationCount >= 2 ? '1 Hit -> Mid!' : 'Hit Melee',
      tone: 'attack',
    });
    if (olm.entryObservationCount >= 2) {
      cues.push({
        id: `melee41-31-early-mid-${nextAction + 2}`,
        target: tileTarget(TILES.mageMidTurn),
        dueTick: clickTickFor(nextAction + 2),
        leadTicks: 4,
        label: 'Mage Mid (3:1)',
        tone: 'special',
      });
    }
    return cues;
  }

  // 4) Next slot is AUTO_1 (either right after Pinky turn or staying on Thumb):
  //    Hit on Pinky -> step to Thumb -> Hit #1 on Thumb after AUTO_1.
  if (olm.cycleStep === OLM_CYCLE_STEP.AUTO_1) {
    if (tick < lastAction + 1) {
      cues.push({
        id: `melee41-hit4-${lastAction + 1}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(lastAction + 1),
        leadTicks: 4,
        label: 'Hit Melee',
        tone: 'attack',
      });
    }
    if (!sameTile(state.playerPosition, TILES.thumb) && !dodgeTile) {
      cues.push({
        id: `melee41-to-thumb-${lastAction + 2}`,
        target: tileTarget(TILES.thumb),
        dueTick: Math.max(tick, clickTickFor(lastAction + 2)),
        leadTicks: 4,
        label: 'Thumb',
        tone: 'move',
      });
    }
    cues.push({
      id: `melee41-hit1-${nextAction + 1}`,
      target: MELEE_HAND_TARGET,
      dueTick: clickTickFor(nextAction + 1),
      leadTicks: 4,
      label: 'Hit Melee',
      tone: 'attack',
    });
    return cues;
  }

  // 5) Next slot is NULL (unshifted) or waiting on Thumb through SPECIAL/AUTO_2 read:
  //    Stay on Thumb and hit 1 tick after Olm's action, preparing to run to Mage Mid after NULL.
  if (!sameTile(state.playerPosition, TILES.thumb) && !dodgeTile) {
    cues.push({
      id: `melee41-stay-thumb-${tick}`,
      target: tileTarget(TILES.thumb),
      dueTick: tick,
      leadTicks: 3,
      label: 'Thumb',
      tone: 'move',
    });
  }
  if (tick < lastAction + 1) {
    cues.push({
      id: `melee41-thumb-hit-now-${lastAction + 1}`,
      target: MELEE_HAND_TARGET,
      dueTick: clickTickFor(lastAction + 1),
      leadTicks: 4,
      label: 'Hit Melee',
      tone: 'attack',
    });
  }
  cues.push({
    id: `melee41-thumb-hit-next-${nextAction + 1}`,
    target: MELEE_HAND_TARGET,
    dueTick: clickTickFor(nextAction + 1),
    leadTicks: 4,
    label: 'Hit Melee',
    tone: 'attack',
  });
  if (olm.cycleStep === OLM_CYCLE_STEP.NULL) {
    cues.push({
      id: `melee41-after-null-mid-${nextAction + 2}`,
      target: tileTarget(TILES.mageMidTurn),
      dueTick: clickTickFor(nextAction + 2),
      leadTicks: 4,
      label: 'Mage Mid',
      tone: 'move',
    });
  }
  return cues;
}

/**
 * Live timing cues for the Flame Skip step inside 4:1:
 * Hit #4 on Pinky -> step south to Flame Skip `[36, 36]` -> click Left Claw on `AUTO_1`
 * (Olm nulls Flame Wall on `[36, 36]` while Band 4 drags you onto `[37, 37]`) -> step up to Thumb!
 */
export function getOlmFlameSkipTimingCues(state: SimulationState): readonly TutorialTimingCue[] {
  const olm = getOlmState(state);
  if (!olm || olm.leftClaw.state !== 'active') return [];

  const tick = state.currentTick;
  const nextAction = tick + olm.headActionTimer;
  const lastAction = nextAction - 4;

  if (olm.headDirection === 'RIGHT' && olm.cycleStep === OLM_CYCLE_STEP.AUTO_1) {
    const cues: TutorialTimingCue[] = [];
    if (tick < lastAction + 1 && sameTile(state.playerPosition, TILES.pinky)) {
      cues.push({
        id: `flameskip-pinky-hit-${lastAction + 1}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(lastAction + 1),
        leadTicks: 4,
        label: 'Hit Melee',
        tone: 'attack',
      });
    }
    if (!sameTile(state.playerPosition, TILES.flameSkip)) {
      cues.push({
        id: `flameskip-step-tile-${lastAction + 2}`,
        target: tileTarget(TILES.flameSkip),
        dueTick: Math.max(tick, clickTickFor(lastAction + 2)),
        leadTicks: 4,
        label: 'Flame Skip',
        tone: 'special',
      });
    }
    cues.push(
      {
        id: `flameskip-attack-drag-${nextAction}`,
        target: MELEE_HAND_TARGET,
        dueTick: clickTickFor(nextAction),
        leadTicks: 4,
        label: 'Attack Claw',
        tone: 'attack',
      },
      {
        id: `flameskip-to-thumb-${nextAction + 2}`,
        target: tileTarget(TILES.thumb),
        dueTick: clickTickFor(nextAction + 2),
        leadTicks: 4,
        label: 'Thumb',
        tone: 'move',
      },
    );
    return cues;
  }

  return getOlmMelee41TimingCues(state);
}

function formatObservedAction(action: OlmObservedAction): string {
  switch (action) {
    case 'auto':
      return 'Auto';
    case 'null':
      return 'Null';
    case 'special':
      return 'Special';
    case 'auto_and_special':
      return 'Special';
    case 'flame_skip':
      return 'Flame Nulled';
  }
}

const ENTRY_REACTION_SUMMARY: Record<OlmMeleeEntryScenarioId, string> = {
  'auto-null': 'Already in 4:1 — run Mage Mid',
  'auto-auto': 'Skip Special, then do a 3:1 (1 hit on Thumb)',
  'auto-special': 'Stay on Thumb 2 more actions until Null',
  'special-auto': 'Stay on Thumb 1 more action until Null',
};

/**
 * Live status hint displayed inside the tutorial beam during 4:1 entry drills and the random exam.
 */
export function getOlmMeleeEntryStatusHint(
  state: SimulationState,
  options: { readonly revealReaction: boolean },
): string | null {
  const olm = getOlmState(state);
  if (!olm) return null;

  if (olm.activeEntryScenario === null) return null;

  if (olm.entryObservationCount === 0) {
    return "Watch Olm's next 2 attacks (0/2)";
  }
  if (olm.entryObservationCount === 1) {
    const first = olm.lastTwoActions[0];
    return first ? `Attack 1/2: ${formatObservedAction(first)} — watch one more` : "Watch Olm's next 2 attacks (1/2)";
  }

  const pair = olm.lastTwoActions.slice(-2).map(formatObservedAction).join(' → ');
  if (options.revealReaction) {
    return `Last 2: ${pair} · ${ENTRY_REACTION_SUMMARY[olm.activeEntryScenario]}`;
  }
  return `Last 2: ${pair} · Enter 4:1!`;
}
