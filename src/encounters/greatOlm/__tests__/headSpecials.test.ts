import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '../../../core/events/types';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import type { WorldState } from '../../../core/WorldState';
import { OLM_HEAD_ACTOR_ID, OLM_SPOTANIMS } from '../../../npcs/olm/constants';
import { OLM_TARGETED_CRYSTALS_CAST_EVENT, type OlmElement, type OlmPhase } from '../constants';
import type { GreatOlmEncounter } from '../GreatOlmEncounter';
import { createOlmTestEngine, projectilesOf } from './olmTestHelpers';

/**
 * The elemental phase attacks, with their own cooldown in head attacks and how to see a cast. Each
 * element's attacks are added here; every pair of elemental attacks is also at least the shared 3
 * head attacks apart.
 */
const ELEMENTAL_ATTACKS: readonly {
  readonly name: string;
  readonly element: OlmElement;
  readonly cooldownAttacks: number;
  readonly castIn: (events: readonly GameEvent[]) => boolean;
}[] = [
  {
    name: 'Acid Spray',
    element: 'acid',
    cooldownAttacks: 6,
    castIn: (events) => projectilesOf(events, OLM_SPOTANIMS.acidSpit).some((spit) => spit.target.kind === 'tile'),
  },
  {
    name: 'Acid Drip',
    element: 'acid',
    cooldownAttacks: 10,
    castIn: (events) => projectilesOf(events, OLM_SPOTANIMS.acidSpit).some((spit) => spit.target.kind === 'actor'),
  },
  {
    name: 'Flame Wall',
    element: 'flame',
    cooldownAttacks: 10,
    castIn: (events) => projectilesOf(events, OLM_SPOTANIMS.fireWallTravel1).length > 0,
  },
  {
    name: 'Deep Burn',
    element: 'flame',
    cooldownAttacks: 10,
    castIn: (events) => projectilesOf(events, OLM_SPOTANIMS.burnProjectile).length > 0,
  },
  {
    name: 'Crystal Bomb',
    element: 'crystal',
    cooldownAttacks: 6,
    // The head's lob is delayed, unlike an ambient falling crystal's drop (the same spotanim).
    castIn: (events) =>
      projectilesOf(events, OLM_SPOTANIMS.crystalBombProjectile).some((lob) => lob.startDelayCycles > 0),
  },
  {
    name: 'Targeted Falling Crystals',
    element: 'crystal',
    cooldownAttacks: 10,
    // The cast launches nothing from the mouth; its drops (`1352`) follow from cast + 2.
    castIn: (events) => events.some((event) => event.type === OLM_TARGETED_CRYSTALS_CAST_EVENT),
  },
];
const SHARED_COOLDOWN_ATTACKS = 3;
const LIFE_SIPHON_COOLDOWN_ATTACKS = 10;
const OPENING_LOCKOUT_ATTACKS = 3;
/** A player standing in view is attacked every 8 ticks, so these gaps are 8 ticks an attack. */
const TICKS_PER_ATTACK = 8;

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
  /** Head attack indices of each elemental attack's casts, by name. */
  readonly casts: Map<string, number[]>;
  /** Ticks of each elemental attack's casts, by name. */
  readonly castTicks: Map<string, number[]>;
  /** Head attack indices of any elemental attack. */
  readonly elementals: number[];
  readonly lifeSiphons: number[];
  /** Head attacks logged. */
  readonly attacks: number;
  /** The index among the head's attacks of the first elemental attack, or -1. */
  readonly firstElementalAttack: number;
}

function logHeadAttacks(engine: SimulationEngine, ticks: number): HeadAttackLog {
  const casts = new Map<string, number[]>(ELEMENTAL_ATTACKS.map((attack) => [attack.name, []]));
  const castTicks = new Map<string, number[]>(ELEMENTAL_ATTACKS.map((attack) => [attack.name, []]));
  const elementals: number[] = [];
  const lifeSiphons: number[] = [];
  let attacks = 0;
  let firstElementalAttack = -1;
  for (let t = 0; t < ticks; t++) {
    engine.advanceTick([...STAND]);
    const events = engine.getLastTickEvents();
    const cast = ELEMENTAL_ATTACKS.filter((attack) => attack.castIn(events));
    for (const attack of cast) {
      casts.get(attack.name)!.push(attacks);
      castTicks.get(attack.name)!.push(engine.currentTick);
    }
    if (cast.length > 0) {
      elementals.push(attacks);
      if (firstElementalAttack < 0) firstElementalAttack = attacks;
    }
    if (projectilesOf(events, OLM_SPOTANIMS.healSpit).length > 0) lifeSiphons.push(attacks);
    if (isHeadAttack(events)) attacks++;
  }
  return { casts, castTicks, elementals, lifeSiphons, attacks, firstElementalAttack };
}

