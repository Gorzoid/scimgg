import type { GameEvent } from '../../core/events/types';
import { OLM_EAST_SOLO_TILES, OLM_HEAD_ACTION_EVENT } from '../../encounters/greatOlm/constants';
import { OLM_RIGHT_CLAW_ACTOR_ID } from '../../npcs/olm/constants';
import { type MechanicsConfig, PrayerType } from '../../types/simulation';
import type { DemoScriptedAction, Tutorial } from '../types';
import { getOlmMage30TimingCues } from './olmTimingCues';

const OLM_KIND = 'great_olm';
const TILES = OLM_EAST_SOLO_TILES;
export const OLM_STANDARD_EAST_PRESET_ID = 'great_olm_standard_east';

export const OLM_MAGE_3_0_MECHANICS: Partial<MechanicsConfig> = {
  olmSide: 'east',
  olmStartPhase: '1',
  olmElement: 'crystal',
  olmMageHandDead: false,
  olmAttacks: true,
  olmSpecials: true,
  infiniteHealth: true,
  infinitePrayer: true,
};

/**
 * Matches an `olm_head_action` event that completed a clean 3:0 Mage hand rotation
 * (`MIDDLE -> RIGHT -> LEFT -> MIDDLE` with >= 2 magic attacks and 0 Olm attacks).
 */
export function isCompletedOlmMage30Cycle(event: GameEvent): boolean {
  if (event.type !== OLM_HEAD_ACTION_EVENT) return false;
  return (event as { completedMage30Cycle?: boolean }).completedMage30Cycle === true;
}

/**
 * Matches any damaging hit on the player, resetting the 3-clean-cycle streak.
 */
export function isPlayerDamagedInOlmDrill(event: GameEvent): boolean {
  if (event.type !== 'hit_applied') return false;
  const hit = event as { targetId?: string; damage?: number };
  return hit.targetId === 'player' && typeof hit.damage === 'number' && hit.damage > 0;
}

/**
 * Builds scripted 12-tick 3:0 Mage hand demo actions starting from `fastForwardToTick: 1`
 * (where `headActionTimer === 4`, so Olm turns on ticks `5, 9, 13, 17, 21, 25, ...`).
 *
 * Remember `TutorialDirector.runDemo` applies `tickOffset = N` at the end of tick `2 + N`,
 * so it executes on tick `3 + N` (`tickOffset = resolveTick - 3`).
 */
function buildMage30DemoActions(loops: number): DemoScriptedAction[] {
  const actions: DemoScriptedAction[] = [
    {
      tickOffset: 0,
      action: { type: 'protectionPrayer', prayer: PrayerType.ProtectMagic },
    },
    {
      tickOffset: 0,
      action: { type: 'offensivePrayer', prayer: PrayerType.Augury },
    },
  ];

  for (let loop = 0; loop < loops; loop++) {
    const baseTick = 5 + loop * 12; // 5, 17, 29...
    // Resolve tick `baseTick` (5): Click Attack Mage Hand from Pinky -> turns MIDDLE -> RIGHT, drags to [37, 40] + Hit #1.
    actions.push({
      tickOffset: baseTick - 3,
      action: { type: 'attackTarget', targetId: OLM_RIGHT_CLAW_ACTOR_ID },
      annotation: 'Hit #1 from Pinky (drag)',
    });
    // Resolve tick `baseTick + 1` (6): Immediately run to Mage Mid / Turn [37, 45].
    actions.push({
      tickOffset: baseTick + 1 - 3,
      action: { type: 'attackTarget', targetId: null },
      clickTarget: [...TILES.mageMidTurn],
      annotation: 'Run to Mage Mid',
    });
    // Resolve tick `baseTick + 4` (9): Click Attack Mage Hand on Mage Mid -> Hit #2, turns RIGHT -> LEFT.
    actions.push({
      tickOffset: baseTick + 4 - 3,
      action: { type: 'attackTarget', targetId: OLM_RIGHT_CLAW_ACTOR_ID },
      annotation: 'Hit #2 on Mage Mid',
    });
    // Resolve tick `baseTick + 5` (10): Run to Mage Back [37, 43].
    actions.push({
      tickOffset: baseTick + 5 - 3,
      action: { type: 'attackTarget', targetId: null },
      clickTarget: [...TILES.mageBack],
      annotation: 'Run to Mage Back',
    });
    // Resolve tick `baseTick + 8` (13): Click Attack Mage Hand on Mage Back -> Hit #3, turns LEFT -> MIDDLE.
    actions.push({
      tickOffset: baseTick + 8 - 3,
      action: { type: 'attackTarget', targetId: OLM_RIGHT_CLAW_ACTOR_ID },
      annotation: 'Hit #3 on Mage Back',
    });
    // Resolve tick `baseTick + 9` (14): Run back to Pinky [37, 38] in time for the next turn.
    actions.push({
      tickOffset: baseTick + 9 - 3,
      action: { type: 'attackTarget', targetId: null },
      clickTarget: [...TILES.pinky],
      annotation: 'Run to Pinky',
    });
  }

  return actions;
}

export const OLM_MAGE_3_0_DEMO_ACTIONS: readonly DemoScriptedAction[] = buildMage30DemoActions(2);
export const OLM_MAGE_3_0_DEMO_STOP_OFFSET = 28;

const MAGE_3_0_DEMO_SETUP = [
  { type: 'reset' },
  { type: 'set-mechanics', mechanics: OLM_MAGE_3_0_MECHANICS },
  { type: 'activate-tile-preset', presetId: OLM_STANDARD_EAST_PRESET_ID },
  { type: 'inject-action', action: { type: 'attackStyleChange', index: 0 } },
  { type: 'encounter-command', commandId: 'olm-setup-mage-3-0-demo' },
  { type: 'fast-forward-ticks', toTick: 1 },
] as const;

