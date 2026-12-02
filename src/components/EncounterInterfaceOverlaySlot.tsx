import type React from 'react';
import { type ComponentType, useContext, useMemo, useSyncExternalStore } from 'react';
import { useTickProgressStore } from '../contexts/TickProgressContext';
import type { EncounterSnapshot } from '../core/encounters/snapshot';
import type { InterfacePress } from '../core/encounters/types';
import type { EmittableGameEvent } from '../core/events/TickEvents';
import {
  type EncounterInterfaceOverlayProps,
  encounterPresentationModuleForKind,
} from '../encounters/presentationModules';
import { type InterfaceClearArea, scaleClearArea } from '../layout/interfaceClearArea';
import { CLIENT_CYCLES_PER_TICK } from '../render/core/animation';
import type { WidgetModelSource } from '../render/widgetModel/widgetModelPoser';
import { TooltipScaleContext } from './Tooltip/tooltipTypes';

const noopSubscribe = (): (() => void) => () => {};
const NO_PRESSES: readonly InterfacePress[] = [];

// Cancelling mousedown's default keeps a click from focusing the overlay's buttons, where Space and the arrows would stop reaching the game (docs/agent-reference.md, Keyboard and focus policy). Clicks and taps still land.
const preventFocusOnClick = (event: React.MouseEvent) => event.preventDefault();

export interface EncounterInterfaceOverlaySlotProps {
  readonly snapshot: EncounterSnapshot;
  /** The committed simulation tick, the floor for the cycle when the render loop has not caught up or is absent. */
  readonly currentTick: number;
  /** A press on a component of the overlay, with the client cycle it was shown on, floored (`InterfacePress`). */
  readonly onClick: (interfaceId: string, component: number, cycle: number) => boolean;
  /** The player's presses on the interface, handed to the overlay (`EncounterInterfaceOverlayProps.presses`). */
  readonly presses?: readonly InterfacePress[];
  /** Plays the overlay's own sounds (`EncounterInterfaceOverlayProps.onSounds`). */
  readonly onSounds?: (events: readonly EmittableGameEvent[]) => void;
  /**
   * Overrides the scale the overlay draws at. Left out, it is the game interface scale (see {@link EncounterInterfaceOverlaySlot}); the UI harness, which mounts the slot outside the game's tree, passes the one the game panel shows.
   */
  readonly scale?: number;
  /** The slot box's size in CSS pixels, the visible game view; the overlay gets it divided by `scale` as `viewSize`. */
  readonly viewSize?: { readonly width: number; readonly height: number };
  /**
   * The part of the slot box the chrome leaves clear, in CSS pixels local to the box (`interfaceClearArea`); the overlay gets it divided by `scale` as `clearArea`. Also on the box as `data-clear-area`, for the UI harness's preview, which mounts a slot of its own outside the game's tree.
   */
  readonly clearArea?: InterfaceClearArea | null;
  /** The cache loaders interface models are drawn from; null until the cache has loaded. */
  readonly models?: WidgetModelSource | null;
  /** Where the slot sits; it centres the overlay inside. */
  readonly style?: React.CSSProperties;
}

/** Whether the displayed encounter's interface blocks the game view now ({@link EncounterPresentationModule.interfaceBlocksGameView}). */
export function encounterInterfaceBlocksGameView(snapshot: EncounterSnapshot): boolean {
  return encounterPresentationModuleForKind(snapshot.kind)?.interfaceBlocksGameView?.(snapshot) ?? false;
}

/**
 * Grid's one mount for the displayed encounter's {@link EncounterPresentationModule.interfaceOverlay}. Renders nothing, and subscribes to nothing, for an encounter without one.
 *
 * An encounter interface is in game interface pixels, so it draws at the game interface scale, as CSS `zoom` on the box around it: the scale the TooltipProvider gives the game panel (inventory, orbs, minimap), which is the Stretched Mode plugin's UI scale in the resizable layouts, the frame's stretch in Fixed (with its integer scaling) and the mobile frame's scale in Mobile, 1 with the plugin off, and the recorder's in a replay. The overlay is laid out in interface pixels and gets the view in them (`viewSize`), so a 48-pixel component is as big on screen as a 48-pixel element of the inventory, as RuneLite's stretched mode scales an interface with the inventory. Outside a TooltipProvider the scale is 1.
 *
 * A press reaches `onClick` with the cycle the overlay showed, floored, so the host can keep it (`InterfacePress`) for the overlay to answer from the next cycle.
 */
export function EncounterInterfaceOverlaySlot(props: EncounterInterfaceOverlaySlotProps) {
  const Overlay = encounterPresentationModuleForKind(props.snapshot.kind)?.interfaceOverlay;
  if (!Overlay) return null;
  return <MountedOverlay {...props} Overlay={Overlay} />;
}

function MountedOverlay({
  snapshot,
  currentTick,
  onClick,
  presses,
  onSounds,
  scale: givenScale,
  viewSize,
  clearArea,
  models,
  style,
  Overlay,
}: EncounterInterfaceOverlaySlotProps & {
  readonly Overlay: ComponentType<EncounterInterfaceOverlayProps>;
}) {
  const gameScale = useContext(TooltipScaleContext);
  const scale = givenScale ?? gameScale ?? 1;
  // Unlike the infobox timers, this snapshots the raw per-frame value: fades timed in client cycles need every frame. Only this subtree re-renders, and only while the encounter has an overlay.
  const store = useTickProgressStore();
  const interpolatedTick = useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    () => store?.getSnapshot() ?? currentTick,
    () => currentTick,
  );
  const cycle = Math.max(interpolatedTick, currentTick) * CLIENT_CYCLES_PER_TICK;
  const press = (interfaceId: string, component: number) => onClick(interfaceId, component, Math.floor(cycle));
  // Memoised: the overlay re-renders every frame, and places its content from this.
  const overlayClearArea = useMemo(() => (clearArea ? scaleClearArea(clearArea, scale) : null), [clearArea, scale]);
  const clearAreaAttribute = useMemo(() => (clearArea ? JSON.stringify(clearArea) : undefined), [clearArea]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only cancels focus-on-click for the buttons inside; pointer and touch only (Keyboard and focus policy).
    <div
      className="encounter-interface-overlay"
      data-clear-area={clearAreaAttribute}
      onMouseDown={preventFocusOnClick}
      style={{
        position: 'absolute',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        ...style,
      }}
    >
      <div className="encounter-interface-overlay-scale" style={{ zoom: scale, pointerEvents: 'none' }}>
        <Overlay
          snapshot={snapshot}
          cycle={cycle}
          currentTick={currentTick}
          viewSize={viewSize ? { width: viewSize.width / scale, height: viewSize.height / scale } : null}
          clearArea={overlayClearArea}
          models={models ?? null}
          presses={presses ?? NO_PRESSES}
          onClick={press}
          onSounds={onSounds}
        />
      </div>
    </div>
  );
}
