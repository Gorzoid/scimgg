import { z } from 'zod';
import type { NpcActor } from '../../core/actors/NpcActor';
import type { PlayerActor } from '../../core/actors/PlayerActor';
import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import type { TargetHitParams, TargetHitResolution } from '../../core/combat/CombatSystem';
import { chebyshevDistanceToRect } from '../../core/combat/distance';
import { lookupPrayerMultipliersFromState } from '../../core/combat/formulaInputs';
import { npcFormulaActor, playerFormulaActor } from '../../core/combat/npcAttackRequest';
import { resolveNpcAttack } from '../../core/combat/npcAttackResolution';
import { getArenaAllowUnboundedFallback, setArenaConfig } from '../../core/constants';
import type { EncounterCommand } from '../../core/encounters/commands';
import type { EncounterOutcome } from '../../core/encounters/outcome';
import type { EncounterSnapshotContext, GreatOlmSnapshot } from '../../core/encounters/snapshot';
import type {
  Encounter,
  EncounterCommandContext,
  EncounterCommandResult,
  EncounterCompletionOwnership,
  EncounterContext,
  EncounterEngineRules,
  EncounterNpcDefeat,
  EncounterPlayerAttackContext,
  EncounterPlayerAttackInfo,
  EncounterPlayerAttackResolvedContext,
  EncounterPlayerAttackStartedInfo,
  EncounterRunStartContext,
  EnvironmentalDamage,
} from '../../core/encounters/types';
import {
  type EncounterClipCue,
  type EncounterGraphicCue,
  emitEncounterVisual,
  encounterVisual,
  type NpcProjectileCue,
  type NpcVisualTarget,
} from '../../core/events/encounterVisual';
import type { TickEvents } from '../../core/events/TickEvents';
import { NpcDefinitionCollection } from '../../core/npcs';
import { mulberry32 } from '../../core/rng';
import { withStatCurrent } from '../../core/statLevels';
import {
  createOlmHeadActor,
  createOlmLeftClawActor,
  createOlmRightClawActor,
  olmHeadDefinition,
  olmLeftClawDefinition,
  olmRightClawDefinition,
} from '../../npcs/olm/actors';
import {
  OLM_HEAD_ACTOR_ID,
  OLM_LEFT_CLAW_ACTOR_ID,
  OLM_RIGHT_CLAW_ACTOR_ID,
  OLM_SEQS,
  OLM_SPOTANIMS,
} from '../../npcs/olm/constants';
import { actorVisualTarget, npcProjectileSource } from '../../npcs/projectileCue';
import { type Coordinate, type MechanicsConfig, PrayerType } from '../../types/simulation';
import type { GreatOlmEncounterCommand } from './commands';
import {
  buildOlmArenaConfig,
  GREAT_OLM_KIND,
  isInOlmFov,
  lateralOffset,
  OLM_ARENA_RECT,
  OLM_CYCLE_STEP,
  OLM_NPC_SPAWNS,
  OLM_PHASE_ANIM_EVENT,
  OLM_PLAYER_START,
  type OlmCycleStep,
  type OlmHeadDirection,
  type OlmPhase,
  type OlmSide,
  type OlmSidePreference,
  olmHeadAttackSeq,
  olmHeadIdleSeq,
  olmHeadTurnSeq,
  type PrayerSphereType,
} from './constants';
import { buildGreatOlmControls, OLM_SIDE_KEY, OLM_START_PHASE_KEY } from './controls';
import type { GreatOlmPublicState } from './snapshot';

const seedsSchema = z.object({ encounterSeed: z.number().int().min(0).max(0xffffffff) }).strict();

const ALL_SPHERES: readonly PrayerSphereType[] = ['magic', 'range', 'melee'];

/** Solo standard auto max hit (33 unprayed, 80% reduced on correct prayer; https://oldschool.runescape.wiki/w/Great_Olm#Standard_Attacks). */
const OLM_AUTO_MAX_HIT = 33;
/** Left Claw clenches after taking >= 30 melee damage within 8 ticks while Right Claw lives (https://oldschool.runescape.wiki/w/Great_Olm#Claw_mechanics). */
const OLM_CLENCH_DAMAGE_THRESHOLD = 30;
const OLM_CLENCH_WINDOW_TICKS = 8;
/** Left Claw clench duration (44 ticks / 26.4 s; https://oldschool.runescape.wiki/w/Great_Olm#Claw_mechanics). */
const OLM_CLENCH_DURATION_TICKS = 44;
/** Phase 3 single-claw revive window (34 ticks / 20.4 s; corroborated by RuneLogs captures). */
const OLM_CRIPPLE_DURATION_TICKS = 34;
/** Fall-to-rise gap (35 ticks; 44t invariant fall -> firstAction across RSProx captures). */
const OLM_TRANSITION_DURATION_TICKS = 35;
/** Rise animation lock duration (5 ticks; RSProx captures + cache 2772 seqs 7335/7383). */
const OLM_RISING_DURATION_TICKS = 5;
/** Prayer Sphere flight time in solo (6 ticks / 180 cycles; RSProx captures + https://oldschool.runescape.wiki/w/Great_Olm#Standard_Attacks). */
const OLM_PRAYER_SPHERE_DELAY_TICKS = 6;
/** Minimum cooldown between Prayer Sphere rolls (simulator policy: exact server CD is not documented on the Wiki). */
const OLM_PRAYER_SPHERE_COOLDOWN_TICKS = 20;
const CYCLES_PER_TICK = 30;

interface PendingPrayerSphere {
  readonly sphere: PrayerSphereType;
  readonly impactTick: number;
}

interface VisualBatch {
  readonly animations: EncounterClipCue[];
  readonly projectiles: NpcProjectileCue[];
  readonly graphics: EncounterGraphicCue[];
}

interface PartAnimState {
  seqId: number;
  seqStartTick: number;
  returnTick: number | null;
  returnSeqId: number | null;
}

const createVisualBatch = (): VisualBatch => ({ animations: [], projectiles: [], graphics: [] });

function emitGameMessage(tickEvents: TickEvents, text: string, color?: string): void {
  tickEvents.emit({
    type: 'game_message',
    kind: 'game',
    segments: [color ? { text, color } : { text }],
  });
}

function createPartAnim(seqId: number, seqStartTick = 0): PartAnimState {
  return { seqId, seqStartTick, returnTick: null, returnSeqId: null };
}

function parseStartPhase(value: unknown): OlmPhase {
  if (value === '2') return 2;
  if (value === '3') return 3;
  if (value === 'head') return 'head';
  return 1;
}

