import type { Coordinate } from '../../types/simulation';
import { isInnerFloorTile, PILLARS } from './arena';

// Darting Spikes, fitted in docs/encounters/vardorvis-policy.md#darting-spikes to the `VARDORVIS_SPIKES`, `VARDORVIS_DASHES` and `VARDORVIS_DASH_ATTACKS` fixtures (A1 20261128-190810-region-4405.jsonl, A2 20261128-191239-region-4405.jsonl). He dashes (seq 10341, one tick) across the player and cracks the floor around them: a warning graphic on the dash tick, and the spikes on the same tiles 3 ticks later.

/** His dash clip, a key into the render config's attack clips (seq 10341). */
export const DASH_CLIP = 'dash';
// Every recorded warning (2510) is followed by the spike (2512) on the same tiles with the same delays exactly 3 ticks later (22 batches in A1 and A2; A1 208 and 209 ended in the teleport).
export const SPIKE_DELAY_TICKS = 3;
export const SPIKE_SPOTANIMS = { warning: 2510, spike: 2512 } as const;
// Wiki (https://oldschool.runescape.wiki/w/Vardorvis/Strategies, Awakened): up to 40. The one recorded spike hit is 40 through Protect from Melee (A2 279), so prayer does not reduce it. It healed him 20 on the next tick (280), not on the hit's tick as his melee does.
export const SPIKE_MAX_HIT = 40;
export const SPIKE_DAMAGE_SOURCE = 'Darting Spikes';

// Dashes per attack. Recorded: one dash down to 946 health (A1 122) and 965 (A2 168), two from 882 (A2 194) and 808 (A1 148) down, in all 17 attacks; in the server packet logs one at 943 and above and two at 919 and below. Two-thirds of his health, 933, lies between; normal mode's "about 500" of 700, scaled to 1,000, would make both recorded single dashes at 946 and 965 pairs. Three in his enrage (`attackEnrage`): P2 dashed twice at 259, the attack that set it off, and three times at 131 (P2 312) and 169 (P1 323), its first dashes in enrage (docs/encounters/vardorvis-policy.md#enrage).
export const TWO_DASHES_BELOW_HP = 933;

export function dashCount(hp: number, enraged: boolean): 1 | 2 | 3 {
  if (enraged) return 3;
  return hp < TWO_DASHES_BELOW_HP ? 2 : 1;
}

/** Which side of the player he dashes from: north or south of them, or, for a player beside his east or west edge, east or west (the normal-mode P0 darts, 20261128-180338-Vardorvis.jsonl; A1 and A2 dashed only from the north or the south). */
export type DashSide = 'north' | 'south' | 'east' | 'west';

/** The side along the axis with the larger distance from his footprint centre to the player's tile; a tie, as for a player under his corner tile (A1 98), is north or south. */
export function dashSide(southWest: Readonly<Coordinate>, size: number, player: Readonly<Coordinate>): DashSide {
  const dx = southWest[0] + (size - 1) / 2 - player[0];
  const dy = southWest[1] + (size - 1) / 2 - player[1];
  if (Math.abs(dy) >= Math.abs(dx)) return dy >= 0 ? 'north' : 'south';
  return dx > 0 ? 'east' : 'west';
}

/** The unit step from the player toward his side, and the lateral step `HALF_X_COLUMNS` counts along: east for a north or south dash, north for an east or west one (P0 309 from the west and 245 from the east both lay (±2, +1) on their first row). */
function dashAxes(side: DashSide): { toward: Coordinate; lateral: Coordinate } {
  switch (side) {
    case 'north':
      return { toward: [0, 1], lateral: [1, 0] };
    case 'south':
      return { toward: [0, -1], lateral: [1, 0] };
    case 'east':
      return { toward: [1, 0], lateral: [0, 1] };
    case 'west':
      return { toward: [-1, 0], lateral: [0, 1] };
  }
}

const sameTile = (a: Readonly<Coordinate>, b: Readonly<Coordinate>) => a[0] === b[0] && a[1] === b[1];
const isPillar = (tile: Readonly<Coordinate>) => PILLARS.some((pillar) => sameTile(pillar, tile));

function footprint(southWest: Readonly<Coordinate>, size: number): Coordinate[] {
  return Array.from({ length: size * size }, (_, i) => [
    southWest[0] + (i % size),
    southWest[1] + Math.floor(i / size),
  ]);
}

