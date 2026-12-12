import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '../../../core/events/types';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import type { WorldState } from '../../../core/WorldState';
import { OLM_HEAD_ACTOR_ID, OLM_SPOTANIMS } from '../../../npcs/olm/constants';
import { OLM_TARGETED_CRYSTALS_CAST_EVENT, type OlmElement } from '../constants';
import type { GreatOlmEncounter } from '../GreatOlmEncounter';
import { createOlmTestEngine, projectilesOf } from './olmTestHelpers';

/**
 * The elemental phase attacks, with their own minimum spacing and how to see a cast. Each element's
 * attacks are added here; every pair of elemental attacks is also at least the shared 20 ticks apart.
 */
const ELEMENTAL_ATTACKS: readonly {
  readonly name: string;
  readonly element: OlmElement;
  readonly minGap: number;
  readonly castIn: (events: readonly GameEvent[]) => boolean;
}[] = [
  {
    name: 'Acid Spray',
    element: 'acid',
    minGap: 48,
    castIn: (events) => projectilesOf(events, OLM_SPOTANIMS.acidSpit).some((spit) => spit.target.kind === 'tile'),
  },
  {
    name: 'Acid Drip',
    element: 'acid',
    minGap: 80,
    castIn: (events) => projectilesOf(events, OLM_SPOTANIMS.acidSpit).some((spit) => spit.target.kind === 'actor'),
  },
  {
    name: 'Flame Wall',
    element: 'flame',
    minGap: 80,
    castIn: (events) => projectilesOf(events, OLM_SPOTANIMS.fireWallTravel1).length > 0,
  },
  {
    name: 'Deep Burn',
    element: 'flame',
    minGap: 80,
    castIn: (events) => projectilesOf(events, OLM_SPOTANIMS.burnProjectile).length > 0,
  },
  {
    name: 'Crystal Bomb',
    element: 'crystal',
    minGap: 48,
    // The head's lob is delayed, unlike an ambient falling crystal's drop (the same spotanim).
    castIn: (events) =>
      projectilesOf(events, OLM_SPOTANIMS.crystalBombProjectile).some((lob) => lob.startDelayCycles > 0),
  },
  {
    name: 'Targeted Falling Crystals',
    element: 'crystal',
    minGap: 80,
    // The cast launches nothing from the mouth; its drops (`1352`) follow from cast + 2.
    castIn: (events) => events.some((event) => event.type === OLM_TARGETED_CRYSTALS_CAST_EVENT),
  },
];
const SHARED_ELEMENTAL_GAP = 20;
const OPENING_LOCKOUT_ATTACKS = 3;

/** Every head attack but a Targeted Falling Crystals cast launches one of these from the mouth. */
const HEAD_ATTACK_SPOTANIMS = [
  OLM_SPOTANIMS.magicAuto,
  OLM_SPOTANIMS.rangeAuto,
  OLM_SPOTANIMS.magicSphere,
  OLM_SPOTANIMS.rangeSphere,
  OLM_SPOTANIMS.meleeSphere,
  OLM_SPOTANIMS.acidSpit,
  OLM_SPOTANIMS.healSpit,
  OLM_SPOTANIMS.fireWallTravel1,
  OLM_SPOTANIMS.burnProjectile,
];
const isHeadAttack = (events: readonly GameEvent[]) =>
  HEAD_ATTACK_SPOTANIMS.some((id) => projectilesOf(events, id).length > 0) ||
  ELEMENTAL_ATTACKS.some((attack) => attack.castIn(events));
const STAND: [number, number] = [33, 44];
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

interface HeadAttackLog {
  /** Ticks of each elemental attack's casts, by name. */
  readonly casts: Map<string, number[]>;
  /** Ticks of any elemental attack. */
  readonly elementals: number[];
  readonly lifeSiphons: number[];
  /** The index among the head's attacks of the first elemental attack, or -1. */
  readonly firstElementalAttack: number;
}

