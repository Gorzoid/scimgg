import {
  VARDORVIS_STATIC_AXE_NPC_ID,
  VARDORVIS_TENDRIL_NPC_ID,
  VARDORVIS_TRAVELLING_AXE_NPC_ID,
} from '../../npcs/vardorvis/axe';
import { VARDORVIS_HEAD_NPC_ID } from '../../npcs/vardorvis/head';
import type { Coordinate } from '../../types/simulation';

// Cache 2772 (build 242): the instance is built from map square (17, 53), template tiles x 1088-1151, y 3392-3455.
export const VARDORVIS_MAP_SQUARE = { x: 17, y: 53 } as const;
export const TEMPLATE_ORIGIN = { x: 1088, y: 3392 } as const;

// Animation ids recorded on the boss in A1 and A2 (`vardorvisCapture.ts`): melee 10340, dash 10341, Strangle 10342-10344, rise 10345, death 10346.
export const VARDORVIS_SEQS = {
  melee: 10340,
  dash: 10341,
  strangleStart: 10342,
  strangleHold: 10343,
  strangleEnd: 10344,
  rise: 10345,
  death: 10346,
} as const;

// Head projectiles: 2520 magic and 2521 ranged. The spike graphics are the consecutive ids 2508-2518.
export const VARDORVIS_SPOTANIMS = {
  headMagic: 2520,
  headRanged: 2521,
  spikes: [2508, 2509, 2510, 2511, 2512, 2513, 2514, 2515, 2516, 2517, 2518],
} as const;

// NPC type ids: cache 2772 (build 242) and RuneLite runelite-api gameval NpcID (BSD-2-Clause, commit ba34df51158d41e86365be1250ae018e62b96d14), as tabulated in docs/encounters/vardorvis-facts-spec.md. The boss, tendril, head and travelling axe ids also appear in the recorded npc_spawn records (`VARDORVIS_AXE_WAVES`, `VARDORVIS_HEADS` fixtures).
export const VARDORVIS_NPC_IDS = {
  boss: 12223,
  tendril: VARDORVIS_TENDRIL_NPC_ID,
  head: VARDORVIS_HEAD_NPC_ID,
  travellingAxe: VARDORVIS_TRAVELLING_AXE_NPC_ID,
  staticAxe: VARDORVIS_STATIC_AXE_NPC_ID,
} as const;

/** Converts a recorded template (world) tile to the arena-local tile. */
export function toLocal([x, y]: Coordinate): Coordinate {
  return [x - TEMPLATE_ORIGIN.x, y - TEMPLATE_ORIGIN.y];
}