/** His footprint beside the player on the far side from `side`, mirrored through the player's tile on the other axis, whether or not it fits the floor. */
function farLanding(
  southWest: Readonly<Coordinate>,
  size: number,
  player: Readonly<Coordinate>,
  side: DashSide,
): Coordinate {
  const mirror = (axis: 0 | 1) => 2 * player[axis] - southWest[axis] - (size - 1);
  return side === 'north'
    ? [mirror(0), player[1] - size]
    : side === 'south'
      ? [mirror(0), player[1] + 1]
      : side === 'east'
        ? [player[0] - size, mirror(1)]
        : [player[0] + 1, mirror(1)];
}

/**
 * Where a dash lands him: beside the player on the far side along the dash's axis (`dashSide`), his footprint mirrored through the player's tile on the other axis. With the player beside him that is his footprint mirrored through the player's tile, so he crosses to the other side of the player and stays in reach (all 13 Awakened crossings and the 9 east–west ones of P0). With the player under him it puts him beside them on the far side, as A1 98 leapt. Null when that footprint leaves the floor inside the wall or meets a pillar. For the wall, he dashes in place, as in every recorded dash with the player on the edge tile beside him (A1 148, A2 66, 92, 248 and 275); for a pillar alone, a crossing takes another landing beside the player (`crossingLanding`).
 */
export function dashLanding(
  southWest: Readonly<Coordinate>,
  size: number,
  player: Readonly<Coordinate>,
): Coordinate | null {
  const landing = farLanding(southWest, size, player, dashSide(southWest, size, player));
  const tiles = footprint(landing, size);
  // Beside the player on the far side, so he never lands on them; kept as a guard.
  if (tiles.some((tile) => tile[0] === player[0] && tile[1] === player[1])) return null;
  return tiles.every(isInnerFloorTile) ? landing : null;
}

/** The side of the player a dart lands him on is the far side; he dashes from the opposite one. For a landing beside the player. */
function sideAgainstLanding(landing: Readonly<Coordinate>, size: number, player: Readonly<Coordinate>): DashSide {
  if (player[0] === landing[0] - 1) return 'west';
  if (player[0] === landing[0] + size) return 'east';
  if (player[1] === landing[1] - 1) return 'south';
  return 'north';
}

/**
 * A dart off a player under him: where he lands and the side of the player his half X is laid for (`UNDER_PLAYER_SIDE_ROWS`), or null for no landing, when he dashes in place with no crack.
 *
 * - Beside them on the far side, mirrored on the other axis (`dashLanding`), as A1 98 leapt (−1, −2) off a player under his south-west tile.
 * - Where the wall or a pillar blocks that, the nearest landing beside them on the floor (`catchUpLandings`), the axis across `dashSide`'s first on a tie, then a straight move before a diagonal. K 40 (normal mode, 20261128-185918-Vardorvis.jsonl): the player's server tile was 1133, 3422, under his north-east tile by the east wall (the tick record draws them a tile and a half behind, mid-run from 39), and he moved a tile west. His cracks there, (+1, +1) and (0, −1) at 3 cycles and (−1, 0) at 6, are the A1 98 rows for a dash from the east, the fourth on the pillar at 1131, 3423.
 * - The half X is laid for the side he dashes from, opposite the side of the player he lands on, so the player's own tile is never cracked.
 */
export function underPlayerDart(
  southWest: Readonly<Coordinate>,
  size: number,
  player: Readonly<Coordinate>,
): { readonly landing: Coordinate; readonly side: DashSide } | null {
  const far = dashLanding(southWest, size, player);
  if (far) return { landing: far, side: sideAgainstLanding(far, size, player) };
  const [landing] = nearestLandingsBeside(southWest, size, player, dashSide(southWest, size, player));
  return landing ? { landing, side: sideAgainstLanding(landing, size, player) } : null;
}

