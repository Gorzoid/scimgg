// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EncounterInterfaceOverlaySlot } from '../../../components/EncounterInterfaceOverlaySlot';
import type { EncounterSnapshot } from '../../../core/encounters/snapshot';
import { interfaceClearArea } from '../../../layout/interfaceClearArea';
import { osmChromeScale } from '../../../layout/osmClientLayout';
import { osmFrame } from '../../../layout/osmFrame';
import type { Rect } from '../../../layout/osrsClientLayout';
import { VARDORVIS_AUDIO_EVENT } from '../../../types/vardorvis';
import { encounterPresentationModuleForKind } from '../../presentationModules';
import { StrangleOverlay } from '../StrangleOverlay';
import type { VardorvisState } from '../snapshot';
import { SPORE_FADE_CYCLES, SPORE_SIZE, STRANGLE_INTERFACE_ID, STRANGLE_PANEL } from '../strangle';

const OPEN_TICK = 100;
const OPEN_CYCLE = OPEN_TICK * 30;

function snapshotWith(strangle: VardorvisState['strangle']): EncounterSnapshot {
  return {
    kind: 'vardorvis',
    state: {
      phase: 'fighting',
      bossHp: 1000,
      nextAxeWaveTick: null,
      bleedHitsLeft: 0,
      nextHeadTick: null,
      headsInFlight: 0,
      exitRockLocId: 0,
      strangle,
    },
    visuals: { tendrilWall: [] },
  } as EncounterSnapshot;
}

const LAYOUT: readonly [number, number][] = [
  [176, 46],
  [176, 5],
  [127, 91],
  [14, 48],
];

function strangleWith(destroyed: readonly (number | null)[] = [], resolvedTick: number | null = null) {
  return {
    openTick: OPEN_TICK,
    ...(resolvedTick === null ? {} : { resolvedTick }),
    spores: LAYOUT.map(([x, y], index) => ({ x, y, destroyedCycle: destroyed[index] ?? null })),
  };
}

const pressOn = (component: number, cycle: number) => ({ interfaceId: STRANGLE_INTERFACE_ID, component, cycle });

const spores = () => screen.queryAllByRole('button', { name: 'Destroy' });

afterEach(cleanup);

