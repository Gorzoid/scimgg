import { afterEach, describe, expect, it, vi } from 'vitest';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../../core/constants';
import { type ReplayDisplayFrame, ReplayRecorder } from '../../../core/ReplayRecorder';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { HEAD_LAUNCH_DELAY_CYCLES, HEAD_SPOTANIMS, VARDORVIS_HEAD_NPC_ID } from '../../../npcs/vardorvis/head';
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
import { VARDORVIS_RENDER_CONFIG } from '../renderConfig';
import { VardorvisEncounter } from '../VardorvisEncounter';

// The head's rise, scream and sink, 10348 (cache 2772): 90 client cycles, the head's whole life.
const HEAD_SEQ = 10348;
const HEAD_SEQ_CYCLES = 90;
const CACHE_INFO = { name: 'osrs', game: 'oldschool', environment: 'live', revision: 242, timestamp: '', size: 0 };
const PROJECTILES = new Set<number>(Object.values(HEAD_SPOTANIMS).map(({ projectile }) => projectile));

/** A run recorded tick by tick, at 1,100 health, until two ticks after its first head lands; and that head's spawn tick and id. */
function recordFirstHead(): { frames: readonly ReplayDisplayFrame[]; spawnTick: number; headId: string } {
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
  let awake = false;
  let head: { spawnTick: number; headId: string } | null = null;
  for (let guard = 0; guard < 200; guard++) {
    if (awake) engine.setBossHp(1100);
    engine.advanceTick(BESIDE_BOSS_TILE);
    const boss = engine['worldState'].getNpc(VARDORVIS_ID);
    if (!awake && boss && getVardorvisState(boss)?.firstActionTick != null) {
      engine.setAttackTarget(null);
      awake = true;
    }
    const state = record();
    const spawned = state.npcs.find((npc) => npc.npcTypeId === VARDORVIS_HEAD_NPC_ID);
    if (!head && spawned) head = { spawnTick: state.currentTick, headId: spawned.id };
    if (head && state.currentTick >= head.spawnTick + 5) break;
  }
  if (!head) throw new Error('No head');
  return { frames: recorder.getDisplayFrames(), ...head };
}

describe("Vardorvis' Head on screen", () => {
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
    const { loader, animation } = syntheticNpcAssets();
    // The cache type's own idle is the same 10348; the synthetic type has none.
    const loadNpcType = loader.loadNpcType.bind(loader);
    vi.spyOn(loader, 'loadNpcType').mockImplementation((id) => {
      const type = loadNpcType(id);
      if (type && id === VARDORVIS_HEAD_NPC_ID) type.idleSeqId = HEAD_SEQ;
      return type;
    });
    vi.spyOn(animation, 'loadSeqType').mockImplementation((id) => {
      const sequence = new SeqType(id, CACHE_INFO as never);
      const third = (id === HEAD_SEQ ? HEAD_SEQ_CYCLES : 30) / 3;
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
    const live = (tick: number, cycle: number) => {
      const frame = frames[tick];
      if (!frame) throw new RangeError(`No frame for tick ${tick}`);
      return build({ ...context, simulationState: frame.state, events: frame.events, interpolatedTick: cycle / 30 });
    };
    return {
      live: (cycle: number) => live(Math.floor(cycle / 30), cycle),
      /** Tick `tick`'s snapshot drawn at `cycle`, for a snapshot that lands late. */
      liveAt: live,
      replay: (cycle: number) => build({ ...context, ...replayContextAt(frames, cycle, false) }),
    };
  }

  /** The head's pose on each cycle of its life from its spawn tick. */
  function headTimeline(observe: (cycle: number) => SceneObservation, spawnTick: number, headId: string): string[] {
    const shown: string[] = [];
    for (let cycle = spawnTick * 30; cycle < spawnTick * 30 + HEAD_SEQ_CYCLES; cycle++) {
      const { drawnNpcs, poses } = observe(cycle);
      const pose = poses[headId];
      shown.push(
        `${cycle - spawnTick * 30}: ${drawnNpcs.includes(headId) ? (pose ? `${pose.seqId}/${pose.frame}` : 'unanimated') : 'no head'}`,
      );
    }
    return shown;
  }

  /** Recorded (A2 150 to 153: pose 10348 frames 1, 30, 60 and 89 on the four snapshots): the head plays 10348 once from its spawn over its 90-cycle life. */
  const recordedTimeline = () =>
    Array.from({ length: HEAD_SEQ_CYCLES }, (_, cycle) => `${cycle}: ${HEAD_SEQ}/${Math.floor(cycle / 30)}`);

  it('declares the head a one-shot rise from its spawn with no looping idle', () => {
    const head = VARDORVIS_RENDER_CONFIG.preloadNpcTypes?.find((npc) => npc.npcTypeId === VARDORVIS_HEAD_NPC_ID);
    expect(head).toMatchObject({ idleSeqId: -1, spawnSeqId: HEAD_SEQ, holdFinishedClips: true });
  });

  it('plays its rise from the spawn tick, so the projectile leaves it 15 cycles in, live and in replay', async () => {
    const { frames, spawnTick, headId } = recordFirstHead();
    for (const view of ['live', 'replay'] as const) {
      const scene = await vardorvisScene(frames);
      // Both views start a tick early, so the head is first met on its spawn tick, as live play does.
      for (let cycle = (spawnTick - 1) * 30; cycle < spawnTick * 30; cycle++) scene[view](cycle);
      expect.soft(headTimeline(scene[view], spawnTick, headId), view).toEqual(recordedTimeline());
    }
  });

  it('starts the projectile on the head: its tile centre, 15 cycles after the spawn', async () => {
    const { frames, spawnTick, headId } = recordFirstHead();
    const head = frames[spawnTick]?.state.npcs.find((npc) => npc.id === headId);
    if (!head) throw new Error('No head');
    const { live } = await vardorvisScene(frames);
    const start = spawnTick * 30;
    let first: { cycle: number; at: readonly number[] } | null = null;
    for (let cycle = start - 30; cycle < start + 60 && !first; cycle++) {
      const flight = live(cycle).effects.find((effect) => PROJECTILES.has(effect.spotAnimId));
      if (flight) first = { cycle, at: flight.at };
    }
    expect(first?.cycle).toBe(start + HEAD_LAUNCH_DELAY_CYCLES);
    expect(first?.at.slice(0, 2)).toEqual([head.position[0] + 0.5, head.position[1] + 0.5]);
  });

  it('holds the end of its sink, not a restarted rise, while the snapshot that removes it is late', async () => {
    const { frames, spawnTick, headId } = recordFirstHead();
    const { live, liveAt } = await vardorvisScene(frames);
    const lastTick = spawnTick + 2;
    for (let cycle = (spawnTick - 1) * 30; cycle < (lastTick + 1) * 30; cycle++) live(cycle);
    for (let frame = 0; frame < 5; frame++) {
      expect(liveAt(lastTick, (lastTick + 1) * 30).poses[headId], `late frame ${frame}`).toEqual({
        seqId: HEAD_SEQ,
        frame: 2,
      });
    }
    expect(liveAt(lastTick + 1, (lastTick + 1) * 30).drawnNpcs).not.toContain(headId);
  });
});
