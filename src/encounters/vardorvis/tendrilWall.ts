import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import type { EncounterVisualBatch } from '../../core/events/encounterVisual';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import { CollisionFlag } from '../../rs/collision/CollisionFlag';
import { overlayCollisionMap } from '../../rs/collision/WalkabilityAnalyzer';
import type { Coordinate } from '../../types/simulation';
import { toLocal } from './constants';

// The wall's three Tendril locs (op "Quick-escape"). Cache 2772: 1x1, clipType 1 and not projectile-blocking, so they block movement but not line of sight; contoured to the ground, no sequence. 47602 is a fourth variant no recording places.
export const TENDRIL_WALL_LOC_IDS = [47599, 47600, 47601] as const;
type TendrilWallLocId = (typeof TENDRIL_WALL_LOC_IDS)[number];

// The graphic that rises on a tile before its Tendril stands, and the one that plays when it goes, per Tendril (VARDORVIS_TENDRIL_WALL fixture, every tile of all four recordings).
const TENDRIL_GRAPHICS: Record<TendrilWallLocId, { readonly rise: number; readonly fall: number }> = {
  47599: { rise: 2516, fall: 2513 },
  47600: { rise: 2517, fall: 2514 },
  47601: { rise: 2518, fall: 2515 },
};
export const TENDRIL_WALL_SPOTANIM_IDS: readonly number[] = Object.values(TENDRIL_GRAPHICS).flatMap(
  ({ rise, fall }) => [rise, fall],
);

export interface TendrilWallTile {
  /** Arena-local tile. */
  readonly tile: Coordinate;
  readonly locId: TendrilWallLocId;
  /** Ticks after the first hit on which the Tendril replaces the invisible blocker. */
  readonly afterHit: number;
  readonly riseSpotAnim: number;
  /** Client cycles after the first-hit tick at which the rise graphic starts. */
  readonly riseDelayCycles: number;
  readonly fallSpotAnim: number;
}

// The ring is the 48-tile border of template x 1123-1135, y 3412-3424: it encloses x 1124-1134, y 3413-3423, the floor the Large Tendrils rise on. Every recording lays it out the same way by each tile's walk along the ring from the south-east corner (1135, 3412), either way round: the rise graphic starts 2 cycles per step later, the Tendril stands on the tick after the first hit when its graphic starts within that tick (steps 0-14, 29 tiles) and a tick later otherwise (19 tiles), and the variant goes 47599 on even steps, 47600 on steps 3, 9, 15 and 21, and 47601 on the other odd steps (VARDORVIS_TENDRIL_WALL fixture; tendrilWall.test.ts asserts every tile).
const RING_MIN: Coordinate = [1123, 3412];
const RING_MAX: Coordinate = [1135, 3424];
const SWEEP_CYCLES_PER_STEP = 2;

function ringTemplateTiles(): Coordinate[] {
  const tiles: Coordinate[] = [];
  for (let x = RING_MIN[0]; x <= RING_MAX[0]; x++) {
    for (let y = RING_MIN[1]; y <= RING_MAX[1]; y++) {
      if (x === RING_MIN[0] || x === RING_MAX[0] || y === RING_MIN[1] || y === RING_MAX[1]) tiles.push([x, y]);
    }
  }
  return tiles;
}

function tendrilFor(steps: number): TendrilWallLocId {
  if (steps % 2 === 0) return 47599;
  return steps % 6 === 3 ? 47600 : 47601;
}

export const TENDRIL_WALL: readonly TendrilWallTile[] = ringTemplateTiles().map((template) => {
  const steps = RING_MAX[0] - template[0] + (template[1] - RING_MIN[1]);
  const locId = tendrilFor(steps);
  const riseDelayCycles = steps * SWEEP_CYCLES_PER_STEP;
  return {
    tile: toLocal(template),
    locId,
    afterHit: Math.floor(riseDelayCycles / CLIENT_CYCLES_PER_TICK) + 1,
    riseSpotAnim: TENDRIL_GRAPHICS[locId].rise,
    riseDelayCycles,
    fallSpotAnim: TENDRIL_GRAPHICS[locId].fall,
  };
});

// Kill recording 20261128-185918-Vardorvis.jsonl: killing hitsplat at tick 178, all 48 Tendrils despawn at 183 and the clipType 0 loc 29733, whose model has no faces, takes each tile while its fall graphic plays.
export const TENDRIL_WALL_FALL_AFTER_KILL_TICKS = 5;

// Template (1118, 3428), outside the west entrance. The exit rock is 47603 (op "Leave") until the first hit, 47604 (no ops) from it, and 47603 again at kill + 4 (all four recordings; the kill recording for the restore). The static loc there, 49495, and both variants use model 11797 with the same clipping, so the swap only changes the rock's options and nothing is drawn for it.
export const EXIT_ROCK = {
  tile: toLocal([1118, 3428]),
  idle: 47603,
  fighting: 47604,
  restoredAfterKillTicks: 4,
} as const;

/** The Tendrils standing on `tick`, for a wall raised on `raisedTick` (the first-hit tick) and taken down on `fallTick`. */
export function standingTendrils(
  raisedTick: number | null,
  fallTick: number | null,
  tick: number,
): { readonly tile: Coordinate; readonly locId: number }[] {
  if (raisedTick === null || (fallTick !== null && tick >= fallTick)) return [];
  return TENDRIL_WALL.filter(({ afterHit }) => tick >= raisedTick + afterHit).map(({ tile, locId }) => ({
    tile: [...tile],
    locId,
  }));
}

/** The graphics that sweep up the ring on the first-hit tick. */
export function tendrilWallRise(): EncounterVisualBatch {
  return {
    animations: [],
    projectiles: [],
    graphics: TENDRIL_WALL.map(({ tile, riseSpotAnim, riseDelayCycles }) => ({
      spotAnimId: riseSpotAnim,
      target: { kind: 'tile', position: [...tile] },
      delayCycles: riseDelayCycles,
      height: 0,
    })),
  };
}

/** The graphics that play on every tile at once as the Tendrils go. */
export function tendrilWallFall(): EncounterVisualBatch {
  return {
    animations: [],
    projectiles: [],
    graphics: TENDRIL_WALL.map(({ tile, fallSpotAnim }) => ({
      spotAnimId: fallSpotAnim,
      target: { kind: 'tile', position: [...tile] },
      delayCycles: 0,
      height: 0,
    })),
  };
}

/**
 * `base` with the ring blocked while the wall stands. The invisible blocker on the first-hit tick (26209) and the Tendrils after it share the same clipping, so the ring blocks for the wall's whole life. Overlays `base` rather than editing it, so taking the wall down reinstalls `base` unchanged.
 */
export function composeTendrilWallArena(base: ArenaConfig, standing: boolean): ArenaConfig {
  if (!standing) return base;
  const collisionMap = base.collisionMap ? overlayCollisionMap(base.collisionMap) : null;
  const walkableTiles = base.walkableTiles ? new Set(base.walkableTiles) : null;
  for (const {
    tile: [x, y],
  } of TENDRIL_WALL) {
    collisionMap?.flag(x, y, CollisionFlag.OBJECT);
    walkableTiles?.delete(`${x},${y}`);
  }
  return { bounds: base.bounds, walkableTiles, collisionMap };
}
