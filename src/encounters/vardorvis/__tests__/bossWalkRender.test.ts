import { afterEach, describe, expect, it, vi } from 'vitest';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../../core/constants';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import { type ReplayDisplayFrame, ReplayRecorder } from '../../../core/ReplayRecorder';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { getVardorvisState, VARDORVIS_ID, VARDORVIS_NPC_ID } from '../../../npcs/vardorvis/vardorvis';
import { PRIMARY_NPC_ACTOR_ID } from '../../../render/npc/NpcInstanceManager';
import { configureEncounterScene } from '../../../render/scene/encounterSceneBuilder';
import { SceneCompositor } from '../../../render/scene/SceneCompositor';
import { SeqType } from '../../../rs/config/seqtype/SeqType';
import {
  IDENTITY_PROJECTION,
  observeScene,
  SCENE_OPTIONS,
  syntheticNpcAssets,
  VIEWPORT,
} from '../../../test/helpers/sceneObservation';
import type { Coordinate } from '../../../types/simulation';
import { BESIDE_BOSS_TILE } from '../arena';
import { toLocal, VARDORVIS_SEQS } from '../constants';
import { VARDORVIS_RENDER_CONFIG } from '../renderConfig';
import { STRANGLE_CLIPS } from '../strangle';
import { VardorvisEncounter } from '../VardorvisEncounter';

// Cache 2772, NPC 12223: idle 10337 (90 cycles) and walk 10338 (60 cycles), and no run sequence (run -1), so a 2-tile tick plays the walk too, as recorded (pose 10338 on both 1- and 2-tile moves).
const IDLE = 10337;
const WALK = 10338;
// The Strangle's clips (cache 2772): entangle 10342 (60 cycles, frameStep 1, so it holds its last frame), the hold 10343 (30 cycles, frameStep 30, so it loops whole) and the release 10344 (30 cycles, frameStep -1). The mock's clips have 3 frames, so looping whole is a frameStep of 3.
const SEQ_CYCLES: Readonly<Record<number, number>> = {
  [IDLE]: 90,
  [WALK]: 60,
  [VARDORVIS_SEQS.strangleStart]: 60,
  [VARDORVIS_SEQS.strangleHold]: 30,
  [VARDORVIS_SEQS.strangleEnd]: 30,
};
const SEQ_FRAME_STEPS: Readonly<Record<number, number>> = {
  [VARDORVIS_SEQS.strangleStart]: 1,
  [VARDORVIS_SEQS.strangleHold]: 3,
};
const CACHE_INFO = { name: 'osrs', game: 'oldschool', environment: 'live', revision: 242, timestamp: '', size: 0 };

/** Tick by tick, his first swing and then the player running off, which he chases. */
function recordChase(): readonly ReplayDisplayFrame[] {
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
    recorder.recordFrame(
      state.currentTick,
      state.playerPosition,
      state,
      state.currentTick === 0 ? [] : engine.getLastTickEvents(),
    );
  };
  record();
  engine.setAttackTarget(VARDORVIS_ID);
  for (let tick = 1; tick <= 30; tick++) {
    if (tick === 20) engine.setAttackTarget(null);
    engine.advanceTick(tick >= 20 ? [BESIDE_BOSS_TILE[0] - 8, BESIDE_BOSS_TILE[1] - 8] : BESIDE_BOSS_TILE);
    record();
  }
  return recorder.getDisplayFrames();
}

/** Tick by tick at 1,200 health, attacking him from the start tile until he wakes and then standing on `stand` (the start tile by default), until his first dash attack and a few ticks after it. */
function recordDash(stand: Coordinate = BESIDE_BOSS_TILE): readonly ReplayDisplayFrame[] {
  const engine = new SimulationEngine({
    encounter: new VardorvisEncounter(5),
    mechanics: { infiniteHealth: true },
    combatSeed: 42,
    startPos: BESIDE_BOSS_TILE,
  });
  engine.setEquipment({ weapon: 22325 }); // Scythe of vitur
  const recorder = new ReplayRecorder();
  recorder.startRun(engine.getRunConfig());
  const record = () => {
    const state = engine.getState();
    recorder.recordFrame(
      state.currentTick,
      state.playerPosition,
      state,
      state.currentTick === 0 ? [] : engine.getLastTickEvents(),
    );
  };
  record();
  engine.setAttackTarget(VARDORVIS_ID);
  let dashed = -1;
  for (let tick = 1; tick <= 160 && (dashed < 0 || tick <= dashed + 3); tick++) {
    engine.setBossHp(1200);
    const npc = engine['worldState'].getNpc(VARDORVIS_ID);
    const woke = npc !== null && getVardorvisState(npc)?.firstActionTick != null;
    if (woke && stand !== BESIDE_BOSS_TILE) engine.setAttackTarget(null);
    engine.advanceTick(woke ? stand : BESIDE_BOSS_TILE);
    record();
    if (dashed < 0 && engine.getState().npcs.some((npc) => npc.id === VARDORVIS_ID && npc.leapMovement)) dashed = tick;
  }
  return recorder.getDisplayFrames();
}

