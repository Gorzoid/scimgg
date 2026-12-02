import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import type { AxeRoute } from '../../npcs/vardorvis/axe';
import { CollisionFlag } from '../../rs/collision/CollisionFlag';
import { createCollisionMap } from '../../rs/collision/WalkabilityAnalyzer';
import type { Coordinate } from '../../types/simulation';
import { toLocal } from './constants';

// Walkable template tiles x 1119-1139, y 3408-3428, plane 0, from the recorded collision of the two Awakened attempts, A1 (20261128-190810-region-4405.jsonl) and A2 (20261128-191239-region-4405.jsonl). Coordinates are local to the template origin (1088, 3392).
export const BOUNDS = { minX: 31, maxX: 51, minY: 16, maxY: 36, width: 21, height: 21 };

// Rows run from the north (y 3428) to the south (y 3408), columns from x 1119 to x 1139. '#' is not walkable.
const FLOOR_ROWS = [
  '.#............##..###',
  '..................###',
  '...................##',
  '....................#',
  '#...................#',
  '#.......#...#........',
  '.....................',
  '.....................',
  '.....#.........#.....',
  '.....................',
  '.....................',
  '.....................',
  '.....#.........#.....',
  '.....................',
  '.....................',
  '........#...#.......#',
  '#....................',
  '#...................#',
  '##.................#.',
  '###...............##.',
  '#####...........####.',
] as const;

// The eight single-tile blocked tiles on the inner floor, template (1124, 3416), (1124, 3420), (1134, 3416), (1134, 3420), (1127, 3413), (1131, 3413), (1127, 3423) and (1131, 3423). Every other blocked tile is wall.
export const PILLARS: readonly Coordinate[] = (
  [
    [1124, 3416],
    [1124, 3420],
    [1134, 3416],
    [1134, 3420],
    [1127, 3413],
    [1131, 3413],
    [1127, 3423],
    [1131, 3423],
  ] as const satisfies readonly Coordinate[]
).map(toLocal);

// The boss spawns on the inner floor's centre. Its recorded tile, template [1129, 3418], is the recorder's `WorldPoint.fromLocal` of the actor's local position, which for the size-2 boss is the footprint's middle, (8320, 5376) in scene units, exactly on a tile corner (65 × 128, 42 × 128): flooring it gives the north-east tile, so the footprint's south-west tile is template [1128, 3417] (both Awakened recordings, every boss snapshot before his first step).
export const BOSS_SPAWN_TILE: Coordinate = toLocal([1128, 3417]);
// The tile the player enters on: both Awakened recordings and the normal-mode packet logs teleport the player to template [1119, 3428], the arena's north-west corner, when he spawns.
export const ENTRY_TILE: Coordinate = toLocal([1119, 3428]);
// Policy: a run starts 2 tiles diagonally north-west of his footprint's north-west tile, the side the entry is on, so the player does not walk in from the corner each attempt.
export const RUN_START_TILE: Coordinate = toLocal([1126, 3420]);
// In the centre quadrant, beside the east side of the boss footprint, so the player does not start inside it. Tests and the recorded replay fixtures start here; a run starts on `RUN_START_TILE`.
export const BESIDE_BOSS_TILE: Coordinate = toLocal([1130, 3417]);

// The eight Large Tendril spawn tiles, the union of the `tendril` tiles of every wave in the `VARDORVIS_AXE_WAVES` fixture export (both attempts, template tiles; arena.test.ts asserts the match): the corners and edge midpoints of the ring around the inner floor.
const TENDRIL_TEMPLATE_TILES: readonly Coordinate[] = [
  [1124, 3413],
  [1124, 3418],
  [1124, 3423],
  [1129, 3413],
  [1129, 3423],
  [1134, 3413],
  [1134, 3418],
  [1134, 3423],
];

export const TENDRIL_RING: readonly Coordinate[] = TENDRIL_TEMPLATE_TILES.map(toLocal);

// The 8 routes (local tiles, see `AxeRoute` in src/npcs/vardorvis/axe.ts) of the 163 recorded axes, one per tendril tile: every axe from a tendril took the same 6 tiles, stepping 1, 1, 2, 2, 2 and 1 tiles from the tendril. Template centre tiles, from the snapshots of 20261128-190810-region-4405.jsonl and 20261128-191239-region-4405.jsonl plus the despawn record's tile; a size-3 NPC's recorded tile is its footprint's centre (local position = tile × 128 + 64). The tick records draw the axe a tick behind the server: every npc_spawn record reads path[1], so the axe's true tile on each tick is the next path tile (`axeTrueTileAt`, docs/encounters/vardorvis-policy.md#routes-and-movement).
const ROUTE_TEMPLATES: readonly AxeRoute[] = [
  {
    tendril: [1124, 3413],
    ori: 1280,
    path: [
      [1125, 3414],
      [1126, 3415],
      [1128, 3417],
      [1130, 3419],
      [1132, 3421],
      [1133, 3422],
    ],
  },
  {
    tendril: [1124, 3418],
    ori: 1536,
    path: [
      [1125, 3418],
      [1126, 3418],
      [1128, 3418],
      [1130, 3418],
      [1132, 3418],
      [1133, 3418],
    ],
  },
  {
    tendril: [1124, 3423],
    ori: 1792,
    path: [
      [1125, 3422],
      [1126, 3421],
      [1128, 3419],
      [1130, 3417],
      [1132, 3415],
      [1133, 3414],
    ],
  },
  {
    tendril: [1129, 3413],
    ori: 1024,
    path: [
      [1129, 3414],
      [1129, 3415],
      [1129, 3417],
      [1129, 3419],
      [1129, 3421],
      [1129, 3422],
    ],
  },
  {
    tendril: [1129, 3423],
    ori: 0,
    path: [
      [1129, 3422],
      [1129, 3421],
      [1129, 3419],
      [1129, 3417],
      [1129, 3415],
      [1129, 3414],
    ],
  },
  {
    tendril: [1134, 3413],
    ori: 768,
    path: [
      [1133, 3414],
      [1132, 3415],
      [1130, 3417],
      [1128, 3419],
      [1126, 3421],
      [1125, 3422],
    ],
  },
  {
    tendril: [1134, 3418],
    ori: 512,
    path: [
      [1133, 3418],
      [1132, 3418],
      [1130, 3418],
      [1128, 3418],
      [1126, 3418],
      [1125, 3418],
    ],
  },
  {
    tendril: [1134, 3423],
    ori: 256,
    path: [
      [1133, 3422],
      [1132, 3421],
      [1130, 3419],
      [1128, 3417],
      [1126, 3415],
      [1125, 3414],
    ],
  },
];

