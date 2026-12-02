import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import type { InterfacePress } from '../../core/encounters/types';
import { type InterfacePlacement, placeInterfaceContent } from '../../layout/interfaceClearArea';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import { WIDGET_MODEL_SCALE, type WidgetModelView } from '../../render/widgetModel/widgetModelMesh';
import type { WidgetModelLayer } from '../../render/widgetModel/widgetModelPoser';
import type { VardorvisState } from './snapshot';
import {
  SPORE_FADE_CYCLES,
  SPORE_PRESS_AFTER_OPEN_TICKS,
  SPORE_SIZE,
  STRANGLE_INTERFACE_ID,
  STRANGLE_PANEL,
} from './strangle';

// How interface 833 draws the Strangle, from cache 2772 (index 3, group 833, decoded independently; the IF3 layout was learned from RuneLite's BSD-2 `cache/src/main/java/net/runelite/cache/definitions/loaders/InterfaceLoader.java` at ba34df51158d41e86365be1250ae018e62b96d14) and the widget records of A1, A2 and the normal-mode kill (20261128-190810-region-4405.jsonl, 20261128-191239-region-4405.jsonl, 20261128-185918-Vardorvis.jsonl). docs/encounters/vardorvis-policy.md#strangle-interface has the derivation; the `strangleInterface.test.ts` fixture pins the decoded components.

/**
 * The two frame models, components 2 and 4 of interface 833. Each fills the root (875×575 recorded), with rotations and offsets 0. Component 2 is drawn before the spores' layer (component 3) and component 4 after it, so the tendrils lie over the spores. Neither has an action or a listener, so the frame takes no clicks; the interface still blocks the game view behind it ({@link strangleBlocksGameView}). The Attacks on Vardorvis recorded on the open tick (A1 cycle 18900, A2 33649 and 35886, normal 7083 and 9161) were entries chosen from menus opened before it, not clicks through the frame.
 *
 * Each plays its opening sequence from the open (30 cycles in cache 2772; the recorded switch to the hold is 31 cycles after the open in all six Strangles), then repeats its hold, and plays its closing one (30 cycles) from the tick the Strangle resolves, the tick before the interface closes (A1 17449 and 18979, A2 33724 and 35974, normal 7159 and 9259).
 */
export const STRANGLE_FRAME_MODELS = [
  // The vortex: a cone receding into the view, transparent toward its middle, with red shards that turn on its frame-based hold (10371, 128 frames over 384 cycles).
  { component: 2, modelId: 48284, seqs: { open: 10370, hold: 10371, close: 10372 } },
  // The tendrils: four spikes the skeletal sequences curl around the edges of the view, closing in on the open and drawing back on the close.
  { component: 4, modelId: 48281, seqs: { open: 10367, hold: 10368, close: 10369 } },
] as const;
/** Components 2 and 4: model zoom 220, orthographic. */
export const STRANGLE_FRAME_VIEW: WidgetModelView = { zoom: 220, orthographic: true };
/**
 * Half the frame's extent while it holds, in model units: the tendrils span about ±525 to ±558 by ±295 to ±322 over 10368 (cache 2772). At its own scale (512 / 220 interface pixels per unit) that covers a view up to about 2,560 by 1,400 interface pixels; only a larger one scales the frame up, so its edges stay covered.
 */
export const STRANGLE_FRAME_COVER = { x: 550, y: 300 } as const;
/** Both opening sequences are 30 cycles long (cache 2772). */
export const STRANGLE_FRAME_OPEN_CYCLES = 30;

/** Each spore, components 6 to 11: model 48285 at zoom 1400 in perspective, rotations and offsets 0, in its 48×48 box. */
export const SPORE_MODEL_ID = 48285;
export const SPORE_VIEW: WidgetModelView = { zoom: 1400, orthographic: false };
/**
 * A spore plays 10373 as it fades in (it grows from nothing and turns to face the view), 10374 while it stands (60 cycles, repeated) and 10375 as it is destroyed and fades out. Recorded: 10373 from the open, 10374 from 17 cycles after it, 10375 from the cycle after the Destroy click until the spore is hidden 17 cycles later (A1 17359, 17376 and 17391 to 17408; every press in `SPORE_PRESSES`). 10375 is 17 one-cycle frames that shrink the spore to about an eighth of its width and carry it 64 model units right and 32 up (cache 2772), so what is left of it drifts off to the right as it fades: that is the small piece the player sees leave the click. The fades are `SPORE_FADE_CYCLES`; the overlay times 10375 and the fade from {@link sporeDestroys}.
 */