const MAGE_3_0_SETUP = [
  { type: 'reset' },
  { type: 'set-mechanics', mechanics: OLM_MAGE_3_0_MECHANICS },
  { type: 'activate-tile-preset', presetId: OLM_STANDARD_EAST_PRESET_ID },
  { type: 'inject-action', action: { type: 'attackStyleChange', index: 0 } },
  { type: 'encounter-command', commandId: 'olm-setup-mage-3-0' },
  { type: 'fast-forward-ticks', toTick: 1 },
] as const;

export const olmMage30Tutorial: Tutorial = {
  id: 'olm-mage-3-0',
  title: '3:0 Mage Hand',
  description: 'Turn Great Olm side-to-side on a 12-tick loop to deal 3 magic hits per cycle while taking zero damage.',
  slug: 'mage-3-0',
  surface: 'encounter',
  difficulty: 'intermediate',
  estimatedDurationMin: 5,
  encounterContext: {
    kind: OLM_KIND,
    autoEnter: true,
    equipmentPresetKey: 'max_sang_tbow',
  },
  steps: [
    {
      kind: 'info',
      title: '3:0 Mage Hand',
      body:
        'Great Olm acts every <b>4 ticks</b>. If you stand outside the direction Olm is facing on that tick, ' +
        'Olm turns toward you instead of attacking.<br><br>' +
        'In <b>3:0 Mage Hand</b>, you land <b>3 casts every 12 ticks</b> while turning Olm on every single beat — ' +
        'taking <b>zero damage</b>.<br><br>' +
        'Switch between <b>Ticks</b> (countdown numbers) and <b>Circles</b> (shrinking approach rings) in the top bar ' +
        'at any time. At most 3 targets highlight at once to keep the floor readable.',
      highlight: { type: 'npc', actorId: OLM_RIGHT_CLAW_ACTOR_ID },
      setup: [...MAGE_3_0_SETUP],
      continueLabel: 'See the tiles',
    },
    {
      kind: 'info',
      title: 'The 3:0 route',
      body:
        'Using a 4-tick staff on <b>Accurate</b> (range 7), repeat three beats:<br>' +
        '• <b>Pinky</b>: click the Mage Hand on the turn tick to drag 2 tiles inward + Hit #1, then immediately run to <b>Mage Mid</b>.<br>' +
        '• <b>Mage Mid / Turn</b>: click the Mage Hand on the next beat (Hit #2), then run to <b>Mage Back</b>.<br>' +
        '• <b>Mage Back</b>: click the Mage Hand on the next beat (Hit #3), then immediately run back to <b>Pinky</b>.<br><br>' +
        'If Hit #1 splashes, Olm turns <b>Middle</b> instead of Left — run north to <b>Mage Far</b> to pull the head Left, then resume on <b>Mage Back</b>.',
      highlight: { type: 'tiles', tiles: [[...TILES.pinky], [...TILES.mageMidTurn], [...TILES.mageBack]] },
      setup: [...MAGE_3_0_SETUP],
      continueLabel: 'Watch demo',
    },
    {
      kind: 'demo',
      title: 'Watch: 3:0 Mage Hand',
      body: 'Follow the highlighted tile and hand cues. Toggle Ticks or Circles in the top bar to compare timing displays.',
      resetBefore: false,
      setup: [...MAGE_3_0_DEMO_SETUP],
      scriptedActions: [...OLM_MAGE_3_0_DEMO_ACTIONS],
      stopAtTickOffset: OLM_MAGE_3_0_DEMO_STOP_OFFSET,
      timingCueProvider: getOlmMage30TimingCues,
    },
    {
      kind: 'checkpoint',
      title: 'Your turn: 3 clean cycles',
      body:
        'Complete <b>3 full 3:0 cycles</b> without taking damage. Taking damage resets your streak to zero.<br><br>' +
        'Click each highlighted target as its countdown hits <b>0</b> or its outer circle meets the inner ring.',
      seed: {
        encounterKind: OLM_KIND,
        mechanics: OLM_MAGE_3_0_MECHANICS,
        activatePresetId: OLM_STANDARD_EAST_PRESET_ID,
        encounterCommandIds: ['olm-setup-mage-3-0'],
        fastForwardToTick: 1,
      },
      continueLabel: 'Start practice',
      autoAdvance: false,
    },
    {
      kind: 'wait-for-event',
      title: '3 clean 3:0 cycles',
      body: 'Follow the cues from Pinky -> Mage Mid -> Mage Back -> Pinky. Taking damage resets progress.',
      eventName: OLM_HEAD_ACTION_EVENT,
      matcher: isCompletedOlmMage30Cycle,
      count: 3,
      failEventName: 'hit_applied',
      failMatcher: isPlayerDamagedInOlmDrill,
      failResetsProgress: true,
      successMessage: 'Three clean 3:0 cycles with zero damage.',
      setup: [
        { type: 'inject-action', action: { type: 'attackStyleChange', index: 0 } },
        { type: 'inject-action', action: { type: 'protectionPrayer', prayer: PrayerType.ProtectMagic } },
      ],
      timingCueProvider: getOlmMage30TimingCues,
    },
    {
      kind: 'info',
      title: '3:0 Mage Hand complete',
      body:
        'You completed 3 clean 3:0 cycles without taking damage.<br><br>' +
        'Next up is <b>4:1 Melee Hand & Flame Skip</b>: keeping Olm out of specials, nulling Flame Wall, and reading Olm’s last 2 attacks to enter cycle.',
      continueLabel: 'Done',
    },
  ],
};