const gaps = (values: readonly number[]) => values.slice(1).map((value, i) => value - values[i]);
const minGap = (values: readonly number[]) => Math.min(...gaps(values));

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
    )('keeps $name at least $cooldownAttacks head attacks from its last cast', ({ name, cooldownAttacks }) => {
      const casts = logs.flatMap((log) => gaps(log.casts.get(name)!));
      expect(casts.length).toBeGreaterThan(5);
      expect(Math.min(...casts)).toBe(cooldownAttacks);
      const ticks = logs.flatMap((log) => gaps(log.castTicks.get(name)!));
      expect(Math.min(...ticks)).toBe(cooldownAttacks * TICKS_PER_ATTACK);
    });

    it('keeps any two elemental attacks the shared cooldown apart', () => {
      expect(Math.min(...logs.map((log) => minGap(log.elementals)))).toBe(SHARED_COOLDOWN_ATTACKS);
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
          const next = elementals.find((attack) => attack > siphon);
          if (next !== undefined) afterSiphon.push(next - siphon);
          const last = elementals.filter((attack) => attack < siphon).at(-1);
          if (last !== undefined) beforeSiphon.push(siphon - last);
        }
      }
      expect(afterSiphon.length).toBeGreaterThan(20);
      expect(Math.min(...afterSiphon)).toBe(SHARED_COOLDOWN_ATTACKS);
      expect(Math.min(...beforeSiphon)).toBe(1);
    });

    it('keeps Life Siphons its own 10 head attacks apart', () => {
      expect(Math.min(...logs.map((log) => minGap(log.lifeSiphons)))).toBe(LIFE_SIPHON_COOLDOWN_ATTACKS);
    });

    it('fires Life Siphon about as often as live Head Phases (4.9 per 100 head attacks)', () => {
      const siphons = logs.reduce((sum, log) => sum + log.lifeSiphons.length, 0);
      const attacks = logs.reduce((sum, log) => sum + log.attacks, 0);
      expect((100 * siphons) / attacks).toBeGreaterThan(3.5);
      expect((100 * siphons) / attacks).toBeLessThan(6.5);
    });
  });

  describe('with Specials & Elements off', () => {
    it('still rolls and picks the elemental attack, starting its cooldowns, and fires a standard auto instead', () => {
      // Style roll, special roll (< 1/3), pick (the first candidate, Acid Drip), then a would-be sphere roll.
      const rolls = [0.5, 0.05, 0, 0.01];
      expect(headAttack({ specials: true }, rolls)).toEqual({
        fired: ['fireAcidDrip'],
        draws: 3,
        shared: 3,
        drip: 10,
        siphon: 0,
      });
      expect(headAttack({ specials: false }, rolls)).toEqual({
        fired: ['fireStandardAutoAttack'],
        draws: 3,
        shared: 3,
        drip: 10,
        siphon: 0,
      });
    });

    it('starts no cooldown with a Flame Wall picked on a Flame Skip row, the head attacking with nothing', () => {
      // Style roll, special roll, pick (the first flame candidate, Flame Wall). Row 35 leaves no room.
      const rolls = [0.5, 0.05, 0, 0.01];
      expect(headAttack({ specials: true, element: 'flame' }, rolls)).toMatchObject({
        fired: ['fireFlameWall'],
        shared: 3,
        flameWall: 10,
      });
      expect(headAttack({ specials: true, element: 'flame', playerPos: [33, 35] }, rolls)).toMatchObject({
        fired: [],
        draws: 3,
        shared: 0,
        flameWall: 0,
      });
      // Off, the auto that stands in for a picked special fires, and still no cooldown starts.
      expect(headAttack({ specials: false, element: 'flame', playerPos: [33, 35] }, rolls)).toMatchObject({
        fired: ['fireStandardAutoAttack'],
        draws: 3,
        shared: 0,
        flameWall: 0,
      });
    });

    it('picks Targeted Falling Crystals with it off, starting its cooldowns, and fires a standard auto instead', () => {
      // Style roll, special roll, pick (the first crystal candidate, Targeted Falling Crystals).
      const rolls = [0.5, 0.05, 0, 0.01];
      expect(headAttack({ specials: true, element: 'crystal' }, rolls)).toMatchObject({
        fired: ['fireTargetedFallingCrystals'],
        shared: 3,
        targetedCrystals: 10,
      });
      expect(headAttack({ specials: false, element: 'crystal' }, rolls)).toEqual({
        fired: ['fireStandardAutoAttack'],
        draws: 3,
        shared: 3,
        drip: 0,
        siphon: 0,
        targetedCrystals: 10,
      });
    });

    it('rolls for a Prayer Sphere only when the special roll fails, as with it on', () => {
      const rolls = [0.5, 0.5, 0.01];
      for (const specials of [true, false]) {
        expect(headAttack({ specials }, rolls)).toMatchObject({ fired: ['firePrayerSphere'], draws: 4, shared: 0 });
      }
    });

    it('still rolls Life Siphon in the Head Phase, starting its cooldowns, and fires a standard auto instead', () => {
      // Style roll, failed special roll, Life Siphon roll (< 1/10).
      const rolls = [0.5, 0.9, 0.05];
      expect(headAttack({ specials: true, phase: 'head' }, rolls)).toEqual({
        fired: ['fireLifeSiphon'],
        draws: 3,
        shared: 3,
        drip: 0,
        siphon: 10,
      });
      expect(headAttack({ specials: false, phase: 'head' }, rolls)).toEqual({
        fired: ['fireStandardAutoAttack'],
        draws: 3,
        shared: 3,
        drip: 0,
        siphon: 10,
      });
    });
  });

  describe('Life Siphon fallback', () => {
    it('rolls 1/10 for Life Siphon when the special roll fails, before the Prayer Sphere roll', () => {
      // Style, failed special roll, failed Life Siphon roll (>= 1/10), sphere roll, sphere style.
      expect(headAttack({ specials: true, phase: 'head' }, [0.5, 0.9, 0.1, 0.01, 0])).toMatchObject({
        fired: ['firePrayerSphere'],
        draws: 5,
        siphon: 0,
      });
    });

    it('rolls Life Siphon with no special roll while no elemental attack is eligible', () => {
      // Style roll, then straight to the Life Siphon roll: the shared cooldown holds every elemental attack.
      expect(
        headAttack({ specials: true, phase: 'head', cooldowns: { sharedElementalCooldownAttacks: 2 } }, [0.5, 0.05]),
      ).toEqual({ fired: ['fireLifeSiphon'], draws: 2, shared: 3, drip: 0, siphon: 10 });
    });

    it('never rolls Life Siphon outside the Head Phase or while it is on its own cooldown', () => {
      // Style, failed special roll, then the sphere roll directly.
      expect(headAttack({ specials: true }, [0.5, 0.9, 0.01, 0])).toMatchObject({
        fired: ['firePrayerSphere'],
        draws: 4,
      });
      expect(
        headAttack({ specials: true, phase: 'head', cooldowns: { lifeSiphonCooldownAttacks: 2 } }, [0.5, 0.9, 0.01, 0]),
      ).toMatchObject({ fired: ['firePrayerSphere'], draws: 4, siphon: 1 });
    });
  });

  describe('cooldowns', () => {
    it('count head attacks, not ticks: ticks without a head attack leave them where they are', () => {
      const engine = createOlmTestEngine(STAND, { olmSpecials: true, olmElement: 'acid', olmAttacks: false }, 1);
      const internals = Reflect.get(engine, 'encounter') as unknown as HeadAttackInternals;
      Object.assign(internals, COOLDOWNS_SET);
      for (let t = 0; t < 120; t++) engine.advanceTick([...STAND]);
      expect(cooldownsOf(internals)).toEqual(COOLDOWNS_SET);
    });

    it('count down once per head attack, whatever it fires', () => {
      const result = headAttack({ specials: true, phase: 'head', cooldowns: COOLDOWNS_SET }, [0.5, 0.99, 0.99]);
      expect(result.fired).toEqual(['fireStandardAutoAttack']);
      expect(cooldownsOf(result.internals)).toEqual({
        sharedElementalCooldownAttacks: 1,
        acidSprayCooldownAttacks: 4,
        acidDripCooldownAttacks: 8,
        flameWallCooldownAttacks: 6,
        deepBurnCooldownAttacks: 3,
        crystalBombCooldownAttacks: 2,
        targetedCrystalsCooldownAttacks: 5,
        lifeSiphonCooldownAttacks: 1,
      });
    });

    it('carry over from Phase 3 into the Head Phase', () => {
      const engine = createOlmTestEngine(STAND, { olmSpecials: true, olmStartPhase: '3' }, 1);
      const internals = Reflect.get(engine, 'encounter') as unknown as HeadAttackInternals;
      Object.assign(internals, COOLDOWNS_SET);
      internals.enterHeadPhase({ tick: engine.currentTick, tickEvents: { emit: () => {} } });
      expect(cooldownsOf(internals)).toEqual(COOLDOWNS_SET);
    });
  });
});

