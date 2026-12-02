import { describe, expect, it } from 'vitest';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import {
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
import { OLM_NPC_SPAWNS, OLM_WALL_LOC_PLACEMENTS, type OlmSide } from '../constants';
import { GreatOlmEncounter } from '../GreatOlmEncounter';
import { OlmSceneObjectController } from '../OlmSceneObjectController';
import { createOlmTestEngine, olmState } from './olmTestHelpers';

function makeEngine(mechanics: Partial<MechanicsConfig> = {}, startPos: Coordinate = [37, 41], seed = 4242) {
  return createOlmTestEngine(
    startPos,
    {
      infiniteHealth: true,
      infiniteStamina: true,
      olmAttacks: false,
      olmSide: 'east',
      olmStartPhase: '1',
      ...mechanics,
    },
    seed,
  );
}

describe('Great Olm base combat rules, Prayer Spheres, and phase progression', () => {
  it('protects Head before Head Phase and scales wrong-style damage by 1/3 on claws', () => {
    const encounter = new GreatOlmEncounter(1);
    const rules = encounter.getEngineRules();
    const fakeCtx = {} as never;

    const headNpc = encounter.createNpcs().find((n) => n.id === OLM_HEAD_ACTOR_ID);
    const leftNpc = encounter.createNpcs().find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID);
    const rightNpc = encounter.createNpcs().find((n) => n.id === OLM_RIGHT_CLAW_ACTOR_ID);
    if (!headNpc || !leftNpc || !rightNpc || !rules.resolveTargetHitDamage) {
      throw new Error('Missing Olm NPCs or damage hook');
    }

    // Head immune in P1.
    expect(
      rules.resolveTargetHitDamage(
        { target: headNpc, style: 'range', attackKind: 'range_arrow', damage: 60, accurate: true },
        fakeCtx,
      ),
    ).toEqual({ kind: 'damage', damage: 0, blockStatDrains: true });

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

  it('clenches Left Claw after >= 30 melee damage while Right Claw is alive, blocking damage and Elder maul drains', () => {
    const engine = makeEngine({ olmAttacks: false, olmStartPhase: '1' }, [37, 41], 7);
    engine.setEquipment({ weapon: 22978 }); // Dragon hunter lance
    engine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);

    let clenchedAtTick = -1;
    for (let tick = 1; tick <= 60; tick++) {
      engine.advanceTick([37, 41]);
      if (olmState(engine).leftClaw.state === 'clenched') {
        clenchedAtTick = tick;
        break;
      }
    }
    expect(clenchedAtTick).toBeGreaterThan(0);
    expect(olmState(engine).leftClaw.clenchTicks).toBeGreaterThan(0);

    // While clenched, Elder maul spec deals 0 damage and cannot drain defence.
    const hpBefore = engine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID)?.hp ?? 0;
    engine.setEquipment({ weapon: 21003 }); // Elder maul
    engine.queueSpecialAttackToggle();
    engine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);
    for (let i = 0; i < 8; i++) engine.advanceTick([37, 41]);

    const hpAfter = engine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID)?.hp ?? 0;
    expect(hpAfter).toBe(hpBefore);
  });

  it('resolves Prayer Spheres after 6 ticks: halves prayer (respecting infinitePrayer and 0-point depletion) or halves HP', () => {
    const prayed = makeEngine({ infiniteHealth: false }, [33, 44], 21);
    prayed.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'magic' });
    prayed.queueProtectionPrayer(PrayerType.ProtectMagic);
    for (let i = 0; i < 5; i++) prayed.advanceTick([33, 44]);
    // Still in flight after 5 ticks.
    const beforeSphereImpact = prayed.getState();
    const prayerPointsBefore = beforeSphereImpact.stats.prayer.current;
    const prayerStatePointsBefore = beforeSphereImpact.prayerState.points;
    expect(prayerPointsBefore).toBeGreaterThan(90);
    prayed.advanceTick([33, 44]);
    expect(prayed.getState().stats.prayer.current).toBeLessThanOrEqual(50);
    // Prior snapshot must remain immutable across Prayer Sphere prayer halving.
    expect(beforeSphereImpact.stats.prayer.current).toBe(prayerPointsBefore);
    expect(beforeSphereImpact.prayerState.points).toBe(prayerStatePointsBefore);
    expect(prayed.getState().damageHistory.some((h) => h.source === 'OlmPrayerSphere')).toBe(false);

    // Infinite Prayer suppresses the prayer drain while still resolving the matched sphere without HP damage.
    const infinitePrayerEngine = makeEngine({ infiniteHealth: false, infinitePrayer: true }, [33, 44], 23);
    infinitePrayerEngine.executeEncounterCommand({
      encounter: 'great_olm',
      type: 'trigger-prayer-sphere',
      sphere: 'magic',
    });
    infinitePrayerEngine.queueProtectionPrayer(PrayerType.ProtectMagic);
    for (let i = 0; i < 6; i++) infinitePrayerEngine.advanceTick([33, 44]);
    expect(infinitePrayerEngine.getState().prayerState.points).toBe(99);
    expect(infinitePrayerEngine.getState().damageHistory.some((h) => h.source === 'OlmPrayerSphere')).toBe(false);

    // Halving 1 Prayer point to 0 must cleanly shut down active prayers and emit prayer_depleted.
    const lowPrayerEngine = makeEngine({ infiniteHealth: false }, [33, 44], 24);
    lowPrayerEngine.executeEncounterCommand({
      encounter: 'great_olm',
      type: 'trigger-prayer-sphere',
      sphere: 'magic',
    });
    lowPrayerEngine.queueProtectionPrayer(PrayerType.ProtectMagic);
    lowPrayerEngine.applyAction({ type: 'offensivePrayer', prayer: PrayerType.Augury });
    for (let i = 0; i < 5; i++) lowPrayerEngine.advanceTick([33, 44]);
    lowPrayerEngine.prayerState.points = 1;
    lowPrayerEngine.advanceTick([33, 44]);
    expect(lowPrayerEngine.getState().prayerState.points).toBe(0);
    expect(lowPrayerEngine.getState().activePrayer).toBeNull();
    expect(lowPrayerEngine.getState().boostPrayers).toEqual([]);
    expect(lowPrayerEngine.getLastTickEvents().some((ev) => ev.type === 'prayer_depleted')).toBe(true);

    const missed = makeEngine({ infiniteHealth: false }, [33, 44], 22);
    const startHp = missed.getState().playerHP;
    missed.executeEncounterCommand({ encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'range' });
    for (let i = 0; i < 5; i++) missed.advanceTick([33, 44]);
    expect(missed.getState().damageHistory.some((h) => h.source === 'OlmPrayerSphere')).toBe(false);
    missed.advanceTick([33, 44]);
    const sphereHit = missed.getState().damageHistory.find((h) => h.source === 'OlmPrayerSphere');
    expect(sphereHit?.effectiveDamage).toBe(Math.floor(startHp / 2));
  });

  it('fires only Magic, Ranged, and Prayer Sphere attacks on base Attack -> Null -> Attack -> Null cycle', () => {
    const engine = makeEngine({ olmAttacks: true }, [33, 44], 77);
    const seenSpotAnims = new Set<number>();
    const allowedSpotAnims = new Set<number>([
      OLM_SPOTANIMS.magicAuto,
      OLM_SPOTANIMS.rangeAuto,
      OLM_SPOTANIMS.magicSphere,
      OLM_SPOTANIMS.rangeSphere,
      OLM_SPOTANIMS.meleeSphere,
    ]);
    for (let t = 1; t <= 160; t++) {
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

  it('enforces P3 34-tick cripple/revive, advances to Head Phase when both claws die, and reaches Victory', () => {
    // 1) P3 cripple and 34-tick revive when second claw is left alive:
    const p3Engine = makeEngine({ olmStartPhase: '3', olmAttacks: false }, [37, 41], 51);
    p3Engine.setEquipment({ weapon: 22978 });
    p3Engine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);

    let crippled = false;
    for (let tick = 1; tick <= 400; tick++) {
      p3Engine.advanceTick([37, 41]);
      if (olmState(p3Engine).leftClaw.state === 'crippled') {
        crippled = true;
        break;
      }
    }
    expect(crippled).toBe(true);
    expect(olmState(p3Engine).leftClaw.crippleTicks).toBe(34);

    // Still crippled 33 ticks after defeat tick; revives at full HP on the 34th tick.
    p3Engine.setAttackTarget(null);
    for (let i = 0; i < 33; i++) p3Engine.advanceTick([37, 41]);
    expect(olmState(p3Engine).leftClaw.state).toBe('crippled');
    p3Engine.advanceTick([37, 41]);
    expect(olmState(p3Engine).leftClaw.state).toBe('active');
    const revivedLeft = p3Engine.getState().npcs.find((n) => n.id === OLM_LEFT_CLAW_ACTOR_ID);
    expect(revivedLeft?.alive).toBe(true);
    expect(revivedLeft?.hp).toBe(revivedLeft?.maxHp);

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

    for (let tick = 1; tick <= 30; tick++) {
      headEngine.advanceTick([33, 44]);
      if (headEngine.getEncounterOutcome().phase === 'victory') break;
    }
    expect(headEngine.getEncounterOutcome().phase).toBe('victory');
    expect(olmState(headEngine).isComplete).toBe(true);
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

      // Kill Left Claw with Dragon hunter lance to trigger 35t phase transition (44t fall -> firstAction).
      engine.setEquipment({
        weapon: 22978,
        shield: 12954,
        amulet: 29804,
        body: 30779,
        legs: 30781,
        hands: 22981,
      });
      engine.setSelectedAttackStyleIndex(0);
      engine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);
      let fallTick = -1;
      for (let i = 0; i < 300; i++) {
        engine.advanceTick(meleeTile);
        if (olmState(engine).transitionTicks > 0) {
          fallTick = engine.getState().currentTick;
          break;
        }
      }
      expect(fallTick).toBeGreaterThan(0);
      expect(engine.getState().npcs.some((n) => n.id === OLM_HEAD_ACTOR_ID)).toBe(false);

      engine.setAttackTarget(null);
      for (let i = 0; i < 50; i++) {
        engine.advanceTick(meleeTile);
        if (olmState(engine).transitionTicks === 0 && olmState(engine).phase === expectedNextPhase) break;
      }
      const riseTick = engine.getState().currentTick;
      expect(riseTick - fallTick).toBe(35);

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
    };

    expect(olmState(engine).phase).toBe(1);
    expect(olmState(engine).side).toBe(startSide);

    // P1 -> P2 swaps side.
    defeatBothClawsAndTransition(startSide, 2, oppositeSide);

    // P2 -> P3 swaps back to the starting side.
    defeatBothClawsAndTransition(oppositeSide, 3, startSide);
  });

  it('matches live OSRS 44t fall->firstAction cadence and 41+5*dist auto delays', () => {
    // 1) Continuous auto impact delay: endDelayCycles = 41 + 5 * dist, hitsplat arrival = max(1, floor((endDelayCycles - 1) / 30)).
    for (const [playerPos, expectedEndCycles, expectedImpactDelay] of [
      // The head sits one tile deeper than its wall loc (x = 39..43 on East).
      [[36, 44], 56, 1], // dist = 3 -> endDelay = 56 -> 1t
      [[33, 44], 71, 2], // dist = 6 -> endDelay = 71 -> 2t
      [[28, 44], 96, 3], // dist = 11 -> endDelay = 96 -> 3t
    ] as const) {
      const autoEngine = makeEngine({ olmAttacks: true }, [...playerPos], 81);
      let projLaunchTick: number | null = null;
      let projEndCycles: number | null = null;
      let hitTick: number | null = null;
      for (let t = 1; t <= 24; t++) {
        autoEngine.advanceTick([...playerPos]);
        for (const ev of autoEngine.getLastTickEvents()) {
          if (isEncounterVisualEvent(ev) && projLaunchTick === null) {
            const p = ev.projectiles?.find(
              (pr) => pr.spotAnimId === OLM_SPOTANIMS.magicAuto || pr.spotAnimId === OLM_SPOTANIMS.rangeAuto,
            );
            if (p) {
              projLaunchTick = ev.tick;
              projEndCycles = p.endDelayCycles;
              expect(p).toMatchObject({
                startDelayCycles: 32,
                slope: 5,
                startOffset: 0,
                startHeight: 340,
                endHeight: 160,
              });
            }
          }
          if (
            projLaunchTick !== null &&
            ev.type === 'hit_applied' &&
            ev.targetId === 'player' &&
            (ev.attackKind === 'magic_shadow' || ev.attackKind === 'range_arrow') &&
            ev.tick > projLaunchTick &&
            hitTick === null
          ) {
            hitTick = ev.tick;
          }
        }
        if (hitTick !== null) break;
      }
      expect(projLaunchTick).not.toBeNull();
      expect(projEndCycles).toBe(expectedEndCycles);
      expect(hitTick).toBe((projLaunchTick ?? 0) + expectedImpactDelay);
    }

    // 2) P1 -> P2 headFall -> firstAction is exact 44 ticks when olmAttacks is enabled.
    const cadenceEngine = makeEngine({ olmAttacks: true }, [37, 48], 86);
    cadenceEngine.setEquipment({ weapon: 27275, head: 21018, body: 21021, legs: 21024, amulet: 12002 });
    cadenceEngine.setSelectedAttackStyleIndex(0);
    cadenceEngine.setAttackTarget(OLM_RIGHT_CLAW_ACTOR_ID);
    for (let i = 0; i < 300; i++) {
      cadenceEngine.advanceTick([37, 48]);
      if (olmState(cadenceEngine).rightClaw.state === 'defeated') break;
    }
    cadenceEngine.setEquipment({ weapon: 22978, amulet: 29804, body: 30779, legs: 30781 });
    cadenceEngine.setAttackTarget(OLM_LEFT_CLAW_ACTOR_ID);
    let p1FallTick = -1;
    for (let i = 0; i < 300; i++) {
      cadenceEngine.advanceTick([37, 40]);
      if (olmState(cadenceEngine).transitionTicks > 0) {
        p1FallTick = cadenceEngine.getState().currentTick;
        break;
      }
    }
    expect(p1FallTick).toBeGreaterThan(0);
    cadenceEngine.setAttackTarget(null);
    let firstActionTick = -1;
    for (let i = 0; i < 60; i++) {
      cadenceEngine.advanceTick([32, 44]);
      const snap = olmState(cadenceEngine);
      if (
        snap.phase === 2 &&
        snap.head.seqStartTick === cadenceEngine.getState().currentTick &&
        snap.head.seqId === OLM_SEQS.headNormal.attackMiddle
      ) {
        firstActionTick = cadenceEngine.getState().currentTick;
        break;
      }
    }
    expect(firstActionTick - p1FallTick).toBe(44);
  });
});
