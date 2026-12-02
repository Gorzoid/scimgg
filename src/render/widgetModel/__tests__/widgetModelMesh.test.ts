import { describe, expect, it } from 'vitest';
import { ModelData } from '../../../rs/model/ModelData';
import { HSL_RGB_MAP } from '../../../rs/util/ColorUtil';
import { projectWidgetModel, WIDGET_MODEL_SCALE, type WidgetModelLitColors } from '../widgetModelMesh';

const HSL = 960;

/** Faces as [a, b, c] vertex triples over `vertices` [x, y, z]. */
function modelOf(
  vertices: readonly (readonly [number, number, number])[],
  faces: readonly (readonly [number, number, number])[],
  options: { alphas?: number[]; priorities?: number[] } = {},
): { model: ModelData; lit: WidgetModelLitColors } {
  const model = new ModelData();
  model.verticesCount = vertices.length;
  model.verticesX = Int32Array.from(vertices, ([x]) => x);
  model.verticesY = Int32Array.from(vertices, ([, y]) => y);
  model.verticesZ = Int32Array.from(vertices, ([, , z]) => z);
  model.faceCount = faces.length;
  model.indices1 = Int32Array.from(faces, ([a]) => a);
  model.indices2 = Int32Array.from(faces, ([, b]) => b);
  model.indices3 = Int32Array.from(faces, ([, , c]) => c);
  model.faceColors = new Uint16Array(faces.length).fill(HSL);
  if (options.alphas) model.faceAlphas = Int8Array.from(options.alphas);
  if (options.priorities) model.faceRenderPriorities = Int8Array.from(options.priorities);
  const colors = () => new Int32Array(faces.length).fill(HSL);
  return {
    model,
    lit: { faceColors1: colors(), faceColors2: colors(), faceColors3: new Int32Array(faces.length).fill(-1) },
  };
}

// Counter-clockwise on screen with y down: the side a model faces.
const FRONT: readonly [number, number, number] = [0, 2, 1];
const SQUARE_CORNERS: readonly (readonly [number, number, number])[] = [
  [-100, -100, 0],
  [100, -100, 0],
  [-100, 100, 0],
];

describe('projectWidgetModel', () => {
  it('draws an orthographic component at 512 × scale / zoom pixels per unit whatever its box, centred in it', () => {
    const { model, lit } = modelOf(SQUARE_CORNERS, [FRONT]);
    const { positions } = projectWidgetModel(
      model,
      lit,
      { zoom: 1024, orthographic: true },
      { x: 10, y: 20, width: 400, height: 300 },
      4,
      1,
    );
    // 2 pixels per unit around (210, 170).
    expect(Array.from(positions)).toEqual([10, -30, 10, 370, 410, -30]);
  });

  it('draws a perspective component at 512 × scale / (zoom + z) pixels per unit', () => {
    const { model, lit } = modelOf(
      [
        [-100, -100, 100],
        [100, -100, 100],
        [-100, 100, 100],
      ],
      [FRONT],
    );
    const { positions } = projectWidgetModel(
      model,
      lit,
      { zoom: 1400, orthographic: false },
      { x: 0, y: 0, width: 48, height: 48 },
      2,
      1,
    );
    const unit = (WIDGET_MODEL_SCALE * 2) / 1500;
    expect(positions[0]).toBeCloseTo(24 - 100 * unit, 4);
    expect(positions[1]).toBeCloseTo(24 - 100 * unit, 4);
  });

  it('culls faces turned away, and leaves out invisible and textured ones', () => {
    const { model, lit } = modelOf(SQUARE_CORNERS, [FRONT, [0, 1, 2], FRONT, FRONT], { alphas: [0, 0, -1, 0] });
    lit.faceColors3[3] = -2;
    const { positions } = projectWidgetModel(
      model,
      lit,
      { zoom: 100, orthographic: true },
      { x: 0, y: 0, width: 100, height: 100 },
      1,
      1,
    );
    expect(positions.length / 6).toBe(1);
  });

  it('draws by face priority, then far to near, with premultiplied colors and alpha times the opacity', () => {
    const { model, lit } = modelOf(
      [
        [-100, -100, 0],
        [100, -100, 0],
        [-100, 100, 0],
        [-100, -100, 50],
        [100, -100, 50],
        [-100, 100, 50],
      ],
      [FRONT, [3, 5, 4], FRONT],
      { alphas: [0, 0, 127], priorities: [1, 1, 0] },
    );
    lit.faceColors1[2] = 0;
    const { colors } = projectWidgetModel(
      model,
      lit,
      { zoom: 100, orthographic: true },
      { x: 0, y: 0, width: 100, height: 100 },
      1,
      0.5,
    );
    // Face 2 (priority 0) first, then the far face 1, then face 0.
    expect(colors.length / 12).toBe(3);
    const rgb = HSL_RGB_MAP[HSL];
    const alpha0 = (128 / 255) * 0.5;
    expect(colors[3]).toBeCloseTo(alpha0, 5);
    expect(colors[0]).toBeCloseTo((((HSL_RGB_MAP[0] >> 16) & 255) / 255) * alpha0, 5);
    expect(colors[12 * 2 + 3]).toBeCloseTo(0.5, 5);
    expect(colors[12 * 2]).toBeCloseTo((((rgb >> 16) & 255) / 255) * 0.5, 5);
  });

  it('draws nothing at opacity 0', () => {
    const { model, lit } = modelOf(SQUARE_CORNERS, [FRONT]);
    const { positions } = projectWidgetModel(
      model,
      lit,
      { zoom: 100, orthographic: true },
      { x: 0, y: 0, width: 100, height: 100 },
      1,
      0,
    );
    expect(positions.length).toBe(0);
  });
});