const COOLDOWNS_SET = {
  sharedElementalCooldownAttacks: 2,
  acidSprayCooldownAttacks: 5,
  acidDripCooldownAttacks: 9,
  flameWallCooldownAttacks: 7,
  deepBurnCooldownAttacks: 4,
  crystalBombCooldownAttacks: 3,
  targetedCrystalsCooldownAttacks: 6,
  lifeSiphonCooldownAttacks: 2,
} as const;
type Cooldowns = { -readonly [K in keyof typeof COOLDOWNS_SET]: number };

type HeadAttackInternals = Cooldowns & {
  random: () => number;
  phase: OlmPhase;
  phaseHeadAttackCount: number;
  performHeadAttack: (...args: unknown[]) => void;
  enterHeadPhase: (ctx: unknown) => void;
};

const cooldownsOf = (internals: HeadAttackInternals): Cooldowns => ({
  sharedElementalCooldownAttacks: internals.sharedElementalCooldownAttacks,
  acidSprayCooldownAttacks: internals.acidSprayCooldownAttacks,
  acidDripCooldownAttacks: internals.acidDripCooldownAttacks,
  flameWallCooldownAttacks: internals.flameWallCooldownAttacks,
  deepBurnCooldownAttacks: internals.deepBurnCooldownAttacks,
  crystalBombCooldownAttacks: internals.crystalBombCooldownAttacks,
  targetedCrystalsCooldownAttacks: internals.targetedCrystalsCooldownAttacks,
  lifeSiphonCooldownAttacks: internals.lifeSiphonCooldownAttacks,
});

