import type { SceneObjectLocData } from '../../render/graphics/SceneObjectRenderer';
import type {
  SceneObjectController,
  SceneObjectFrameContext,
  SceneObjectSpec,
} from '../../render/graphics/sceneObjectTypes';
import { LocModelType } from '../../rs/config/loctype/LocModelType';
import type { SimulationState } from '../../types/simulation';

const IDENTITY = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** Draws the standing Tendrils of the wall around the arena as their own locs (shape 10, rotation 0, as every recorded placement). */
export class VardorvisSceneObjectController implements SceneObjectController<SimulationState, SceneObjectLocData> {
  consumeEvents(): void {}

  update(context: SceneObjectFrameContext<SimulationState>): readonly SceneObjectSpec<SceneObjectLocData>[] {
    const snapshot = context.state.encounter;
    if (snapshot.kind !== 'vardorvis') return [];
    return snapshot.visuals.tendrilWall.map(({ tile: [x, y], locId }) => {
      const id = `vardorvis-tendril-${x}-${y}`;
      return {
        id,
        meshId: id,
        materialId: 'osrs-npc',
        modelMatrix: IDENTITY(),
        lifecycle: { kind: 'sync' },
        classification: 'sceneMesh',
        data: { kind: 'loc', locId, modelType: LocModelType.NORMAL, rotation: 0, seqId: -1, localX: x, localY: y },
      } satisfies SceneObjectSpec<SceneObjectLocData>;
    });
  }
}
