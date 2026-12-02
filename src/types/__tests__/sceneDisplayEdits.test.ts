import { describe, expect, it } from 'vitest';
import { hiddenSceneLocIds, NO_SCENE_DISPLAY_EDITS, type SceneDisplayEdits } from '../sceneDisplayEdits';

const edits = (hiddenLocIds: ReadonlySet<number>): SceneDisplayEdits => ({ ...NO_SCENE_DISPLAY_EDITS, hiddenLocIds });

describe('hiddenSceneLocIds', () => {
  const pillars: ReadonlySet<number> = new Set([1, 2]);
  const hidden: ReadonlySet<number> = new Set([3]);

  it('returns either set as given while the other hides nothing', () => {
    expect(hiddenSceneLocIds(pillars, null)).toBe(pillars);
    expect(hiddenSceneLocIds(pillars, NO_SCENE_DISPLAY_EDITS)).toBe(pillars);
    expect(hiddenSceneLocIds(new Set(), edits(hidden))).toBe(hidden);
  });

  it('returns the same union object while both sets hold, and a new one when either changes', () => {
    const union = hiddenSceneLocIds(pillars, edits(hidden));
    expect([...union].sort()).toEqual([1, 2, 3]);
    expect(hiddenSceneLocIds(pillars, edits(hidden))).toBe(union);

    const otherHidden: ReadonlySet<number> = new Set([4]);
    const otherUnion = hiddenSceneLocIds(pillars, edits(otherHidden));
    expect([...otherUnion].sort()).toEqual([1, 2, 4]);
    expect(otherUnion).not.toBe(union);
    expect(hiddenSceneLocIds(new Set([1, 2]), edits(hidden))).not.toBe(union);
  });
});