function parseSidePreference(value: unknown): OlmSidePreference {
  if (value === 'west' || value === 'random') return value;
  return 'east';
}

export class GreatOlmEncounter implements Encounter {
  readonly kind = GREAT_OLM_KIND;
  readonly runStartMechanicsKeys = [OLM_START_PHASE_KEY, OLM_SIDE_KEY, 'olmMageHandDead'] as const;

  private encounterSeed: number;
  private random: () => number;
  private outcome: EncounterOutcome = { phase: 'active' };
  private readonly definitions = new NpcDefinitionCollection([
    olmHeadDefinition.register(undefined),
    olmLeftClawDefinition.register(undefined),
    olmRightClawDefinition.register(undefined),
  ]);

  // Run configuration (from mechanics)
  private startPhaseOption: OlmPhase = 1;
  private sidePreference: OlmSidePreference = 'east';
  private startWithMageHandDead = false;

  // Encounter state
  private phase: OlmPhase = 1;
  private side: OlmSide = 'east';
  private headDirection: OlmHeadDirection = 'MIDDLE';
  private cycleStep: OlmCycleStep = OLM_CYCLE_STEP.AUTO_1;
  private shiftedAuto = false;
  private headActionTimer = 4;
  /** Non-splash hit registered on Olm's LEFT side (Right Claw / Mage hand) since the last 4-tick check. */
  private leftSideHit = false;
  /** Non-splash hit registered on Olm's RIGHT side (Left Claw / Melee hand) since the last 4-tick check. */
  private rightSideHit = false;
  private lastAutoStyle: 'magic' | 'range' = 'magic';

  private transitionTicks = 0;
  private risingTicks = 0;
  private isComplete = false;

  // Body part logical states & LOC animations
  private headState: 'active' | 'hidden' | 'fallen' = 'active';
  private headAnim: PartAnimState = createPartAnim(OLM_SEQS.headNormal.idleMiddle);

  private leftClawState: 'active' | 'clenched' | 'crippled' | 'defeated' | 'hidden' = 'active';
  private leftClawClenchTicks = 0;
  private leftClawCrippleTicks = 0;
  private leftClawRecentMeleeDamage: number[] = [];
  private leftClawAnim: PartAnimState = createPartAnim(OLM_SEQS.leftClaw.idle);

  private rightClawState: 'active' | 'crippled' | 'defeated' | 'hidden' = 'active';
  private rightClawCrippleTicks = 0;
  private rightClawAnim: PartAnimState = createPartAnim(OLM_SEQS.rightClaw.idle);

  // Cooldowns & pending prayer spheres
  private prayerSphereCooldown = 0;
  private pendingSpheres: PendingPrayerSphere[] = [];

  constructor(encounterSeed = Math.floor(Math.random() * 0x100000000)) {
    this.encounterSeed = seedsSchema.parse({ encounterSeed }).encounterSeed;
    this.random = mulberry32(this.encounterSeed);
    this.initializeFreshState(0);
  }

  getDefaultPlayerStart(): Coordinate {
    return [...OLM_PLAYER_START];
  }

  getIntroConfig(): null {
    return null;
  }

  getNpcDefinitions(): NpcDefinitionCollection {
    return this.definitions;
  }

  getDefaultMechanicsConfig(): Partial<MechanicsConfig> {
    return { ...buildGreatOlmControls().defaultMechanicsConfig };
  }

  getArenaConfig(): ArenaConfig {
    return buildOlmArenaConfig(this.transitionTicks > 0 ? null : this.side);
  }

  refineArenaConfig(): ArenaConfig {
    return this.getArenaConfig();
  }

  getOutcome(): EncounterOutcome {
    return this.outcome;
  }

  getNpcDamageSourceLabel(sourceId?: string): string {
    if (sourceId === OLM_LEFT_CLAW_ACTOR_ID) return 'GreatOlmLeftClaw';
    if (sourceId === OLM_RIGHT_CLAW_ACTOR_ID) return 'GreatOlmRightClaw';
    return 'GreatOlm';
  }

  getSeeds(): Record<string, unknown> {
    return { encounterSeed: this.encounterSeed };
  }

  reset(seeds?: Record<string, unknown>): void {
    if (seeds !== undefined) {
      this.encounterSeed = seedsSchema.parse(seeds).encounterSeed;
    } else {
      this.encounterSeed = Math.floor(Math.random() * 0x100000000);
    }
    this.random = mulberry32(this.encounterSeed);
    this.outcome = { phase: 'active' };
    this.initializeFreshState(0);
    this.reinstallArenaConfig();
  }

  configureRunStart(mechanics: Readonly<Partial<MechanicsConfig>>, ctx?: EncounterRunStartContext): void {
    this.startPhaseOption = parseStartPhase(mechanics[OLM_START_PHASE_KEY]);
    this.sidePreference = parseSidePreference(mechanics[OLM_SIDE_KEY]);
    this.startWithMageHandDead = mechanics.olmMageHandDead === true;

    this.random = mulberry32(this.encounterSeed);
    this.outcome = { phase: 'active' };
    this.initializeFreshState(0);
    this.reinstallArenaConfig();

    if (ctx) {
      for (const npc of ctx.world.getNpcs()) {
        ctx.despawnNpc(npc.id);
      }
      for (const npc of this.createNpcs()) {
        ctx.spawnNpc(npc);
      }
    }
  }

  createNpcs(): NpcActor[] {
    return this.buildWallNpcs(this.phase !== 'head', this.phase !== 'head' && !this.startWithMageHandDead, 0);
  }

  private buildWallNpcs(includeLeftClaw: boolean, includeRightClaw: boolean, addedTick: number): NpcActor[] {
    const spawns = OLM_NPC_SPAWNS[this.side];
    const actors = [createOlmHeadActor({ position: spawns.head, facingAngle: spawns.facingAngle, addedTick })];
    if (includeLeftClaw) {
      actors.push(createOlmLeftClawActor({ position: spawns.leftClaw, facingAngle: spawns.facingAngle, addedTick }));
    }
    if (includeRightClaw) {
      actors.push(createOlmRightClawActor({ position: spawns.rightClaw, facingAngle: spawns.facingAngle, addedTick }));
    }
    return actors;
  }

  private resetCycleState(): void {
    this.headDirection = 'MIDDLE';
    this.cycleStep = OLM_CYCLE_STEP.AUTO_1;
    this.shiftedAuto = false;
    this.headActionTimer = 4;
    this.leftSideHit = false;
    this.rightSideHit = false;
  }

  private resetClawTimers(): void {
    this.leftClawClenchTicks = 0;
    this.leftClawCrippleTicks = 0;
    this.leftClawRecentMeleeDamage = [];
    this.rightClawCrippleTicks = 0;
  }

