import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../../core/constants';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { FIRST_AXE_WAVE_AFTER_SWING_TICKS } from '../../../npcs/vardorvis/axe';
import { HEAD_PAIR_HP, HEAD_START_HP } from '../../../npcs/vardorvis/head';
import {
  getVardorvisState,
  scaledVardorvisLevels,
  VARDORVIS_AWAKENED_MAX_HP,
  VARDORVIS_FIRST_SWING_AFTER_HIT_TICKS,
  VARDORVIS_ID,
} from '../../../npcs/vardorvis/vardorvis';
import { PrayerType } from '../../../types/simulation';
import { VARDORVIS_START_PHASE_KEY } from '../../../types/vardorvis';
import { BESIDE_BOSS_TILE } from '../arena';
import { VARDORVIS_NPC_IDS } from '../constants';
import { VARDORVIS_CONTROLS, VARDORVIS_START_PHASES, vardorvisStartHp } from '../controls';
import { ENRAGE_BELOW_HP } from '../specials';
import { VardorvisEncounter } from '../VardorvisEncounter';

let arena = getArenaConfig();
let allowUnbounded = getArenaAllowUnboundedFallback();
beforeEach(() => {
  arena = getArenaConfig();
  allowUnbounded = getArenaAllowUnboundedFallback();
});
afterEach(() => {
  setArenaConfig(arena, allowUnbounded);
});

type Phase = (typeof VARDORVIS_START_PHASES)[number]['value'];

function createRun(phase: string, seed = 71): SimulationEngine {
  const engine = new SimulationEngine({
    encounter: new VardorvisEncounter(seed),
    mechanics: { infiniteHealth: true, [VARDORVIS_START_PHASE_KEY]: phase },
    combatSeed: 42,
    startPos: BESIDE_BOSS_TILE,
  });
  engine.setEquipment({ weapon: 22325 }); // Scythe of vitur
  return engine;
}

function world(engine: SimulationEngine) {
  return engine['worldState'];
}

function boss(engine: SimulationEngine) {
  const npc = world(engine).getNpc(VARDORVIS_ID);
  if (!npc) throw new Error('Vardorvis is missing');
  return npc;
}

/** Attacks until he wakes, then stops attacking. Returns the tick of his first swing and of the hit that woke him. */
function wake(engine: SimulationEngine): { swing: number; hitTick: number } {
  engine.setAttackTarget(VARDORVIS_ID);
  for (let guard = 0; guard < 30; guard++) {
    engine.advanceTick(BESIDE_BOSS_TILE);
    const first = getVardorvisState(boss(engine))?.firstActionTick;
    if (first !== null && first !== undefined) {
      engine.setAttackTarget(null);
      return { swing: first, hitTick: engine.currentTick };
    }
  }
  throw new Error('Vardorvis never woke');
}

/**
 * Tendril and head spawns per tick, while standing on the start tile, until `endTick`. `pinHp` sets his health again before each tick: his heals off the player, however small through Protect from Melee, would otherwise lift a start one below its threshold back over it.
 */
function watchSpawns(engine: SimulationEngine, endTick: number, pinHp?: number) {
  const seen = new Set<string>();
  const tendrils = new Map<number, number>();
  const heads = new Map<number, number>();
  while (engine.currentTick < endTick) {
    if (pinHp !== undefined) engine.setBossHp(pinHp);
    engine.advanceTick(BESIDE_BOSS_TILE);
    const tick = engine.currentTick;
    for (const npc of world(engine).getNpcs()) {
      if (seen.has(npc.id)) continue;
      seen.add(npc.id);
      const counts =
        npc.npcTypeId === VARDORVIS_NPC_IDS.tendril
          ? tendrils
          : npc.npcTypeId === VARDORVIS_NPC_IDS.head
            ? heads
            : null;
      counts?.set(tick, (counts.get(tick) ?? 0) + 1);
    }
  }
  return { tendrils, heads };
}