/** Tick by tick at 1,000 health, attacking him until he wakes and then standing beside him, through his first Strangle (left to fail) and a few ticks after it. Returns the frames and the tick of his entangle clip. */
function recordStrangle(): { frames: readonly ReplayDisplayFrame[]; start: number } {
  for (let seed = 1; seed <= 20; seed++) {
    const engine = new SimulationEngine({
      encounter: new VardorvisEncounter(seed),
      mechanics: { infiniteHealth: true },
      combatSeed: 42,
      startPos: BESIDE_BOSS_TILE,
    });
    engine.setEquipment({ weapon: 22325 }); // Scythe of vitur
    const recorder = new ReplayRecorder();
    recorder.startRun(engine.getRunConfig());
    const record = () => {
      const state = engine.getState();
      recorder.recordFrame(
        state.currentTick,
        state.playerPosition,
        state,
        state.currentTick === 0 ? [] : engine.getLastTickEvents(),
      );
    };
    record();
    engine.setAttackTarget(VARDORVIS_ID);
    let start = -1;
    for (let tick = 1; tick <= 400 && (start < 0 || tick <= start + 10); tick++) {
      const npc = engine['worldState'].getNpc(VARDORVIS_ID);
      if (npc !== null && getVardorvisState(npc)?.firstActionTick != null) {
        engine.setAttackTarget(null);
        engine.setBossHp(1000);
      }
      engine.advanceTick(BESIDE_BOSS_TILE);
      record();
      const entangled = engine
        .getLastTickEvents()
        .some(
          (event) =>
            isEncounterVisualEvent(event) &&
            event.animations.some((cue) => cue.actorId === VARDORVIS_ID && cue.clipId === STRANGLE_CLIPS.start),
        );
      if (start < 0 && entangled) start = tick;
    }
    if (start >= 0) return { frames: recorder.getDisplayFrames(), start };
  }
  throw new Error('No Strangle started');
}

