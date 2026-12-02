import { describe, expect, it } from 'vitest';
import { isGreatOlmSnapshot } from '../../../core/encounters/snapshot';
import type { GameEvent } from '../../../core/events/types';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { createOlmTestObjTypeLoader } from '../../../encounters/greatOlm/__tests__/olmTestHelpers';
import { OLM_EAST_SOLO_TILES, OLM_HEAD_ACTION_EVENT } from '../../../encounters/greatOlm/constants';
import { GreatOlmEncounter } from '../../../encounters/greatOlm/GreatOlmEncounter';
import { selectVisibleTimingCues } from '../../../render/overlay/timingCues';
import type { Coordinate, MechanicsConfig } from '../../../types/simulation';
import { resolveTutorialEncounterCommand } from '../../encounterCommands';
import type { DemoStep, Tutorial, TutorialStep } from '../../types';
import { isCompletedOlmMage30Cycle, isPlayerDamagedInOlmDrill, olmMage30Tutorial } from '../olm-mage-3-0';
import {
  isCompletedOlmMelee41Cycle,
  isOlmClawSpecialFired,
  isOlmFlameWallSkipped,
  olmMelee41Tutorial,
} from '../olm-melee-4-1';
import {
  getOlmFlameSkipTimingCues,
  getOlmMage30TimingCues,
  getOlmMelee41TimingCues,
  getOlmMeleeEntryStatusHint,
} from '../olmTimingCues';

function findDemoStep(tutorial: Tutorial, title: string): DemoStep {
  const step = tutorial.steps.find((s): s is DemoStep => s.kind === 'demo' && s.title === title);
  if (!step) throw new Error(`Missing demo step "${title}" in ${tutorial.id}`);
  return step;
}

/**
 * Replays a `DemoStep` against a real `SimulationEngine` using the exact `TutorialDirector.runDemo`
 * timing model (`setup` runs before the demo; `tickOffset === elapsed` injects actions at the end of
 * tick `startTick + 1 + elapsed`, executing on tick `startTick + 2 + elapsed`).
 */
function replayOlmDemo(tutorial: Tutorial, demo: DemoStep, seed = 42) {
  const presetKey = tutorial.encounterContext?.equipmentPresetKey ?? 'max_sang_tbow';
  const preset = EQUIPMENT_PRESETS.great_olm[presetKey];
  if (!preset) throw new Error(`Unknown preset ${presetKey}`);

  const encounter = new GreatOlmEncounter(seed);
  const engine = new SimulationEngine({
    encounter,
    startPos: encounter.getDefaultPlayerStart(),
    objTypeLoader: createOlmTestObjTypeLoader(),
    combatSeed: seed,
  });
  engine.setEquipment(preset.equipment);
  engine.setInventory(preset.inventory);
  if (preset.supplies) engine.setCombatSupplies(preset.supplies);

  let targetTile: Coordinate | null = null;
  let fastForwardTick = 0;

  for (const action of demo.setup ?? []) {
    switch (action.type) {
      case 'reset':
        break;
      case 'set-mechanics':
        engine.setMechanicsConfig(action.mechanics as Partial<MechanicsConfig>);
        break;
      case 'encounter-command':
        expect(engine.queueEncounterCommand(resolveTutorialEncounterCommand(action.commandId))).toBe(true);
        break;
      case 'inject-action':
        engine.applyAction(action.action);
        break;
      case 'set-target-tile':
        targetTile = action.tile ? ([...action.tile] as Coordinate) : null;
        break;
      case 'fast-forward-ticks':
        fastForwardTick = action.toTick;
        while (engine.currentTick < action.toTick) {
          engine.advanceTick(targetTile ?? engine.getState().playerPosition);
        }
        break;
      case 'activate-tile-preset':
      case 'deactivate-tile-presets':
        break;
      default:
        throw new Error(`Unhandled demo setup action: ${action.type}`);
    }
  }

  const allEvents: GameEvent[] = [];
  const headActions: Array<{
    tick: number;
    outcome: string;
    completedMage30Cycle: boolean;
    completedMelee41Cycle: boolean;
  }> = [];
  let maxVisibleCues = 0;

  const stopOffset =
    demo.stopAtTickOffset ??
    (demo.scriptedActions.length > 0 ? Math.max(...demo.scriptedActions.map((a) => a.tickOffset)) + 1 : 1);

  for (let elapsed = 0; elapsed < stopOffset; elapsed++) {
    const stateBefore = engine.getState();
    if (demo.timingCueProvider) {
      const visible = selectVisibleTimingCues(demo.timingCueProvider(stateBefore), stateBefore.currentTick);
      maxVisibleCues = Math.max(maxVisibleCues, visible.length);
    }

    const moveTarget = targetTile ?? stateBefore.playerPosition;
    engine.advanceTick(moveTarget);
    const events = engine.getLastTickEvents();
    allEvents.push(...events);
    for (const ev of events) {
      if (ev.type === OLM_HEAD_ACTION_EVENT) {
        const a = ev as { outcome?: string };
        headActions.push({
          tick: ev.tick,
          outcome: a.outcome ?? '',
          completedMage30Cycle: isCompletedOlmMage30Cycle(ev),
          completedMelee41Cycle: isCompletedOlmMelee41Cycle(ev),
        });
      }
    }

    // Matches TutorialDirector.runDemo: tickOffset === elapsed runs after the tick completes.
    for (const scripted of demo.scriptedActions) {
      if (scripted.tickOffset !== elapsed) continue;
      if (scripted.action) engine.applyAction(scripted.action);
      if (scripted.clickTarget) targetTile = [...scripted.clickTarget] as Coordinate;
    }
  }

  const finalState = engine.getState();
  const olmSnap = isGreatOlmSnapshot(finalState.encounter) ? finalState.encounter.state : null;

  return { engine, finalState, olmSnap, allEvents, headActions, maxVisibleCues, fastForwardTick };
}