describe('StrangleOverlay', () => {
  it('is the Vardorvis presentation row’s interface overlay', () => {
    expect(encounterPresentationModuleForKind('vardorvis')?.interfaceOverlay).toBe(StrangleOverlay);
  });

  it('draws nothing while no Strangle is open', () => {
    const { container } = render(
      <StrangleOverlay snapshot={snapshotWith(null)} cycle={OPEN_CYCLE} onClick={() => true} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('draws each 48 by 48 spore at its recorded place in a 240 by 144 panel that clicks pass through, at scale 1', () => {
    render(<StrangleOverlay snapshot={snapshotWith(strangleWith())} cycle={OPEN_CYCLE + 30} onClick={() => true} />);
    const panel = screen.getByTestId('strangle-panel');
    expect(panel.style.width).toBe(`${STRANGLE_PANEL.width}px`);
    expect(panel.style.height).toBe(`${STRANGLE_PANEL.height}px`);
    expect(panel.style.pointerEvents).toBe('none');
    expect(spores()).toHaveLength(LAYOUT.length);
    spores().forEach((spore, index) => {
      expect(spore.style.left).toBe(`${LAYOUT[index][0]}px`);
      expect(spore.style.top).toBe(`${LAYOUT[index][1]}px`);
      expect(spore.style.width).toBe(`${SPORE_SIZE}px`);
      expect(spore.style.height).toBe(`${SPORE_SIZE}px`);
      // The drawn spore fills its whole box.
      const disc = spore.firstElementChild as HTMLElement;
      expect(disc.style.width).toBe('100%');
      expect(disc.style.height).toBe('100%');
      expect(spore.style.pointerEvents).toBe('auto');
      expect(spore.getAttribute('tabindex')).toBeNull();
      expect(spore.style.opacity).toBe('1');
    });
  });

  it('keeps the panel and its spores at their interface size on any view, centred on it', () => {
    const sized = (width: number, height: number) => {
      cleanup();
      render(
        <StrangleOverlay
          snapshot={snapshotWith(strangleWith())}
          cycle={OPEN_CYCLE + 30}
          viewSize={{ width, height }}
          onClick={() => true}
        />,
      );
      return screen.getByTestId('strangle-panel');
    };
    for (const [width, height] of [
      [875, 575],
      [1750, 1150],
      [3500, 575],
      [400, 300],
    ]) {
      const panel = sized(width, height);
      expect(panel.style.width).toBe(`${STRANGLE_PANEL.width}px`);
      expect(panel.style.height).toBe(`${STRANGLE_PANEL.height}px`);
      expect(panel.style.left).toBe(`${(width - STRANGLE_PANEL.width) / 2}px`);
      expect(panel.style.top).toBe(`${(height - STRANGLE_PANEL.height) / 2}px`);
      expect(spores()[0].style.width).toBe(`${SPORE_SIZE}px`);
      expect(spores()[0].style.left).toBe(`${LAYOUT[0][0]}px`);
    }
  });

  it('stacks later spores over earlier ones, so a press on an overlap destroys only the top one', () => {
    const onClick = vi.fn(() => true);
    render(<StrangleOverlay snapshot={snapshotWith(strangleWith())} cycle={OPEN_CYCLE + 30} onClick={onClick} />);
    // Spores 0 (176, 46) and 1 (176, 5) are 41 apart: their boxes overlap by 7 rows.
    const [lower, upper] = [spores()[0], spores()[1]];
    expect(Number(upper.style.zIndex)).toBeGreaterThan(Number(lower.style.zIndex));
    fireEvent.pointerDown(upper, { button: 0 });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledWith(STRANGLE_INTERFACE_ID, 1);
  });

  it('takes no press on a spore on the open tick, leaving it to the blocked game view, and takes it from the tick after', () => {
    const onClick = vi.fn(() => true);
    const view = (cycle: number) => (
      <StrangleOverlay snapshot={snapshotWith(strangleWith())} cycle={cycle} onClick={onClick} />
    );
    const { rerender } = render(view(OPEN_CYCLE + 16));
    for (const spore of spores()) {
      expect(spore.style.pointerEvents).toBe('none');
      fireEvent.pointerDown(spore, { button: 0 });
    }
    rerender(view(OPEN_CYCLE + 29.9));
    expect(spores()[0].style.pointerEvents).toBe('none');
    expect(onClick).not.toHaveBeenCalled();
    rerender(view(OPEN_CYCLE + 30));
    expect(spores()[0].style.pointerEvents).toBe('auto');
    fireEvent.pointerDown(spores()[0], { button: 0 });
    expect(onClick).toHaveBeenCalledWith(STRANGLE_INTERFACE_ID, 0);
  });

  it('keeps the spores shut while the engine still holds the open tick, even with the display on the next tick', () => {
    const onClick = vi.fn(() => true);
    const view = (currentTick: number) => (
      <StrangleOverlay
        snapshot={snapshotWith(strangleWith())}
        cycle={(OPEN_TICK + 1) * 30}
        currentTick={currentTick}
        onClick={onClick}
      />
    );
    const { rerender } = render(view(OPEN_TICK));
    expect(spores()[0].style.pointerEvents).toBe('none');
    fireEvent.pointerDown(spores()[0], { button: 0 });
    expect(onClick).not.toHaveBeenCalled();
    rerender(view(OPEN_TICK + 1));
    expect(spores()[0].style.pointerEvents).toBe('auto');
    fireEvent.pointerDown(spores()[0], { button: 0 });
    expect(onClick).toHaveBeenCalledWith(STRANGLE_INTERFACE_ID, 0);
  });

  it('sends a click on a spore as its component index, and keeps focus off it', async () => {
    const onClick = vi.fn(() => true);
    render(<StrangleOverlay snapshot={snapshotWith(strangleWith())} cycle={OPEN_CYCLE + 30} onClick={onClick} />);
    await userEvent.click(spores()[2]);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledWith(STRANGLE_INTERFACE_ID, 2);
    expect(document.activeElement).not.toBe(spores()[2]);
  });

  it('fades a destroyed spore out over 17 client cycles from the cycle it was destroyed, then removes it', () => {
    const destroyedAt = OPEN_CYCLE + 60;
    const onClick = vi.fn(() => true);
    const view = (cycle: number) => (
      <StrangleOverlay snapshot={snapshotWith(strangleWith([null, destroyedAt]))} cycle={cycle} onClick={onClick} />
    );
    const { rerender } = render(view(destroyedAt));
    const faded = () => screen.getAllByRole('button', { name: 'Destroy', hidden: true })[1];
    expect(Number(faded().style.opacity)).toBe(1);
    // It still catches presses while it fades, as in A1 (a second Destroy on a fading spore at cycle 18942), but they do nothing.
    expect(faded().style.pointerEvents).toBe('auto');
    fireEvent.pointerDown(faded(), { button: 0 });
    rerender(view(destroyedAt + SPORE_FADE_CYCLES / 2));
    expect(Number(faded().style.opacity)).toBeCloseTo(0.5, 5);
    rerender(view(destroyedAt + SPORE_FADE_CYCLES - 1));
    expect(Number(faded().style.opacity)).toBeCloseTo(1 / SPORE_FADE_CYCLES, 5);
    rerender(view(destroyedAt + SPORE_FADE_CYCLES));
    expect(spores()).toHaveLength(LAYOUT.length - 1);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('fades the spores in over 17 client cycles from its open tick', () => {
    const view = (cycle: number) => (
      <StrangleOverlay snapshot={snapshotWith(strangleWith())} cycle={cycle} onClick={() => true} />
    );
    const { rerender } = render(view(OPEN_CYCLE));
    expect(Number(spores()[0].style.opacity)).toBe(0);
    rerender(view(OPEN_CYCLE + SPORE_FADE_CYCLES / 2));
    expect(Number(spores()[0].style.opacity)).toBeCloseTo(0.5, 5);
    rerender(view(OPEN_CYCLE + SPORE_FADE_CYCLES));
    expect(Number(spores()[0].style.opacity)).toBe(1);
  });

  it('draws the cache models under the spores’ hit areas: the vortex, a model per live spore, then the tendrils', () => {
    const view = (cycle: number, strangle: VardorvisState['strangle']) => (
      <StrangleOverlay
        snapshot={snapshotWith(strangle)}
        cycle={cycle}
        viewSize={{ width: 875, height: 575 }}
        onClick={() => true}
      />
    );
    const destroyedAt = OPEN_CYCLE + 60;
    const { rerender } = render(view(OPEN_CYCLE + 30, strangleWith()));
    const models = () => screen.getByTestId('widget-model-canvas');
    expect(models().dataset.layers).toBe('frame-2 spore-0 spore-1 spore-2 spore-3 frame-4');
    // The frame covers the whole view and takes no presses.
    expect(models().style.width).toBe('875px');
    expect(models().style.height).toBe('575px');
    expect(models().style.pointerEvents).toBe('none');
    expect(screen.getByTestId('strangle-interface').style.pointerEvents).toBe('none');
    // The panel is centred as the recorded one was (317, 215 of 875 by 575).
    expect(screen.getByTestId('strangle-panel').style.left).toBe('317.5px');
    expect(screen.getByTestId('strangle-panel').style.top).toBe('215.5px');
    rerender(view(destroyedAt + SPORE_FADE_CYCLES, strangleWith([null, destroyedAt])));
    expect(models().dataset.layers).toBe('frame-2 spore-0 spore-2 spore-3 frame-4');
    // It closes with the interface.
    rerender(view(destroyedAt + 90, null));
    expect(screen.queryByTestId('widget-model-canvas')).toBeNull();
  });

  it('follows the cycle back on a backward seek: a spore destroyed later than the cycle is whole again', () => {
    render(
      <StrangleOverlay
        snapshot={snapshotWith(strangleWith([OPEN_CYCLE + 90]))}
        cycle={OPEN_CYCLE + 30}
        onClick={() => true}
      />,
    );
    expect(spores()).toHaveLength(LAYOUT.length);
    expect(spores()[0].style.opacity).toBe('1');
  });

  it('answers a press from the next cycle, before the server sees the click, and takes no second press on that spore', () => {
    const pressedAt = OPEN_CYCLE + 40;
    const onClick = vi.fn(() => true);
    const view = (cycle: number) => (
      <StrangleOverlay
        snapshot={snapshotWith(strangleWith())}
        cycle={cycle}
        presses={[pressOn(2, pressedAt)]}
        onClick={onClick}
      />
    );
    const { rerender } = render(view(pressedAt + 0.5));
    const pressed = () => screen.getAllByRole('button', { name: 'Destroy', hidden: true })[2];
    expect(Number(pressed().style.opacity)).toBe(1);
    fireEvent.pointerDown(pressed(), { button: 0 });
    expect(onClick).not.toHaveBeenCalled();
    rerender(view(pressedAt + 1 + SPORE_FADE_CYCLES / 2));
    expect(Number(pressed().style.opacity)).toBeCloseTo(0.5, 5);
    rerender(view(pressedAt + 1 + SPORE_FADE_CYCLES));
    expect(spores()).toHaveLength(LAYOUT.length - 1);
  });

  it('plays the spore sound as the shown cycle reaches each press, once, and again after a seek back before it', () => {
    const pressedAt = OPEN_CYCLE + 40;
    const onSounds = vi.fn();
    const view = (cycle: number, presses = [pressOn(1, pressedAt)]) => (
      <StrangleOverlay
        snapshot={snapshotWith(strangleWith())}
        cycle={cycle}
        presses={presses}
        onClick={() => true}
        onSounds={onSounds}
      />
    );
    const { rerender } = render(view(pressedAt - 3));
    rerender(view(pressedAt - 0.2));
    expect(onSounds).not.toHaveBeenCalled();
    rerender(view(pressedAt + 0.4));
    expect(onSounds).toHaveBeenCalledTimes(1);
    expect(onSounds).toHaveBeenLastCalledWith([{ type: VARDORVIS_AUDIO_EVENT, cue: 'sporeDestroyed' }]);
    rerender(view(pressedAt + 5));
    rerender(view(pressedAt + 5, [pressOn(1, pressedAt), pressOn(1, pressedAt + 4)]));
    expect(onSounds).toHaveBeenCalledTimes(1);
    // A replay seek back before the press, then playing through it again.
    rerender(view(pressedAt - 10));
    rerender(view(pressedAt + 1));
    expect(onSounds).toHaveBeenCalledTimes(2);
    // A seek far past it plays nothing.
    rerender(view(pressedAt - 10));
    rerender(view(pressedAt + 60));
    expect(onSounds).toHaveBeenCalledTimes(2);
  });

  it('plays no sound for presses already shown when it mounts, nor for a destroy the server made with no press', () => {
    const onSounds = vi.fn();
    const { rerender } = render(
      <StrangleOverlay
        snapshot={snapshotWith(strangleWith([OPEN_CYCLE + 60]))}
        cycle={OPEN_CYCLE + 45}
        presses={[pressOn(2, OPEN_CYCLE + 44)]}
        onClick={() => true}
        onSounds={onSounds}
      />,
    );
    rerender(
      <StrangleOverlay
        snapshot={snapshotWith(strangleWith([OPEN_CYCLE + 60]))}
        cycle={OPEN_CYCLE + 61}
        presses={[pressOn(2, OPEN_CYCLE + 44)]}
        onClick={() => true}
        onSounds={onSounds}
      />,
    );
    expect(onSounds).not.toHaveBeenCalled();
  });

  it('on a failure keeps a standing spore whole until the interface closes, and answers a press then as the client did', () => {
    const resolved = OPEN_TICK + 3;
    const onSounds = vi.fn();
    const view = (cycle: number, presses: ReturnType<typeof pressOn>[] = [], strangle = strangleWith([], resolved)) => (
      <StrangleOverlay
        snapshot={snapshotWith(strangle)}
        cycle={cycle}
        presses={presses}
        onClick={() => false}
        onSounds={onSounds}
      />
    );
    // A1 18889: the standing spore stayed on 10374, opaque, through the frame's close until its late press at +105.
    const { rerender } = render(view(resolved * 30 + 10));
    expect(spores().map((spore) => Number(spore.style.opacity))).toEqual([1, 1, 1, 1]);
    const late = resolved * 30 + 15;
    rerender(view(late, [pressOn(0, late)]));
    rerender(view(late + 1 + SPORE_FADE_CYCLES / 2, [pressOn(0, late)]));
    expect(Number(screen.getAllByRole('button', { name: 'Destroy', hidden: true })[0].style.opacity)).toBeCloseTo(
      0.5,
      5,
    );
    expect(onSounds).toHaveBeenCalledTimes(1);
    // The spores go with the frame when the interface closes, a tick after the failure.
    rerender(view((resolved + 1) * 30, [pressOn(0, late)], null as never));
    expect(screen.queryByTestId('strangle-interface')).toBeNull();
  });

  it('keeps every spore’s hit box clear of the Mobile chrome on a portrait phone, the side panel open', () => {
    const viewport = { width: 390, height: 844 };
    const insets = { top: 47, right: 0, bottom: 34, left: 0 };
    const scale = osmChromeScale({ interfaceScaling: 400, devicePixelRatio: 3, viewport, safeAreaInsets: insets });
    const frame = osmFrame(viewport, insets, scale);
    const area = interfaceClearArea(
      { x: 0, y: 0, ...viewport },
      { frame, side: { panelOpen: true, tabsCollapsed: false, panelOnLeft: false }, hotkeysCollapsed: false },
    );
    render(
      <EncounterInterfaceOverlaySlot
        snapshot={snapshotWith(strangleWith())}
        currentTick={OPEN_TICK + 1}
        onClick={() => true}
        scale={scale}
        viewSize={viewport}
        clearArea={area}
      />,
    );
    // The slot box is the view; inside it everything is in interface pixels times the slot's zoom.
    const zoom = Number(document.querySelector<HTMLElement>('.encounter-interface-overlay-scale')?.style.zoom);
    expect(zoom).toBe(scale);
    const panel = screen.getByTestId('strangle-panel');
    const px = (value: string) => Number.parseFloat(value);
    const boxes: Rect[] = spores().map((spore) => ({
      x: (px(panel.style.left) + px(spore.style.left)) * zoom,
      y: (px(panel.style.top) + px(spore.style.top)) * zoom,
      width: px(spore.style.width) * zoom,
      height: px(spore.style.height) * zoom,
    }));
    expect(boxes).toHaveLength(LAYOUT.length);
    const overlaps = (a: Rect, b: Rect) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const epsilon = 1e-6;
    for (const box of boxes) {
      // At the interface's own size: a 48-pixel spore as big as an inventory slot.
      expect(box.width).toBeCloseTo(SPORE_SIZE * scale);
      expect(box.x).toBeGreaterThanOrEqual(area.bounds.x - epsilon);
      expect(box.y).toBeGreaterThanOrEqual(area.bounds.y - epsilon);
      expect(box.x + box.width).toBeLessThanOrEqual(area.bounds.x + area.bounds.width + epsilon);
      expect(box.y + box.height).toBeLessThanOrEqual(area.bounds.y + area.bounds.height + epsilon);
      for (const chrome of area.chrome) {
        expect(
          overlaps(
            {
              x: box.x + epsilon,
              y: box.y + epsilon,
              width: box.width - 2 * epsilon,
              height: box.height - 2 * epsilon,
            },
            chrome,
          ),
        ).toBe(false);
      }
    }
    // The frame still covers the whole view.
    const root = screen.getByTestId('strangle-interface');
    expect(px(root.style.width) * zoom).toBeCloseTo(viewport.width);
    expect(px(root.style.height) * zoom).toBeCloseTo(viewport.height);
  });

  it('shrinks the panel and its spores to fit a clear area too small for them', () => {
    const area = { bounds: { x: 0, y: 0, width: 120, height: 400 }, chrome: [] };
    render(
      <StrangleOverlay
        snapshot={snapshotWith(strangleWith())}
        cycle={OPEN_CYCLE + 30}
        viewSize={{ width: 120, height: 400 }}
        clearArea={area}
        onClick={() => true}
      />,
    );
    const panel = screen.getByTestId('strangle-panel');
    expect(Number.parseFloat(panel.style.width)).toBeCloseTo(120, 3);
    expect(Number.parseFloat(panel.style.left)).toBeCloseTo(0, 3);
    expect(Number.parseFloat(spores()[0].style.width)).toBeCloseTo(24, 3);
    expect(Number.parseFloat(spores()[0].style.left)).toBeCloseTo(LAYOUT[0][0] / 2, 3);
  });
});
