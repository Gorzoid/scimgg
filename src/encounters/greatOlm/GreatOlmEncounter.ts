import { z } from 'zod';
import { isNpcTargetable, type NpcActor } from '../../core/actors/NpcActor';
import type { PlayerActor } from '../../core/actors/PlayerActor';
import type { ActorId } from '../../core/actors/types';
import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import type { TargetHitParams, TargetHitResolution } from '../../core/combat/CombatSystem';
import { lookupPrayerMultipliersFromState } from '../../core/combat/formulaInputs';
import { npcFormulaActor, playerFormulaActor } from '../../core/combat/npcAttackRequest';
import { resolveNpcAttack } from '../../core/combat/npcAttackResolution';
import { applyNpcHealing } from '../../core/combat/npcHealing';
import { getArenaAllowUnboundedFallback, setArenaConfig } from '../../core/constants';
import { chebyshevDistance } from '../../core/coordinates';
import type { EncounterCommand } from '../../core/encounters/commands';
import type { EncounterOutcome } from '../../core/encounters/outcome';
import type { EncounterSnapshotContext, GreatOlmSnapshot } from '../../core/encounters/snapshot';
import type {
  Encounter,
  EncounterCommandContext,
  EncounterCommandResult,
  EncounterCompletionOwnership,
  EncounterContext,
  EncounterEngineContext,
  EncounterEngineRules,
  EncounterInput,
  EncounterNpcDefeat,
  EncounterNpcInteraction,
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
import { CHAT_HIGHLIGHT_COLORS } from '../../core/events/gameMessages';
import type { TickEvents } from '../../core/events/TickEvents';
import type { AttackKind } from '../../core/events/types';
import { NpcDefinitionCollection } from '../../core/npcs';
import { mulberry32 } from '../../core/rng';
import { withStatCurrent } from '../../core/statLevels';
import {
  createOlmFireWallActor,
  createOlmHeadActor,
  createOlmLeftClawActor,
  createOlmRightClawActor,
  olmFireWallDefinition,
  olmHeadDefinition,
  olmLeftClawDefinition,
  olmRightClawDefinition,
} from '../../npcs/olm/actors';
import {
  OLM_FIRE_WALL_ACTOR_PREFIX,
  OLM_HEAD_ACTOR_ID,
  OLM_LEFT_CLAW_ACTOR_ID,
  OLM_RIGHT_CLAW_ACTOR_ID,
  OLM_SEQS,
  OLM_SPOTANIMS,
} from '../../npcs/olm/constants';
import { actorVisualTarget } from '../../npcs/projectileCue';
import { COMBAT_SKILLS } from '../../types/playerState';
import { type Coordinate, type MechanicsConfig, PrayerType } from '../../types/simulation';
import type { GreatOlmEncounterCommand } from './commands';
import {
  buildOlmArenaConfig,
  canSpawnOlmFlameWallAt,
  GREAT_OLM_KIND,
  isInOlmFov,
  isOlmMainFloorTile,
  lateralOffset,
  OLM_ARENA_RECT,
  OLM_CLAW_SPECIAL,
  OLM_CLAW_SPECIAL_EVENT,
  OLM_CYCLE_STEP,
  OLM_EAST_SOLO_TILES,
  OLM_FLAME_WALL_EXPIRED_EVENT,
  OLM_HEAD_ACTION_EVENT,
  OLM_NPC_SPAWNS,
  OLM_PHASE_ANIM_EVENT,
  OLM_PLAYER_START,
  type OlmClawSpecial,
  type OlmCycleStep,
  type OlmElement,
  type OlmElementState,
  type OlmHeadActionOutcome,
  type OlmHeadDirection,
  type OlmMeleeEntryScenario,
  type OlmMeleeEntryScenarioId,
  type OlmObservedAction,
  type OlmPhase,
  type OlmSide,
  type OlmSidePreference,
  olmHeadAttackSeq,
  olmHeadIdleSeq,
  olmHeadTurnSeq,
  olmMouthTile,
  type PrayerSphereType,
} from './constants';
import { buildGreatOlmControls, OLM_ELEMENT_KEY, OLM_SIDE_KEY, OLM_START_PHASE_KEY } from './controls';
import type { GreatOlmPublicState } from './snapshot';

const seedsSchema = z.object({ encounterSeed: z.number().int().min(0).max(0xffffffff) }).strict();

const P1_P2_SPECIALS: readonly OlmClawSpecial[] = [
  OLM_CLAW_SPECIAL.CRYSTAL_BURST,
  OLM_CLAW_SPECIAL.LIGHTNING,
  OLM_CLAW_SPECIAL.TELEPORT_PORTALS,
];

const P3_SPECIALS: readonly OlmClawSpecial[] = [
  OLM_CLAW_SPECIAL.CRYSTAL_BURST,
  OLM_CLAW_SPECIAL.LIGHTNING,
  OLM_CLAW_SPECIAL.TELEPORT_PORTALS,
  OLM_CLAW_SPECIAL.LEFT_HAND_HEAL,
];

const ALL_ELEMENTS: readonly OlmElement[] = ['acid', 'flame', 'crystal'];
const ALL_SPHERES: readonly PrayerSphereType[] = ['magic', 'range', 'melee'];
const MELEE_ENTRY_SCENARIOS: readonly OlmMeleeEntryScenarioId[] = [
  'auto-null',
  'auto-auto',
  'auto-special',
  'special-auto',
];

/** Solo Normal standard auto max hits by phase (OSRS Wiki infobox & 101 unscaled solo Normal RuneLogs kills). */
const OLM_AUTO_MAX_HIT_P1_P2 = 27;
const OLM_AUTO_MAX_HIT_P3 = 28;
const OLM_AUTO_MAX_HIT_HEAD = 29;
/** Share of a standard auto that gets through the matching protection prayer: floor(raw / 4), a 75% reduction. */
const OLM_AUTO_PROTECTED_SHARE = 0.25;
/** Auto flight: `endDelayCycles = 46 + 5 * chebyshev(mouth tile, player tile)` (great-olm-facts-spec.md). */
const OLM_AUTO_BASE_END_CYCLES = 46;
const OLM_AUTO_CYCLES_PER_TILE = 5;
/** Each head attack (standard auto, Prayer Sphere, or phase attack) keeps the current style with a 4/5 chance. */
const OLM_AUTO_STYLE_KEEP_CHANCE = 0.8;
/** Left Claw clenches after taking >= 30 melee damage (floor(600 / 20)) within a fixed 8-tick NULL/SPECIAL bucket while Right Claw lives. */
const OLM_CLENCH_DAMAGE_THRESHOLD = 30;
/** Left Claw clench duration (44 ticks / 26.4 s; RSProx 7360 -> 7362, Wiki, Synq guide). */
const OLM_CLENCH_DURATION_TICKS = 44;
/** Phase 3 single-claw revive window (34 ticks / 20.4 s). */
const OLM_CRIPPLE_DURATION_TICKS = 34;
/** Phase 3 Left Claw Auto-Heal absorption window (16 ticks; https://oldschool.runescape.wiki/w/Great_Olm#Claw_mechanics). */
const OLM_AUTO_HEAL_DURATION_TICKS = 16;
/** A regained claw, and every part after a rise, cannot be attacked for this many ticks. */
const OLM_PART_UNATTACKABLE_TICKS = 6;
/** Last claw death to the head's fall (P1/P2). */
const OLM_FALL_DELAY_TICKS = 4;
/** Head fall to the next phase's rise. */
const OLM_FALL_TO_RISE_TICKS = 34;
/** Length of the rise LOC animations (cache 2772 seqs 7335/7383/7350/7354), which start one tick after the rise. */
const OLM_RISE_ANIM_TICKS = 5;
/** Ticks between head actions; after a P2/P3 rise the first action follows the 6t unattackable window by 4t (+10t total). */
const OLM_ACTION_INTERVAL_TICKS = 4;
/** Phase 1 opening first head action timing (+7t after rise; 5/5 RSProx, 7/9 outside.wiki recordings, d3mGPAE2M9C0wqIw0EclVA). */
const OLM_P1_FIRST_ACTION_TICKS = 7;
/** Prayer Sphere flight time in solo (6 ticks / 180 cycles; RSProx captures + https://oldschool.runescape.wiki/w/Great_Olm#Standard_Attacks). */
const OLM_PRAYER_SPHERE_DELAY_TICKS = 6;
/** Minimum spacing between Prayer Spheres: blocks +4/+8/+12/+16 ticks (16t CD), earliest next at +20t via catch-up (RuneLogs 1,385 saps). */
const OLM_PRAYER_SPHERE_COOLDOWN_TICKS = 20;
/** Shared minimum spacing between elemental phase-specific head attacks: blocks <= 16t, earliest next at +20t (RSProx). */
const OLM_PHASE_SPECIAL_COOLDOWN_TICKS = 20;
/** Short-tier elemental phase attack cooldown (Acid Spray, Crystal Bomb): 44t lockout, min 48t spacing (RSProx). */
const OLM_SHORT_ELEMENTAL_COOLDOWN_TICKS = 48;
/** Long-tier elemental phase attack cooldown (Acid Drip, Flame Wall, Deep Burn, Targeted Crystals): 76t lockout, min 76–80t spacing (RSProx + RuneLogs). */
const OLM_LONG_ELEMENTAL_COOLDOWN_TICKS = 80;
/** Minimum spacing between Head Phase Life Siphons: separate 76t lockout (earliest next at +80t), not blocked by elemental 16t CD (RSProx). */
const OLM_LIFE_SIPHON_COOLDOWN_TICKS = 80;
/** First 3 head attacks of a phase cannot roll elemental phase-specific attacks (0/63 across RSProx). */
const OLM_PHASE_SPECIAL_START_LOCKOUT_ATTACKS = 3;
/** Chance on a standard-attack / special-fallback roll to fire a Prayer Sphere when off cooldown. */
const OLM_PRAYER_SPHERE_FALLBACK_CHANCE = 1 / 12;
const CYCLES_PER_TICK = 30;
/** Per-tile `fireWallTravel2` (1348) wave slopes from far wall toward Olm (RSProx `MAP_PROJANIM` captures). */
const FLAME_WALL_WAVE_SLOPES = [50, 44, 38, 33, 27, 22, 16, 11, 5] as const;

function olmAutoMaxHit(phase: OlmPhase): number {
  if (phase === 'head') return OLM_AUTO_MAX_HIT_HEAD;
  if (phase === 3) return OLM_AUTO_MAX_HIT_P3;
  return OLM_AUTO_MAX_HIT_P1_P2;
}

const PROTECTION_PRAYERS: ReadonlySet<PrayerType> = new Set([
  PrayerType.ProtectMagic,
  PrayerType.ProtectRange,
  PrayerType.ProtectMelee,
]);

interface PendingPrayerSphere {
  readonly sphere: PrayerSphereType;
  readonly impactTick: number;
}

/** An unprotected sphere's damage, fixed at impact and landing the tick after. */
interface PendingSphereDamage {
  readonly tick: number;
  readonly damage: number;
}

interface PendingDelayedCallback {
  readonly impactTick: number;
  readonly run: (ctx: EncounterContext, damages: EnvironmentalDamage[], visuals: VisualBatch) => void;
}

interface AcidPoolState {
  readonly x: number;
  readonly y: number;
  ticksRemaining: number;
}

interface CrystalBurstState {
  readonly x: number;
  readonly y: number;
  ticksRemaining: number;
  erupted: boolean;
}

interface CrystalBombState {
  readonly x: number;
  readonly y: number;
  ticksRemaining: number;
}

interface LightningBoltState {
  readonly id: string;
  x: number;
  y: number;
  readonly dy: 1 | -1;
  firstStep: boolean;
}

interface PortalState {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  ticksRemaining: number;
}

interface FallingCrystalState {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  ticksRemaining: number;
  readonly targeted?: boolean;
}

interface LifeSiphonGroupState {
  readonly id: string;
  readonly pools: readonly { readonly x: number; readonly y: number }[];
  ticksRemaining: number;
}

interface FlameWallState {
  readonly corridorY: number;
  readonly farWallX: number;
  blockTicks: number;
  blocked: boolean;
  warningTicks: number;
  activeTicks: number;
  spawned: boolean;
  readonly fireActorIds: string[];
  readonly fireTiles: Coordinate[];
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

function parseElementPreference(value: unknown): OlmElement | 'random' {
  if (value === 'acid' || value === 'flame' || value === 'crystal') return value;
  return 'random';
}

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export class GreatOlmEncounter implements Encounter {
  readonly kind = GREAT_OLM_KIND;
  readonly runStartMechanicsKeys = [OLM_START_PHASE_KEY, OLM_SIDE_KEY, OLM_ELEMENT_KEY, 'olmMageHandDead'] as const;

  private encounterSeed: number;
  private random: () => number;
  private outcome: EncounterOutcome = { phase: 'active' };
  private readonly definitions = new NpcDefinitionCollection([
    olmHeadDefinition.register(undefined),
    olmLeftClawDefinition.register(undefined),
    olmRightClawDefinition.register(undefined),
    olmFireWallDefinition.register(undefined),
  ]);

  // Run configuration (from mechanics)
  private startPhaseOption: OlmPhase = 1;
  private sidePreference: OlmSidePreference = 'east';
  private elementPreference: OlmElement | 'random' = 'random';
  private startWithMageHandDead = false;

  // Encounter state
  private phase: OlmPhase = 1;
  private side: OlmSide = 'east';
  private element: OlmElementState = 'acid';
  private headDirection: OlmHeadDirection = 'MIDDLE';
  private cycleStep: OlmCycleStep = OLM_CYCLE_STEP.AUTO_1;
  private specialIndex = 0;
  private shiftedAuto = false;
  private headActionTimer = OLM_P1_FIRST_ACTION_TICKS;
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
  private leftClawAutoHealTicks = 0;
  /** Melee hits on the Left Claw in the current fixed 8-tick clench window (checked & reset on NULL / SPECIAL steps). */
  private leftClawWindowHits: { readonly tick: number; readonly damage: number }[] = [];
  private leftClawAnim: PartAnimState = createPartAnim(OLM_SEQS.leftClaw.idle);

  private rightClawState: 'active' | 'crippled' | 'defeated' | 'hidden' = 'active';
  private rightClawCrippleTicks = 0;
  private rightClawAnim: PartAnimState = createPartAnim(OLM_SEQS.rightClaw.idle);

  /** Hits the head took outside the head phase, each healed back in full on the tick after it landed. */
  private pendingHeadHeals: { readonly tick: number; readonly amount: number }[] = [];

  // Cooldowns & timed debuffs
  private phaseHeadAttackCount = 0;
  private phaseSpecialCooldown = 0;
  private prayerSphereCooldown = 0;
  private acidSprayCooldown = 0;
  private acidDripCooldown = 0;
  private flameWallCooldown = 0;
  private deepBurnCooldown = 0;
  private crystalBombCooldown = 0;
  private targetedCrystalsCooldown = 0;
  private lifeSiphonCooldown = 0;

  private acidDripTicks = 0;
  private lastAcidPlayerPos: Coordinate | null = null;
  private burnTicksRemaining = 0;
  private targetedCrystalsRemaining = 0;
  private targetedCrystalDelay = 0;
  private headPhaseCrystalTimer = 0;
  private playerFrozenUntilTick = Number.NEGATIVE_INFINITY;

  // Active hazards
  private nextHazardId = 1;
  private pendingSpheres: PendingPrayerSphere[] = [];
  private pendingSphereDamage: PendingSphereDamage[] = [];
  /** Spheres requested by the practice trigger, launched in the next NPC band. */
  private queuedDebugSpheres: PrayerSphereType[] = [];
  private pendingCallbacks: PendingDelayedCallback[] = [];
  private acidPools: AcidPoolState[] = [];
  private crystalBursts: CrystalBurstState[] = [];
  private crystalBombs: CrystalBombState[] = [];
  private lightningBolts: LightningBoltState[] = [];
  private portals: PortalState[] = [];
  private fallingCrystals: FallingCrystalState[] = [];
  private lifeSiphons: LifeSiphonGroupState[] = [];
  private flameWalls: FlameWallState[] = [];
  private readonly blockedFireTiles = new Set<string>();

  // Cycle observation & solo-method tracking (used by events, snapshots, and tutorial drills)
  private lastTwoActions: OlmObservedAction[] = [];
  private activeEntryScenario: OlmMeleeEntryScenarioId | null = null;
  private entryObservationCount = 0;
  private mage30Stage: 0 | 1 | 2 = 0;
  private mage30Hits = 0;
  private mage30Clean = true;
  private melee41SawAuto2Turn = false;
  private melee41Hits = 0;
  private melee41SawSpecial = false;
  private lastReplacementWasFlameSkip = false;
  private tutorialKeepClawsAlive = false;
  private tutorialSuppressAutoReplacement = false;
  private tutorialRepeatFlameWallOnAuto = false;
  private tutorialAutoAdvanceRandomEntry = false;
  private tutorialEmitFlameSkipMessage = false;
  private tutorialForceMageSnap = false;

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
    return buildOlmArenaConfig(this.transitionTicks > 0 ? null : this.side, this.blockedFireTiles);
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
    this.elementPreference = parseElementPreference(mechanics[OLM_ELEMENT_KEY]);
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
    this.specialIndex = 0;
    this.shiftedAuto = false;
    this.headActionTimer = this.phase === 1 ? OLM_P1_FIRST_ACTION_TICKS : OLM_ACTION_INTERVAL_TICKS;
    this.leftSideHit = false;
    this.rightSideHit = false;
    this.resetCycleObservationState();
  }

  private resetCycleObservationState(): void {
    this.lastTwoActions = [];
    this.entryObservationCount = 0;
    this.mage30Stage = 0;
    this.mage30Hits = 0;
    this.mage30Clean = true;
    this.melee41SawAuto2Turn = false;
    this.melee41Hits = 0;
    this.melee41SawSpecial = false;
  }

  private resetTutorialFlags(): void {
    this.activeEntryScenario = null;
    this.tutorialKeepClawsAlive = false;
    this.tutorialSuppressAutoReplacement = false;
    this.tutorialRepeatFlameWallOnAuto = false;
    this.tutorialAutoAdvanceRandomEntry = false;
    this.tutorialEmitFlameSkipMessage = false;
    this.tutorialForceMageSnap = false;
  }

  private resetClawTimers(): void {
    this.leftClawClenchTicks = 0;
    this.leftClawCrippleTicks = 0;
    this.leftClawAutoHealTicks = 0;
    this.leftClawWindowHits = [];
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
      this.headPhaseCrystalTimer = 2;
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
    this.element = this.chooseElement(this.phase);
    this.resetCycleState();
    this.lastAutoStyle = this.random() < 0.5 ? 'magic' : 'range';

    this.transitionTicks = 0;
    this.risingTicks = 0;
    this.isComplete = false;

    this.resetCooldowns();
    this.resetTutorialFlags();
    this.clearAllHazardState();
    this.initPartStatesForPhase(tick, this.startWithMageHandDead);
  }

  private resetCooldowns(): void {
    this.phaseHeadAttackCount = 0;
    this.phaseSpecialCooldown = 0;
    this.prayerSphereCooldown = 0;
    this.acidSprayCooldown = 0;
    this.acidDripCooldown = 0;
    this.flameWallCooldown = 0;
    this.deepBurnCooldown = 0;
    this.crystalBombCooldown = 0;
    this.targetedCrystalsCooldown = 0;
    this.lifeSiphonCooldown = 0;
    this.acidDripTicks = 0;
    this.lastAcidPlayerPos = null;
    this.burnTicksRemaining = 0;
    this.targetedCrystalsRemaining = 0;
    this.targetedCrystalDelay = 0;
    this.headPhaseCrystalTimer = 0;
    this.playerFrozenUntilTick = Number.NEGATIVE_INFINITY;
  }

  private clearAllHazardState(): void {
    this.pendingSpheres = [];
    this.pendingSphereDamage = [];
    this.queuedDebugSpheres = [];
    this.pendingHeadHeals = [];
    this.pendingCallbacks = [];
    this.acidPools = [];
    this.crystalBursts = [];
    this.crystalBombs = [];
    this.lightningBolts = [];
    this.portals = [];
    this.fallingCrystals = [];
    this.lifeSiphons = [];
    this.flameWalls = [];
    this.blockedFireTiles.clear();
  }

  private isEmpowered(): boolean {
    return this.phase === 3 || this.phase === 'head';
  }

  private chooseSide(): OlmSide {
    if (this.sidePreference === 'east') return 'east';
    if (this.sidePreference === 'west') return 'west';
    return this.random() < 0.5 ? 'east' : 'west';
  }

  private chooseElement(phase: OlmPhase, previous?: OlmElementState): OlmElementState {
    if (phase === 3 || phase === 'head') return 'empowered';
    if (this.elementPreference !== 'random') return this.elementPreference;
    const pool = ALL_ELEMENTS.filter((candidate) => candidate !== previous);
    const candidates = pool.length > 0 ? pool : ALL_ELEMENTS;
    return candidates[Math.floor(this.random() * candidates.length)];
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
      validateAttack: (_attackKind: AttackKind, targetId: ActorId) => {
        // Fire Wall NPCs (7558) are doused via npcInteraction rather than attacked.
        if (targetId.startsWith(OLM_FIRE_WALL_ACTOR_PREFIX)) return false;
        if (this.transitionTicks > 0 || this.isComplete) return false;
        return null;
      },
      resolveTargetHitDamage: (params, ctx) => this.resolvePlayerHitOnOlm(params, ctx.tick),
    };
  }

  acceptsInput(input: EncounterInput, ctx: EncounterEngineContext): boolean {
    return (
      input.kind === 'npcInteraction' &&
      input.targetId.startsWith(OLM_FIRE_WALL_ACTOR_PREFIX) &&
      ctx.world.getNpc(input.targetId)?.alive === true
    );
  }

  onNpcInteraction({ targetId }: EncounterNpcInteraction, ctx: EncounterContext): void {
    const player = ctx.world.getPlayer();
    const fireNpc = ctx.world.getNpc(targetId);
    if (!player?.alive || !fireNpc?.alive || !targetId.startsWith(OLM_FIRE_WALL_ACTOR_PREFIX)) return;

    // Simulator policy: clicking Douse extinguishes an adjacent Fire Wall tile (NPC 7558) without
    // requiring water runes/Humidify in the player's inventory (see great-olm-open-questions.md).
    const [fx, fy] = fireNpc.position;
    ctx.despawnNpc(fireNpc.id);
    this.blockedFireTiles.delete(tileKey(fx, fy));
    this.reinstallArenaConfig();
    emitEncounterVisual(ctx.tickEvents, {
      animations: [],
      projectiles: [],
      graphics: [
        {
          spotAnimId: OLM_SPOTANIMS.douseSplash,
          target: { kind: 'tile', position: [fx, fy] },
          delayCycles: 0,
          height: 48,
        },
      ],
    });
    emitGameMessage(ctx.tickEvents, 'You douse the flames!', '#38bdf8');
  }

  private resolvePlayerHitOnOlm(params: TargetHitParams, tick: number): TargetHitResolution {
    const { target, style, damage } = params;
    // Nothing lands between the last claw's death and the rise, nor while a risen or regained part
    // is still unattackable (a hit launched before the window opened lands for 0).
    if (this.transitionTicks > 0 || this.isComplete || !isNpcTargetable(target, tick)) {
      return { kind: 'damage', damage: 0, blockStatDrains: true };
    }

    if (target.id === OLM_HEAD_ACTOR_ID) {
      const adjusted = style === 'range' ? damage : Math.floor(damage / 3);
      // Outside the head phase the hit lands and heals back in full on the next tick.
      if (this.phase !== 'head') return { kind: 'damage', damage: adjusted, blockStatDrains: true };
      return { kind: 'damage', damage: adjusted };
    }

    if (target.id === OLM_LEFT_CLAW_ACTOR_ID) {
      if (this.leftClawState !== 'active') {
        return { kind: 'damage', damage: 0, blockStatDrains: true };
      }
      if (this.leftClawAutoHealTicks > 0) {
        return { kind: 'heal', amount: Math.abs(damage) };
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

    if (info.targetId === OLM_HEAD_ACTOR_ID && this.phase !== 'head') {
      this.pendingHeadHeals.push({ tick: info.tick, amount: info.effectiveDamage });
      return;
    }

    if (
      info.targetId === OLM_LEFT_CLAW_ACTOR_ID &&
      this.leftClawState === 'active' &&
      this.leftClawAutoHealTicks <= 0 &&
      info.attackType === 'melee' &&
      (this.phase === 1 || this.phase === 2) &&
      this.rightClawState === 'active' &&
      info.hpAfter > 0
    ) {
      // Accumulate melee damage in the current fixed 8-tick window; checked and reset on NULL / SPECIAL.
      this.leftClawWindowHits.push({ tick: info.tick, damage: info.effectiveDamage });
    }

    if (
      this.tutorialKeepClawsAlive &&
      (info.targetId === OLM_LEFT_CLAW_ACTOR_ID || info.targetId === OLM_RIGHT_CLAW_ACTOR_ID)
    ) {
      const claw = ctx.world.getNpc(info.targetId);
      if (claw?.alive && claw.vitals.hp < 250) {
        claw.vitals = { ...claw.vitals, hp: claw.vitals.maxHp };
      }
    }
  }

  onPlayerAttackStarted(info: EncounterPlayerAttackStartedInfo, _ctx: EncounterPlayerAttackContext): void {
    if (this.transitionTicks > 0 || this.isComplete) return;

    if (info.targetId === OLM_RIGHT_CLAW_ACTOR_ID && this.rightClawState === 'active' && info.attackType === 'magic') {
      this.mage30Hits += 1;
      if (this.tutorialForceMageSnap) this.leftSideHit = true;
    } else if (
      info.targetId === OLM_LEFT_CLAW_ACTOR_ID &&
      this.leftClawState === 'active' &&
      this.leftClawAutoHealTicks <= 0 &&
      info.attackType === 'melee'
    ) {
      this.melee41Hits += 1;
    }

    // Project Rebalance boosts an accurate player roll of 0 to 1 damage (CombatSystem.ts),
    // while off-style hits on a claw are divided by 3 (floor(damage / 3)).
    if (!info.accurate) return;
    const baseHit = Math.max(1, info.rolledDamage);

    if (info.targetId === OLM_RIGHT_CLAW_ACTOR_ID && this.rightClawState === 'active') {
      const effectiveHit = info.attackType === 'magic' ? baseHit : Math.floor(baseHit / 3);
      if (effectiveHit > 0) this.leftSideHit = true;
    } else if (
      info.targetId === OLM_LEFT_CLAW_ACTOR_ID &&
      this.leftClawState === 'active' &&
      this.leftClawAutoHealTicks <= 0
    ) {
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
   * Prayer Spheres resolve here too, so an impact reads the player's HP before the tick's queued hits.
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

    // A hit on the head can land earlier in this band (on its own turn), so only earlier ticks heal now.
    let dueHeal = 0;
    for (const heal of this.pendingHeadHeals) if (heal.tick < ctx.tick) dueHeal += heal.amount;
    if (dueHeal > 0) {
      applyNpcHealing(ctx.world.getNpc(OLM_HEAD_ACTOR_ID), dueHeal, ctx.tickEvents);
    }
    this.pendingHeadHeals = this.pendingHeadHeals.filter((heal) => heal.tick >= ctx.tick);

    // Step claw clench / auto-heal / cripple timers.
    this.stepClawTimers(ctx);
    this.stepPendingSpheres(ctx, player, damages, visuals);

    // Decrement special replacement cooldowns.
    if (this.phaseSpecialCooldown > 0) this.phaseSpecialCooldown--;
    if (this.prayerSphereCooldown > 0) this.prayerSphereCooldown--;
    if (this.acidSprayCooldown > 0) this.acidSprayCooldown--;
    if (this.acidDripCooldown > 0) this.acidDripCooldown--;
    if (this.flameWallCooldown > 0) this.flameWallCooldown--;
    if (this.deepBurnCooldown > 0) this.deepBurnCooldown--;
    if (this.crystalBombCooldown > 0) this.crystalBombCooldown--;
    if (this.targetedCrystalsCooldown > 0) this.targetedCrystalsCooldown--;
    if (this.lifeSiphonCooldown > 0) this.lifeSiphonCooldown--;

    // Snapshot hazards that existed entering Band 3 so any newly created by Olm this tick wait for next tick.
    const preActionBursts = new Set(this.crystalBursts);
    const preActionPortals = new Set(this.portals);
    const preActionFlameWalls = new Set(this.flameWalls);

    // Step phase transitions, the rise, or the 4-tick action cycle.
    if (this.transitionTicks > 0) {
      if (this.transitionTicks <= OLM_FALL_TO_RISE_TICKS && this.transitionTicks % 2 === 0) {
        const target = this.random() < 0.35 ? ([...ctx.playerPos] as Coordinate) : this.pickRandomWalkableTile();
        if (target) {
          this.spawnFallingCrystal(target, ctx.tick, visuals);
        }
      }
      this.transitionTicks--;
      if (this.transitionTicks === OLM_FALL_TO_RISE_TICKS) {
        this.startHeadFall(ctx);
      } else if (this.transitionTicks === 0) {
        this.completePhaseTransition(ctx);
      }
    } else if (this.risingTicks > 0) {
      this.risingTicks--;
      if (this.risingTicks === OLM_PART_UNATTACKABLE_TICKS - 1) {
        this.startRiseAnimations(ctx);
      }
      if (this.risingTicks === 0) {
        this.headActionTimer = OLM_ACTION_INTERVAL_TICKS;
      }
    } else {
      this.headActionTimer--;
      if (this.headActionTimer <= 0) {
        this.headActionTimer = OLM_ACTION_INTERVAL_TICKS;
        const step = this.cycleStep;
        this.cycleStep = ((this.cycleStep + 1) % 4) as OlmCycleStep;
        if (step === OLM_CYCLE_STEP.NULL || step === OLM_CYCLE_STEP.SPECIAL) {
          this.clenchLeftClawIfDue(ctx);
        }
        // "Olm Attacks" off keeps the cycle and claw mechanics running but holds the head still.
        if (mechanics.olmAttacks !== false) {
          this.performFourTickAction(ctx, mechanics, visuals, step);
        }
      }
    }

    this.launchQueuedDebugSpheres(ctx, mechanics, player, visuals);

    // Head phase ambient ceiling crystals every 2 ticks.
    if (
      this.phase === 'head' &&
      !this.isComplete &&
      mechanics.olmAttacks !== false &&
      mechanics.olmSpecials !== false &&
      ctx.world.getNpc(OLM_HEAD_ACTOR_ID)?.alive === true
    ) {
      this.headPhaseCrystalTimer--;
      if (this.headPhaseCrystalTimer <= 0) {
        this.headPhaseCrystalTimer = 2;
        const target = this.random() < 0.4 ? ([...ctx.playerPos] as Coordinate) : this.pickRandomWalkableTile();
        if (target) {
          this.spawnFallingCrystal(target, ctx.tick, visuals);
        }
      }
    }

    // Resolve Band 3 hazard teleports / shoves / LOC blocking after Olm's 4-tick action (matching
    // live OSRS coincidence order) and before Band 4 movement so stale walk targets are discarded.
    this.stepCrystalBursts(ctx, damages, visuals, preActionBursts);
    this.stepPortals(ctx, damages, preActionPortals);
    this.stepFlameWalls(ctx, damages, preActionFlameWalls);

    emitEncounterVisual(ctx.tickEvents, visuals);
    return damages;
  }

  processPostTick(ctx: EncounterContext): EnvironmentalDamage[] {
    if (this.isComplete) return [];

    const damages: EnvironmentalDamage[] = [];
    const visuals = createVisualBatch();
    const player = ctx.world.getPlayer();
    if (!player) return [];

    // Resolve delayed projectile landing callbacks (Prayer Spheres resolve in completeNpcBand).
    this.stepPendingCallbacks(ctx, damages, visuals);

    // Step timed player debuffs (Acid Drip, Deep Burn, Targeted Falling Crystals).
    this.stepAcidDrip(ctx);
    this.stepDeepBurn(player, damages, visuals);
    this.stepTargetedCrystals(ctx, visuals);

    // Step persistent ground hazards resolved post-movement.
    this.stepAcidPools(ctx, damages);
    this.stepCrystalBombs(ctx, damages, visuals);
    this.stepLightningBolts(ctx, damages);
    this.stepFallingCrystals(ctx, damages, visuals);
    this.stepLifeSiphons(ctx, damages);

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
      case 'trigger-crystal-burst': {
        this.spawnCrystalBurst(ctx.playerPos, ctx.tick);
        return { gameEvents: this.buildVisualEvents(visuals) };
      }
      case 'trigger-lightning': {
        this.spawnLightningWave(ctx.tick);
        return { gameEvents: this.buildVisualEvents(visuals) };
      }
      case 'trigger-portal': {
        this.spawnTeleportPortal(ctx.playerPos, ctx.tick);
        return { gameEvents: this.buildVisualEvents(visuals) };
      }
      case 'trigger-prayer-sphere': {
        // Launched through the normal sphere path in the next NPC band, which owns the prayer sap
        // and chat message.
        this.queuedDebugSpheres.push(cmd.sphere);
        return { gameEvents: [] };
      }
      case 'trigger-acid-drip': {
        this.acidDripTicks = 13;
        this.lastAcidPlayerPos = [...ctx.playerPos];
        this.spawnAcidPoolIfClear(ctx.playerPos[0], ctx.playerPos[1]);
        return { gameEvents: this.buildVisualEvents(visuals) };
      }
      case 'trigger-flame-wall': {
        if (head) {
          this.startFlameWall(ctx.playerPos, visuals);
        }
        return { gameEvents: this.buildVisualEvents(visuals) };
      }
      case 'trigger-crystal-bomb': {
        if (head) {
          this.startCrystalBomb(ctx.tick, visuals);
        }
        return { gameEvents: this.buildVisualEvents(visuals) };
      }
      case 'trigger-life-siphon': {
        if (head) {
          this.startLifeSiphon(ctx.playerPos, ctx.tick, visuals);
        }
        return { gameEvents: this.buildVisualEvents(visuals) };
      }
      case 'jump-phase': {
        this.jumpToPhase(cmd.phase, ctx);
        return { gameEvents: [] };
      }
      case 'setup-mage-3-0-drill': {
        this.setupMage30Drill(ctx, cmd.demoMode === true);
        return { gameEvents: [] };
      }
      case 'setup-melee-4-1-drill': {
        this.setupMelee41Drill(cmd.scenario, cmd.autoAdvanceRandom === true, ctx);
        return { gameEvents: [] };
      }
      case 'setup-flame-skip-drill': {
        this.setupFlameSkipDrill(ctx);
        return { gameEvents: [] };
      }
      default:
        return undefined;
    }
  }

  private setupEastDrillArena(ctx: EncounterCommandContext, mageHandDead: boolean, element: OlmElement): void {
    this.clearAllHazardState();
    this.resetCooldowns();
    this.resetTutorialFlags();
    this.transitionTicks = 0;
    this.risingTicks = 0;
    this.isComplete = false;
    this.phase = 1;
    this.side = 'east';
    this.element = element;
    this.resetCycleState();

    for (const npc of ctx.world.getNpcs()) {
      ctx.despawnNpc(npc.id);
    }

    this.initPartStatesForPhase(ctx.tick, mageHandDead);
    for (const npc of this.buildWallNpcs(true, !mageHandDead, ctx.tick)) {
      ctx.spawnNpc(npc);
    }

    this.tutorialKeepClawsAlive = true;
    this.reinstallArenaConfig();
  }

  private setupMage30Drill(ctx: EncounterCommandContext, demoMode: boolean): void {
    this.setupEastDrillArena(ctx, false, 'crystal');
    this.tutorialForceMageSnap = demoMode;
    this.headDirection = 'MIDDLE';
    this.setPartIdleAnim(this.headAnim, olmHeadIdleSeq('MIDDLE', false), ctx.tick);
    this.cycleStep = OLM_CYCLE_STEP.AUTO_1;
    this.shiftedAuto = false;
    this.headActionTimer = ctx.tick >= 1 ? 5 : 4;
    ctx.teleportPlayer?.([...OLM_EAST_SOLO_TILES.pinky], 1536);
  }

  private pickRandomMeleeEntryScenario(exclude: OlmMeleeEntryScenarioId | null): OlmMeleeEntryScenarioId {
    const pool = exclude ? MELEE_ENTRY_SCENARIOS.filter((s) => s !== exclude) : MELEE_ENTRY_SCENARIOS;
    return pool[Math.floor(this.random() * pool.length)] ?? 'auto-null';
  }

  private configureMeleeEntryState(
    scenario: OlmMeleeEntryScenarioId,
    tick: number,
    headActionTimer: number,
    teleportPlayer?: (position: Coordinate, facing: number) => void,
  ): void {
    this.clearAllHazardState();
    this.resetCycleObservationState();
    this.activeEntryScenario = scenario;
    this.headDirection = 'RIGHT';
    this.setPartIdleAnim(this.headAnim, olmHeadIdleSeq('RIGHT', this.isEmpowered()), tick);
    this.specialIndex = 0; // Always Crystal Burst first so specials are clearly telegraphed & dodgeable.
    this.leftSideHit = false;
    this.rightSideHit = false;
    this.headActionTimer = headActionTimer;

    switch (scenario) {
      case 'auto-null':
        this.cycleStep = OLM_CYCLE_STEP.AUTO_1;
        this.shiftedAuto = false;
        break;
      case 'auto-auto':
        this.cycleStep = OLM_CYCLE_STEP.NULL;
        this.shiftedAuto = true;
        break;
      case 'auto-special':
        this.cycleStep = OLM_CYCLE_STEP.AUTO_2;
        this.shiftedAuto = false;
        break;
      case 'special-auto':
        this.cycleStep = OLM_CYCLE_STEP.SPECIAL;
        this.shiftedAuto = true;
        break;
    }

    teleportPlayer?.([...OLM_EAST_SOLO_TILES.thumb], 1536);
  }

  private setupMelee41Drill(
    scenario: OlmMeleeEntryScenario,
    autoAdvanceRandom: boolean,
    ctx: EncounterCommandContext,
  ): void {
    this.setupEastDrillArena(ctx, true, 'crystal');
    this.tutorialSuppressAutoReplacement = true;
    this.tutorialAutoAdvanceRandomEntry = autoAdvanceRandom;
    const initialTimer = ctx.tick >= 1 ? 5 : 4;

    if (scenario === 'synced') {
      this.activeEntryScenario = null;
      this.headDirection = 'RIGHT';
      this.setPartIdleAnim(this.headAnim, olmHeadIdleSeq('RIGHT', false), ctx.tick);
      this.cycleStep = OLM_CYCLE_STEP.AUTO_1;
      this.shiftedAuto = false;
      this.headActionTimer = initialTimer;
      ctx.teleportPlayer?.([...OLM_EAST_SOLO_TILES.pinky], 1536);
      return;
    }

    const resolved: OlmMeleeEntryScenarioId =
      scenario === 'random' ? this.pickRandomMeleeEntryScenario(null) : scenario;
    this.configureMeleeEntryState(resolved, ctx.tick, initialTimer, ctx.teleportPlayer);
  }

  private setupFlameSkipDrill(ctx: EncounterCommandContext): void {
    this.setupEastDrillArena(ctx, true, 'flame');
    this.tutorialSuppressAutoReplacement = true;
    this.tutorialRepeatFlameWallOnAuto = true;
    this.tutorialEmitFlameSkipMessage = true;
    this.headDirection = 'RIGHT';
    this.setPartIdleAnim(this.headAnim, olmHeadIdleSeq('RIGHT', false), ctx.tick);
    this.cycleStep = OLM_CYCLE_STEP.AUTO_1;
    this.shiftedAuto = false;
    this.phaseSpecialCooldown = 0;
    this.flameWallCooldown = 0;
    this.headActionTimer = ctx.tick >= 1 ? 5 : 4;
    ctx.teleportPlayer?.([...OLM_EAST_SOLO_TILES.pinky], 1536);
  }

  private recordObservedAction(action: OlmObservedAction): void {
    this.lastTwoActions = [...this.lastTwoActions.slice(-1), action];
    if (this.activeEntryScenario !== null) {
      this.entryObservationCount += 1;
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
    this.element = this.chooseElement(targetPhase);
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

  private performFourTickAction(
    ctx: EncounterContext,
    mechanics: Partial<MechanicsConfig>,
    visuals: VisualBatch,
    step: OlmCycleStep,
  ): void {
    const head = ctx.world.getNpc(OLM_HEAD_ACTOR_ID);
    const player = ctx.world.getPlayer();
    if (!head || !head.alive || !player || !player.alive) return;

    const visible = isInOlmFov(this.headDirection, this.side, ctx.playerPos);
    const s = lateralOffset(this.side, ctx.playerPos[1]);
    const empowered = this.isEmpowered();
    const leftHit = this.leftSideHit;
    const rightHit = this.rightSideHit;

    const prevShiftedAuto = this.shiftedAuto;
    const specialList = this.isEmpowered() ? P3_SPECIALS : P1_P2_SPECIALS;
    let specToFire: OlmClawSpecial | null = null;
    if (step === OLM_CYCLE_STEP.SPECIAL) {
      specToFire = specialList[this.specialIndex % specialList.length];
      this.specialIndex = (this.specialIndex + 1) % specialList.length;
    }

    const emitHeadAction = (
      outcome: OlmHeadActionOutcome,
      fromDirection: OlmHeadDirection,
      toDirection: OlmHeadDirection,
      completedMage30Cycle: boolean,
      completedMelee41Cycle: boolean,
    ): void => {
      ctx.tickEvents.emit({
        type: OLM_HEAD_ACTION_EVENT,
        outcome,
        fromDirection,
        toDirection,
        cycleStep: step,
        shiftedAuto: prevShiftedAuto,
        playerPos: [...ctx.playerPos],
        completedMage30Cycle,
        completedMelee41Cycle,
        entryScenario: this.activeEntryScenario,
      });
    };

    // Case A: Player outside current LOS -> turn toward player (no attack / no special).
    // Turning on AUTO_1 or AUTO_2 sets shiftedAuto = true for catchup on the following NULL / SPECIAL slot.
    // - From MIDDLE: turn toward the outer side the player is on (Mage Far -> LEFT, Pinky -> RIGHT).
    // - From RIGHT / LEFT when player is exclusively in the opposite outer zone: snap directly across.
    // - From RIGHT / LEFT when player is in the opposite-side ∩ MIDDLE overlap (e.g. Mage Mid / Melee Turn):
    //   snap all the way across if that opposite hand took a non-splash hit (3:0 Mage Hand), otherwise
    //   turn to MIDDLE (3:0 splash or 4:1 Melee Turn).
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

      let completedMage30Cycle = false;
      if (oldDir === 'MIDDLE' && newDir === 'RIGHT') {
        this.mage30Stage = 1;
        this.mage30Hits = 0;
        this.mage30Clean = true;
      } else if (this.mage30Stage === 1 && newDir === 'LEFT') {
        this.mage30Stage = 2;
      } else if (this.mage30Stage === 2 && oldDir === 'LEFT' && newDir === 'MIDDLE') {
        completedMage30Cycle = this.mage30Clean && this.mage30Hits >= 2;
        this.mage30Stage = 0;
        this.mage30Hits = 0;
        this.mage30Clean = true;
      }

      let completedMelee41Cycle = false;
      if (oldDir === 'RIGHT' && newDir === 'MIDDLE') {
        this.melee41SawAuto2Turn = step === OLM_CYCLE_STEP.AUTO_2;
        this.melee41SawSpecial = false;
      } else if (oldDir === 'MIDDLE' && newDir === 'RIGHT') {
        if (
          step === OLM_CYCLE_STEP.SPECIAL &&
          this.melee41SawAuto2Turn &&
          !this.melee41SawSpecial &&
          this.melee41Hits >= 2
        ) {
          completedMelee41Cycle = true;
        }
        this.melee41SawAuto2Turn = false;
        this.melee41Hits = 0;
        this.melee41SawSpecial = false;
      }

      emitHeadAction('turn', oldDir, newDir, completedMage30Cycle, completedMelee41Cycle);

      if (completedMelee41Cycle && this.tutorialAutoAdvanceRandomEntry) {
        const nextScenario = this.pickRandomMeleeEntryScenario(this.activeEntryScenario);
        this.configureMeleeEntryState(nextScenario, ctx.tick, 4, ctx.teleportPlayer);
        emitGameMessage(ctx.tickEvents, "4:1 locked! Next random scenario — watch Olm's next 2 attacks.", '#4ade80');
      }
      return;
    }

    // Case B: Player inside current LOS.
    const isShiftedSpecial = step === OLM_CYCLE_STEP.SPECIAL && this.shiftedAuto;
    const isAuto =
      step === OLM_CYCLE_STEP.AUTO_1 ||
      step === OLM_CYCLE_STEP.AUTO_2 ||
      (step === OLM_CYCLE_STEP.NULL && this.shiftedAuto) ||
      isShiftedSpecial;
    this.shiftedAuto = false;

    if (isAuto) {
      // Preserve pending claw hits across auto slots so a subsequent NULL/SPECIAL turn check can react.
      this.setPartOneShotAnim(
        this.headAnim,
        olmHeadAttackSeq(this.headDirection, empowered),
        ctx.tick,
        2,
        olmHeadIdleSeq(this.headDirection, empowered),
      );
      let flameSkipped = false;
      this.lastReplacementWasFlameSkip = false;
      if (this.tutorialRepeatFlameWallOnAuto && step === OLM_CYCLE_STEP.AUTO_1) {
        this.phaseSpecialCooldown = 0;
        this.flameWallCooldown = 0;
        flameSkipped = !this.fireFlameWall(ctx, visuals);
        if (flameSkipped && this.tutorialEmitFlameSkipMessage) {
          emitGameMessage(ctx.tickEvents, 'Flame Wall nulled (Flame Skip)!', '#38bdf8');
        }
      } else {
        this.performHeadAttack(head, player, ctx, mechanics, visuals);
        flameSkipped = this.lastReplacementWasFlameSkip;
      }
      let firedSpecial = false;
      if (
        isShiftedSpecial &&
        specToFire !== null &&
        mechanics.olmSpecials !== false &&
        this.phase !== 'head' &&
        this.canLeftClawPerformSpecials(ctx)
      ) {
        this.executeClawSpecial(specToFire, ctx);
        firedSpecial = true;
      }
      this.mage30Clean = false;
      this.mage30Stage = 0;
      if (firedSpecial) this.melee41SawSpecial = true;
      const outcome: OlmObservedAction = firedSpecial ? 'auto_and_special' : flameSkipped ? 'flame_skip' : 'auto';
      this.recordObservedAction(outcome);
      emitHeadAction(outcome, this.headDirection, this.headDirection, false, false);
      return;
    }

    // Non-auto visible slot (unshifted NULL or SPECIAL): fire Left Claw special first if scheduled,
    // then apply free-slot claw-hit turning (from MIDDLE or center s = 0) and the return to MIDDLE
    // from a side when standing near the centre without a fresh hit on that side's claw (every phase).
    this.leftSideHit = false;
    this.rightSideHit = false;

    let firedSpecial = false;
    if (
      step === OLM_CYCLE_STEP.SPECIAL &&
      specToFire !== null &&
      mechanics.olmSpecials !== false &&
      this.phase !== 'head' &&
      this.canLeftClawPerformSpecials(ctx)
    ) {
      this.executeClawSpecial(specToFire, ctx);
      firedSpecial = true;
      this.mage30Clean = false;
      this.mage30Stage = 0;
      this.melee41SawSpecial = true;
    }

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
      } else if (!rightHit && Math.abs(s) <= 2) {
        newDir = 'MIDDLE';
      }
    } else if (oldDir === 'LEFT') {
      if (rightHit && s === 0) {
        newDir = 'RIGHT';
      } else if (!leftHit && Math.abs(s) <= 2) {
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

    const outcome: OlmObservedAction = firedSpecial ? 'special' : 'null';
    this.recordObservedAction(outcome);
    emitHeadAction(outcome, oldDir, newDir, false, false);
  }

  private canLeftClawPerformSpecials(ctx: EncounterContext): boolean {
    return (
      this.leftClawState === 'active' &&
      this.transitionTicks <= 0 &&
      !this.isComplete &&
      ctx.world.getNpc(OLM_LEFT_CLAW_ACTOR_ID)?.alive === true
    );
  }

  private leftClawIdleSeq(): number {
    return this.rightClawState !== 'active' ? OLM_SEQS.leftClaw.crippledIdle : OLM_SEQS.leftClaw.idle;
  }

  private headProjectileStartHeight(): number {
    if (this.headDirection === 'LEFT') return 360;
    if (this.headDirection === 'RIGHT') return 355;
    return 340;
  }

  /** Game ticks from launch to the hitsplat for a flight of `endDelayCycles` client cycles. */
  private impactTicksFromEndDelayCycles(endDelayCycles: number): number {
    return Math.max(1, Math.floor((endDelayCycles - 1) / CYCLES_PER_TICK));
  }

  private pushHeadProjectile(
    visuals: VisualBatch,
    spotAnimId: number,
    target: NpcVisualTarget,
    endDelayCycles: number,
    endHeight = 0,
    slope = 5,
  ): void {
    const mouth = olmMouthTile(this.side, this.headDirection);
    visuals.projectiles.push({
      spotAnimId,
      sourcePosition: [mouth[0] + 0.5, mouth[1] + 0.5],
      target,
      startDelayCycles: 32,
      endDelayCycles,
      slope,
      startOffset: 0,
      startHeight: this.headProjectileStartHeight(),
      endHeight,
    });
  }

  /**
   * Every head attack (standard auto, Prayer Sphere, or phase-specific attack — not turns) rolls a
   * 1/5 chance to switch Olm's active auto style (Mod Ash 1287733801398009857, verified across 502
   * RSProx auto pairs).
   */
  private rollHeadAttackStyle(): 'magic' | 'range' {
    const style: 'magic' | 'range' =
      this.random() < OLM_AUTO_STYLE_KEEP_CHANCE
        ? this.lastAutoStyle
        : this.lastAutoStyle === 'magic'
          ? 'range'
          : 'magic';
    this.lastAutoStyle = style;
    return style;
  }

  /**
   * Head attack selection (B1 model, verified against RSProx N = 693 & RuneLogs 212 full raids):
   * 1. Roll 1/5 style switch on every head attack.
   * 2. Roll 1/3 (P1/P2) or 1/2 (P3/Head) for the special pool:
   *    - Elemental phase attacks (shared 20t cooldown + 3-attack phase-start elemental lockout);
   *      until elemental phases land, an eligible elemental slot consumes the shared 20t cooldown
   *      and falls back to a standard auto without rolling a Prayer Sphere.
   *    - Head Phase Life Siphon (independent 80t cooldown, not gated by the shared elemental CD).
   * 3. On a failed special roll or when no special is eligible, roll 1/12 for a Prayer Sphere
   *    (subject to its own 20t cooldown), otherwise fire a standard Magic/Ranged auto.
   */
  private performHeadAttack(
    head: NpcActor,
    player: PlayerActor,
    ctx: EncounterContext,
    mechanics: Partial<MechanicsConfig>,
    visuals: VisualBatch,
  ): void {
    const autoStyle = this.rollHeadAttackStyle();
    const phaseAttackIndex = this.phaseHeadAttackCount;
    this.phaseHeadAttackCount++;

    if (mechanics.olmSpecials === false || this.tutorialSuppressAutoReplacement) {
      this.fireStandardAutoAttack(head, player, ctx, visuals, autoStyle);
      return;
    }

    const specialChance = this.isEmpowered() ? 0.5 : 1 / 3;
    const elementalReady =
      (this.phase === 'head' || phaseAttackIndex >= OLM_PHASE_SPECIAL_START_LOCKOUT_ATTACKS) &&
      this.phaseSpecialCooldown === 0;
    const candidates: Array<() => void> = [];

    if (elementalReady) {
      const hasAcid = this.element === 'acid' || this.element === 'empowered';
      const hasFlame = this.element === 'flame' || this.element === 'empowered';
      const hasCrystal = this.element === 'crystal' || this.element === 'empowered';
      if (hasAcid && this.acidDripCooldown === 0) {
        candidates.push(() => this.fireAcidDrip(ctx));
      }
      if (hasAcid && this.acidSprayCooldown === 0) {
        candidates.push(() => this.fireAcidSpray(ctx, visuals));
      }
      if (hasFlame && this.flameWallCooldown === 0) {
        candidates.push(() => {
          this.lastReplacementWasFlameSkip = !this.fireFlameWall(ctx, visuals);
        });
      }
      if (hasFlame && this.deepBurnCooldown === 0) {
        candidates.push(() => this.fireDeepBurn(player, ctx, visuals));
      }
      if (hasCrystal && this.targetedCrystalsCooldown === 0) {
        candidates.push(() => this.fireTargetedFallingCrystals(ctx, visuals));
      }
      if (hasCrystal && this.crystalBombCooldown === 0) {
        candidates.push(() => this.fireCrystalBomb(ctx, visuals));
      }
    }

    if (this.phase === 'head' && this.lifeSiphonCooldown === 0) {
      candidates.push(() => this.fireLifeSiphon(ctx, visuals));
    }

    if (candidates.length > 0 && this.random() < specialChance) {
      candidates[Math.floor(this.random() * candidates.length)]();
      return;
    }

    if (this.prayerSphereCooldown === 0 && this.random() < OLM_PRAYER_SPHERE_FALLBACK_CHANCE) {
      const sphere = ALL_SPHERES[Math.floor(this.random() * ALL_SPHERES.length)];
      this.firePrayerSphere(player, sphere, ctx, mechanics, visuals);
      return;
    }

    this.fireStandardAutoAttack(head, player, ctx, visuals, autoStyle);
  }

  private fireStandardAutoAttack(
    head: NpcActor,
    player: PlayerActor,
    ctx: EncounterContext,
    visuals: VisualBatch,
    style: 'magic' | 'range',
  ): void {
    const formulaAttacker = npcFormulaActor(head);
    const roll = formulaAttacker
      ? resolveNpcAttack({
          attacker: formulaAttacker,
          target: playerFormulaActor(player),
          targetEquipmentStats: player.equipmentStats,
          targetPrayerMultipliers: lookupPrayerMultipliersFromState(player.activePrayer, player.boostPrayers),
          style: style === 'magic' ? 'magic' : 'ranged',
          random: this.random,
          maxHitOverride: olmAutoMaxHit(this.phase),
        })
      : { accuracySucceeded: false, rolledDamage: 0 };

    const dist = chebyshevDistance(olmMouthTile(this.side, this.headDirection), ctx.playerPos);
    const endDelayCycles = OLM_AUTO_BASE_END_CYCLES + OLM_AUTO_CYCLES_PER_TILE * dist;
    const impactDelayTicks = this.impactTicksFromEndDelayCycles(endDelayCycles);

    ctx.queueNpcHit?.({
      attackerId: head.id,
      targetId: player.id,
      style,
      attackKind: style === 'magic' ? 'magic_shadow' : 'range_arrow',
      rolledDamage: roll.rolledDamage,
      accuracySucceeded: roll.accuracySucceeded,
      impactDelayTicks,
      prayerReduction: { type: 'reduce', value: OLM_AUTO_PROTECTED_SHARE },
      prayerCheckAt: 'launch',
      sourceDeathPolicy: 'persist',
    });

    this.pushHeadProjectile(
      visuals,
      style === 'magic' ? OLM_SPOTANIMS.magicAuto : OLM_SPOTANIMS.rangeAuto,
      actorVisualTarget(player),
      endDelayCycles,
      160,
    );
  }

  private launchQueuedDebugSpheres(
    ctx: EncounterContext,
    mechanics: Partial<MechanicsConfig>,
    player: PlayerActor,
    visuals: VisualBatch,
  ): void {
    const queued = this.queuedDebugSpheres;
    this.queuedDebugSpheres = [];
    if (!ctx.world.getNpc(OLM_HEAD_ACTOR_ID)?.alive) return;
    for (const sphere of queued) this.firePrayerSphere(player, sphere, ctx, mechanics, visuals);
  }

  private executeClawSpecial(special: OlmClawSpecial, ctx: EncounterContext): void {
    const idleSeq = this.leftClawIdleSeq();
    const solo = this.rightClawState !== 'active';

    switch (special) {
      case OLM_CLAW_SPECIAL.CRYSTAL_BURST:
        this.spawnCrystalBurst(ctx.playerPos, ctx.tick);
        break;
      case OLM_CLAW_SPECIAL.LIGHTNING:
        this.spawnLightningWave(ctx.tick);
        break;
      case OLM_CLAW_SPECIAL.TELEPORT_PORTALS:
        this.spawnTeleportPortal(ctx.playerPos, ctx.tick);
        break;
      case OLM_CLAW_SPECIAL.LEFT_HAND_HEAL:
        this.leftClawAutoHealTicks = OLM_AUTO_HEAL_DURATION_TICKS;
        this.setPartOneShotAnim(
          this.leftClawAnim,
          OLM_SEQS.leftClaw.autoHealSpec,
          ctx.tick,
          OLM_AUTO_HEAL_DURATION_TICKS,
          solo ? OLM_SEQS.leftClaw.crippledIdle : idleSeq,
        );
        emitGameMessage(ctx.tickEvents, 'The Great Olm starts siphoning damage into its left claw!', '#c084fc');
        break;
    }

    ctx.tickEvents.emit({
      type: OLM_CLAW_SPECIAL_EVENT,
      special,
      position: [...OLM_NPC_SPAWNS[this.side].leftClaw],
    });
  }

  private spawnCrystalBurst(playerPos: Coordinate, tick: number): void {
    const seqId =
      this.rightClawState !== 'active' ? OLM_SEQS.leftClaw.crystalBurstSoloSpec : OLM_SEQS.leftClaw.crystalBurstSpec;
    this.setPartOneShotAnim(this.leftClawAnim, seqId, tick, 3, this.leftClawIdleSeq());
    this.crystalBursts.push({ x: playerPos[0], y: playerPos[1], ticksRemaining: 4, erupted: false });
  }

  private spawnLightningWave(tick: number): void {
    const seqId =
      this.rightClawState !== 'active' ? OLM_SEQS.leftClaw.lightningSoloSpec : OLM_SEQS.leftClaw.lightningSpec;
    this.setPartOneShotAnim(this.leftClawAnim, seqId, tick, 3, this.leftClawIdleSeq());
    const columns: number[] = [];
    for (let x = OLM_ARENA_RECT.minX; x <= OLM_ARENA_RECT.maxX; x++) {
      columns.push(x);
    }
    this.shuffleInPlace(columns);
    // 2 North->South bolts starting at the northernmost walkable row of each column (dy = -1);
    // 2 South->North bolts starting at y = minY (35, dy = +1).
    const northStartY = (x: number): number =>
      isOlmMainFloorTile(x, OLM_ARENA_RECT.maxY) ? OLM_ARENA_RECT.maxY : OLM_ARENA_RECT.maxY - 1;
    this.lightningBolts.push(
      { id: `bolt-${this.nextHazardId++}`, x: columns[0], y: northStartY(columns[0]), dy: -1, firstStep: true },
      { id: `bolt-${this.nextHazardId++}`, x: columns[1], y: northStartY(columns[1]), dy: -1, firstStep: true },
      { id: `bolt-${this.nextHazardId++}`, x: columns[2], y: OLM_ARENA_RECT.minY, dy: 1, firstStep: true },
      { id: `bolt-${this.nextHazardId++}`, x: columns[3], y: OLM_ARENA_RECT.minY, dy: 1, firstStep: true },
    );
  }

  private spawnTeleportPortal(playerPos: Coordinate, tick: number): void {
    const seqId = this.rightClawState !== 'active' ? OLM_SEQS.leftClaw.portalsSoloSpec : OLM_SEQS.leftClaw.portalsSpec;
    this.setPartOneShotAnim(this.leftClawAnim, seqId, tick, 3, this.leftClawIdleSeq());
    const tile = this.pickRandomWalkableTile((candidate) => {
      const d = Math.max(Math.abs(candidate[0] - playerPos[0]), Math.abs(candidate[1] - playerPos[1]));
      return d >= 1 && d <= 10;
    });
    if (tile) {
      this.portals.push({ id: `portal-${this.nextHazardId++}`, x: tile[0], y: tile[1], ticksRemaining: 8 });
    }
  }

  /**
   * Launch a Prayer Sphere. A protection prayer on at launch is switched off and prayer points are
   * halved ("Your prayers have been sapped."); other prayers stay on, and without a protection prayer
   * nothing changes. The impact then only checks the prayer (`stepPendingSpheres`).
   */
  private firePrayerSphere(
    player: PlayerActor,
    sphere: PrayerSphereType,
    ctx: EncounterContext,
    mechanics: Partial<MechanicsConfig>,
    visuals: VisualBatch,
  ): void {
    this.prayerSphereCooldown = OLM_PRAYER_SPHERE_COOLDOWN_TICKS;
    const sapped = player.activePrayer !== null && PROTECTION_PRAYERS.has(player.activePrayer);
    if (sapped) this.sapPrayers(player, ctx, mechanics);

    const [text, color] =
      sphere === 'magic'
        ? ['The Great Olm fires a sphere of magical power your way.', CHAT_HIGHLIGHT_COLORS.blue]
        : sphere === 'range'
          ? ['The Great Olm fires a sphere of accuracy and dexterity your way.', CHAT_HIGHLIGHT_COLORS.green]
          : ['The Great Olm fires a sphere of aggression your way.', CHAT_HIGHLIGHT_COLORS.red];
    emitGameMessage(ctx.tickEvents, sapped ? `${text} Your prayers have been sapped.` : text, color);

    this.pendingSpheres.push({ sphere, impactTick: ctx.tick + OLM_PRAYER_SPHERE_DELAY_TICKS });
    const spotAnimId =
      sphere === 'magic'
        ? OLM_SPOTANIMS.magicSphere
        : sphere === 'range'
          ? OLM_SPOTANIMS.rangeSphere
          : OLM_SPOTANIMS.meleeSphere;
    this.pushHeadProjectile(
      visuals,
      spotAnimId,
      actorVisualTarget(player),
      OLM_PRAYER_SPHERE_DELAY_TICKS * CYCLES_PER_TICK,
      160,
    );
  }

  private sapPrayers(player: PlayerActor, ctx: EncounterContext, mechanics: Partial<MechanicsConfig>): void {
    ctx.setProtectionPrayer?.(null);
    if (mechanics.infinitePrayer) return;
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
      player.boostPrayers = [];
      player.independentPrayers = [];
      player.quickPrayersActive = false;
      ctx.tickEvents.emit({ type: 'prayer_depleted', actorId: player.id });
    } else {
      player.prayerState = { ...player.prayerState, points: nextPoints };
    }
    player.stats = withStatCurrent(player.stats, 'prayer', nextPoints);
  }

  /**
   * Acid Drip: 13-tick trail spawning LOC 30032 pools behind the moving player (https://oldschool.runescape.wiki/w/Great_Olm#Acid_phase;
   * long-tier 76t lockout / 80t min spacing + shared 16t elemental lockout).
   */
  private fireAcidDrip(ctx: EncounterContext): void {
    this.phaseSpecialCooldown = OLM_PHASE_SPECIAL_COOLDOWN_TICKS;
    this.acidDripCooldown = OLM_LONG_ELEMENTAL_COOLDOWN_TICKS;
    this.acidDripTicks = 13;
    this.lastAcidPlayerPos = [...ctx.playerPos];
    emitGameMessage(ctx.tickEvents, 'The Great Olm smothers you in acid!', '#22c55e');
    this.spawnAcidPoolIfClear(ctx.playerPos[0], ctx.playerPos[1]);
  }

  /**
   * Acid Spray: launches 6 distance-scaled `acidSpit` (1354) projectiles spawning 16-tick LOC 30032
   * pools (https://oldschool.runescape.wiki/w/Great_Olm#Acid_phase + RSProx `MAP_PROJANIM` curve;
   * short-tier 44t lockout / 48t min spacing + shared 16t elemental lockout).
   */
  private fireAcidSpray(ctx: EncounterContext, visuals: VisualBatch): void {
    this.phaseSpecialCooldown = OLM_PHASE_SPECIAL_COOLDOWN_TICKS;
    this.acidSprayCooldown = OLM_SHORT_ELEMENTAL_COOLDOWN_TICKS;
    emitGameMessage(ctx.tickEvents, 'The Great Olm sprays acid across the chamber!', '#22c55e');
    const mouth = olmMouthTile(this.side, this.headDirection);
    const targets = this.pickDistinctWalkableTiles(6);
    for (const tile of targets) {
      const dist = chebyshevDistance(mouth, tile);
      const endDelayCycles = Math.min(146, Math.max(51, 41 + 8 * dist));
      const impactDelayTicks = this.impactTicksFromEndDelayCycles(endDelayCycles);
      this.pushHeadProjectile(
        visuals,
        OLM_SPOTANIMS.acidSpit,
        { kind: 'tile', position: [...tile] },
        endDelayCycles,
      );
      this.pendingCallbacks.push({
        impactTick: ctx.tick + impactDelayTicks,
        run: () => this.spawnAcidPoolIfClear(tile[0], tile[1]),
      });
    }
  }

  /**
   * Flame Wall: traps the player on `corridorY ± 1` unless standing on the two outer N/S Flame Skip rows
   * (https://oldschool.runescape.wiki/w/Great_Olm#Flame_phase + RSProx `sub-843`/`sub-3282`;
   * long-tier 76t lockout / 80t min spacing + shared 16t elemental lockout).
   */
  private fireFlameWall(ctx: EncounterContext, visuals: VisualBatch): boolean {
    this.phaseSpecialCooldown = OLM_PHASE_SPECIAL_COOLDOWN_TICKS;
    this.flameWallCooldown = OLM_LONG_ELEMENTAL_COOLDOWN_TICKS;
    if (!canSpawnOlmFlameWallAt(ctx.playerPos)) {
      // Flame Skip: insufficient N/S clearance -> attack fails with no walls, auto fallback, or catch-up.
      return false;
    }
    emitGameMessage(ctx.tickEvents, 'The Great Olm conjures walls of flame!', '#f97316');
    this.startFlameWall(ctx.playerPos, visuals);
    return true;
  }

  private startFlameWall(playerPos: Coordinate, visuals: VisualBatch): void {
    if (!canSpawnOlmFlameWallAt(playerPos)) return;
    const corridorY = Math.max(OLM_ARENA_RECT.minY, Math.min(OLM_ARENA_RECT.maxY, playerPos[1]));
    const farWallX = this.side === 'east' ? OLM_ARENA_RECT.minX : OLM_ARENA_RECT.maxX;
    const stepX = this.side === 'east' ? 1 : -1;
    const rows: number[] = [];
    if (corridorY - 1 >= OLM_ARENA_RECT.minY) rows.push(corridorY - 1);
    if (corridorY + 1 <= OLM_ARENA_RECT.maxY) rows.push(corridorY + 1);

    for (const rowY of rows) {
      this.pushHeadProjectile(visuals, OLM_SPOTANIMS.fireWallTravel1, { kind: 'tile', position: [farWallX, rowY] }, 60);
      for (let i = 0; i < FLAME_WALL_WAVE_SLOPES.length; i++) {
        const destX = farWallX + stepX * (i + 1);
        if (!isOlmMainFloorTile(destX, rowY)) continue;
        visuals.projectiles.push({
          spotAnimId: OLM_SPOTANIMS.fireWallTravel2,
          sourcePosition: [farWallX + 0.5, rowY + 0.5],
          target: { kind: 'tile', position: [destX, rowY] },
          startDelayCycles: 60,
          endDelayCycles: 90,
          slope: FLAME_WALL_WAVE_SLOPES[i],
          startOffset: 0,
          startHeight: 0,
          endHeight: 0,
        });
      }
    }

    this.flameWalls.push({
      corridorY,
      farWallX,
      blockTicks: 2,
      blocked: false,
      warningTicks: 4,
      activeTicks: 7,
      spawned: false,
      fireActorIds: [],
      fireTiles: [],
    });
  }

  /**
   * Deep Burn: distance-scaled `burnProjectile` (1349) applying a 32-tick burn pulsing every 8 ticks
   * for 5 typeless damage and `-2` to combat stats (https://oldschool.runescape.wiki/w/Great_Olm#Flame_phase
   * + RSProx captures; long-tier 76t lockout / 80t min spacing + shared 16t elemental lockout).
   */
  private fireDeepBurn(player: PlayerActor, ctx: EncounterContext, visuals: VisualBatch): void {
    this.phaseSpecialCooldown = OLM_PHASE_SPECIAL_COOLDOWN_TICKS;
    this.deepBurnCooldown = OLM_LONG_ELEMENTAL_COOLDOWN_TICKS;
    emitGameMessage(ctx.tickEvents, 'The Great Olm launches a searing flame!', '#f97316');
    const dist = chebyshevDistance(olmMouthTile(this.side, this.headDirection), ctx.playerPos);
    const endDelayCycles = Math.max(
      56,
      Math.min(126, OLM_AUTO_BASE_END_CYCLES + OLM_AUTO_CYCLES_PER_TILE * dist),
    );
    const impactDelayTicks = this.impactTicksFromEndDelayCycles(endDelayCycles);
    this.pushHeadProjectile(
      visuals,
      OLM_SPOTANIMS.burnProjectile,
      actorVisualTarget(player),
      endDelayCycles,
      160,
      0,
    );
    this.pendingCallbacks.push({
      impactTick: ctx.tick + impactDelayTicks,
      run: (impactCtx) => {
        this.burnTicksRemaining = 32;
        emitGameMessage(impactCtx.tickEvents, 'You feel a deep burning within you.', '#f97316');
      },
    });
  }

  /**
   * Targeted Falling Crystals: drops 5 player-tracking crystals every 2 ticks (`1352` + warning `246` ->
   * shatter `1353`; https://oldschool.runescape.wiki/w/Great_Olm#Crystal_phase + RSProx `MAP_PROJANIM`;
   * long-tier 76t lockout / 80t min spacing + shared 16t elemental lockout).
   */
  private fireTargetedFallingCrystals(ctx: EncounterContext, visuals: VisualBatch): void {
    this.phaseSpecialCooldown = OLM_PHASE_SPECIAL_COOLDOWN_TICKS;
    this.targetedCrystalsCooldown = OLM_LONG_ELEMENTAL_COOLDOWN_TICKS;
    this.targetedCrystalsRemaining = 4;
    this.targetedCrystalDelay = 2;
    emitGameMessage(ctx.tickEvents, 'The Great Olm shatters crystals from the ceiling!', '#c084fc');
    this.spawnTargetedFallingCrystal(ctx.playerPos, ctx.tick, visuals);
  }

  /**
   * Crystal Bomb: lobs distance-scaled `crystalBombProjectile` (1357) spawning LOC `29766`
   * (https://oldschool.runescape.wiki/w/Great_Olm#Crystal_phase + RSProx captures; short-tier 44t
   * lockout / 48t min spacing + shared 16t elemental lockout, fixed 7-tick post-impact fuse).
   */
  private fireCrystalBomb(ctx: EncounterContext, visuals: VisualBatch): void {
    this.phaseSpecialCooldown = OLM_PHASE_SPECIAL_COOLDOWN_TICKS;
    this.crystalBombCooldown = OLM_SHORT_ELEMENTAL_COOLDOWN_TICKS;
    emitGameMessage(ctx.tickEvents, 'The Great Olm lobs a massive crystal bomb!', '#ef4444');
    this.startCrystalBomb(ctx.tick, visuals);
  }

  private startCrystalBomb(tick: number, visuals: VisualBatch): void {
    const tile = this.pickRandomWalkableTile();
    if (!tile) return;
    const dist = chebyshevDistance(olmMouthTile(this.side, this.headDirection), tile);
    const endDelayCycles = Math.min(146, Math.max(66, 46 + 8 * dist));
    const impactDelayTicks = this.impactTicksFromEndDelayCycles(endDelayCycles);
    this.pushHeadProjectile(
      visuals,
      OLM_SPOTANIMS.crystalBombProjectile,
      { kind: 'tile', position: [...tile] },
      endDelayCycles,
    );
    this.pendingCallbacks.push({
      impactTick: tick + impactDelayTicks,
      run: () => {
        this.crystalBombs.push({ x: tile[0], y: tile[1], ticksRemaining: 8 });
      },
    });
  }

  private fireLifeSiphon(ctx: EncounterContext, visuals: VisualBatch): void {
    this.lifeSiphonCooldown = OLM_LIFE_SIPHON_COOLDOWN_TICKS;
    emitGameMessage(ctx.tickEvents, 'The Great Olm attempts to siphon your life!', '#38bdf8');
    this.startLifeSiphon(ctx.playerPos, ctx.tick, visuals);
  }

  private startLifeSiphon(playerPos: Coordinate, tick: number, visuals: VisualBatch): void {
    const nearby = this.pickDistinctWalkableTiles(2, (loc) => {
      const d = Math.max(Math.abs(loc[0] - playerPos[0]), Math.abs(loc[1] - playerPos[1]));
      return d >= 1 && d <= 7;
    });
    const finalTiles = nearby.length >= 2 ? nearby : this.pickDistinctWalkableTiles(2);
    if (finalTiles.length === 0) return;

    const mouth = olmMouthTile(this.side, this.headDirection);
    let maxImpactDelayTicks = 2;
    for (const tile of finalTiles) {
      const dist = chebyshevDistance(mouth, tile);
      const endDelayCycles = Math.min(146, Math.max(76, 56 + 6 * dist));
      const impactDelayTicks = this.impactTicksFromEndDelayCycles(endDelayCycles);
      maxImpactDelayTicks = Math.max(maxImpactDelayTicks, impactDelayTicks);
      this.pushHeadProjectile(
        visuals,
        OLM_SPOTANIMS.healSpit,
        { kind: 'tile', position: [...tile] },
        endDelayCycles,
      );
    }
    this.pendingCallbacks.push({
      impactTick: tick + maxImpactDelayTicks,
      run: () => {
        this.lifeSiphons.push({
          id: `siphon-${this.nextHazardId++}`,
          pools: finalTiles.map(([x, y]) => ({ x, y })),
          ticksRemaining: 5,
        });
      },
    });
  }

  private spawnFallingCrystal(tile: Coordinate, _tick: number, visuals: VisualBatch): void {
    const id = `fall-${this.nextHazardId++}`;
    this.fallingCrystals.push({ id, x: tile[0], y: tile[1], ticksRemaining: 4 });
    visuals.projectiles.push({
      spotAnimId: OLM_SPOTANIMS.fallingCrystal,
      sourcePosition: [tile[0] + 0.5, tile[1] + 0.5],
      target: { kind: 'tile', position: [...tile] },
      startDelayCycles: 0,
      endDelayCycles: 4 * CYCLES_PER_TICK,
      slope: 10,
      startOffset: 64,
      startHeight: 1000,
      endHeight: 0,
    });
  }

  private spawnTargetedFallingCrystal(tile: Coordinate, _tick: number, visuals: VisualBatch): void {
    const id = `fall-${this.nextHazardId++}`;
    this.fallingCrystals.push({ id, x: tile[0], y: tile[1], ticksRemaining: 3, targeted: true });
    visuals.graphics.push({
      spotAnimId: OLM_SPOTANIMS.targetedCrystalWarning,
      target: { kind: 'tile', position: [...tile] },
      delayCycles: 0,
      height: 0,
    });
    visuals.projectiles.push({
      spotAnimId: OLM_SPOTANIMS.targetedCrystal,
      sourcePosition: [tile[0] + 0.5, tile[1] + 0.5],
      target: { kind: 'tile', position: [...tile] },
      startDelayCycles: 0,
      endDelayCycles: 2 * CYCLES_PER_TICK,
      slope: 10,
      startOffset: 64,
      startHeight: 1000,
      endHeight: 0,
    });
  }

  private spawnAcidPoolIfClear(x: number, y: number): void {
    if (this.acidPools.some((pool) => pool.x === x && pool.y === y)) return;
    this.acidPools.push({ x, y, ticksRemaining: 16 });
  }

  /**
   * Run on Olm's fixed 8-tick non-auto steps (`NULL` / `SPECIAL`): sums Melee hits from the
   * just-finished 8-tick bucket (`hit.tick < ctx.tick`) and resets the bucket so damage never
   * carries across a check boundary. Hits landing on the check tick itself start the following
   * bucket, so a clench never fires on the hit tick itself (recordings: 2–6 ticks after the hit;
   * RuneLogs duo `b62734a2` P2 confirms fixed 8-tick buckets).
   */
  private clenchLeftClawIfDue(ctx: EncounterContext): void {
    let windowDamage = 0;
    const nextWindowHits: { readonly tick: number; readonly damage: number }[] = [];
    for (const hit of this.leftClawWindowHits) {
      if (hit.tick < ctx.tick) {
        windowDamage += hit.damage;
      } else {
        nextWindowHits.push(hit);
      }
    }
    this.leftClawWindowHits = nextWindowHits;

    if (windowDamage < OLM_CLENCH_DAMAGE_THRESHOLD) return;
    if (this.phase !== 1 && this.phase !== 2) return;
    if (this.rightClawState !== 'active' || this.leftClawState !== 'active') return;
    const claw = ctx.world.getNpc(OLM_LEFT_CLAW_ACTOR_ID);
    if (!claw?.alive) return;
    this.leftClawState = 'clenched';
    this.leftClawClenchTicks = OLM_CLENCH_DURATION_TICKS;
    // Attacks on the clenched claw are refused with its message (`attackBlockedMessage`); the block
    // lifts on the tick it opens (`stepClawTimers`).
    claw.attackBlockedUntilTick = ctx.tick + OLM_CLENCH_DURATION_TICKS;
    this.leftClawWindowHits = [];
    this.setPartOneShotAnim(this.leftClawAnim, OLM_SEQS.leftClaw.clench, ctx.tick, 2, OLM_SEQS.leftClaw.clenchedIdle);
    emitGameMessage(ctx.tickEvents, "The Great Olm's left claw clenches to protect itself temporarily.");
  }

  private liftLeftClawAttackBlock(ctx: EncounterContext): void {
    const claw = ctx.world.getNpc(OLM_LEFT_CLAW_ACTOR_ID);
    if (claw) claw.attackBlockedUntilTick = undefined;
  }

  private stepClawTimers(ctx: EncounterContext): void {
    if (this.leftClawState === 'clenched') {
      this.leftClawClenchTicks--;
      if (this.leftClawClenchTicks <= 0) {
        this.leftClawState = 'active';
        this.leftClawClenchTicks = 0;
        this.liftLeftClawAttackBlock(ctx);
        this.leftClawWindowHits = [];
        this.setPartOneShotAnim(this.leftClawAnim, OLM_SEQS.leftClaw.unclench, ctx.tick, 2, OLM_SEQS.leftClaw.idle);
      }
    }

    if (this.leftClawAutoHealTicks > 0) {
      this.leftClawAutoHealTicks--;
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

  /** P3: a claw left down for the whole window comes back at full HP, unattackable for its first ticks. */
  private reviveClaw(hand: 'left' | 'right', ctx: EncounterContext): void {
    const spawns = OLM_NPC_SPAWNS[this.side];
    const targetableFromTick = ctx.tick + OLM_PART_UNATTACKABLE_TICKS;
    if (hand === 'left') {
      this.leftClawState = 'active';
      this.leftClawCrippleTicks = 0;
      this.leftClawWindowHits = [];
      this.setPartOneShotAnim(this.leftClawAnim, OLM_SEQS.leftClaw.rise, ctx.tick, 3, OLM_SEQS.leftClaw.idle);
      if (ctx.world.getNpc(OLM_LEFT_CLAW_ACTOR_ID)) ctx.despawnNpc(OLM_LEFT_CLAW_ACTOR_ID);
      ctx.spawnNpc(
        createOlmLeftClawActor({
          position: spawns.leftClaw,
          facingAngle: spawns.facingAngle,
          addedTick: ctx.tick,
          targetableFromTick,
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
          targetableFromTick,
        }),
      );
    }
    emitGameMessage(ctx.tickEvents, `The Great Olm regains control of its ${hand} claw!`);
  }

  private handleClawDefeated(hand: 'left' | 'right', tick: number, ctx: EncounterContext): void {
    if (this.phase === 1 || this.phase === 2) {
      if (hand === 'left') {
        if (this.leftClawState === 'defeated') return;
        this.leftClawState = 'defeated';
        this.leftClawClenchTicks = 0;
        this.leftClawAutoHealTicks = 0;
        this.setPartOneShotAnim(this.leftClawAnim, OLM_SEQS.leftClaw.fall, tick, 3, OLM_SEQS.leftClaw.hidden);
        ctx.despawnNpc(OLM_LEFT_CLAW_ACTOR_ID);
      } else {
        if (this.rightClawState === 'defeated') return;
        this.rightClawState = 'defeated';
        this.setPartOneShotAnim(this.rightClawAnim, OLM_SEQS.rightClaw.fall, tick, 3, OLM_SEQS.rightClaw.hidden);
        ctx.despawnNpc(OLM_RIGHT_CLAW_ACTOR_ID);
        if (this.leftClawState === 'clenched') {
          this.leftClawState = 'active';
          this.liftLeftClawAttackBlock(ctx);
          this.leftClawClenchTicks = 0;
          this.leftClawWindowHits = [];
          this.setPartOneShotAnim(
            this.leftClawAnim,
            OLM_SEQS.leftClaw.crippleFromClench,
            tick,
            3,
            OLM_SEQS.leftClaw.crippledIdle,
          );
        } else if (this.leftClawState === 'active') {
          this.leftClawWindowHits = [];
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
        this.beginPhaseTransition(ctx);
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
        this.leftClawAutoHealTicks = 0;
        this.setPartOneShotAnim(
          this.leftClawAnim,
          wasClenched ? OLM_SEQS.leftClaw.crippleFromClench : OLM_SEQS.leftClaw.crippleFromOpen,
          tick,
          3,
          OLM_SEQS.leftClaw.crippledIdle,
        );
        ctx.despawnNpc(OLM_LEFT_CLAW_ACTOR_ID);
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
      }
    }
  }

  /**
   * P1/P2 last claw death: Olm stops acting, the head falls {@link OLM_FALL_DELAY_TICKS} later and
   * rises on the other wall {@link OLM_FALL_TO_RISE_TICKS} after that (`completeNpcBand` counts down).
   */
  private beginPhaseTransition(ctx: EncounterContext): void {
    this.transitionTicks = OLM_FALL_DELAY_TICKS + OLM_FALL_TO_RISE_TICKS;
    if (ctx.world.getNpc(OLM_LEFT_CLAW_ACTOR_ID)) ctx.despawnNpc(OLM_LEFT_CLAW_ACTOR_ID);
    if (ctx.world.getNpc(OLM_RIGHT_CLAW_ACTOR_ID)) ctx.despawnNpc(OLM_RIGHT_CLAW_ACTOR_ID);
    this.reinstallArenaConfig();
  }

  private startHeadFall(ctx: EncounterContext): void {
    this.headState = 'fallen';
    this.setPartOneShotAnim(this.headAnim, OLM_SEQS.headNormal.fall, ctx.tick, 3, OLM_SEQS.headNormal.hidden);
    ctx.tickEvents.emit({
      type: OLM_PHASE_ANIM_EVENT,
      kind: 'fall',
      position: [...OLM_NPC_SPAWNS[this.side].head],
    });
    this.clearTemporaryEffects(ctx);
    if (ctx.world.getNpc(OLM_HEAD_ACTOR_ID)) ctx.despawnNpc(OLM_HEAD_ACTOR_ID);
  }

  /**
   * The rise: the next phase's parts appear on the other wall, unattackable for
   * {@link OLM_PART_UNATTACKABLE_TICKS}; their rise animations start a tick later
   * (`startRiseAnimations`), and the first head action comes one action gap after the window.
   */
  private completePhaseTransition(ctx: EncounterContext): void {
    const prevPhase = this.phase;
    const prevElement = this.element;

    this.phase = prevPhase === 1 ? 2 : 3;
    this.side = this.side === 'east' ? 'west' : 'east';
    this.element = this.chooseElement(this.phase, prevElement);
    this.resetCycleState();
    this.resetCooldowns();

    // Evict player from the newly occupied wall alcove if they stood in it during transition.
    const playerPos = this.livePlayerPos(ctx);
    const blockedAlcove: Coordinate = this.side === 'east' ? [38, 48] : [27, 40];
    if (playerPos[0] === blockedAlcove[0] && playerPos[1] === blockedAlcove[1]) {
      const safeX = this.side === 'east' ? OLM_ARENA_RECT.maxX : OLM_ARENA_RECT.minX;
      ctx.teleportPlayer([safeX, blockedAlcove[1]], ctx.world.getPlayer()?.facing ?? 0);
    }

    this.headState = 'active';
    this.leftClawState = 'active';
    this.rightClawState = 'active';
    this.resetClawTimers();

    // Still below the wall until the rise animations start next tick.
    this.setPartIdleAnim(this.headAnim, OLM_SEQS.headNormal.hidden, ctx.tick);
    this.setPartIdleAnim(this.leftClawAnim, OLM_SEQS.leftClaw.hidden, ctx.tick);
    this.setPartIdleAnim(this.rightClawAnim, OLM_SEQS.rightClaw.hidden, ctx.tick);

    const spawns = OLM_NPC_SPAWNS[this.side];
    const targetableFromTick = ctx.tick + OLM_PART_UNATTACKABLE_TICKS;
    ctx.spawnNpc(
      createOlmHeadActor({
        position: spawns.head,
        facingAngle: spawns.facingAngle,
        addedTick: ctx.tick,
        targetableFromTick,
      }),
    );
    ctx.spawnNpc(
      createOlmLeftClawActor({
        position: spawns.leftClaw,
        facingAngle: spawns.facingAngle,
        addedTick: ctx.tick,
        targetableFromTick,
      }),
    );
    ctx.spawnNpc(
      createOlmRightClawActor({
        position: spawns.rightClaw,
        facingAngle: spawns.facingAngle,
        addedTick: ctx.tick,
        targetableFromTick,
      }),
    );

    this.risingTicks = OLM_PART_UNATTACKABLE_TICKS;
    this.reinstallArenaConfig();
  }

  private startRiseAnimations(ctx: EncounterContext): void {
    const empowered = this.isEmpowered();
    this.setPartOneShotAnim(
      this.headAnim,
      empowered ? OLM_SEQS.headEmpowered.rise : OLM_SEQS.headNormal.rise,
      ctx.tick,
      OLM_RISE_ANIM_TICKS,
      olmHeadIdleSeq('MIDDLE', empowered),
    );
    this.setPartOneShotAnim(
      this.leftClawAnim,
      OLM_SEQS.leftClaw.rise,
      ctx.tick,
      OLM_RISE_ANIM_TICKS,
      OLM_SEQS.leftClaw.idle,
    );
    this.setPartOneShotAnim(
      this.rightClawAnim,
      OLM_SEQS.rightClaw.rise,
      ctx.tick,
      OLM_RISE_ANIM_TICKS,
      OLM_SEQS.rightClaw.idle,
    );
    ctx.tickEvents.emit({
      type: OLM_PHASE_ANIM_EVENT,
      kind: 'rise',
      position: [...OLM_NPC_SPAWNS[this.side].head],
    });
  }

  private enterHeadPhase(ctx: EncounterContext): void {
    this.phase = 'head';
    this.element = 'empowered';
    this.headPhaseCrystalTimer = 2;
    emitGameMessage(ctx.tickEvents, 'The Great Olm is giving its all. This is its final stand.');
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
    this.clearTemporaryEffects(ctx);
    this.clearAllHazardState();
    this.reinstallArenaConfig();
    emitGameMessage(ctx.tickEvents, 'As the Great Olm collapses, the crystal blocking your exit has been shattered.');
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

  private clearTemporaryEffects(ctx: EncounterContext): void {
    this.acidDripTicks = 0;
    this.lastAcidPlayerPos = null;
    this.burnTicksRemaining = 0;
    this.targetedCrystalsRemaining = 0;
    this.pendingCallbacks = [];
    this.pendingSpheres = [];
    this.pendingSphereDamage = [];
    this.queuedDebugSpheres = [];
    this.pendingHeadHeals = [];
    this.lifeSiphons = [];
    for (const fw of this.flameWalls) {
      for (const actorId of fw.fireActorIds) {
        if (ctx.world.getNpc(actorId)) ctx.despawnNpc(actorId);
      }
    }
    this.flameWalls = [];
    this.blockedFireTiles.clear();
  }

  private stepPendingCallbacks(ctx: EncounterContext, damages: EnvironmentalDamage[], visuals: VisualBatch): void {
    const remaining: PendingDelayedCallback[] = [];
    for (const entry of this.pendingCallbacks) {
      if (ctx.tick >= entry.impactTick) {
        entry.run(ctx, damages, visuals);
      } else {
        remaining.push(entry);
      }
    }
    this.pendingCallbacks = remaining;
  }

  /**
   * Sphere impacts and their delayed damage. At impact the matching protection prayer blocks the
   * sphere outright; otherwise it deals floor(HP / 2) typeless, judged on the HP the player has at
   * impact before that tick's queued hits, with the hitsplat one tick after the impact graphic.
   */
  private stepPendingSpheres(
    ctx: EncounterContext,
    player: PlayerActor,
    damages: EnvironmentalDamage[],
    visuals: VisualBatch,
  ): void {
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
      if (player.activePrayer !== requiredPrayer) {
        this.pendingSphereDamage.push({ tick: ctx.tick + 1, damage: Math.floor(player.vitals.hp / 2) });
      }
    }
    this.pendingSpheres = remaining;

    const waiting: PendingSphereDamage[] = [];
    for (const entry of this.pendingSphereDamage) {
      if (ctx.tick < entry.tick) {
        waiting.push(entry);
        continue;
      }
      damages.push({ baseDamage: entry.damage, attackType: 'typeless', source: 'OlmPrayerSphere' });
    }
    this.pendingSphereDamage = waiting;
  }

  private stepAcidDrip(ctx: EncounterContext): void {
    if (this.acidDripTicks <= 0) return;
    if (
      this.lastAcidPlayerPos &&
      (ctx.playerPos[0] !== this.lastAcidPlayerPos[0] || ctx.playerPos[1] !== this.lastAcidPlayerPos[1])
    ) {
      this.spawnAcidPoolIfClear(this.lastAcidPlayerPos[0], this.lastAcidPlayerPos[1]);
    }
    this.lastAcidPlayerPos = [...ctx.playerPos];
    this.acidDripTicks--;
  }

  private stepDeepBurn(player: PlayerActor, damages: EnvironmentalDamage[], visuals: VisualBatch): void {
    if (this.burnTicksRemaining <= 0) return;
    if (this.burnTicksRemaining % 8 === 0) {
      damages.push({ baseDamage: 5, attackType: 'typeless', source: 'OlmDeepBurn' });
      visuals.graphics.push({
        spotAnimId: OLM_SPOTANIMS.burnSpot,
        target: { kind: 'attached', actorId: player.id },
        delayCycles: 0,
        height: 32,
      });
      let nextStats = player.stats;
      for (const skill of COMBAT_SKILLS) {
        nextStats = withStatCurrent(nextStats, skill, Math.max(1, nextStats[skill].current - 2));
      }
      player.stats = nextStats;
    }
    this.burnTicksRemaining--;
  }

  private stepTargetedCrystals(ctx: EncounterContext, visuals: VisualBatch): void {
    if (this.targetedCrystalsRemaining <= 0) return;
    this.targetedCrystalDelay--;
    if (this.targetedCrystalDelay <= 0) {
      this.spawnTargetedFallingCrystal(ctx.playerPos, ctx.tick, visuals);
      this.targetedCrystalsRemaining--;
      this.targetedCrystalDelay = 2;
    }
  }

  private stepAcidPools(ctx: EncounterContext, damages: EnvironmentalDamage[]): void {
    const remaining: AcidPoolState[] = [];
    for (const pool of this.acidPools) {
      if (ctx.playerPos[0] === pool.x && ctx.playerPos[1] === pool.y) {
        const dmg = 3 + Math.floor(this.random() * 4);
        damages.push({ baseDamage: dmg, attackType: 'typeless', source: 'OlmAcidPool', applyPoison: 20 });
      }
      pool.ticksRemaining--;
      if (pool.ticksRemaining > 0) remaining.push(pool);
    }
    this.acidPools = remaining;
  }

  private stepCrystalBursts(
    ctx: EncounterContext,
    damages: EnvironmentalDamage[],
    visuals: VisualBatch,
    eligible: ReadonlySet<CrystalBurstState>,
  ): void {
    const remaining: CrystalBurstState[] = [];
    for (const burst of this.crystalBursts) {
      if (!eligible.has(burst)) {
        remaining.push(burst);
        continue;
      }
      if (burst.erupted) {
        continue;
      }
      burst.ticksRemaining--;
      if (burst.ticksRemaining <= 0) {
        burst.erupted = true;
        visuals.graphics.push({
          spotAnimId: OLM_SPOTANIMS.crystalBurstShatter,
          target: { kind: 'tile', position: [burst.x, burst.y] },
          delayCycles: 0,
          height: 0,
        });
        const playerPos = this.livePlayerPos(ctx);
        if (playerPos[0] === burst.x && playerPos[1] === burst.y) {
          const dmg = 20 + Math.floor(this.random() * 11);
          damages.push({ baseDamage: dmg, attackType: 'typeless', source: 'OlmCrystalBurst' });
          this.shovePlayerOffTile(ctx);
          emitGameMessage(ctx.tickEvents, 'The crystal bursts beneath you!', '#ef4444');
        }
        remaining.push(burst);
      } else {
        remaining.push(burst);
      }
    }
    this.crystalBursts = remaining;
  }

  /**
   * Crystal Bomb detonation: `crystalBombExplode` (40) deals 35 typeless on center tile or 20 adjacent
   * (https://oldschool.runescape.wiki/w/Great_Olm#Crystal_phase; exact linear ring falloff simplified
   * to center/adjacent is simulator policy).
   */
  private stepCrystalBombs(ctx: EncounterContext, damages: EnvironmentalDamage[], visuals: VisualBatch): void {
    const remaining: CrystalBombState[] = [];
    for (const bomb of this.crystalBombs) {
      bomb.ticksRemaining--;
      if (bomb.ticksRemaining <= 0) {
        visuals.graphics.push({
          spotAnimId: OLM_SPOTANIMS.crystalBombExplode,
          target: { kind: 'tile', position: [bomb.x, bomb.y] },
          delayCycles: 0,
          height: 0,
        });
        const dx = Math.abs(ctx.playerPos[0] - bomb.x);
        const dy = Math.abs(ctx.playerPos[1] - bomb.y);
        if (dx === 0 && dy === 0) {
          damages.push({ baseDamage: 35, attackType: 'typeless', source: 'OlmCrystalBomb' });
        } else if (dx <= 1 && dy <= 1) {
          damages.push({ baseDamage: 20, attackType: 'typeless', source: 'OlmCrystalBomb' });
        }
      } else {
        remaining.push(bomb);
      }
    }
    this.crystalBombs = remaining;
  }

  private stepLightningBolts(ctx: EncounterContext, damages: EnvironmentalDamage[]): void {
    const remaining: LightningBoltState[] = [];
    for (const bolt of this.lightningBolts) {
      if (bolt.firstStep) {
        bolt.firstStep = false;
      } else {
        const nextY = bolt.y + bolt.dy;
        if (nextY < OLM_ARENA_RECT.minY || nextY > OLM_ARENA_RECT.maxY || !isOlmMainFloorTile(bolt.x, nextY)) {
          continue;
        }
        bolt.y = nextY;
      }

      if (ctx.playerPos[0] === bolt.x && ctx.playerPos[1] === bolt.y) {
        const dmg = 15 + Math.floor(this.random() * 11);
        damages.push({
          baseDamage: dmg,
          attackType: 'typeless',
          source: 'OlmLightning',
          disablesProtectionPrayersForTicks: 5,
        });
        const unbindTick = ctx.tick + 6;
        ctx.bindPlayerMovementUntil(unbindTick);
        this.playerFrozenUntilTick = Math.max(this.playerFrozenUntilTick, unbindTick);
        emitGameMessage(ctx.tickEvents, "You've been electrocuted to the spot!", '#ef4444');
        continue;
      }
      remaining.push(bolt);
    }
    this.lightningBolts = remaining;
  }

  private stepPortals(ctx: EncounterContext, damages: EnvironmentalDamage[], eligible: ReadonlySet<PortalState>): void {
    const remaining: PortalState[] = [];
    for (const portal of this.portals) {
      if (!eligible.has(portal)) {
        remaining.push(portal);
        continue;
      }
      portal.ticksRemaining--;
      if (portal.ticksRemaining <= 0) {
        const playerPos = this.livePlayerPos(ctx);
        const dist = Math.max(Math.abs(playerPos[0] - portal.x), Math.abs(playerPos[1] - portal.y));
        if (dist > 0) {
          const dmg = Math.min(50, 10 + dist * 5);
          ctx.teleportPlayer([portal.x, portal.y], ctx.world.getPlayer()?.facing ?? 0);
          damages.push({ baseDamage: dmg, attackType: 'typeless', source: 'OlmPortal' });
          this.healActiveOlmOnPenalty(dmg, ctx);
        }
      } else {
        remaining.push(portal);
      }
    }
    this.portals = remaining;
  }

  private stepFallingCrystals(ctx: EncounterContext, damages: EnvironmentalDamage[], visuals: VisualBatch): void {
    const remaining: FallingCrystalState[] = [];
    for (const crystal of this.fallingCrystals) {
      crystal.ticksRemaining--;
      if (crystal.ticksRemaining <= 0) {
        visuals.graphics.push({
          spotAnimId: crystal.targeted ? OLM_SPOTANIMS.crystalBurstShatter : OLM_SPOTANIMS.fallingCrystalShatter,
          target: { kind: 'tile', position: [crystal.x, crystal.y] },
          delayCycles: 0,
          height: 0,
        });
        const dx = Math.abs(ctx.playerPos[0] - crystal.x);
        const dy = Math.abs(ctx.playerPos[1] - crystal.y);
        if (dx === 0 && dy === 0) {
          damages.push({
            baseDamage: 16 + Math.floor(this.random() * 10),
            attackType: 'typeless',
            source: 'OlmFallingCrystal',
          });
        } else if (dx <= 1 && dy <= 1) {
          damages.push({
            baseDamage: 10 + Math.floor(this.random() * 7),
            attackType: 'typeless',
            source: 'OlmFallingCrystal',
          });
        }
      } else {
        remaining.push(crystal);
      }
    }
    this.fallingCrystals = remaining;
  }

  private stepLifeSiphons(ctx: EncounterContext, damages: EnvironmentalDamage[]): void {
    const remaining: LifeSiphonGroupState[] = [];
    for (const group of this.lifeSiphons) {
      group.ticksRemaining--;
      if (group.ticksRemaining <= 0) {
        const onPool = group.pools.some((pool) => pool.x === ctx.playerPos[0] && pool.y === ctx.playerPos[1]);
        if (!onPool) {
          damages.push({ baseDamage: 20, attackType: 'typeless', source: 'OlmLifeSiphon' });
          const head = ctx.world.getNpc(OLM_HEAD_ACTOR_ID);
          if (head?.alive) {
            applyNpcHealing(head, 100, ctx.tickEvents);
          }
        }
      } else {
        remaining.push(group);
      }
    }
    this.lifeSiphons = remaining;
  }

  /**
   * Step Flame Walls: T+2 invisible LOC block + 7–10 typeless leap off wall rows, T+4 Fire NPC `7558` spawn,
   * T+11 expiry dealing 50–65 typeless if trapped (RSProx `sub-843`/`sub-3282` + https://oldschool.runescape.wiki/w/Great_Olm#Flame_phase).
   */
  private stepFlameWalls(
    ctx: EncounterContext,
    damages: EnvironmentalDamage[],
    eligible: ReadonlySet<FlameWallState>,
  ): void {
    const remaining: FlameWallState[] = [];
    let collisionChanged = false;

    for (const fw of this.flameWalls) {
      if (!eligible.has(fw)) {
        remaining.push(fw);
        continue;
      }
      if (!fw.blocked) {
        fw.blockTicks--;
        if (fw.blockTicks <= 0) {
          fw.blocked = true;
          const rows: number[] = [];
          if (fw.corridorY - 1 >= OLM_ARENA_RECT.minY) rows.push(fw.corridorY - 1);
          if (fw.corridorY + 1 <= OLM_ARENA_RECT.maxY) rows.push(fw.corridorY + 1);

          for (const rowY of rows) {
            for (let x = OLM_ARENA_RECT.minX; x <= OLM_ARENA_RECT.maxX; x++) {
              if (!isOlmMainFloorTile(x, rowY)) continue;
              fw.fireTiles.push([x, rowY]);
              this.blockedFireTiles.add(tileKey(x, rowY));
            }
          }
          collisionChanged = true;

          const playerPos = this.livePlayerPos(ctx);
          if (rows.includes(playerPos[1])) {
            damages.push({
              baseDamage: 7 + Math.floor(this.random() * 4),
              attackType: 'typeless',
              source: 'OlmFlameWall',
            });
            emitGameMessage(
              ctx.tickEvents,
              'You leap away from the flame, getting slightly scorched in the process.',
              '#f97316',
            );
            const pushY = playerPos[1] < fw.corridorY ? playerPos[1] - 1 : playerPos[1] + 1;
            const targetRow = isOlmMainFloorTile(playerPos[0], pushY) ? pushY : fw.corridorY;
            ctx.teleportPlayer([playerPos[0], targetRow], ctx.world.getPlayer()?.facing ?? 0);
          }
        }
      }

      if (!fw.spawned) {
        fw.warningTicks--;
        if (fw.warningTicks <= 0) {
          fw.spawned = true;
          for (const [fx, fy] of fw.fireTiles) {
            if (!this.blockedFireTiles.has(tileKey(fx, fy))) continue;
            const id = `${OLM_FIRE_WALL_ACTOR_PREFIX}${this.nextHazardId++}`;
            fw.fireActorIds.push(id);
            ctx.spawnNpc(createOlmFireWallActor(id, [fx, fy], ctx.tick));
          }
        }
        remaining.push(fw);
        continue;
      }

      fw.activeTicks--;
      if (fw.activeTicks <= 0) {
        ctx.tickEvents.emit({
          type: OLM_FLAME_WALL_EXPIRED_EVENT,
          position: [...OLM_NPC_SPAWNS[this.side].head],
        });
        const playerPos = this.livePlayerPos(ctx);
        if (playerPos[1] === fw.corridorY) {
          damages.push({
            baseDamage: 50 + Math.floor(this.random() * 16),
            attackType: 'typeless',
            source: 'OlmFlameWall',
          });
          emitGameMessage(ctx.tickEvents, 'You are scorched by the imbued flames.', '#ef4444');
        }
        for (const actorId of fw.fireActorIds) {
          if (ctx.world.getNpc(actorId)) ctx.despawnNpc(actorId);
        }
        for (const [fx, fy] of fw.fireTiles) {
          this.blockedFireTiles.delete(tileKey(fx, fy));
        }
        collisionChanged = true;
      } else {
        remaining.push(fw);
      }
    }

    this.flameWalls = remaining;
    if (collisionChanged) {
      this.reinstallArenaConfig();
    }
  }

  private shovePlayerOffTile(ctx: EncounterContext): void {
    const playerPos = this.livePlayerPos(ctx);
    const walkable = this.getArenaConfig().walkableTiles;
    const offsets: readonly Coordinate[] = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    for (const [dx, dy] of offsets) {
      const nx = playerPos[0] + dx;
      const ny = playerPos[1] + dy;
      if (walkable?.has(tileKey(nx, ny))) {
        ctx.teleportPlayer([nx, ny], ctx.world.getPlayer()?.facing ?? 0);
        return;
      }
    }
  }

  private healActiveOlmOnPenalty(amount: number, ctx: EncounterContext): void {
    const healAmount = Math.max(0, Math.floor(amount));
    if (this.phase === 'head') {
      const head = ctx.world.getNpc(OLM_HEAD_ACTOR_ID);
      if (head?.alive) applyNpcHealing(head, healAmount, ctx.tickEvents);
      return;
    }
    const left = ctx.world.getNpc(OLM_LEFT_CLAW_ACTOR_ID);
    if (left?.alive && this.leftClawState === 'active') {
      applyNpcHealing(left, healAmount, ctx.tickEvents);
    }
    const right = ctx.world.getNpc(OLM_RIGHT_CLAW_ACTOR_ID);
    if (right?.alive && this.rightClawState === 'active') {
      applyNpcHealing(right, healAmount, ctx.tickEvents);
    }
  }

  private shuffleInPlace<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return items;
  }

  private pickRandomWalkableTile(predicate?: (tile: Coordinate) => boolean): Coordinate | null {
    return this.pickDistinctWalkableTiles(1, predicate)[0] ?? null;
  }

  private pickDistinctWalkableTiles(count: number, predicate?: (tile: Coordinate) => boolean): Coordinate[] {
    const candidates: Coordinate[] = [];
    for (let x = OLM_ARENA_RECT.minX; x <= OLM_ARENA_RECT.maxX; x++) {
      for (let y = OLM_ARENA_RECT.minY; y <= OLM_ARENA_RECT.maxY; y++) {
        if (!isOlmMainFloorTile(x, y)) continue;
        if (this.blockedFireTiles.has(tileKey(x, y))) continue;
        const coord: Coordinate = [x, y];
        if (predicate && !predicate(coord)) continue;
        candidates.push(coord);
      }
    }
    return this.shuffleInPlace(candidates).slice(0, count);
  }

  getSnapshot(ctx: EncounterSnapshotContext): GreatOlmSnapshot {
    const state: GreatOlmPublicState = {
      phase: this.phase,
      side: this.side,
      element: this.element,
      headDirection: this.headDirection,
      cycleStep: this.cycleStep,
      shiftedAuto: this.shiftedAuto,
      headActionTimer: this.headActionTimer,
      lastTwoActions: [...this.lastTwoActions],
      activeEntryScenario: this.activeEntryScenario,
      entryObservationCount: this.entryObservationCount,
      specialIndex: this.specialIndex,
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
        autoHealTicks: this.leftClawAutoHealTicks,
        seqId: this.leftClawAnim.seqId,
        seqStartTick: this.leftClawAnim.seqStartTick,
      },
      rightClaw: {
        state: this.rightClawState,
        crippleTicks: this.rightClawCrippleTicks,
        seqId: this.rightClawAnim.seqId,
        seqStartTick: this.rightClawAnim.seqStartTick,
      },
      acidPools: this.acidPools.map((pool) => ({ ...pool })),
      crystalBursts: this.crystalBursts.map((burst) => ({ ...burst })),
      crystalBombs: this.crystalBombs.map((bomb) => ({ ...bomb })),
      lightningBolts: this.lightningBolts.map(({ id, x, y, dy }) => ({ id, x, y, dy })),
      portals: this.portals.map((portal) => ({ ...portal })),
      fallingCrystals: this.fallingCrystals.map((c) => ({ ...c })),
      lifeSiphons: this.lifeSiphons.flatMap((group) =>
        group.pools.map((pool, idx) => ({
          id: `${group.id}-${idx}`,
          x: pool.x,
          y: pool.y,
          ticksRemaining: group.ticksRemaining,
        })),
      ),
      flameWalls: this.flameWalls.map(({ corridorY, blockTicks, blocked, warningTicks, activeTicks, spawned }) => ({
        corridorY,
        blockTicks,
        blocked,
        warningTicks,
        activeTicks,
        spawned,
      })),
      playerFrozenTicks: Math.max(0, this.playerFrozenUntilTick - ctx.tick - 1),
      burnTicksRemaining: this.burnTicksRemaining,
      acidDripTicks: this.acidDripTicks,
    };

    return {
      kind: GREAT_OLM_KIND,
      state,
      visuals: {
        showFovOverlay: ctx.mechanics.olmShowFov === true,
      },
    };
  }
}
