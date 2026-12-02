import { describe, expect, it } from 'vitest';
import {
  BESIDE_BOSS_TILE,
  BOSS_SPAWN_TILE,
  BOUNDS,
  buildArena,
  HEAD_AREA,
  PILLARS,
  QUADRANTS,
  TENDRIL_RING,
} from '../arena';
import { toLocal } from '../constants';
import { VARDORVIS_ARENA_COLLISION, VARDORVIS_AXE_WAVES, VARDORVIS_HEADS } from './fixtures/vardorvisCapture';

const key = ([x, y]: readonly number[]) => `${x},${y}`;
const templateTile = (tile: string) => tile.split(',').map(Number) as [number, number];

describe('Vardorvis arena', () => {
  const arena = buildArena();
  const walkable = arena.walkableTiles ?? new Set<string>();

  it('is walkable exactly where the recorded collision is, in local coordinates', () => {
    const expected = new Set(VARDORVIS_ARENA_COLLISION.map((tile) => key(toLocal(templateTile(tile)))));
    expect(walkable).toEqual(expected);
  });

  it('keeps every walkable tile inside the bounds', () => {
    for (const tile of walkable) {
      const [x, y] = tile.split(',').map(Number);
      expect(x).toBeGreaterThanOrEqual(BOUNDS.minX);
      expect(x).toBeLessThanOrEqual(BOUNDS.maxX);
      expect(y).toBeGreaterThanOrEqual(BOUNDS.minY);
      expect(y).toBeLessThanOrEqual(BOUNDS.maxY);
    }
  });

  it('walks every quadrant tile and blocks the pillars', () => {
    expect(QUADRANTS).toHaveLength(9);
    for (const quadrant of QUADRANTS) {
      expect(quadrant.tiles).toHaveLength(9);
      for (const tile of quadrant.tiles) expect(walkable.has(key(tile))).toBe(true);
    }
    expect(PILLARS).toHaveLength(8);
    for (const pillar of PILLARS) expect(walkable.has(key(pillar))).toBe(false);
  });

  it('starts the player in the centre quadrant, off the boss footprint', () => {
    const centre = QUADRANTS[4];
    expect(centre.tiles.map(key)).toContain(key(BESIDE_BOSS_TILE));
    expect(walkable.has(key(BESIDE_BOSS_TILE))).toBe(true);
    const [bx, by] = BOSS_SPAWN_TILE;
    const insideBoss =
      BESIDE_BOSS_TILE[0] >= bx &&
      BESIDE_BOSS_TILE[0] <= bx + 1 &&
      BESIDE_BOSS_TILE[1] >= by &&
      BESIDE_BOSS_TILE[1] <= by + 1;
    expect(insideBoss).toBe(false);
  });

  it('puts the boss footprint on the centre tile, with the recorded tile as its north-east corner', () => {
    // The recorder's tile for the size-2 boss is the floor of his footprint's middle, a tile corner, so it names the north-east tile: template [1129, 3418] recorded, south-west [1128, 3417].
    expect(BOSS_SPAWN_TILE).toEqual(toLocal([1128, 3417]));
    expect([BOSS_SPAWN_TILE[0] + 1, BOSS_SPAWN_TILE[1] + 1]).toEqual(toLocal([1129, 3418]));
    const [bx, by] = BOSS_SPAWN_TILE;
    const [cx, cy] = QUADRANTS[4].centre;
    expect(cx >= bx && cx <= bx + 1 && cy >= by && cy <= by + 1).toBe(true);
    for (const [x, y] of [
      [bx, by],
      [bx + 1, by],
      [bx, by + 1],
      [bx + 1, by + 1],
    ]) {
      expect(walkable.has(key([x, y]))).toBe(true);
    }
  });

  it('lists every recorded tendril tile', () => {
    const recorded = new Set(
      Object.values(VARDORVIS_AXE_WAVES).flatMap((waves) =>
        waves.flatMap((wave) => wave.axes.map((axe) => key(toLocal(axe.tendril)))),
      ),
    );
    expect(new Set(TENDRIL_RING.map(key))).toEqual(recorded);
  });

  it('lets heads rise on the whole walkable central 5 by 5, which holds every packet-log head and all recorded head tiles but three', () => {
    const box: string[] = [];
    for (let y = 3416; y <= 3420; y++) for (let x = 1127; x <= 1131; x++) box.push(key(toLocal([x, y])));
    expect(HEAD_AREA.map(key)).toEqual(box);
    for (const tile of HEAD_AREA) expect(walkable.has(key(tile))).toBe(true);
    const outside = Object.values(VARDORVIS_HEADS)
      .flat()
      .filter((head) => !box.includes(key(toLocal(head.tile))));
    expect(outside.map((head) => [head.spawnTick, head.tile])).toEqual([
      [62, [1130, 3421]],
      [112, [1134, 3418]],
      [211, [1132, 3418]],
    ]);
  });
});
