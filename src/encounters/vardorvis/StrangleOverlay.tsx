import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { InterfacePress } from '../../core/encounters/types';
import { placeInterfaceContent } from '../../layout/interfaceClearArea';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import { WidgetModelCanvas } from '../../render/widgetModel/WidgetModelCanvas';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';
import { vardorvisAudioEvent } from './audioCues';
import {
  SPORE_FADE_CYCLES,
  SPORE_SIZE,
  STRANGLE_INTERFACE_ID,
  STRANGLE_PANEL,
  STRANGLE_RECORDED_VIEW,
} from './strangle';
import {
  type SporeDestroy,
  sporeDestroys,
  sporeFadeProgress,
  sporePressCycle,
  strangleModelLayers,
} from './strangleInterface';

// Drawn only while the cache models cannot be (no cache yet, as in the UI harness, or no WebGL2): a disc in blood reds in each spore's box. It is scene art, not app chrome, so it takes no DESIGN.md tokens.
const SPORE_FILL = 'radial-gradient(circle at 38% 34%, #d0503e 0%, #8e1c17 46%, #4a0a08 100%)';
const SPORE_RIM = '#2a0604';

/**
 * The Strangle (interface 833), drawn from the snapshot over the game view: the vine frame around the view's edges and the spores, as the cache models the interface draws (`strangleInterface.ts`), with one press on a spore destroying it. Everything is derived from `cycle`, the committed `currentTick` (the press gate) and the snapshot, so a replay seek redraws it exactly. Pointer and touch only, with no focus (AGENTS.md, UI Safeguards).
 *
 * The frame frames the whole view and takes no press itself. The game view behind it is blocked while the interface is open (`interfaceBlocksGameView`), so a press that falls through it does nothing. The spores' panel keeps its interface size (240×144, 48×48 spores) on any view, times the game interface scale the slot applies, centred on the view: a larger client shows more of the frame, not larger spores. Where the chrome covers the centre (a portrait phone with the Mobile side panel open) the panel moves to the nearest place `clearArea` leaves clear, and where no clear place holds it whole it shrinks to fit one (`placeInterfaceContent`), so every spore can be pressed. Each spore's hit area is its full recorded 48×48 box at its recorded place, so neighbouring boxes overlap as they do in the client (open question 38). Later spores are stacked over earlier ones, as the client draws a layer's children in component order, and a press on an overlap goes to the top one only.
 *
 * A press is answered as the client answers it, from `presses` rather than the snapshot: the spore's destroy and fade start on the next cycle and its sound plays on the press ({@link sporeDestroys}), while the click reaches the server through the input lag. A pressed spore keeps catching presses until its fade ends, as the client's did (A1 clicked a fading spore again at cycle 18942), but they do nothing. On the open tick the spores catch nothing, and a press there falls to the blocked game view and does nothing ({@link sporePressCycle}).
 */
