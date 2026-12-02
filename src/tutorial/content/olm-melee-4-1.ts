import type { GameEvent } from '../../core/events/types';
import { OLM_EAST_SOLO_TILES, OLM_HEAD_ACTION_EVENT } from '../../encounters/greatOlm/constants';
import { OLM_LEFT_CLAW_ACTOR_ID } from '../../npcs/olm/constants';
import { type Coordinate, type MechanicsConfig, PrayerType } from '../../types/simulation';
import type { TutorialEncounterCommandId } from '../encounterCommands';
import type { DemoScriptedAction, EncounterControlAction, Tutorial } from '../types';
import { OLM_STANDARD_EAST_PRESET_ID } from './olm-mage-3-0';
import { getOlmFlameSkipTimingCues, getOlmMelee41TimingCues, getOlmMeleeEntryStatusHint } from './olmTimingCues';

const OLM_KIND = 'great_olm';
const TILES = OLM_EAST_SOLO_TILES;
const BURST_DODGE_TILE: Coordinate = [37, 40];

export const OLM_MELEE_4_1_MECHANICS: Partial<MechanicsConfig> = {
  olmSide: 'east',
  olmStartPhase: '1',
  olmElement: 'crystal',
  olmMageHandDead: true,
  olmAttacks: true,
  olmSpecials: true,
  infiniteHealth: true,
  infinitePrayer: true,
};

export const OLM_FLAME_SKIP_MECHANICS: Partial<MechanicsConfig> = {
  olmSide: 'east',
  olmStartPhase: '1',
  olmElement: 'flame',
  olmMageHandDead: true,
  olmAttacks: true,
  olmSpecials: true,
  infiniteHealth: true,
  infinitePrayer: true,
};

/**
 * Matches an `olm_head_action` event where Olm completed a synced 4:1 loop
 * (`RIGHT -> MIDDLE` skipping `AUTO_2`, then `MIDDLE -> RIGHT` skipping `SPECIAL`).
 */
export function isCompletedOlmMelee41Cycle(event: GameEvent): boolean {
  if (event.type !== OLM_HEAD_ACTION_EVENT) return false;
  return (event as { completedMelee41Cycle?: boolean }).completedMelee41Cycle === true;
}

/** Matches an `olm_head_action` event where Flame Wall was nulled via Flame Skip (`y <= 36`). */
export function isOlmFlameWallSkipped(event: GameEvent): boolean {
  if (event.type !== OLM_HEAD_ACTION_EVENT) return false;
  return (event as { outcome?: string }).outcome === 'flame_skip';
}

/** Matches any Left Claw special firing during a steady 4:1 drill (resets streak). */
export function isOlmClawSpecialFired(event: GameEvent): boolean {
  if (event.type !== OLM_HEAD_ACTION_EVENT) return false;
  const outcome = (event as { outcome?: string }).outcome;
  return outcome === 'special' || outcome === 'auto_and_special';
}

function buildMeleeSetup(
  commandId: TutorialEncounterCommandId,
  mechanics: Partial<MechanicsConfig> = OLM_MELEE_4_1_MECHANICS,
  postFastForwardActions: readonly EncounterControlAction[] = [],
): EncounterControlAction[] {
  return [
    { type: 'reset' },
    { type: 'set-mechanics', mechanics },
    { type: 'activate-tile-preset', presetId: OLM_STANDARD_EAST_PRESET_ID },
    { type: 'encounter-command', commandId },
    { type: 'fast-forward-ticks', toTick: 1 },
    { type: 'inject-action', action: { type: 'protectionPrayer', prayer: PrayerType.ProtectMagic } },
    { type: 'inject-action', action: { type: 'offensivePrayer', prayer: PrayerType.Piety } },
    ...postFastForwardActions,
  ];
}

function attackMelee(resolveTick: number, annotation?: string): DemoScriptedAction {
  return {
    tickOffset: resolveTick - 3,
    action: { type: 'attackTarget', targetId: OLM_LEFT_CLAW_ACTOR_ID },
    ...(annotation ? { annotation } : {}),
  };
}

function runTo(resolveTick: number, tile: Coordinate, annotation?: string): DemoScriptedAction {
  return {
    tickOffset: resolveTick - 3,
    action: { type: 'attackTarget', targetId: null },
    clickTarget: [...tile],
    ...(annotation ? { annotation } : {}),
  };
}

