import { describe, expect, it } from 'vitest';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import { CHAT_HIGHLIGHT_COLORS } from '../../../core/events/gameMessages';
import type { GameEvent } from '../../../core/events/types';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { createOlmLeftClawActor, OLM_CLENCHED_CLAW_ATTACK_MESSAGE } from '../../../npcs/olm/actors';
import {
  OLM_FIRE_WALL_ACTOR_PREFIX,
  OLM_HEAD_ACTIVE_LOC_ID,
  OLM_HEAD_ACTOR_ID,
  OLM_HEAD_EMPTY_LOC_ID,
  OLM_LEFT_CLAW_ACTIVE_LOC_ID,
  OLM_LEFT_CLAW_ACTOR_ID,
  OLM_LEFT_CLAW_EMPTY_LOC_ID,
  OLM_RIGHT_CLAW_ACTIVE_LOC_ID,
  OLM_RIGHT_CLAW_ACTOR_ID,
  OLM_RIGHT_CLAW_EMPTY_LOC_ID,
  OLM_SEQS,
  OLM_SPOTANIMS,
} from '../../../npcs/olm/constants';
import { type Coordinate, type MechanicsConfig, PrayerType } from '../../../types/simulation';
import {
  OLM_CYCLE_STEP,
  OLM_NPC_SPAWNS,
  OLM_PHASE_ANIM_EVENT,
  OLM_WALL_LOC_PLACEMENTS,
  type OlmSide,
} from '../constants';
import { GreatOlmEncounter } from '../GreatOlmEncounter';
import { OlmSceneObjectController } from '../OlmSceneObjectController';
import { createOlmTestEngine, createOlmTestObjTypeLoader, olmState } from './olmTestHelpers';

function makeEngine(mechanics: Partial<MechanicsConfig> = {}, startPos: Coordinate = [37, 41], seed = 4242) {
  return createOlmTestEngine(
    startPos,
    {
      infiniteHealth: true,
      infiniteStamina: true,
      olmAttacks: false,
      olmSpecials: true,
      olmSide: 'east',
      olmStartPhase: '1',
      ...mechanics,
    },
    seed,
  );
}

type ChatLine = { text: string; color?: string };

function messagesOf(events: readonly GameEvent[]): ChatLine[] {
  return events.flatMap((ev) =>
    ev.type === 'game_message'
      ? (ev as { readonly segments: readonly ChatLine[] }).segments.map(({ text, color }) =>
          color === undefined ? { text } : { text, color },
        )
      : [],
  );
}

const hasGameMessage = (engine: ReturnType<typeof makeEngine>, needle: string): boolean =>
  messagesOf(engine.getLastTickEvents()).some((m) => m.text.includes(needle));

const LANCE_GEAR = { weapon: 22978, shield: 12954, amulet: 29804, body: 30779, legs: 30781, hands: 22981 };