/**
 * One head attack on scripted rolls: P1 past the opening lockout, or the Head Phase, with every
 * cooldown off unless set, the player on `playerPos`. The fire methods are stubbed to record what
 * fires. A Flame fight's outcome also reports the Flame Wall cooldown, a Crystal fight's the Targeted
 * Falling Crystals one.
 */
function headAttack(
  options: {
    specials: boolean;
    phase?: OlmPhase;
    cooldowns?: Partial<Cooldowns>;
    element?: OlmElement;
    playerPos?: [number, number];
  },
  rolls: readonly number[],
) {
  const { specials, phase = 1, cooldowns = {}, element = 'acid', playerPos = STAND } = options;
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
    'fireLifeSiphon',
    'firePrayerSphere',
    'fireStandardAutoAttack',
  ]) {
    vi.spyOn(encounter as unknown as Record<string, () => void>, method).mockImplementation(() => {
      fired.push(method);
    });
  }
  let draws = 0;
  internals.random = () => rolls[draws++] ?? 0.99;
  internals.phase = phase;
  internals.phaseHeadAttackCount = OPENING_LOCKOUT_ATTACKS;
  Object.assign(internals, cooldowns);
  const world = Reflect.get(engine, 'worldState') as WorldState;
  internals.performHeadAttack(
    world.getNpc(OLM_HEAD_ACTOR_ID),
    world.getPlayer(),
    { playerPos },
    { olmSpecials: specials },
    {},
  );
  const outcome = {
    fired,
    draws,
    shared: internals.sharedElementalCooldownAttacks,
    drip: internals.acidDripCooldownAttacks,
    siphon: internals.lifeSiphonCooldownAttacks,
    ...(element === 'flame' ? { flameWall: internals.flameWallCooldownAttacks } : {}),
    ...(element === 'crystal' ? { targetedCrystals: internals.targetedCrystalsCooldownAttacks } : {}),
  };
  // Kept out of the outcome's own keys so `toEqual` compares the outcome alone.
  return Object.defineProperty(outcome, 'internals', { value: internals }) as typeof outcome & {
    readonly internals: HeadAttackInternals;
  };
}
