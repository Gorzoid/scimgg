// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SeqType } from '../../../rs/config/seqtype/SeqType';
import { ModelData } from '../../../rs/model/ModelData';
import { createMockWebGL2Context } from '../../../test/mocks/webgl-mock';
import type { AnimationSystem } from '../../core/animation';
import { WidgetModelCanvas } from '../WidgetModelCanvas';
import { type WidgetModelLayer, WidgetModelPoser, type WidgetModelSource } from '../widgetModelPoser';

function triangleModel(): ModelData {
  const model = new ModelData();
  model.verticesCount = 3;
  model.usedVertexCount = 3;
  model.verticesX = new Int32Array([-100, 100, -100]);
  model.verticesY = new Int32Array([-100, -100, 100]);
  model.verticesZ = new Int32Array([0, 0, 0]);
  model.faceCount = 1;
  model.indices1 = new Int32Array([0]);
  model.indices2 = new Int32Array([2]);
  model.indices3 = new Int32Array([1]);
  model.faceColors = new Uint16Array([960]);
  return model;
}

function sourceOf(frameLengths: number[] = [3, 3, 3]): {
  source: WidgetModelSource;
  getModel: ReturnType<typeof vi.fn>;
  loadFrame: ReturnType<typeof vi.fn>;
} {
  const getModel = vi.fn((id: number) => (id === 1 ? triangleModel() : undefined));
  const loadFrame = vi.fn(() => undefined);
  const animationSystem = {
    isInitialized: () => true,
    loadSeqType: (id: number) => {
      const seq = new SeqType(id, { name: 'osrs', game: 'oldschool', environment: 'live', revision: 242 } as never);
      seq.frameIds = frameLengths.map((_, index) => 100 + index);
      seq.frameLengths = frameLengths;
      return seq;
    },
    loadFrame,
    loadSkeletalSeq: () => undefined,
  } as unknown as AnimationSystem;
  return { source: { modelLoader: { getModel }, animationSystem }, getModel, loadFrame };
}

const layer = (overrides: Partial<WidgetModelLayer> = {}): WidgetModelLayer => ({
  key: 'a',
  modelId: 1,
  view: { zoom: 100, orthographic: true },
  box: { x: 0, y: 0, width: 100, height: 100 },
  scale: 1,
  opacity: 1,
  seqId: 7,
  seqCycle: 0,
  loop: false,
  ...overrides,
});

describe('WidgetModelPoser', () => {
  it('decodes each model once and poses each layer at its sequence frame, looping or held', () => {
    const { source, getModel, loadFrame } = sourceOf();
    const poser = new WidgetModelPoser(source);
    poser.trianglesOf([layer({ key: 'a', seqCycle: 4 }), layer({ key: 'b', seqCycle: 10, loop: true })]);
    expect(getModel).toHaveBeenCalledTimes(1);
    // 4 cycles in is frame 1; 10 cycles into a 9-cycle loop is frame 0; past the end of a held clip, its last frame.
    expect(loadFrame.mock.calls.map(([id]) => id)).toEqual([101, 100]);
    poser.trianglesOf([layer({ key: 'a', seqCycle: 50 })]);
    expect(loadFrame).toHaveBeenLastCalledWith(102);
  });

  it('keeps a layer’s triangles while its pose, box and opacity stay', () => {
    const { source, loadFrame } = sourceOf();
    const poser = new WidgetModelPoser(source);
    const [first] = poser.trianglesOf([layer({ seqCycle: 0 })]) ?? [];
    const [same] = poser.trianglesOf([layer({ seqCycle: 2 })]) ?? [];
    expect(same).toBe(first);
    expect(loadFrame).toHaveBeenCalledTimes(1);
    const [moved] = poser.trianglesOf([layer({ seqCycle: 2, opacity: 0.5 })]) ?? [];
    expect(moved).not.toBe(first);
  });

  it('gives null when a model does not load', () => {
    const { source } = sourceOf();
    expect(new WidgetModelPoser(source).trianglesOf([layer(), layer({ key: 'b', modelId: 2 })])).toBeNull();
  });
});

