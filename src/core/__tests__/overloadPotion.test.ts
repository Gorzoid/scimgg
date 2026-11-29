import { afterEach, describe, expect, it, vi } from 'vitest';
import { selectInfoboxes } from '../../components/InfoBox/selectInfoboxes';
import { INFOBOX_ITEM_IDS } from '../../data/infoboxItemIds';
import { getPrepotEffects, ITEM_ACTIONS } from '../../data/itemEffects';
import { YamaEncounter } from '../../encounters/yamaP3/YamaEncounter';
import {
  COMBAT_SKILLS,
  createDefaultPoisonState,
  createDefaultSpecialAttack,
  createDefaultStats,
  createDefaultTimers,
} from '../../types/playerState';
import { createDefaultPrayerState, EventType, PrayerType } from '../../types/simulation';
import { isCoreEvent } from '../events/types';
import { applyEffects, type ItemActionState } from '../itemActions';
import { SimulationEngine } from '../SimulationEngine';

const START_POS: [number, number] = [31, 37];
const OVERLOAD_4 = 20996;
const OVERLOAD_3 = 20995;
const SARADOMIN_BREW_4 = 6685;
const ANGLERFISH = 13441;

function createEngine(startHp = 99) {
  return new SimulationEngine({
    encounter: new YamaEncounter(undefined, 100),
    startPos: START_POS,
    startHp,
    mechanics: {
      infiniteHealth: false,
      yamaMageRange: false,
      yamaMelee: false,
      waves: false,
      fireballs: false,
      voidFlares: false,
      autoPrepot: true,
    },
    combatSeed: 100,
  });
}

function makeActionState(overrides: Partial<ItemActionState> = {}): ItemActionState {
  return {
    playerHP: 99,
    maxHP: 99,
    stats: createDefaultStats(),
    poisonState: createDefaultPoisonState(),
    prayerState: createDefaultPrayerState(),
    runEnergy: { energy: 10000 },
    specialAttack: createDefaultSpecialAttack(),
    combatTimers: createDefaultTimers(),
    cooldownTracks: { food: 0, potion: 0, combo_food: 0 },
    activeEffects: [],
    currentTick: 10,
    ...overrides,
  };
}

