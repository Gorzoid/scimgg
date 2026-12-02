import type { AxeRoute } from '../../npcs/vardorvis/axe';
import { HEAD_PAIR_HP, type HeadStyle, oppositeHeadStyle } from '../../npcs/vardorvis/head';
import type { Coordinate } from '../../types/simulation';
import { AXE_ROUTES } from './arena';
import { STRANGLE_START_HP } from './strangle';

// https://oldschool.runescape.wiki/w/Vardorvis/Strategies (Awakened): two axes while he has taken under 20 damage, three from 462 to 1,380 health with a chance of a fourth, four below 462.
const TWO_AXES_UNDER_DAMAGE = 20;
// Policy (docs/encounters/vardorvis-policy.md#axe-count): the chance of a fourth axe rises linearly from 0 at 1,140 health toward 1 at 462, the Wiki's "four below 462", and stops at 6/7. No recorded wave above about 70% health had four (0 of 34 in the recordings, 0 of 13 in the packet logs); below 462 the packet logs (`VARDORVIS_PACKET_FIGHTS`) had 13 of 15, with threes at 333 (P1 298) and 169 (P1 323), the second in his enrage, so four is never certain.
const FOURTH_AXE_FROM_HP = 1140;
export const FOURTH_AXE_RAMP_END_HP = 462;
export const FOURTH_AXE_MAX_CHANCE = 6 / 7;

/** How many axes the next wave throws. `roll` is drawn once per wave, whether or not it decides. */
export function axeCountFor(hp: number, damageTaken: number, roll: () => number): 2 | 3 | 4 {
  const draw = roll();
  if (damageTaken < TWO_AXES_UNDER_DAMAGE) return 2;
  const ramp = (FOURTH_AXE_FROM_HP - hp) / (FOURTH_AXE_FROM_HP - FOURTH_AXE_RAMP_END_HP);
  return draw < Math.min(FOURTH_AXE_MAX_CHANCE, ramp) ? 4 : 3;
}

/** Distinct routes, uniformly at random. The recordings show no dependence on the player's tile: 36 of 50 waves held a route threatening the player against 34.0 expected by chance (docs/encounters/vardorvis-policy.md#axe-selection). */
export function pickAxeRoutes(count: number, random: () => number): AxeRoute[] {
  const pool = [...AXE_ROUTES];
  const picked: AxeRoute[] = [];
  while (picked.length < count && pool.length > 0) {
    picked.push(...pool.splice(Math.floor(random() * pool.length), 1));
  }
  return picked;
}

// His enrage, a policy in docs/encounters/vardorvis-policy.md#enrage fitted to the packet logs (`VARDORVIS_PACKET_FIGHTS`) alone: the Wiki gives only normal mode's 33%, and 280 is a round number in the range the logs allow. The lag is the Wiki's normal-mode "after his next non-enraged attack": the first attack he makes below 280 (a swing, an entangle or a dash) is still an ordinary one, and he is enraged from the next: P2's dash at 259 (282) laid 2 darts and its next swing (284) carried a pair; P1's entangle at 278 (315) came before its 3-dart dash (323). P1's swings at 284 (300 to 310) were not enraged, so with the lag the threshold is above 278 and at most 284. An immediate enrage below a value in (207, 259] fits the logs equally (open question 10).
export const ENRAGE_BELOW_HP = 280;

/** Whether an attack he makes now, at `hp`, is enraged (`now`), and whether he is enraged after it (`after`). */
export function attackEnrage(enraged: boolean, hp: number): { now: boolean; after: boolean } {
  return { now: enraged, after: enraged || hp < ENRAGE_BELOW_HP };
}