  private initPartStatesForPhase(tick: number, mageHandDead: boolean): void {
    const empowered = this.isEmpowered();
    this.headState = 'active';
    this.headAnim = createPartAnim(olmHeadIdleSeq('MIDDLE', empowered), tick);

    if (this.phase === 'head') {
      this.leftClawState = 'defeated';
      this.rightClawState = 'defeated';
      this.leftClawAnim = createPartAnim(OLM_SEQS.leftClaw.hidden, tick);
      this.rightClawAnim = createPartAnim(OLM_SEQS.rightClaw.hidden, tick);
    } else {
      this.rightClawState = mageHandDead ? 'defeated' : 'active';
      this.rightClawAnim = createPartAnim(mageHandDead ? OLM_SEQS.rightClaw.hidden : OLM_SEQS.rightClaw.idle, tick);
      this.leftClawState = 'active';
      this.leftClawAnim = createPartAnim(this.leftClawIdleSeq(), tick);
    }
    this.resetClawTimers();
  }

  private initializeFreshState(tick: number): void {
    this.phase = this.startPhaseOption;
    this.side = this.chooseSide();
    this.resetCycleState();
    this.lastAutoStyle = this.random() < 0.5 ? 'magic' : 'range';

    this.transitionTicks = 0;
    this.risingTicks = 0;
    this.isComplete = false;

    this.resetCooldowns();
    this.clearAllHazardState();
    this.initPartStatesForPhase(tick, this.startWithMageHandDead);
  }

  private resetCooldowns(): void {
    this.prayerSphereCooldown = 0;
  }

  private clearAllHazardState(): void {
    this.pendingSpheres = [];
  }

  private isEmpowered(): boolean {
    return this.phase === 3 || this.phase === 'head';
  }

  private chooseSide(): OlmSide {
    if (this.sidePreference === 'east') return 'east';
    if (this.sidePreference === 'west') return 'west';
    return this.random() < 0.5 ? 'east' : 'west';
  }

  private reinstallArenaConfig(): void {
    setArenaConfig(this.getArenaConfig(), getArenaAllowUnboundedFallback());
  }

  private setPartOneShotAnim(
    anim: PartAnimState,
    seqId: number,
    tick: number,
    durationTicks: number,
    idleSeqId: number,
  ): void {
    anim.seqId = seqId;
    anim.seqStartTick = tick;
    anim.returnTick = tick + durationTicks;
    anim.returnSeqId = idleSeqId;
  }

  private setPartIdleAnim(anim: PartAnimState, seqId: number, tick: number): void {
    anim.seqId = seqId;
    anim.seqStartTick = tick;
    anim.returnTick = null;
    anim.returnSeqId = null;
  }

  private tickPartAnimReturn(anim: PartAnimState, tick: number): void {
    if (anim.returnTick !== null && tick >= anim.returnTick && anim.returnSeqId !== null) {
      anim.seqId = anim.returnSeqId;
      anim.seqStartTick = tick;
      anim.returnTick = null;
      anim.returnSeqId = null;
    }
  }

  getEngineRules(): EncounterEngineRules {
    return {
      multiCombat: true,
      validateAttack: () => {
        if (this.transitionTicks > 0 || this.isComplete) return false;
        return null;
      },
      resolveTargetHitDamage: (params, _ctx) => this.resolvePlayerHitOnOlm(params),
    };
  }

  private resolvePlayerHitOnOlm(params: TargetHitParams): TargetHitResolution {
    if (this.transitionTicks > 0 || this.isComplete) {
      return { kind: 'damage', damage: 0, blockStatDrains: true };
    }

    const { target, style, damage } = params;

    if (target.id === OLM_HEAD_ACTOR_ID) {
      if (this.phase !== 'head') {
        return { kind: 'damage', damage: 0, blockStatDrains: true };
      }
      const adjusted = style === 'range' ? damage : Math.floor(damage / 3);
      return { kind: 'damage', damage: adjusted };
    }

    if (target.id === OLM_LEFT_CLAW_ACTOR_ID) {
      if (this.leftClawState === 'clenched') {
        return { kind: 'damage', damage: 0, blockStatDrains: true };
      }
      if (this.leftClawState !== 'active') {
        return { kind: 'damage', damage: 0, blockStatDrains: true };
      }
      const adjusted = style === 'melee' ? damage : Math.floor(damage / 3);
      return { kind: 'damage', damage: adjusted };
    }

    if (target.id === OLM_RIGHT_CLAW_ACTOR_ID) {
      if (this.rightClawState !== 'active') {
        return { kind: 'damage', damage: 0, blockStatDrains: true };
      }
      const adjusted = style === 'magic' ? damage : Math.floor(damage / 3);
      return { kind: 'damage', damage: adjusted, blockStatDrains: true };
    }

    return { kind: 'damage', damage };
  }

  onPlayerAttackResolved(info: EncounterPlayerAttackInfo, ctx: EncounterPlayerAttackResolvedContext): void {
    if (this.transitionTicks > 0 || this.isComplete || info.effectiveDamage <= 0) return;

    if (info.targetId === OLM_LEFT_CLAW_ACTOR_ID && this.leftClawState === 'active' && info.attackType === 'melee') {
      if (this.leftClawRecentMeleeDamage.length === 0) {
        this.leftClawRecentMeleeDamage.push(0);
      }
      this.leftClawRecentMeleeDamage[this.leftClawRecentMeleeDamage.length - 1] += info.effectiveDamage;

      // Clench check: Phases 1 & 2 only, while Right Claw is alive, >= 30 melee damage in 8 ticks.
      if ((this.phase === 1 || this.phase === 2) && this.rightClawState === 'active' && info.hpAfter > 0) {
        const rollingTotal = this.leftClawRecentMeleeDamage.reduce((sum, d) => sum + d, 0);
        if (rollingTotal >= OLM_CLENCH_DAMAGE_THRESHOLD) {
          this.triggerLeftClawClench(info.tick, ctx.tickEvents);
        }
      }
    }
  }

