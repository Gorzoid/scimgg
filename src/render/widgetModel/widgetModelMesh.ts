import type { ModelData } from '../../rs/model/ModelData';
import { HSL_RGB_MAP } from '../../rs/util/ColorUtil';

/**
 * How an interface model component (IF3 type 6) draws its model: its model zoom and whether it is orthographic. Rotations and offsets are not modelled; every component drawn through this so far has them all 0.
 */
export interface WidgetModelView {
  readonly zoom: number;
  readonly orthographic: boolean;
}

/** A component's box on the canvas, in canvas layout pixels. */
export interface WidgetModelBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Triangles in canvas layout pixels: `positions` holds x, y per vertex and `colors` premultiplied r, g, b, a. */
export interface WidgetModelTriangles {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
}

/** Per-face lit HSL colors, as `ModelData.computeLitColors` returns them. */
export interface WidgetModelLitColors {
  readonly faceColors1: Int32Array;
  readonly faceColors2: Int32Array;
  readonly faceColors3: Int32Array;
}

/**
 * Interface pixels per model unit, over the model zoom: at unit distance for a perspective component, at any depth for an orthographic one. Fitted to the in-game Strangle (Vardorvis interface 833) in two screenshots of views about 620 and 1,090 interface pixels wide: the spore (model 48285, zoom 1400, about 190 units across) draws about 68 interface pixels across in both (190 × 512 / 1400 = 69), and the innermost turn of the tendril spiral (model 48281, zoom 220, about 220 units across) about 500 in both (220 × 512 / 220 = 512), so neither grows with the view. It is the 512 the frame components' own size fields carry, and it puts the 1,400 units of Duke Sucellus's gaze model (interface 829, zoom 1399) across the 512-pixel fixed-mode view. See docs/encounters/vardorvis-policy.md#strangle-interface.
 */
export const WIDGET_MODEL_SCALE = 512;

/**
 * The lighting widget models are lit with, at rest: the ambient, contrast and light direction this codebase lights NPC, player and graphic models with (`NpcModelLoader`, `PlayerModelLoader`, `SpotAnimModelLoader`). The client's own widget lighting is not known from a permitted source; this is a policy.
 */
export const WIDGET_MODEL_LIGHT = { ambient: 64, contrast: 768, x: -30, y: -50, z: -30 } as const;

/** Lights a widget model at rest with {@link WIDGET_MODEL_LIGHT}. */
export function litWidgetModel(model: ModelData): WidgetModelLitColors {
  const { ambient, contrast, x, y, z } = WIDGET_MODEL_LIGHT;
  return model.computeLitColors(ambient, contrast, x, y, z);
}

/**
 * The posed `model` as its component draws it in `box`, centred there, as screen-space triangles in draw order.
 *
 * A component draws `WIDGET_MODEL_SCALE × scale / view.zoom` canvas pixels per model unit when orthographic, and `WIDGET_MODEL_SCALE × scale / (view.zoom + z)` in perspective, `scale` being the canvas pixels per interface pixel. Model +y is down and +z away from the viewer, so back faces (clockwise on screen) are culled, and faces are drawn by face priority, then far to near. Faces fully transparent, textured or behind the eye are left out. `opacity` (0 to 1) multiplies every face's alpha, as the component's transparency does.
 */
export function projectWidgetModel(
  model: ModelData,
  lit: WidgetModelLitColors,
  view: WidgetModelView,
  box: WidgetModelBox,
  scale: number,
  opacity: number,
): WidgetModelTriangles {
  const empty = { positions: new Float32Array(0), colors: new Float32Array(0) };
  if (opacity <= 0 || model.faceCount <= 0) return empty;
  const { verticesX, verticesY, verticesZ, indices1, indices2, indices3, faceAlphas, faceRenderPriorities } = model;
  const vertexCount = model.verticesCount;
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const screenX = new Float32Array(vertexCount);
  const screenY = new Float32Array(vertexCount);
  const visible = new Uint8Array(vertexCount);
  const perspectiveScale = WIDGET_MODEL_SCALE * scale;
  const orthoScale = perspectiveScale / view.zoom;
  for (let v = 0; v < vertexCount; v++) {
    if (view.orthographic) {
      screenX[v] = centerX + verticesX[v] * orthoScale;
      screenY[v] = centerY + verticesY[v] * orthoScale;
      visible[v] = 1;
      continue;
    }
    const distance = view.zoom + verticesZ[v];
    if (distance < 1) continue;
    screenX[v] = centerX + (verticesX[v] * perspectiveScale) / distance;
    screenY[v] = centerY + (verticesY[v] * perspectiveScale) / distance;
    visible[v] = 1;
  }

  const faces: number[] = [];
  const depth = new Float32Array(model.faceCount);
  for (let f = 0; f < model.faceCount; f++) {
    if (lit.faceColors3[f] === -2) continue;
    if (faceAlphas && (faceAlphas[f] & 255) === 255) continue;
    const a = indices1[f];
    const b = indices2[f];
    const c = indices3[f];
    if (!visible[a] || !visible[b] || !visible[c]) continue;
    // Twice the signed area with y down: negative is counter-clockwise on screen, the side the model faces.
    const area =
      (screenX[b] - screenX[a]) * (screenY[c] - screenY[a]) - (screenX[c] - screenX[a]) * (screenY[b] - screenY[a]);
    if (area >= 0) continue;
    depth[f] = verticesZ[a] + verticesZ[b] + verticesZ[c];
    faces.push(f);
  }
  faces.sort(
    (left, right) =>
      (faceRenderPriorities ? faceRenderPriorities[left] - faceRenderPriorities[right] : 0) ||
      depth[right] - depth[left],
  );

  const positions = new Float32Array(faces.length * 6);
  const colors = new Float32Array(faces.length * 12);
  for (const [index, f] of faces.entries()) {
    const alpha = (faceAlphas ? (255 - (faceAlphas[f] & 255)) / 255 : 1) * opacity;
    const first = lit.faceColors1[f];
    const corners = [
      [indices1[f], first],
      [indices2[f], lit.faceColors3[f] === -1 ? first : lit.faceColors2[f]],
      [indices3[f], lit.faceColors3[f] === -1 ? first : lit.faceColors3[f]],
    ] as const;
    for (const [corner, [vertex, hsl]] of corners.entries()) {
      const at = index * 3 + corner;
      positions[at * 2] = screenX[vertex];
      positions[at * 2 + 1] = screenY[vertex];
      const rgb = HSL_RGB_MAP[hsl & 0xffff];
      colors[at * 4] = (((rgb >> 16) & 255) / 255) * alpha;
      colors[at * 4 + 1] = (((rgb >> 8) & 255) / 255) * alpha;
      colors[at * 4 + 2] = ((rgb & 255) / 255) * alpha;
      colors[at * 4 + 3] = alpha;
    }
  }
  return { positions, colors };
}
