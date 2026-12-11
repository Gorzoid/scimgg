import { isEncounterVisualEvent } from '../core/events/encounterVisual';
import {
  OLM_AUTO_HEAL_END_EVENT,
  OLM_CLAW_SPECIAL_EVENT,
  OLM_CRYSTAL_BURST_EVENT,
  OLM_PHASE_ANIM_EVENT,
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
 * cast and end 1551 (0, 15). Positions are where the game plays them from (`OLM_SOUND_ORIGINS`).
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
        }
      }

      return sounds.length > 0 ? play(sounds) : silent;
    },
    preloadIds: [1021, 1784, 3749],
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