export const SPORE_SEQS = { appear: 10373, idle: 10374, destroy: 10375 } as const;

/** Every model id and sequence the interface plays, for the trimmed cache (`VARDORVIS_RENDER_CONFIG.animatedModels`). */
export const STRANGLE_INTERFACE_MODELS = [
  ...STRANGLE_FRAME_MODELS.map(({ modelId, seqs }) => ({ modelId, sequenceIds: Object.values(seqs) })),
  { modelId: SPORE_MODEL_ID, sequenceIds: Object.values(SPORE_SEQS) },
];

/**
 * The frame's scale over its own: 1, as both in-game screenshots show it the same size in interface pixels whatever the view, so a larger view shows more of its spiral; more only where the view would outgrow {@link STRANGLE_FRAME_COVER}.
 */
export function strangleFrameScale(view: { readonly width: number; readonly height: number }): number {
  const unit = WIDGET_MODEL_SCALE / STRANGLE_FRAME_VIEW.zoom;
  return Math.max(
    1,
    view.width / 2 / (STRANGLE_FRAME_COVER.x * unit),
    view.height / 2 / (STRANGLE_FRAME_COVER.y * unit),
  );
}

/** 0 to 1 over the spore fade, from `startCycle`. */
export function sporeFadeProgress(cycle: number, startCycle: number): number {
  return Math.min(1, Math.max(0, (cycle - startCycle) / SPORE_FADE_CYCLES));
}

type Strangle = NonNullable<VardorvisState['strangle']>;

/** Interface 833 blocks the whole game view from its open until it closes: the scene behind it takes no click, menu or hover, as in game (docs/encounters/vardorvis-policy.md#strangle-interface). */
export function strangleBlocksGameView(snapshot: EncounterSnapshot): boolean {
  return snapshot.kind === 'vardorvis' && snapshot.state.strangle !== null;
}

/** A spore's destroy as the client draws it: from `startCycle`, after a press on `pressCycle` (null when only the server's destroy is known). */
export interface SporeDestroy {
  readonly pressCycle: number | null;
  readonly startCycle: number;
}

/** The first client cycle the spores take a press on: the tick after the open. Before it a press on a spore does nothing: it falls to the game view, which the interface blocks. */
export function sporePressCycle(strangle: Strangle): number {
  return (strangle.openTick + SPORE_PRESS_AFTER_OPEN_TICKS) * CLIENT_CYCLES_PER_TICK;
}

/**
 * Each spore's destroy as the client draws it, null while it stands. The client answers a Destroy press itself: 10375 and the fade start on the cycle after the press and its sound on the press, before the click reaches the server, and a second press on a fading spore does nothing (`SPORE_PRESSES`). So the first press on a spore from {@link sporePressCycle} on starts it, whatever the server later makes of the click: the client answered a press a tick after the failure the same way (A1 cycle 18994), and the interface closes a tick after the Strangle resolves anyway. A spore the server destroyed with no press (a recording made before presses were kept) goes from its `destroyedCycle`.
 */
export function sporeDestroys(strangle: Strangle, presses: readonly InterfacePress[]): (SporeDestroy | null)[] {
  const firstCycle = sporePressCycle(strangle);
  return strangle.spores.map((spore, index) => {
    const press = presses.find(
      (entry) => entry.interfaceId === STRANGLE_INTERFACE_ID && entry.component === index && entry.cycle >= firstCycle,
    );
    const server = spore.destroyedCycle;
    if (press && (server === null || server > press.cycle))
      return { pressCycle: press.cycle, startCycle: press.cycle + 1 };
    return server === null ? null : { pressCycle: null, startCycle: server };
  });
}

