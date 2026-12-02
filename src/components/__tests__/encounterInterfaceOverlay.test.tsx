// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickProgressProvider } from '../../contexts/TickProgressContext';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import { TickProgressStore } from '../../core/tickProgressStore';
import type { EncounterInterfaceOverlayProps, EncounterPresentationModule } from '../../encounters/presentationModules';
import { EncounterInterfaceOverlaySlot } from '../EncounterInterfaceOverlaySlot';
import { TooltipProvider } from '../Tooltip';

const seenCycles: number[] = [];

function TestOverlay({
  snapshot,
  cycle,
  viewSize,
  clearArea,
  presses,
  onClick,
  onSounds,
}: EncounterInterfaceOverlayProps) {
  seenCycles.push(cycle);
  return (
    <button
      type="button"
      data-testid="test-overlay-button"
      data-kind={snapshot.kind}
      data-cycle={cycle}
      data-view={viewSize ? `${viewSize.width}x${viewSize.height}` : 'none'}
      data-presses={JSON.stringify(presses ?? null)}
      data-clear={JSON.stringify(clearArea ?? null)}
      style={{ pointerEvents: 'auto' }}
      onClick={() => {
        onClick('test', 0);
        onSounds?.([{ type: 'test_sound' } as never]);
      }}
    >
      Spore
    </button>
  );
}

const TEST_MODULE: EncounterPresentationModule = { kind: 'duke', interfaceOverlay: TestOverlay };

vi.mock('../../encounters/presentationModules', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../encounters/presentationModules')>();
  return {
    ...actual,
    encounterPresentationModuleForKind: (kind: string) =>
      kind === TEST_MODULE.kind ? TEST_MODULE : actual.encounterPresentationModuleForKind(kind),
  };
});

function snapshotOf(kind: string): EncounterSnapshot {
  return { kind, state: {}, visuals: {} } as unknown as EncounterSnapshot;
}

afterEach(() => {
  cleanup();
  seenCycles.length = 0;
});