  onPlayerAttackStarted(info: EncounterPlayerAttackStartedInfo, ctx: EncounterPlayerAttackContext): void {
    if (info.targetId === OLM_HEAD_ACTOR_ID && this.phase !== 'head') {
      emitGameMessage(ctx.tickEvents, "The Great Olm's head is protected while its claws remain!");
      return;
    }

    if (this.transitionTicks > 0 || this.isComplete) return;

    // Project Rebalance boosts an accurate player roll of 0 to 1 damage (CombatSystem.ts),
    // while off-style hits on a claw are divided by 3 (floor(damage / 3)).
    if (!info.accurate) return;
    const baseHit = Math.max(1, info.rolledDamage);

    if (info.targetId === OLM_RIGHT_CLAW_ACTOR_ID && this.rightClawState === 'active') {
      const effectiveHit = info.attackType === 'magic' ? baseHit : Math.floor(baseHit / 3);
      if (effectiveHit > 0) this.leftSideHit = true;
    } else if (info.targetId === OLM_LEFT_CLAW_ACTOR_ID && this.leftClawState === 'active') {
      const effectiveHit = info.attackType === 'melee' ? baseHit : Math.floor(baseHit / 3);
      if (effectiveHit > 0) this.rightSideHit = true;
    }
  }

  resolveHazards(): EnvironmentalDamage[] {
    return [];
  }

  private livePlayerPos(ctx: EncounterContext): Coordinate {
    return ctx.world.getPlayer()?.position ?? ctx.playerPos;
  }

  /**
   * Run Olm's boss cycle in Band 3 (NPC band, before Band 4 player movement/drag and attacks),
   * matching live OSRS turn order: head turning and attacks on tick T evaluate the player's
   * start-of-tick position and prior-tick claw hits before any same-tick drag or step executes.
   */
  completeNpcBand(ctx: EncounterContext, mechanics: Partial<MechanicsConfig>): EnvironmentalDamage[] {
    if (this.isComplete) return [];

    const player = ctx.world.getPlayer();
    if (!player) return [];

    const damages: EnvironmentalDamage[] = [];
    const visuals = createVisualBatch();

    // Advance one-shot LOC animations back to idle when their window finishes.
    this.tickPartAnimReturn(this.headAnim, ctx.tick);
    this.tickPartAnimReturn(this.leftClawAnim, ctx.tick);
    this.tickPartAnimReturn(this.rightClawAnim, ctx.tick);

    // Advance rolling 8-tick melee damage window for Left Claw clench detection.
    if (this.leftClawState === 'active') {
      this.leftClawRecentMeleeDamage.push(0);
      while (this.leftClawRecentMeleeDamage.length > OLM_CLENCH_WINDOW_TICKS) {
        this.leftClawRecentMeleeDamage.shift();
      }
    }

    // Step claw clench / cripple timers.
    this.stepClawTimers(ctx);

    // Decrement prayer sphere cooldown.
    if (this.prayerSphereCooldown > 0) this.prayerSphereCooldown--;

    // Step phase transitions, rising lock, or 4-tick action cycle.
    if (this.transitionTicks > 0) {
      this.transitionTicks--;
      if (this.transitionTicks <= 0) {
        this.completePhaseTransition(ctx);
      }
    } else if (this.risingTicks > 0) {
      this.risingTicks--;
      if (this.risingTicks === 0) {
        this.headActionTimer = 4;
      }
    } else if (mechanics.olmAttacks !== false) {
      this.headActionTimer--;
      if (this.headActionTimer <= 0) {
        this.headActionTimer = 4;
        this.performFourTickAction(ctx, visuals);
      }
    }

    emitEncounterVisual(ctx.tickEvents, visuals);
    return damages;
  }

  processPostTick(ctx: EncounterContext, mechanics: Partial<MechanicsConfig>): EnvironmentalDamage[] {
    if (this.isComplete) return [];

    const damages: EnvironmentalDamage[] = [];
    const visuals = createVisualBatch();
    const player = ctx.world.getPlayer();
    if (!player) return [];

    // Resolve delayed Prayer Spheres.
    this.stepPendingSpheres(ctx, mechanics, damages, visuals);

    emitEncounterVisual(ctx.tickEvents, visuals);
    return damages;
  }

  onNpcDefeated(defeat: EncounterNpcDefeat, ctx: EncounterContext, ownership: EncounterCompletionOwnership): void {
    if (this.isComplete || this.transitionTicks > 0) return;

    if (defeat.npcId === OLM_HEAD_ACTOR_ID && this.phase === 'head') {
      this.completeVictory(defeat.tick, ctx, ownership);
      return;
    }

    if (defeat.npcId === OLM_LEFT_CLAW_ACTOR_ID) {
      this.handleClawDefeated('left', defeat.tick, ctx);
    } else if (defeat.npcId === OLM_RIGHT_CLAW_ACTOR_ID) {
      this.handleClawDefeated('right', defeat.tick, ctx);
    }
  }

  executeCommand(command: EncounterCommand, ctx: EncounterCommandContext): EncounterCommandResult | undefined {
    if (command.encounter !== GREAT_OLM_KIND) return undefined;
    const cmd = command as GreatOlmEncounterCommand;
    const visuals = createVisualBatch();
    const head = ctx.world.getNpc(OLM_HEAD_ACTOR_ID);

    switch (cmd.type) {
      case 'trigger-prayer-sphere': {
        const player = ctx.world.getPlayer();
        if (head && player) {
          this.pendingSpheres.push({ sphere: cmd.sphere, impactTick: ctx.tick + 6 });
          this.emitSphereProjectile(head, player, cmd.sphere, visuals);
        }
        return { gameEvents: this.buildVisualEvents(visuals) };
      }
      case 'jump-phase': {
        this.jumpToPhase(cmd.phase, ctx);
        return { gameEvents: [] };
      }
      default:
        return undefined;
    }
  }

  private buildVisualEvents(visuals: VisualBatch): NonNullable<EncounterCommandResult['gameEvents']> {
    if (visuals.graphics.length === 0 && visuals.projectiles.length === 0 && visuals.animations.length === 0) {
      return [];
    }
    return [encounterVisual(visuals)];
  }

  private jumpToPhase(targetPhase: OlmPhase, ctx: EncounterCommandContext): void {
    this.clearAllHazardState();
    this.resetCooldowns();
    this.transitionTicks = 0;
    this.risingTicks = 0;
    this.isComplete = false;
    this.phase = targetPhase;
    this.resetCycleState();

    for (const npc of ctx.world.getNpcs()) {
      ctx.despawnNpc(npc.id);
    }

    this.initPartStatesForPhase(ctx.tick, false);
    const hasClaws = targetPhase !== 'head';
    for (const npc of this.buildWallNpcs(hasClaws, hasClaws, ctx.tick)) {
      ctx.spawnNpc(npc);
    }

    this.reinstallArenaConfig();
  }