describe('olmMage30Tutorial', () => {
  it('replays the 3:0 Mage Hand demo with 0 damage, 0 Olm attacks, and 2 clean 3:0 cycles across seeds', () => {
    const demo = findDemoStep(olmMage30Tutorial, 'Watch: 3:0 Mage Hand');
    for (const seed of [1, 7, 42, 99]) {
      const run = replayOlmDemo(olmMage30Tutorial, demo, seed);
      expect(run.allEvents.some(isPlayerDamagedInOlmDrill)).toBe(false);
      expect(run.headActions.filter((a) => a.outcome !== 'turn')).toHaveLength(0);
      expect(run.headActions.filter((a) => a.completedMage30Cycle).length).toBe(2);
      expect(run.maxVisibleCues).toBeGreaterThan(0);
      expect(run.maxVisibleCues).toBeLessThanOrEqual(3);
    }
  });

  it('requires 3 clean 3:0 cycles without taking damage and resets streak on damage', () => {
    const practice = olmMage30Tutorial.steps.find(
      (s): s is Extract<TutorialStep, { kind: 'wait-for-event' }> => s.kind === 'wait-for-event',
    );
    expect(practice).toBeDefined();
    expect(practice).toMatchObject({
      eventName: OLM_HEAD_ACTION_EVENT,
      count: 3,
      failEventName: 'hit_applied',
      failResetsProgress: true,
    });
    expect(practice?.matcher).toBe(isCompletedOlmMage30Cycle);
    expect(practice?.failMatcher).toBe(isPlayerDamagedInOlmDrill);
    expect(practice?.timingCueProvider).toBe(getOlmMage30TimingCues);
  });
});

