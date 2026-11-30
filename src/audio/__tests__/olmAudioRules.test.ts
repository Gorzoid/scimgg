import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EncounterVisualEvent } from '../../core/events/encounterVisual';
import { OLM_PHASE_ANIM_EVENT } from '../../encounters/greatOlm/constants';
import { OLM_SPOTANIMS } from '../../npcs/olm/constants';
import { AudioEngine } from '../AudioEngine';
import { EventAudioPlayer } from '../EventAudioPlayer';
import { olmAudioRules } from '../olmAudioRules';

afterEach(() => vi.restoreAllMocks());

function createPlayer() {
  const engine = new AudioEngine();
  const playSpy = vi.spyOn(engine, 'play').mockImplementation(() => undefined);
  const player = new EventAudioPlayer(engine, olmAudioRules);
  return { player, playSpy };
}

describe('olmAudioRules', () => {
  it('plays area sounds for Magic, Ranged, and Prayer Sphere projectiles', () => {
    const { player, playSpy } = createPlayer();

    // Magic auto (1339) -> 3749 delayed 12 cycles (240ms) at area range 13
    const magicEvent: EncounterVisualEvent = {
      type: 'encounter_visual',
      eventId: 1,
      tick: 10,
      animations: [],
      graphics: [],
      projectiles: [
        {
          spotAnimId: OLM_SPOTANIMS.magicAuto,
          sourcePosition: [40.5, 44.5],
          target: { kind: 'tile', position: [35, 44] },
          startDelayCycles: 32,
          endDelayCycles: 66,
          slope: 5,
          startOffset: 0,
          startHeight: 340,
          endHeight: 160,
        },
      ],
    };
    player.onEvents([magicEvent], [35, 44]);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(playSpy).toHaveBeenCalledWith(
      3749,
      expect.objectContaining({ channel: 'area', delayMs: 240 }),
      'event:encounter_visual',
    );

    // Ranged auto (1340) and Prayer Spheres (1341/1343/1345) -> area sound 1784
    playSpy.mockClear();
    const sphereEvent: EncounterVisualEvent = {
      type: 'encounter_visual',
      eventId: 2,
      tick: 14,
      animations: [],
      graphics: [],
      projectiles: [
        {
          spotAnimId: OLM_SPOTANIMS.magicSphere,
          sourcePosition: [40.5, 44.5],
          target: { kind: 'tile', position: [35, 44] },
          startDelayCycles: 32,
          endDelayCycles: 180,
          slope: 5,
          startOffset: 0,
          startHeight: 340,
          endHeight: 160,
        },
      ],
    };
    player.onEvents([sphereEvent], [35, 44]);
    expect(playSpy.mock.calls.map(([id, opts]) => [id, opts?.channel])).toEqual([[1784, 'area']]);
  });

  it('plays phase rise and fall sounds', () => {
    const { player, playSpy } = createPlayer();

    player.onEvents(
      [
        { eventId: 21, tick: 41, type: OLM_PHASE_ANIM_EVENT, kind: 'fall', position: [38, 42] },
        { eventId: 22, tick: 76, type: OLM_PHASE_ANIM_EVENT, kind: 'rise', position: [23, 42] },
      ],
      [33, 44],
    );

    expect(playSpy.mock.calls.map(([id, opts]) => [id, opts?.channel])).toEqual([
      [3405, 'area'],
      [3405, 'area'],
      [1021, 'area'],
    ]);
  });
});
