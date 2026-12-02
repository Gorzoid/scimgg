import { useLayoutEffect, useRef, useState } from 'react';
import type { WidgetModelTriangles } from './widgetModelMesh';
import { type WidgetModelLayer, WidgetModelPoser, type WidgetModelSource } from './widgetModelPoser';
import { createWidgetModelRenderer, type WidgetModelRenderer } from './widgetModelRenderer';

export interface WidgetModelCanvasProps {
  /** The canvas's layout size; layer boxes are in these pixels. */
  readonly width: number;
  readonly height: number;
  /** Drawn in order, later layers over earlier ones. */
  readonly layers: readonly WidgetModelLayer[];
  /** Null until the cache has loaded; nothing is drawn then. */
  readonly source: WidgetModelSource | null;
  /** Hears whether the layers are being drawn: false without a source, a WebGL2 context, or a model that loads. */
  readonly onDrawnChange?: (drawn: boolean) => void;
  readonly className?: string;
}

/** Device pixels per CSS pixel at most: the canvas covers the whole game view and is redrawn every frame. */
const MAX_DPR = 2;

/** One mount's canvas and what it last drew. */
interface Surface {
  readonly canvas: HTMLCanvasElement;
  renderer: WidgetModelRenderer | null;
  backingWidth: number;
  backingHeight: number;
  /** The batches and backing size of the last draw, to skip a draw that would change nothing. */
  drawn: { readonly batches: readonly WidgetModelTriangles[]; readonly width: number; readonly height: number } | null;
}

function createRenderer(canvas: HTMLCanvasElement): WidgetModelRenderer | null {
  try {
    return createWidgetModelRenderer(canvas);
  } catch {
    return null;
  }
}

/**
 * Interface models drawn on a transparent canvas of their own, over whatever is under it. Pointer events pass through it.
 *
 * Each mount creates its canvas and WebGL2 context, and its unmount releases the context, so interfaces opening and closing never pile up live contexts (the browser drops the oldest past its cap, likely the game scene's). React's development double mount therefore gets a fresh canvas the second time. A context the browser loses is rebuilt when it is restored; until then the layers are reported not drawn. The backing store follows the canvas's rendered size, measured when it resizes, so it stays sharp under CSS zoom and the device pixel ratio; a frame whose layers and size have not changed is not redrawn.
 */
export function WidgetModelCanvas({ width, height, layers, source, onDrawnChange, className }: WidgetModelCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<Surface | null>(null);
  const sizeRef = useRef({ width, height });
  sizeRef.current = { width, height };
  // Bumped when the surface changes outside a render (created, resized, lost, restored), to draw again.
  const [, setGeneration] = useState(0);
  const poserRef = useRef<{ source: WidgetModelSource; poser: WidgetModelPoser } | null>(null);
  const drawnRef = useRef<boolean | null>(null);
  const onDrawnChangeRef = useRef(onDrawnChange);
  onDrawnChangeRef.current = onDrawnChange;

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const canvas = document.createElement('canvas');
    canvas.dataset.testid = 'widget-model-surface';
    Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
    host.appendChild(canvas);
    const surface: Surface = {
      canvas,
      renderer: createRenderer(canvas),
      backingWidth: 1,
      backingHeight: 1,
      drawn: null,
    };
    surfaceRef.current = surface;
    const redraw = () => setGeneration((generation) => generation + 1);
    const measure = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      surface.backingWidth = Math.max(1, Math.round((rect.width || sizeRef.current.width) * dpr));
      surface.backingHeight = Math.max(1, Math.round((rect.height || sizeRef.current.height) * dpr));
    };
    measure();
    const resizes =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            measure();
            redraw();
          })
        : null;
    resizes?.observe(canvas);
    const onLost = (event: Event) => {
      event.preventDefault();
      surface.renderer = null;
      surface.drawn = null;
      redraw();
    };
    const onRestored = () => {
      surface.renderer = createRenderer(canvas);
      surface.drawn = null;
      redraw();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    redraw();
    return () => {
      resizes?.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      surface.renderer?.dispose();
      surface.renderer = null;
      canvas.remove();
      if (surfaceRef.current === surface) surfaceRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    let drawn = false;
    const surface = surfaceRef.current;
    if (surface?.renderer && source) {
      if (poserRef.current?.source !== source) poserRef.current = { source, poser: new WidgetModelPoser(source) };
      const batches = poserRef.current.poser.trianglesOf(layers);
      if (batches) {
        const { backingWidth, backingHeight } = surface;
        const last = surface.drawn;
        // The poser hands back the same triangles while a layer's pose, box and opacity stay.
        const unchanged =
          last !== null &&
          last.width === backingWidth &&
          last.height === backingHeight &&
          last.batches.length === batches.length &&
          last.batches.every((batch, index) => batch === batches[index]);
        if (!unchanged) {
          surface.renderer.draw(batches, width, height, backingWidth, backingHeight);
          surface.drawn = { batches, width: backingWidth, height: backingHeight };
        }
        drawn = true;
      }
    }
    if (!drawn && surface) surface.drawn = null;
    if (drawnRef.current !== drawn) {
      drawnRef.current = drawn;
      onDrawnChangeRef.current?.(drawn);
    }
  });

  return (
    <div
      ref={hostRef}
      className={className}
      data-testid="widget-model-canvas"
      data-layers={layers.map((layer) => layer.key).join(' ')}
      style={{ position: 'absolute', left: 0, top: 0, width, height, pointerEvents: 'none' }}
    />
  );
}
