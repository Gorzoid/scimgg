import { afterEach, describe, expect, it, vi } from 'vitest';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../../core/constants';
import { type ReplayDisplayFrame, ReplayRecorder } from '../../../core/ReplayRecorder';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { AXE_DELAY_AFTER_TENDRIL_TICKS } from '../../../npcs/vardorvis/axe';
import { getVardorvisState, VARDORVIS_ID } from '../../../npcs/vardorvis/vardorvis';
import { configureEncounterScene } from '../../../render/scene/encounterSceneBuilder';
import { SceneCompositor } from '../../../render/scene/SceneCompositor';
import { SeqType } from '../../../rs/config/seqtype/SeqType';
import {
  IDENTITY_PROJECTION,
  installSyntheticSpotAnims,
  observeScene,
  replayContextAt,
  SCENE_OPTIONS,
  type SceneObservation,
  syntheticNpcAssets,
  VIEWPORT,
} from '../../../test/helpers/sceneObservation';
import { BESIDE_BOSS_TILE } from '../arena';
import { VARDORVIS_NPC_IDS } from '../constants';
import { VARDORVIS_RENDER_CONFIG } from '../renderConfig';
import { VardorvisEncounter } from '../VardorvisEncounter';

// Sequence lengths in client cycles, cache 2772: the tendril's cache idle 10363, spawn 10364 and throw 10365, the static axe tendril's cache idle 10334 and sink 10336, and the travelling axe's spin 10366.
const SEQ_CYCLES: Readonly<Record<number, number>> = {
  10363: 90,
  10364: 30,
  10365: 60,
  10334: 110,
  10336: 30,
  10366: 30,
};
const CACHE_INFO = { name: 'osrs', game: 'oldschool', environment: 'live', revision: 242, timestamp: '', size: 0 };

/** A run recorded tick by tick from tick 0 to two ticks past the first wave's axes, and the tick its tendrils appear. */
function recordFirstWave(ticksPastAxes = 2): { frames: readonly ReplayDisplayFrame[]; tendrilTick: number } {
  const engine = new SimulationEngine({
    encounter: new VardorvisEncounter(71),
    mechanics: { infiniteHealth: true },
    combatSeed: 42,
    startPos: BESIDE_BOSS_TILE,
  });
  engine.setEquipment({ weapon: 22325 }); // Scythe of vitur
  const recorder = new ReplayRecorder();
  recorder.startRun(engine.getRunConfig());
  const record = () => {
    const state = engine.getState();
    const events = state.currentTick === 0 ? [] : engine.getLastTickEvents();
    recorder.recordFrame(state.currentTick, state.playerPosition, state, events);
    return state;
  };
  record();
  engine.setAttackTarget(VARDORVIS_ID);
  let tendrilTick: number | null = null;
  for (let guard = 0; guard < 120; guard++) {
    engine.advanceTick(BESIDE_BOSS_TILE);
    const boss = engine['worldState'].getNpc(VARDORVIS_ID);
    if (boss && getVardorvisState(boss)?.firstActionTick != null) engine.setAttackTarget(null);
    const state = record();
    if (tendrilTick === null && state.npcs.some((npc) => npc.npcTypeId === VARDORVIS_NPC_IDS.tendril))
      tendrilTick = state.currentTick;
    if (tendrilTick !== null && state.currentTick >= tendrilTick + AXE_DELAY_AFTER_TENDRIL_TICKS + ticksPastAxes) break;
  }
  if (tendrilTick === null) throw new Error('No tendril wave');
  return { frames: recorder.getDisplayFrames(), tendrilTick };
}

/** The recorded A2 timing (89 of 92 tendrils): 10364 from its spawn to cycle 30, 10365 from 30 to 90, gone at 90, the cycle its axe appears. */
function recordedTimeline(): string[] {
  return Array.from({ length: (AXE_DELAY_AFTER_TENDRIL_TICKS + 1) * 30 }, (_, cycle) => {
    if (cycle < 30) return `${cycle}: tendril 10364, no axe`;
    if (cycle < 90) return `${cycle}: tendril 10365, no axe`;
    return `${cycle}: no tendril, axe`;
  });
}