/** The landings beside the player nearest his tile, best first: by distance from `southWest`, then the axis across `first` before the other, then a straight move before a diagonal (K 40). */
function nearestLandingsBeside(
  southWest: Readonly<Coordinate>,
  size: number,
  player: Readonly<Coordinate>,
  first: DashSide,
): Coordinate[] {
  const across = first === 'north' || first === 'south' ? 0 : 1;
  const distance = (tile: Coordinate) => Math.max(Math.abs(tile[0] - southWest[0]), Math.abs(tile[1] - southWest[1]));
  const onAcross = (tile: Coordinate) => {
    const side = sideAgainstLanding(tile, size, player);
    return (side === 'east' || side === 'west') === (across === 0) ? 0 : 1;
  };
  const diagonal = (tile: Coordinate) => (tile[0] !== southWest[0] && tile[1] !== southWest[1] ? 1 : 0);
  return catchUpLandings(southWest, size, player).sort(
    (a, b) => distance(a) - distance(b) || onAcross(a) - onAcross(b) || diagonal(a) - diagonal(b),
  );
}

/** Whether the footprint lies inside the Tendril wall's floor, counting a pillar as floor: one that only a pillar keeps off the floor is not up against the wall. */
function insideWall(landing: Readonly<Coordinate>, size: number): boolean {
  return footprint(landing, size).every((tile) => isInnerFloorTile(tile) || isPillar(tile));
}

/**
 * Where a crossing dart lands him, for a player beside him: `dashLanding`, or where only a pillar keeps that footprint off the floor, the nearest landing beside the player on the floor other than on his own side of them, ordered as for a player under him (`underPlayerDart`). Null, a dash in place, only where the far landing runs into the wall or no other landing fits. Every recorded dash in place had the player on the floor's edge tile beside him with the wall behind them; no recording has a pillar where the mirror would land him (docs/encounters/vardorvis-policy.md#landing).
 */
export function crossingLanding(
  southWest: Readonly<Coordinate>,
  size: number,
  player: Readonly<Coordinate>,
): Coordinate | null {
  const far = dashLanding(southWest, size, player);
  if (far) return far;
  const side = dashSide(southWest, size, player);
  if (!insideWall(farLanding(southWest, size, player, side), size)) return null;
  const ownSide: Record<DashSide, DashSide> = { north: 'south', south: 'north', east: 'west', west: 'east' };
  // `sideAgainstLanding` names the side he dashes from, so a landing on his own side of the player gives the opposite of his.
  const [landing] = nearestLandingsBeside(southWest, size, player, side).filter(
    (tile) => !sameTile(tile, southWest) && sideAgainstLanding(tile, size, player) !== ownSide[side],
  );
  return landing ?? null;
}

/**
 * Where a dash in place hops him: one tile along the wall, his footprint mirrored across the player's row (a player beside him east or west) or column (north or south) only, so the player stays beside him. Null when the player is not beside him on one side, or that footprint leaves the floor inside the wall or meets a pillar. Recorded in every dash in place with the player still beside him: north off his tile with the player beside his north-east tile, and back south on the next dart (A1 148 and 149, A2 66, 92, 248 and 249, and the normal-mode kills' K 103 to 175 and N 45; `VARDORVIS_IN_PLACE_DARTS`). The other axis is unchanged, so the hop never takes him onto the player.
 */
export function inPlaceHop(
  southWest: Readonly<Coordinate>,
  size: number,
  player: Readonly<Coordinate>,
): Coordinate | null {
  const inColumns = player[0] >= southWest[0] && player[0] < southWest[0] + size;
  const inRows = player[1] >= southWest[1] && player[1] < southWest[1] + size;
  const eastOrWest = inRows && (player[0] === southWest[0] - 1 || player[0] === southWest[0] + size);
  const northOrSouth = inColumns && (player[1] === southWest[1] - 1 || player[1] === southWest[1] + size);
  if (!eastOrWest && !northOrSouth) return null;
  const hop: Coordinate = eastOrWest
    ? [southWest[0], 2 * player[1] - southWest[1] - (size - 1)]
    : [2 * player[0] - southWest[0] - (size - 1), southWest[1]];
  if (hop[0] === southWest[0] && hop[1] === southWest[1]) return null;
  return footprint(hop, size).every(isInnerFloorTile) ? hop : null;
}

export interface SpikeTile {
  readonly tile: Coordinate;
  /** Client cycles after the warning's tick that its graphics start. */
  readonly delayCycles: number;
}