function logHeadAttacks(engine: SimulationEngine, ticks: number): HeadAttackLog {
  const casts = new Map<string, number[]>(ELEMENTAL_ATTACKS.map((attack) => [attack.name, []]));
  const elementals: number[] = [];
  const lifeSiphons: number[] = [];
  let attacks = 0;
  let firstElementalAttack = -1;
  for (let t = 0; t < ticks; t++) {
    engine.advanceTick([...STAND]);
    const events = engine.getLastTickEvents();
    const tick = engine.currentTick;
    const cast = ELEMENTAL_ATTACKS.filter((attack) => attack.castIn(events));
    for (const attack of cast) casts.get(attack.name)!.push(tick);
    if (cast.length > 0) {
      elementals.push(tick);
      if (firstElementalAttack < 0) firstElementalAttack = attacks;
    }
    if (projectilesOf(events, OLM_SPOTANIMS.healSpit).length > 0) lifeSiphons.push(tick);
    if (isHeadAttack(events)) attacks++;
  }
  return { casts, elementals, lifeSiphons, firstElementalAttack };
}

const gaps = (ticks: readonly number[]) => ticks.slice(1).map((tick, i) => tick - ticks[i]);
const minGap = (ticks: readonly number[]) => Math.min(...gaps(ticks));

function runs(element: OlmElement, phase: '1' | 'head'): HeadAttackLog[] {
  return SEEDS.map((seed) =>
    logHeadAttacks(
      createOlmTestEngine(STAND, { olmSpecials: true, olmElement: element, olmStartPhase: phase }, seed),
      1200,
    ),
  );
}