  private performFourTickAction(ctx: EncounterContext, visuals: VisualBatch): void {
    const head = ctx.world.getNpc(OLM_HEAD_ACTOR_ID);
    const player = ctx.world.getPlayer();
    if (!head || !head.alive || !player || !player.alive) return;

    const visible = isInOlmFov(this.headDirection, this.side, ctx.playerPos);
    const s = lateralOffset(this.side, ctx.playerPos[1]);
    const empowered = this.isEmpowered();
    const leftHit = this.leftSideHit;
    const rightHit = this.rightSideHit;

    const step = this.cycleStep;
    this.cycleStep = ((this.cycleStep + 1) % 4) as OlmCycleStep;

    // Case A: Player outside current LOS -> turn toward player (no attack).
    // Turning on AUTO_1 or AUTO_2 sets shiftedAuto = true for catchup on the following NULL slot.
    if (!visible) {
      const oldDir = this.headDirection;
      let newDir: OlmHeadDirection;
      if (oldDir === 'MIDDLE' || !isInOlmFov('MIDDLE', this.side, ctx.playerPos)) {
        newDir = s < 0 ? 'LEFT' : 'RIGHT';
      } else if (oldDir === 'RIGHT' && leftHit) {
        newDir = 'LEFT';
      } else if (oldDir === 'LEFT' && rightHit) {
        newDir = 'RIGHT';
      } else {
        newDir = 'MIDDLE';
      }
      this.headDirection = newDir;
      this.setPartOneShotAnim(
        this.headAnim,
        olmHeadTurnSeq(oldDir, newDir, empowered),
        ctx.tick,
        2,
        olmHeadIdleSeq(newDir, empowered),
      );
      this.shiftedAuto = step === OLM_CYCLE_STEP.AUTO_1 || step === OLM_CYCLE_STEP.AUTO_2;
      this.leftSideHit = false;
      this.rightSideHit = false;
      return;
    }

    // Case B: Player inside current LOS.
    const isAuto =
      step === OLM_CYCLE_STEP.AUTO_1 ||
      step === OLM_CYCLE_STEP.AUTO_2 ||
      ((step === OLM_CYCLE_STEP.NULL_1 || step === OLM_CYCLE_STEP.NULL_2) && this.shiftedAuto);
    this.shiftedAuto = false;

    if (isAuto) {
      // Preserve pending claw hits across auto slots so a subsequent NULL turn check can react.
      this.setPartOneShotAnim(
        this.headAnim,
        olmHeadAttackSeq(this.headDirection, empowered),
        ctx.tick,
        2,
        olmHeadIdleSeq(this.headDirection, empowered),
      );
      if (!this.tryFirePrayerSphere(head, player, ctx, visuals)) {
        this.fireStandardAutoAttack(head, player, ctx, visuals);
      }
      return;
    }

    // Non-auto visible NULL slot: apply free-slot claw-hit turning (from MIDDLE or center s = 0) and Head-phase return.
    this.leftSideHit = false;
    this.rightSideHit = false;

    const oldDir = this.headDirection;
    let newDir: OlmHeadDirection = oldDir;
    if (oldDir === 'MIDDLE') {
      if (leftHit && s <= 0) {
        newDir = 'LEFT';
      } else if (rightHit && s >= 0) {
        newDir = 'RIGHT';
      }
    } else if (oldDir === 'RIGHT') {
      if (leftHit && s === 0) {
        newDir = 'LEFT';
      } else if (this.phase === 'head' && !rightHit && Math.abs(s) <= 2) {
        newDir = 'MIDDLE';
      }
    } else if (oldDir === 'LEFT') {
      if (rightHit && s === 0) {
        newDir = 'RIGHT';
      } else if (this.phase === 'head' && !leftHit && Math.abs(s) <= 2) {
        newDir = 'MIDDLE';
      }
    }
    if (newDir !== oldDir) {
      this.headDirection = newDir;
      this.setPartOneShotAnim(
        this.headAnim,
        olmHeadTurnSeq(oldDir, newDir, empowered),
        ctx.tick,
        2,
        olmHeadIdleSeq(newDir, empowered),
      );
    }
  }

  private leftClawIdleSeq(): number {
    return this.rightClawState !== 'active' ? OLM_SEQS.leftClaw.crippledIdle : OLM_SEQS.leftClaw.idle;
  }

  private headProjectileStartHeight(): number {
    if (this.headDirection === 'LEFT') return 360;
    if (this.headDirection === 'RIGHT') return 355;
    return 340;
  }

  private computeAutoEndDelayCycles(dist: number): number {
    return 41 + 5 * Math.max(0, dist);
  }

  private impactTicksFromEndDelayCycles(endDelayCycles: number): number {
    return Math.max(1, Math.floor((endDelayCycles - 1) / CYCLES_PER_TICK));
  }

  private pushHeadProjectile(
    visuals: VisualBatch,
    head: NpcActor,
    spotAnimId: number,
    target: NpcVisualTarget,
    endDelayCycles: number,
    endHeight = 0,
    slope = 5,
  ): void {
    visuals.projectiles.push({
      spotAnimId,
      sourcePosition: npcProjectileSource(head),
      target,
      startDelayCycles: 32,
      endDelayCycles,
      slope,
      startOffset: 0,
      startHeight: this.headProjectileStartHeight(),
      endHeight,
    });
  }

  private fireStandardAutoAttack(
    head: NpcActor,
    player: PlayerActor,
    ctx: EncounterContext,
    visuals: VisualBatch,
  ): void {
    const style: 'magic' | 'range' =
      this.random() < 0.8 ? this.lastAutoStyle : this.lastAutoStyle === 'magic' ? 'range' : 'magic';
    this.lastAutoStyle = style;

    const formulaAttacker = npcFormulaActor(head);
    const roll = formulaAttacker
      ? resolveNpcAttack({
          attacker: formulaAttacker,
          target: playerFormulaActor(player),
          targetEquipmentStats: player.equipmentStats,
          targetPrayerMultipliers: lookupPrayerMultipliersFromState(player.activePrayer, player.boostPrayers),
          style: style === 'magic' ? 'magic' : 'ranged',
          random: this.random,
          maxHitOverride: OLM_AUTO_MAX_HIT,
        })
      : { accuracySucceeded: false, rolledDamage: 0 };

    const dist = chebyshevDistanceToRect(
      ctx.playerPos[0],
      ctx.playerPos[1],
      head.position[0],
      head.position[1],
      head.size,
    );
    const endDelayCycles = this.computeAutoEndDelayCycles(dist);
    const impactDelayTicks = this.impactTicksFromEndDelayCycles(endDelayCycles);

    ctx.queueNpcHit?.({
      attackerId: head.id,
      targetId: player.id,
      style,
      attackKind: style === 'magic' ? 'magic_shadow' : 'range_arrow',
      rolledDamage: roll.rolledDamage,
      accuracySucceeded: roll.accuracySucceeded,
      impactDelayTicks,
      // Protect from Magic / Missiles reduces Great Olm's standard auto to floor(raw * 0.20) = floor(raw / 5).
      prayerReduction: { type: 'reduce', value: 0.2 },
      prayerCheckAt: 'launch',
      sourceDeathPolicy: 'persist',
    });

    this.pushHeadProjectile(
      visuals,
      head,
      style === 'magic' ? OLM_SPOTANIMS.magicAuto : OLM_SPOTANIMS.rangeAuto,
      actorVisualTarget(player),
      endDelayCycles,
      160,
    );
  }