describe('WidgetModelCanvas', () => {
  let drawArrays: ReturnType<typeof vi.fn>;
  let loseContext: ReturnType<typeof vi.fn>;
  let contexts: number;
  beforeEach(() => {
    drawArrays = vi.fn();
    loseContext = vi.fn();
    contexts = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => {
      if (kind !== 'webgl2') return null;
      contexts++;
      const gl = createMockWebGL2Context() as unknown as Record<string, unknown>;
      return Object.assign(gl, {
        isContextLost: () => false,
        getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
        blendFunc: () => {},
        getAttribLocation: () => 0,
        drawArrays,
      });
    }) as never);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const surfaces = () => document.querySelectorAll('[data-testid="widget-model-surface"]');

  it('draws its layers on a canvas that lets pointer events through, and says so', () => {
    const { source } = sourceOf();
    const onDrawnChange = vi.fn();
    const { getByTestId } = render(
      <WidgetModelCanvas width={200} height={100} layers={[layer()]} source={source} onDrawnChange={onDrawnChange} />,
    );
    const host = getByTestId('widget-model-canvas');
    expect(host.style.pointerEvents).toBe('none');
    expect(host.dataset.layers).toBe('a');
    expect(surfaces()).toHaveLength(1);
    expect(drawArrays).toHaveBeenCalledWith(expect.anything(), 0, 3);
    expect(onDrawnChange).toHaveBeenLastCalledWith(true);
  });

  it('releases its context on unmount, and under StrictMode’s double mount still draws on a fresh one', () => {
    const { source } = sourceOf();
    const view = (
      <StrictMode>
        <WidgetModelCanvas width={200} height={100} layers={[layer()]} source={source} />
      </StrictMode>
    );
    const { unmount } = render(view);
    // The first mount's context was released when React unmounted it; the second mount's draws.
    expect(contexts).toBe(2);
    expect(loseContext).toHaveBeenCalledTimes(1);
    expect(surfaces()).toHaveLength(1);
    expect(drawArrays).toHaveBeenCalled();
    unmount();
    expect(loseContext).toHaveBeenCalledTimes(2);
    expect(surfaces()).toHaveLength(0);
    drawArrays.mockClear();
    render(view);
    expect(drawArrays).toHaveBeenCalled();
    expect(loseContext).toHaveBeenCalledTimes(3);
    expect(contexts).toBe(4);
  });

  it('skips a redraw when no layer changed and draws again when one did', () => {
    const { source } = sourceOf();
    const view = (seqCycle: number) => (
      <WidgetModelCanvas width={200} height={100} layers={[layer({ seqCycle })]} source={source} />
    );
    const { rerender } = render(view(0));
    expect(drawArrays).toHaveBeenCalledTimes(1);
    // Still the first 3-cycle frame.
    rerender(view(2));
    expect(drawArrays).toHaveBeenCalledTimes(1);
    rerender(view(3));
    expect(drawArrays).toHaveBeenCalledTimes(2);
  });

  it('reports the layers not drawn while its context is lost, and draws again once it is restored', () => {
    const { source } = sourceOf();
    const onDrawnChange = vi.fn();
    render(
      <WidgetModelCanvas width={200} height={100} layers={[layer()]} source={source} onDrawnChange={onDrawnChange} />,
    );
    const canvas = surfaces()[0] as HTMLCanvasElement;
    act(() => {
      canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    });
    expect(onDrawnChange).toHaveBeenLastCalledWith(false);
    drawArrays.mockClear();
    act(() => {
      canvas.dispatchEvent(new Event('webglcontextrestored'));
    });
    expect(onDrawnChange).toHaveBeenLastCalledWith(true);
    expect(drawArrays).toHaveBeenCalledTimes(1);
  });

  it('draws nothing, and says so, without a source or a model', () => {
    const onDrawnChange = vi.fn();
    const { rerender } = render(
      <WidgetModelCanvas width={200} height={100} layers={[layer()]} source={null} onDrawnChange={onDrawnChange} />,
    );
    expect(drawArrays).not.toHaveBeenCalled();
    expect(onDrawnChange).toHaveBeenLastCalledWith(false);
    rerender(
      <WidgetModelCanvas
        width={200}
        height={100}
        layers={[layer({ modelId: 2 })]}
        source={sourceOf().source}
        onDrawnChange={onDrawnChange}
      />,
    );
    expect(drawArrays).not.toHaveBeenCalled();
    expect(onDrawnChange).toHaveBeenLastCalledWith(false);
  });
});
