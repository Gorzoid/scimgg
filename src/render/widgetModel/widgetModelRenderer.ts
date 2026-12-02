import type { WidgetModelTriangles } from './widgetModelMesh';

export interface WidgetModelRenderer {
  /**
   * Clears the canvas to transparent and draws `batches` in order over it. Positions are canvas layout pixels of a `width` × `height` canvas; the backing store is `backingWidth` × `backingHeight`.
   */
  draw(
    batches: readonly WidgetModelTriangles[],
    width: number,
    height: number,
    backingWidth: number,
    backingHeight: number,
  ): void;
  /**
   * Releases the program, the buffers and the context itself, so a browser's cap on live contexts is never reached by interfaces opening and closing; the canvas cannot draw again. Idempotent.
   */
  dispose(): void;
}

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
in vec4 a_color;
uniform vec2 u_size;
out vec4 v_color;
void main() {
  vec2 clip = a_position / u_size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_color = a_color;
}`;

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
in vec4 v_color;
out vec4 outColor;
void main() {
  outColor = v_color;
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

/**
 * A small WebGL2 renderer of its own for interface models over the game view, on a transparent canvas: one program drawing pre-projected, premultiplied triangles in the order given (`projectWidgetModel` sorts them). Null when the canvas gives no WebGL2 context or the program does not build.
 */
export function createWidgetModelRenderer(canvas: HTMLCanvasElement): WidgetModelRenderer | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    // Off: a full-view canvas redrawn every frame, where multisampling costs more than its edges are worth.
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;
  // A context that will draw nothing still counts against the browser's cap the game scene shares, so a failed build gives it up.
  const fail = (): null => {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  };
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return fail();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return fail();
  }
  const positionBuffer = gl.createBuffer();
  const colorBuffer = gl.createBuffer();
  const vao = gl.createVertexArray();
  const sizeLocation = gl.getUniformLocation(program, 'u_size');
  const positionLocation = gl.getAttribLocation(program, 'a_position');
  const colorLocation = gl.getAttribLocation(program, 'a_color');
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.enableVertexAttribArray(positionLocation);
  gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
  gl.enableVertexAttribArray(colorLocation);
  gl.vertexAttribPointer(colorLocation, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // Bound up front: the linter takes a `use…` method called after an early return for a React hook.
  const bindProgram = gl.useProgram.bind(gl);
  let disposed = false;
  return {
    draw(batches, width, height, backingWidth, backingHeight) {
      if (disposed || gl.isContextLost()) return;
      if (canvas.width !== backingWidth) canvas.width = backingWidth;
      if (canvas.height !== backingHeight) canvas.height = backingHeight;
      gl.viewport(0, 0, backingWidth, backingHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const vertexCount = batches.reduce((total, batch) => total + batch.positions.length / 2, 0);
      if (vertexCount === 0) return;
      const positions = new Float32Array(vertexCount * 2);
      const colors = new Float32Array(vertexCount * 4);
      let at = 0;
      for (const batch of batches) {
        positions.set(batch.positions, at * 2);
        colors.set(batch.colors, at * 4);
        at += batch.positions.length / 2;
      }
      bindProgram(program);
      gl.uniform2f(sizeLocation, width, height);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STREAM_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STREAM_DRAW);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
      gl.bindVertexArray(null);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      gl.deleteBuffer(positionBuffer);
      gl.deleteBuffer(colorBuffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
