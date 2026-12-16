/**
 * The run's setup at tick 0: the engine hands every tick-zero mechanics change to `configureRunStart`,
 * which must rebuild the opening only when the setup itself changed.
 */
import { describe, expect, it } from 'vitest';
import type { ReplayFrame } from '../../../core/ReplayRecorder';
import type { EngineAction, SimulationEngine } from '../../../core/SimulationEngine';
import type { WorldState } from '../../../core/WorldState';
import { OLM_HEAD_ACTOR_ID, OLM_LEFT_CLAW_ACTOR_ID, OLM_RIGHT_CLAW_ACTOR_ID } from '../../../npcs/olm/constants';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../types/inventory';
import { createDefaultStats } from '../../../types/playerState';
import type { Coordinate, MechanicsConfig } from '../../../types/simulation';
import { DEFAULT_SPELLBOOK } from '../../../types/spellbook';
import { createSimulationEngineForNewRun, reconstructReplayPrefix } from '../../simulationEngineFactory';
import { olmState, restoreArenaGlobalsAfterEach } from './olmTestHelpers';

restoreArenaGlobalsAfterEach();

const STAND: Coordinate = [33, 44];
const MECHANICS: Partial<MechanicsConfig> = {
  infiniteHealth: true,
  olmAttacks: true,
  olmSpecials: true,
  olmStartPhase: '1',
  olmSide: 'east',
};
/** The `Head 50%` phase chip. */
const HEAD_HALF_CHIP: EngineAction = { type: 'applyBossHpPreset', hp: 400, phase: 'head' };

function newRun(): SimulationEngine {
  return createSimulationEngineForNewRun({
    encounterConfig: { kind: 'great_olm', mechanics: MECHANICS },
    enableIntro: false,
    stats: createDefaultStats(),
    inventory: createEmptyInventory(),
    equipment: {},
    combatSupplies: { ...createEmptyCombatSupplies(), spellbook: DEFAULT_SPELLBOOK },
    attackStylePerCategory: {},
    combatSeed: 7,
    startPosition: STAND,
  });
}

const npcIds = (engine: SimulationEngine) =>
  engine
    .getState()
    .npcs.map((npc) => npc.id)
    .sort();

describe('Great Olm run start setup', () => {
  it('opens with one set of parts', () => {
    const engine = newRun();
    expect(npcIds(engine)).toEqual([OLM_HEAD_ACTOR_ID, OLM_LEFT_CLAW_ACTOR_ID, OLM_RIGHT_CLAW_ACTOR_ID].sort());
    // Registered once each: the first registrations of the run.
    const world = Reflect.get(engine, 'worldState') as WorldState;
    expect(
      world
        .getNpcs()
        .map((npc) => npc.processingOrder)
        .sort(),
    ).toEqual([0, 1, 2]);
  });

  it('keeps a phase chip through an unrelated toggle before tick 1, and rebuilds on a setup change', () => {
    const engine = newRun();
    engine.applyAction(HEAD_HALF_CHIP);
    expect(olmState(engine).phase).toBe('head');
    engine.setMechanicsConfig({ ...MECHANICS, olmShowFov: true });
    expect(olmState(engine).phase).toBe('head');
    expect(npcIds(engine)).toEqual([OLM_HEAD_ACTOR_ID]);
    expect(engine.getState().npcs[0].hp).toBe(400);
    engine.advanceTick([...STAND]);
    expect(olmState(engine).phase).toBe('head');
    expect(engine.getState().npcs.find((npc) => npc.id === OLM_HEAD_ACTOR_ID)?.hp).toBe(400);

    // A changed setup still reopens the run on it.
    const changed = newRun();
    changed.applyAction(HEAD_HALF_CHIP);
    changed.setMechanicsConfig({ ...MECHANICS, olmStartPhase: '2' });
    expect(olmState(changed).phase).toBe(2);
    expect(npcIds(changed)).toEqual([OLM_HEAD_ACTOR_ID, OLM_LEFT_CLAW_ACTOR_ID, OLM_RIGHT_CLAW_ACTOR_ID].sort());
  });

  it('takes over a run opened with a phase chip and a toggle the same as it was recorded', () => {
    const live = newRun();
    const runConfig = live.getRunConfig();
    const frames: Pick<ReplayFrame, 'input' | 'actions' | 'events' | 'state'>[] = [
      { input: STAND, actions: [], events: [], state: live.getState() },
    ];
    // Recorded as live play does it: the chip, then the toggle, both before tick 1.
    live.applyAction(HEAD_HALF_CHIP);
    live.setMechanicsConfig({ ...MECHANICS, olmShowFov: true });
    for (let tick = 1; tick <= 30; tick++) {
      live.advanceTick([...STAND]);
      frames.push({ input: STAND, actions: tick === 1 ? [HEAD_HALF_CHIP] : [], events: [], state: live.getState() });
    }
    // A rebuild applies each frame's mechanics before its actions: the toggle, then the chip.
    const rebuilt = reconstructReplayPrefix(runConfig, frames as ReplayFrame[], 30, null);
    if (!rebuilt) throw new Error('The recorded run could not be taken over');
    expect(olmState(live).phase).toBe('head');
    expect(rebuilt.getState()).toEqual(live.getState());
  });
});
