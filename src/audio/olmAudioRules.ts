import { isEncounterVisualEvent } from '../core/events/encounterVisual';
import {
  OLM_AUTO_HEAL_END_EVENT,
  OLM_CLAW_SPECIAL_EVENT,
  OLM_CRYSTAL_BURST_EVENT,
  OLM_EXIT_CRYSTAL_EVENT,
  OLM_LIFE_SIPHON_HIT_EVENT,
  OLM_MAGIC_SPLASH_EVENT,
  OLM_PHASE_ANIM_EVENT,
  OLM_PORTAL_WARP_EVENT,
  OLM_TRANSITION_WAVE_EVENT,
} from '../encounters/greatOlm/constants';
import { OLM_SPOTANIMS } from '../npcs/olm/constants';
import { coordinateFrom, play, type SoundRule, silent, type TimedSound } from './EventAudioPlayer';

const OLM_SPHERE_PROJECTILES = new Set<number>([
  OLM_SPOTANIMS.magicSphere,
  OLM_SPOTANIMS.rangeSphere,
  OLM_SPOTANIMS.meleeSphere,
]);

/**
 * Great Olm audio layer, mapped 1:1 from verified RSProx packet captures (`sub-843`,
 * `sub-3282`, `sub-3285`, `sub-3389`, `sub-820`) and OpenRS2 cache 2772 synth patches. Delays and
 * ranges follow the outside.wiki encounter recordings (local archive, revisions 242/243): magic auto
 * 3749 (12 cycles, range 13), ranged auto 1784 (12, 15), sphere launch 1784 (10, 15), Life Siphon
 * launch 1784 (12, 15), Crystal Burst 3821 (30, range 2, a tick after the eruption), falling crystal
 * shatter 1021 (0, range 4), rise 3405 (15, 15) and fall 3405 (0, 15), Left Claw specials and the Auto-Heal's
 * cast and end 1551 (0, 15), lightning tiles 3887 (0, range 3), a P1/P2 transition wave 3834 (0, range 15), a missed magic auto's splash 227 (at its arrival, range 2, from the player's tile), a portal warp 200 (0, range 3, from the
 * tile left), a landed Life Siphon 124 (0, range 10, from the head's NPC tile) and the exit crystal's
 * shatter 1021 (0, 10) with 3821 (5, 10). Positions are where the game plays them from (`OLM_SOUND_ORIGINS`).
 */