describe('Vardorvis running his chase on screen', () => {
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
    const { loader, animation } = syntheticNpcAssets((id) => (id === VARDORVIS_NPC_ID ? 2 : 1));
    const loadNpcType = loader.loadNpcType.bind(loader);
    vi.spyOn(loader, 'loadNpcType').mockImplementation((id) => {
      const type = loadNpcType(id);
      if (type && id === VARDORVIS_NPC_ID) {
        type.idleSeqId = IDLE;
        type.walkSeqId = WALK;
      }
      return type;
    });
    vi.spyOn(animation, 'loadSeqType').mockImplementation((id) => {
      const sequence = new SeqType(id, CACHE_INFO as never);
      const third = (SEQ_CYCLES[id] ?? 30) / 3;
      sequence.frameIds = [10, 11, 12];
      sequence.frameLengths = [third, third, third];
      sequence.frameStep = SEQ_FRAME_STEPS[id] ?? -1;
      return sequence;
    });
    await scene.loadNpc(loader, animation);
    const context = {
      speedMultiplier: 1,
      interaction: { hoveredTile: null, targetTile: null },
      options: SCENE_OPTIONS,
    };
    /** Tick `tick`'s snapshot drawn at `cycle`: his sequence and the south-west corner he is drawn at. */
    const draw = (tick: number, cycle: number) => {
      const frame = frames[tick];
      if (!frame) throw new RangeError(`No frame for tick ${tick}`);
      const observed = observeScene(
        scene,
        scene.build(
          { ...context, simulationState: frame.state, events: frame.events, interpolatedTick: cycle / 30 },
          IDENTITY_PROJECTION,
          VIEWPORT,
        ),
      );
      const position = scene['npcInstanceManager'].getVisualPosition(PRIMARY_NPC_ACTOR_ID);
      return { seqId: observed.poses[PRIMARY_NPC_ACTOR_ID]?.seqId, position };
    };
    /** His base track's sequence, the pose under any clip, and the orientation he is drawn at. */
    const manager = () => ({
      facing: (): number | undefined => scene['npcInstanceManager'].getPrimaryNpcSmoothedFacingAngle(),
      baseSeqId: (): number | undefined =>
        scene['npcInstanceManager']['instanceRegistry'].get(PRIMARY_NPC_ACTOR_ID)?.animController?.['baseTrack']?.clip
          .seqId,
    });
    return Object.assign(draw, { manager });
  }

  it('covers both tiles of a 2-tile tick across the tick with his walk, the middle tile at half way', async () => {
    const frames = recordChase();
    const live = await vardorvisScene(frames);
    const runTicks = frames
      .map((frame, tick) => ({ tick, npc: frame.state.npcs.find((npc) => npc.id === VARDORVIS_ID) }))
      .filter(({ npc }) => npc?.movementPath?.length === 2);
    expect(runTicks.length).toBeGreaterThanOrEqual(2);
    for (let cycle = 19 * 30; cycle < 30 * 30; cycle++) live(Math.floor(cycle / 30), cycle);
    const seqsByTick: (number | undefined)[][] = [];
    for (const { tick, npc } of runTicks) {
      if (!npc?.movementPath) throw new Error('No path');
      const [middle, end] = npc.movementPath as [Coordinate, Coordinate];
      const start = npc.previousPosition;
      const sampled = [0, 15, 30].map((offset) => live(tick, tick * 30 + offset));
      // A swing that starts on the tick plays over the walk (the recording shows 10340 over pose 10338 while he moves); he never slides in his idle.
      expect(sampled.every(({ seqId }) => seqId === WALK || seqId === VARDORVIS_SEQS.melee)).toBe(true);
      expect(sampled.map(({ position }) => position)).toEqual([start, middle, end]);
      seqsByTick.push(sampled.map(({ seqId }) => seqId));
    }
    expect(seqsByTick).toContainEqual([WALK, WALK, WALK]);
  });

  it('draws a dash as one straight leap over the tick, under his idle and never his walk (the recorded 10341 leap)', async () => {
    const frames = recordDash();
    const live = await vardorvisScene(frames);
    const dashTick = frames.findIndex((frame) =>
      frame.state.npcs.some((npc) => npc.id === VARDORVIS_ID && npc.leapMovement),
    );
    expect(dashTick).toBeGreaterThan(0);
    const npc = frames[dashTick]?.state.npcs.find(({ id }) => id === VARDORVIS_ID);
    if (!npc) throw new Error('No boss');
    const [x0, y0] = npc.previousPosition;
    const [x1, y1] = npc.position;
    // A crossing leap of more than one tile, which a run through tiles would bend (diagonal first, then straight).
    expect(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))).toBeGreaterThan(1);
    expect(x1 !== x0 && y1 !== y0).toBe(true);
    for (let cycle = (dashTick - 2) * 30; cycle < dashTick * 30; cycle++) live(Math.floor(cycle / 30), cycle);
    const manager = live.manager();
    for (const offset of [0, 5, 10, 15, 20, 25, 30]) {
      const { seqId, position } = live(dashTick, dashTick * 30 + offset);
      const fraction = offset / 30;
      // On the line from his start to his landing, at linear progress through the tick.
      expect(position, `cycle +${offset}`).toEqual([x0 + (x1 - x0) * fraction, y0 + (y1 - y0) * fraction]);
      // The dash clip over his idle base: his walk never shows, not even under the clip.
      expect(seqId === VARDORVIS_SEQS.dash || seqId === IDLE, `cycle +${offset}: ${seqId}`).toBe(true);
      expect(manager.baseSeqId(), `cycle +${offset}`).toBe(IDLE);
    }
  });

  it("turns to a hop's bearing at his rotation speed on the dash tick, not snapping, and holds it (the recorded turn on the hops)", async () => {
    // The player on the east edge tile beside him, so his dart is a hop north (1024) while he faced them east.
    const frames = recordDash(toLocal([1134, 3422]));
    const live = await vardorvisScene(frames);
    const dashTick = frames.findIndex((frame) =>
      frame.state.npcs.some((npc) => npc.id === VARDORVIS_ID && npc.leapMovement),
    );
    const npc = frames[dashTick]?.state.npcs.find(({ id }) => id === VARDORVIS_ID);
    if (!npc) throw new Error('No boss');
    const bearing = npc.facingAngle;
    expect(bearing).toBe(1024);
    expect(npc.position[1] - npc.previousPosition[1]).toBe(1);
    const manager = live.manager();
    for (let cycle = (dashTick - 3) * 30; cycle < dashTick * 30; cycle++) live(Math.floor(cycle / 30), cycle);
    const angles: number[] = [];
    for (let offset = 0; offset <= 29; offset++) {
      live(dashTick, dashTick * 30 + offset);
      angles.push(manager.facing() ?? Number.NaN);
    }
    const gap = (a: number, b: number) => Math.abs(((a - b + 3072) % 2048) - 1024);
    // He faced the player before the dart, off the leap's bearing, and turns at 32 units a cycle at most.
    expect(gap(angles[0], bearing), JSON.stringify(angles)).toBeGreaterThan(0);
    for (let i = 1; i < angles.length; i++)
      expect(gap(angles[i], angles[i - 1]), JSON.stringify(angles)).toBeLessThanOrEqual(32);
    expect(angles.at(-1), JSON.stringify(angles)).toBe(bearing);
  });

  it('stays in his Strangle pose from the entangle to the end of the release, even while a tick is late', async () => {
    const { frames, start } = recordStrangle();
    const live = await vardorvisScene(frames);
    const cuesAt = (tick: number) =>
      (frames[tick]?.events ?? [])
        .filter(isEncounterVisualEvent)
        .flatMap((event) => event.animations)
        .filter((cue) => cue.actorId === VARDORVIS_ID)
        .map((cue) => cue.clipId);
    // Left to fail: the entangle, the hold from the open, and the release on the window's last tick (A2 1529, 1531 and 1534).
    const release = start + 5;
    expect(cuesAt(start)).toEqual([STRANGLE_CLIPS.start]);
    expect(cuesAt(start + 2)).toEqual([STRANGLE_CLIPS.hold]);
    expect(cuesAt(release)).toEqual([STRANGLE_CLIPS.end]);
    for (let cycle = (start - 2) * 30; cycle < start * 30; cycle++) live(Math.floor(cycle / 30), cycle);
    const strangleSeqs = new Set<number | undefined>([
      VARDORVIS_SEQS.strangleStart,
      VARDORVIS_SEQS.strangleHold,
      VARDORVIS_SEQS.strangleEnd,
    ]);
    const shown: string[] = [];
    for (let tick = start; tick <= release; tick++) {
      for (let offset = 0; offset < 30; offset++) {
        const { seqId } = live(tick, tick * 30 + offset);
        if (!strangleSeqs.has(seqId)) shown.push(`${tick * 30 + offset}: ${seqId}`);
      }
      // The live view holds a tick's snapshot at the tick boundary until the next one lands (`tickProgress` is clamped to 1), with his clip played to its end: the entangle and the hold loop on there rather than drop him into his idle.
      const { seqId } = live(tick, (tick + 1) * 30);
      if (tick < release && !strangleSeqs.has(seqId)) shown.push(`late ${(tick + 1) * 30}: ${seqId}`);
    }
    expect(shown).toEqual([]);
    // The release ends the loop: he is back in his idle once it has played.
    expect(live(release + 1, (release + 1) * 30 + 1).seqId).toBe(IDLE);
  });

  it('walks a 1-tile tick over the whole tick too', async () => {
    const frames = recordChase();
    const live = await vardorvisScene(frames);
    const stepTick = frames.findIndex((frame, tick) => {
      const npc = frame.state.npcs.find(({ id }) => id === VARDORVIS_ID);
      return (
        tick > 19 &&
        npc &&
        !npc.movementPath &&
        (npc.position[0] !== npc.previousPosition[0] || npc.position[1] !== npc.previousPosition[1])
      );
    });
    expect(stepTick).toBeGreaterThan(0);
    const npc = frames[stepTick]?.state.npcs.find(({ id }) => id === VARDORVIS_ID);
    if (!npc) throw new Error('No boss');
    const [x0, y0] = npc.previousPosition;
    const [x1, y1] = npc.position;
    const sampled = [0, 15, 30].map((offset) => live(stepTick, stepTick * 30 + offset));
    expect(sampled.map(({ seqId }) => seqId)).toEqual([WALK, WALK, WALK]);
    expect(sampled.map(({ position }) => position)).toEqual([
      [x0, y0],
      [(x0 + x1) / 2, (y0 + y1) / 2],
      [x1, y1],
    ]);
  });
});