// The half X, by row from his side (0, two rows past the player toward him) to the far side (4): one tile to the lateral side (east for a north or south dash, north for an east or west one), the other, the player's own, the first, the other. Recorded on every crossing dash: A1 46 and A2 39 from the north lay (+1, +2), (-1, +1), (0, 0), (+1, -1), (-1, -2) around the player, A2 168 from the south the mirror (+1, -2), (-1, -1), (0, 0), (+1, +1), (-1, +2); P0 309 from the west (-2, +1), (-1, -1), (0, 0), (+1, +1), (+2, -1) and P0 245 from the east its mirror (`VARDORVIS_EAST_WEST_DARTS`). The two halves make the Wiki's X in a 3×5.
const HALF_X_COLUMNS = [1, -1, 0, 1, -1] as const;
// Rows of the half X on his side of the player, for a dash across a player beside him: his two rows.
const SIDE_ROWS = 2;
/** Rows of the half X on his side of a player under his footprint: his own row beyond the player's. A1 98 laid the north half X from the row above the player down, on the four rows he swept, and left out the fifth, past his landing. */
export const UNDER_PLAYER_SIDE_ROWS = 1;
// The rows' graphics start 3, 3, 6, 9 and 12 cycles after the dash tick, from his side to the far one (every recorded half, A1 98's four rows 3, 3, 6 and 9).
const ROW_DELAY_CYCLES = 3;
// How far a random crack lies from the player on each axis: the Wiki's 5×5.
const RANDOM_CRACK_REACH = 2;
/**
 * The chance that a half X tile already cracked by his attack (`taken`) is replaced by a random crack. Fitted to every crossing dart after the first (packet logs P1, P2, N1 and N2, and the recordings A1, A2, K, N and P0): 8 replacements of 40 taken tiles, 5 of 28 second darts (P1 235 and 262, N2 106, A1 209, P0 408, one each), the two Awakened third darts, whose half X was all taken (P2 314 one of 5, P1 325 two of 5), and none of the 3 normal-mode third darts with one taken tile (N2 176, P0 105 and 409). A first dart has nothing taken, so it never adds one (every recorded first dart).
 */
export const TAKEN_CRACK_REPLACE_CHANCE = 0.2;
// A dart after his chase tick lays 0, 1 or 2 random cracks (N1 105 none, A1 175 and P2 202 two).
const CATCH_UP_CRACKS_MAX = 2;

/** A crack's delay by its row from his side and its lateral offset: the half X's 3, 3, 6, 9 and 12 by row, and a tile 2 to the side a row later, at least 6 (P1 325's (+2, ±2) on row 0 and P0 408's (−1, +2) on row 1, both at 6). */
function crackDelay(row: number, lateral: number): number {
  return ROW_DELAY_CYCLES * Math.max(1, row, Math.abs(lateral));
}

/**
 * The tiles a random crack can take: the floor tiles of the 5×5 around the player, never the player's own tile and none in `exclude`, each with its delay for a dart from `side` whose half X has `sideRows` rows on his side. Every recorded random crack lies there with that delay (P1 235, 262 and 325, P2 314, N2 106, A1 209, P0 408, P2 202).
 */
export function randomCrackPool(
  player: Readonly<Coordinate>,
  side: DashSide,
  exclude: readonly Readonly<Coordinate>[],
  sideRows = SIDE_ROWS,
): SpikeTile[] {
  const { toward, lateral } = dashAxes(side);
  const pool: SpikeTile[] = [];
  for (let dy = RANDOM_CRACK_REACH; dy >= -RANDOM_CRACK_REACH; dy--) {
    for (let dx = -RANDOM_CRACK_REACH; dx <= RANDOM_CRACK_REACH; dx++) {
      const tile: Coordinate = [player[0] + dx, player[1] + dy];
      if ((dx === 0 && dy === 0) || !isInnerFloorTile(tile) || exclude.some((other) => sameTile(other, tile))) continue;
      const along = dx * toward[0] + dy * toward[1];
      const across = dx * lateral[0] + dy * lateral[1];
      pool.push({ tile, delayCycles: crackDelay(sideRows - along, across) });
    }
  }
  return pool;
}

/** Whether two tiles touch, diagonals included. */
function touches(a: Readonly<Coordinate>, b: Readonly<Coordinate>): boolean {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) === 1;
}

