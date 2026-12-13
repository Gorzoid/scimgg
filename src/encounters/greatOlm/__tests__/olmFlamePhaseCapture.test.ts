import { describe, expect, it } from 'vitest';
import type { TimedSound } from '../../../audio/EventAudioPlayer';
import { olmAudioRules } from '../../../audio/olmAudioRules';
import { getArenaConfig } from '../../../core/constants';
import type { NpcProjectileCue } from '../../../core/events/encounterVisual';
import type { GameEvent } from '../../../core/events/types';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { OLM_FIRE_WALL_NPC_ID, OLM_SEQS, OLM_SPOTANIMS } from '../../../npcs/olm/constants';
import type { Coordinate } from '../../../types/simulation';
import {
  lateralOffset,
  OLM_ARENA_RECT,
  OLM_FIRE_DOUSED_EVENT,
  type OlmHeadDirection,
  type OlmSide,
  olmMouthTile,
} from '../constants';
import {
  type CapturedProjectile,
  DEEP_BURN_CASTS,
  DEEP_BURN_DISSIPATE_LINE,
  DEEP_BURN_LAND_LINE,
  DEEP_BURN_LAUNCH_SOUND,
  DEEP_BURN_PROJECTILE,
  DEEP_BURN_PULSE,
  DOUSE_LINE,
  DOUSE_SOUND,
  FLAME_WALL_CASTS,
  FLAME_WALL_SOUND,
} from './fixtures/olmFlamePhaseCapture';
import {
  chatLinesOf,
  createOlmHazardEngine,
  graphicsOf,
  olmState,
  projectilesOf,
  restoreArenaGlobalsAfterEach,
} from './olmTestHelpers';

restoreArenaGlobalsAfterEach();

const EMPOWERED_SEQS: ReadonlySet<number> = new Set(Object.values(OLM_SEQS.headEmpowered));
const sameTile = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];
const isWalkable = ([x, y]: readonly number[]): boolean => getArenaConfig().walkableTiles?.has(`${x},${y}`) === true;
const fireTilesOf = (engine: SimulationEngine): Coordinate[] =>
  engine
    .getState()
    .npcs.filter((npc) => npc.npcTypeId === OLM_FIRE_WALL_NPC_ID)
    .map((npc) => [...npc.position] as Coordinate)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const mouthCenter = ([x, y]: Coordinate): Coordinate => [x + 0.5, y + 0.5];

/** A cue as the fixture records it: its tiles (the source's center floored), cycles, slope and heights. */
function asCaptured(cue: NpcProjectileCue): CapturedProjectile {
  if (cue.target.kind !== 'tile') throw new Error('Expected a tile target');
  return [
    [Math.floor(cue.sourcePosition[0]), Math.floor(cue.sourcePosition[1])],
    [...cue.target.position],
    cue.startDelayCycles,
    cue.endDelayCycles,
    cue.slope,
    cue.startHeight,
    cue.endHeight,
  ];
}

/** Every sound Olm's rules play for the events, each with its own position, range and channel. */
function soundsOf(events: readonly GameEvent[]) {
  return events.flatMap((event) => {
    const resolve = olmAudioRules[event.type]?.resolve;
    if (typeof resolve !== 'function') return [];
    const result = resolve(event);
    if (result.kind !== 'play') return [];
    const values = Array.isArray(result.sound) ? result.sound : [result.sound];
    return values.map((value) => {
      const sound: TimedSound = typeof value === 'number' ? { id: value } : value;
      const position = sound.position ?? result.position ?? null;
      return {
        id: sound.id,
        delayCycles: sound.delayCycles ?? 0,
        position,
        range: sound.range ?? result.range ?? null,
        channel: sound.channel ?? result.channel ?? (position ? 'area' : 'sfx'),
      };
    });
  });
}

/**
 * The first cast that launches `spotAnimId` with the player on `playerTile` and the head facing the
 * captured mouth at the start of its tick, in the captured phase (Phase 3 for the empowered head's seqs).
 * While the head faces elsewhere the player turns it from 7 rows off the mouth's on its side, a tile
 * only that view takes in (rows 37 and 51 also keep the walls off the way back).
 */