/**
 * 2-loop 4:1 Melee hand demo starting on Pinky (`fastForwardToTick: 1`, `headActionTimer === 4`,
 * Hit #4 injected in setup for tick 2). Olm acts on `5, 9, 13, 17, 21, 25, 29, 33`.
 */
function buildMelee41LoopDemoActions(loops: number): DemoScriptedAction[] {
  const actions: DemoScriptedAction[] = [];
  for (let loop = 0; loop < loops; loop++) {
    const base = loop * 16; // loop 0: hits on 2, 6, 10, 14; Olm on 5 (AUTO_1), 9 (NULL), 13 (AUTO_2), 17 (SPECIAL)
    if (loop > 0) {
      actions.push(attackMelee(base + 2, 'Hit #4 on Pinky'));
    }
    actions.push(
      runTo(base + 3, TILES.thumb, 'Run to Thumb'),
      attackMelee(base + 6, 'Hit #1 on Thumb'),
      attackMelee(base + 10, 'Hit #2 on Thumb'),
      runTo(base + 11, TILES.mageMidTurn, 'Run to Mage Mid'),
      attackMelee(base + 13, 'Turn RIGHT -> MIDDLE + drag'),
      runTo(base + 15, TILES.pinky, 'Run to Pinky (skip Special)'),
    );
  }
  return actions;
}

export const OLM_MELEE_4_1_LOOP_DEMO_ACTIONS: readonly DemoScriptedAction[] = buildMelee41LoopDemoActions(2);
export const OLM_MELEE_4_1_LOOP_DEMO_STOP_OFFSET = 34;

/**
 * Flame Skip demo: Hit #4 on Pinky (tick 2 via setup) -> run south to Flame Skip `[36, 36]` (tick 3)
 * -> click Left Claw on `AUTO_1` (tick 5: Band 3 nulls Flame Wall on `[36, 36]`, Band 4 drags to `[37, 37]`!)
 * -> Hit #1 on tick 6 -> step up to Thumb -> finish 4:1 loop cleanly with 0 lost ticks.
 */
export const OLM_FLAME_SKIP_DEMO_ACTIONS: readonly DemoScriptedAction[] = [
  runTo(3, TILES.flameSkip, 'Step onto Flame Skip [36, 36]'),
  attackMelee(5, 'Flame Wall nulled + drag to [37, 37]'),
  runTo(7, TILES.thumb, 'Run up to Thumb'),
  attackMelee(10, 'Hit #2 on Thumb'),
  runTo(11, TILES.mageMidTurn, 'Run to Mage Mid'),
  attackMelee(13, 'Turn RIGHT -> MIDDLE + drag'),
  runTo(15, TILES.pinky, 'Run to Pinky'),
];
export const OLM_FLAME_SKIP_DEMO_STOP_OFFSET = 18;

/**
 * Scenario 1 (`Auto -> Null`): Olm fires `AUTO_1` (tick 5) then `NULL` (tick 9).
 * Already synced in 4:1 — hit on Thumb (6, 10) and run straight to Mage Mid (11) -> Pinky (15)!
 */
export const OLM_ENTRY_AUTO_NULL_DEMO_ACTIONS: readonly DemoScriptedAction[] = [
  attackMelee(6, 'Hit #1 after Auto'),
  attackMelee(10, 'Hit #2 after Null -> in 4:1!'),
  runTo(11, TILES.mageMidTurn, 'Run to Mage Mid'),
  attackMelee(13, 'Skip AUTO_2 + drag'),
  runTo(15, TILES.pinky, 'Run to Pinky (skip Special)'),
];
export const OLM_ENTRY_AUTO_NULL_DEMO_STOP_OFFSET = 18;

/**
 * Scenario 2 (`Auto -> Auto`): Olm fires shifted `NULL` Auto (tick 5) then `AUTO_2` Auto (tick 9).
 * Finish the turn (`Mage Mid` on 11 -> `Pinky` on 15 to skip `SPECIAL`), then do ONE 3:1
 * (1 hit on Thumb at tick 22 -> immediately run `Mage Mid` on tick 23 -> `Pinky` on tick 27 -> locked in 4:1!).
 */