const isAxe = (id: string) => id.startsWith('vardorvis_axe_');

describe('the axe-throwing tendril on screen', () => {
  const arena = getArenaConfig();
  const unbounded = getArenaAllowUnboundedFallback();
  const built: SceneCompositor[] = [];
  afterEach(() => {
    for (const scene of built.splice(0)) scene.dispose();
    vi.restoreAllMocks();
    setArenaConfig(arena, unbounded);
  });

  async function vardorvisScene(frames: readonly ReplayDisplayFrame[]) {
    const scene = configureEncounterScene(new SceneCompositor(), { encounterRenderConfig: VARDORVIS_RENDER_CONFIG });
    built.push(scene);
    const { loader, animation } = syntheticNpcAssets(() => 3);
    // The cache types' own idles (cache 2772): the tendril's 10363, the static axe tendril's 10334; the synthetic types have none.
    const cacheIdles: Readonly<Record<number, number>> = {
      [VARDORVIS_NPC_IDS.tendril]: 10363,
      [VARDORVIS_NPC_IDS.staticAxe]: 10334,
    };
    const loadNpcType = loader.loadNpcType.bind(loader);
    vi.spyOn(loader, 'loadNpcType').mockImplementation((id) => {
      const type = loadNpcType(id);
      const idle = cacheIdles[id];
      if (type && idle !== undefined) type.idleSeqId = idle;
      return type;
    });
    vi.spyOn(animation, 'loadSeqType').mockImplementation((id) => {
      const sequence = new SeqType(id, CACHE_INFO as never);
      const third = (SEQ_CYCLES[id] ?? 30) / 3;
      sequence.frameIds = [10, 11, 12];
      sequence.frameLengths = [third, third, third];
      return sequence;
    });
    await scene.loadNpc(loader, animation);
    installSyntheticSpotAnims(scene, VARDORVIS_RENDER_CONFIG.spotAnimIds ?? []);
    const context = {
      speedMultiplier: 1,
      interaction: { hoveredTile: null, targetTile: null },
      options: SCENE_OPTIONS,
    };
    const build = (ctx: Parameters<SceneCompositor['build']>[0]) =>
      observeScene(scene, scene.build(ctx, IDENTITY_PROJECTION, VIEWPORT));
    return {
      /** Tick `tick`'s snapshot drawn at `cycle`: the live view keeps drawing a snapshot until the next one lands. */
      live: (tick: number, cycle: number) => {
        const frame = frames[tick];
        if (!frame) throw new RangeError(`No frame for tick ${tick}`);
        return build({ ...context, simulationState: frame.state, events: frame.events, interpolatedTick: cycle / 30 });
      },
      replay: (cycle: number) => build({ ...context, ...replayContextAt(frames, cycle, false) }),
    };
  }

  function tendrilIdOf(frames: readonly ReplayDisplayFrame[], tendrilTick: number): string {
    const id = frames[tendrilTick]?.state.npcs.find((npc) => npc.npcTypeId === VARDORVIS_NPC_IDS.tendril)?.id;
    if (!id) throw new Error('No tendril');
    return id;
  }

  /** What the scene shows of the wave's first tendril and its axe on each cycle from the tendril's spawn. */
  function shownTimeline(observe: (cycle: number) => SceneObservation, tendrilTick: number, tendrilId: string) {
    const shown: string[] = [];
    for (let cycle = tendrilTick * 30; cycle < (tendrilTick + AXE_DELAY_AFTER_TENDRIL_TICKS + 1) * 30; cycle++) {
      const { drawnNpcs, poses } = observe(cycle);
      const tendril = drawnNpcs.includes(tendrilId)
        ? `tendril ${poses[tendrilId]?.seqId ?? 'unanimated'}`
        : 'no tendril';
      shown.push(`${cycle - tendrilTick * 30}: ${tendril}, ${drawnNpcs.some(isAxe) ? 'axe' : 'no axe'}`);
    }
    return shown;
  }

  it('declares no idle pose for the tendril', () => {
    const tendril = VARDORVIS_RENDER_CONFIG.preloadNpcTypes?.find((npc) => npc.npcTypeId === VARDORVIS_NPC_IDS.tendril);
    expect(tendril?.idleSeqId).toBe(-1);
  });

  it('plays 10364 then 10365 and is gone on the cycle its axe appears, live and in replay', async () => {
    const { frames, tendrilTick } = recordFirstWave();
    const tendrilId = tendrilIdOf(frames, tendrilTick);
    const { live } = await vardorvisScene(frames);
    expect(shownTimeline((cycle) => live(Math.floor(cycle / 30), cycle), tendrilTick, tendrilId)).toEqual(
      recordedTimeline(),
    );
    const { replay } = await vardorvisScene(frames);
    expect(shownTimeline(replay, tendrilTick, tendrilId)).toEqual(recordedTimeline());
  });

  it('holds the end of its throw, not an idle or rest pose, while the snapshot that removes it is late', async () => {
    const { frames, tendrilTick } = recordFirstWave();
    const tendrilId = tendrilIdOf(frames, tendrilTick);
    const { live } = await vardorvisScene(frames);
    const lastTick = tendrilTick + AXE_DELAY_AFTER_TENDRIL_TICKS - 1;
    for (let cycle = tendrilTick * 30; cycle < (lastTick + 1) * 30; cycle++) live(Math.floor(cycle / 30), cycle);
    // The live view's tick progress stops at the next boundary until that tick's snapshot lands.
    for (let frame = 0; frame < 5; frame++) {
      const late = live(lastTick, (lastTick + 1) * 30);
      expect(late.drawnNpcs).toContain(tendrilId);
      expect(late.poses[tendrilId], `late frame ${frame}`).toEqual({ seqId: 10365, frame: 2 });
    }
    const removed = live(lastTick + 1, (lastTick + 1) * 30);
    expect(removed.drawnNpcs).not.toContain(tendrilId);
    expect(removed.drawnNpcs.some(isAxe)).toBe(true);
  });

  /** What the scene shows of the wave's first static axe tendril on each cycle from its spawn to two ticks after. */
  function staticTimeline(observe: (cycle: number) => SceneObservation, axeTick: number, staticId: string) {
    const shown: string[] = [];
    for (let cycle = axeTick * 30; cycle < (axeTick + 2) * 30; cycle++) {
      const { drawnNpcs, poses } = observe(cycle);
      const pose = poses[staticId];
      shown.push(
        `${cycle - axeTick * 30}: ${drawnNpcs.includes(staticId) ? `static ${pose ? `${pose.seqId}/${pose.frame}` : 'unanimated'}` : 'no static'}`,
      );
    }
    return shown;
  }

  /** Recorded (A2, 91 of 98): 12229 appears with the travelling axe, plays its sink (10336) from cycle 0 and is removed 30 cycles later. */
  function recordedStaticTimeline(): string[] {
    return Array.from({ length: 60 }, (_, cycle) =>
      cycle < 30 ? `${cycle}: static 10336/${Math.floor(cycle / 10)}` : `${cycle}: no static`,
    );
  }

  function staticIdOf(frames: readonly ReplayDisplayFrame[], axeTick: number): string {
    const id = frames[axeTick]?.state.npcs.find((npc) => npc.npcTypeId === VARDORVIS_NPC_IDS.staticAxe)?.id;
    if (!id) throw new Error('No static axe');
    return id;
  }

  it('declares the static axe tendril a one-shot sink with no idle', () => {
    const staticAxe = VARDORVIS_RENDER_CONFIG.preloadNpcTypes?.find(
      (npc) => npc.npcTypeId === VARDORVIS_NPC_IDS.staticAxe,
    );
    expect(staticAxe).toMatchObject({ idleSeqId: -1, spawnSeqId: 10336, holdFinishedClips: true });
  });

  it('plays the static axe tendril sink once from its spawn and drops it after 30 cycles, live and in replay', async () => {
    const { frames, tendrilTick } = recordFirstWave();
    const axeTick = tendrilTick + AXE_DELAY_AFTER_TENDRIL_TICKS;
    const staticId = staticIdOf(frames, axeTick);
    const { live } = await vardorvisScene(frames);
    expect(staticTimeline((cycle) => live(Math.floor(cycle / 30), cycle), axeTick, staticId)).toEqual(
      recordedStaticTimeline(),
    );
    const { replay } = await vardorvisScene(frames);
    expect(staticTimeline(replay, axeTick, staticId)).toEqual(recordedStaticTimeline());
  });

  it('holds the sunk static axe tendril, not a restarted sink or its base pose, while the snapshot that removes it is late', async () => {
    const { frames, tendrilTick } = recordFirstWave();
    const axeTick = tendrilTick + AXE_DELAY_AFTER_TENDRIL_TICKS;
    const staticId = staticIdOf(frames, axeTick);
    const { live } = await vardorvisScene(frames);
    for (let cycle = axeTick * 30; cycle < (axeTick + 1) * 30; cycle++) live(axeTick, cycle);
    for (let frame = 0; frame < 5; frame++) {
      expect(live(axeTick, (axeTick + 1) * 30).poses[staticId], `late frame ${frame}`).toEqual({
        seqId: 10336,
        frame: 2,
      });
    }
    expect(live(axeTick + 1, (axeTick + 1) * 30).drawnNpcs).not.toContain(staticId);
  });

  it("never draws a wave's axes or static axe tendrils with the next wave's tendrils, live, in replay or with late snapshots", async () => {
    const { frames, tendrilTick } = recordFirstWave(AXE_DELAY_AFTER_TENDRIL_TICKS + 8);
    const typeOf = new Map(frames.flatMap((frame) => frame.state.npcs.map((npc) => [npc.id, npc.npcTypeId] as const)));
    const firstWave = new Set(
      frames[tendrilTick + AXE_DELAY_AFTER_TENDRIL_TICKS]?.state.npcs
        .filter((npc) => npc.npcTypeId !== VARDORVIS_NPC_IDS.tendril && npc.id !== VARDORVIS_ID)
        .map((npc) => npc.id),
    );
    expect(firstWave.size).toBeGreaterThan(0);
    const nextTendrils = (drawn: readonly string[]) =>
      drawn.filter((id) => typeOf.get(id) === VARDORVIS_NPC_IDS.tendril && !id.includes(`_${tendrilTick}_`));
    const from = (tendrilTick + AXE_DELAY_AFTER_TENDRIL_TICKS) * 30;
    const to = (tendrilTick + AXE_DELAY_AFTER_TENDRIL_TICKS + 8) * 30;
    const views = {
      live: async () => {
        const { live } = await vardorvisScene(frames);
        return (cycle: number) => live(Math.floor(cycle / 30), cycle);
      },
      replay: async () => (await vardorvisScene(frames)).replay,
      // Each tick's first 5 frames still drawn from the previous snapshot, clamped at the boundary.
      late: async () => {
        const { live } = await vardorvisScene(frames);
        return (cycle: number) => {
          const tick = Math.floor(cycle / 30);
          return cycle % 30 < 5 ? live(tick - 1, tick * 30) : live(tick, cycle);
        };
      },
    };
    let sawNextWave = false;
    for (const [name, view] of Object.entries(views)) {
      const observe = await view();
      for (let cycle = from; cycle < to; cycle++) {
        const { drawnNpcs } = observe(cycle);
        if (nextTendrils(drawnNpcs).length === 0) continue;
        sawNextWave = true;
        expect(
          drawnNpcs.filter((id) => firstWave.has(id)),
          `${name} cycle ${cycle}`,
        ).toEqual([]);
      }
    }
    expect(sawNextWave).toBe(true);
  });
});
