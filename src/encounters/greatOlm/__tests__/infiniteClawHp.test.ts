// Unkillable Hands keeps claws alive without changing head turning.
import { describe, expect, it } from 'vitest';
import { OLM_RIGHT_CLAW_ACTOR_ID } from '../../../npcs/olm/constants';
import type { PlayerEquipment } from '../../../rs/model/PlayerModelLoader';
import type { Coordinate } from '../../../types/simulation';
import { createOlmTestEngine, olmState } from './olmTestHelpers';

const SHADOW_GEAR: PlayerEquipment = { weapon: 27275, head: 21018, body: 21021, legs: 21024, amulet: 12002 };
const TILE: Coordinate = [33, 45];

function run(infinite: boolean, ticks: number) {
  const engine = createOlmTestEngine(TILE, { olmInfiniteClawHp: infinite, olmAttacks: true }, 77);
  engine.setEquipment(SHADOW_GEAR);
  engine.setAttackTarget(OLM_RIGHT_CLAW_ACTOR_ID);
  const dirs: string[] = [];
  let minHp = Infinity;
  for (let i = 0; i < ticks; i++) {
    engine.advanceTick(TILE);
    dirs.push(olmState(engine).headDirection);
    const claw = engine.getState().npcs.find((n) => n.id === OLM_RIGHT_CLAW_ACTOR_ID);
    if (claw) minHp = Math.min(minHp, claw.hp);
  }
  const claw = engine.getState().npcs.find((n) => n.id === OLM_RIGHT_CLAW_ACTOR_ID);
  return { dirs, claw, minHp };
}

describe('Unkillable Hands', () => {
  it('head turns exactly as without the option', () => {
    expect(run(true, 40).dirs).toEqual(run(false, 40).dirs);
  });

  it('Mage hand takes hits but never dies', () => {
    const { claw } = run(true, 600);
    expect(claw?.alive ?? true).toBe(true);
    expect(claw?.hp).toBe(600);
    const without = run(false, 600);
    expect(without.minHp).toBeLessThan(600);
  });
});
