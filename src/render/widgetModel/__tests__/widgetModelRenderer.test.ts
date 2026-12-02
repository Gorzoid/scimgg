import { describe, expect, it, vi } from 'vitest';
import { createWidgetModelRenderer } from '../widgetModelRenderer';

/** A WebGL2 stand-in that fails at `failAt`, counting the context it would leave live. */
function failingCanvas(failAt: 'compile' | 'link') {
  const loseContext = vi.fn();
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => failAt !== 'compile',
    getShaderInfoLog: () => 'failed',
    deleteShader: () => {},
    createProgram: () => ({}),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => failAt !== 'link',
    getProgramInfoLog: () => 'failed',
    deleteProgram: () => {},
    getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
  };
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement;
  return { canvas, loseContext };
}

describe('createWidgetModelRenderer', () => {
  it.each(['compile', 'link'] as const)('loses the context it made when the program fails to %s', (failAt) => {
    const { canvas, loseContext } = failingCanvas(failAt);
    expect(createWidgetModelRenderer(canvas)).toBeNull();
    expect(loseContext).toHaveBeenCalledOnce();
  });
});