describe('Great Olm combat rules, specials, and phase progression', () => {
  it('lets the head be hit outside the head phase (healed back next tick) and scales wrong-style damage by 1/3 on claws', () => {
    const encounter = new GreatOlmEncounter(1);
    const rules = encounter.getEngineRules();
    const fakeCtx = { tick: 0 } as never;

    const headNpc = encounter.createNpcs().find((n) => n.id === OLM_HEAD_ACTOR_ID);
    const leftNpc = encounter.createNpcs().find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID);
    const rightNpc = encounter.createNpcs().find((n) => n.id === OLM_RIGHT_CLAW_ACTOR_ID);
    if (!headNpc || !leftNpc || !rightNpc || !rules.resolveTargetHitDamage) {
      throw new Error('Missing Olm NPCs or damage hook');
    }

    // Head in P1: the hit lands (ranged in full, other styles 1/3) and is healed back on the next tick.
    expect(
      rules.resolveTargetHitDamage(
        { target: headNpc, style: 'range', attackKind: 'range_arrow', damage: 60, accurate: true },
        fakeCtx,
      ),
    ).toEqual({ kind: 'damage', damage: 60, blockStatDrains: true });
    expect(
      rules.resolveTargetHitDamage(
        { target: headNpc, style: 'magic', attackKind: 'magic_shadow', damage: 60, accurate: true },
        fakeCtx,
      ),
    ).toEqual({ kind: 'damage', damage: 20, blockStatDrains: true });

    // Left Claw: full melee, 1/3 magic/ranged.
    expect(
      rules.resolveTargetHitDamage(
        { target: leftNpc, style: 'melee', attackKind: 'melee_stab', damage: 45, accurate: true },
        fakeCtx,
      ),
    ).toEqual({ kind: 'damage', damage: 45 });
    expect(
      rules.resolveTargetHitDamage(
        { target: leftNpc, style: 'magic', attackKind: 'magic_shadow', damage: 45, accurate: true },
        fakeCtx,
      ),
    ).toEqual({ kind: 'damage', damage: 15 });

    // Right Claw: full magic, 1/3 melee/ranged.
    expect(
      rules.resolveTargetHitDamage(
        { target: rightNpc, style: 'magic', attackKind: 'magic_shadow', damage: 45, accurate: true },
        fakeCtx,
      ),
    ).toEqual({ kind: 'damage', damage: 45, blockStatDrains: true });
    expect(
      rules.resolveTargetHitDamage(
        { target: rightNpc, style: 'melee', attackKind: 'melee_slash', damage: 45, accurate: true },
        fakeCtx,
      ),
    ).toEqual({ kind: 'damage', damage: 15, blockStatDrains: true });
  });

  it('clenches the Left Claw on the next NULL step after >= 30 melee damage in 8 ticks and refuses attacks until it opens', () => {
    const engine = makeEngine({ olmAttacks: false, olmStartPhase: '1' }, [37, 41], 7);
    engine.setEquipment({ weapon: 22978 }); // Dragon hunter lance
    engine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);

    let clenchedAtTick = -1;
    const messages: { text: string; color?: string }[] = [];
    const clawHitTicks: number[] = [];
    for (let tick = 1; tick <= 80; tick++) {
      engine.advanceTick([37, 41]);
      messages.push(...messagesOf(engine.getLastTickEvents()));
      for (const ev of engine.getLastTickEvents()) {
        if (ev.type === 'hit_applied' && ev.targetId === OLM_LEFT_CLAW_ACTOR_ID) clawHitTicks.push(ev.tick);
      }
      if (olmState(engine).leftClaw.state === 'clenched') {
        clenchedAtTick = tick;
        break;
      }
    }
    expect(clenchedAtTick).toBeGreaterThan(0);
    // Olm acts every 4 ticks from tick 7 in P1 (A=7, N=11, A=15, N=19...): NULL steps fall on (t - 7) % 8 === 4.
    // "Olm Attacks" off holds the head still but keeps the cycle and the clench check running.
    expect((clenchedAtTick - 7) % 8).toBe(4);
    // The threshold hit came earlier: the clench waits for the NULL step after it.
    expect(clawHitTicks.some((t) => t < clenchedAtTick && t >= clenchedAtTick - 8)).toBe(true);
    expect(olmState(engine).leftClaw.clenchTicks).toBe(44);
    expect(messagesOf(engine.getLastTickEvents())).toContainEqual({
      text: "The Great Olm's left claw clenches to protect itself temporarily.",
    });
    // The attack under way stops on the clench tick with the refusal line.
    expect(messagesOf(engine.getLastTickEvents())).toContainEqual({ text: OLM_CLENCHED_CLAW_ATTACK_MESSAGE });
    expect(engine.getAttackTarget()).toBeNull();

    // A new attack (an Elder maul spec) is refused outright: no swing, roll, hit, damage or drain.
    const clawBefore = engine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID);
    engine.setEquipment({ weapon: 21003 }); // Elder maul
    engine.queueSpecialAttackToggle();
    const refused: GameEvent[] = [];
    for (let i = 0; i < 8; i++) {
      engine.applyAction({ type: 'attackTarget', targetId: OLM_LEFT_CLAW_ACTOR_ID });
      engine.advanceTick([37, 41]);
      refused.push(...engine.getLastTickEvents());
    }
    expect(refused.some((ev) => ev.type === 'attack_started' && ev.sourceId === 'player')).toBe(false);
    expect(refused.some((ev) => ev.type === 'hit_applied' && ev.targetId === OLM_LEFT_CLAW_ACTOR_ID)).toBe(false);
    expect(messagesOf(refused).filter((m) => m.text === OLM_CLENCHED_CLAW_ATTACK_MESSAGE)).toHaveLength(8);
    expect(engine.getAttackTarget()).toBeNull();
    expect(engine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID)?.hp).toBe(clawBefore?.hp);

    // Once it opens (44 ticks after the clench) the claw can be attacked again.
    while (engine.getState().currentTick < clenchedAtTick + 44) engine.advanceTick([37, 41]);
    expect(olmState(engine).leftClaw.state).toBe('active');
    engine.setEquipment({ weapon: 22978 });
    engine.applyAction({ type: 'attackTarget', targetId: OLM_LEFT_CLAW_ACTOR_ID });
    const reopened: GameEvent[] = [];
    for (let i = 0; i < 4; i++) {
      engine.advanceTick([37, 41]);
      reopened.push(...engine.getLastTickEvents());
    }
    expect(
      reopened.some(
        (ev) => ev.type === 'attack_started' && ev.sourceId === 'player' && ev.targetId === OLM_LEFT_CLAW_ACTOR_ID,
      ),
    ).toBe(true);
    expect(messagesOf(reopened).some((m) => m.text === OLM_CLENCHED_CLAW_ATTACK_MESSAGE)).toBe(false);
  });

  it('resolves Crystal Burst (shove + damage), Lightning (freeze + prayer disable), and Teleport Portal', () => {
    // 1) Crystal Burst: 4 ticks later erupts on player tile, deals 20-30 typeless and shoves off tile.
    const burstEngine = makeEngine({}, [33, 44], 11);
    burstEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-crystal-burst' });
    expect(olmState(burstEngine).crystalBursts).toHaveLength(1);
    for (let i = 0; i < 4; i++) burstEngine.advanceTick([33, 44]);
    expect(burstEngine.getState().damageHistory.some((h) => h.source === 'OlmCrystalBurst')).toBe(true);
    expect(burstEngine.getState().playerPosition).not.toEqual([33, 44]);

    // 2) Lightning: freezes movement for 5 ticks and disables protection prayers for 5 ticks,
    //    while keeping in-range attacks and re-enabling prayers + movement cleanly on unlock.
    const lightEngine = makeEngine({}, [37, 41], 12);
    lightEngine.setEquipment({ weapon: 22978 });
    lightEngine.queueProtectionPrayer(PrayerType.ProtectMagic);
    lightEngine.advanceTick([37, 41]);
    expect(lightEngine.getState().activePrayer).toBe(PrayerType.ProtectMagic);

    lightEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-lightning' });
    const bolts = olmState(lightEngine).lightningBolts;
    expect(bolts.length).toBeGreaterThan(0);

    const targetBolt = bolts[0];
    const interceptY = Math.max(38, Math.min(50, targetBolt.y + targetBolt.dy * 3));
    let electrocuted = false;
    for (let i = 0; i < 15; i++) {
      lightEngine.advanceTick([targetBolt.x, interceptY]);
      if (lightEngine.getState().damageHistory.some((h) => h.source === 'OlmLightning')) {
        electrocuted = true;
        break;
      }
    }
    expect(electrocuted).toBe(true);
    expect(lightEngine.getState().activePrayer).toBeNull();
    expect(olmState(lightEngine).playerFrozenTicks).toBe(5);
    const frozenPos = [...lightEngine.getState().playerPosition] as Coordinate;
    const walkAway: Coordinate = [frozenPos[0] === 30 ? 35 : 30, frozenPos[1]];
    for (let i = 0; i < 5; i++) {
      // Protection prayer stays locked out through T+4 (5 ticks inclusive of hit tick T) and re-enables at T+5.
      lightEngine.queueProtectionPrayer(PrayerType.ProtectMagic);
      lightEngine.advanceTick(walkAway);
      expect(lightEngine.didLastTickDiscardWalkTarget()).toBe(true);
      expect(lightEngine.getState().playerPosition).toEqual(frozenPos);
      expect(lightEngine.getState().activePrayer).toBe(i < 4 ? null : PrayerType.ProtectMagic);
    }
    expect(olmState(lightEngine).playerFrozenTicks).toBe(0);
    // Unlock tick (T+6): movement works again and protection prayer stays active.
    lightEngine.advanceTick(walkAway);
    expect(lightEngine.didLastTickDiscardWalkTarget()).toBe(false);
    expect(lightEngine.getState().playerPosition).not.toEqual(frozenPos);
    expect(lightEngine.getState().activePrayer).toBe(PrayerType.ProtectMagic);

    // 3) Teleport Portal: standing away from portal after 8 ticks teleports player and deals distance-scaled damage.
    const portalEngine = makeEngine({}, [30, 44], 13);
    portalEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-portal' });
    const portal = olmState(portalEngine).portals[0];
    expect(portal).toBeDefined();
    for (let i = 0; i < 8; i++) portalEngine.advanceTick([30, 44]);
    expect(portalEngine.getState().playerPosition).toEqual([portal.x, portal.y]);
    expect(portalEngine.getState().damageHistory.some((h) => h.source === 'OlmPortal')).toBe(true);
  });

  it('absorbs Left Claw hits as healing through real P3 Auto-Heal specials without overhealing past maxHp', () => {
    // Drive P3 into the 4th SPECIAL slot (Left Claw Auto-Heal, seq 7367 with Mage Hand dead).
    const p3HealEngine = makeEngine(
      { olmStartPhase: '3', olmAttacks: true, olmSpecials: true, olmMageHandDead: true },
      [37, 41],
      14,
    );
    p3HealEngine.setEquipment({
      weapon: 22978,
      shield: 12954,
      amulet: 29804,
      body: 30779,
      legs: 30781,
      hands: 22981,
    });
    // Damage Left Claw before Auto-Heal arrives so a real heal can be observed.
    p3HealEngine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);
    let enteredAutoHeal = false;
    for (let t = 1; t <= 80; t++) {
      p3HealEngine.advanceTick([37, 41]);
      if (olmState(p3HealEngine).leftClaw.autoHealTicks > 0) {
        enteredAutoHeal = true;
        break;
      }
      // Stop damaging once HP is well below maxHp so the claw does not die before Auto-Heal.
      const clawHp = p3HealEngine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID)?.hp ?? 600;
      if (clawHp <= 450) {
        p3HealEngine.setAttackTarget(null);
      }
    }
    expect(enteredAutoHeal).toBe(true);
    const hpAtAutoHealStart = p3HealEngine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID)?.hp ?? 0;
    expect(hpAtAutoHealStart).toBeLessThan(600);

    // Attack during Auto-Heal: Left Claw heals instead of taking damage and stays <= maxHp (600).
    p3HealEngine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);
    let sawHealSplat = false;
    for (let i = 0; i < 12; i++) {
      p3HealEngine.advanceTick([37, 41]);
      if (
        p3HealEngine
          .getLastTickEvents()
          .some(
            (ev) =>
              ev.type === 'hitsplat_spawned' && ev.targetId === OLM_LEFT_CLAW_ACTOR_ID && ev.hitsplatType === 'heal',
          )
      ) {
        sawHealSplat = true;
      }
      const curHp = p3HealEngine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID)?.hp ?? 0;
      expect(curHp).toBeLessThanOrEqual(600);
    }
    const hpAfterAutoHeal = p3HealEngine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID)?.hp ?? 0;
    expect(sawHealSplat).toBe(true);
    expect(hpAfterAutoHeal).toBeGreaterThan(hpAtAutoHealStart);
  });

  it('checks and resets fixed 8-tick melee buckets on NULL / SPECIAL steps without clenching across boundaries or on the hit tick', () => {
    const encounter = new GreatOlmEncounter(5);
    const engine = new SimulationEngine({
      encounter,
      startPos: [33, 44],
      objTypeLoader: createOlmTestObjTypeLoader(),
      mechanics: { infiniteHealth: true, olmAttacks: false, olmSide: 'east', olmStartPhase: '1' },
      combatSeed: 5,
    });
    // Called between ticks with the tick the hit lands on (hits on a claw land on its own turn,
    // before Olm acts in the same NPC band).
    const meleeHit = (tick: number, damage: number) =>
      encounter.onPlayerAttackResolved(
        {
          tick,
          sourceId: 'player',
          targetId: OLM_LEFT_CLAW_ACTOR_ID,
          attackType: 'melee',
          baseDamage: damage,
          effectiveDamage: damage,
          hpBefore: 600,
          hpAfter: 600 - damage,
        },
        {} as never,
      );
    const advanceTo = (tick: number) => {
      while (engine.getState().currentTick < tick) engine.advanceTick([33, 44]);
    };

    // 25 at tick 8: below 30, so the tick-11 NULL_1 step does not clench and resets the bucket.
    advanceTo(8);
    meleeHit(8, 25);
    advanceTo(11);
    expect(olmState(engine).cycleStep).toBe(OLM_CYCLE_STEP.AUTO_2); // tick 11 ran NULL_1
    expect(olmState(engine).leftClaw.state).toBe('active');

    // 25 more at tick 12 is within 4 rolling ticks of tick 8 (50 total), but straddles tick-11 NULL_1:
    // the fixed [11..18] bucket only has 25 < 30, so tick-19 NULL_2 must NOT clench.
    meleeHit(12, 25);
    advanceTo(19);
    expect(olmState(engine).cycleStep).toBe(OLM_CYCLE_STEP.AUTO_1); // tick 19 ran NULL_2
    expect(olmState(engine).leftClaw.state).toBe('active');

    // Two hits summing to 30 inside the SAME fixed [19..26] bucket: nothing on hit ticks or tick-23
    // AUTO_1, then tick-27 NULL_1 clenches.
    advanceTo(20);
    meleeHit(20, 15);
    advanceTo(24);
    meleeHit(24, 15);
    expect(olmState(engine).leftClaw.state).toBe('active');
    advanceTo(26);
    expect(olmState(engine).leftClaw.state).toBe('active');
    advanceTo(27);
    expect(olmState(engine).leftClaw.state).toBe('clenched');
    expect(olmState(engine).leftClaw.seqId).toBe(OLM_SEQS.leftClaw.clench);

    // 44 ticks later it opens again, silently.
    advanceTo(70);
    expect(olmState(engine).leftClaw.state).toBe('clenched');
    engine.advanceTick([33, 44]);
    expect(olmState(engine).leftClaw.state).toBe('active');
    expect(olmState(engine).leftClaw.seqId).toBe(OLM_SEQS.leftClaw.unclench);
    expect(messagesOf(engine.getLastTickEvents()).some((m) => m.text.includes('unclenches'))).toBe(false);

    // A threshold hit landing on a NULL step's own tick belongs to the following 8-tick bucket.
    advanceTo(74);
    meleeHit(75, 30);
    advanceTo(75);
    expect(olmState(engine).leftClaw.state).toBe('active');
    advanceTo(82);
    expect(olmState(engine).leftClaw.state).toBe('active');
    advanceTo(83);
    expect(olmState(engine).leftClaw.state).toBe('clenched');

    // With the Mage Hand dead nothing clenches, whatever the damage.
    const soloMelee = new GreatOlmEncounter(5);
    const soloEngine = new SimulationEngine({
      encounter: soloMelee,
      startPos: [33, 44],
      objTypeLoader: createOlmTestObjTypeLoader(),
      mechanics: {
        infiniteHealth: true,
        olmAttacks: false,
        olmSide: 'east',
        olmStartPhase: '1',
        olmMageHandDead: true,
      },
      combatSeed: 5,
    });
    for (let t = 1; t <= 5; t++) soloEngine.advanceTick([33, 44]);
    soloMelee.onPlayerAttackResolved(
      {
        tick: 5,
        sourceId: 'player',
        targetId: OLM_LEFT_CLAW_ACTOR_ID,
        attackType: 'melee',
        baseDamage: 100,
        effectiveDamage: 100,
        hpBefore: 600,
        hpAfter: 500,
      },
      {} as never,
    );
    for (let t = 6; t <= 8; t++) soloEngine.advanceTick([33, 44]);
    expect(olmState(soloEngine).leftClaw.state).toBe('active');
  });

  it('saps a protection prayer at sphere launch (halving points), leaves other prayers on, and blocks a matched impact', () => {
    const engine = makeEngine({ infiniteHealth: false }, [33, 44], 21);
    engine.queueProtectionPrayer(PrayerType.ProtectMagic);
    engine.applyAction({ type: 'offensivePrayer', prayer: PrayerType.Augury });
    engine.advanceTick([33, 44]);
    expect(engine.getState().activePrayer).toBe(PrayerType.ProtectMagic);
    const pointsBefore = engine.getState().prayerState.points;
    const statBefore = engine.getState().stats.prayer.current;

    engine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'magic' });
    engine.advanceTick([33, 44]); // launch, tick 2
    const launchTick = engine.getState().currentTick;
    const launched = engine.getState();
    expect(launched.activePrayer).toBeNull();
    expect(launched.boostPrayers).toContain(PrayerType.Augury);
    // Halved at launch; this tick's ordinary drain may take one more point.
    expect(launched.prayerState.points).toBeLessThanOrEqual(Math.floor(pointsBefore / 2));
    expect(launched.prayerState.points).toBeGreaterThanOrEqual(Math.floor(pointsBefore / 2) - 1);
    expect(launched.stats.prayer.current).toBeLessThanOrEqual(Math.floor(statBefore / 2));
    expect(messagesOf(engine.getLastTickEvents())).toContainEqual({
      text: 'The Great Olm fires a sphere of magical power your way. Your prayers have been sapped.',
      color: CHAT_HIGHLIGHT_COLORS.blue,
    });
    const sphereProjectile = engine
      .getLastTickEvents()
      .filter(isEncounterVisualEvent)
      .flatMap((ev) => ev.projectiles)
      .find((p) => p.spotAnimId === OLM_SPOTANIMS.magicSphere);
    // Launched from the mouth tile (East, facing MIDDLE: [38, 44]), 180 cycles of flight.
    expect(sphereProjectile).toMatchObject({ sourcePosition: [38.5, 44.5], endDelayCycles: 180 });

    // Pray Magic again before the impact: no damage, and no second halving at impact.
    engine.queueProtectionPrayer(PrayerType.ProtectMagic);
    while (engine.getState().currentTick < launchTick + 5) engine.advanceTick([33, 44]);
    const pointsBeforeImpact = engine.getState().prayerState.points;
    engine.advanceTick([33, 44]); // impact
    expect(
      engine
        .getLastTickEvents()
        .filter(isEncounterVisualEvent)
        .some((ev) => ev.graphics.some((g) => g.spotAnimId === OLM_SPOTANIMS.magicSphereHit)),
    ).toBe(true);
    engine.advanceTick([33, 44]);
    expect(engine.getState().prayerState.points).toBeGreaterThanOrEqual(pointsBeforeImpact - 1);
    expect(engine.getState().damageHistory.some((h) => h.source === 'OlmPrayerSphere')).toBe(false);
  });

  it('launches a sphere without touching prayer when no protection prayer is on, and depletes prayer when halving reaches 0', () => {
    const unprayed = makeEngine({ infiniteHealth: false }, [33, 44], 22);
    unprayed.applyAction({ type: 'offensivePrayer', prayer: PrayerType.Augury });
    unprayed.advanceTick([33, 44]);
    const points = unprayed.getState().prayerState.points;
    unprayed.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'range' });
    unprayed.advanceTick([33, 44]);
    expect(unprayed.getState().prayerState.points).toBeGreaterThanOrEqual(points - 1);
    expect(unprayed.getState().boostPrayers).toContain(PrayerType.Augury);
    expect(messagesOf(unprayed.getLastTickEvents())).toContainEqual({
      text: 'The Great Olm fires a sphere of accuracy and dexterity your way.',
      color: CHAT_HIGHLIGHT_COLORS.green,
    });

    // Infinite Prayer keeps the points but the protection prayer still drops.
    const infinite = makeEngine({ infiniteHealth: false, infinitePrayer: true }, [33, 44], 23);
    infinite.queueProtectionPrayer(PrayerType.ProtectMelee);
    infinite.advanceTick([33, 44]);
    infinite.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'melee' });
    infinite.advanceTick([33, 44]);
    expect(infinite.getState().activePrayer).toBeNull();
    expect(infinite.getState().prayerState.points).toBe(99);
    expect(messagesOf(infinite.getLastTickEvents())).toContainEqual({
      text: 'The Great Olm fires a sphere of aggression your way. Your prayers have been sapped.',
      color: CHAT_HIGHLIGHT_COLORS.red,
    });

    // Halving 1 Prayer point to 0 at launch shuts every prayer down and emits prayer_depleted.
    const lowPrayer = makeEngine({ infiniteHealth: false }, [33, 44], 24);
    lowPrayer.queueProtectionPrayer(PrayerType.ProtectMagic);
    lowPrayer.applyAction({ type: 'offensivePrayer', prayer: PrayerType.Augury });
    lowPrayer.advanceTick([33, 44]);
    lowPrayer.prayerState.points = 1;
    lowPrayer.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'magic' });
    lowPrayer.advanceTick([33, 44]);
    expect(lowPrayer.getState().prayerState.points).toBe(0);
    expect(lowPrayer.getState().activePrayer).toBeNull();
    expect(lowPrayer.getState().boostPrayers).toEqual([]);
    expect(lowPrayer.getLastTickEvents().some((ev) => ev.type === 'prayer_depleted')).toBe(true);
  });

  it('deals floor(HP / 2) for an unmatched sphere one tick after the impact, judged on the HP before that tick’s other damage', () => {
    const engine = makeEngine({ infiniteHealth: false }, [33, 44], 22);
    engine.advanceTick([33, 44]);
    const startHp = engine.getState().playerHP;

    // Two spheres a tick apart: the second one's impact lands on the first one's damage tick.
    engine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'range' });
    engine.advanceTick([33, 44]); // launch A (tick 2)
    const launchA = engine.getState().currentTick;
    engine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'melee' });
    engine.advanceTick([33, 44]); // launch B (tick 3)

    while (engine.getState().currentTick < launchA + 6) engine.advanceTick([33, 44]);
    // Impact A: graphic now, no damage yet.
    expect(
      engine
        .getLastTickEvents()
        .filter(isEncounterVisualEvent)
        .some((ev) => ev.graphics.some((g) => g.spotAnimId === OLM_SPOTANIMS.rangeSphereHit)),
    ).toBe(true);
    expect(engine.getState().damageHistory.some((h) => h.source === 'OlmPrayerSphere')).toBe(false);

    engine.advanceTick([33, 44]); // A's damage; B's impact on the same tick
    engine.advanceTick([33, 44]); // B's damage
    const sphereHits = engine.getState().damageHistory.filter((h) => h.source === 'OlmPrayerSphere');
    expect(sphereHits.map((h) => [h.tick, h.effectiveDamage])).toEqual([
      [launchA + 7, Math.floor(startHp / 2)],
      // B saw the HP before A's same-tick damage.
      [launchA + 8, Math.floor(startHp / 2)],
    ]);
  });

  it('fires Magic, Ranged, Prayer Sphere, and Acid Spray head projectiles in Acid P1', () => {
    const engine = makeEngine({ olmAttacks: true, olmElement: 'acid' }, [33, 44], 77);
    const seenSpotAnims = new Set<number>();
    const allowedSpotAnims = new Set<number>([
      OLM_SPOTANIMS.magicAuto,
      OLM_SPOTANIMS.rangeAuto,
      OLM_SPOTANIMS.magicSphere,
      OLM_SPOTANIMS.rangeSphere,
      OLM_SPOTANIMS.meleeSphere,
      OLM_SPOTANIMS.acidSpit,
    ]);
    for (let t = 1; t <= 400; t++) {
      engine.advanceTick([33, 44]);
      for (const ev of engine.getLastTickEvents()) {
        if (!isEncounterVisualEvent(ev)) continue;
        for (const p of ev.projectiles) {
          expect(allowedSpotAnims.has(p.spotAnimId)).toBe(true);
          seenSpotAnims.add(p.spotAnimId);
        }
      }
    }
    expect(seenSpotAnims.has(OLM_SPOTANIMS.magicAuto)).toBe(true);
    expect(seenSpotAnims.has(OLM_SPOTANIMS.rangeAuto)).toBe(true);
    expect(
      seenSpotAnims.has(OLM_SPOTANIMS.magicSphere) ||
        seenSpotAnims.has(OLM_SPOTANIMS.rangeSphere) ||
        seenSpotAnims.has(OLM_SPOTANIMS.meleeSphere),
    ).toBe(true);
  });

  it('caps solo standard auto max hits by phase (27/28/29) and reduces protected hits by 75% (floor(raw / 4))', () => {
    const samplePhaseMax = (phase: '1' | '3' | 'head', protectStyle: 'magic' | null) => {
      let maxObserved = 0;
      for (const seed of [101, 202, 303, 404, 505]) {
        const engine = makeEngine(
          { olmAttacks: true, olmSpecials: false, olmStartPhase: phase, infinitePrayer: true },
          [33, 44],
          seed,
        );
        if (protectStyle === 'magic') engine.queueProtectionPrayer(PrayerType.ProtectMagic);
        for (let t = 1; t <= 800; t++) {
          if (protectStyle === 'magic' && engine.getState().activePrayer !== PrayerType.ProtectMagic) {
            engine.queueProtectionPrayer(PrayerType.ProtectMagic);
          }
          engine.advanceTick([33, 44]);
        }
        for (const h of engine.getState().damageHistory) {
          if (h.source !== 'GreatOlm') continue;
          if (protectStyle === 'magic' && h.attackType !== 'magic') continue;
          if (h.effectiveDamage > maxObserved) maxObserved = h.effectiveDamage;
        }
      }
      return maxObserved;
    };

    // Unprayed solo Normal max hits match phase-scaled Wiki/RuneLogs caps: P1=27, P3=28, Head=29.
    expect(samplePhaseMax('1', null)).toBe(27);
    expect(samplePhaseMax('3', null)).toBe(28);
    expect(samplePhaseMax('head', null)).toBe(29);

    // 75% protection reduction (floor(raw / 4)): P1 max floor(27/4)=6, P3 max floor(28/4)=7, Head max floor(29/4)=7.
    expect(samplePhaseMax('1', 'magic')).toBe(6);
    expect(samplePhaseMax('3', 'magic')).toBe(7);
    expect(samplePhaseMax('head', 'magic')).toBe(7);
  });

  it('rolls Prayer Spheres at ~6% with a 20-tick minimum spacing and rolls 1/5 style switches on Prayer Spheres too', () => {
    const sphereSpotAnims = new Set<number>([
      OLM_SPOTANIMS.magicSphere,
      OLM_SPOTANIMS.rangeSphere,
      OLM_SPOTANIMS.meleeSphere,
    ]);
    let headAttacks = 0;
    let sphereCount = 0;
    let minSphereGap = Infinity;
    let sphereStyleSwitches = 0;

    for (const seed of [11, 22, 33, 44, 55, 66, 77, 88]) {
      const engine = makeEngine({ olmAttacks: true, olmStartPhase: '1', infinitePrayer: true }, [33, 44], seed);
      let prevStyle = olmState(engine).head.lastAutoStyle;
      let lastSphereTick = -1e9;
      for (let t = 1; t <= 1600; t++) {
        engine.advanceTick([33, 44]);
        const curStyle = olmState(engine).head.lastAutoStyle;
        for (const ev of engine.getLastTickEvents()) {
          if (!isEncounterVisualEvent(ev)) continue;
          for (const p of ev.projectiles) {
            if (p.spotAnimId === OLM_SPOTANIMS.magicAuto || p.spotAnimId === OLM_SPOTANIMS.rangeAuto) {
              headAttacks++;
            } else if (sphereSpotAnims.has(p.spotAnimId)) {
              headAttacks++;
              sphereCount++;
              if (lastSphereTick > 0) minSphereGap = Math.min(minSphereGap, t - lastSphereTick);
              lastSphereTick = t;
              if (curStyle !== prevStyle) sphereStyleSwitches++;
            }
          }
        }
        prevStyle = curStyle;
      }
    }

    const sphereRate = sphereCount / headAttacks;
    // Steady-state ~6.0% in P1 (well below the old ~18% direct 1/3 roll).
    expect(sphereRate).toBeGreaterThan(0.035);
    expect(sphereRate).toBeLessThan(0.09);
    // 20-tick minimum spacing (blocks <= 16t; unshifted autos on an 8t grid space spheres by >= 24t).
    expect(minSphereGap).toBeGreaterThanOrEqual(20);
    // Prayer Spheres participate in the 1/5 style switch roll (not frozen at 0).
    expect(sphereStyleSwitches).toBeGreaterThan(0);
  });

  it('lets the head take hits outside the head phase and heals them back in full on the next tick', () => {
    const engine = makeEngine({ olmStartPhase: '1', olmAttacks: false }, [33, 44], 52);
    engine.setEquipment({ weapon: 20997 });
    engine.setSelectedAttackStyleIndex(1);
    engine.setCombatSupplies({
      equippedAmmo: { id: 11212 },
      quiverAmmo: null,
      runePouch: null,
      blowpipe: null,
      selectedSpell: null,
      spellbook: 'standard',
    });
    engine.setAttackTarget(OLM_HEAD_ACTOR_ID);

    const messages: { text: string }[] = [];
    let damage = 0;
    for (let tick = 1; tick <= 60 && damage === 0; tick++) {
      engine.advanceTick([33, 44]);
      messages.push(...messagesOf(engine.getLastTickEvents()));
      const head = engine.getState().npcs.find((n) => n.id === OLM_HEAD_ACTOR_ID);
      damage = (head?.maxHp ?? 0) - (head?.hp ?? 0);
    }
    expect(damage).toBeGreaterThan(0);
    engine.setAttackTarget(null);

    engine.advanceTick([33, 44]);
    const head = engine.getState().npcs.find((n) => n.id === OLM_HEAD_ACTOR_ID);
    expect(head?.hp).toBe(head?.maxHp);
    expect(engine.getLastTickEvents()).toContainEqual(
      expect.objectContaining({
        type: 'hitsplat_spawned',
        targetId: OLM_HEAD_ACTOR_ID,
        amount: damage,
        hitsplatType: 'heal',
      }),
    );
    expect(messages.some((m) => m.text.includes('protected'))).toBe(false);
  });

  it('resolves Flame Wall + Fire 7558 Douse via npcInteraction', () => {
    // Flame Wall spawns Fire NPCs (7558) after 4-tick warning; Douse routes through npcInteraction (not Attack).
    const flameEngine = makeEngine({}, [32, 44], 32);
    flameEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-flame-wall' });
    for (let i = 0; i < 4; i++) flameEngine.advanceTick([32, 44]);
    const fireNpcs = flameEngine.getState().npcs.filter((n) => n.id.startsWith(OLM_FIRE_WALL_ACTOR_PREFIX));
    expect(fireNpcs.length).toBeGreaterThan(0);

    const adjacentFire = fireNpcs.find((n) => n.position[0] === 32 && Math.abs(n.position[1] - 44) === 1);
    expect(adjacentFire).toBeDefined();
    if (adjacentFire) {
      expect(flameEngine.acceptsEncounterInput({ kind: 'npcInteraction', targetId: adjacentFire.id })).toBe(true);
      expect(flameEngine.acceptsEncounterInput({ kind: 'npcInteraction', targetId: OLM_HEAD_ACTOR_ID })).toBe(false);

      // Attacking a Fire NPC must neither damage nor extinguish it.
      flameEngine.setAttackTarget(adjacentFire.id);
      flameEngine.advanceTick([32, 44]);
      expect(flameEngine.getState().npcs.some((n) => n.id === adjacentFire.id)).toBe(true);

      // Dousing via npcInteraction extinguishes the adjacent tile, emits splash 85, and clears blocking.
      flameEngine.applyAction({ type: 'npcInteraction', targetId: adjacentFire.id });
      flameEngine.advanceTick([32, 44]);
      expect(flameEngine.getState().npcs.some((n) => n.id === adjacentFire.id)).toBe(false);
      expect(flameEngine.acceptsEncounterInput({ kind: 'npcInteraction', targetId: adjacentFire.id })).toBe(false);
      expect(
        flameEngine
          .getLastTickEvents()
          .some(
            (ev) => isEncounterVisualEvent(ev) && ev.graphics.some((g) => g.spotAnimId === OLM_SPOTANIMS.douseSplash),
          ),
      ).toBe(true);
      expect(hasGameMessage(flameEngine, 'You douse the flames!')).toBe(true);

      // Player can immediately step through the extinguished fire wall tile on the next tick.
      flameEngine.advanceTick([...adjacentFire.position]);
      expect(flameEngine.getState().playerPosition).toEqual(adjacentFire.position);
    }

    // Crystal Bomb lands via distance-scaled projectile (1357) with a 7-tick fuse before exploding.
    const bombEngine = makeEngine({}, [32, 44], 33);
    bombEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-crystal-bomb' });
    for (let i = 0; i < 5; i++) {
      bombEngine.advanceTick([32, 44]);
      if (olmState(bombEngine).crystalBombs.length > 0) break;
    }
    const bomb = olmState(bombEngine).crystalBombs[0];
    expect(bomb).toBeDefined();
    expect(bomb.ticksRemaining).toBe(7);
    for (let i = 0; i < 7; i++) bombEngine.advanceTick([bomb.x, bomb.y]);
    expect(bombEngine.getState().damageHistory.some((h) => h.source === 'OlmCrystalBomb')).toBe(true);
  });

  it('revives a P3 claw after 34 ticks at full HP, unattackable for 6 more, then advances to Head Phase and Victory', () => {
    // 1) P3 cripple and 34-tick revive when second claw is left alive:
    const p3Engine = makeEngine({ olmStartPhase: '3', olmAttacks: false }, [37, 41], 51);
    p3Engine.setEquipment({ weapon: 22978 });
    p3Engine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);

    const messages: { text: string }[] = [];
    let crippled = false;
    for (let tick = 1; tick <= 400; tick++) {
      p3Engine.advanceTick([37, 41]);
      messages.push(...messagesOf(p3Engine.getLastTickEvents()));
      if (olmState(p3Engine).leftClaw.state === 'crippled') {
        crippled = true;
        break;
      }
    }
    expect(crippled).toBe(true);
    expect(olmState(p3Engine).leftClaw.crippleTicks).toBe(34);

    // Still crippled 33 ticks after defeat tick; revives at full HP on the 34th tick.
    p3Engine.setAttackTarget(null);
    for (let i = 0; i < 33; i++) {
      p3Engine.advanceTick([37, 41]);
      messages.push(...messagesOf(p3Engine.getLastTickEvents()));
    }
    expect(olmState(p3Engine).leftClaw.state).toBe('crippled');
    p3Engine.advanceTick([37, 41]);
    const reviveTick = p3Engine.getState().currentTick;
    expect(messagesOf(p3Engine.getLastTickEvents())).toContainEqual({
      text: 'The Great Olm regains control of its left claw!',
    });
    expect(olmState(p3Engine).leftClaw.state).toBe('active');
    const revivedLeft = p3Engine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID);
    expect(revivedLeft?.alive).toBe(true);
    expect(revivedLeft?.hp).toBe(revivedLeft?.maxHp);
    expect(revivedLeft?.targetableFromTick).toBe(reviveTick + 6);
    expect(messages.some((m) => m.text.includes('crippled'))).toBe(false);

    // 2) Jump to Head Phase and kill Great Olm Head -> Victory!
    const headEngine = makeEngine({ olmStartPhase: 'head', olmAttacks: false }, [33, 44], 52);
    headEngine.setBossHp(1);
    headEngine.setEquipment({ weapon: 20997 });
    headEngine.setSelectedAttackStyleIndex(1);
    headEngine.setCombatSupplies({
      equippedAmmo: { id: 11212 },
      quiverAmmo: null,
      runePouch: null,
      blowpipe: null,
      selectedSpell: null,
      spellbook: 'standard',
    });
    headEngine.setAttackTarget(OLM_HEAD_ACTOR_ID);

    const headMessages: { text: string; color?: string }[] = [];
    for (let tick = 1; tick <= 30; tick++) {
      headEngine.advanceTick([33, 44]);
      headMessages.push(...messagesOf(headEngine.getLastTickEvents()));
      if (headEngine.getEncounterOutcome().phase === 'victory') break;
    }
    expect(headEngine.getEncounterOutcome().phase).toBe('victory');
    expect(olmState(headEngine).isComplete).toBe(true);
    expect(headMessages).toContainEqual({
      text: 'As the Great Olm collapses, the crystal blocking your exit has been shattered.',
    });
  });

  it('rejects hits on a part before it becomes attackable', () => {
    const encounter = new GreatOlmEncounter(1);
    const rules = encounter.getEngineRules();
    const spawns = OLM_NPC_SPAWNS.east;
    const rising = createOlmLeftClawActor({
      position: spawns.leftClaw,
      facingAngle: spawns.facingAngle,
      addedTick: 40,
      targetableFromTick: 46,
    });
    const hit = { target: rising, style: 'melee', attackKind: 'melee_stab', damage: 45, accurate: true } as const;
    expect(rules.resolveTargetHitDamage?.(hit, { tick: 45 } as never)).toEqual({
      kind: 'damage',
      damage: 0,
      blockStatDrains: true,
    });
    expect(rules.resolveTargetHitDamage?.(hit, { tick: 46 } as never)).toEqual({ kind: 'damage', damage: 45 });
  });

  it.each([
    'east',
    'west',
  ] as const)('swaps Olm to the opposite wall after killing both hands in P1 and P2 (start side: %s)', (startSide) => {
    const oppositeSide: OlmSide = startSide === 'east' ? 'west' : 'east';
    const startPos: Coordinate = startSide === 'east' ? [37, 48] : [28, 39];
    const engine = makeEngine({ olmSide: startSide, olmStartPhase: '1', olmAttacks: false }, startPos, 61);
    const controller = new OlmSceneObjectController();

    const defeatBothClawsAndTransition = (
      currentSide: OlmSide,
      expectedNextPhase: 2 | 3,
      expectedNextSide: OlmSide,
    ) => {
      const mageTile: Coordinate = currentSide === 'east' ? [37, 48] : [28, 39];
      const meleeTile: Coordinate = currentSide === 'east' ? [37, 40] : [28, 48];

      // Kill Right Claw first with Tumeken's shadow so Left Claw cripples to solo idle (7363 -> 7365).
      engine.setEquipment({ weapon: 27275, head: 21018, body: 21021, legs: 21024, amulet: 12002 });
      engine.setSelectedAttackStyleIndex(0);
      engine.setAttackTarget(OLM_RIGHT_CLAW_ACTOR_ID);
      for (let i = 0; i < 300; i++) {
        engine.advanceTick(mageTile);
        if (olmState(engine).rightClaw.state === 'defeated') break;
      }
      expect(olmState(engine).rightClaw.state).toBe('defeated');
      expect(olmState(engine).leftClaw.seqId).toBe(OLM_SEQS.leftClaw.crippleFromOpen);

      // Kill Left Claw with Dragon hunter lance: the head falls 4 ticks later and rises 34 after that.
      engine.setEquipment(LANCE_GEAR);
      engine.setSelectedAttackStyleIndex(0);
      engine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);
      let deathTick = -1;
      for (let i = 0; i < 300; i++) {
        engine.advanceTick(meleeTile);
        if (olmState(engine).transitionTicks > 0) {
          deathTick = engine.getState().currentTick;
          break;
        }
      }
      expect(deathTick).toBeGreaterThan(0);

      engine.setAttackTarget(null);
      for (let i = 0; i < 50; i++) {
        engine.advanceTick(meleeTile);
        if (olmState(engine).transitionTicks === 0 && olmState(engine).phase === expectedNextPhase) break;
      }
      const riseTick = engine.getState().currentTick;
      expect(riseTick - deathTick).toBe(38);

      const nextSnap = olmState(engine);
      expect(nextSnap.phase).toBe(expectedNextPhase);
      expect(nextSnap.side).toBe(expectedNextSide);

      const expectedSpawns = OLM_NPC_SPAWNS[expectedNextSide];
      const npcs = engine.getState().npcs;
      expect(npcs.find((n) => n.id === OLM_HEAD_ACTOR_ID)).toMatchObject({
        position: expectedSpawns.head,
        facingAngle: expectedSpawns.facingAngle,
      });
      expect(npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID)).toMatchObject({
        position: expectedSpawns.leftClaw,
        facingAngle: expectedSpawns.facingAngle,
      });
      expect(npcs.find((n) => n.id === OLM_RIGHT_CLAW_ACTOR_ID)).toMatchObject({
        position: expectedSpawns.rightClaw,
        facingAngle: expectedSpawns.facingAngle,
      });

      const specs = controller.update({
        currentTick: engine.getState().currentTick,
        interpolatedTick: engine.getState().currentTick,
        state: engine.getState(),
        terrainHeights: null,
      });
      const byId = new Map(specs.map((s) => [s.id, s]));
      const nextWall = OLM_WALL_LOC_PLACEMENTS[expectedNextSide];
      const oldWall = OLM_WALL_LOC_PLACEMENTS[currentSide];
      expect(byId.get(`olm-wall-${expectedNextSide}-head`)?.data).toMatchObject({
        locId: OLM_HEAD_ACTIVE_LOC_ID,
        rotation: nextWall.rotation,
      });
      expect(byId.get(`olm-wall-${expectedNextSide}-left`)?.data).toMatchObject({
        locId: OLM_LEFT_CLAW_ACTIVE_LOC_ID,
        rotation: nextWall.rotation,
      });
      expect(byId.get(`olm-wall-${expectedNextSide}-right`)?.data).toMatchObject({
        locId: OLM_RIGHT_CLAW_ACTIVE_LOC_ID,
        rotation: nextWall.rotation,
      });
      expect(byId.get(`olm-wall-${currentSide}-head`)?.data).toMatchObject({
        locId: OLM_HEAD_EMPTY_LOC_ID,
        rotation: oldWall.rotation,
      });
      expect(byId.get(`olm-wall-${currentSide}-left`)?.data).toMatchObject({
        locId: OLM_LEFT_CLAW_EMPTY_LOC_ID,
        rotation: oldWall.rotation,
      });
      expect(byId.get(`olm-wall-${currentSide}-right`)?.data).toMatchObject({
        locId: OLM_RIGHT_CLAW_EMPTY_LOC_ID,
        rotation: oldWall.rotation,
      });

      // The risen parts cannot be targeted for 6 ticks.
      for (let i = 0; i < 6; i++) engine.advanceTick(meleeTile);
    };

    expect(olmState(engine).phase).toBe(1);
    expect(olmState(engine).side).toBe(startSide);

    // P1 -> P2 swaps side.
    defeatBothClawsAndTransition(startSide, 2, oppositeSide);

    // P2 -> P3 swaps back to the starting side.
    defeatBothClawsAndTransition(oppositeSide, 3, startSide);
  });

  it.each([
    // [side, player tile, mouth tile centre, endDelayCycles, impact ticks]; the head faces MIDDLE.
    ['east', [36, 44], [38.5, 44.5], 56, 1], // mouth [38, 44], dist 2
    ['east', [33, 44], [38.5, 44.5], 71, 2], // dist 5
    ['east', [28, 44], [38.5, 44.5], 96, 3], // dist 10
    ['west', [29, 44], [27.5, 44.5], 56, 1], // mouth [27, 44], dist 2
    ['west', [36, 44], [27.5, 44.5], 91, 3], // dist 9: (91 - 1) / 30 = 3
  ] as const)('launches %s autos from the mouth tile with 46 + 5 * dist flight (%j)', (side, tile, source, endCycles, impactTicks) => {
    const auto = firstStandardAuto(makeEngine({ olmAttacks: true, olmSide: side }, [...tile], 81), [...tile]);
    expect(auto.projectile).toMatchObject({
      sourcePosition: source,
      endDelayCycles: endCycles,
      startDelayCycles: 32,
      slope: 5,
      startOffset: 0,
      startHeight: 340,
      endHeight: 160,
    });
    expect(auto.hitTick - auto.launchTick).toBe(impactTicks);
  });

  it('shifts the auto source with the head facing (East RIGHT [38, 42], LEFT [38, 46])', () => {
    // Pinky [37, 38] (s = +6) turns the head RIGHT; from the RIGHT mouth the distance is 4, not the 6 of MIDDLE.
    const right = firstStandardAuto(makeEngine({ olmAttacks: true }, [37, 38], 83), [37, 38]);
    expect(right.projectile).toMatchObject({ sourcePosition: [38.5, 42.5], endDelayCycles: 66, startHeight: 355 });
    expect(right.hitTick - right.launchTick).toBe(2);

    const left = firstStandardAuto(makeEngine({ olmAttacks: true }, [37, 50], 83), [37, 50]);
    expect(left.projectile).toMatchObject({ sourcePosition: [38.5, 46.5], endDelayCycles: 66, startHeight: 360 });
    expect(left.hitTick - left.launchTick).toBe(2);
  });

  it('plays solo Left Claw special sequences when Mage Hand is dead and spawns Head phase ceiling crystals every 2 ticks', () => {
    // 1) Solo Left Claw specials play solo seqs (7366, 7368, 7369) when Mage Hand is dead (P1 SPECIALs at ticks 19, 35, 51).
    const soloSpecEngine = makeEngine({ olmAttacks: true, olmSpecials: true, olmMageHandDead: true }, [35, 44], 82);
    const observedClawSpecs: number[] = [];
    for (let t = 1; t <= 55; t++) {
      soloSpecEngine.advanceTick([35, 44]);
      const snap = olmState(soloSpecEngine);
      if (
        snap.leftClaw.seqStartTick === t &&
        (snap.leftClaw.seqId === OLM_SEQS.leftClaw.crystalBurstSoloSpec ||
          snap.leftClaw.seqId === OLM_SEQS.leftClaw.lightningSoloSpec ||
          snap.leftClaw.seqId === OLM_SEQS.leftClaw.portalsSoloSpec)
      ) {
        observedClawSpecs.push(snap.leftClaw.seqId);
      }
    }
    expect(observedClawSpecs).toEqual([
      OLM_SEQS.leftClaw.crystalBurstSoloSpec,
      OLM_SEQS.leftClaw.lightningSoloSpec,
      OLM_SEQS.leftClaw.portalsSoloSpec,
    ]);

    // 2) Head phase ambient ceiling crystals spawn every 2 ticks with spotAnim 1357 and shatter 1358.
    const headCrystalEngine = makeEngine({ olmAttacks: true, olmSpecials: true, olmStartPhase: 'head' }, [33, 44], 83);
    const crystalSpawnTicks: number[] = [];
    const shatterTicks: number[] = [];
    for (let t = 1; t <= 12; t++) {
      headCrystalEngine.advanceTick([33, 44]);
      for (const ev of headCrystalEngine.getLastTickEvents()) {
        if (!isEncounterVisualEvent(ev)) continue;
        if (ev.projectiles?.some((p) => p.spotAnimId === OLM_SPOTANIMS.fallingCrystal && p.endDelayCycles === 120)) {
          crystalSpawnTicks.push(ev.tick);
        }
        if (ev.graphics.some((g) => g.spotAnimId === OLM_SPOTANIMS.fallingCrystalShatter)) {
          shatterTicks.push(ev.tick);
        }
      }
    }
    expect(crystalSpawnTicks).toEqual([2, 4, 6, 8, 10, 12]);
    expect(shatterTicks).toEqual([5, 7, 9, 11]);
  });

  it('pulses Deep Burn every 8 ticks without mutating prior stats snapshots', () => {
    const flameSearch = makeEngine({ olmAttacks: true, olmSpecials: true, olmElement: 'flame' }, [35, 44], 84);
    const burnPulseTicks: number[] = [];
    let verifiedImmutableBurnStats = false;
    for (let t = 1; t <= 300; t++) {
      const prevState = flameSearch.getState();
      const prevAttack = prevState.stats.attack.current;
      flameSearch.advanceTick([35, 44]);
      const nextState = flameSearch.getState();
      if (nextState.damageHistory.at(-1)?.tick === t && nextState.damageHistory.at(-1)?.source === 'OlmDeepBurn') {
        burnPulseTicks.push(t);
        expect(prevState.stats.attack.current).toBe(prevAttack);
        // Passive 100-tick stat regen may restore +1 on the same tick as a -2 Deep Burn drain.
        const regen = t % 100 === 0 && prevAttack < 99 ? 1 : 0;
        expect(nextState.stats.attack.current).toBe(Math.max(1, prevAttack - 2 + regen));
        verifiedImmutableBurnStats = true;
        if (burnPulseTicks.length >= 2) break;
      }
    }
    expect(verifiedImmutableBurnStats).toBe(true);
    expect(burnPulseTicks.length).toBeGreaterThanOrEqual(2);
    expect(burnPulseTicks[1] - burnPulseTicks[0]).toBe(8);
  });

  it('drops Targeted Falling Crystals with 1352 + 246 -> 1353 in Crystal phase', () => {
    const crystalSearch = makeEngine({ olmAttacks: true, olmSpecials: true, olmElement: 'crystal' }, [35, 44], 85);
    let saw1352And246 = false;
    let saw1353 = false;
    for (let t = 1; t <= 300; t++) {
      crystalSearch.advanceTick([35, 44]);
      for (const ev of crystalSearch.getLastTickEvents()) {
        if (!isEncounterVisualEvent(ev)) continue;
        if (
          ev.projectiles?.some((p) => p.spotAnimId === OLM_SPOTANIMS.targetedCrystal && p.endDelayCycles === 60) &&
          ev.graphics.some((g) => g.spotAnimId === OLM_SPOTANIMS.targetedCrystalWarning)
        ) {
          saw1352And246 = true;
        }
        if (ev.graphics.some((g) => g.spotAnimId === OLM_SPOTANIMS.crystalBurstShatter)) {
          saw1353 = true;
        }
      }
      if (saw1352And246 && saw1353) break;
    }
    expect(saw1352And246).toBe(true);
    expect(saw1353).toBe(true);
  });

  it('falls 4 ticks after the last claw dies, rises 34 later, opens the parts at rise + 6 and acts at rise + 10', () => {
    const engine = makeEngine({ olmAttacks: true, olmSpecials: false, olmMageHandDead: true }, [37, 40], 86);
    engine.setEquipment(LANCE_GEAR);
    engine.setSelectedAttackStyleIndex(0);
    engine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);
    let deathTick = -1;
    for (let i = 0; i < 400; i++) {
      engine.advanceTick([37, 40]);
      if (olmState(engine).transitionTicks > 0) {
        deathTick = engine.getState().currentTick;
        break;
      }
    }
    expect(deathTick).toBeGreaterThan(0);
    expect(olmState(engine).transitionTicks).toBe(38);
    engine.setAttackTarget(null);

    const fallEvents: number[] = [];
    const riseEvents: number[] = [];
    const headActions: number[] = [];
    let headPresentUntil = deathTick;
    let riseTick = -1;
    const actionSeqs = new Set<number>([
      OLM_SEQS.headNormal.attackMiddle,
      OLM_SEQS.headNormal.attackLeft,
      OLM_SEQS.headNormal.attackRight,
      OLM_SEQS.headNormal.turnMiddleToLeft,
      OLM_SEQS.headNormal.turnMiddleToRight,
    ]);
    while (engine.getState().currentTick < deathTick + 48) {
      engine.advanceTick([37, 40]);
      const tick = engine.getState().currentTick;
      const snap = olmState(engine);
      for (const ev of engine.getLastTickEvents()) {
        if (ev.type !== OLM_PHASE_ANIM_EVENT) continue;
        (ev.kind === 'fall' ? fallEvents : riseEvents).push(tick);
      }
      if (snap.phase === 1 && engine.getState().npcs.some((n) => n.id === OLM_HEAD_ACTOR_ID)) headPresentUntil = tick;
      if (snap.phase === 2 && riseTick < 0) riseTick = tick;
      if (snap.head.seqStartTick === tick && actionSeqs.has(snap.head.seqId)) headActions.push(tick);
    }

    expect(headPresentUntil).toBe(deathTick + 3);
    expect(fallEvents).toEqual([deathTick + 4]);
    expect(riseTick).toBe(deathTick + 38);
    // The rise animation (and its sound) starts the tick after the parts appear.
    expect(riseEvents).toEqual([riseTick + 1]);
    for (const id of [OLM_HEAD_ACTOR_ID, OLM_LEFT_CLAW_ACTOR_ID, OLM_RIGHT_CLAW_ACTOR_ID]) {
      expect(engine.getState().npcs.find((n) => n.id === id)?.targetableFromTick).toBe(riseTick + 6);
    }
    // Nothing between the death and the first action of P2, which comes at rise + 10.
    expect(headActions).toEqual([riseTick + 10]);
  });

  it('blocks N/S Flame Wall rows at T+2 while keeping E/W corridor open, spawns 7558 at T+4, and expires after 7t at T+11', () => {
    // Escaping on T+1 (before T+2 LOC 26209 spawns) crosses y=43 cleanly.
    const escapeEngine = makeEngine({ olmAttacks: false, olmSpecials: false }, [33, 44], 91);
    escapeEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-flame-wall' });
    escapeEngine.advanceTick([33, 42]);
    expect(escapeEngine.getState().playerPosition[1]).toBeLessThan(43);

    // Waiting inside corridorY=44 blocks N/S movement at T+2 (before 7558 spawns) while keeping E/W open.
    const trappedEngine = makeEngine({ olmAttacks: false, olmSpecials: false }, [33, 44], 92);
    trappedEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-flame-wall' });

    trappedEngine.advanceTick([33, 44]);
    expect(olmState(trappedEngine).flameWalls[0]).toMatchObject({
      corridorY: 44,
      blockTicks: 1,
      blocked: false,
      warningTicks: 3,
      spawned: false,
    });

    // T+2: invisible wall blocks [33, 45] / [33, 46] even though 7558 NPCs have not spawned yet.
    trappedEngine.advanceTick([33, 46]);
    expect(olmState(trappedEngine).flameWalls[0]).toMatchObject({
      blocked: true,
      spawned: false,
    });
    expect(trappedEngine.getState().npcs.some((n) => n.id.startsWith('olm-fire-'))).toBe(false);
    expect(trappedEngine.getState().playerPosition).toEqual([33, 44]);

    // T+3: E/W corridor movement inside y=44 still works while N/S is blocked.
    trappedEngine.advanceTick([31, 44]);
    expect(trappedEngine.getState().playerPosition).toEqual([31, 44]);
    expect(olmState(trappedEngine).flameWalls[0]?.spawned).toBe(false);

    // T+4: NPC 7558 fire walls spawn for 7 active ticks.
    trappedEngine.advanceTick([31, 44]);
    expect(olmState(trappedEngine).flameWalls[0]).toMatchObject({
      blocked: true,
      spawned: true,
      activeTicks: 7,
    });
    expect(trappedEngine.getState().npcs.some((n) => n.id.startsWith('olm-fire-'))).toBe(true);

    // T+5..T+10: active for 7 ticks total, no expiry hit yet.
    for (let t = 5; t <= 10; t++) {
      trappedEngine.advanceTick([31, 44]);
      expect(olmState(trappedEngine).flameWalls).toHaveLength(1);
    }
    expect(trappedEngine.getState().damageHistory.some((h) => h.source === 'OlmFlameWall')).toBe(false);

    // T+11: expires after 7 active ticks / 9 blocked ticks, dealing 50-65 typeless damage if trapped.
    trappedEngine.advanceTick([31, 44]);
    expect(olmState(trappedEngine).flameWalls).toHaveLength(0);
    expect(trappedEngine.getState().npcs.some((n) => n.id.startsWith('olm-fire-'))).toBe(false);
    const scorchHit = trappedEngine.getState().damageHistory.find((h) => h.source === 'OlmFlameWall');
    expect(scorchHit).toBeDefined();
    expect(scorchHit?.attackType).toBe('typeless');
    expect(scorchHit?.baseDamage).toBeGreaterThanOrEqual(50);
    expect(scorchHit?.baseDamage).toBeLessThanOrEqual(65);
    expect(hasGameMessage(trappedEngine, 'You are scorched by the imbued flames.')).toBe(true);

    // T+12: N/S walkability is restored once the flame wall expires.
    trappedEngine.advanceTick([31, 42]);
    expect(trappedEngine.getState().playerPosition).toEqual([31, 42]);
  });

  it('leaps players off T+2 spawning Flame Wall rows 1 tile outside (or inside if outside is unwalkable) and discards walk target', () => {
    // Interior wall row: corridorY=44 -> rows 43 & 45 -> player on [33, 45] leaps outside to [33, 46].
    const outerEngine = makeEngine({ olmAttacks: false, olmSpecials: false }, [33, 44], 93);
    outerEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-flame-wall' });
    outerEngine.advanceTick([33, 45]);
    expect(outerEngine.getState().playerPosition).toEqual([33, 45]);

    outerEngine.advanceTick([33, 44]);
    expect(outerEngine.getState().playerPosition).toEqual([33, 46]);
    expect(outerEngine.didLastTickDiscardWalkTarget()).toBe(true);
    const leapHit = outerEngine.getState().damageHistory.find((h) => h.source === 'OlmFlameWall');
    expect(leapHit?.attackType).toBe('typeless');
    expect(leapHit?.baseDamage).toBeGreaterThanOrEqual(7);
    expect(leapHit?.baseDamage).toBeLessThanOrEqual(10);
    expect(hasGameMessage(outerEngine, 'You leap away from the flame, getting slightly scorched in the process.')).toBe(
      true,
    );

    // NE crystal rock [37, 52] unwalkable: corridorY=50, player on [37, 51] falls back inside to [37, 50].
    const neRockEngine = makeEngine({ olmAttacks: false, olmSpecials: false }, [37, 50], 94);
    neRockEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-flame-wall' });
    neRockEngine.advanceTick([37, 51]);
    expect(neRockEngine.getState().playerPosition).toEqual([37, 51]);
    neRockEngine.advanceTick([37, 51]);
    expect(neRockEngine.getState().playerPosition).toEqual([37, 50]);
    expect(neRockEngine.didLastTickDiscardWalkTarget()).toBe(true);
  });

  it('prevents Flame Wall from spawning on Flame Skip edge rows (y <= 36 and y >= 51) without falling back to an auto or catch-up', () => {
    // South 2 rows (y <= 36, including entrance y=34 and East 4:1 Flame Skip [36, 36]) and
    // North 2 rows (y >= 51, including West 4:1 Flame Skip [29, 51]) fail Flame Wall spawn.
    for (const [pos, side] of [
      [[32, 34], 'east'],
      [[35, 35], 'east'],
      [[36, 36], 'east'],
      [[29, 51], 'west'],
      [[32, 52], 'west'],
    ] as const) {
      const skipCmdEngine = makeEngine({ olmAttacks: false, olmSpecials: false, olmSide: side }, [...pos], 98);
      const handled = skipCmdEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-flame-wall' });
      expect(handled).toBe(true);
      expect(olmState(skipCmdEngine).flameWalls).toHaveLength(0);
      expect(skipCmdEngine.getLastTickEvents()).toHaveLength(0);
    }

    // Boundary corridorY rows (37 and 50) spawn both 10-tile fire walls (y=36,38 and y=49,51).
    for (const [pos, expectedCorridorY] of [
      [[37, 37], 37],
      [[28, 50], 50],
    ] as const) {
      const edgeValidEngine = makeEngine({ olmAttacks: false, olmSpecials: false }, [...pos], 99);
      edgeValidEngine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-flame-wall' });
      expect(olmState(edgeValidEngine).flameWalls).toHaveLength(1);
      expect(olmState(edgeValidEngine).flameWalls[0]?.corridorY).toBe(expectedCorridorY);
      for (let t = 1; t <= 4; t++) {
        edgeValidEngine.advanceTick([...pos]);
      }
      expect(edgeValidEngine.getState().npcs.filter((n) => n.id.startsWith('olm-fire-'))).toHaveLength(20);
    }

    // Live empowered Head-phase rolls while standing on East [36, 36] and West [29, 51] Flame Skip
    // tiles (Claws defeated so Portals/Crystal Burst cannot move the player off the edge row)
    // produce blank failed Flame Wall ticks with no walls/projectiles/messages and no catch-up.
    for (const [pos, side, seed] of [
      [[36, 36], 'east', 101],
      [[29, 51], 'west', 102],
    ] as const) {
      const liveSkipEngine = makeEngine(
        { olmAttacks: true, olmSpecials: true, olmStartPhase: 'head', olmSide: side },
        [...pos],
        seed,
      );
      let blankFailedSlots = 0;
      let prevNonShiftedAutoBlankTick = -1;

      for (let t = 1; t <= 240; t++) {
        liveSkipEngine.advanceTick([...pos]);
        const snap = olmState(liveSkipEngine);
        expect(snap.flameWalls).toHaveLength(0);

        const events = liveSkipEngine.getLastTickEvents();
        const headAttacked =
          snap.head.seqStartTick === t &&
          (snap.head.seqId === OLM_SEQS.headEmpowered.attackLeft ||
            snap.head.seqId === OLM_SEQS.headEmpowered.attackMiddle ||
            snap.head.seqId === OLM_SEQS.headEmpowered.attackRight);
        const hasAutoOrFlameProj = events.some(
          (ev) =>
            isEncounterVisualEvent(ev) &&
            (ev.projectiles ?? []).some(
              (p) =>
                p.spotAnimId === OLM_SPOTANIMS.magicAuto ||
                p.spotAnimId === OLM_SPOTANIMS.rangeAuto ||
                p.spotAnimId === OLM_SPOTANIMS.fireWallTravel1 ||
                p.spotAnimId === OLM_SPOTANIMS.fireWallTravel2,
            ),
        );
        const anyGameMsg = events.some((ev) => ev.type === 'game_message');

        // A blank failed Flame Wall plays the head attack seq without auto/flame projectiles or special messages.
        if (headAttacked && !hasAutoOrFlameProj && !anyGameMsg) {
          blankFailedSlots++;
          // AUTO_1 (t%16===4) is followed by NULL; AUTO_2 (t%16===12) is followed by SPECIAL (no claws in Head Phase).
          if (t >= 12 && (t % 16 === 4 || t % 16 === 12)) {
            prevNonShiftedAutoBlankTick = t;
          }
        } else if (prevNonShiftedAutoBlankTick >= 0 && t === prevNonShiftedAutoBlankTick + 4) {
          // Verify no catch-up attack fires on the following NULL/SPECIAL slot.
          expect(snap.head.seqStartTick).not.toBe(t);
          expect(hasAutoOrFlameProj).toBe(false);
          prevNonShiftedAutoBlankTick = -1;
        }
      }

      expect(blankFailedSlots).toBeGreaterThanOrEqual(1);
    }
  });

  it('discards walk target when Crystal Burst shoves the player so they do not walk back onto the crystal', () => {
    const engine = makeEngine({ olmAttacks: false, olmSpecials: false }, [34, 44], 96);
    engine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-crystal-burst' });

    let walkTarget: [number, number] | null = [34, 44];
    for (let t = 1; t <= 3; t++) {
      engine.advanceTick(walkTarget);
      expect(engine.getState().playerPosition).toEqual([34, 44]);
      expect(engine.didLastTickDiscardWalkTarget()).toBe(false);
    }

    // Tick 4: Band-3 Crystal Burst erupts, shoves off [34, 44], suppresses Band-4 step, and flags discard.
    engine.advanceTick(walkTarget);
    const burstHit = engine.getState().damageHistory.find((h) => h.source === 'OlmCrystalBurst');
    expect(burstHit?.baseDamage).toBeGreaterThanOrEqual(20);
    expect(burstHit?.baseDamage).toBeLessThanOrEqual(30);
    const shovedPos = [...engine.getState().playerPosition];
    expect(shovedPos).not.toEqual([34, 44]);
    expect(engine.didLastTickDiscardWalkTarget()).toBe(true);

    if (engine.didLastTickDiscardWalkTarget()) {
      walkTarget = null;
    }

    // Next tick stays on the shoved tile rather than walking back onto [34, 44].
    engine.advanceTick(walkTarget ?? [...engine.getState().playerPosition]);
    expect(engine.getState().playerPosition).toEqual(shovedPos);
  });

  it('discards walk target when Teleport Portal warps the player so they do not run back to the origin tile', () => {
    const engine = makeEngine({ olmAttacks: false, olmSpecials: false }, [34, 44], 97);
    engine.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-portal' });

    const portalSnap = olmState(engine).portals[0];
    expect(portalSnap).toBeDefined();
    const portalTile: [number, number] = [portalSnap.x, portalSnap.y];
    expect(portalTile).not.toEqual([34, 44]);

    let walkTarget: [number, number] | null = [34, 44];
    for (let t = 1; t <= 7; t++) {
      engine.advanceTick(walkTarget);
      expect(engine.getState().playerPosition).toEqual([34, 44]);
      expect(engine.didLastTickDiscardWalkTarget()).toBe(false);
    }

    // Tick 8: Band-3 portal warps player onto portalTile, keeps Band 4 from walking back, and flags discard.
    engine.advanceTick(walkTarget);
    expect(engine.getState().playerPosition).toEqual(portalTile);
    expect(engine.getState().damageHistory.some((h) => h.source === 'OlmPortal')).toBe(true);
    expect(engine.didLastTickDiscardWalkTarget()).toBe(true);

    if (engine.didLastTickDiscardWalkTarget()) {
      walkTarget = null;
    }

    // Next tick remains at portalTile rather than returning to [34, 44].
    engine.advanceTick(walkTarget ?? [...engine.getState().playerPosition]);
    expect(engine.getState().playerPosition).toEqual(portalTile);
  });
});

function firstStandardAuto(engine: SimulationEngine, tile: Coordinate) {
  let launchTick: number | null = null;
  let projectile: unknown = null;
  for (let t = 1; t <= 80; t++) {
    engine.advanceTick([...tile]);
    for (const ev of engine.getLastTickEvents()) {
      if (launchTick === null && isEncounterVisualEvent(ev)) {
        const p = ev.projectiles.find(
          (pr) => pr.spotAnimId === OLM_SPOTANIMS.magicAuto || pr.spotAnimId === OLM_SPOTANIMS.rangeAuto,
        );
        if (p) {
          launchTick = ev.tick;
          projectile = p;
        }
      }
      if (
        launchTick !== null &&
        ev.type === 'hit_applied' &&
        ev.targetId === 'player' &&
        (ev.attackKind === 'magic_shadow' || ev.attackKind === 'range_arrow') &&
        ev.tick > launchTick
      ) {
        return { launchTick, projectile, hitTick: ev.tick };
      }
    }
  }
  throw new Error('No standard auto landed');
}