function castFrom(
  { side, headSeq, playerTile, mouth }: { side: OlmSide; headSeq: number; playerTile: Coordinate; mouth: Coordinate },
  spotAnimId: number,
) {
  const s = Math.sign(lateralOffset(side, mouth[1]));
  const direction: OlmHeadDirection = s > 0 ? 'RIGHT' : s < 0 ? 'LEFT' : 'MIDDLE';
  expect(olmMouthTile(side, direction)).toEqual(mouth);
  const primeY = side === 'east' ? OLM_ARENA_RECT.centerY - 7 * s : OLM_ARENA_RECT.centerY + 7 * s;
  const prime: Coordinate | null = s === 0 ? null : [playerTile[0], primeY];
  const phase = EMPOWERED_SEQS.has(headSeq) ? '3' : '1';
  const engine = createOlmHazardEngine(
    { olmAttacks: true, olmSpecials: true, olmElement: 'flame', olmSide: side, olmStartPhase: phase },
    playerTile,
    1,
  );
  for (let t = 0; t < 1500; t++) {
    const facing = olmState(engine).headDirection === direction;
    const ready = facing && sameTile(engine.getState().playerPosition, playerTile);
    engine.advanceTick(prime && !facing ? prime : playerTile);
    const cues = projectilesOf(engine.getLastTickEvents(), spotAnimId);
    if (ready && cues.length > 0) return { engine, castTick: engine.currentTick, cues };
  }
  throw new Error(`No ${spotAnimId} cast from ${playerTile}`);
}