/** The frame model's sequence and the cycles into it at `cycle`. */
function frameSeq(
  strangle: Strangle,
  seqs: (typeof STRANGLE_FRAME_MODELS)[number]['seqs'],
  cycle: number,
): { seqId: number; seqCycle: number; loop: boolean } {
  const sinceOpen = cycle - strangle.openTick * CLIENT_CYCLES_PER_TICK;
  // A Strangle resolved after the displayed cycle (a backward seek) is drawn still holding.
  const resolvedTick = strangle.resolvedTick ?? null;
  const closeCycle = resolvedTick === null ? null : resolvedTick * CLIENT_CYCLES_PER_TICK;
  if (closeCycle !== null && cycle >= closeCycle)
    return { seqId: seqs.close, seqCycle: cycle - closeCycle, loop: false };
  if (sinceOpen < STRANGLE_FRAME_OPEN_CYCLES) return { seqId: seqs.open, seqCycle: sinceOpen, loop: false };
  return { seqId: seqs.hold, seqCycle: sinceOpen - STRANGLE_FRAME_OPEN_CYCLES, loop: true };
}

/**
 * The interface's models at `cycle`, in draw order: the vortex, the spores still drawn (in component order), then the tendrils. `view` is the game view in the overlay's (UI-scaled) pixels. The frame is centred on it at {@link strangleFrameScale}; the spores' panel is its interface size, 240×144, centred in it as the recorded one was (317, 215 of 875×575), or at `panel`, where the overlay placed it clear of the chrome (`placeInterfaceContent`), shrunk when no clear place holds it whole. A spore's destroy is timed from its press ({@link sporeDestroys}). Everything comes from the snapshot, `presses` and `cycle`, so a replay seek redraws it exactly.
 */
export function strangleModelLayers(
  strangle: Strangle,
  cycle: number,
  view: { readonly width: number; readonly height: number },
  presses: readonly InterfacePress[] = [],
  panel: InterfacePlacement = placeInterfaceContent(STRANGLE_PANEL, view, null),
): WidgetModelLayer[] {
  const panelScale = panel.scale;
  const frameScale = strangleFrameScale(view);
  const viewBox = { x: 0, y: 0, width: view.width, height: view.height };
  const frame = ({ component, modelId, seqs }: (typeof STRANGLE_FRAME_MODELS)[number]): WidgetModelLayer => ({
    key: `frame-${component}`,
    modelId,
    view: STRANGLE_FRAME_VIEW,
    box: viewBox,
    scale: frameScale,
    opacity: 1,
    ...frameSeq(strangle, seqs, cycle),
  });
  const openCycle = strangle.openTick * CLIENT_CYCLES_PER_TICK;
  const panelX = panel.x;
  const panelY = panel.y;
  const spores: WidgetModelLayer[] = [];
  const destroys = sporeDestroys(strangle, presses);
  for (const [index, spore] of strangle.spores.entries()) {
    const destroy = destroys[index];
    // A spore destroyed after the displayed cycle (a backward seek, or a press shown from the next cycle) is drawn whole.
    const fading = destroy !== null && cycle >= destroy.startCycle;
    const fadeOut = fading ? sporeFadeProgress(cycle, destroy.startCycle) : 0;
    if (fadeOut >= 1) continue;
    const sinceOpen = cycle - openCycle;
    const seq = fading
      ? { seqId: SPORE_SEQS.destroy, seqCycle: cycle - destroy.startCycle, loop: false }
      : sinceOpen < SPORE_FADE_CYCLES
        ? { seqId: SPORE_SEQS.appear, seqCycle: sinceOpen, loop: false }
        : { seqId: SPORE_SEQS.idle, seqCycle: sinceOpen - SPORE_FADE_CYCLES, loop: true };
    spores.push({
      key: `spore-${index}`,
      modelId: SPORE_MODEL_ID,
      view: SPORE_VIEW,
      box: {
        x: panelX + spore.x * panelScale,
        y: panelY + spore.y * panelScale,
        width: SPORE_SIZE * panelScale,
        height: SPORE_SIZE * panelScale,
      },
      scale: panelScale,
      opacity: fading ? 1 - fadeOut : sporeFadeProgress(cycle, openCycle),
      ...seq,
    });
  }
  const [vortex, tendrils] = STRANGLE_FRAME_MODELS;
  return [frame(vortex), ...spores, frame(tendrils)];
}