describe('Awakened Vardorvis start phases', () => {
  it('derives each phase health from the fight thresholds', () => {
    expect(VARDORVIS_START_PHASES.map(({ value, label, hp }) => ({ value, label, hp }))).toEqual([
      { value: 'full', label: 'Full', hp: VARDORVIS_AWAKENED_MAX_HP },
      { value: 'heads', label: 'Heads', hp: HEAD_START_HP - 1 },
      { value: 'pairs', label: 'Pairs', hp: HEAD_PAIR_HP - 1 },
      { value: 'enrage', label: 'Enrage', hp: ENRAGE_BELOW_HP - 1 },
    ]);
    expect(VARDORVIS_START_PHASES.map(({ hp }) => hp)).toEqual([1400, 1133, 699, 279]);
  });

  it('offers the phases as the start screen choice and the practice presets', () => {
    expect(VARDORVIS_CONTROLS.defaultMechanicsConfig[VARDORVIS_START_PHASE_KEY]).toBe('full');
    const toggle = VARDORVIS_CONTROLS.mechanicsToggles.find(({ key }) => key === VARDORVIS_START_PHASE_KEY);
    expect(toggle).toMatchObject({ label: 'Start at', setup: true });
    expect(toggle?.choices?.map(({ value }) => value)).toEqual(['full', 'heads', 'pairs', 'enrage']);
    expect(VARDORVIS_CONTROLS.bossHpPresets).toEqual(VARDORVIS_START_PHASES.map(({ label, hp }) => ({ label, hp })));
  });

  it('reads a phase, an HP percent, or falls back to full health', () => {
    expect(vardorvisStartHp('enrage')).toBe(279);
    expect(vardorvisStartHp('25%')).toBe(350);
    expect(vardorvisStartHp('1%')).toBe(14);
    expect(vardorvisStartHp('100%')).toBe(1400);
    for (const bad of [undefined, null, '', 'bogus', '0%', '101%', '2.5%', 7, true]) {
      expect(vardorvisStartHp(bad)).toBe(VARDORVIS_AWAKENED_MAX_HP);
    }
  });

  it.each(
    VARDORVIS_START_PHASES.map(({ value, hp }) => [value, hp] as const),
  )('opens %s at %i health with his levels scaled to it, waiting to be attacked', (phase, hp) => {
    const engine = createRun(phase);
    const npc = boss(engine);
    expect(npc.vitals).toEqual({ hp, maxHp: VARDORVIS_AWAKENED_MAX_HP });
    const { strength, defence } = scaledVardorvisLevels(hp);
    expect(npc.formulaStats?.levels).toMatchObject({ strength, defence });
    expect(getVardorvisState(npc)?.firstActionTick).toBeNull();
    // Untouched, he never wakes, so no wave comes.
    const { tendrils } = watchSpawns(engine, 40);
    expect(tendrils.size).toBe(0);
    expect(getVardorvisState(boss(engine))?.firstActionTick).toBeNull();
  });

  it('keeps the recorded opening: first swing one tick after his first hit, first wave 8 ticks after that', () => {
    const engine = createRun('enrage');
    engine.applyAction({ type: 'protectionPrayer', prayer: PrayerType.ProtectMelee });
    const { swing, hitTick } = wake(engine);
    expect(swing).toBe(hitTick + VARDORVIS_FIRST_SWING_AFTER_HIT_TICKS);
    expect(engine.getEncounterSnapshot()).toMatchObject({
      state: { nextAxeWaveTick: null },
    });
    engine.advanceTick(BESIDE_BOSS_TILE);
    const snapshot = engine.getEncounterSnapshot();
    expect(snapshot?.kind === 'vardorvis' && snapshot.state.nextAxeWaveTick).toBe(
      swing + FIRST_AXE_WAVE_AFTER_SWING_TICKS,
    );
  });

  it('applies a phase picked at tick zero, as the start screen does before the run starts', () => {
    const engine = createRun('full');
    engine.setMechanicsConfig({ infiniteHealth: true, [VARDORVIS_START_PHASE_KEY]: 'pairs' });
    expect(boss(engine).vitals.hp).toBe(699);
    engine.setMechanicsConfig({ infiniteHealth: true, [VARDORVIS_START_PHASE_KEY]: '25%' });
    expect(boss(engine).vitals.hp).toBe(350);
    expect(boss(engine).formulaStats?.levels.strength).toBe(scaledVardorvisLevels(350).strength);
  });

  it('throws three or four axes on every wave of an enrage start, the first included, never the two of a fresh fight', () => {
    for (const seed of [71, 72, 73, 74, 75, 76]) {
      const engine = createRun('enrage', seed);
      engine.applyAction({ type: 'protectionPrayer', prayer: PrayerType.ProtectMelee });
      wake(engine);
      const { tendrils } = watchSpawns(engine, 120, vardorvisStartHp('enrage'));
      expect(tendrils.size, `seed ${seed}`).toBeGreaterThan(0);
      for (const [tick, count] of tendrils) expect([3, 4], `seed ${seed} wave ${tick}`).toContain(count);
    }
  });

  it('opens an enrage start with the first head pair on his first swing and pairs on nearly every swing after it', () => {
    for (const seed of [71, 72, 73]) {
      const engine = createRun('enrage', seed);
      engine.applyAction({ type: 'protectionPrayer', prayer: PrayerType.ProtectMelee });
      const { swing } = wake(engine);
      const end = swing + 40;
      const { heads } = watchSpawns(engine, end, vardorvisStartHp('enrage'));
      // His first swing is his first below 1,134, so it carries the first volley, though not yet enraged; from his next attack a pair rides each swing on a draw of 8/9. A pair launched on the last tick watched has its second head after it.
      expect([heads.get(swing), heads.get(swing + 1)], `seed ${seed}`).toEqual([1, 1]);
      const ticks = [...heads.keys()].sort((a, b) => a - b);
      expect(ticks.length, `seed ${seed}`).toBeGreaterThanOrEqual(5);
      for (const tick of ticks.slice(1).filter((tick) => tick < end))
        expect(heads.has(tick + 1) || heads.has(tick - 1), `seed ${seed} ${tick}`).toBe(true);
    }
  });

  it('throws three or four axes from the first wave of a heads start, as he has taken over 20 damage', () => {
    for (const seed of [71, 72, 73, 74]) {
      const engine = createRun('heads', seed);
      engine.applyAction({ type: 'protectionPrayer', prayer: PrayerType.ProtectMelee });
      wake(engine);
      const { tendrils } = watchSpawns(engine, 60, vardorvisStartHp('heads'));
      expect(tendrils.size, `seed ${seed}`).toBeGreaterThan(0);
      for (const count of tendrils.values()) expect([3, 4]).toContain(count);
    }
  });

  it('sends heads from the first waves of a heads start, singles above 700 and pairs below it', () => {
    const cases: [Phase, number][] = [
      ['heads', 1],
      ['pairs', 2],
      ['enrage', 2],
    ];
    for (const [phase, perVolley] of cases) {
      for (const seed of [71, 72, 73, 74]) {
        const engine = createRun(phase, seed);
        engine.applyAction({ type: 'protectionPrayer', prayer: PrayerType.ProtectMelee });
        const { swing } = wake(engine);
        // His first swing below 1,134 carries the first volley.
        const { heads } = watchSpawns(engine, swing + FIRST_AXE_WAVE_AFTER_SWING_TICKS + 30, vardorvisStartHp(phase));
        expect(heads.size, `${phase} seed ${seed}`).toBeGreaterThan(0);
        const ticks = [...heads.keys()].sort((a, b) => a - b);
        if (perVolley === 1) {
          expect([...heads.values()].every((count) => count === 1)).toBe(true);
          expect(ticks.every((tick, i) => i === 0 || tick - ticks[i - 1] > 1)).toBe(true);
        } else {
          expect(ticks[1], `${phase} seed ${seed}`).toBe(ticks[0] + 1);
        }
      }
    }
  });

  it('sends no head and no Strangle from a full start before he drops below 1,134', () => {
    const engine = createRun('full');
    engine.applyAction({ type: 'protectionPrayer', prayer: PrayerType.ProtectMelee });
    wake(engine);
    const { heads } = watchSpawns(engine, 120);
    expect(boss(engine).vitals.hp).toBeGreaterThanOrEqual(HEAD_START_HP);
    expect(heads.size).toBe(0);
  });

  it.each(
    VARDORVIS_START_PHASES.map(({ value }) => value),
  )('reproduces the first 200 ticks of a %s start from a fixed seed', (phase) => {
    const trace = () => {
      const engine = createRun(phase, 4242);
      engine.applyAction({ type: 'protectionPrayer', prayer: PrayerType.ProtectMelee });
      engine.setAttackTarget(VARDORVIS_ID);
      const lines: string[] = [];
      while (engine.currentTick < 200) {
        engine.advanceTick(BESIDE_BOSS_TILE);
        const state = engine.getState();
        lines.push(
          JSON.stringify([
            engine.currentTick,
            state.playerHP,
            state.npcs.map(({ id, position, hp }) => [id, position, hp]),
            engine.getEncounterSnapshot(),
          ]),
        );
      }
      return lines;
    };
    const first = trace();
    expect(first).toHaveLength(200);
    expect(trace()).toEqual(first);
  });

  it('rescales his levels when a practice preset sets his health', () => {
    const engine = createRun('full');
    engine.applyBossHpPreset(279);
    const npc = boss(engine);
    expect(npc.vitals.hp).toBe(279);
    const { strength, defence } = scaledVardorvisLevels(279);
    expect(npc.formulaStats?.levels).toMatchObject({ strength, defence });
  });
});