// Vardorvis' Head spacing, fitted in docs/encounters/vardorvis-policy.md#head-spacing to the recordings (`VARDORVIS_HEADS`) and the packet logs (`VARDORVIS_PACKET_FIGHTS`). The first volley rides his first swing below 1,134 health, wave or not (P1 82, P2 62). Each later one rides an axe wave: a wave that carries one launches it with his first swing before the next wave that comes at least 14 ticks after the last volley, 10 for a pair. Recorded: no volley came sooner (14 at A2 225, 10 in 9 pair gaps), and no wave's volley passed over a swing that far out; swings 11 ticks out (A1 73 and 123, P1 93, P2 73) and 7 for a pair (P1 263, P2 230 and 257) were passed over. A wave with no such swing before the next loses its volley.
export const HEAD_SINGLE_GAP_TICKS = 14;
export const HEAD_PAIR_GAP_TICKS = 10;

/** The fewest ticks from the last volley to one at `hp`. */
export function headGapTicks(hp: number): number {
  return hp < HEAD_PAIR_HP ? HEAD_PAIR_GAP_TICKS : HEAD_SINGLE_GAP_TICKS;
}

// A wave below 1,134 carries a volley with chance 3/4: 28 of the 38 waves with a swing far enough out did, in the recordings and the packet logs together, above 462. Below 462, until his enrage, 1 of the 6 such waves did (P2 263; P1 290, 298 and 306 and P2 254 and 271 did not), so 1/6. The wave after a Strangle always carries one, as all 11 recorded did: the Strangle took the wave and the volley moves on.
export const HEAD_WAVE_CHANCE = 3 / 4;
export const LATE_HEAD_WAVE_BELOW_HP = 462;
export const LATE_HEAD_WAVE_CHANCE = 1 / 6;

/** Whether an axe wave at `hp` carries a volley, `afterStrangle` for the wave after a Strangle. One draw either way. */
export function waveCarriesVolley(hp: number, afterStrangle: boolean, random: () => number): boolean {
  const draw = random();
  if (afterStrangle) return true;
  return draw < (hp < LATE_HEAD_WAVE_BELOW_HP ? LATE_HEAD_WAVE_CHANCE : HEAD_WAVE_CHANCE);
}

// In his enrage a pair rides his swings, with no wave: 16 of the 18 recorded enraged swings outside a Strangle carried one (P2 299 before its entangle at 304 and P2 335 at 4 health did not), so 8/9 each. The hidden swing of a Strangle never does.
export const ENRAGE_PAIR_CHANCE = 8 / 9;

/** Whether an enraged swing carries a pair. One draw. */
export function enragedSwingCarriesPair(random: () => number): boolean {
  return random() < ENRAGE_PAIR_CHANCE;
}

// Recorded (`VARDORVIS_HEADS`, 20 heads): the head rose 2 (7 times), 3 (3), 4 (5), 5 (2), 6 (2) or 7 (1) tiles from the player's start-of-tick tile, never 1 or 0, so it never rises beside or under the player. Within the central area the distances fit a uniform pick (mean 3.6 recorded against 3.7 expected).
export const HEAD_MIN_PLAYER_DISTANCE = 2;

/**
 * The tile a head rises on: uniformly among `area`'s tiles at least 2 from the player and off `blocked` (the boss's footprint, as no recorded head rose under him). A head still in flight does not block one: a pair's two heads shared a tile in P2 250 and P1 336. If none qualify, the area tile farthest from the player, the first in area order on a tie; the central area always leaves some, so this only guards the rule. One draw either way.
 */
export function pickHeadTile(
  area: readonly Coordinate[],
  player: Readonly<Coordinate>,
  blocked: readonly Readonly<Coordinate>[],
  random: () => number,
): Coordinate {
  const draw = random();
  const distance = (tile: Readonly<Coordinate>) =>
    Math.max(Math.abs(tile[0] - player[0]), Math.abs(tile[1] - player[1]));
  const allowed = area.filter(
    (tile) =>
      distance(tile) >= HEAD_MIN_PLAYER_DISTANCE &&
      !blocked.some((other) => other[0] === tile[0] && other[1] === tile[1]),
  );
  if (allowed.length > 0) return [...allowed[Math.floor(draw * allowed.length)]];
  const farthest = area.reduce((best, tile) => (distance(tile) > distance(best) ? tile : best));
  return [...farthest];
}