describe('Great Olm head specials', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe.each([...new Set(ELEMENTAL_ATTACKS.map((attack) => attack.element))])('in %s phases', (element) => {
    let logs: HeadAttackLog[] = [];
    beforeAll(() => {
      logs = runs(element, '1');
    });

    it.each(
      ELEMENTAL_ATTACKS.filter((attack) => attack.element === element),
    )('keeps $name at least $minGap ticks from its last cast', ({ name, minGap: own }) => {
      const casts = logs.flatMap((log) => gaps(log.casts.get(name)!));
      expect(casts.length).toBeGreaterThan(5);
      expect(Math.min(...casts)).toBe(own);
    });

    it('keeps any two elemental attacks the shared cooldown apart', () => {
      expect(Math.min(...logs.map((log) => minGap(log.elementals)))).toBeGreaterThanOrEqual(SHARED_ELEMENTAL_GAP);
    });

    it('locks elemental attacks out of the first 3 head attacks of the phase', () => {
      const firsts = logs.map((log) => log.firstElementalAttack);
      expect(firsts.every((first) => first >= OPENING_LOCKOUT_ATTACKS)).toBe(true);
      expect(Math.min(...firsts)).toBe(OPENING_LOCKOUT_ATTACKS);
    });
  });

  describe('in the Head Phase', () => {
    let logs: HeadAttackLog[] = [];
    beforeAll(() => {
      logs = runs('acid', 'head');
    });

    it('has no opening lockout', () => {
      expect(
        logs.some((log) => log.firstElementalAttack >= 0 && log.firstElementalAttack < OPENING_LOCKOUT_ATTACKS),
      ).toBe(true);
    });

    it('lets Life Siphon ignore the shared elemental cooldown but start it', () => {
      const afterSiphon: number[] = [];
      const beforeSiphon: number[] = [];
      for (const { elementals, lifeSiphons } of logs) {
        for (const siphon of lifeSiphons) {
          const next = elementals.find((tick) => tick > siphon);
          if (next !== undefined) afterSiphon.push(next - siphon);
          const last = elementals.filter((tick) => tick < siphon).at(-1);
          if (last !== undefined) beforeSiphon.push(siphon - last);
        }
      }
      expect(afterSiphon.length).toBeGreaterThan(20);
      expect(Math.min(...afterSiphon)).toBeGreaterThanOrEqual(SHARED_ELEMENTAL_GAP);
      expect(Math.min(...beforeSiphon)).toBeLessThan(SHARED_ELEMENTAL_GAP);
    });
  });

  describe('with Specials & Elements off', () => {
    type HeadAttackInternals = {
      random: () => number;
      phaseHeadAttackCount: number;
      phaseSpecialCooldown: number;
      acidDripCooldown: number;
      flameWallCooldown: number;
      targetedCrystalsCooldown: number;
      prayerSphereCooldown: number;
      performHeadAttack: (...args: unknown[]) => void;
    };

    /** One P1 head attack past the opening lockout, with every cooldown off, on scripted rolls. */
    function headAttack(
      specials: boolean,
      rolls: readonly number[],
      element: OlmElement = 'acid',
      playerPos: [number, number] = STAND,
    ) {
      const engine = createOlmTestEngine(STAND, { olmSpecials: specials, olmElement: element }, 1);
      const encounter = Reflect.get(engine, 'encounter') as GreatOlmEncounter;
      const internals = encounter as unknown as HeadAttackInternals;
      const fired: string[] = [];
      for (const method of [
        'fireAcidDrip',
        'fireAcidSpray',
        'fireFlameWall',
        'fireDeepBurn',
        'fireTargetedFallingCrystals',
        'startCrystalBombs',
        'firePrayerSphere',
        'fireStandardAutoAttack',
      ]) {
        vi.spyOn(encounter as unknown as Record<string, () => void>, method).mockImplementation(() => {
          fired.push(method);
        });
      }
      let draws = 0;
      internals.random = () => rolls[draws++] ?? 0.99;
      internals.phaseHeadAttackCount = OPENING_LOCKOUT_ATTACKS;
      const world = Reflect.get(engine, 'worldState') as WorldState;
      internals.performHeadAttack(
        world.getNpc(OLM_HEAD_ACTOR_ID),
        world.getPlayer(),
        { playerPos },
        { olmSpecials: specials },
        {},
      );
      return {
        fired,
        draws,
        shared: internals.phaseSpecialCooldown,
        drip: internals.acidDripCooldown,
        ...(element === 'flame' ? { flameWall: internals.flameWallCooldown } : {}),
        ...(element === 'crystal' ? { targetedCrystals: internals.targetedCrystalsCooldown } : {}),
      };
    }

    it('still rolls and picks the elemental attack, starting its cooldowns, and fires a standard auto instead', () => {
      // Style roll, special roll (< 1/3), pick (the first candidate, Acid Drip), then a would-be sphere roll.
      const rolls = [0.5, 0.05, 0, 0.01];
      expect(headAttack(true, rolls)).toEqual({ fired: ['fireAcidDrip'], draws: 3, shared: 20, drip: 80 });
      expect(headAttack(false, rolls)).toEqual({ fired: ['fireStandardAutoAttack'], draws: 3, shared: 20, drip: 80 });
    });

    it('starts no cooldown with a Flame Wall picked on a Flame Skip row, the head attacking with nothing', () => {
      // Style roll, special roll, pick (the first flame candidate, Flame Wall). Row 35 leaves no room.
      const rolls = [0.5, 0.05, 0, 0.01];
      expect(headAttack(true, rolls, 'flame')).toMatchObject({ fired: ['fireFlameWall'], shared: 20, flameWall: 80 });
      expect(headAttack(true, rolls, 'flame', [33, 35])).toMatchObject({
        fired: [],
        draws: 3,
        shared: 0,
        flameWall: 0,
      });
      // Off, the auto that stands in for a picked special fires, and still no cooldown starts.
      expect(headAttack(false, rolls, 'flame', [33, 35])).toMatchObject({
        fired: ['fireStandardAutoAttack'],
        draws: 3,
        shared: 0,
        flameWall: 0,
      });
    });

    it('picks Targeted Falling Crystals with it off, starting its cooldowns, and fires a standard auto instead', () => {
      // Style roll, special roll, pick (the first crystal candidate, Targeted Falling Crystals).
      const rolls = [0.5, 0.05, 0, 0.01];
      expect(headAttack(true, rolls, 'crystal')).toMatchObject({
        fired: ['fireTargetedFallingCrystals'],
        shared: 20,
        targetedCrystals: 80,
      });
      expect(headAttack(false, rolls, 'crystal')).toEqual({
        fired: ['fireStandardAutoAttack'],
        draws: 3,
        shared: 20,
        drip: 0,
        targetedCrystals: 80,
      });
    });

    it('rolls for a Prayer Sphere only when the special roll fails, as with it on', () => {
      const rolls = [0.5, 0.5, 0.01];
      for (const specials of [true, false]) {
        expect(headAttack(specials, rolls)).toMatchObject({ fired: ['firePrayerSphere'], draws: 4, shared: 0 });
      }
    });
  });
});