  private tryFirePrayerSphere(
    head: NpcActor,
    player: PlayerActor,
    ctx: EncounterContext,
    visuals: VisualBatch,
  ): boolean {
    const chance = this.phase === 'head' ? 0.5 : 1 / 3;
    if (this.random() >= chance) return false;
    if (this.prayerSphereCooldown > 0) return false;

    const sphere = ALL_SPHERES[Math.floor(this.random() * ALL_SPHERES.length)];
    this.firePrayerSphere(head, player, sphere, ctx, visuals);
    return true;
  }

  private firePrayerSphere(
    head: NpcActor,
    player: PlayerActor,
    sphere: PrayerSphereType,
    ctx: EncounterContext,
    visuals: VisualBatch,
  ): void {
    this.prayerSphereCooldown = OLM_PRAYER_SPHERE_COOLDOWN_TICKS;
    // Immediately drop active protection prayer on launch tick (https://oldschool.runescape.wiki/w/Great_Olm#Standard_Attacks).
    ctx.setProtectionPrayer?.(null);

    const text =
      sphere === 'magic'
        ? 'The Great Olm fires a sphere of magical power!'
        : sphere === 'range'
          ? 'The Great Olm fires a sphere of accuracy and dexterity!'
          : 'The Great Olm fires a sphere of aggression!';
    const color = sphere === 'magic' ? '#a855f7' : sphere === 'range' ? '#22c55e' : '#ef4444';
    emitGameMessage(ctx.tickEvents, text, color);

    this.pendingSpheres.push({ sphere, impactTick: ctx.tick + OLM_PRAYER_SPHERE_DELAY_TICKS });
    this.emitSphereProjectile(head, player, sphere, visuals);
  }

  private emitSphereProjectile(
    head: NpcActor,
    player: PlayerActor,
    sphere: PrayerSphereType,
    visuals: VisualBatch,
  ): void {
    const spotAnimId =
      sphere === 'magic'
        ? OLM_SPOTANIMS.magicSphere
        : sphere === 'range'
          ? OLM_SPOTANIMS.rangeSphere
          : OLM_SPOTANIMS.meleeSphere;
    this.pushHeadProjectile(
      visuals,
      head,
      spotAnimId,
      actorVisualTarget(player),
      OLM_PRAYER_SPHERE_DELAY_TICKS * CYCLES_PER_TICK,
      160,
    );
  }

  private triggerLeftClawClench(tick: number, tickEvents: TickEvents): void {
    if (this.leftClawState !== 'active') return;
    this.leftClawState = 'clenched';
    this.leftClawClenchTicks = OLM_CLENCH_DURATION_TICKS;
    this.leftClawRecentMeleeDamage = [];
    this.setPartOneShotAnim(this.leftClawAnim, OLM_SEQS.leftClaw.clench, tick, 2, OLM_SEQS.leftClaw.clenchedIdle);
    emitGameMessage(tickEvents, "The Great Olm's left claw clenches to protect itself temporarily.", '#f59e0b');
  }

  private stepClawTimers(ctx: EncounterContext): void {
    if (this.leftClawState === 'clenched') {
      this.leftClawClenchTicks--;
      if (this.leftClawClenchTicks <= 0) {
        this.leftClawState = 'active';
        this.leftClawClenchTicks = 0;
        this.leftClawRecentMeleeDamage = [];
        this.setPartOneShotAnim(this.leftClawAnim, OLM_SEQS.leftClaw.unclench, ctx.tick, 2, OLM_SEQS.leftClaw.idle);
        emitGameMessage(ctx.tickEvents, "The Great Olm's left claw unclenches.", '#22c55e');
      }
    }

    if (this.leftClawState === 'crippled' && this.phase === 3) {
      this.leftClawCrippleTicks--;
      if (this.leftClawCrippleTicks <= 0) {
        this.reviveClaw('left', ctx);
      }
    }

    if (this.rightClawState === 'crippled' && this.phase === 3) {
      this.rightClawCrippleTicks--;
      if (this.rightClawCrippleTicks <= 0) {
        this.reviveClaw('right', ctx);
      }
    }
  }

  private reviveClaw(hand: 'left' | 'right', ctx: EncounterContext): void {
    const spawns = OLM_NPC_SPAWNS[this.side];
    if (hand === 'left') {
      this.leftClawState = 'active';
      this.leftClawCrippleTicks = 0;
      this.leftClawRecentMeleeDamage = [];
      this.setPartOneShotAnim(this.leftClawAnim, OLM_SEQS.leftClaw.rise, ctx.tick, 3, OLM_SEQS.leftClaw.idle);
      if (ctx.world.getNpc(OLM_LEFT_CLAW_ACTOR_ID)) ctx.despawnNpc(OLM_LEFT_CLAW_ACTOR_ID);
      ctx.spawnNpc(
        createOlmLeftClawActor({
          position: spawns.leftClaw,
          facingAngle: spawns.facingAngle,
          addedTick: ctx.tick,
        }),
      );
    } else {
      this.rightClawState = 'active';
      this.rightClawCrippleTicks = 0;
      this.setPartOneShotAnim(this.rightClawAnim, OLM_SEQS.rightClaw.rise, ctx.tick, 3, OLM_SEQS.rightClaw.idle);
      if (this.leftClawState === 'active') {
        if (this.leftClawAnim.returnTick !== null) {
          this.leftClawAnim.returnSeqId = OLM_SEQS.leftClaw.idle;
        } else {
          this.setPartIdleAnim(this.leftClawAnim, OLM_SEQS.leftClaw.idle, ctx.tick);
        }
      }
      if (ctx.world.getNpc(OLM_RIGHT_CLAW_ACTOR_ID)) ctx.despawnNpc(OLM_RIGHT_CLAW_ACTOR_ID);
      ctx.spawnNpc(
        createOlmRightClawActor({
          position: spawns.rightClaw,
          facingAngle: spawns.facingAngle,
          addedTick: ctx.tick,
        }),
      );
    }
    emitGameMessage(ctx.tickEvents, 'The Great Olm restores its claw!', '#ef4444');
  }

