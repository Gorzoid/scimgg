import type { ModelData } from '../../rs/model/ModelData';
import type { SkeletalSeq } from '../../rs/model/skeletal/SkeletalSeq';
import type { AnimationSystem } from './animation';

/** A sequence's poses for one model, frame-based or skeletal, as loaded from the cache. */
export type ModelClip =
  | { readonly kind: 'frames'; readonly frameIds: readonly number[]; readonly frameCycles: readonly number[] }
  | { readonly kind: 'skeletal'; readonly seq: SkeletalSeq; readonly start: number; readonly cycles: number };

/** Frame lengths count client cycles; a missing, zero or non-finite length still shows its frame for one. */
function frameCycles(lengths: readonly number[], count: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const length = lengths[i];
    return Number.isFinite(length) ? Math.max(1, Math.floor(length)) : 1;
  });
}

/** Sequence `seqId` from loaders that are already loaded, or null when it does not load. Never fetches. */
export function loadModelClip(animationSystem: AnimationSystem, seqId: number): ModelClip | null {
  if (seqId < 0) return null;
  const seqType = animationSystem.loadSeqType(seqId);
  if (!seqType) return null;
  if (seqType.isSkeletalSeq()) {
    const seq = animationSystem.loadSkeletalSeq(seqType.skeletalId);
    if (!seq) return null;
    return {
      kind: 'skeletal',
      seq,
      start: seqType.skeletalStart,
      cycles: Math.max(1, seqType.skeletalEnd - seqType.skeletalStart),
    };
  }
  const frameIds = seqType.frameIds ?? [];
  if (frameIds.length === 0) return null;
  return { kind: 'frames', frameIds, frameCycles: frameCycles(seqType.frameLengths ?? [], frameIds.length) };
}

/** The clip's length in client cycles. */
export function modelClipCycles(clip: ModelClip): number {
  return clip.kind === 'skeletal' ? clip.cycles : clip.frameCycles.reduce((total, cycles) => total + cycles, 0);
}

/**
 * The pose shown `cycle` client cycles into the clip, held at its last pose past the end: the frame index of a frame-based clip, the keyframe cycle of a skeletal one. Two cycles with the same pose give the same number, so a caller can cache by it.
 */
export function modelClipPose(clip: ModelClip, cycle: number): number {
  const at = Math.max(0, Math.floor(cycle));
  if (clip.kind === 'skeletal') return Math.min(at, clip.cycles - 1);
  let remaining = at;
  let index = 0;
  while (index < clip.frameIds.length - 1 && remaining >= clip.frameCycles[index]) {
    remaining -= clip.frameCycles[index];
    index++;
  }
  return index;
}

/** Poses `model` (already at rest, with its animation tables computed) at `pose` from {@link modelClipPose}. */
export function applyModelClipPose(
  model: ModelData,
  animationSystem: AnimationSystem,
  clip: ModelClip,
  pose: number,
): void {
  if (clip.kind === 'skeletal') {
    model.animateSkeletal(clip.seq, clip.start + pose);
    return;
  }
  const frame = animationSystem.loadFrame(clip.frameIds[pose]);
  if (frame) model.animate(frame);
}
