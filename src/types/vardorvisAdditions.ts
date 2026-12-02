import { HEAD_SPOTANIMS } from '../npcs/vardorvis/head';
import { NO_SCENE_DISPLAY_EDITS, type SceneDisplayEdits } from './sceneDisplayEdits';

/**
 * Vardorvis Additions: display options players use at Vardorvis, drawn only. Hiding a LOC keeps its
 * collision and line-of-sight blocking, and a replaced projectile keeps the head's flight (15-cycle
 * delay, 75-cycle flight), its style and its prayer; nothing here reaches the fight or a recording.
 *
 * - Hide pillars mirrors DT2 Boss Utilities' "Hide pillars" (BSD-2, DominickCobb-rs/DT2-Boss-Failure
 *   e6792347a8f36bc3e70943f8ba10b478232c5172, `vardorvisUtils/VardorvisPillarHider.java`), which
 *   removes the pillar objects from the scene. Draw pillars carries its "Draw pillars" option, on by
 *   default there too: here it outlines the eight pillar tiles while the pillars are hidden, drawn as
 *   Inferno and Colosseum Additions' Line pillar mark (`SceneCompositor.buildPillarTileMarkers`).
 * - Replace head projectiles mirrors Vardorvis Projectiles (BSD-2, InfernoStats/vardorvis-projectiles
 *   c5571a568c5bce98e9243761ab5df9d89b1473db), which redraws 2520 and 2521 as another style's
 *   projectile on the same start and end cycles, slope and heights.
 * - Hide ground clutter is Scim.GG's own: it stops drawing the arena's unnamed ground decorations.
 */

/** The styles of Vardorvis Projectiles' `Style` setting (`VardorvisProjectilesConfig.java`). */
export type HeadProjectileStyle = 'inferno' | 'cox' | 'tob' | 'toa';

export interface VardorvisAdditionsOptions {
  readonly hidePillars: boolean;
  /** Outlines the pillar tiles while {@link VardorvisAdditionsOptions.hidePillars} hides the pillars. */
  readonly drawPillars: boolean;
  readonly replaceHeadProjectiles: boolean;
  readonly headProjectileStyle: HeadProjectileStyle;
  readonly hideGroundClutter: boolean;
}

/**
 * Each plugin's own default: DT2 Boss Utilities leaves pillars drawn and outlines them once hidden, Vardorvis Projectiles swaps
 * them once installed, in its CoX style. The floor stays as the game draws it until asked.
 */
export const DEFAULT_VARDORVIS_ADDITIONS_OPTIONS: VardorvisAdditionsOptions = {
  hidePillars: false,
  drawPillars: true,
  replaceHeadProjectiles: true,
  headProjectileStyle: 'cox',
  hideGroundClutter: false,
};

/** Each style's ranged and magic replacement spotanims, as Vardorvis Projectiles' `Style` lists them. */
export const HEAD_PROJECTILE_STYLES: readonly {
  readonly value: HeadProjectileStyle;
  readonly label: string;
  readonly ranged: number;
  readonly magic: number;
}[] = [
  { value: 'inferno', label: 'Inferno', ranged: 1378, magic: 1380 },
  { value: 'cox', label: 'CoX', ranged: 1343, magic: 1341 },
  { value: 'tob', label: 'ToB', ranged: 1607, magic: 1606 },
  { value: 'toa', label: 'ToA', ranged: 2241, magic: 2224 },
];

/** Every replacement, for the render config to load (and so the trimmed cache to keep). */
export const HEAD_PROJECTILE_REPLACEMENT_SPOT_ANIM_IDS: readonly number[] = HEAD_PROJECTILE_STYLES.flatMap(
  ({ ranged, magic }) => [ranged, magic],
);

/**
 * The arena's eight pillars, DT2 Boss Utilities' `HIDE` set: in cache 2772's map square (17, 53),
 * one of these, 1x1 scenery, stands on each `PILLARS` tile (`vardorvisAdditions.cache.test.ts`).
 */
export const VARDORVIS_PILLAR_LOC_IDS: ReadonlySet<number> = new Set([
  48419, 48420, 48422, 48423, 48424, 48426, 48427, 48428,
]);

