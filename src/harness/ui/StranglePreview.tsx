import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CacheManager } from '../../cache/CacheManager';
import { EncounterInterfaceOverlaySlot } from '../../components/EncounterInterfaceOverlaySlot';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import type { InterfacePress } from '../../core/encounters/types';
import { mulberry32 } from '../../core/rng';
import { layoutSpores, STRANGLE_INTERFACE_ID } from '../../encounters/vardorvis/strangle';
import type { InterfaceClearArea } from '../../layout/interfaceClearArea';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import type { WidgetModelSource } from '../../render/widgetModel/widgetModelPoser';

/** Grid's layer for the encounter interface (Grid.tsx `ENCOUNTER_INTERFACE_Z`). */
const ENCOUNTER_INTERFACE_Z = 15;
// The interface opened a tick before the preview's tick, so the spores have finished fading in.
const OPEN_TICK = 0;

/**
 * Dev-only preview of the Vardorvis Strangle's spores (`?strangle=4`, 5 or 6), with the interface's cache models when `?strangleModels=1`.
 *
 * A Strangle only opens deep in a fight, which the harness must not drive (AGENTS.md, browser reach limit), so like `RenderStatusPreview` this mounts the real `EncounterInterfaceOverlaySlot` with a Vardorvis snapshot of its own and portals it into Grid's container on Grid's layer, at the game interface scale Grid's own slot draws at and with the clear area Grid gives it (read off that slot's zoom and its `data-clear-area`, as the preview sits outside Grid's tree). A click on a spore is kept as a press, as the app keeps it, and destroys the spore as the engine would, on the preview's next tick, so the spore goes; the fade itself is covered by `StrangleOverlay.test.tsx`, because the harness runs no render loop to step the client cycle.
 */
export function StranglePreview({ spores, models = false }: { spores: 4 | 5 | 6; models?: boolean }) {
  const modelSource = useHarnessModelSource(models);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [viewSize, setViewSize] = useState<{ width: number; height: number } | undefined>(undefined);
  const [scale, setScale] = useState(1);
  const [clearArea, setClearArea] = useState<InterfaceClearArea | null>(null);
  const [presses, setPresses] = useState<readonly InterfacePress[]>([]);
  const [tick, setTick] = useState(OPEN_TICK + 1);
  const [destroyed, setDestroyed] = useState<ReadonlyMap<number, number>>(new Map());
  const layout = useMemo(() => layoutSpores(spores, mulberry32(spores)), [spores]);

  useEffect(() => {
    const container = document.querySelector('.scene-viewport')?.parentElement ?? null;
    setHost(container);
    if (!container) return;
    // Grid passes its visible scene rect; with no drawers open in the harness that is the container. Grid's own slot (empty, with no Strangle in its snapshot) draws at the game interface scale.
    const gridSlot = [...container.querySelectorAll<HTMLElement>('.encounter-interface-overlay-scale')].find(
      (element) => !element.closest('[data-strangle-preview]'),
    );
    // Its box carries the clear area Grid gives it (the Mobile chrome to dodge), in the same box's pixels.
    const gridBox = gridSlot?.closest<HTMLElement>('.encounter-interface-overlay') ?? null;
    let clearAreaJson: string | undefined;
    const measure = () => {
      setViewSize({ width: container.clientWidth, height: container.clientHeight });
      setScale(Number(gridSlot?.style.zoom) || 1);
      const json = gridBox?.dataset.clearArea;
      if (json === clearAreaJson) return;
      clearAreaJson = json;
      setClearArea(json ? (JSON.parse(json) as InterfaceClearArea) : null);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(container);
    const zoom = new MutationObserver(measure);
    if (gridSlot) zoom.observe(gridSlot, { attributes: true, attributeFilter: ['style'] });
    if (gridBox) zoom.observe(gridBox, { attributes: true, attributeFilter: ['data-clear-area'] });
    return () => {
      sizes.disconnect();
      zoom.disconnect();
    };
  }, []);

  if (!host) return null;
  const snapshot = {
    kind: 'vardorvis',
    state: {
      phase: 'fighting',
      bossHp: 1000,
      nextAxeWaveTick: null,
      bleedHitsLeft: 0,
      nextHeadTick: null,
      headsInFlight: 0,
      exitRockLocId: 0,
      strangle: {
        openTick: OPEN_TICK,
        spores: layout.map(([x, y], index) => ({ x, y, destroyedCycle: destroyed.get(index) ?? null })),
      },
    },
    visuals: { tendrilWall: [] },
  } as const satisfies EncounterSnapshot;
  const onClick = (interfaceId: string, component: number, cycle: number): boolean => {
    setPresses([...presses, { interfaceId, component, cycle }]);
    if (interfaceId !== STRANGLE_INTERFACE_ID || destroyed.has(component) || !layout[component]) return false;
    // Destroyed on this tick and drawn a tick later, when its fade is over.
    setDestroyed(new Map(destroyed).set(component, tick * CLIENT_CYCLES_PER_TICK));
    setTick(tick + 1);
    return true;
  };
  return createPortal(
    <div data-strangle-preview="" style={{ display: 'contents' }}>
      <EncounterInterfaceOverlaySlot
        snapshot={snapshot}
        currentTick={tick}
        scale={scale}
        viewSize={viewSize}
        clearArea={clearArea}
        models={modelSource}
        presses={presses}
        onClick={onClick}
        style={{ inset: 0, zIndex: ENCOUNTER_INTERFACE_Z }}
      />
    </div>,
    host,
  );
}

/**
 * The harness boots with no cache, so with `?strangleModels=1` the preview loads the mirror itself (from IndexedDB once stored) to draw the interface's models; without it the overlay draws its stand-in discs. Null until loaded or when loading fails.
 */
function useHarnessModelSource(enabled: boolean): WidgetModelSource | null {
  const [source, setSource] = useState<WidgetModelSource | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const manager = new CacheManager();
    manager
      .ensureCache()
      .then(() => {
        const modelLoader = manager.getModelLoader();
        const animationSystem = manager.getAnimationSystem();
        if (!cancelled && modelLoader && animationSystem) setSource({ modelLoader, animationSystem });
      })
      .catch((error: unknown) => console.warn('StranglePreview: the cache did not load', error));
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return source;
}
