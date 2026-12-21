import type { OlmCycleStep, OlmElementState, OlmHeadDirection, OlmPhase, OlmSide } from './constants';

/** The wall object a part shows: its active LOC, the hidden one (below the wall) or the empty pocket. */
export type OlmPartLoc = 'active' | 'hidden' | 'empty';

export interface OlmHeadPartSnapshot {
  readonly loc: OlmPartLoc;
  readonly state: 'active' | 'hidden' | 'fallen';
  readonly seqId: number;
  readonly seqStartTick: number;
  readonly lastAutoStyle: 'magic' | 'range';
}

export interface OlmLeftClawSnapshot {
  readonly loc: OlmPartLoc;
  readonly state: 'active' | 'clenched' | 'crippled' | 'defeated' | 'hidden';
  readonly clenchTicks: number;
  readonly crippleTicks: number;
  readonly autoHealTicks: number;
  readonly seqId: number;
  readonly seqStartTick: number;
}

export interface OlmRightClawSnapshot {
  readonly loc: OlmPartLoc;
  readonly state: 'active' | 'crippled' | 'defeated' | 'hidden';
  readonly crippleTicks: number;
  readonly seqId: number;
  readonly seqStartTick: number;
}

/** An acid pool (LOC `30032`): it is gone `ticksRemaining` ticks from now. */
export interface OlmAcidPoolSnapshot {
  readonly x: number;
  readonly y: number;
  readonly ticksRemaining: number;
}

export interface OlmCrystalBurstSnapshot {
  readonly x: number;
  readonly y: number;
  readonly ticksRemaining: number;
  readonly erupted: boolean;
}

/** A landed Crystal Bomb (LOC `29766`), `ticksRemaining` until it detonates. */
export interface OlmCrystalBombSnapshot {
  readonly x: number;
  readonly y: number;
  readonly ticksRemaining: number;
}

export interface OlmLightningBoltSnapshot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly dy: 1 | -1;
}

export interface OlmPortalSnapshot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly ticksRemaining: number;
}

export interface OlmFallingCrystalSnapshot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly ticksRemaining: number;
}

export interface OlmLifeSiphonSnapshot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly ticksRemaining: number;
}

/** A Flame Wall from its cast to its expiry: its walls stand on `corridorY ± 1`. */
export interface OlmFlameWallSnapshot {
  readonly corridorY: number;
}

/**
 * Plain, `structuredClone`-safe snapshot published by {@link GreatOlmEncounter} every tick. A recording's
 * frames can predate some of its fields (`RecordedOlmState`), so presentation reads it through
 * `olmPresentationState`.
 */
export interface GreatOlmPublicState {
  readonly phase: OlmPhase;
  readonly side: OlmSide;
  /** The phase's element. Absent in older recordings. */
  readonly element?: OlmElementState;
  readonly headDirection: OlmHeadDirection;
  readonly cycleStep: OlmCycleStep;
  readonly shiftedAuto: boolean;
  readonly specialIndex: number;
  readonly transitionTicks: number;
  readonly risingTicks: number;
  /** True while a P1 opening waits outside the Mystical Barrier before the player crosses into the chamber. Absent in older recordings. */
  readonly awaitingEntry?: boolean;
  readonly isComplete: boolean;
  readonly head: OlmHeadPartSnapshot;
  readonly leftClaw: OlmLeftClawSnapshot;
  readonly rightClaw: OlmRightClawSnapshot;
  /** Absent in older recordings. */
  readonly acidPools?: readonly OlmAcidPoolSnapshot[];
  readonly crystalBursts: readonly OlmCrystalBurstSnapshot[];
  /** Absent in older recordings. */
  readonly crystalBombs?: readonly OlmCrystalBombSnapshot[];
  readonly lightningBolts: readonly OlmLightningBoltSnapshot[];
  readonly portals: readonly OlmPortalSnapshot[];
  readonly fallingCrystals: readonly OlmFallingCrystalSnapshot[];
  readonly lifeSiphons: readonly OlmLifeSiphonSnapshot[];
  /** Absent in older recordings. */
  readonly flameWalls?: readonly OlmFlameWallSnapshot[];
  /** Ticks left of a Deep Burn on the player (0 without one). Absent in older recordings. */
  readonly burnTicksRemaining?: number;
  /**
   * Ticks left of the Acid Drip on the player, adding pools under them (0 without one). Absent in older
   * recordings.
   */
  readonly acidDripTicks?: number;
  /** The tick the exit crystal starts to shatter, once the head has died. */
  readonly exitCrystalShatterTick: number | null;
  /** The cues the renderer drops: those of a fight a phase jump rebuilt, or of hazards the head's death cleared. */
  readonly cueCut: OlmCueCut | null;
}

/**
 * Olm's cues issued before `beforeTick` are stale (the exit's are never issued before it). The head's
 * autos are cut only with the fight a jump replaced (`includesAutos`): after the head's death they
 * still land.
 */
export interface OlmCueCut {
  readonly beforeTick: number;
  readonly includesAutos: boolean;
}

export interface GreatOlmVisuals {
  readonly showFovOverlay: boolean;
}