export const OLM_ENTRY_AUTO_AUTO_DEMO_ACTIONS: readonly DemoScriptedAction[] = [
  attackMelee(6, 'Hit #1 after Auto #1'),
  attackMelee(10, 'Hit #2 after Auto #2 (Double Auto!)'),
  runTo(11, TILES.mageMidTurn, 'Skip Special on Mage Mid'),
  attackMelee(13, 'Turn RIGHT -> MIDDLE + drag'),
  runTo(15, TILES.pinky, 'Run to Pinky'),
  attackMelee(18, '3:1 Hit #1 on Pinky'),
  runTo(19, TILES.thumb, 'Run to Thumb'),
  attackMelee(22, '3:1 — ONLY 1 hit on Thumb!'),
  runTo(23, TILES.mageMidTurn, 'Immediately run Mage Mid'),
  attackMelee(25, 'Skip AUTO_2 + drag'),
  runTo(27, TILES.pinky, 'Run to Pinky -> locked in 4:1!'),
];
export const OLM_ENTRY_AUTO_AUTO_DEMO_STOP_OFFSET = 30;

/**
 * Scenario 3 (`Auto -> Special`): Olm fires `AUTO_2` (tick 5) then Crystal Burst `SPECIAL` (tick 9).
 * Dodge the burst onto `[37, 40]` (tick 11), stay on the melee side through `AUTO_1` (13) and `NULL` (17),
 * then leave for `Mage Mid` (19) -> `Pinky` (23) -> locked in 4:1!
 */
export const OLM_ENTRY_AUTO_SPECIAL_DEMO_ACTIONS: readonly DemoScriptedAction[] = [
  attackMelee(6, 'Hit after Auto'),
  attackMelee(10, 'Hit after Crystal Burst spawns'),
  runTo(11, BURST_DODGE_TILE, 'Step 1 tile off crystal'),
  attackMelee(14, 'Stay melee through Auto'),
  runTo(15, TILES.thumb, 'Return to Thumb'),
  attackMelee(18, 'Hit after Null -> leave now!'),
  runTo(19, TILES.mageMidTurn, 'Run to Mage Mid'),
  attackMelee(21, 'Skip AUTO_2 + drag'),
  runTo(23, TILES.pinky, 'Run to Pinky -> locked in 4:1!'),
];
export const OLM_ENTRY_AUTO_SPECIAL_DEMO_STOP_OFFSET = 26;

/**
 * Scenario 4 (`Special -> Auto`): Olm fires shifted `SPECIAL` (Auto + Crystal Burst on tick 5), then `AUTO_1` (tick 9).
 * Dodge the burst onto `[37, 40]` (tick 7), stay on Thumb for 1 more action (`NULL` on tick 13),
 * then leave for `Mage Mid` (15) -> `Pinky` (19) -> locked in 4:1!
 */
export const OLM_ENTRY_SPECIAL_AUTO_DEMO_ACTIONS: readonly DemoScriptedAction[] = [
  attackMelee(6, 'Hit after Special + Auto'),
  runTo(7, BURST_DODGE_TILE, 'Step 1 tile off crystal'),
  attackMelee(10, 'Hit after Auto'),
  runTo(11, TILES.thumb, 'Return to Thumb'),
  attackMelee(14, 'Hit after Null -> leave now!'),
  runTo(15, TILES.mageMidTurn, 'Run to Mage Mid'),
  attackMelee(17, 'Skip AUTO_2 + drag'),
  runTo(19, TILES.pinky, 'Run to Pinky -> locked in 4:1!'),
];
export const OLM_ENTRY_SPECIAL_AUTO_DEMO_STOP_OFFSET = 22;

const GUIDED_ENTRY_STATUS_HINT = (state: Parameters<typeof getOlmMeleeEntryStatusHint>[0]) =>
  getOlmMeleeEntryStatusHint(state, { revealReaction: true });

const EXAM_ENTRY_STATUS_HINT = (state: Parameters<typeof getOlmMeleeEntryStatusHint>[0]) =>
  getOlmMeleeEntryStatusHint(state, { revealReaction: false });

const EXAM_MELEE_TIMING_CUES = (state: Parameters<typeof getOlmMelee41TimingCues>[0]) =>
  getOlmMelee41TimingCues(state, { examMode: true });

const MELEE_PRACTICE_PRAYER_SETUP: readonly EncounterControlAction[] = [
  { type: 'inject-action', action: { type: 'protectionPrayer', prayer: PrayerType.ProtectMagic } },
  { type: 'inject-action', action: { type: 'offensivePrayer', prayer: PrayerType.Piety } },
];