/**
 * Every ground decoration (LOC type 22) of cache 2772's map square (17, 53) that has no name and no
 * action. Each id is placed there only as a ground
 * decoration (`vardorvisAdditions.cache.test.ts`). The named floor Tendrils (48495, 48499) are left
 * out; the fight's own tendrils, axes, heads and cracks are NPCs and graphics, never these LOCs.
 */
export const VARDORVIS_GROUND_CLUTTER_LOC_IDS: ReadonlySet<number> = new Set([
  16407, 16411, 37623, 37624, 48430, 48431, 48453, 48455, 48456, 48459, 48466, 48467, 48471, 48473, 48474, 48475, 48476,
  48477, 48478, 48479, 48480, 48481, 48482, 48483, 48484, 48485, 48488, 48489, 48490, 48491, 48494, 48507, 48508, 48509,
  48510, 48511, 48512, 48516, 48520, 48523, 48524, 48525, 48556, 48557, 48558, 48559, 48564, 49470,
]);

const PILLARS_AND_CLUTTER: ReadonlySet<number> = new Set([
  ...VARDORVIS_PILLAR_LOC_IDS,
  ...VARDORVIS_GROUND_CLUTTER_LOC_IDS,
]);
const NO_LOC_IDS: ReadonlySet<number> = new Set();
const NO_SWAPS: ReadonlyMap<number, number> = new Map();
const SWAPS_BY_STYLE: ReadonlyMap<HeadProjectileStyle, ReadonlyMap<number, number>> = new Map(
  HEAD_PROJECTILE_STYLES.map(({ value, ranged, magic }) => [
    value,
    new Map([
      [HEAD_SPOTANIMS.ranged.projectile, ranged],
      [HEAD_SPOTANIMS.magic.projectile, magic],
    ]),
  ]),
);
const editsCache = new Map<string, SceneDisplayEdits>();

/**
 * What the plugin changes in the drawn scene, or nothing while it is off (`null`). The same object,
 * and the same sets in it, while the choice holds.
 */
export function vardorvisDisplayEdits(options: VardorvisAdditionsOptions | null): SceneDisplayEdits {
  if (!options) return NO_SCENE_DISPLAY_EDITS;
  const { hidePillars, drawPillars, hideGroundClutter, replaceHeadProjectiles, headProjectileStyle } = options;
  if (!hidePillars && !hideGroundClutter && !replaceHeadProjectiles) return NO_SCENE_DISPLAY_EDITS;
  const outlinePillars = hidePillars && drawPillars;
  const key = `${hidePillars}:${outlinePillars}:${hideGroundClutter}:${replaceHeadProjectiles ? headProjectileStyle : ''}`;
  let edits = editsCache.get(key);
  if (!edits) {
    edits = {
      hiddenLocIds: hidePillars
        ? hideGroundClutter
          ? PILLARS_AND_CLUTTER
          : VARDORVIS_PILLAR_LOC_IDS
        : hideGroundClutter
          ? VARDORVIS_GROUND_CLUTTER_LOC_IDS
          : NO_LOC_IDS,
      outlinedLocIds: outlinePillars ? VARDORVIS_PILLAR_LOC_IDS : NO_LOC_IDS,
      projectileSpotAnims: replaceHeadProjectiles ? (SWAPS_BY_STYLE.get(headProjectileStyle) ?? NO_SWAPS) : NO_SWAPS,
    };
    editsCache.set(key, edits);
  }
  return edits;
}

export function parseVardorvisAdditionsOptions(value: unknown): VardorvisAdditionsOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const defaults = DEFAULT_VARDORVIS_ADDITIONS_OPTIONS;
  const flag = (key: 'hidePillars' | 'drawPillars' | 'replaceHeadProjectiles' | 'hideGroundClutter') =>
    typeof source[key] === 'boolean' ? source[key] : defaults[key];
  return {
    hidePillars: flag('hidePillars'),
    drawPillars: flag('drawPillars'),
    replaceHeadProjectiles: flag('replaceHeadProjectiles'),
    headProjectileStyle:
      HEAD_PROJECTILE_STYLES.find((style) => style.value === source.headProjectileStyle)?.value ??
      defaults.headProjectileStyle,
    hideGroundClutter: flag('hideGroundClutter'),
  };
}