describe('EncounterInterfaceOverlaySlot', () => {
  it("renders the active encounter's overlay, and nothing for a kind without one", () => {
    const { container, rerender } = render(
      <EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={0} onClick={() => false} />,
    );
    expect(screen.getByTestId('test-overlay-button').dataset.kind).toBe('duke');

    rerender(<EncounterInterfaceOverlaySlot snapshot={snapshotOf('lobby')} currentTick={0} onClick={() => false} />);
    expect(screen.queryByTestId('test-overlay-button')).toBeNull();
    expect(container.innerHTML).toBe('');
  });

  it('forwards a pointer click to onClick with the interface id, the component and the client cycle shown, floored', async () => {
    const onClick = vi.fn(() => true);
    const store = new TickProgressStore();
    store.set(10.47);
    render(
      <TickProgressProvider store={store}>
        <EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={10} onClick={onClick} />
      </TickProgressProvider>,
    );
    await userEvent.click(screen.getByTestId('test-overlay-button'));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledWith('test', 0, 314);
  });

  it('hands the overlay the presses and the sound player it is given', async () => {
    const presses = [{ interfaceId: 'test', component: 1, cycle: 77 }];
    const onSounds = vi.fn();
    render(
      <EncounterInterfaceOverlaySlot
        snapshot={snapshotOf('duke')}
        currentTick={0}
        presses={presses}
        onClick={() => true}
        onSounds={onSounds}
      />,
    );
    expect(JSON.parse(screen.getByTestId('test-overlay-button').dataset.presses ?? '')).toEqual(presses);
    await userEvent.click(screen.getByTestId('test-overlay-button'));
    expect(onSounds).toHaveBeenCalledWith([{ type: 'test_sound' }]);
  });

  it('gives its buttons no tab stop and keeps focus off them after a click', async () => {
    render(<EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={0} onClick={() => true} />);
    const button = screen.getByTestId('test-overlay-button');
    expect(button.hasAttribute('tabindex')).toBe(false);
    await userEvent.click(button);
    expect(document.activeElement).not.toBe(button);
  });

  it('is click-through outside the overlay’s own hit targets', () => {
    render(<EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={0} onClick={() => true} />);
    const slot = screen.getByTestId('test-overlay-button').closest('.encounter-interface-overlay');
    expect(slot).toBeInstanceOf(HTMLElement);
    expect((slot as HTMLElement).style.pointerEvents).toBe('none');
    expect((slot as HTMLElement).hasAttribute('tabindex')).toBe(false);
  });

  it('draws the overlay at the game interface scale, the one the game panel draws at, inside a click-through box', () => {
    render(
      <TooltipProvider forcedScale={2.5}>
        <EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={0} onClick={() => true} />
      </TooltipProvider>,
    );
    const scaled = screen.getByTestId('test-overlay-button').parentElement as HTMLElement;
    expect(scaled.classList.contains('encounter-interface-overlay-scale')).toBe(true);
    expect(scaled.style.zoom).toBe('2.5');
    expect(scaled.style.pointerEvents).toBe('none');
  });

  it('follows the game interface scale as it changes, and takes a scale it is given over it', () => {
    const slot = (forcedScale: number, scale?: number) => (
      <TooltipProvider forcedScale={forcedScale}>
        <EncounterInterfaceOverlaySlot
          snapshot={snapshotOf('duke')}
          currentTick={0}
          scale={scale}
          onClick={() => true}
        />
      </TooltipProvider>
    );
    const { rerender } = render(slot(1));
    const zoom = () => (screen.getByTestId('test-overlay-button').parentElement as HTMLElement).style.zoom;
    expect(zoom()).toBe('1');
    rerender(slot(3));
    expect(zoom()).toBe('3');
    rerender(slot(3, 1.5));
    expect(zoom()).toBe('1.5');
  });

  it('gives the overlay the game view size in its own layout pixels, the slot box divided by the UI scale', () => {
    const { rerender } = render(
      <EncounterInterfaceOverlaySlot
        snapshot={snapshotOf('duke')}
        currentTick={0}
        scale={2}
        viewSize={{ width: 1750, height: 1150 }}
        onClick={() => true}
      />,
    );
    expect(screen.getByTestId('test-overlay-button').dataset.view).toBe('875x575');
    rerender(<EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={0} onClick={() => true} />);
    expect(screen.getByTestId('test-overlay-button').dataset.view).toBe('none');
  });

  it('gives the overlay the clear area in its own layout pixels, and carries it on the box for the UI harness', () => {
    const clearArea = {
      bounds: { x: 0, y: 40, width: 390, height: 760 },
      chrome: [{ x: 160, y: 380, width: 160, height: 220 }],
    };
    const { container, rerender } = render(
      <EncounterInterfaceOverlaySlot
        snapshot={snapshotOf('duke')}
        currentTick={0}
        scale={2}
        clearArea={clearArea}
        onClick={() => true}
      />,
    );
    expect(JSON.parse(screen.getByTestId('test-overlay-button').dataset.clear ?? 'null')).toEqual({
      bounds: { x: 0, y: 20, width: 195, height: 380 },
      chrome: [{ x: 80, y: 190, width: 80, height: 110 }],
    });
    const box = container.querySelector<HTMLElement>('.encounter-interface-overlay');
    expect(JSON.parse(box?.dataset.clearArea ?? 'null')).toEqual(clearArea);
    rerender(<EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={0} onClick={() => true} />);
    expect(screen.getByTestId('test-overlay-button').dataset.clear).toBe('null');
    expect(box?.dataset.clearArea).toBeUndefined();
  });

  it('draws at scale 1 outside a game interface and with none given', () => {
    render(<EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={0} onClick={() => true} />);
    const scaled = screen.getByTestId('test-overlay-button').parentElement as HTMLElement;
    expect(scaled.style.zoom).toBe('1');
  });

  it("passes the render loop's interpolated tick as client cycles, re-rendering as it advances", () => {
    const store = new TickProgressStore();
    store.set(10.5);
    render(
      <TickProgressProvider store={store}>
        <EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={10} onClick={() => true} />
      </TickProgressProvider>,
    );
    expect(Number(screen.getByTestId('test-overlay-button').dataset.cycle)).toBe(315);
    act(() => store.set(10.9));
    expect(Number(screen.getByTestId('test-overlay-button').dataset.cycle)).toBeCloseTo(327);
  });

  it('never runs the cycle behind the committed tick when the render loop has not caught up', () => {
    const store = new TickProgressStore();
    store.set(9.95);
    render(
      <TickProgressProvider store={store}>
        <EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={10} onClick={() => true} />
      </TickProgressProvider>,
    );
    expect(Number(screen.getByTestId('test-overlay-button').dataset.cycle)).toBe(300);
  });

  it('falls back to the committed tick without a render loop', () => {
    render(<EncounterInterfaceOverlaySlot snapshot={snapshotOf('duke')} currentTick={4} onClick={() => true} />);
    expect(Number(screen.getByTestId('test-overlay-button').dataset.cycle)).toBe(120);
  });
});