export const olmMelee41Tutorial: Tutorial = {
  id: 'olm-melee-4-1',
  title: '4:1 Melee Hand & Flame Skip',
  description:
    'Lock Olm into the 16-tick 4:1 melee loop, null Flame Wall with Flame Skip, and enter 4:1 by reading Olm’s last 2 attacks.',
  slug: 'melee-4-1',
  surface: 'encounter',
  difficulty: 'advanced',
  estimatedDurationMin: 10,
  prerequisites: ['olm-mage-3-0'],
  encounterContext: {
    kind: OLM_KIND,
    autoEnter: true,
    equipmentPresetKey: 'melee_dhl',
  },
  steps: [
    // ── Part 1: The 4:1 Melee Cycle ─────────────────────────────────────────
    {
      kind: 'info',
      title: '4:1 Melee Hand',
      body:
        'Olm’s 16-tick cycle always repeats four 4-tick slots:<br>' +
        '<b>Auto 1 → Null (nothing) → Auto 2 → Special</b>.<br><br>' +
        'In <b>4:1 Melee Hand</b>, you land <b>4 melee hits</b> per cycle while tanking only <b>Auto 1</b>, ' +
        'skipping <b>Auto 2</b> on <b>Mage Mid / Turn</b>, and skipping <b>Special</b> on <b>Pinky</b>.<br><br>' +
        'Use the <b>Ticks / Circles</b> switch in the top bar any time to try both timing cue styles (at most 3 targets shown at once).',
      highlight: { type: 'npc', actorId: OLM_LEFT_CLAW_ACTOR_ID },
      setup: buildMeleeSetup('olm-setup-melee-4-1-synced'),
      continueLabel: 'Watch 4:1 demo',
    },
    {
      kind: 'demo',
      title: 'Watch: 4:1 Melee Cycle',
      body: 'Hit on Pinky -> run Thumb for Auto 1 + Null -> run Mage Mid to skip Auto 2 -> drag back -> run Pinky to skip Special.',
      resetBefore: false,
      setup: buildMeleeSetup('olm-setup-melee-4-1-synced', OLM_MELEE_4_1_MECHANICS, [
        { type: 'inject-action', action: { type: 'attackTarget', targetId: OLM_LEFT_CLAW_ACTOR_ID } },
      ]),
      scriptedActions: [...OLM_MELEE_4_1_LOOP_DEMO_ACTIONS],
      stopAtTickOffset: OLM_MELEE_4_1_LOOP_DEMO_STOP_OFFSET,
      timingCueProvider: getOlmMelee41TimingCues,
    },
    {
      kind: 'checkpoint',
      title: 'Practice: Run 2 clean 4:1 cycles',
      body:
        'You start synced on <b>Pinky</b>. Hit 1 tick after each Olm beat, run to <b>Mage Mid</b> right after <b>Null</b>, ' +
        'drag back to <b>Thumb</b>, and finish on <b>Pinky</b> to skip the Special.<br><br>' +
        'Complete <b>2 clean 4:1 cycles</b> (triggering a claw special resets progress).',
      seed: {
        encounterKind: OLM_KIND,
        mechanics: OLM_MELEE_4_1_MECHANICS,
        activatePresetId: OLM_STANDARD_EAST_PRESET_ID,
        encounterCommandIds: ['olm-setup-melee-4-1-synced'],
        fastForwardToTick: 1,
      },
      continueLabel: 'Start 4:1',
      autoAdvance: false,
    },
    {
      kind: 'wait-for-event',
      title: '2 clean 4:1 cycles',
      body: 'Skip Auto 2 on Mage Mid and skip Special on Pinky twice in a row.',
      eventName: OLM_HEAD_ACTION_EVENT,
      matcher: isCompletedOlmMelee41Cycle,
      count: 2,
      failEventName: OLM_HEAD_ACTION_EVENT,
      failMatcher: isOlmClawSpecialFired,
      failResetsProgress: true,
      successMessage: 'Two clean 4:1 cycles with zero specials.',
      setup: [...MELEE_PRACTICE_PRAYER_SETUP],
      timingCueProvider: getOlmMelee41TimingCues,
    },

    // ── Part 2: Flame Skip ──────────────────────────────────────────────────
    {
      kind: 'info',
      title: 'How Flame Skip works',
      body:
        'During Flame phase (and Phase 3), Olm can replace <b>Auto 1</b> with <b>Flame Wall</b>, trapping you between two rows of fire.<br><br>' +
        'Flame Wall needs two open rows of north/south clearance (<b>y = 37..50</b>). ' +
        'If you stand on the southern Flame Skip tile <b>[36, 36]</b> (row <b>y = 36</b>) on Olm’s <b>Auto 1</b> tick, ' +
        'Flame Wall <b>fails completely (nulled)</b> — no walls, no projectiles, no auto fallback, and no catch-up.<br><br>' +
        'Click the Melee Hand on that Auto 1 tick to drag back into melee range with <b>zero lost ticks</b>.',
      highlight: { type: 'tile', tile: [...TILES.flameSkip] },
      setup: buildMeleeSetup('olm-setup-flame-skip', OLM_FLAME_SKIP_MECHANICS),
      continueLabel: 'Watch Flame Skip',
    },
    {
      kind: 'demo',
      title: 'Watch: Flame Wall nulled',
      body: 'Step from Pinky to [36, 36] before Auto 1 — Olm plays the attack animation, nulls Flame Wall, and you drag right back into 4:1.',
      resetBefore: false,
      setup: buildMeleeSetup('olm-setup-flame-skip', OLM_FLAME_SKIP_MECHANICS, [
        { type: 'inject-action', action: { type: 'attackTarget', targetId: OLM_LEFT_CLAW_ACTOR_ID } },
      ]),
      scriptedActions: [...OLM_FLAME_SKIP_DEMO_ACTIONS],
      stopAtTickOffset: OLM_FLAME_SKIP_DEMO_STOP_OFFSET,
      timingCueProvider: getOlmFlameSkipTimingCues,
    },
    {
      kind: 'checkpoint',
      title: 'Try a Flame Skip',
      body:
        'Olm’s next <b>Auto 1</b> is guaranteed to roll <b>Flame Wall</b>.<br><br>' +
        'Step from <b>Pinky</b> onto the highlighted Flame Skip tile <b>[36, 36]</b> before Auto 1 lands to null the wall.',
      seed: {
        encounterKind: OLM_KIND,
        mechanics: OLM_FLAME_SKIP_MECHANICS,
        activatePresetId: OLM_STANDARD_EAST_PRESET_ID,
        encounterCommandIds: ['olm-setup-flame-skip'],
        fastForwardToTick: 1,
      },
      continueLabel: 'Null Flame Wall',
      autoAdvance: false,
    },
    {
      kind: 'wait-for-event',
      title: 'Null Flame Wall on [36, 36]',
      body: 'Stand on [36, 36] (y <= 36) when Olm fires Auto 1 so Flame Wall gets nulled.',
      eventName: OLM_HEAD_ACTION_EVENT,
      matcher: isOlmFlameWallSkipped,
      count: 1,
      successMessage: 'Flame Wall nulled cleanly!',
      setup: [...MELEE_PRACTICE_PRAYER_SETUP],
      timingCueProvider: getOlmFlameSkipTimingCues,
    },

    // ── Part 3: Entering 4:1 by Reacting to Olm's Last 2 Attacks ────────────
    {
      kind: 'info',
      title: 'Entering 4:1 from Olm’s last 2 attacks',
      body:
        'To enter 4:1 from any cycle offset, stand on <b>Thumb</b> (Olm facing Right), hit 1 tick after each Olm beat, ' +
        'and read Olm’s <b>last 2 actions</b>:<br><br>' +
        '• <b>Auto → Null</b>: already in 4:1! Run to <b>Mage Mid</b> right after Null.<br>' +
        '• <b>Auto → Auto</b>: next is Special. Finish the turn (<b>Mage Mid → Pinky</b>), then do a <b>3:1</b> (only <b>1 hit on Thumb</b>) to snap into 4:1.<br>' +
        '• <b>Auto → Special</b>: stay on Thumb for <b>2 more actions</b> (Auto, then Null), then run <b>Mage Mid</b>.<br>' +
        '• <b>Special → Auto</b>: stay on Thumb for <b>1 more action</b> (Null), then run <b>Mage Mid</b>.<br><br>' +
        'Rule of thumb: <b>always leave Thumb right after Null</b> (except Auto → Auto, which uses a 3:1 to skip the Special first).',
      highlight: { type: 'tile', tile: [...TILES.thumb] },
      setup: buildMeleeSetup('olm-setup-melee-4-1-auto-null'),
      continueLabel: 'Scenario 1: Auto -> Null',
    },

    // Scenario 1: Auto -> Null
    {
      kind: 'demo',
      title: 'Watch: Auto → Null (already in 4:1)',
      body: 'Olm fires Auto then Null — leave Thumb right after Null for Mage Mid -> Pinky.',
      resetBefore: false,
      setup: buildMeleeSetup('olm-setup-melee-4-1-auto-null'),
      scriptedActions: [...OLM_ENTRY_AUTO_NULL_DEMO_ACTIONS],
      stopAtTickOffset: OLM_ENTRY_AUTO_NULL_DEMO_STOP_OFFSET,
      timingCueProvider: getOlmMelee41TimingCues,
      statusHintProvider: GUIDED_ENTRY_STATUS_HINT,
    },
    {
      kind: 'checkpoint',
      title: 'Drill 1: Auto → Null',
      body: 'Watch Olm do <b>Auto → Null</b> on Thumb, then run <b>Mage Mid → Pinky</b> to lock in 4:1.',
      seed: {
        encounterKind: OLM_KIND,
        mechanics: OLM_MELEE_4_1_MECHANICS,
        activatePresetId: OLM_STANDARD_EAST_PRESET_ID,
        encounterCommandIds: ['olm-setup-melee-4-1-auto-null'],
        fastForwardToTick: 1,
      },
      continueLabel: 'Start Drill 1',
      autoAdvance: false,
    },
    {
      kind: 'wait-for-event',
      title: 'Enter 4:1 from Auto → Null',
      body: 'Leave Thumb for Mage Mid right after Null, drag back, and skip Special on Pinky.',
      eventName: OLM_HEAD_ACTION_EVENT,
      matcher: isCompletedOlmMelee41Cycle,
      count: 1,
      successMessage: 'Synced into 4:1 from Auto → Null!',
      setup: [...MELEE_PRACTICE_PRAYER_SETUP],
      timingCueProvider: getOlmMelee41TimingCues,
      statusHintProvider: GUIDED_ENTRY_STATUS_HINT,
    },

    // Scenario 2: Auto -> Auto (3:1 fix)
    {
      kind: 'info',
      title: 'Scenario 2: Auto → Auto (3:1 fix)',
      body:
        'When Olm fires <b>two Autos in a row</b>, the very next slot is <b>Special</b>.<br><br>' +
        '1. Finish this turn normally (<b>Mage Mid → Pinky</b>) to skip the Special.<br>' +
        '2. On the next trip to <b>Thumb</b>, tank 1 Auto, do <b>only 1 hit on Thumb</b> (instead of 2), ' +
        'and immediately run <b>Mage Mid → Pinky</b>.<br><br>' +
        'That single <b>3:1</b> (12 ticks) shifts Olm back one slot and locks you cleanly into 4:1 with zero specials.',
      highlight: { type: 'tiles', tiles: [[...TILES.thumb], [...TILES.mageMidTurn], [...TILES.pinky]] },
      setup: buildMeleeSetup('olm-setup-melee-4-1-auto-auto'),
      continueLabel: 'Watch Auto -> Auto demo',
    },
    {
      kind: 'demo',
      title: 'Watch: Auto → Auto (3:1 fix)',
      body: 'Two autos in a row: skip Special via Mage Mid -> Pinky, then do 1 hit on Thumb (3:1) to lock 4:1.',
      resetBefore: false,
      setup: buildMeleeSetup('olm-setup-melee-4-1-auto-auto'),
      scriptedActions: [...OLM_ENTRY_AUTO_AUTO_DEMO_ACTIONS],
      stopAtTickOffset: OLM_ENTRY_AUTO_AUTO_DEMO_STOP_OFFSET,
      timingCueProvider: getOlmMelee41TimingCues,
      statusHintProvider: GUIDED_ENTRY_STATUS_HINT,
    },
    {
      kind: 'checkpoint',
      title: 'Drill 2: Auto → Auto (3:1)',
      body:
        'Olm opens with <b>Auto → Auto</b>. Skip the Special via <b>Mage Mid → Pinky</b>, ' +
        'then perform a <b>3:1</b> (1 hit on Thumb -> straight to Mage Mid) to enter 4:1.',
      seed: {
        encounterKind: OLM_KIND,
        mechanics: OLM_MELEE_4_1_MECHANICS,
        activatePresetId: OLM_STANDARD_EAST_PRESET_ID,
        encounterCommandIds: ['olm-setup-melee-4-1-auto-auto'],
        fastForwardToTick: 1,
      },
      continueLabel: 'Start Drill 2',
      autoAdvance: false,
    },
    {
      kind: 'wait-for-event',
      title: 'Enter 4:1 via 3:1 (Auto → Auto)',
      body: 'Skip Special on Mage Mid -> Pinky, then take 1 hit on Thumb and run early to Mage Mid.',
      eventName: OLM_HEAD_ACTION_EVENT,
      matcher: isCompletedOlmMelee41Cycle,
      count: 1,
      successMessage: 'Clean 3:1 correction into 4:1!',
      setup: [...MELEE_PRACTICE_PRAYER_SETUP],
      timingCueProvider: getOlmMelee41TimingCues,
      statusHintProvider: GUIDED_ENTRY_STATUS_HINT,
    },

    // Scenario 3: Auto -> Special
    {
      kind: 'info',
      title: 'Scenario 3: Auto → Special',
      body:
        'When Olm fires <b>Auto → Special</b>, you just saw the Special slot — so the next two slots are <b>Auto 1 → Null</b>.<br><br>' +
        'Step 1 tile off the Crystal Burst, stay on the melee side for <b>2 more Olm actions</b> (Auto, then Null), ' +
        'and then run <b>Mage Mid → Pinky</b> to enter 4:1.',
      highlight: { type: 'tiles', tiles: [[...TILES.thumb], [...BURST_DODGE_TILE]] },
      setup: buildMeleeSetup('olm-setup-melee-4-1-auto-special'),
      continueLabel: 'Watch Auto -> Special demo',
    },
    {
      kind: 'demo',
      title: 'Watch: Auto → Special',
      body: 'Dodge the Crystal Burst, wait through Auto and Null on the melee side, then leave for Mage Mid -> Pinky.',
      resetBefore: false,
      setup: buildMeleeSetup('olm-setup-melee-4-1-auto-special'),
      scriptedActions: [...OLM_ENTRY_AUTO_SPECIAL_DEMO_ACTIONS],
      stopAtTickOffset: OLM_ENTRY_AUTO_SPECIAL_DEMO_STOP_OFFSET,
      timingCueProvider: getOlmMelee41TimingCues,
      statusHintProvider: GUIDED_ENTRY_STATUS_HINT,
    },
    {
      kind: 'checkpoint',
      title: 'Drill 3: Auto → Special',
      body: 'Dodge the Crystal Burst, wait through <b>Auto</b> and <b>Null</b> on the melee side, then run <b>Mage Mid → Pinky</b>.',
      seed: {
        encounterKind: OLM_KIND,
        mechanics: OLM_MELEE_4_1_MECHANICS,
        activatePresetId: OLM_STANDARD_EAST_PRESET_ID,
        encounterCommandIds: ['olm-setup-melee-4-1-auto-special'],
        fastForwardToTick: 1,
      },
      continueLabel: 'Start Drill 3',
      autoAdvance: false,
    },
    {
      kind: 'wait-for-event',
      title: 'Enter 4:1 from Auto → Special',
      body: 'Dodge the crystal, stay melee through Auto and Null, then leave for Mage Mid -> Pinky.',
      eventName: OLM_HEAD_ACTION_EVENT,
      matcher: isCompletedOlmMelee41Cycle,
      count: 1,
      successMessage: 'Synced into 4:1 from Auto → Special!',
      setup: [...MELEE_PRACTICE_PRAYER_SETUP],
      timingCueProvider: getOlmMelee41TimingCues,
      statusHintProvider: GUIDED_ENTRY_STATUS_HINT,
    },

    // Scenario 4: Special -> Auto
    {
      kind: 'info',
      title: 'Scenario 4: Special → Auto',
      body:
        'When Olm opens with a <b>Special (+ Auto) → Auto</b>, that second Auto is already <b>Auto 1</b> — ' +
        'so the very next slot is <b>Null</b>.<br><br>' +
        'Dodge the Crystal Burst, stay on Thumb for <b>1 more Olm action (Null)</b>, then immediately run <b>Mage Mid → Pinky</b>.',
      highlight: { type: 'tiles', tiles: [[...TILES.thumb], [...BURST_DODGE_TILE]] },
      setup: buildMeleeSetup('olm-setup-melee-4-1-special-auto'),
      continueLabel: 'Watch Special -> Auto demo',
    },
    {
      kind: 'demo',
      title: 'Watch: Special → Auto',
      body: 'Dodge the opening Crystal Burst, stay through Null (1 more beat), then leave for Mage Mid -> Pinky.',
      resetBefore: false,
      setup: buildMeleeSetup('olm-setup-melee-4-1-special-auto'),
      scriptedActions: [...OLM_ENTRY_SPECIAL_AUTO_DEMO_ACTIONS],
      stopAtTickOffset: OLM_ENTRY_SPECIAL_AUTO_DEMO_STOP_OFFSET,
      timingCueProvider: getOlmMelee41TimingCues,
      statusHintProvider: GUIDED_ENTRY_STATUS_HINT,
    },
    {
      kind: 'checkpoint',
      title: 'Drill 4: Special → Auto',
      body: 'Dodge the Crystal Burst, wait <b>1 extra beat for Null</b>, then run <b>Mage Mid → Pinky</b> to enter 4:1.',
      seed: {
        encounterKind: OLM_KIND,
        mechanics: OLM_MELEE_4_1_MECHANICS,
        activatePresetId: OLM_STANDARD_EAST_PRESET_ID,
        encounterCommandIds: ['olm-setup-melee-4-1-special-auto'],
        fastForwardToTick: 1,
      },
      continueLabel: 'Start Drill 4',
      autoAdvance: false,
    },
    {
      kind: 'wait-for-event',
      title: 'Enter 4:1 from Special → Auto',
      body: 'Dodge the crystal, wait for Null on Thumb, then run Mage Mid -> Pinky.',
      eventName: OLM_HEAD_ACTION_EVENT,
      matcher: isCompletedOlmMelee41Cycle,
      count: 1,
      successMessage: 'Synced into 4:1 from Special → Auto!',
      setup: [...MELEE_PRACTICE_PRAYER_SETUP],
      timingCueProvider: getOlmMelee41TimingCues,
      statusHintProvider: GUIDED_ENTRY_STATUS_HINT,
    },

    // ── Part 4: Random Scenarios Exam ───────────────────────────────────────
    {
      kind: 'checkpoint',
      title: 'Final Test: 3 random 4:1 entries',
      body:
        'Now put it all together without directional hints. Olm starts in a <b>random cycle slot</b>.<br><br>' +
        'Read Olm’s <b>last 2 attacks</b> in the top bar (<b>Auto → Null</b>, <b>Auto → Auto</b>, <b>Auto → Special</b>, or <b>Special → Auto</b>) ' +
        'and react to lock into 4:1. Each successful entry immediately loads a new random scenario.<br><br>' +
        'Enter 4:1 cleanly <b>3 times</b> to finish.',
      seed: {
        encounterKind: OLM_KIND,
        mechanics: OLM_MELEE_4_1_MECHANICS,
        activatePresetId: OLM_STANDARD_EAST_PRESET_ID,
        encounterCommandIds: ['olm-setup-melee-4-1-random-entry'],
        fastForwardToTick: 1,
      },
      continueLabel: 'Start Random Test',
      autoAdvance: false,
    },
    {
      kind: 'wait-for-event',
      title: '3 random 4:1 entries',
      body: 'Read Olm’s last 2 attacks and react to enter 4:1 cleanly 3 times.',
      eventName: OLM_HEAD_ACTION_EVENT,
      matcher: isCompletedOlmMelee41Cycle,
      count: 3,
      successMessage: 'All 3 random 4:1 entries locked cleanly!',
      setup: [...MELEE_PRACTICE_PRAYER_SETUP],
      timingCueProvider: EXAM_MELEE_TIMING_CUES,
      statusHintProvider: EXAM_ENTRY_STATUS_HINT,
    },
    {
      kind: 'info',
      title: '4:1 Melee Hand & Flame Skip complete',
      body:
        'You locked in 4:1, nulled Flame Wall with Flame Skip on <b>[36, 36]</b>, ' +
        'and entered 4:1 across every cycle offset including random scenarios.<br><br>' +
        'You are ready to run solo Great Olm.',
      continueLabel: 'Done',
    },
  ],
};