export function StrangleOverlay({
  snapshot,
  cycle,
  currentTick,
  viewSize,
  clearArea,
  models,
  presses = NO_PRESSES,
  onClick,
  onSounds,
}: EncounterInterfaceOverlayProps) {
  const [modelsDrawn, setModelsDrawn] = useState(false);
  const strangle = snapshot.kind === 'vardorvis' ? snapshot.state.strangle : null;
  const destroys = strangle ? sporeDestroys(strangle, presses) : [];
  useSporeSounds(strangle?.openTick ?? null, destroys, cycle, onSounds);
  const view = viewSize ?? STRANGLE_RECORDED_VIEW;
  const panel = useMemo(
    () => placeInterfaceContent(STRANGLE_PANEL, { width: view.width, height: view.height }, clearArea ?? null),
    [view.width, view.height, clearArea],
  );
  if (!strangle) return null;
  const openCycle = strangle.openTick * CLIENT_CYCLES_PER_TICK;
  const fadeIn = sporeFadeProgress(cycle, openCycle);
  // On the open tick the spores take no press, and it falls to the blocked game view (`sporePressCycle`). The gate uses the committed tick, as the engine's does, so a press shown at open + 1 while the engine still holds the open tick is not drawn as a destroy the engine then refuses.
  const committedTick = currentTick ?? Math.floor(cycle / CLIENT_CYCLES_PER_TICK);
  const pressable = committedTick * CLIENT_CYCLES_PER_TICK >= sporePressCycle(strangle);
  // The spores keep their interface size whatever the view, as in game (the slot applies the game interface scale), unless no clear place holds the panel whole.
  const px = (value: number) => `${value}px`;
  const size = (value: number) => px(value * panel.scale);
  return (
    <div
      data-testid="strangle-interface"
      style={{ position: 'relative', width: view.width, height: view.height, pointerEvents: 'none' }}
    >
      <WidgetModelCanvas
        width={view.width}
        height={view.height}
        layers={strangleModelLayers(strangle, cycle, view, presses, panel)}
        source={models ?? null}
        onDrawnChange={setModelsDrawn}
      />
      <div
        data-testid="strangle-panel"
        style={{
          position: 'absolute',
          left: panel.x,
          top: panel.y,
          width: size(STRANGLE_PANEL.width),
          height: size(STRANGLE_PANEL.height),
          pointerEvents: 'none',
        }}
      >
        {strangle.spores.map((spore, index) => {
          const destroy = destroys[index];
          // A spore destroyed after the displayed cycle (a backward seek, or a press shown from the next cycle) is drawn whole.
          const fading = destroy !== null && cycle >= destroy.startCycle;
          const fadeOut = fading ? sporeFadeProgress(cycle, destroy.startCycle) : 0;
          if (fadeOut >= 1) return null;
          const press = (event: React.PointerEvent) => {
            if (event.button !== 0) return;
            onClick(STRANGLE_INTERFACE_ID, index);
          };
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: the index is the spore's component id, fixed while the interface is open.
              key={index}
              type="button"
              aria-label="Destroy"
              onPointerDown={destroy === null && pressable ? press : undefined}
              // The slot already cancels mousedown's default; doing it here too keeps the overlay focus-free when mounted alone (the UI harness preview).
              onMouseDown={(event) => event.preventDefault()}
              onContextMenu={(event) => event.preventDefault()}
              style={{
                position: 'absolute',
                left: size(spore.x),
                top: size(spore.y),
                width: size(SPORE_SIZE),
                height: size(SPORE_SIZE),
                zIndex: index + 1,
                padding: 0,
                border: 0,
                background: 'transparent',
                cursor: 'default',
                touchAction: 'none',
                opacity: String(fading ? 1 - fadeOut : fadeIn),
                pointerEvents: pressable ? 'auto' : 'none',
              }}
            >
              {!modelsDrawn && (
                <span
                  style={{
                    display: 'block',
                    width: '100%',
                    height: '100%',
                    borderRadius: '50%',
                    background: SPORE_FILL,
                    boxShadow: `inset 0 0 0 2px ${SPORE_RIM}`,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const NO_PRESSES: readonly InterfacePress[] = [];

/**
 * Plays the spore sound (7104) as the shown cycle reaches each spore's press, as the client plays it on the click (every recorded press on a standing spore, `SPORE_PRESSES`). Each press sounds once while the cycle stays at or past it; a seek back before it lets it sound again, and a seek past the end of its fade, or a press already shown when the overlay mounts, plays nothing. A destroy the server made with no press is silent here: a recording made before presses were kept carries that sound in its own events.
 */
function useSporeSounds(
  openTick: number | null,
  destroys: readonly (SporeDestroy | null)[],
  cycle: number,
  onSounds: EncounterInterfaceOverlayProps['onSounds'],
): void {
  const heard = useRef<Set<string> | null>(null);
  useEffect(() => {
    const mounting = heard.current === null;
    const keys = heard.current ?? new Set<string>();
    heard.current = keys;
    let due = 0;
    destroys.forEach((destroy, index) => {
      if (destroy?.pressCycle == null) return;
      const key = `${openTick}:${index}:${destroy.pressCycle}`;
      if (cycle < destroy.pressCycle) {
        keys.delete(key);
        return;
      }
      if (keys.has(key)) return;
      keys.add(key);
      if (!mounting && cycle - destroy.pressCycle < SPORE_FADE_CYCLES) due += 1;
    });
    if (due > 0) onSounds?.(Array.from({ length: due }, () => vardorvisAudioEvent('sporeDestroyed')));
  });
}
