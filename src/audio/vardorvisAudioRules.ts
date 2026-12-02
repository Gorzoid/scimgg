import type { VardorvisAudioCue } from '../encounters/vardorvis/audioCues';
import { VARDORVIS_AUDIO_EVENT } from '../types/vardorvis';
import { coordinateFrom, play, type SoundRule, silent, type TimedSound } from './EventAudioPlayer';

/**
 * Awakened Vardorvis's server-played sounds. Each cue's ids, delays and ranges are read off the recordings (the `vardorvisSoundCapture.ts` fixture; derivation in docs/architecture/audio-sound-ids.md, Vardorvis), and the names are RuneLite's gameval `SoundEffectID` (BSD-2-Clause, commit ba34df51158d41e86365be1250ae018e62b96d14).
 *
 * The sounds on his clips, the tendrils', the axes' and the heads' are frame sounds that `FrameSoundTracker` plays from the cache, so none of them is here: adding one would play it twice.
 */

// The fight's three area sounds, all `sound_area` with range 10; the rest are bare `synth_sound`s.
const AREA_RANGE = 10;

const CUE_SOUNDS: Record<VardorvisAudioCue, readonly TimedSound[]> = {
  // DT2_VARDORVIS_SPIKE_WALL_SPAWN_01, and SUM2_SPIRIT_BEAST_DEATH beside it, on the first-hit tick the wall rises.
  wallRise: [{ id: 7088 }, { id: 3906 }],
  // DT2_VARDORVIS_SPIKE_WALL_DESPAWN_01, as the Tendrils go at kill + 5.
  wallFall: [{ id: 7155 }],
  // DT2_VARDORVIS_TENTACLE_SPAWN_01, once a wave on the tendrils' spawn tick.
  tendrilSpawn: [{ id: 7078 }],
  // DT2_VARDORVIS_AXE_PLAYER_IMPACT_03 on any axe hit; a travelling axe's hit starts the bleed, BLEED_START.
  axeSpawnHit: [{ id: 7083 }],
  axeHit: [{ id: 7081 }, { id: 7083 }],
  // DT2_VARDORVIS_HIT_01, on his south-west tile.
  bossHit: [{ id: 7139, range: AREA_RANGE }],
  // ABYSSAL_DEATH and TOB_SOTETSEG_ATTACK_RANGED: the two head styles sound different from their launch, as the Wiki's 2024 update notes say.
  magicHeadLaunch: [{ id: 277 }],
  rangedHeadLaunch: [{ id: 3539 }],
  // TOB_SOTETSEG_RICOCHET_PLAYER_HIT, on the impact tick, blocked or not.
  headImpact: [{ id: 4015 }],
  // DT2_VARDORVIS_SPIKE_SPAWN_02, on the player's tile, with a dash that leaps across them.
  spikeWarning: [{ id: 7154, range: AREA_RANGE }],
  // DT2_VARDORVIS_SPIKE_DESPAWN_02 a tick later on the first spike tile, and DT2_VARDORVIS_SPIKE_IMPACT_01 bare.
  spikeLand: [{ id: 7109, delayCycles: 30, range: AREA_RANGE }, { id: 7145 }],
  // KALTHITE_QUEEN_HIT on his entangle swing, DT2_VARDORVIS_ENTANGLED_01 as the interface opens.
  strangleStart: [{ id: 565 }],
  strangleOpen: [{ id: 7099 }],
  // DT2_VARDORVIS_INTERFACE_VINE_SELECT_01, once per spore destroyed.
  sporeDestroyed: [{ id: 7104 }],
  // SNAP when it is cleared, DT2_VARDORVIS_ENTANGLED_DAMAGE_IMPACT_02 when it fails.
  strangleEscape: [{ id: 2414 }],
  strangleFail: [{ id: 7086 }],
};

function isCue(value: unknown): value is VardorvisAudioCue {
  return typeof value === 'string' && Object.hasOwn(CUE_SOUNDS, value);
}

export const vardorvisAudioRules: Record<string, SoundRule> = {
  [VARDORVIS_AUDIO_EVENT]: {
    resolve: (event) => {
      if (event.type !== VARDORVIS_AUDIO_EVENT || !isCue(event.cue)) return silent;
      const sounds = CUE_SOUNDS[event.cue];
      // Only a sound with a range is an area sound; the bare ones never take the cue's position.
      const position = coordinateFrom(event.position);
      return play(
        sounds.map((sound) => (sound.range === undefined ? { ...sound, position: null } : sound)),
        position ? { position } : undefined,
      );
    },
    preloadIds: [...new Set(Object.values(CUE_SOUNDS).flatMap((sounds) => sounds.map(({ id }) => id)))],
  },
};