  private handleClawDefeated(hand: 'left' | 'right', tick: number, ctx: EncounterContext): void {
    if (this.phase === 1 || this.phase === 2) {
      if (hand === 'left') {
        if (this.leftClawState === 'defeated') return;
        this.leftClawState = 'defeated';
        this.leftClawClenchTicks = 0;
        this.setPartOneShotAnim(this.leftClawAnim, OLM_SEQS.leftClaw.fall, tick, 3, OLM_SEQS.leftClaw.hidden);
        ctx.despawnNpc(OLM_LEFT_CLAW_ACTOR_ID);
      } else {
        if (this.rightClawState === 'defeated') return;
        this.rightClawState = 'defeated';
        this.setPartOneShotAnim(this.rightClawAnim, OLM_SEQS.rightClaw.fall, tick, 3, OLM_SEQS.rightClaw.hidden);
        ctx.despawnNpc(OLM_RIGHT_CLAW_ACTOR_ID);
        if (this.leftClawState === 'clenched') {
          this.leftClawState = 'active';
          this.leftClawClenchTicks = 0;
          this.leftClawRecentMeleeDamage = [];
          this.setPartOneShotAnim(
            this.leftClawAnim,
            OLM_SEQS.leftClaw.crippleFromClench,
            tick,
            3,
            OLM_SEQS.leftClaw.crippledIdle,
          );
        } else if (this.leftClawState === 'active') {
          this.setPartOneShotAnim(
            this.leftClawAnim,
            OLM_SEQS.leftClaw.crippleFromOpen,
            tick,
            3,
            OLM_SEQS.leftClaw.crippledIdle,
          );
        }
      }

      if (this.leftClawState === 'defeated' && this.rightClawState === 'defeated') {
        this.beginPhaseTransition(tick, ctx);
      }
      return;
    }

    if (this.phase === 3) {
      const otherAlreadyDown =
        hand === 'left'
          ? this.rightClawState === 'crippled' || this.rightClawState === 'defeated'
          : this.leftClawState === 'crippled' || this.leftClawState === 'defeated';

      if (otherAlreadyDown) {
        this.leftClawState = 'defeated';
        this.rightClawState = 'defeated';
        this.resetClawTimers();
        this.setPartOneShotAnim(this.leftClawAnim, OLM_SEQS.leftClaw.fall, tick, 3, OLM_SEQS.leftClaw.hidden);
        this.setPartOneShotAnim(this.rightClawAnim, OLM_SEQS.rightClaw.fall, tick, 3, OLM_SEQS.rightClaw.hidden);
        if (ctx.world.getNpc(OLM_LEFT_CLAW_ACTOR_ID)) ctx.despawnNpc(OLM_LEFT_CLAW_ACTOR_ID);
        if (ctx.world.getNpc(OLM_RIGHT_CLAW_ACTOR_ID)) ctx.despawnNpc(OLM_RIGHT_CLAW_ACTOR_ID);
        this.enterHeadPhase(ctx);
      } else if (hand === 'left') {
        const wasClenched = this.leftClawState === 'clenched';
        this.leftClawState = 'crippled';
        this.leftClawCrippleTicks = OLM_CRIPPLE_DURATION_TICKS;
        this.leftClawClenchTicks = 0;
        this.setPartOneShotAnim(
          this.leftClawAnim,
          wasClenched ? OLM_SEQS.leftClaw.crippleFromClench : OLM_SEQS.leftClaw.crippleFromOpen,
          tick,
          3,
          OLM_SEQS.leftClaw.crippledIdle,
        );
        ctx.despawnNpc(OLM_LEFT_CLAW_ACTOR_ID);
        emitGameMessage(ctx.tickEvents, "The Great Olm's left claw is crippled!", '#38bdf8');
      } else {
        this.rightClawState = 'crippled';
        this.rightClawCrippleTicks = OLM_CRIPPLE_DURATION_TICKS;
        this.setPartOneShotAnim(this.rightClawAnim, OLM_SEQS.rightClaw.fall, tick, 3, OLM_SEQS.rightClaw.hidden);
        ctx.despawnNpc(OLM_RIGHT_CLAW_ACTOR_ID);
        if (this.leftClawState === 'active') {
          this.setPartOneShotAnim(
            this.leftClawAnim,
            OLM_SEQS.leftClaw.crippleFromOpen,
            tick,
            3,
            OLM_SEQS.leftClaw.crippledIdle,
          );
        }
        emitGameMessage(ctx.tickEvents, "The Great Olm's right claw is crippled!", '#38bdf8');
      }
    }
  }

  private beginPhaseTransition(tick: number, ctx: EncounterContext): void {
    this.transitionTicks = OLM_TRANSITION_DURATION_TICKS;
    this.headState = 'fallen';
    this.setPartOneShotAnim(this.headAnim, OLM_SEQS.headNormal.fall, tick, 3, OLM_SEQS.headNormal.hidden);
    ctx.tickEvents.emit({
      type: OLM_PHASE_ANIM_EVENT,
      kind: 'fall',
      position: [...OLM_NPC_SPAWNS[this.side].head],
    });

    this.clearTemporaryEffects();
    if (ctx.world.getNpc(OLM_HEAD_ACTOR_ID)) ctx.despawnNpc(OLM_HEAD_ACTOR_ID);
    if (ctx.world.getNpc(OLM_LEFT_CLAW_ACTOR_ID)) ctx.despawnNpc(OLM_LEFT_CLAW_ACTOR_ID);
    if (ctx.world.getNpc(OLM_RIGHT_CLAW_ACTOR_ID)) ctx.despawnNpc(OLM_RIGHT_CLAW_ACTOR_ID);
    this.reinstallArenaConfig();
  }

