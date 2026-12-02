import type { TickEvents } from '../../core/events/TickEvents';
import type { Coordinate } from '../../types/simulation';
import { VARDORVIS_AUDIO_EVENT } from '../../types/vardorvis';

/**
 * The sounds the fight plays that are not frame sounds (docs/architecture/audio-sound-ids.md, Vardorvis): the server's, each on the tick of its cause, and the client's own spore sound, which the Strangle overlay plays on the press (`sporeDestroyed`). The sounds on his, the axes', the tendrils' and the heads' own clips are frame sounds the cache plays, so none of them is here.
 */
export type VardorvisAudioCue =
  | 'wallRise'
  | 'wallFall'
  | 'tendrilSpawn'
  | 'axeSpawnHit'
  | 'axeHit'
  | 'bossHit'
  | 'magicHeadLaunch'
  | 'rangedHeadLaunch'
  | 'headImpact'
  | 'spikeWarning'
  | 'spikeLand'
  | 'strangleStart'
  | 'strangleOpen'
  | 'sporeDestroyed'
  | 'strangleEscape'
  | 'strangleFail';

/** The event that plays `cue`. `position` places the cue's area sound; the bare sounds ignore it. */
export function vardorvisAudioEvent(cue: VardorvisAudioCue, position?: Coordinate) {
  return {
    type: VARDORVIS_AUDIO_EVENT,
    cue,
    ...(position ? { position: [position[0], position[1]] as Coordinate } : {}),
  };
}

export function emitVardorvisAudio(tickEvents: TickEvents, cue: VardorvisAudioCue, position?: Coordinate): void {
  tickEvents.emit(vardorvisAudioEvent(cue, position));
}