/**
 * A random crack for each half X tile in `replaced`, on a free tile of `randomCrackPool` that touches it (diagonals included), evenly; none for a tile with no such free tile. Every recorded replacement lies so (packet logs and recordings, 8 tiles): the centre's on (−1, 0) (P1 235 and 262, P2 314) or (0, −1) (N2 106, A1 209), P1 325's (+2, +2) beside (+2, +1) and (+2, −2) beside (+1, −1), and P0 408's (−1, +2) beside (−2, +1). An even draw over the whole 5×5 puts all five centre replacements beside the centre about 1 time in 250.
 */
function replacementCracks(
  replaced: readonly Readonly<Coordinate>[],
  player: Readonly<Coordinate>,
  side: DashSide,
  random: () => number,
  exclude: readonly Readonly<Coordinate>[],
  sideRows: number,
): SpikeTile[] {
  const laid: SpikeTile[] = [];
  for (const anchor of replaced) {
    const pool = randomCrackPool(player, side, [...exclude, ...laid.map(({ tile }) => tile)], sideRows).filter(
      ({ tile }) => touches(tile, anchor),
    );
    if (pool.length === 0) continue;
    laid.push(pool[Math.floor(random() * pool.length)]);
  }
  return laid;
}

/** Up to `count` distinct random cracks from `randomCrackPool`, never on a tile in `exclude`. */
function randomCracks(
  count: number,
  player: Readonly<Coordinate>,
  side: DashSide,
  random: () => number,
  exclude: readonly Readonly<Coordinate>[],
  sideRows = SIDE_ROWS,
): SpikeTile[] {
  const laid: SpikeTile[] = [];
  for (let i = 0; i < count; i++) {
    const pool = randomCrackPool(player, side, [...exclude, ...laid.map(({ tile }) => tile)], sideRows);
    if (pool.length === 0) break;
    laid.push(pool[Math.floor(random() * pool.length)]);
  }
  return laid;
}

/**
 * The cracks a crossing dart lays around the player: the half X for his side, along the dash's axis (Wiki: "half an X in a 3×5 area", "the other half" for the second), so after crossing the player the next dart takes the other half and a third the first's again. Tiles already cracked by this attack (`taken`) are left out, as A2 195 and 224 leave out the centre A2 194 and 223 cracked, and each one left out is replaced, at `TAKEN_CRACK_REPLACE_CHANCE`, by a random crack of the 5×5 around the player that touches it (`replacementCracks`). So a third dart that crosses back over a player who stood still, its half X all cracked, lays only those (P2 314 one, P1 325 two; the Wiki's "random tiles in a 5×5"). `sideRows` is how many of its rows lie on his side of the player: 2 across a player beside him, `UNDER_PLAYER_SIDE_ROWS` for one under him, whose half X stops at the far row of his landing. Only floor tiles inside the wall. Draws from `random` only for a tile left out.
 */
export function spikeTiles(
  player: Readonly<Coordinate>,
  side: DashSide,
  random: () => number,
  taken: readonly Readonly<Coordinate>[] = [],
  sideRows = SIDE_ROWS,
): SpikeTile[] {
  const { toward, lateral } = dashAxes(side);
  const laid: SpikeTile[] = [];
  const replaced: Coordinate[] = [];
  HALF_X_COLUMNS.forEach((across, row) => {
    const along = sideRows - row;
    if (along < -SIDE_ROWS) return;
    const tile: Coordinate = [
      player[0] + toward[0] * along + lateral[0] * across,
      player[1] + toward[1] * along + lateral[1] * across,
    ];
    if (!isInnerFloorTile(tile)) return;
    if (taken.some((other) => sameTile(other, tile))) {
      if (random() < TAKEN_CRACK_REPLACE_CHANCE) replaced.push(tile);
      return;
    }
    laid.push({ tile, delayCycles: crackDelay(row, across) });
  });
  const exclude = [...taken, ...laid.map(({ tile }) => tile)];
  return [...laid, ...replacementCracks(replaced, player, side, random, exclude, sideRows)];
}

/**
 * The cracks of a dart after his chase tick (`catchUpDartLandings`): 0, 1 or 2 random cracks of the 5×5 around the player, evenly, none already cracked by his attack. N1 105 laid none, A1 175 two at 6 and 6 cycles, and P2 202 two at 3 and 6, none a half X. Their delays are `randomCrackPool`'s for a dart from `side`, his side of the player from the tile his attack began on; A1 175's (−2, 0) came at 6 where that gives 3.
 */