// A single head is magic 2 times in 13: the recorded singles above half health were 11 ranged and 2 magic (A1 78, A2 150). The Wiki says only that it "may" use magic.
export const SINGLE_HEAD_MAGIC_CHANCE = 2 / 13;

/** The volley's styles in launch order: one head, or below 700 health a pair in a random order, the second the opposite of the first (Wiki). One draw either way. */
export function headVolley(hp: number, random: () => number): HeadStyle[] {
  const draw = random();
  if (hp >= HEAD_PAIR_HP) return [draw < SINGLE_HEAD_MAGIC_CHANCE ? 'magic' : 'ranged'];
  const first: HeadStyle = draw < 0.5 ? 'magic' : 'ranged';
  return [first, oppositeHeadStyle(first)];
}

// Strangle, fitted in docs/encounters/vardorvis-policy.md#strangle-choice. It takes the place of an axe wave: the wave due is skipped and he entangles the player on his next swing. Any wave below 1,134 health can give way, a wave that would carry a head volley included (the volley moves to the next wave), but never the wave right after a Strangle (Wiki change log, 2023-08-09: "no two Strangles in a row"). Of the 87 such waves in the recordings and the packet logs, 11 gave way (A1 101 and 152, A2 158 and 232, P1 135, 187, 223 and 314, P2 128, 162 and 303), so the chance is 1/8.
export const STRANGLE_WAVE_CHANCE = 1 / 8;

/** Whether the axe wave due now gives way to a Strangle; the caller asks only for a wave with no dash attack of his under way or crack of it still to land (docs/encounters/vardorvis-policy.md#special-picker). One draw when it may. */
export function waveGivesWayToStrangle(hp: number, previousWaveWasStrangle: boolean, random: () => number): boolean {
  if (hp >= STRANGLE_START_HP || previousWaveWasStrangle) return false;
  return random() < STRANGLE_WAVE_CHANCE;
}

// The special picker, fitted in docs/encounters/vardorvis-policy.md#special-picker. Recorded: 36 of 39 Awakened dash attacks came after exactly 5 of his attacks, counting each melee swing, Strangle entangle and the Strangle's hidden swing (16 of 17 in A1 and A2, from the first after his first 5 swings; 20 of 22 in the server packet logs). The other three came after 6 (A1 208, P1 123, P2 124); nothing recorded explains them, and a timer fits as well as the count (open question 7). So the dashes keep their own clock of attack slots, with no draw. No dash, warning or spike came from an entangle to the interface closing (A1 and A2, and the normal-mode kills 20261128-185918-Vardorvis.jsonl and 20261129-142100-region-4405.jsonl).
export const ATTACKS_BEFORE_DASH = 5;

export interface SpecialPickerState {
  /** His attacks since his last dash attack, or since he woke. */
  readonly attacksSinceDash: number;
  /** An axe wave gave way to a Strangle (`waveGivesWayToStrangle`), which starts on his next swing. */
  readonly strangleDue: boolean;
  /** His Strangle pose holds him on his tile: his swings play no clip and he does not dash. */
  readonly posed: boolean;
  /** The slot started with the player in his reach, or under him (A1 98), so a dash can take it. A slot that did not, and the swing his chase step may still bring, is never a dash. */
  readonly inReach: boolean;
}

export type SpecialPick = 'melee' | 'dash' | 'strangle';

/**
 * What his next attack slot is. A Strangle that is due takes it first, so a dash due on the same slot waits for the first slot after his Strangle pose, as A2 168 came 8 ticks after the entangle at 160; a dash taking it would land its spikes on the interface's open. Otherwise a dash, when the slot starts with the player in his reach. A head volley rides a melee swing, so it is part of 'melee'. "Never two Strangles in a row" is the waves' rule (`waveGivesWayToStrangle`), which decides when a Strangle is due.
 */
export function pickSpecial(state: SpecialPickerState): SpecialPick {
  if (state.strangleDue) return 'strangle';
  return !state.posed && state.inReach && state.attacksSinceDash >= ATTACKS_BEFORE_DASH ? 'dash' : 'melee';
}