describe('Overload (+) potion (20996..20993)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refuses drinking below 51 HP without consuming a dose', () => {
    const engine = createEngine(50);
    engine.setInventory([{ id: OVERLOAD_4 }, ...Array(27).fill(null)]);
    engine.queueItemAction(0);
    engine.advanceTick(START_POS);

    const state = engine.getState();
    expect(state.inventory[0]?.id).toBe(OVERLOAD_4);
    expect(state.playerHP).toBe(50);
    expect(state.overloadTicksRemaining).toBeUndefined();
  });

  it('deals 5x10 hitsplats on T, T+2, T+4, T+6, T+8, refuses a second dose above 51 HP, preserves snapshots across reboost and expiry, and heals 50 HP on expiry', () => {
    const engine = createEngine(99);
    engine.setInventory([{ id: OVERLOAD_4 }, { id: ANGLERFISH }, { id: SARADOMIN_BREW_4 }, ...Array(25).fill(null)]);

    // Drink Overload(+) on tick T = 1 and capture every player hitsplat across T..T+9.
    engine.queueItemAction(0);
    const damageHitTicks: number[] = [];
    for (let tick = 1; tick <= 10; tick++) {
      engine.advanceTick(START_POS);
      const splats = engine
        .getLastTickEvents()
        .filter(
          (event) =>
            isCoreEvent(event, 'hitsplat_spawned') &&
            event.targetId === 'player' &&
            event.amount === 10 &&
            event.hitsplatType === 'damage',
        );
      if (splats.length > 0) damageHitTicks.push(engine.currentTick);

      if (tick === 1) {
        const afterDrink = engine.getState();
        expect(afterDrink.inventory[0]?.id).toBe(OVERLOAD_3); // Decanted 4 -> 3
        expect(afterDrink.overloadTicksRemaining).toBe(500);
        for (const skill of COMBAT_SKILLS) {
          expect(afterDrink.stats[skill].current).toBe(120);
        }
        const boxes = selectInfoboxes(afterDrink);
        expect(boxes.some((b) => b.id === 'overload-plus' && b.itemId === INFOBOX_ITEM_IDS.overloadPlus)).toBe(true);
      }
    }

    expect(damageHitTicks).toEqual([1, 3, 5, 7, 9]);
    expect(engine.getState().playerHP).toBe(49);

    // Heal back above 51 HP with Anglerfish (tick 11) and ensure potion cooldown is clear so
    // the active-overload check (not the 51 HP minimum or cooldown) refuses the second dose.
    engine.queueItemAction(1);
    engine.advanceTick(START_POS);
    while (engine.currentTick < engine.getState().cooldownTracks.potion) {
      engine.advanceTick(START_POS);
    }

    const beforeSecondDose = engine.getState();
    expect(beforeSecondDose.playerHP).toBeGreaterThanOrEqual(51);
    const cooldownBefore = beforeSecondDose.cooldownTracks.potion;
    const ticksBefore = beforeSecondDose.overloadTicksRemaining!;

    engine.queueItemAction(0);
    engine.advanceTick(START_POS);

    const afterRefusedDose = engine.getState();
    expect(afterRefusedDose.inventory[0]?.id).toBe(OVERLOAD_3);
    expect(afterRefusedDose.cooldownTracks.potion).toBe(cooldownBefore);
    expect(afterRefusedDose.overloadTicksRemaining).toBe(ticksBefore - 1);
    expect(engine.getLastTickEvents().some((event) => isCoreEvent(event, 'item_consumed'))).toBe(false);
    expect(
      engine
        .getLastTickEvents()
        .some((event) => isCoreEvent(event, 'hitsplat_spawned') && event.targetId === 'player'),
    ).toBe(false);

    // Drain combat stats with a single Saradomin brew, hold a pre-reboost snapshot on tick 25,
    // and check that the tick-26 reboost updates the engine without mutating the prior snapshot.
    engine.queueItemAction(2);
    engine.advanceTick(START_POS);
    while (engine.currentTick < 25) {
      engine.advanceTick(START_POS);
    }
    const beforeReboost = engine.getState();
    expect(beforeReboost.stats.attack.current).toBe(106);

    engine.advanceTick(START_POS); // Tick 26: first 25-tick reboost pulse
    expect(engine.currentTick).toBe(26);
    const afterReboost = engine.getState();
    expect(afterReboost.stats.attack.current).toBe(120);
    expect(afterReboost.stats.magic.current).toBe(120);
    expect(afterReboost.stats.ranged.current).toBe(120);
    expect(beforeReboost.stats.attack.current).toBe(106);

    // Advance to the tick immediately before expiry, snapshot it, then expire.
    const ticksUntilBeforeExpiry = (afterReboost.overloadTicksRemaining ?? 0) - 1;
    for (let i = 0; i < ticksUntilBeforeExpiry; i++) {
      engine.advanceTick(START_POS);
    }
    const beforeExpiry = engine.getState();
    expect(beforeExpiry.overloadTicksRemaining).toBe(1);
    expect(beforeExpiry.stats.attack.current).toBe(120);

    engine.advanceTick(START_POS);
    const afterExpiry = engine.getState();
    expect(afterExpiry.overloadTicksRemaining).toBeUndefined();
    expect(afterExpiry.stats.attack.current).toBe(99);
    expect(afterExpiry.stats.magic.current).toBe(99);
    expect(afterExpiry.stats.ranged.current).toBe(99);
    expect(afterExpiry.playerHP).toBe(99);
    expect(beforeExpiry.stats.attack.current).toBe(120);
  });

  it('uses the same incremental boost rule for initial drink and 25-tick reboosts on drained stats', () => {
    const drained = makeActionState();
    drained.stats.attack = { current: 60, max: 99 };
    const drunk = applyEffects(ITEM_ACTIONS[OVERLOAD_4].effects, drained);
    expect(drunk.stats.attack.current).toBe(81); // 60 + (floor(99 * 0.16) + 6 = 21)

    const engine = createEngine(99);
    engine.setInventory([
      { id: OVERLOAD_4 },
      { id: SARADOMIN_BREW_4 },
      { id: SARADOMIN_BREW_4 },
      ...Array(25).fill(null),
    ]);
    engine.queueItemAction(0); // Tick 1: Attack -> 120
    engine.advanceTick(START_POS);

    // Drink 6 Saradomin brew doses spaced 3 ticks apart (ticks 2, 5, 8, 11, 14, 17) to drain Attack well below base.
    const brewTicks = [2, 5, 8, 11, 14, 17];
    let brewIndex = 0;
    while (engine.currentTick < 25) {
      if (brewTicks.includes(engine.currentTick + 1)) {
        engine.queueItemAction(brewIndex < 4 ? 1 : 2);
        brewIndex++;
      }
      engine.advanceTick(START_POS);
    }

    const drainedBeforePulse = engine.getState().stats.attack.current;
    expect(drainedBeforePulse).toBeLessThan(99);

    engine.advanceTick(START_POS); // Tick 26: first 25-tick reboost lifts by +21 instead of jumping to 120
    expect(engine.getState().stats.attack.current).toBe(drainedBeforePulse + 21);
  });

  it.each([
    { label: 'exact 10 HP lethal hit with Redemption active', hpBeforeFinalTick: 10, expectedHitsplat: 10 },
    { label: 'sub-10 HP lethal hit capped at current HP with Redemption active', hpBeforeFinalTick: 7, expectedHitsplat: 7 },
  ])('kills cleanly on $label with one Death event and no Redemption heal', ({ hpBeforeFinalTick, expectedHitsplat }) => {
    const engine = createEngine(51);
    engine.setInventory([{ id: OVERLOAD_4 }, ...Array(27).fill(null)]);

    // Tick 1: Drink Overload(+) at 51 HP (51 -> 41).
    engine.queueItemAction(0);
    engine.advanceTick(START_POS);
    expect(engine.getState().playerHP).toBe(41);

    // Tick 2: Drop player to target HP via environmental hazard before Overload hit #2 lands on tick 3.
    vi.spyOn(engine['encounter'], 'resolveHazards').mockReturnValueOnce([
      { baseDamage: 41 - hpBeforeFinalTick, attackType: 'typeless', source: 'Poison' },
    ]);
    engine.advanceTick(START_POS);
    expect(engine.getState().playerHP).toBe(hpBeforeFinalTick);

    // Tick 3: Light Redemption before timer band; Overload hit #2 reduces HP to 0 and kills without proccing Redemption.
    engine.queueProtectionPrayer(PrayerType.Redemption);
    engine.advanceTick(START_POS);

    const state = engine.getState();
    const events = engine.getLastTickEvents();
    expect(state.isAlive).toBe(false);
    expect(state.playerHP).toBe(0);
    expect(state.stats.hitpoints.current).toBe(0);
    expect(state.failedCondition).toBe('Death');
    expect(state.prayerState.points).toBe(99);
    expect(events.filter((event) => isCoreEvent(event, 'hitsplat_spawned'))).toEqual([
      expect.objectContaining({ targetId: 'player', amount: expectedHitsplat, hitsplatType: 'damage' }),
    ]);
    expect(events.filter((event) => isCoreEvent(event, 'actor_died'))).toEqual([
      expect.objectContaining({ actorId: 'player' }),
    ]);
    expect(engine.getEventLog().filter((event) => event.type === EventType.DEATH)).toEqual([
      expect.objectContaining({ tick: 3, type: EventType.DEATH, cause: 'Overload' }),
    ]);

    // Subsequent ticks must not emit extra deaths or heal the dead player.
    engine.advanceTick(START_POS);
    expect(engine.getState().playerHP).toBe(0);
    expect(engine.getEventLog().filter((event) => event.type === EventType.DEATH)).toHaveLength(1);
  });

  it('auto-prepots Overload (+) with full combat boosts and zero self-damage, including direct getPrepotEffects calls', () => {
    const state = makeActionState();
    const prepotState = applyEffects(getPrepotEffects(ITEM_ACTIONS[OVERLOAD_4].effects), state);
    expect(prepotState.playerHP).toBe(99);
    for (const skill of COMBAT_SKILLS) {
      expect(prepotState.stats[skill].current).toBe(120);
    }
    expect(prepotState.activeEffects).toEqual([
      expect.objectContaining({
        type: 'overload',
        ticksRemaining: 500,
        data: expect.objectContaining({ selfDamageHitsRemaining: 0 }),
      }),
    ]);

    const engine = createEngine(99);
    engine.setInventory([{ id: OVERLOAD_4 }, ...Array(27).fill(null)]);
    engine.applyPrepotEffects();

    for (let i = 0; i < 12; i++) engine.advanceTick(START_POS);
    const engineState = engine.getState();
    expect(engineState.playerHP).toBe(99);
    expect(engineState.inventory[0]?.id).toBe(OVERLOAD_4); // Prepot does not consume inventory dose
    expect(engineState.stats.attack.current).toBe(120);
    expect(engineState.stats.magic.current).toBe(120);
    expect(engineState.overloadTicksRemaining).toBeGreaterThan(480);
  });
});
