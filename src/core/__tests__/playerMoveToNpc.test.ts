import { describe, expect, it } from 'vitest';
import { playerMoveToNpc } from '../movement';

describe('playerMoveToNpc - drag mechanic (no arena constraints installed)', () => {
  it('melee (range 1) drag paths to adjacent - running', () => {
    const result = playerMoveToNpc([20, 20], [29, 28], 5, true);

    expect(result.stepTiles.length).toBe(2);
    expect(result.position[0]).toBeGreaterThan(20);
    expect(result.position[1]).toBeGreaterThan(20);
  });

  it('melee drag 1 tile when walking', () => {
    const result = playerMoveToNpc([20, 20], [29, 28], 5, false);

    expect(result.stepTiles.length).toBe(1);
    expect(result.position[0]).toBeGreaterThan(20);
    expect(result.position[1]).toBeGreaterThan(20);
  });

  it('already adjacent returns no movement', () => {
    const result = playerMoveToNpc([28, 30], [29, 28], 5, true);

    expect(result.stepTiles.length).toBe(0);
    expect(result.position).toEqual([28, 30]);
  });

  // The engine skips this call for a player already in an NPC interaction's reach
  // (`isInNpcInteractionReach`), relying on it to be a no-op there for the default cardinal reach.
  it('a 1x1 NPC: no movement from an edge-adjacent tile, a step from a diagonal one', () => {
    for (const from of [
      [20, 21],
      [21, 20],
      [20, 19],
      [19, 20],
    ] as const) {
      expect(playerMoveToNpc([...from], [20, 20], 1, true)).toEqual({ position: [...from], stepTiles: [] });
    }
    const diagonal = playerMoveToNpc([21, 21], [20, 20], 1, true);
    expect(diagonal.stepTiles).toHaveLength(1);
    expect(Math.abs(diagonal.position[0] - 20) + Math.abs(diagonal.position[1] - 20)).toBe(1);
  });

  it('ranged weapon out of range moves toward NPC', () => {
    const result = playerMoveToNpc([15, 28], [29, 28], 5, true);

    expect(result.stepTiles.length).toBe(2);
    expect(result.position[0]).toBeGreaterThan(15);
  });

  it('NPC tile guard - does not land on NPC tiles', () => {
    const result = playerMoveToNpc([31, 20], [29, 28], 5, true);

    expect(result.stepTiles.length).toBeGreaterThan(0);

    for (const [x, y] of result.stepTiles) {
      const onNpcTile = x >= 29 && x <= 33 && y >= 28 && y <= 32;
      expect(onNpcTile).toBe(false);
    }
  });

  it('corner exclusion for melee - chooses closer diagonal option', () => {
    const result = playerMoveToNpc([25, 25], [29, 28], 5, true);

    expect(result.stepTiles.length).toBeGreaterThan(0);
    expect(result.position[0]).toBeGreaterThan(25);
    expect(result.position[1]).toBeGreaterThan(25);
  });
});
