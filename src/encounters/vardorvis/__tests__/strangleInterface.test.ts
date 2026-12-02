import { describe, expect, it } from 'vitest';
import { AnimationSystem } from '../../../render/backends/picogl/AnimationSystem';
import { WidgetModelPoser } from '../../../render/widgetModel/widgetModelPoser';
import { IndexModelLoader } from '../../../rs/model/ModelLoader';
import { openRealCache, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import { VARDORVIS_RENDER_CONFIG } from '../renderConfig';
import type { VardorvisState } from '../snapshot';
import { SPORE_FADE_CYCLES, SPORE_SIZE, STRANGLE_INTERFACE_ID, STRANGLE_PANEL } from '../strangle';
import {
  SPORE_MODEL_ID,
  SPORE_SEQS,
  SPORE_VIEW,
  STRANGLE_FRAME_MODELS,
  STRANGLE_FRAME_OPEN_CYCLES,
  STRANGLE_FRAME_VIEW,
  STRANGLE_INTERFACE_MODELS,
  sporeDestroys,
  strangleFrameScale,
  strangleModelLayers,
} from '../strangleInterface';
import {
  SPORE_PRESSES,
  SPORE_WIDGET_TIMELINE,
  STRANGLE_INTERFACE_833,
  STRANGLE_WIDGET_TIMELINES,
} from './fixtures/strangleInterfaceCapture';

const OPEN_TICK = 100;
const OPEN_CYCLE = OPEN_TICK * 30;
const VIEW = { width: 875, height: 575 };

function strangle(
  destroyed: readonly (number | null)[] = [],
  resolvedTick: number | null = null,
): NonNullable<VardorvisState['strangle']> {
  return {
    openTick: OPEN_TICK,
    ...(resolvedTick === null ? {} : { resolvedTick }),
    spores: [
      [176, 46],
      [176, 5],
      [127, 91],
      [14, 48],
    ].map(([x, y], index) => ({ x, y, destroyedCycle: destroyed[index] ?? null })),
  };
}

const press = (component: number, cycle: number, interfaceId = STRANGLE_INTERFACE_ID) => ({
  interfaceId,
  component,
  cycle,
});

const component = (id: number) => STRANGLE_INTERFACE_833.find((entry) => entry.id === id);

describe('the Strangle interface (833)', () => {
  it('draws the models, zooms and projections the cache gives its components', () => {
    const [vortex, tendrils] = STRANGLE_FRAME_MODELS;
    for (const frame of [vortex, tendrils]) {
      const cached = component(frame.component);
      expect(cached).toMatchObject({ type: 6, model: frame.modelId, parent: 0 });
      expect(cached).toMatchObject({ zoom: STRANGLE_FRAME_VIEW.zoom, orthographic: STRANGLE_FRAME_VIEW.orthographic });
      // The renderer models no rotation or offset: all are 0.
      expect(cached).toMatchObject({ rotationX: 0, rotationY: 0, rotationZ: 0, offsetX: 0, offsetY: 0 });
      // No action and no listener, so the frame takes no clicks.
      expect(cached).toMatchObject({ actions: [], listeners: 0 });
    }
    // The vortex before the spores' layer (component 3), the tendrils after it.
    expect(vortex.component).toBeLessThan(3);
    expect(tendrils.component).toBeGreaterThan(3);
    const spores = STRANGLE_INTERFACE_833.filter((entry) => entry.type === 6 && entry.parent === 5);
    expect(spores).toHaveLength(6);
    for (const spore of spores) {
      expect(spore).toMatchObject({
        model: SPORE_MODEL_ID,
        zoom: SPORE_VIEW.zoom,
        orthographic: SPORE_VIEW.orthographic,
        width: SPORE_SIZE,
        height: SPORE_SIZE,
        rotationX: 0,
        rotationY: 0,
        rotationZ: 0,
        actions: ['Destroy'],
      });
    }
    expect(component(5)).toMatchObject({ width: STRANGLE_PANEL.width, height: STRANGLE_PANEL.height });
  });

  it('plays the frame and spore sequences the recordings show', () => {
    for (const { name, frame, resolve } of STRANGLE_WIDGET_TIMELINES) {
      const [open, hold, close] = frame;
      expect([open[1], open[2]], name).toEqual(STRANGLE_FRAME_MODELS.map(({ seqs }) => seqs.open));
      expect([hold[1], hold[2]], name).toEqual(STRANGLE_FRAME_MODELS.map(({ seqs }) => seqs.hold));
      expect([close[1], close[2]], name).toEqual(STRANGLE_FRAME_MODELS.map(({ seqs }) => seqs.close));
      // The hold starts when the 30-cycle opening ends (recorded one cycle later), the close on the resolving tick.
      expect(hold[0] - STRANGLE_FRAME_OPEN_CYCLES, name).toBe(1);
      expect(close[0] - resolve, name).toBeGreaterThanOrEqual(0);
      expect(close[0] - resolve, name).toBeLessThanOrEqual(1);
    }
    expect(SPORE_WIDGET_TIMELINE.appear).toEqual([0, SPORE_SEQS.appear]);
    expect(SPORE_WIDGET_TIMELINE.idle).toEqual([SPORE_FADE_CYCLES, SPORE_SEQS.idle]);
    expect(SPORE_WIDGET_TIMELINE.destroy).toBe(SPORE_SEQS.destroy);
    expect(SPORE_WIDGET_TIMELINE.hiddenAfter).toBe(SPORE_FADE_CYCLES);
  });

  it('puts every model and sequence in the trimmed cache', () => {
    expect(VARDORVIS_RENDER_CONFIG.animatedModels).toEqual(STRANGLE_INTERFACE_MODELS);
    expect(STRANGLE_INTERFACE_MODELS).toEqual([
      { modelId: 48284, sequenceIds: [10370, 10371, 10372] },
      { modelId: 48281, sequenceIds: [10367, 10368, 10369] },
      { modelId: 48285, sequenceIds: [10373, 10374, 10375] },
    ]);
  });
});

describe('strangleModelLayers', () => {
  it('draws the vortex, then a spore model for each live spore in component order, then the tendrils', () => {
    const layers = strangleModelLayers(strangle(), OPEN_CYCLE + 30, VIEW);
    expect(layers.map((layer) => layer.key)).toEqual([
      'frame-2',
      'spore-0',
      'spore-1',
      'spore-2',
      'spore-3',
      'frame-4',
    ]);
    expect(layers[0]).toMatchObject({ modelId: 48284, view: STRANGLE_FRAME_VIEW, box: { x: 0, y: 0, ...VIEW } });
    expect(layers[5]).toMatchObject({ modelId: 48281, view: STRANGLE_FRAME_VIEW, box: { x: 0, y: 0, ...VIEW } });
    // The recorded panel sits at 317, 215 of the 875 by 575 view: spore 0 at (176, 46) in it.
    expect(layers[1]).toMatchObject({ modelId: SPORE_MODEL_ID, view: SPORE_VIEW, opacity: 1 });
    expect(layers[1].box).toEqual({ x: 317.5 + 176, y: 215.5 + 46, width: 48, height: 48 });
  });

  it('draws the spores at the panel placement it is given, the frame still over the whole view', () => {
    const layers = strangleModelLayers(strangle(), OPEN_CYCLE + 30, VIEW, [], { x: 40, y: 60, scale: 0.5 });
    expect(layers[0].box).toEqual({ x: 0, y: 0, ...VIEW });
    expect(layers[1].box).toEqual({ x: 40 + 176 * 0.5, y: 60 + 46 * 0.5, width: 24, height: 24 });
    expect(layers[1].scale).toBe(0.5);
  });

  it('keeps the spores at their interface size on a larger view, and the frame at its own until the view outgrows it', () => {
    const view = { width: 1750, height: 1150 };
    const layers = strangleModelLayers(strangle(), OPEN_CYCLE + 30, view);
    expect(layers[0].box).toEqual({ x: 0, y: 0, ...view });
    expect(layers[0].scale).toBe(1);
    expect(layers[1].box).toEqual({ x: (1750 - 240) / 2 + 176, y: (1150 - 144) / 2 + 46, width: 48, height: 48 });
    expect(layers[1].scale).toBe(1);
    // The held tendrils (±550 by ±300 units at 512 / 220 pixels each) cover up to 2,560 by 1,396.
    expect(strangleFrameScale({ width: 2560, height: 1396 })).toBeCloseTo(1, 2);
    expect(strangleFrameScale({ width: 5120, height: 1000 })).toBeCloseTo(2, 2);
    expect(strangleFrameScale({ width: 400, height: 700 })).toBe(1);
  });

  it('plays the frame’s opening from the open, then its hold, then its close from the resolving tick', () => {
    const seqAt = (cycle: number, resolvedTick: number | null = null) => {
      const [vortex, , , , , tendrils] = strangleModelLayers(strangle([], resolvedTick), cycle, VIEW);
      return [vortex, tendrils].map(({ seqId, seqCycle, loop }) => ({ seqId, seqCycle, loop }));
    };
    expect(seqAt(OPEN_CYCLE)).toEqual([
      { seqId: 10370, seqCycle: 0, loop: false },
      { seqId: 10367, seqCycle: 0, loop: false },
    ]);
    expect(seqAt(OPEN_CYCLE + 29.5)[0]).toEqual({ seqId: 10370, seqCycle: 29.5, loop: false });
    expect(seqAt(OPEN_CYCLE + 30)).toEqual([
      { seqId: 10371, seqCycle: 0, loop: true },
      { seqId: 10368, seqCycle: 0, loop: true },
    ]);
    expect(seqAt(OPEN_CYCLE + 75)[1]).toEqual({ seqId: 10368, seqCycle: 45, loop: true });
    const resolved = OPEN_TICK + 3;
    expect(seqAt(resolved * 30 + 12, resolved)).toEqual([
      { seqId: 10372, seqCycle: 12, loop: false },
      { seqId: 10369, seqCycle: 12, loop: false },
    ]);
    // Seeking back before the resolving tick draws it holding again.
    expect(seqAt(resolved * 30 - 1, resolved)[0].seqId).toBe(10371);
  });

  it('fades a spore in on 10373, holds it on 10374, and plays 10375 as it fades out until it is dropped', () => {
    const spore = (cycle: number, destroyed: readonly (number | null)[] = []) =>
      strangleModelLayers(strangle(destroyed), cycle, VIEW).find((layer) => layer.key === 'spore-1');
    expect(spore(OPEN_CYCLE)).toMatchObject({ seqId: 10373, seqCycle: 0, opacity: 0 });
    expect(spore(OPEN_CYCLE + 8.5)).toMatchObject({ seqId: 10373, seqCycle: 8.5, opacity: 0.5 });
    expect(spore(OPEN_CYCLE + 17)).toMatchObject({ seqId: 10374, seqCycle: 0, loop: true, opacity: 1 });
    const destroyedAt = OPEN_CYCLE + 60;
    expect(spore(destroyedAt - 1, [null, destroyedAt])).toMatchObject({ seqId: 10374 });
    expect(spore(destroyedAt + 4, [null, destroyedAt])).toMatchObject({ seqId: 10375, seqCycle: 4, loop: false });
    expect(spore(destroyedAt + 4, [null, destroyedAt])?.opacity).toBeCloseTo(1 - 4 / SPORE_FADE_CYCLES, 5);
    expect(spore(destroyedAt + SPORE_FADE_CYCLES, [null, destroyedAt])).toBeUndefined();
    // Only that spore goes: the frame and the other spores stay.
    expect(strangleModelLayers(strangle([null, destroyedAt]), destroyedAt + 17, VIEW)).toHaveLength(5);
  });
});

describe('sporeDestroys', () => {
  it('starts a pressed spore’s destroy on the cycle after the press, before the server sees the click', () => {
    // Every recorded Destroy on a standing spore started 10375 one cycle after the click (39 presses, A1, A2 and both normal-mode kills).
    expect(sporeDestroys(strangle(), [press(1, OPEN_CYCLE + 40)])).toEqual([
      null,
      { pressCycle: OPEN_CYCLE + 40, startCycle: OPEN_CYCLE + 41 },
      null,
      null,
    ]);
    // The server's destroy a tick later changes nothing the client draws.
    expect(sporeDestroys(strangle([null, OPEN_CYCLE + 60]), [press(1, OPEN_CYCLE + 40)])[1]).toEqual({
      pressCycle: OPEN_CYCLE + 40,
      startCycle: OPEN_CYCLE + 41,
    });
  });

  it('takes only the first press on a spore, and none on another interface or from before the tick after the open', () => {
    const presses = [
      press(2, OPEN_CYCLE - 5),
      // On the open tick a press goes to the scene, not the spore (A1 +11 and A2 +16, `SPORE_BOX_SCENE_CLICKS`).
      press(2, OPEN_CYCLE + 16),
      press(2, OPEN_CYCLE + 29),
      press(2, OPEN_CYCLE + 33),
      press(2, OPEN_CYCLE + 42),
      press(3, OPEN_CYCLE + 50, 'other'),
    ];
    expect(sporeDestroys(strangle(), presses)).toEqual([
      null,
      null,
      { pressCycle: OPEN_CYCLE + 33, startCycle: OPEN_CYCLE + 34 },
      null,
    ]);
  });

  it('falls back to the server’s destroy for a spore with no press (a recording made before presses were kept)', () => {
    expect(sporeDestroys(strangle([OPEN_CYCLE + 60]), [])[0]).toEqual({
      pressCycle: null,
      startCycle: OPEN_CYCLE + 60,
    });
  });

  it('still answers a press after the Strangle resolved, as the client did (A1 cycle 18994, a tick after the failure)', () => {
    const resolved = OPEN_TICK + 3;
    const late = resolved * 30 + 15;
    expect(sporeDestroys(strangle([], resolved), [press(0, late)])[0]).toEqual({
      pressCycle: late,
      startCycle: late + 1,
    });
  });
});

describe('the recorded Destroy presses', () => {
  it('start 10375 the cycle after each press on a standing spore and hide it 17 later, and do nothing on a fading one, in all eight Strangles', () => {
    for (const { name, resolve, close, presses } of SPORE_PRESSES) {
      // Six spore components (6 to 11), all standing, as the sim's state for each of them.
      const recorded = {
        openTick: OPEN_TICK,
        resolvedTick: OPEN_TICK + resolve / 30,
        spores: Array.from({ length: 6 }, () => ({ x: 0, y: 0, destroyedCycle: null })),
      };
      const pressList = presses.map(([at, componentId]) => press(componentId - 6, OPEN_CYCLE + at));
      const destroys = sporeDestroys(recorded, pressList);
      for (const [at, componentId, start, hidden, sound] of presses) {
        const destroy = destroys[componentId - 6];
        const label = `${name} +${at}`;
        if (start === null) {
          // A second press: the first one's destroy stands, and this one plays no sound.
          expect(destroy?.pressCycle, label).toBeLessThan(OPEN_CYCLE + at);
          expect(sound, label).toBeNull();
          continue;
        }
        expect(destroy, label).toEqual({ pressCycle: OPEN_CYCLE + at, startCycle: OPEN_CYCLE + at + start });
        expect(sound, label).toBe(0);
        expect(start, label).toBe(1);
        // Hidden 17 cycles into its fade, unless the interface closed first.
        if (hidden === null) expect(close - at, label).toBeLessThan(start + SPORE_FADE_CYCLES);
        else expect(hidden, label).toBe(start + SPORE_FADE_CYCLES);
        const layerAt = (cycle: number) =>
          strangleModelLayers(recorded, cycle, VIEW, pressList).find(
            (layer) => layer.key === `spore-${componentId - 6}`,
          );
        expect(layerAt(OPEN_CYCLE + at + start), label).toMatchObject({ seqId: SPORE_SEQS.destroy, seqCycle: 0 });
        if (hidden !== null) expect(layerAt(OPEN_CYCLE + at + hidden), label).toBeUndefined();
      }
    }
    // One press came after the Strangle had failed (A1 18889, +105 against its resolve at +90), and the client answered it all the same.
    const late = SPORE_PRESSES.flatMap(({ resolve, presses }) => presses.filter(([at]) => at > resolve));
    expect(late).toEqual([[105, 10, 1, null, 0]]);
  });
});

describe('strangleModelLayers with presses', () => {
  it('plays 10375 and the fade from the cycle after the press, one frame a cycle, and drops the spore 17 cycles later', () => {
    const pressedAt = OPEN_CYCLE + 52;
    const spore = (cycle: number) =>
      strangleModelLayers(strangle(), cycle, VIEW, [press(1, pressedAt)]).find((layer) => layer.key === 'spore-1');
    expect(spore(pressedAt)).toMatchObject({ seqId: SPORE_SEQS.idle, opacity: 1 });
    expect(spore(pressedAt + 0.9)).toMatchObject({ seqId: SPORE_SEQS.idle });
    // 10375 is 17 one-cycle frames that shrink the spore and carry it right and up (cache 2772): each cycle shows the next.
    for (let frame = 0; frame < SPORE_FADE_CYCLES; frame++) {
      expect(spore(pressedAt + 1 + frame)).toMatchObject({ seqId: SPORE_SEQS.destroy, seqCycle: frame, loop: false });
      expect(spore(pressedAt + 1 + frame)?.opacity).toBeCloseTo(1 - frame / SPORE_FADE_CYCLES, 5);
    }
    expect(spore(pressedAt + 1 + SPORE_FADE_CYCLES)).toBeUndefined();
  });
});

describe.skipIf(skipWithoutRealCache('pinned'))('the spore’s destroy on the pinned cache', () => {
  it(
    'draws 10375 as a shrinking piece that drifts off to the right, the small spore the player sees leave the click',
    async () => {
      const { cache, info } = await openRealCache([0, 1, 2, 7, 22], 'pinned');
      const animationSystem = new AnimationSystem();
      animationSystem.initialize(
        info,
        cache.getIndex(0),
        cache.getIndex(1),
        cache.getIndex(2).getArchive(12),
        cache.getIndex(22),
      );
      const poser = new WidgetModelPoser({ modelLoader: new IndexModelLoader(cache.getIndex(7)), animationSystem });
      const pressedAt = OPEN_CYCLE + 40;
      const drawn = (cycle: number) => {
        const layers = strangleModelLayers(strangle(), cycle, VIEW, [press(0, pressedAt)]).filter(
          (layer) => layer.key === 'spore-0',
        );
        const [triangles] = poser.trianglesOf(layers) ?? [];
        if (!triangles) throw new Error('the spore did not draw');
        const xs = triangles.positions.filter((_, index) => index % 2 === 0);
        const ys = triangles.positions.filter((_, index) => index % 2 === 1);
        const middle = (values: Float32Array) => (Math.min(...values) + Math.max(...values)) / 2;
        return { x: middle(xs), y: middle(ys), width: Math.max(...xs) - Math.min(...xs) };
      };
      const standing = drawn(pressedAt);
      const late = drawn(pressedAt + SPORE_FADE_CYCLES);
      // Spore 0's box is centred at 317.5 + 176 + 24 by 215.5 + 46 + 24.
      expect(standing.x).toBeCloseTo(317.5 + 176 + 24, -1);
      expect(late.width).toBeLessThan(standing.width / 4);
      expect(late.x - standing.x).toBeGreaterThan(15);
      expect(late.y).toBeLessThan(standing.y);
    },
    REAL_CACHE_TEST_TIMEOUT_MS,
  );
});
