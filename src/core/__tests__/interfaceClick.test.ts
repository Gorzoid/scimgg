import { describe, expect, it } from 'vitest';
import { LobbyEncounter } from '../../encounters/lobby/LobbyEncounter';
import { diffResumableState } from '../../replay/resumableState';
import type { Coordinate } from '../../types/simulation';
import type { EncounterContext, EncounterInput } from '../encounters/types';
import { interfacePressesIn } from '../interfacePresses';
import { ReplayRecorder } from '../ReplayRecorder';
import { type EngineAction, SimulationEngine } from '../SimulationEngine';

const START: Coordinate = [31, 25];

interface ObservedClicks {
  readonly tick: number;
  readonly clicks: readonly { interfaceId: string; component: number }[];
}

/**
 * The lobby with no intro, accepting interface clicks on the `'test'` interface only, recording what
 * reaches its NPC band each tick, and scripted to lock actions or bind movement from that band.
 */
class InterfaceProbeEncounter extends LobbyEncounter {
  readonly observed: ObservedClicks[] = [];
  readonly locks = new Map<number, number>();
  readonly binds = new Map<number, number>();

  override getIntroConfig(): null {
    return null;
  }

  acceptsInput(input: EncounterInput): boolean {
    return input.kind === 'interfaceClick' && input.interfaceId === 'test';
  }

  prepareNpcBand(ctx: EncounterContext): void {
    const lock = this.locks.get(ctx.tick);
    if (lock !== undefined) ctx.lockPlayerActionsUntil(lock);
    const bind = this.binds.get(ctx.tick);
    if (bind !== undefined) ctx.bindPlayerMovementUntil(bind);
  }

  completeNpcBand(ctx: EncounterContext): [] {
    this.observed.push({ tick: ctx.tick, clicks: [...(ctx.inputs?.interfaceClicks ?? [])] });
    return [];
  }
}

function makeEngine(): { engine: SimulationEngine; encounter: InterfaceProbeEncounter } {
  const encounter = new InterfaceProbeEncounter();
  const engine = new SimulationEngine({ encounter, startPos: START });
  engine.setMechanicsConfig({ infiniteHealth: true });
  return { engine, encounter };
}

function clicksAt(encounter: InterfaceProbeEncounter, tick: number) {
  return encounter.observed.find((entry) => entry.tick === tick)?.clicks;
}

