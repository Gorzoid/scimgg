import type { NpcActor } from '../../core/actors/NpcActor';
import { calculateProjectileEndTime, npcHitDelayFromEndTime, type ProjAnimTiming } from '../../core/combat/hitDelay';
import type { Coordinate } from '../../types/simulation';

// Vardorvis' Head. Every value is fitted in docs/encounters/vardorvis-policy.md#vardorvis-head to the `VARDORVIS_HEADS`, `VARDORVIS_PLAYER_HITS` and `VARDORVIS_PRAYER_LOCKOUT` fixtures.

// NPC type 12226 "Vardorvis' Head", size 1: cache 2772 (build 242) and RuneLite runelite-api gameval NpcID VARDORVIS_HEAD_TENTACLE (BSD-2-Clause, commit ba34df51158d41e86365be1250ae018e62b96d14), and the npc_spawn record of every recorded head.
export const VARDORVIS_HEAD_NPC_ID = 12226;

// Heads start below 81% health, 1,134 (docs/encounters/vardorvis-policy.md#head-spacing): the first volley rides his first swing below it (P2 62 at 1,128, P1 82 at 1,126 in the server packet logs; A1 62 and A2 150), and A2's waves and swings at 1,135 to 1,139 carried none.
export const HEAD_START_HP = 1134;
// https://oldschool.runescape.wiki/w/Vardorvis%27_Head (Awakened, from 50% health); the recorded pairs came at bar 46 to 48.
export const HEAD_PAIR_HP = 700;
// Every recorded head projectile (2520 and 2521) starts 15 client cycles after its record and flies 75.
export const HEAD_LAUNCH_DELAY_CYCLES = 15;
export const HEAD_FLIGHT_CYCLES = 75;
// https://oldschool.runescape.wiki/w/Vardorvis%27_Head: an unblocked head drains 10 prayer (A1 tick 115: 74 to 64) and turns overheads off for 3 ticks (A2 messages on ticks 246, 247 and 248).
export const HEAD_PRAYER_DRAIN = 10;
export const HEAD_LOCKOUT_TICKS = 3;
// https://oldschool.runescape.wiki/w/Vardorvis%27_Head: he does not melee while a head projectile flies, and attacks 2 ticks after it lands.
export const MELEE_RESUME_AFTER_HEAD_TICKS = 2;
// Unblocked heads hit for 6 (A1 tick 116) and 5 (A2 tick 247) in the recordings, and 4, 5 and 4 in a server packet log (`VARDORVIS_PACKET_HEAD_HITS`); the Wiki gives no damage. Policy: a roll of 4 to 6.
export const HEAD_MIN_HIT = 4;
export const HEAD_MAX_HIT = 6;

// The server's game message on the first head of every volley, coloured <col=ff289d> (both Awakened server packet logs, every volley).
export const HEAD_GAZE_MESSAGE = [{ text: "Vardorvis' head gazes upon you...", color: '#ff289d' }] as const;

/** The flight as the engine's projectile timing: a fixed 15 + 75 cycles, whatever the distance. */
export const HEAD_PROJECTILE_TIMING: ProjAnimTiming = {
  delay: HEAD_LAUNCH_DELAY_CYCLES,
  lengthAdjustment: HEAD_FLIGHT_CYCLES,
  stepMultiplier: 0,
  progress: 0,
};
/** Ticks from launch to impact, rounded as for every NPC projectile onto the player: 90 cycles land 3 ticks later. The recorded effects (drain, prayer off, despawn) are on that tick and the hitsplat shows one tick later, as melee hitsplats do. */
export const HEAD_FLIGHT_TICKS = npcHitDelayFromEndTime(calculateProjectileEndTime(HEAD_PROJECTILE_TIMING, 0));

export type HeadStyle = 'magic' | 'ranged';

// Cache 2772 spotanims, matched to the style by the recorded spotanim records: projectile 2520 magic and 2521 ranged; the tell on the head on its spawn tick, 2549 magic and 2550 ranged; the impact on the player 90 cycles after the spawn, 2551 magic and 2552 ranged.
export const HEAD_SPOTANIMS: Record<HeadStyle, { projectile: number; tell: number; impact: number }> = {
  magic: { projectile: 2520, tell: 2549, impact: 2551 },
  ranged: { projectile: 2521, tell: 2550, impact: 2552 },
};
// The impact spotanim's height: all 71 recorded impacts (2551 and 2552, both Awakened and the normal-mode packet logs) are sent with height=124.
export const HEAD_IMPACT_HEIGHT = 124;
// The second head of a pair is removed the tick after its impact (spawn + 4), a single or first head on the impact tick (spawn + 3): all 21 complete pairs of the Awakened packet logs (8 in P1, second heads spawned 237 to 337; 13 in P2, 191 to 331). Presentation only: it has landed and does nothing more.
export const SECOND_HEAD_LINGER_TICKS = 1;
// Every recorded head projectile: start height 124, end height 96, slope 8, start offset 0.
export const HEAD_PROJECTILE_SHAPE = { startHeight: 124, endHeight: 96, slope: 8, startOffset: 0 } as const;

export function oppositeHeadStyle(style: HeadStyle): HeadStyle {
  return style === 'magic' ? 'ranged' : 'magic';
}

/** The head on `tile`, facing `facing` (OSRS angle). One head launches per tick, so the tick names it. */
export function createHead(tile: Coordinate, tick: number, facing = 0): NpcActor {
  return {
    id: `vardorvis_head_${tick}`,
    kind: 'npc',
    npcTypeId: VARDORVIS_HEAD_NPC_ID,
    archetypeId: 'vardorvis_head',
    role: 'npc',
    size: 1,
    alive: true,
    position: [tile[0], tile[1]],
    previousPosition: [tile[0], tile[1]],
    facing,
    lockedFacing: facing,
    vitals: { hp: 1, maxHp: 1 },
    history: new Map(),
    spawnTick: tick,
    // No recorded click ever targeted a head: clicks pass through to walking.
    untargetable: true,
    blocksNpcMovement: false,
    combat: {
      attackSpeed: 1,
      attackRange: 0,
      attackStyle: 'typeless',
      nextActionTick: 0,
      targetId: null,
      lastAttackTick: null,
      animations: { idle: null, walk: null, run: null, attack: null, death: null },
    },
  };
}
