import type { ModelData } from '../../rs/model/ModelData';
import type { ModelLoader } from '../../rs/model/ModelLoader';
import type { AnimationSystem } from '../core/animation';
import { applyModelClipPose, loadModelClip, type ModelClip, modelClipCycles, modelClipPose } from '../core/modelClip';
import {
  litWidgetModel,
  projectWidgetModel,
  type WidgetModelBox,
  type WidgetModelLitColors,
  type WidgetModelTriangles,
  type WidgetModelView,
} from './widgetModelMesh';

/** The cache loaders interface models are drawn from, already loaded: nothing here fetches. */
export interface WidgetModelSource {
  readonly modelLoader: ModelLoader;
  readonly animationSystem: AnimationSystem;
}

/** One interface model component to draw: its model, how its component views it, its box, and its sequence at the cycle shown. */
export interface WidgetModelLayer {
  /** Stable while the component stays, for caching its triangles. */
  readonly key: string;
  readonly modelId: number;
  readonly view: WidgetModelView;
  readonly box: WidgetModelBox;
  /** Canvas pixels per interface pixel. */
  readonly scale: number;
  /** 0 to 1. */
  readonly opacity: number;
  /** Null for the model at rest. */
  readonly seqId: number | null;
  /** Client cycles into the sequence. */
  readonly seqCycle: number;
  /** Repeats the sequence from its start past its end; otherwise its last pose is held. */
  readonly loop: boolean;
}

interface LoadedModel {
  readonly model: ModelData;
  readonly lit: WidgetModelLitColors;
  readonly restX: Int32Array;
  readonly restY: Int32Array;
  readonly restZ: Int32Array;
  readonly restAlphas: Int8Array | null;
}

/**
 * Poses and projects interface models for {@link WidgetModelLayer}s. Each model is decoded and lit once, at rest, and posed in place per layer, so layers sharing a model share its copy. A layer's triangles are kept while its model, pose, box, scale and opacity stay the same.
 */
export class WidgetModelPoser {
  private readonly models = new Map<number, LoadedModel | null>();
  private readonly clips = new Map<number, ModelClip | null>();
  private readonly drawn = new Map<string, { readonly signature: string; readonly triangles: WidgetModelTriangles }>();

  constructor(private readonly source: WidgetModelSource) {}

  /** Every layer's triangles in layer order, or null when a model does not load. */
  trianglesOf(layers: readonly WidgetModelLayer[]): WidgetModelTriangles[] | null {
    const out: WidgetModelTriangles[] = [];
    const keep = new Set<string>();
    for (const layer of layers) {
      const loaded = this.model(layer.modelId);
      if (!loaded) return null;
      const clip = layer.seqId === null ? null : this.clip(layer.seqId);
      const length = clip ? modelClipCycles(clip) : 0;
      const cycle = clip && layer.loop ? ((layer.seqCycle % length) + length) % length : layer.seqCycle;
      const pose = clip ? modelClipPose(clip, cycle) : -1;
      const { box } = layer;
      const signature = `${layer.modelId}:${layer.seqId}:${pose}:${box.x},${box.y},${box.width},${box.height}:${layer.scale}:${layer.opacity}`;
      keep.add(layer.key);
      const cached = this.drawn.get(layer.key);
      if (cached?.signature === signature) {
        out.push(cached.triangles);
        continue;
      }
      const { model } = loaded;
      model.verticesX.set(loaded.restX);
      model.verticesY.set(loaded.restY);
      model.verticesZ.set(loaded.restZ);
      if (loaded.restAlphas && model.faceAlphas) model.faceAlphas.set(loaded.restAlphas);
      if (clip) applyModelClipPose(model, this.source.animationSystem, clip, pose);
      const triangles = projectWidgetModel(model, loaded.lit, layer.view, box, layer.scale, layer.opacity);
      this.drawn.set(layer.key, { signature, triangles });
      out.push(triangles);
    }
    for (const key of this.drawn.keys()) if (!keep.has(key)) this.drawn.delete(key);
    return out;
  }

  private model(modelId: number): LoadedModel | null {
    if (this.models.has(modelId)) return this.models.get(modelId) ?? null;
    const model = this.source.modelLoader.getModel(modelId) ?? null;
    let loaded: LoadedModel | null = null;
    if (model) {
      model.computeAnimationTables();
      // Animating writes alphas in place; give the model alphas of its own to restore from.
      if (model.faceAlphas) model.faceAlphas = new Int8Array(model.faceAlphas);
      loaded = {
        model,
        lit: litWidgetModel(model),
        restX: new Int32Array(model.verticesX),
        restY: new Int32Array(model.verticesY),
        restZ: new Int32Array(model.verticesZ),
        restAlphas: model.faceAlphas ? new Int8Array(model.faceAlphas) : null,
      };
    }
    this.models.set(modelId, loaded);
    return loaded;
  }

  private clip(seqId: number): ModelClip | null {
    if (!this.clips.has(seqId)) {
      const { animationSystem } = this.source;
      this.clips.set(seqId, animationSystem.isInitialized() ? loadModelClip(animationSystem, seqId) : null);
    }
    return this.clips.get(seqId) ?? null;
  }
}
