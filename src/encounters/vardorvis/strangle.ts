import { HEAD_START_HP } from '../../npcs/vardorvis/head';
import type { Coordinate } from '../../types/simulation';

// Strangle, fitted in docs/encounters/vardorvis-policy.md#strangle. Ticks are those of the `VARDORVIS_STRANGLES` fixture (A1 20261128-190810-region-4405.jsonl, A2 20261128-191239-region-4405.jsonl): he plays the entangle clip (seq 10342) on a melee swing, interface 833 opens 2 ticks later, and it closes the tick after the Strangle resolves.

/** The interface id the spore clicks carry (`EncounterInput` `interfaceClick`); the component is the spore's index. */
export const STRANGLE_INTERFACE_ID = 'vardorvis-strangle';

// Below his heads' threshold, 1,134 (policy: the two share it): the Wiki gives one 570 threshold of 700 for both in normal mode, and both first Strangles came well under it (A1 at 1,024 and A2 at 1,027). The selection is `waveGivesWayToStrangle` in specials.ts.
export const STRANGLE_START_HP = HEAD_START_HP;

// The interface opens on the entangle swing + 2 in all four recordings (A1 104 → 106 and 155 → 157, A2 160 → 162 and 235 → 237).
export const STRANGLE_OPEN_AFTER_START_TICKS = 2;
// The spores take no press on the open tick, only from the tick after it, so the first destroys land on open + 2 and the fastest escape is open + 2. All 83 recorded Destroy presses of the 18 recorded Strangles came after the first tick record (from +31), so no spore cleared before open + 2; the 1-tick gate keeps the sim's fastest clear there. It bounds the game's rule rather than records it (docs/encounters/vardorvis-policy.md#spore-clicks).
export const SPORE_PRESS_AFTER_OPEN_TICKS = 1;
// Clicks count on the 3 ticks after it opens (Wiki: 3 ticks in Awakened). Every recorded Strangle resolved on open + 3: the three cleared ones on the tick their last spore went, A1's failed one with a spore left.
export const STRANGLE_WINDOW_TICKS = 3;
// Interface 833 closes the tick after it resolves (all four: open + 4). In the six normal-mode recordings an escape on open + 3 or open + 4 also closes one tick later.
export const STRANGLE_CLOSE_AFTER_RESOLVE_TICKS = 1;
// His melee timer runs on through it: the entangle swing lands as a melee hit, he swings again 3 ticks later under the hold pose (no swing clip), and then every 5 ticks, so his next melee clip is 8 ticks after the entangle (A1 104, 108, 112 and 155, 159, 163; A2 160, 164, 169 after a dash and 235, 239, 243).
export const STRANGLE_HIDDEN_SWING_TICKS = 3;
// The axe wave due before it is skipped, and the next wave comes 8 ticks after the entangle swing (A1 112 and 163, A2 168 and 243), so the gaps around a Strangle are 18 or 19 ticks.
export const AXES_RESUME_AFTER_STRANGLE_TICKS = 8;

// The Wiki's "around 40" for Awakened. A1's one recorded failure dealt 31 through Protect from Melee, so prayer does not reduce it, and no heal splat followed it on that tick or the next.
export const STRANGLE_MAX_HIT = 40;
export const STRANGLE_DAMAGE_SOURCE = 'Tendrils';

// Interface 833: the spores sit in a 240×144 layer centred on the game view (canvas 317, 215 of 875×575), each a 48×48 model (48285) with the one action "Destroy".
export const STRANGLE_PANEL = { width: 240, height: 144 } as const;
export const SPORE_SIZE = 48;
// The game view the panel was recorded in (interface 833's root, 875×575 in both attempts). The overlay draws over this view when the host gives it no size.
export const STRANGLE_RECORDED_VIEW = { width: 875, height: 575 } as const;
// A spore fades in over 17 client cycles when the interface opens, and a destroyed one fades out over 17 and is hidden (opacity 255 → 0 and back in steps of 15 per cycle, A1 cycles 17359-17376 and 17391-17408).
export const SPORE_FADE_CYCLES = 17;

/**
 * The spores sit on a 4 by 3 grid, one per cell, each moved a few pixels right and down. All 36 recorded spore components (visible and hidden, the six Strangles of A1, A2 and the normal-mode kill 20261128-185918-Vardorvis.jsonl) sit at x = 10 + 55c + 0..7 and y = 5 + 41r + 0..5, and no layout puts two visible spores on one cell.
 */
export const SPORE_GRID = {
  columns: 4,
  rows: 3,
  x: 10,
  y: 5,
  columnPitch: 55,
  rowPitch: 41,
  jitterX: 7,
  jitterY: 5,
} as const;

/** 4 spores the first time and 5 the second (both attempts and the normal-mode kill), "more each use, up to 6" (Wiki). */
export function sporeCount(previousStrangles: number): 4 | 5 | 6 {
  if (previousStrangles <= 0) return 4;
  return previousStrangles === 1 ? 5 : 6;
}

/** `count` spore positions in the panel, on distinct cells of {@link SPORE_GRID} picked at random, in component order. Three draws per spore. */
export function layoutSpores(count: number, random: () => number): Coordinate[] {
  const cells = Array.from({ length: SPORE_GRID.columns * SPORE_GRID.rows }, (_, index) => index);
  const spores: Coordinate[] = [];
  while (spores.length < count && cells.length > 0) {
    const [cell] = cells.splice(Math.floor(random() * cells.length), 1);
    const column = Math.floor(cell / SPORE_GRID.rows);
    const row = cell % SPORE_GRID.rows;
    spores.push([
      SPORE_GRID.x + column * SPORE_GRID.columnPitch + Math.floor(random() * (SPORE_GRID.jitterX + 1)),
      SPORE_GRID.y + row * SPORE_GRID.rowPitch + Math.floor(random() * (SPORE_GRID.jitterY + 1)),
    ]);
  }
  return spores;
}

/** The game messages of every recording, without their color tags. The packet logs (both Awakened and both normal-mode kills) send the start as a game message in red `<col=ff3045>` (9 of 9) and the escape as a spam message in green `<col=229628>` (9 of 9), which the encounter adds (`CHAT_HIGHLIGHT_COLORS`); no packet log has a failure, so it is sent plain. */
export const STRANGLE_MESSAGES = {
  start: 'Vardorvis entangles you in some tendrils!',
  escape: 'You manage to escape from the tendrils.',
  fail: 'The tendrils tighten around you, damaging you in the process!',
} as const;

/** His render config's clips: entangle 10342 (60 cycles) on the swing, the 30-cycle hold 10343 from the open tick, and 10344 on the tick it resolves (A1, A2). */
export const STRANGLE_CLIPS = { start: 'strangleStart', hold: 'strangleHold', end: 'strangleEnd' } as const;

/** The tendrils on the player: 2523 on the open tick, 2524 on each tick after until it resolves, 2525 on that tick (A1, A2). */
export const STRANGLE_PLAYER_SPOTANIMS = { entangle: 2523, hold: 2524, release: 2525 } as const;