describe('interface click input', () => {
  it('asks the encounter whether it accepts a click, without queueing anything', () => {
    const { engine, encounter } = makeEngine();

    expect(engine.acceptsEncounterInput({ kind: 'interfaceClick', interfaceId: 'test', component: 2 })).toBe(true);
    expect(engine.acceptsEncounterInput({ kind: 'interfaceClick', interfaceId: 'other', component: 2 })).toBe(false);
    engine.advanceTick(START);

    expect(encounter.observed).toEqual([{ tick: 1, clicks: [] }]);
  });

  it('surfaces a queued click in ctx.inputs on the next tick only, in click order', () => {
    const { engine, encounter } = makeEngine();
    engine.advanceTick(START);

    engine.applyAction({ type: 'interfaceClick', interfaceId: 'test', component: 2 });
    engine.queueInterfaceClick('test', 5);
    engine.advanceTick(START);
    engine.advanceTick(START);

    expect(clicksAt(encounter, 2)).toEqual([
      { interfaceId: 'test', component: 2 },
      { interfaceId: 'test', component: 5 },
    ]);
    expect(clicksAt(encounter, 3)).toEqual([]);
  });

  it('drops a click made while player actions are locked', () => {
    const { engine, encounter } = makeEngine();
    // Locked through tick 2: tick 3 is the first to accept input again.
    encounter.locks.set(1, 3);
    engine.advanceTick(START);

    engine.queueInterfaceClick('test', 2);
    engine.advanceTick(START);
    engine.queueInterfaceClick('test', 3);
    engine.advanceTick(START);
    engine.queueInterfaceClick('test', 4);
    engine.advanceTick(START);

    expect(clicksAt(encounter, 2)).toEqual([]);
    expect(clicksAt(encounter, 3)).toEqual([{ interfaceId: 'test', component: 3 }]);
    expect(clicksAt(encounter, 4)).toEqual([{ interfaceId: 'test', component: 4 }]);
  });

  it('delivers a click made while only movement is bound', () => {
    const { engine, encounter } = makeEngine();
    encounter.binds.set(1, 4);
    engine.advanceTick(START);

    engine.queueInterfaceClick('test', 2);
    engine.advanceTick(START);

    expect(clicksAt(encounter, 2)).toEqual([{ interfaceId: 'test', component: 2 }]);
  });

  describe('replay', () => {
    /** Runs `ticks` ticks, recording each tick's actions and frame as the live wiring does. */
    function record(actionsByTick: ReadonlyMap<number, readonly EngineAction[]>, ticks: number) {
      const { engine, encounter } = makeEngine();
      const recorder = new ReplayRecorder();
      recorder.startRun(engine.getRunConfig());
      for (let tick = 1; tick <= ticks; tick++) {
        for (const action of actionsByTick.get(tick) ?? []) {
          recorder.recordAction(action);
          engine.applyAction(action);
        }
        engine.advanceTick(START);
        recorder.recordFrame(tick, START, engine.getState(), engine.getLastTickEvents(), tick * 600);
      }
      return { engine, encounter, data: recorder.exportData() };
    }

    function replay(data: ReturnType<ReplayRecorder['exportData']>) {
      const loaded = new ReplayRecorder();
      loaded.load(JSON.parse(JSON.stringify(data)));
      const { engine, encounter } = makeEngine();
      for (const frame of loaded.exportData().frames) {
        for (const action of frame.actions) engine.applyAction(action);
        engine.advanceTick(frame.input);
      }
      return { engine, encounter };
    }

    it('reproduces the same ticks from a recording with interface clicks', () => {
      const actions = new Map<number, EngineAction[]>([
        [2, [{ type: 'interfaceClick', interfaceId: 'test', component: 2 }]],
        [4, [{ type: 'interfaceClick', interfaceId: 'test', component: 0 }, { type: 'runToggle' }]],
      ]);
      const live = record(actions, 6);
      const replayed = replay(live.data);

      expect(live.data.frames[1]?.actions).toEqual([{ type: 'interfaceClick', interfaceId: 'test', component: 2 }]);
      expect(replayed.encounter.observed).toEqual(live.encounter.observed);
      expect(clicksAt(replayed.encounter, 2)).toEqual([{ interfaceId: 'test', component: 2 }]);
      expect(clicksAt(replayed.encounter, 4)).toEqual([{ interfaceId: 'test', component: 0 }]);
      expect(diffResumableState(live.engine.getState(), replayed.engine.getState())).toEqual([]);
    });

    it('keeps interface presses in the recording for the client’s answer, while the engine ignores them', () => {
      const press = { type: 'interfacePress', interfaceId: 'test', component: 3, cycle: 47 } as const;
      const actions = new Map<number, EngineAction[]>([
        [2, [press, { type: 'interfaceClick', interfaceId: 'test', component: 3 }]],
        [4, [{ ...press, component: 1, cycle: 101 }]],
      ]);
      const live = record(actions, 6);
      const plain = record(new Map([[2, [{ type: 'interfaceClick', interfaceId: 'test', component: 3 }]]]), 6);
      const replayed = replay(live.data);

      // Only the click reaches the encounter, and the run is the one a recording without the presses makes.
      expect(live.encounter.observed).toEqual(plain.encounter.observed);
      expect(replayed.encounter.observed).toEqual(live.encounter.observed);
      expect(diffResumableState(live.engine.getState(), plain.engine.getState())).toEqual([]);
      expect(diffResumableState(live.engine.getState(), replayed.engine.getState())).toEqual([]);
      const loaded = new ReplayRecorder();
      loaded.load(JSON.parse(JSON.stringify(live.data)));
      expect(interfacePressesIn(loaded.exportData().frames)).toEqual([
        { interfaceId: 'test', component: 3, cycle: 47 },
        { interfaceId: 'test', component: 1, cycle: 101 },
      ]);
      expect(interfacePressesIn(plain.data.frames)).toEqual([]);
    });

    it('still loads and plays a recording made before interface clicks existed', () => {
      const actions = new Map<number, EngineAction[]>([[3, [{ type: 'runToggle' }]]]);
      const live = record(actions, 5);
      expect(live.data.frames.flatMap((frame) => frame.actions)).toEqual([{ type: 'runToggle' }]);
      const replayed = replay(live.data);

      expect(replayed.encounter.observed).toEqual(live.encounter.observed);
      expect(replayed.encounter.observed.every((entry) => entry.clicks.length === 0)).toBe(true);
      expect(diffResumableState(live.engine.getState(), replayed.engine.getState())).toEqual([]);
    });
  });
});