  private completePhaseTransition(ctx: EncounterContext): void {
    const prevPhase = this.phase;

    this.phase = prevPhase === 1 ? 2 : 3;
    this.side = this.side === 'east' ? 'west' : 'east';
    this.resetCycleState();
    this.resetCooldowns();

    // Evict player from the newly occupied wall alcove if they stood in it during transition.
    const playerPos = this.livePlayerPos(ctx);
    const blockedAlcove: Coordinate = this.side === 'east' ? [38, 48] : [27, 40];
    if (playerPos[0] === blockedAlcove[0] && playerPos[1] === blockedAlcove[1]) {
      const safeX = this.side === 'east' ? OLM_ARENA_RECT.maxX : OLM_ARENA_RECT.minX;
      ctx.teleportPlayer([safeX, blockedAlcove[1]], ctx.world.getPlayer()?.facing ?? 0);
    }

    const spawns = OLM_NPC_SPAWNS[this.side];
    const empowered = this.isEmpowered();
    this.headState = 'active';
    this.leftClawState = 'active';
    this.rightClawState = 'active';
    this.resetClawTimers();

    this.setPartOneShotAnim(
      this.headAnim,
      empowered ? OLM_SEQS.headEmpowered.rise : OLM_SEQS.headNormal.rise,
      ctx.tick,
      OLM_RISING_DURATION_TICKS,
      olmHeadIdleSeq('MIDDLE', empowered),
    );
    this.setPartOneShotAnim(
      this.leftClawAnim,
      OLM_SEQS.leftClaw.rise,
      ctx.tick,
      OLM_RISING_DURATION_TICKS,
      OLM_SEQS.leftClaw.idle,
    );
    this.setPartOneShotAnim(
      this.rightClawAnim,
      OLM_SEQS.rightClaw.rise,
      ctx.tick,
      OLM_RISING_DURATION_TICKS,
      OLM_SEQS.rightClaw.idle,
    );
    ctx.tickEvents.emit({
      type: OLM_PHASE_ANIM_EVENT,
      kind: 'rise',
      position: [...spawns.head],
    });

    for (const npc of this.buildWallNpcs(true, true, ctx.tick)) {
      ctx.spawnNpc(npc);
    }

    this.risingTicks = OLM_RISING_DURATION_TICKS;
    this.reinstallArenaConfig();
  }

  private enterHeadPhase(ctx: EncounterContext): void {
    this.phase = 'head';
    emitGameMessage(ctx.tickEvents, 'The Great Olm is giving its all. This is its final stand.', '#ef4444');
  }

  private completeVictory(tick: number, ctx: EncounterContext, ownership: EncounterCompletionOwnership): void {
    this.isComplete = true;
    this.headState = 'fallen';
    this.setPartOneShotAnim(this.headAnim, OLM_SEQS.headNormal.fall, tick, 4, OLM_SEQS.headNormal.hidden);
    ctx.tickEvents.emit({
      type: OLM_PHASE_ANIM_EVENT,
      kind: 'fall',
      position: [...OLM_NPC_SPAWNS[this.side].head],
    });
    this.clearTemporaryEffects();
    this.clearAllHazardState();
    this.reinstallArenaConfig();
    emitGameMessage(ctx.tickEvents, 'As the Great Olm collapses, the crystal blocking your exit shatters.', '#22c55e');
    if (ownership === 'encounter-owned') {
      this.outcome = {
        phase: 'victory',
        decisiveTick: tick,
        completionTick: tick,
        primaryActorId: OLM_HEAD_ACTOR_ID,
        completionActorIds: [OLM_HEAD_ACTOR_ID],
      };
    }
  }

  private clearTemporaryEffects(): void {
    this.pendingSpheres = [];
  }

  private stepPendingSpheres(
    ctx: EncounterContext,
    mechanics: Partial<MechanicsConfig>,
    damages: EnvironmentalDamage[],
    visuals: VisualBatch,
  ): void {
    const player = ctx.world.getPlayer();
    if (!player) return;
    const remaining: PendingPrayerSphere[] = [];
    for (const entry of this.pendingSpheres) {
      if (ctx.tick < entry.impactTick) {
        remaining.push(entry);
        continue;
      }
      const hitSpotAnim =
        entry.sphere === 'magic'
          ? OLM_SPOTANIMS.magicSphereHit
          : entry.sphere === 'range'
            ? OLM_SPOTANIMS.rangeSphereHit
            : OLM_SPOTANIMS.meleeSphereHit;
      visuals.graphics.push({
        spotAnimId: hitSpotAnim,
        target: { kind: 'attached', actorId: player.id },
        delayCycles: 0,
        height: 64,
      });

      const requiredPrayer =
        entry.sphere === 'magic'
          ? PrayerType.ProtectMagic
          : entry.sphere === 'range'
            ? PrayerType.ProtectRange
            : PrayerType.ProtectMelee;
      // Matching protection prayer halves current prayer points; missing deals 50% current HP typeless
      // (https://oldschool.runescape.wiki/w/Great_Olm#Standard_Attacks).
      if (player.activePrayer === requiredPrayer) {
        if (!mechanics.infinitePrayer) {
          const previousPoints = player.prayerState.points;
          const nextPoints = Math.floor(previousPoints / 2);
          if (previousPoints > 0 && nextPoints === 0) {
            player.prayerState = {
              ...player.prayerState,
              points: 0,
              drainCounter: 0,
              activePrayers: [],
              prayerActivationTicks: {},
            };
            ctx.setProtectionPrayer?.(null);
            player.boostPrayers = [];
            player.independentPrayers = [];
            player.quickPrayersActive = false;
            ctx.tickEvents.emit({ type: 'prayer_depleted', actorId: player.id });
          } else {
            player.prayerState = {
              ...player.prayerState,
              points: nextPoints,
            };
          }
          player.stats = withStatCurrent(player.stats, 'prayer', nextPoints);
        }
      } else {
        damages.push({
          baseDamage: Math.floor(player.vitals.hp / 2),
          attackType: 'typeless',
          source: 'OlmPrayerSphere',
        });
      }
    }
    this.pendingSpheres = remaining;
  }

  getSnapshot(_ctx: EncounterSnapshotContext): GreatOlmSnapshot {
    const state: GreatOlmPublicState = {
      phase: this.phase,
      side: this.side,
      headDirection: this.headDirection,
      cycleStep: this.cycleStep,
      shiftedAuto: this.shiftedAuto,
      transitionTicks: this.transitionTicks,
      risingTicks: this.risingTicks,
      isComplete: this.isComplete,
      head: {
        state: this.headState,
        seqId: this.headAnim.seqId,
        seqStartTick: this.headAnim.seqStartTick,
        lastAutoStyle: this.lastAutoStyle,
      },
      leftClaw: {
        state: this.leftClawState,
        clenchTicks: this.leftClawClenchTicks,
        crippleTicks: this.leftClawCrippleTicks,
        seqId: this.leftClawAnim.seqId,
        seqStartTick: this.leftClawAnim.seqStartTick,
      },
      rightClaw: {
        state: this.rightClawState,
        crippleTicks: this.rightClawCrippleTicks,
        seqId: this.rightClawAnim.seqId,
        seqStartTick: this.rightClawAnim.seqStartTick,
      },
    };

    return {
      kind: GREAT_OLM_KIND,
      state,
      visuals: {
        showFovOverlay: _ctx.mechanics.olmShowFov === true,
      },
    };
  }
}