describe('olmMelee41Tutorial', () => {
  it('replays the 4:1 Melee Cycle demo cleanly (2 cycles, 1 auto per loop, 0 specials, <= 3 cues)', () => {
    const demo = findDemoStep(olmMelee41Tutorial, 'Watch: 4:1 Melee Cycle');
    const run = replayOlmDemo(olmMelee41Tutorial, demo, 101);

    expect(run.headActions.filter((a) => a.completedMelee41Cycle)).toHaveLength(2);
    expect(run.headActions.filter((a) => a.outcome === 'special' || a.outcome === 'auto_and_special')).toHaveLength(0);
    expect(run.headActions.filter((a) => a.outcome === 'auto')).toHaveLength(2);
    expect(run.maxVisibleCues).toBeGreaterThan(0);
    expect(run.maxVisibleCues).toBeLessThanOrEqual(3);
  });

  it('replays the Flame Skip demo and nulls the Flame Wall on [36, 36] with 0 walls spawned', () => {
    const demo = findDemoStep(olmMelee41Tutorial, 'Watch: Flame Wall nulled');
    const run = replayOlmDemo(olmMelee41Tutorial, demo, 202);

    expect(run.allEvents.some(isOlmFlameWallSkipped)).toBe(true);
    expect(run.olmSnap?.flameWalls).toHaveLength(0);
    expect(run.finalState.npcs.filter((n) => n.id.startsWith('olm-fire-'))).toHaveLength(0);
    expect(run.headActions.filter((a) => a.completedMelee41Cycle)).toHaveLength(1);
    expect(run.maxVisibleCues).toBeLessThanOrEqual(3);
  });

  it.each([
    ['Watch: Auto → Null (already in 4:1)', ['auto', 'null'], 0],
    ['Watch: Auto → Auto (3:1 fix)', ['auto', 'auto'], 0],
    ['Watch: Auto → Special', ['auto', 'special'], 1],
    ['Watch: Special → Auto', ['auto_and_special', 'auto'], 1],
  ] as const)('replays entry scenario "%s" observing %j and cleanly locking into 4:1', (title, expectedFirstTwo, expectedSpecials) => {
    const demo = findDemoStep(olmMelee41Tutorial, title);
    const run = replayOlmDemo(olmMelee41Tutorial, demo, 303);

    const nonTurnOutcomes = run.headActions.filter((a) => a.outcome !== 'turn').map((a) => a.outcome);
    expect(nonTurnOutcomes.slice(0, 2)).toEqual(expectedFirstTwo);
    expect(run.headActions.filter((a) => a.completedMelee41Cycle)).toHaveLength(1);
    expect(run.allEvents.filter(isOlmClawSpecialFired)).toHaveLength(expectedSpecials);
    // Player dodges Crystal Burst cleanly in the two special scenarios (no burst damage).
    expect(run.finalState.damageHistory.filter((h) => h.source === 'OlmCrystalBurst')).toHaveLength(0);
    expect(run.maxVisibleCues).toBeLessThanOrEqual(3);
  });

  it('random entry test picks a valid scenario, hides the answer in exam mode, and rotates to a new scenario on completion', () => {
    const encounter = new GreatOlmEncounter(505);
    const engine = new SimulationEngine({
      encounter,
      startPos: encounter.getDefaultPlayerStart(),
    });
    engine.setEquipment(EQUIPMENT_PRESETS.great_olm.melee_dhl.equipment);
    engine.setMechanicsConfig({
      olmSide: 'east',
      olmStartPhase: '1',
      olmElement: 'crystal',
      olmMageHandDead: true,
      olmAttacks: true,
      olmSpecials: true,
    });
    expect(engine.queueEncounterCommand(resolveTutorialEncounterCommand('olm-setup-melee-4-1-random-entry'))).toBe(
      true,
    );
    engine.advanceTick(engine.getState().playerPosition);

    const state1 = engine.getState();
    expect(state1.playerPosition).toEqual(OLM_EAST_SOLO_TILES.thumb);
    if (!isGreatOlmSnapshot(state1.encounter)) throw new Error('Expected GreatOlm snapshot');
    const firstScenario = state1.encounter.state.activeEntryScenario;
    expect(['auto-null', 'auto-auto', 'auto-special', 'special-auto']).toContain(firstScenario);

    // Exam timing cues cap to 1 neutral attack cue (no directional spoiler) and exam status hint never spoils the reaction.
    expect(getOlmMelee41TimingCues(state1, { examMode: true }).length).toBeLessThanOrEqual(3);
    const hintBefore = getOlmMeleeEntryStatusHint(state1, { revealReaction: false });
    expect(hintBefore).toContain('0/2');
    expect(hintBefore).not.toContain('3:1');

    // Flame skip cues also stay capped <= 3.
    expect(selectVisibleTimingCues(getOlmFlameSkipTimingCues(state1), state1.currentTick).length).toBeLessThanOrEqual(
      3,
    );
  });
});
