import { describe, expect, it } from 'vitest';
import {
  VARDORVIS_ARENA_COLLISION,
  VARDORVIS_AXE_WAVES,
  VARDORVIS_DASHES,
  VARDORVIS_HEADS,
  VARDORVIS_HEALS,
  VARDORVIS_MELEE_SWINGS,
  VARDORVIS_PLAYER_HITS,
  VARDORVIS_POST_TELEPORT_BLEED,
  VARDORVIS_PRAYER_LOCKOUT,
  VARDORVIS_STRANGLES,
} from './fixtures/vardorvisCapture';

const ATTEMPTS = ['A1', 'A2'] as const;

describe('Vardorvis recorded facts', () => {
  it('swings melee every 5 ticks for most gaps', () => {
    for (const attempt of ATTEMPTS) {
      const swings = VARDORVIS_MELEE_SWINGS[attempt];
      const gaps = swings.slice(1).map((tick, i) => tick - swings[i]);
      expect(gaps.filter((gap) => gap === 5).length / gaps.length).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('records dashes that move the boss and dashes in place', () => {
    for (const attempt of ATTEMPTS) {
      const dashes = VARDORVIS_DASHES[attempt];
      expect(dashes.length).toBeGreaterThan(0);
      expect(dashes.some((dash) => dash.from[0] !== dash.to[0] || dash.from[1] !== dash.to[1])).toBe(true);
    }
  });

  it('launches every head after 15 cycles and flies it for 75', () => {
    for (const attempt of ATTEMPTS) {
      expect(VARDORVIS_HEADS[attempt].length).toBeGreaterThan(0);
      for (const head of VARDORVIS_HEADS[attempt]) {
        expect(head.launchCycleDelay).toBe(15);
        expect(head.flightCycles).toBe(75);
        expect(head.landTick).toBeGreaterThan(head.spawnTick);
      }
    }
  });

  it('opens the first Strangle with 4 spores and the second with 5', () => {
    for (const attempt of ATTEMPTS) {
      const strangles = VARDORVIS_STRANGLES[attempt];
      expect(strangles[0].spores).toBe(4);
      expect(strangles[1].spores).toBe(5);
      for (const strangle of strangles) {
        expect(strangle.layout).toHaveLength(strangle.spores);
        expect(strangle.close).toBeGreaterThan(strangle.open);
      }
    }
  });

  it('spaces axe waves 8 ticks apart unless a Strangle intervenes', () => {
    // A1 187 -> 197 is a recorded 10-tick gap with no Strangle (see the open questions).
    const exceptions = { A1: [[187, 197]], A2: [] };
    for (const attempt of ATTEMPTS) {
      const waves = VARDORVIS_AXE_WAVES[attempt];
      const strangles = VARDORVIS_STRANGLES[attempt];
      const irregular: number[][] = [];
      let regular = 0;
      for (let i = 1; i < waves.length; i++) {
        const [from, to] = [waves[i - 1].tendrilTick, waves[i].tendrilTick];
        if (strangles.some((s) => s.animTick > from && s.close < to)) continue;
        if (to - from === 8) regular++;
        else irregular.push([from, to]);
      }
      expect(regular).toBeGreaterThan(10);
      expect(irregular).toEqual(exceptions[attempt]);
    }
  });

  it('shows each travelling axe 3 ticks after its tendril', () => {
    for (const attempt of ATTEMPTS) {
      for (const wave of VARDORVIS_AXE_WAVES[attempt]) {
        expect(wave.axeTick - wave.tendrilTick).toBe(3);
        expect(wave.axes.length).toBeGreaterThan(0);
        for (const axe of wave.axes) expect(axe.path.length).toBeGreaterThan(1);
      }
    }
  });

  it('records both attempts differing in their first axe wave and first swing', () => {
    expect(VARDORVIS_AXE_WAVES.A1[0].tendrilTick).not.toBe(VARDORVIS_AXE_WAVES.A2[0].tendrilTick);
    expect(VARDORVIS_MELEE_SWINGS.A1[0]).not.toBe(VARDORVIS_MELEE_SWINGS.A2[0]);
  });

  it('classifies every player hit and heals the boss', () => {
    for (const attempt of ATTEMPTS) {
      expect(VARDORVIS_PLAYER_HITS[attempt].length).toBeGreaterThan(0);
      expect(VARDORVIS_HEALS[attempt].length).toBeGreaterThan(0);
    }
    expect(VARDORVIS_PLAYER_HITS.A1.some((hit) => hit.cause === 'strangle')).toBe(true);
    expect(VARDORVIS_PLAYER_HITS.A2.some((hit) => hit.cause === 'spike')).toBe(true);
  });

  it('keeps every player hit on an arena tile', () => {
    for (const attempt of ATTEMPTS) {
      for (const hit of VARDORVIS_PLAYER_HITS[attempt]) {
        expect(hit.tile[0]).toBeGreaterThanOrEqual(1119);
        expect(hit.tile[0]).toBeLessThanOrEqual(1139);
        expect(hit.tile[1]).toBeGreaterThanOrEqual(3408);
        expect(hit.tile[1]).toBeLessThanOrEqual(3428);
      }
    }
  });

  it('keeps the bleed that continues after the teleport out', () => {
    expect(VARDORVIS_POST_TELEPORT_BLEED.A1.map((hit) => hit.tick)).toEqual([213, 215, 219]);
    expect(VARDORVIS_POST_TELEPORT_BLEED.A2.map((hit) => hit.tick)).toEqual([286]);
    expect(VARDORVIS_POST_TELEPORT_BLEED.A1[0].amount).toBe(5);
  });

  it('locks protection prayers on three consecutive ticks in A2', () => {
    const ticks = VARDORVIS_PRAYER_LOCKOUT.messageTicks;
    expect(ticks).toHaveLength(3);
    expect(ticks[1] - ticks[0]).toBe(1);
    expect(ticks[2] - ticks[1]).toBe(1);
  });

  it('keeps the arena floor open and the pillars blocked', () => {
    const open = new Set<string>(VARDORVIS_ARENA_COLLISION);
    expect(open.has('1129,3418')).toBe(true);
    expect(open.has('1124,3416')).toBe(false);
    expect(open.has('1118,3418')).toBe(false);
  });
});
