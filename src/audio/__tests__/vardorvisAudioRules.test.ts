import { describe, expect, it, vi } from 'vitest';
import { encounterAudioRules } from '../../encounters/presentationModules';
import {
  VARDORVIS_SERVER_SOUND_SHAPES,
  type VardorvisServerSoundId,
} from '../../encounters/vardorvis/__tests__/fixtures/vardorvisSoundCapture';
import type { VardorvisAudioCue } from '../../encounters/vardorvis/audioCues';
import { VARDORVIS_AUDIO_EVENT } from '../../types/vardorvis';
import type { AudioEngine } from '../AudioEngine';
import { EventAudioPlayer } from '../EventAudioPlayer';
import { FRAME_SOUND_IDS } from '../frameSoundManifest';
import { vardorvisAudioRules } from '../vardorvisAudioRules';

// The recorded cause of each server sound (docs/architecture/audio-sound-ids.md, Vardorvis), in record order.
const CUE_IDS: Record<VardorvisAudioCue, readonly VardorvisServerSoundId[]> = {
  wallRise: [7088, 3906],
  wallFall: [7155],
  tendrilSpawn: [7078],
  axeSpawnHit: [7083],
  axeHit: [7081, 7083],
  bossHit: [7139],
  magicHeadLaunch: [277],
  rangedHeadLaunch: [3539],
  headImpact: [4015],
  spikeWarning: [7154],
  spikeLand: [7109, 7145],
  strangleStart: [565],
  strangleOpen: [7099],
  sporeDestroyed: [7104],
  strangleEscape: [2414],
  strangleFail: [7086],
};

const PLAYER: [number, number] = [42, 25];

function played(cue: VardorvisAudioCue, position?: [number, number]) {
  const play = vi.fn();
  const player = new EventAudioPlayer({ play } as unknown as AudioEngine, vardorvisAudioRules);
  player.onEvents(
    [{ type: VARDORVIS_AUDIO_EVENT, eventId: 1, tick: 10, cue, ...(position ? { position } : {}) }],
    PLAYER,
  );
  return play.mock.calls.map(([id, options]) => ({
    id: id as number,
    channel: options.channel as string,
    delayMs: (options.delayMs ?? 0) as number,
    volume: options.volume as number,
  }));
}

describe('Vardorvis audio', () => {
  it('plays the recorded ids for each cue, bare or positioned with the recorded range and delay', () => {
    for (const [cue, ids] of Object.entries(CUE_IDS) as [VardorvisAudioCue, VardorvisServerSoundId[]][]) {
      const sounds = played(cue, PLAYER);
      expect(
        sounds.map(({ id }) => id),
        cue,
      ).toEqual(ids);
      for (const sound of sounds) {
        const shape = VARDORVIS_SERVER_SOUND_SHAPES[sound.id as VardorvisServerSoundId];
        expect(sound.channel, `${cue} ${sound.id}`).toBe(shape.kind === 'area' ? 'area' : 'sfx');
        expect(sound.delayMs, `${cue} ${sound.id}`).toBe(shape.delayCycles * 20);
        expect(sound.volume, `${cue} ${sound.id}`).toBe(1);
      }
    }
  });

  it('attenuates only the area sounds, over their recorded 10-tile range', () => {
    // 9 tiles away: inside the range, so quieter but audible; 11 away: silent, as an area sound past its range.
    const near: [number, number] = [PLAYER[0] + 9, PLAYER[1]];
    const far: [number, number] = [PLAYER[0] + 11, PLAYER[1]];
    for (const cue of ['bossHit', 'spikeWarning'] as const) {
      const [sound] = played(cue, near);
      expect(sound.volume).toBeGreaterThan(0);
      expect(sound.volume).toBeLessThan(1);
      expect(played(cue, far)).toEqual([]);
    }
    // The landing's 7109 is the area sound; 7145 is bare and plays at full volume wherever the spikes are.
    expect(played('spikeLand', far).map(({ id, volume }) => [id, volume])).toEqual([[7145, 1]]);
  });

  it('covers every recorded server sound, and none of them is a frame sound the cache already plays', () => {
    const ruleIds = new Set(Object.values(CUE_IDS).flat());
    expect([...ruleIds].sort()).toEqual(Object.keys(VARDORVIS_SERVER_SOUND_SHAPES).map(Number).sort());
    expect([...ruleIds].filter((id) => FRAME_SOUND_IDS.includes(id))).toEqual([]);
  });

  it('is in the encounter rules the app preloads', () => {
    expect(encounterAudioRules()).toContain(vardorvisAudioRules);
    const player = new EventAudioPlayer(null as never, vardorvisAudioRules);
    expect(player.getAllSoundIds().sort()).toEqual(Object.keys(VARDORVIS_SERVER_SOUND_SHAPES).map(Number).sort());
  });

  it('ignores an unknown cue', () => {
    expect(played('nope' as VardorvisAudioCue)).toEqual([]);
  });
});