export const olmAudioRules: Record<string, SoundRule> = {
  encounter_visual: {
    resolve: (event) => {
      if (!isEncounterVisualEvent(event)) return silent;
      const sounds: TimedSound[] = [];
      const emittedLaunchSounds = new Set<number>();

      const pushLaunchOnce = (sound: TimedSound): void => {
        if (emittedLaunchSounds.has(sound.id)) return;
        emittedLaunchSounds.add(sound.id);
        sounds.push(sound);
      };

      for (const proj of event.projectiles) {
        if (proj.spotAnimId === OLM_SPOTANIMS.magicAuto) {
          pushLaunchOnce({
            id: 3749,
            delayCycles: 12,
            position: proj.sourcePosition,
            range: 13,
            channel: 'area',
          });
        } else if (proj.spotAnimId === OLM_SPOTANIMS.rangeAuto) {
          pushLaunchOnce({
            id: 1784,
            delayCycles: 12,
            position: proj.sourcePosition,
            range: 15,
            channel: 'area',
          });
        } else if (OLM_SPHERE_PROJECTILES.has(proj.spotAnimId)) {
          pushLaunchOnce({
            id: 1784,
            delayCycles: 10,
            position: proj.sourcePosition,
            range: 15,
            channel: 'area',
          });
        } else if (proj.spotAnimId === OLM_SPOTANIMS.healSpit) {
          pushLaunchOnce({
            id: 1784,
            delayCycles: 12,
            position: proj.sourcePosition,
            range: 15,
            channel: 'area',
          });
        }
      }

      for (const graphic of event.graphics) {
        const position = graphic.target.kind === 'tile' ? graphic.target.position : undefined;
        if (graphic.spotAnimId === OLM_SPOTANIMS.fallingCrystalShatter) {
          sounds.push({
            id: 1021,
            ...(graphic.delayCycles > 0 ? { delayCycles: graphic.delayCycles } : {}),
            ...(position ? { position, range: 4, channel: 'area' as const } : {}),
          });
        } else if (graphic.spotAnimId === OLM_SPOTANIMS.lightning) {
          // Every fresh bolt tile sounds on it (13,327/13,327 recorded, `LkQFdwRQ@3452`).
          sounds.push({ id: 3887, ...(position ? { position, range: 3, channel: 'area' as const } : {}) });
        }
      }

      return sounds.length > 0 ? play(sounds) : silent;
    },
    preloadIds: [1021, 1784, 3749, 3887],
  },
  [OLM_CRYSTAL_BURST_EVENT]: {
    resolve: (event) => {
      if (event.type !== OLM_CRYSTAL_BURST_EVENT) return silent;
      const position = coordinateFrom(event.position);
      return play({
        id: 3821,
        delayCycles: 30,
        ...(position ? { position, range: 2, channel: 'area' as const } : {}),
      });
    },
    preloadIds: [3821],
  },
  [OLM_CLAW_SPECIAL_EVENT]: {
    resolve: (event) => {
      if (event.type !== OLM_CLAW_SPECIAL_EVENT) return silent;
      const position = coordinateFrom(event.position);
      return play({
        id: 1551,
        ...(position ? { position, range: 15, channel: 'area' as const } : {}),
      });
    },
    preloadIds: [1551],
  },
  [OLM_MAGIC_SPLASH_EVENT]: {
    resolve: (event) => {
      if (event.type !== OLM_MAGIC_SPLASH_EVENT) return silent;
      const position = coordinateFrom(event.position);
      const delayCycles = typeof event.delayCycles === 'number' && event.delayCycles > 0 ? event.delayCycles : 0;
      return play({
        id: 227,
        ...(delayCycles > 0 ? { delayCycles } : {}),
        ...(position ? { position, range: 2, channel: 'area' as const } : {}),
      });
    },
    preloadIds: [227],
  },
  [OLM_TRANSITION_WAVE_EVENT]: {
    resolve: (event) => {
      if (event.type !== OLM_TRANSITION_WAVE_EVENT) return silent;
      const position = coordinateFrom(event.position);
      return play({ id: 3834, ...(position ? { position, range: 15, channel: 'area' as const } : {}) });
    },
    preloadIds: [3834],
  },
  [OLM_PORTAL_WARP_EVENT]: {
    resolve: (event) => {
      if (event.type !== OLM_PORTAL_WARP_EVENT) return silent;
      const position = coordinateFrom(event.position);
      return play({ id: 200, ...(position ? { position, range: 3, channel: 'area' as const } : {}) });
    },
    preloadIds: [200],
  },
  [OLM_LIFE_SIPHON_HIT_EVENT]: {
    resolve: (event) => {
      if (event.type !== OLM_LIFE_SIPHON_HIT_EVENT) return silent;
      const position = coordinateFrom(event.position);
      return play({ id: 124, ...(position ? { position, range: 10, channel: 'area' as const } : {}) });
    },
    preloadIds: [124],
  },
  [OLM_EXIT_CRYSTAL_EVENT]: {
    resolve: (event) => {
      if (event.type !== OLM_EXIT_CRYSTAL_EVENT) return silent;
      const position = coordinateFrom(event.position);
      const area = position ? { position, range: 10, channel: 'area' as const } : {};
      return play([
        { id: 1021, ...area },
        { id: 3821, delayCycles: 5, ...area },
      ]);
    },
    preloadIds: [1021, 3821],
  },
  [OLM_AUTO_HEAL_END_EVENT]: {
    resolve: (event) => {
      if (event.type !== OLM_AUTO_HEAL_END_EVENT) return silent;
      const position = coordinateFrom(event.position);
      return play({
        id: 1551,
        ...(position ? { position, range: 15, channel: 'area' as const } : {}),
      });
    },
    preloadIds: [1551],
  },
  [OLM_PHASE_ANIM_EVENT]: {
    resolve: (event) => {
      if (event.type !== OLM_PHASE_ANIM_EVENT) return silent;
      const position = coordinateFrom(event.position);
      const areaOpts = position ? { position, range: 15, channel: 'area' as const } : {};
      // No 1021 on a rise: in the recordings a 1021 there is always a coincident falling-crystal shatter.
      if (event.kind === 'rise') {
        return play({ id: 3405, delayCycles: 15, ...areaOpts });
      }
      if (event.kind === 'fall') {
        return play({ id: 3405, ...areaOpts });
      }
      return silent;
    },
    preloadIds: [3405],
  },
};