describe('Great Olm Flame phase against the scale-1 captures', () => {
  // Each cast is replayed in the simulator: the player on the captured tile, the head turned as captured.
  describe.each(FLAME_WALL_CASTS)('Flame Wall $source ($side)', (cast) => {
    const mouth = cast.lead[0][0];

    it('sends the captured 2 lead and 18 wave projectiles, and its sound from the mouth', () => {
      const { engine, castTick, cues } = castFrom({ ...cast, mouth }, OLM_SPOTANIMS.fireWallTravel1);
      const events = engine.getLastTickEvents();
      expect(olmState(engine).head).toMatchObject({ seqId: cast.headSeq, seqStartTick: castTick });
      expect(cues.map(asCaptured)).toEqual(cast.lead);
      expect(projectilesOf(events, OLM_SPOTANIMS.fireWallTravel2).map(asCaptured)).toEqual(cast.waves);
      expect(soundsOf(events).filter((sound) => sound.id === FLAME_WALL_SOUND.id)).toEqual([
        { ...FLAME_WALL_SOUND, position: mouthCenter(mouth), channel: 'area' },
      ]);
    });

    it(`blocks, spawns its Fires (${OLM_FIRE_WALL_NPC_ID}) and ends at the captured offsets, in the late timing`, () => {
      const { engine, castTick } = castFrom({ ...cast, mouth }, OLM_SPOTANIMS.fireWallTravel1);
      // The simulator keeps the late timing; an early cast came a tick sooner each (fixture header).
      const shift = cast.timing === 'late' ? 0 : 1;
      const blockFrom = cast.blockOffset + shift;
      const firesFrom = cast.fireOffset + shift;
      const end = cast.expiryOffset + shift;
      for (let offset = 1; offset <= end; offset++) {
        engine.advanceTick(cast.playerTile);
        expect(engine.currentTick - castTick).toBe(offset);
        const blocked = cast.fireTiles.filter((tile) => !isWalkable(tile));
        expect(blocked, `T + ${offset}`).toEqual(offset >= blockFrom && offset < end ? cast.fireTiles : []);
        expect(fireTilesOf(engine), `T + ${offset}`).toEqual(offset >= firesFrom && offset < end ? cast.fireTiles : []);
      }
    });

    it('douses with the captured line and splash, the tile open a tick later and the Fire gone the tick after', () => {
      const { douse } = cast;
      expect([douse.openOffset - douse.lineOffset, douse.despawnOffset - douse.lineOffset]).toEqual([1, 2]);
      expect(douse.lineOffset - douse.clickOffset).toBeLessThanOrEqual(1);

      const engine = createOlmHazardEngine({ olmSide: cast.side, olmSpecials: false }, douse.playerTile, 1);
      engine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-flame-wall' });
      for (let t = 0; t < 4; t++) engine.advanceTick(douse.playerTile);
      const fire = engine
        .getState()
        .npcs.find((npc) => npc.npcTypeId === OLM_FIRE_WALL_NPC_ID && sameTile(npc.position, douse.fire));
      if (!fire) throw new Error(`No Fire on ${douse.fire}`);
      engine.applyAction({ type: 'npcInteraction', targetId: fire.id });
      const clickTick = engine.currentTick + 1;
      let lineTick = -1;
      for (let t = 0; t < 4 && lineTick < 0; t++) {
        engine.advanceTick(douse.playerTile);
        const events = engine.getLastTickEvents();
        if (!chatLinesOf(events).some((line) => line.text === DOUSE_LINE)) continue;
        lineTick = engine.currentTick;
        expect(events.filter((ev) => ev.type === 'game_message')).toMatchObject([{ kind: 'spam' }]);
        expect(events.filter((ev) => ev.type === OLM_FIRE_DOUSED_EVENT)).toMatchObject([{ position: douse.fire }]);
        expect(soundsOf(events)).toEqual([{ ...DOUSE_SOUND, position: douse.fire, channel: 'area' }]);
      }
      // On the click's tick, as captured; from a diagonal tile the simulator steps beside the Fire first
      // (fixture header).
      expect(lineTick).toBe(clickTick);
      const diagonal = douse.playerTile[0] !== douse.fire[0] && douse.playerTile[1] !== douse.fire[1];
      const at = engine.getState().playerPosition;
      expect(sameTile(at, douse.playerTile)).toBe(!diagonal);
      expect(Math.abs(at[0] - douse.fire[0]) + Math.abs(at[1] - douse.fire[1])).toBe(1);
      // Line + 1: the tile is open, the Fire still stands; line + 2: the Fire is gone.
      engine.advanceTick(engine.getState().playerPosition);
      expect(isWalkable(douse.fire)).toBe(true);
      expect(fireTilesOf(engine)).toContainEqual(douse.fire);
      engine.advanceTick(engine.getState().playerPosition);
      expect(fireTilesOf(engine)).not.toContainEqual(douse.fire);
    });
  });

  describe.each(DEEP_BURN_CASTS)('Deep Burn $source ($side)', (burn) => {
    it('flies, lands, pulses and dissipates at the captured offsets, with its sounds', () => {
      const { engine, castTick, cues } = castFrom(burn, OLM_SPOTANIMS.burnProjectile);
      const castEvents = engine.getLastTickEvents();
      expect(olmState(engine).head).toMatchObject({ seqId: burn.headSeq, seqStartTick: castTick });
      expect(cues).toMatchObject([
        {
          sourcePosition: mouthCenter(burn.mouth),
          target: { kind: 'actor' },
          startDelayCycles: DEEP_BURN_PROJECTILE.startCycles,
          endDelayCycles: burn.endDelayCycles,
          slope: DEEP_BURN_PROJECTILE.slope,
          startHeight: burn.startHeight,
          endHeight: DEEP_BURN_PROJECTILE.endHeight,
        },
      ]);
      expect(soundsOf(castEvents).filter((sound) => sound.id === DEEP_BURN_LAUNCH_SOUND.id)).toEqual([
        { ...DEEP_BURN_LAUNCH_SOUND, position: mouthCenter(burn.mouth), channel: 'area' },
      ]);

      const landed: number[] = [];
      const pulses: number[] = [];
      const pulseSounds: number[] = [];
      const dissipated: number[] = [];
      while (engine.currentTick < castTick + burn.dissipateOffset + 8) {
        engine.advanceTick(burn.playerTile);
        const offset = engine.currentTick - castTick;
        const events = engine.getLastTickEvents();
        const lines = chatLinesOf(events).map((line) => line.text);
        if (lines.includes(DEEP_BURN_LAND_LINE)) landed.push(offset);
        if (lines.includes(DEEP_BURN_DISSIPATE_LINE)) dissipated.push(offset);
        const graphics = graphicsOf(events, DEEP_BURN_PULSE.graphic);
        if (graphics.length > 0) {
          expect(graphics).toMatchObject([
            { target: { kind: 'attached' }, height: DEEP_BURN_PULSE.height, delayCycles: DEEP_BURN_PULSE.delayCycles },
          ]);
          pulses.push(offset);
        }
        const sounds = soundsOf(events).filter((sound) => sound.id === DEEP_BURN_PULSE.sound);
        if (sounds.length > 0) {
          expect(sounds).toEqual([
            { id: DEEP_BURN_PULSE.sound, delayCycles: 0, position: null, range: null, channel: 'sfx' },
          ]);
          pulseSounds.push(offset);
        }
      }
      expect(landed).toEqual([burn.landOffset]);
      expect(pulseSounds).toEqual(burn.pulseOffsets);
      // The simulator shows the graphic on every pulse; the capture has it where recorded.
      expect(pulses).toEqual(burn.pulseOffsets);
      expect(burn.pulseOffsets).toEqual(expect.arrayContaining([...burn.graphicOffsets]));
      expect(dissipated).toEqual([burn.dissipateOffset]);
    });
  });
});