export function catchUpCracks(
  player: Readonly<Coordinate>,
  side: DashSide,
  random: () => number,
  taken: readonly Readonly<Coordinate>[] = [],
): SpikeTile[] {
  const count = Math.floor(random() * (CATCH_UP_CRACKS_MAX + 1));
  return randomCracks(count, player, side, random, taken);
}

/**
 * Where a dart after his chase tick may land, best first: beside the player with his footprint mirrored through the player's tile on the axis along that side, as for a crossing (`dashLanding`) or a hop (`inPlaceHop`), but mirrored from `origin`, the tile his attack began on, not the tile his chase left him on. The far side from `origin` first, then the two sides across, then the near side, which is the hop off `origin`. Only footprints on the floor inside the wall, never over the player, and never `from`, the tile he dashes off, nor `at`, the tile he stands on (they differ after a hop), so a catch-up is never a dash in place. All three recorded catch-ups chased 2 tiles east to 1131, 3420 (template south-west tiles) after a first dart from 1132, 3421, and landed so: A1 175 and N1 105 the hop off 1132, 3421 for a player beside it, east (1134, 3422 → 1132, 3422) and north (1133, 3423 → 1133, 3421), and P2 202 the side across for a player under it (1132, 3422 → 1133, 3422), where the far side is the wall, the other side across a pillar and the near side his own tile.
 */
export function catchUpDartLandings(
  origin: Readonly<Coordinate>,
  from: Readonly<Coordinate>,
  size: number,
  player: Readonly<Coordinate>,
  at: Readonly<Coordinate> = from,
): Coordinate[] {
  const mirror = (axis: 0 | 1) => 2 * player[axis] - origin[axis] - (size - 1);
  // Where he lands for each side of the player he ends up on.
  const landingOn: Record<DashSide, Coordinate> = {
    north: [mirror(0), player[1] + 1],
    south: [mirror(0), player[1] - size],
    east: [player[0] + 1, mirror(1)],
    west: [player[0] - size, mirror(1)],
  };
  const opposite: Record<DashSide, DashSide> = { north: 'south', south: 'north', east: 'west', west: 'east' };
  const near = dashSide(origin, size, player);
  const across: DashSide[] = near === 'north' || near === 'south' ? ['east', 'west'] : ['north', 'south'];
  return [opposite[near], ...across, near]
    .map((side) => landingOn[side])
    .filter(
      (landing) =>
        !sameTile(landing, from) &&
        !sameTile(landing, at) &&
        footprint(landing, size).every((tile) => isInnerFloorTile(tile) && !sameTile(tile, player)),
    );
}

/** The one crack of a first dash in place: his footprint's tile nearest the player, with no delay (all five recorded, under his north-east tile beside the player on the edge). Never under the player, who is outside his footprint. */
export function inPlaceCrack(southWest: Readonly<Coordinate>, size: number, player: Readonly<Coordinate>): SpikeTile {
  const clamp = (value: number, low: number) => Math.min(Math.max(value, low), low + size - 1);
  return { tile: [clamp(player[0], southWest[0]), clamp(player[1], southWest[1])], delayCycles: 0 };
}

/**
 * The tiles a catch-up dart may land his footprint on: on the floor inside the wall, beside the player on one side (in melee reach), nearest his own tile first. Empty when the player is nowhere near the floor, for example outside the wall.
 */
export function catchUpLandings(
  southWest: Readonly<Coordinate>,
  size: number,
  player: Readonly<Coordinate>,
): Coordinate[] {
  const landings: Coordinate[] = [];
  for (let x = player[0] - size; x <= player[0] + 1; x++) {
    for (let y = player[1] - size; y <= player[1] + 1; y++) {
      const inColumn = player[0] >= x && player[0] < x + size;
      const inRow = player[1] >= y && player[1] < y + size;
      const beside =
        (inColumn && (player[1] === y - 1 || player[1] === y + size)) ||
        (inRow && (player[0] === x - 1 || player[0] === x + size));
      if (beside && footprint([x, y], size).every(isInnerFloorTile)) landings.push([x, y]);
    }
  }
  const distance = (tile: Coordinate) => Math.max(Math.abs(tile[0] - southWest[0]), Math.abs(tile[1] - southWest[1]));
  return landings.sort((a, b) => distance(a) - distance(b));
}