export const AXE_ROUTES: readonly AxeRoute[] = ROUTE_TEMPLATES.map(({ tendril, ori, path }) => ({
  tendril: toLocal(tendril),
  ori,
  path: path.map(toLocal),
}));

// Policy (docs/encounters/vardorvis-policy.md#head-tiles): a head rises in the central 5 by 5 round the arena's centre 1129, 3418, template x 1127-1131 and y 3416-3420, which held all 72 heads of the server packet logs and 17 of the 20 recorded heads (`VARDORVIS_HEADS`). The other three (A1 62 on 1130, 3421, A1 112 on 1134, 3418, A2 211 on 1132, 3418) are true tiles in the recordings, not a conversion slip, and stay unexplained. The flight time is fixed, so the tile only places the drawing.
const HEAD_AREA_MIN: Coordinate = toLocal([1127, 3416]);
const HEAD_AREA_MAX: Coordinate = toLocal([1131, 3420]);

// Nine 3x3 quadrants tile the inner 9x9 floor, template x 1125-1133, y 3414-3422.
export const QUADRANTS: readonly { centre: Coordinate; tiles: readonly Coordinate[] }[] = [3415, 3418, 3421].flatMap(
  (y) =>
    [1126, 1129, 1132].map((x) => ({
      centre: toLocal([x, y]),
      tiles: [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx): Coordinate => toLocal([x + dx, y + dy]))),
    })),
);

export function buildArena(): ArenaConfig {
  const collisionMap = createCollisionMap(64, 64);
  const walkableTiles = new Set<string>();
  const pillars = new Set(PILLARS.map(([x, y]) => `${x},${y}`));
  for (let y = 0; y < collisionMap.sizeY; y++) {
    for (let x = 0; x < collisionMap.sizeX; x++) {
      const inBounds = x >= BOUNDS.minX && x <= BOUNDS.maxX && y >= BOUNDS.minY && y <= BOUNDS.maxY;
      const row = inBounds ? FLOOR_ROWS[BOUNDS.maxY - y] : undefined;
      if (row?.[x - BOUNDS.minX] !== '.') {
        collisionMap.flag(
          x,
          y,
          pillars.has(`${x},${y}`)
            ? CollisionFlag.OBJECT | CollisionFlag.OBJECT_PROJECTILE_BLOCKER
            : CollisionFlag.FLOOR,
        );
      } else {
        walkableTiles.add(`${x},${y}`);
      }
    }
  }
  return { bounds: { ...BOUNDS }, collisionMap, walkableTiles };
}

// The floor inside the Tendril wall, template x 1124-1134, y 3413-3423: the wall's ring is the border of x 1123-1135, y 3412-3424 (`TENDRIL_WALL`).
const INNER_FLOOR_MIN: Coordinate = toLocal([1124, 3413]);
const INNER_FLOOR_MAX: Coordinate = toLocal([1134, 3423]);
const INNER_FLOOR_KEYS: ReadonlySet<string> = (() => {
  const { walkableTiles } = buildArena();
  const keys = new Set<string>();
  for (let y = INNER_FLOOR_MIN[1]; y <= INNER_FLOOR_MAX[1]; y++) {
    for (let x = INNER_FLOOR_MIN[0]; x <= INNER_FLOOR_MAX[0]; x++) {
      if (walkableTiles?.has(`${x},${y}`)) keys.add(`${x},${y}`);
    }
  }
  return keys;
})();

/** A walkable tile inside the Tendril wall: not the wall's ring, not a pillar. */
export function isInnerFloorTile([x, y]: Readonly<Coordinate>): boolean {
  return INNER_FLOOR_KEYS.has(`${x},${y}`);
}

/** The tiles a head may rise on: the central 5 by 5, less any blocked tile. */
export const HEAD_AREA: readonly Coordinate[] = (() => {
  const { walkableTiles } = buildArena();
  const tiles: Coordinate[] = [];
  for (let y = HEAD_AREA_MIN[1]; y <= HEAD_AREA_MAX[1]; y++) {
    for (let x = HEAD_AREA_MIN[0]; x <= HEAD_AREA_MAX[0]; x++) if (walkableTiles?.has(`${x},${y}`)) tiles.push([x, y]);
  }
  return tiles;
})();
