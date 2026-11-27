import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../core/constants';
import { resolveRunBootstrap } from '../core/engineRunConfig';
import {
  DEFAULT_REPLAY_UI_STATE,
  type ReplayClickMarker,
  type ReplayCursorSample,
  type ReplayFrame,
  type ReplayFrameTiming,
  type ReplayModifierSample,
  type ReplayRecorderData,
  type ReplayUiState,
  type ReplayViewportSample,
  type ReplayViewportState,
} from '../core/ReplayRecorder';
import type { ReplayMenuEvent } from '../core/replayMenu';
import type { ReplayOverlays, ReplayPresentationSample } from '../core/replayPresentation';
import type { EngineAction, EngineRunConfig } from '../core/SimulationEngine';
import { createSimulationEngineFromRunConfig } from '../encounters/simulationEngineFactory';
import type { ObjTypeLoader } from '../rs/config/objtype/ObjTypeLoader';
import {
  type Coordinate,
  type DamageHistoryEntry,
  type MechanicsConfig,
  OSRS_TICK_MS,
  type SimulationState,
} from '../types/simulation';
import { freshReplayCapture, type ReplayCapture } from './format/capture';
import {
  applyObjectDelta,
  computeObjectDelta,
  hashResumableState,
  isPlainObject,
  jsonDeepEqual,
  rehydrateSerializedState,
  stripStateForSerialization,
} from './replayDelta';

export const SCIM_REPLAY_FILE_FORMAT = 'scimgg-replay' as const;
export const SCIM_REPLAY_FILE_VERSION = 2 as const;
export const SCIM_REPLAY_LEGACY_VERSION = 1 as const;
/** Default extension for compressed v2 replays. */
export const SCIM_REPLAY_FILE_EXTENSION = '.scimreplay';
/** Extension for uncompressed JSON replays (v1 or v2). */
export const SCIM_REPLAY_JSON_EXTENSION = '.scimreplay.json';

export const SCIM_REPLAY_ACCEPTED_EXTENSIONS: readonly string[] = [
  SCIM_REPLAY_FILE_EXTENSION,
  '.scimreplay.gz',
  SCIM_REPLAY_JSON_EXTENSION,
  '.json',
];

export type ReplayExportMode = 'inputs' | 'delta';

export interface ReplayFileMetadata {
  readonly name?: string;
  readonly description?: string;
}

export interface SerializeReplayOptions extends ReplayFileMetadata {
  /**
   * - `'inputs'`: compact input-only stream reconstructed deterministically from `runConfig` on load.
   * - `'delta'`: version-proof full recording with recursive per-tick state deltas.
   * Defaults to `'inputs'` when the recording has a resumable `runConfig.bootstrap`, else `'delta'`.
   */
  readonly mode?: ReplayExportMode;
}

export interface EncodeReplayBytesOptions extends SerializeReplayOptions {
  /** Gzip-compress the serialized JSON payload (default: `true`). */
  readonly compress?: boolean;
}

export interface ParseReplayOptions {
  /** Required for accurate item/equipment metadata when reconstructing `'inputs'` replays. */
  readonly objTypeLoader?: ObjTypeLoader | null;
}

export interface DownloadReplayOptions extends EncodeReplayBytesOptions {
  readonly filename?: string;
}

export interface ParsedReplayFile {
  readonly data: ReplayRecorderData;
  readonly mode: ReplayExportMode | 'legacy-v1';
  readonly compressed?: boolean;
  /** True if an input-only replay's reconstructed final state hash differed from the recorded checksum. */
  readonly checksumMismatch?: boolean;
  readonly name?: string;
  readonly description?: string;
}

interface CompactCursorSample extends Omit<ReplayCursorSample, 'viewportState'> {
  readonly vp?: number;
}

interface CompactClickMarker extends Omit<ReplayClickMarker, 'viewportState'> {
  readonly vp?: number;
}

interface CompactViewportSample {
  readonly tMs: number;
  readonly vp: number;
}

interface CompactAncillaryTracks {
  readonly viewports?: readonly ReplayViewportState[];
  readonly cursorSamples?: readonly CompactCursorSample[];
  readonly cursorClicks?: readonly CompactClickMarker[];
  readonly presentationSamples?: readonly ReplayPresentationSample[];
  readonly viewportSamples?: readonly CompactViewportSample[];
  readonly modifierSamples?: readonly ReplayModifierSample[];
  readonly menuEvents?: readonly ReplayMenuEvent[];
  readonly overlays?: ReplayOverlays;
  readonly capture?: ReplayCapture;
}

interface CompactInputTick {
  /** Frame index (1..frameCount-1). */
  readonly i: number;
  /** Updated movement target coordinate (omitted when unchanged from previous tick). */
  readonly m?: Coordinate;
  /** Actions applied on this tick (omitted when empty). */
  readonly a?: readonly EngineAction[];
  /** Partial mechanicsConfig delta applied before stepping (omitted when unchanged). */
  readonly mc?: Record<string, unknown>;
  /** Updated UI tab state (omitted when unchanged). */
  readonly u?: ReplayUiState;
  /** Updated viewport table index, or `null` if cleared (omitted when unchanged). */
  readonly v?: number | null;
  /** Updated DPS projection (omitted when unchanged). */
  readonly p?: ReplayFrame['dpsProjection'];
  /** Explicit replay timeline startMs (omitted when equal to `prevStartMs + OSRS_TICK_MS`). */
  readonly t?: number;
  /** Late-tick timing diagnostics (omitted when undefined). */
  readonly tm?: ReplayFrameTiming;
}

interface ScimReplayV2InputsEnvelope extends CompactAncillaryTracks {
  readonly format: typeof SCIM_REPLAY_FILE_FORMAT;
  readonly version: typeof SCIM_REPLAY_FILE_VERSION;
  readonly mode: 'inputs';
  readonly name?: string;
  readonly description?: string;
  readonly runConfig: EngineRunConfig;
  readonly frameCount: number;
  readonly initialTick?: number;
  readonly initialInput: Coordinate;
  readonly initialIntroActive?: boolean;
  readonly initialUiState?: ReplayUiState;
  readonly initialViewport?: number;
  readonly initialDpsProjection?: ReplayFrame['dpsProjection'];
  readonly initialStartMs?: number;
  readonly initialTiming?: ReplayFrameTiming;
  readonly ticks: readonly CompactInputTick[];
  readonly checksum?: string;
}

interface CompactDeltaFrame {
  /** Explicit tick number (omitted when `prevTick + 1`, or `0` on frame 0). */
  readonly tick?: number;
  /** Movement target coordinate (omitted when equal to previous frame). */
  readonly m?: Coordinate;
  /** Recursive JSON delta of stripped `SimulationState` against previous frame (omitted when unchanged). */
  readonly s?: Record<string, unknown>;
  /** Events emitted on this tick (omitted when empty). */
  readonly e?: ReplayFrame['events'];
  /** Actions applied on this tick (omitted when empty). */
  readonly a?: readonly EngineAction[];
  /** Cumulative damageHistory length (omitted when equal to previous frame). */
  readonly dh?: number;
  /** UI state (omitted when equal to previous frame). */
  readonly u?: ReplayUiState;
  /** Viewport table index, or `null` if cleared (omitted when equal to previous frame). */
  readonly v?: number | null;
  /** DPS projection (omitted when equal to previous frame). */
  readonly p?: ReplayFrame['dpsProjection'];
  /** Explicit startMs (omitted when `prevStartMs + OSRS_TICK_MS`, or `0` on frame 0). */
  readonly t?: number;
  /** Late-tick timing diagnostics (omitted when undefined). */
  readonly tm?: ReplayFrameTiming;
}

interface ScimReplayV2DeltaEnvelope extends CompactAncillaryTracks {
  readonly format: typeof SCIM_REPLAY_FILE_FORMAT;
  readonly version: typeof SCIM_REPLAY_FILE_VERSION;
  readonly mode: 'delta';
  readonly name?: string;
  readonly description?: string;
  readonly runConfig: EngineRunConfig | null;
  readonly baseState: Record<string, unknown>;
  readonly frames: readonly CompactDeltaFrame[];
  readonly damageHistory?: readonly DamageHistoryEntry[];
}

/** Returns true if a filename uses one of the supported scim.gg replay extensions. */
export function isReplayFileName(filename: string): boolean {
  const lower = filename.toLowerCase();
  return SCIM_REPLAY_ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** Returns true if `data` carries a valid `runConfig.bootstrap` and can be exported as input-only. */
export function canExportInputOnlyReplay(data: ReplayRecorderData): boolean {
  if (data.frames.length === 0 || !data.runConfig) return false;
  return resolveRunBootstrap(data.runConfig) !== null;
}

class ViewportTable {
  private readonly list: ReplayViewportState[] = [];
  private readonly indexByKey = new Map<string, number>();

  intern(viewport: ReplayViewportState | undefined): number | undefined {
    if (!viewport) return undefined;
    const key = JSON.stringify(viewport);
    const existing = this.indexByKey.get(key);
    if (existing !== undefined) return existing;
    const index = this.list.length;
    this.list.push(viewport);
    this.indexByKey.set(key, index);
    return index;
  }

  entries(): readonly ReplayViewportState[] {
    return this.list;
  }
}

function encodeAncillaryTracks(data: ReplayRecorderData, viewports: ViewportTable): CompactAncillaryTracks {
  const cursorSamples: CompactCursorSample[] = data.cursorSamples.map((sample) => {
    const { viewportState, ...rest } = sample;
    const vp = viewports.intern(viewportState);
    return vp === undefined ? rest : { ...rest, vp };
  });
  const cursorClicks: CompactClickMarker[] = data.cursorClicks.map((click) => {
    const { viewportState, ...rest } = click;
    const vp = viewports.intern(viewportState);
    return vp === undefined ? rest : { ...rest, vp };
  });
  const viewportSamples: CompactViewportSample[] = data.viewportSamples.map((sample) => ({
    tMs: sample.tMs,
    vp: viewports.intern(sample.viewportState) ?? 0,
  }));

  const defaultCapture = freshReplayCapture();
  const hasCustomCapture = !jsonDeepEqual(data.capture, defaultCapture);

  return {
    ...(cursorSamples.length > 0 ? { cursorSamples } : {}),
    ...(cursorClicks.length > 0 ? { cursorClicks } : {}),
    ...(data.presentationSamples.length > 0 ? { presentationSamples: data.presentationSamples } : {}),
    ...(viewportSamples.length > 0 ? { viewportSamples } : {}),
    ...(data.modifierSamples.length > 0 ? { modifierSamples: data.modifierSamples } : {}),
    ...(data.menuEvents && data.menuEvents.length > 0 ? { menuEvents: data.menuEvents } : {}),
    ...(data.overlays ? { overlays: data.overlays } : {}),
    ...(hasCustomCapture ? { capture: data.capture } : {}),
  };
}

function decodeAncillaryTracks(raw: Record<string, unknown>): {
  readonly viewports: readonly ReplayViewportState[];
  readonly cursorSamples: readonly ReplayCursorSample[];
  readonly cursorClicks: readonly ReplayClickMarker[];
  readonly presentationSamples: readonly ReplayPresentationSample[];
  readonly viewportSamples: readonly ReplayViewportSample[];
  readonly modifierSamples: readonly ReplayModifierSample[];
  readonly menuEvents?: readonly ReplayMenuEvent[];
  readonly overlays?: ReplayOverlays;
  readonly capture: ReplayCapture;
} {
  const viewports = Array.isArray(raw.viewports) ? (raw.viewports as ReplayViewportState[]) : [];
  const lookupViewport = (vp: unknown): ReplayViewportState | undefined =>
    typeof vp === 'number' && Number.isInteger(vp) && vp >= 0 && vp < viewports.length ? viewports[vp] : undefined;

  const cursorSamples: ReplayCursorSample[] = Array.isArray(raw.cursorSamples)
    ? (raw.cursorSamples as CompactCursorSample[]).map((sample) => {
        const { vp, ...rest } = sample;
        const viewportState = lookupViewport(vp);
        return viewportState ? { ...rest, viewportState } : rest;
      })
    : [];

  const cursorClicks: ReplayClickMarker[] = Array.isArray(raw.cursorClicks)
    ? (raw.cursorClicks as CompactClickMarker[]).map((click) => {
        const { vp, ...rest } = click;
        const viewportState = lookupViewport(vp);
        return viewportState ? { ...rest, viewportState } : rest;
      })
    : [];

  const viewportSamples: ReplayViewportSample[] = Array.isArray(raw.viewportSamples)
    ? (raw.viewportSamples as CompactViewportSample[])
        .map((sample) => {
          const viewportState = lookupViewport(sample.vp);
          return viewportState ? { tMs: sample.tMs, viewportState } : null;
        })
        .filter((sample): sample is ReplayViewportSample => sample !== null)
    : [];

  const presentationSamples = Array.isArray(raw.presentationSamples)
    ? (raw.presentationSamples as ReplayPresentationSample[])
    : [];
  const modifierSamples = Array.isArray(raw.modifierSamples) ? (raw.modifierSamples as ReplayModifierSample[]) : [];
  const menuEvents =
    Array.isArray(raw.menuEvents) && raw.menuEvents.length > 0 ? (raw.menuEvents as ReplayMenuEvent[]) : undefined;
  const overlays = isPlainObject(raw.overlays) ? (raw.overlays as unknown as ReplayOverlays) : undefined;
  const capture = normalizeCapture(raw.capture);

  return {
    viewports,
    cursorSamples,
    cursorClicks,
    presentationSamples,
    viewportSamples,
    modifierSamples,
    ...(menuEvents ? { menuEvents } : {}),
    ...(overlays ? { overlays } : {}),
    capture,
  };
}

function encodeInputsEnvelope(data: ReplayRecorderData, metadata?: ReplayFileMetadata): ScimReplayV2InputsEnvelope {
  if (data.frames.length === 0) {
    throw new Error('Cannot export replay: recording contains no frames.');
  }
  if (!data.runConfig || !resolveRunBootstrap(data.runConfig)) {
    throw new Error('Cannot export input-only replay: recording has no resumable runConfig bootstrap.');
  }

  const viewports = new ViewportTable();
  const frame0 = data.frames[0];
  let prevInput: Coordinate = [frame0.input[0], frame0.input[1]];
  let prevMechanics: Record<string, unknown> = isPlainObject(frame0.state.mechanicsConfig)
    ? (frame0.state.mechanicsConfig as unknown as Record<string, unknown>)
    : {};
  let prevUiState: ReplayUiState = frame0.uiState;
  let prevViewportIdx: number | undefined = viewports.intern(frame0.viewportState);
  let prevDps = frame0.dpsProjection;
  let prevStartMs = frame0.startMs ?? 0;

  const ticks: CompactInputTick[] = [];
  for (let i = 1; i < data.frames.length; i++) {
    const frame = data.frames[i];
    const inputChanged = frame.input[0] !== prevInput[0] || frame.input[1] !== prevInput[1];
    const nextMechanics = isPlainObject(frame.state.mechanicsConfig)
      ? (frame.state.mechanicsConfig as unknown as Record<string, unknown>)
      : prevMechanics;
    const mcDelta = computeObjectDelta(prevMechanics, nextMechanics);
    const uiChanged = !jsonDeepEqual(frame.uiState, prevUiState);
    const nextViewportIdx = viewports.intern(frame.viewportState);
    const vpChanged = nextViewportIdx !== prevViewportIdx;
    const dpsChanged = !jsonDeepEqual(frame.dpsProjection, prevDps);
    const expectedStartMs = prevStartMs + OSRS_TICK_MS;
    const actualStartMs = frame.startMs ?? expectedStartMs;
    const startMsChanged = actualStartMs !== expectedStartMs;
    const hasActions = frame.actions.length > 0;
    const hasTiming = frame.timing !== undefined;

    if (inputChanged || hasActions || mcDelta || uiChanged || vpChanged || dpsChanged || startMsChanged || hasTiming) {
      const entry: CompactInputTick = {
        i,
        ...(inputChanged ? { m: [frame.input[0], frame.input[1]] as Coordinate } : {}),
        ...(hasActions ? { a: frame.actions } : {}),
        ...(mcDelta ? { mc: mcDelta } : {}),
        ...(uiChanged ? { u: frame.uiState } : {}),
        ...(vpChanged ? { v: nextViewportIdx === undefined ? null : nextViewportIdx } : {}),
        ...(dpsChanged ? { p: frame.dpsProjection } : {}),
        ...(startMsChanged ? { t: actualStartMs } : {}),
        ...(hasTiming ? { tm: frame.timing } : {}),
      };
      ticks.push(entry);
    }

    prevInput = [frame.input[0], frame.input[1]];
    prevMechanics = nextMechanics;
    prevUiState = frame.uiState;
    prevViewportIdx = nextViewportIdx;
    prevDps = frame.dpsProjection;
    prevStartMs = actualStartMs;
  }

  const ancillary = encodeAncillaryTracks(data, viewports);
  const allViewports = viewports.entries();
  const initialVp = viewports.intern(frame0.viewportState);
  const lastFrame = data.frames[data.frames.length - 1];
  const checksum = hashResumableState(lastFrame.state);

  return {
    format: SCIM_REPLAY_FILE_FORMAT,
    version: SCIM_REPLAY_FILE_VERSION,
    mode: 'inputs',
    ...(metadata?.name ? { name: metadata.name } : {}),
    ...(metadata?.description ? { description: metadata.description } : {}),
    runConfig: data.runConfig,
    frameCount: data.frames.length,
    ...(frame0.tick !== 0 ? { initialTick: frame0.tick } : {}),
    initialInput: [frame0.input[0], frame0.input[1]],
    ...(frame0.state.introActive ? { initialIntroActive: true } : {}),
    ...(!jsonDeepEqual(frame0.uiState, DEFAULT_REPLAY_UI_STATE) ? { initialUiState: frame0.uiState } : {}),
    ...(initialVp !== undefined ? { initialViewport: initialVp } : {}),
    ...(frame0.dpsProjection !== undefined ? { initialDpsProjection: frame0.dpsProjection } : {}),
    ...(frame0.startMs !== undefined && frame0.startMs !== 0 ? { initialStartMs: frame0.startMs } : {}),
    ...(frame0.timing !== undefined ? { initialTiming: frame0.timing } : {}),
    ticks,
    checksum,
    ...(allViewports.length > 0 ? { viewports: allViewports } : {}),
    ...ancillary,
  };
}

function encodeDeltaEnvelope(data: ReplayRecorderData, metadata?: ReplayFileMetadata): ScimReplayV2DeltaEnvelope {
  if (data.frames.length === 0) {
    throw new Error('Cannot export replay: recording contains no frames.');
  }

  const viewports = new ViewportTable();
  const frame0 = data.frames[0];
  const baseState = stripStateForSerialization(frame0.state);
  let prevState = baseState;
  let prevTick = frame0.tick;
  let prevInput: Coordinate | null = null;
  let prevDamageLen = 0;
  let prevUiState: ReplayUiState = DEFAULT_REPLAY_UI_STATE;
  let prevViewportIdx: number | undefined;
  let prevDps: ReplayFrame['dpsProjection'];
  let prevStartMs = 0;

  const frames: CompactDeltaFrame[] = [];
  for (let i = 0; i < data.frames.length; i++) {
    const frame = data.frames[i];
    const strippedState = i === 0 ? baseState : stripStateForSerialization(frame.state);
    const stateDelta = i === 0 ? undefined : computeObjectDelta(prevState, strippedState);

    const expectedTick = i === 0 ? 0 : prevTick + 1;
    const tickChanged = frame.tick !== expectedTick;
    const inputChanged = prevInput === null || frame.input[0] !== prevInput[0] || frame.input[1] !== prevInput[1];
    const damageLenChanged = frame.damageHistoryLength !== prevDamageLen;
    const uiChanged = !jsonDeepEqual(frame.uiState, prevUiState);
    const nextViewportIdx = viewports.intern(frame.viewportState);
    const vpChanged = nextViewportIdx !== prevViewportIdx;
    const dpsChanged = !jsonDeepEqual(frame.dpsProjection, prevDps);
    const expectedStartMs = i === 0 ? 0 : prevStartMs + OSRS_TICK_MS;
    const actualStartMs = frame.startMs ?? expectedStartMs;
    const startMsChanged = actualStartMs !== expectedStartMs;

    frames.push({
      ...(tickChanged ? { tick: frame.tick } : {}),
      ...(inputChanged ? { m: [frame.input[0], frame.input[1]] as Coordinate } : {}),
      ...(stateDelta ? { s: stateDelta } : {}),
      ...(frame.events.length > 0 ? { e: frame.events } : {}),
      ...(frame.actions.length > 0 ? { a: frame.actions } : {}),
      ...(damageLenChanged ? { dh: frame.damageHistoryLength } : {}),
      ...(uiChanged ? { u: frame.uiState } : {}),
      ...(vpChanged ? { v: nextViewportIdx === undefined ? null : nextViewportIdx } : {}),
      ...(dpsChanged ? { p: frame.dpsProjection } : {}),
      ...(startMsChanged ? { t: actualStartMs } : {}),
      ...(frame.timing !== undefined ? { tm: frame.timing } : {}),
    });

    prevState = strippedState;
    prevTick = frame.tick;
    prevInput = [frame.input[0], frame.input[1]];
    prevDamageLen = frame.damageHistoryLength;
    prevUiState = frame.uiState;
    prevViewportIdx = nextViewportIdx;
    prevDps = frame.dpsProjection;
    prevStartMs = actualStartMs;
  }

  const ancillary = encodeAncillaryTracks(data, viewports);
  const allViewports = viewports.entries();

  return {
    format: SCIM_REPLAY_FILE_FORMAT,
    version: SCIM_REPLAY_FILE_VERSION,
    mode: 'delta',
    ...(metadata?.name ? { name: metadata.name } : {}),
    ...(metadata?.description ? { description: metadata.description } : {}),
    runConfig: data.runConfig,
    baseState,
    frames,
    ...(data.damageHistory.length > 0 ? { damageHistory: data.damageHistory } : {}),
    ...(allViewports.length > 0 ? { viewports: allViewports } : {}),
    ...ancillary,
  };
}

function decodeInputsEnvelope(raw: Record<string, unknown>, options?: ParseReplayOptions): ParsedReplayFile {
  if (!isPlainObject(raw.runConfig)) {
    throw new Error('Invalid input-only replay: missing runConfig.');
  }
  const runConfig = raw.runConfig as unknown as EngineRunConfig;
  const frameCount = typeof raw.frameCount === 'number' && Number.isInteger(raw.frameCount) ? raw.frameCount : 0;
  if (frameCount <= 0) {
    throw new Error('Invalid replay file: recording contains no frames.');
  }
  if (!Array.isArray(raw.initialInput) || raw.initialInput.length !== 2) {
    throw new Error('Invalid input-only replay: missing initialInput coordinate.');
  }
  const initialInput: Coordinate = [Number(raw.initialInput[0]), Number(raw.initialInput[1])];
  const rawTicks = Array.isArray(raw.ticks) ? (raw.ticks as CompactInputTick[]) : [];
  const tickByIndex = new Map<number, CompactInputTick>();
  for (const entry of rawTicks) {
    if (isPlainObject(entry) && typeof entry.i === 'number') {
      tickByIndex.set(entry.i, entry as unknown as CompactInputTick);
    }
  }

  const ancillary = decodeAncillaryTracks(raw);
  const lookupViewport = (vp: unknown): ReplayViewportState | undefined =>
    typeof vp === 'number' && Number.isInteger(vp) && vp >= 0 && vp < ancillary.viewports.length
      ? ancillary.viewports[vp]
      : undefined;

  const arena = getArenaConfig();
  const allowUnbounded = getArenaAllowUnboundedFallback();
  const frames: ReplayFrame[] = [];
  const cumulativeDamageHistory: DamageHistoryEntry[] = [];

  try {
    const engine = createSimulationEngineFromRunConfig(runConfig, options?.objTypeLoader ?? null);
    if (!engine) {
      throw new Error('Could not reconstruct input-only replay: unsupported or invalid runConfig bootstrap.');
    }
    if (raw.initialIntroActive !== true && engine.getState().introActive) {
      engine.completeIntro();
    }

    const initialState = engine.getState();
    for (const dmg of initialState.damageHistory) {
      cumulativeDamageHistory.push(structuredClone(dmg));
    }

    let currentInput: Coordinate = [initialInput[0], initialInput[1]];
    let currentMechanics: Record<string, unknown> = isPlainObject(initialState.mechanicsConfig)
      ? structuredClone(initialState.mechanicsConfig as unknown as Record<string, unknown>)
      : {};
    let currentUiState: ReplayUiState = isPlainObject(raw.initialUiState)
      ? (raw.initialUiState as unknown as ReplayUiState)
      : DEFAULT_REPLAY_UI_STATE;
    let currentViewport = lookupViewport(raw.initialViewport);
    let currentDps = raw.initialDpsProjection as ReplayFrame['dpsProjection'];
    let currentStartMs = typeof raw.initialStartMs === 'number' ? raw.initialStartMs : 0;

    const frame0Tick = typeof raw.initialTick === 'number' ? raw.initialTick : initialState.currentTick;
    frames.push({
      tick: frame0Tick,
      startMs: currentStartMs,
      input: [currentInput[0], currentInput[1]],
      state: snapshotState(initialState),
      uiState: structuredClone(currentUiState),
      ...(currentViewport ? { viewportState: structuredClone(currentViewport) } : {}),
      ...(currentDps !== undefined ? { dpsProjection: structuredClone(currentDps) } : {}),
      events: [],
      actions: [],
      damageHistoryLength: cumulativeDamageHistory.length,
      ...(isPlainObject(raw.initialTiming) ? { timing: raw.initialTiming as unknown as ReplayFrameTiming } : {}),
    });

    for (let i = 1; i < frameCount; i++) {
      const entry = tickByIndex.get(i);
      if (entry?.m) {
        currentInput = [entry.m[0], entry.m[1]];
      }
      if (entry?.mc) {
        currentMechanics = applyObjectDelta(currentMechanics, entry.mc);
        engine.setMechanicsConfig(currentMechanics as Partial<MechanicsConfig>);
      }
      const actions = entry?.a ? [...entry.a] : [];
      for (const action of actions) {
        engine.applyAction(action);
      }

      engine.advanceTick(currentInput);
      const state = engine.getState();
      const events = engine.getLastTickEvents();
      for (let d = cumulativeDamageHistory.length; d < state.damageHistory.length; d++) {
        cumulativeDamageHistory.push(structuredClone(state.damageHistory[d]));
      }

      if (entry?.u) currentUiState = entry.u;
      if (entry && 'v' in entry) {
        currentViewport = entry.v === null ? undefined : lookupViewport(entry.v);
      }
      if (entry && 'p' in entry) {
        currentDps = entry.p;
      }
      currentStartMs = entry?.t ?? currentStartMs + OSRS_TICK_MS;

      frames.push({
        tick: state.currentTick,
        startMs: currentStartMs,
        input: [currentInput[0], currentInput[1]],
        state: snapshotState(state),
        uiState: structuredClone(currentUiState),
        ...(currentViewport ? { viewportState: structuredClone(currentViewport) } : {}),
        ...(currentDps !== undefined ? { dpsProjection: structuredClone(currentDps) } : {}),
        events: structuredClone(events),
        actions,
        damageHistoryLength: cumulativeDamageHistory.length,
        ...(entry?.tm ? { timing: structuredClone(entry.tm) } : {}),
      });
    }
  } finally {
    setArenaConfig(arena, allowUnbounded);
  }

  const expectedChecksum = typeof raw.checksum === 'string' ? raw.checksum : undefined;
  const lastFrame = frames[frames.length - 1];
  const checksumMismatch =
    expectedChecksum !== undefined &&
    lastFrame !== undefined &&
    hashResumableState(lastFrame.state) !== expectedChecksum;

  const data: ReplayRecorderData = {
    frames,
    cursorSamples: ancillary.cursorSamples,
    cursorClicks: ancillary.cursorClicks,
    presentationSamples: ancillary.presentationSamples,
    viewportSamples: ancillary.viewportSamples,
    modifierSamples: ancillary.modifierSamples,
    ...(ancillary.menuEvents ? { menuEvents: ancillary.menuEvents } : {}),
    damageHistory: cumulativeDamageHistory,
    runConfig,
    ...(ancillary.overlays ? { overlays: ancillary.overlays } : {}),
    capture: ancillary.capture,
  };

  return {
    data,
    mode: 'inputs',
    ...(checksumMismatch ? { checksumMismatch: true } : {}),
    ...(typeof raw.name === 'string' && raw.name.length > 0 ? { name: raw.name } : {}),
    ...(typeof raw.description === 'string' && raw.description.length > 0 ? { description: raw.description } : {}),
  };
}

function decodeDeltaEnvelope(raw: Record<string, unknown>): ParsedReplayFile {
  if (!isPlainObject(raw.baseState)) {
    throw new Error('Invalid delta replay: missing baseState.');
  }
  if (!Array.isArray(raw.frames) || raw.frames.length === 0) {
    throw new Error('Invalid replay file: recording contains no frames.');
  }

  const ancillary = decodeAncillaryTracks(raw);
  const lookupViewport = (vp: unknown): ReplayViewportState | undefined =>
    typeof vp === 'number' && Number.isInteger(vp) && vp >= 0 && vp < ancillary.viewports.length
      ? ancillary.viewports[vp]
      : undefined;

  let currentStrippedState = structuredClone(raw.baseState);
  let currentTick = 0;
  let currentInput: Coordinate = [0, 0];
  let currentDamageLen = 0;
  let currentUiState: ReplayUiState = DEFAULT_REPLAY_UI_STATE;
  let currentViewport: ReplayViewportState | undefined;
  let currentDps: ReplayFrame['dpsProjection'];
  let currentStartMs = 0;

  const frames: ReplayFrame[] = [];
  for (let i = 0; i < raw.frames.length; i++) {
    const entry = raw.frames[i];
    if (!isPlainObject(entry)) {
      throw new Error(`Invalid delta replay: frame ${i} is malformed.`);
    }
    const compact = entry as unknown as CompactDeltaFrame;
    currentTick = compact.tick ?? (i === 0 ? 0 : currentTick + 1);
    if (compact.m) currentInput = [compact.m[0], compact.m[1]];
    if (i > 0 && compact.s) {
      currentStrippedState = applyObjectDelta(currentStrippedState, compact.s);
    }
    if (compact.dh !== undefined) currentDamageLen = compact.dh;
    if (compact.u) currentUiState = compact.u;
    if ('v' in compact) {
      currentViewport = compact.v === null ? undefined : lookupViewport(compact.v);
    }
    if ('p' in compact) {
      currentDps = compact.p;
    }
    currentStartMs = compact.t ?? (i === 0 ? 0 : currentStartMs + OSRS_TICK_MS);

    frames.push({
      tick: currentTick,
      startMs: currentStartMs,
      input: [currentInput[0], currentInput[1]],
      state: rehydrateSerializedState(currentStrippedState),
      uiState: structuredClone(currentUiState),
      ...(currentViewport ? { viewportState: structuredClone(currentViewport) } : {}),
      ...(currentDps !== undefined ? { dpsProjection: structuredClone(currentDps) } : {}),
      events: compact.e ? structuredClone(compact.e) : [],
      actions: compact.a ? [...compact.a] : [],
      damageHistoryLength: currentDamageLen,
      ...(compact.tm ? { timing: structuredClone(compact.tm) } : {}),
    });
  }

  const data: ReplayRecorderData = {
    frames,
    cursorSamples: ancillary.cursorSamples,
    cursorClicks: ancillary.cursorClicks,
    presentationSamples: ancillary.presentationSamples,
    viewportSamples: ancillary.viewportSamples,
    modifierSamples: ancillary.modifierSamples,
    ...(ancillary.menuEvents ? { menuEvents: ancillary.menuEvents } : {}),
    damageHistory: Array.isArray(raw.damageHistory) ? (raw.damageHistory as DamageHistoryEntry[]) : [],
    runConfig: isPlainObject(raw.runConfig) ? (raw.runConfig as unknown as EngineRunConfig) : null,
    ...(ancillary.overlays ? { overlays: ancillary.overlays } : {}),
    capture: ancillary.capture,
  };

  return {
    data,
    mode: 'delta',
    ...(typeof raw.name === 'string' && raw.name.length > 0 ? { name: raw.name } : {}),
    ...(typeof raw.description === 'string' && raw.description.length > 0 ? { description: raw.description } : {}),
  };
}

function snapshotState(state: SimulationState): SimulationState {
  const cloned = structuredClone({
    ...state,
    eventLog: [],
    damageHistory: [],
    playerHistory: new Map(),
    primaryNpcHistory: new Map(),
  });
  for (const npc of cloned.npcs ?? []) npc.history = new Map();
  return cloned;
}

function rehydrateLegacyFrame(rawFrame: unknown, index: number): ReplayFrame {
  if (!isPlainObject(rawFrame) || !isPlainObject(rawFrame.state)) {
    throw new Error(`Invalid replay file: frame ${index} is missing simulation state.`);
  }
  return {
    ...(rawFrame as unknown as ReplayFrame),
    events: Array.isArray(rawFrame.events) ? (rawFrame.events as ReplayFrame['events']) : [],
    actions: Array.isArray(rawFrame.actions) ? (rawFrame.actions as ReplayFrame['actions']) : [],
    damageHistoryLength:
      typeof rawFrame.damageHistoryLength === 'number' && Number.isFinite(rawFrame.damageHistoryLength)
        ? rawFrame.damageHistoryLength
        : 0,
    state: rehydrateSerializedState(rawFrame.state),
  };
}

function normalizeCapture(rawCapture: unknown): ReplayCapture {
  if (isPlainObject(rawCapture)) {
    return rawCapture as unknown as ReplayCapture;
  }
  return freshReplayCapture();
}

function decodeLegacyV1Data(rawData: Record<string, unknown>, name?: string, description?: string): ParsedReplayFile {
  if (!Array.isArray(rawData.frames) || rawData.frames.length === 0) {
    throw new Error('Invalid replay file: recording contains no frames.');
  }
  const frames = rawData.frames.map((frame, index) => rehydrateLegacyFrame(frame, index));
  const data: ReplayRecorderData = {
    frames,
    cursorSamples: Array.isArray(rawData.cursorSamples)
      ? (rawData.cursorSamples as ReplayRecorderData['cursorSamples'])
      : [],
    cursorClicks: Array.isArray(rawData.cursorClicks)
      ? (rawData.cursorClicks as ReplayRecorderData['cursorClicks'])
      : [],
    presentationSamples: Array.isArray(rawData.presentationSamples)
      ? (rawData.presentationSamples as ReplayRecorderData['presentationSamples'])
      : [],
    viewportSamples: Array.isArray(rawData.viewportSamples)
      ? (rawData.viewportSamples as ReplayRecorderData['viewportSamples'])
      : [],
    modifierSamples: Array.isArray(rawData.modifierSamples)
      ? (rawData.modifierSamples as ReplayRecorderData['modifierSamples'])
      : [],
    ...(Array.isArray(rawData.menuEvents) && rawData.menuEvents.length > 0
      ? { menuEvents: rawData.menuEvents as ReplayRecorderData['menuEvents'] }
      : {}),
    damageHistory: Array.isArray(rawData.damageHistory)
      ? (rawData.damageHistory as ReplayRecorderData['damageHistory'])
      : [],
    runConfig: isPlainObject(rawData.runConfig) ? (rawData.runConfig as unknown as EngineRunConfig) : null,
    ...(isPlainObject(rawData.overlays) ? { overlays: rawData.overlays as unknown as ReplayOverlays } : {}),
    capture: normalizeCapture(rawData.capture),
  };
  return {
    data,
    mode: 'legacy-v1',
    ...(name ? { name } : {}),
    ...(description ? { description } : {}),
  };
}

/**
 * Serializes a {@link ReplayRecorderData} recording into a versioned JSON string.
 * Supports both `'inputs'` (compact deterministic input log) and `'delta'` (full delta snapshots).
 */
export function serializeReplayFile(data: ReplayRecorderData, options?: SerializeReplayOptions): string {
  const mode: ReplayExportMode = options?.mode ?? (canExportInputOnlyReplay(data) ? 'inputs' : 'delta');
  const envelope = mode === 'inputs' ? encodeInputsEnvelope(data, options) : encodeDeltaEnvelope(data, options);
  return JSON.stringify(envelope);
}

/**
 * Parses an uncompressed replay JSON string — supporting v2 `'inputs'`, v2 `'delta'`, legacy v1
 * envelopes, and raw {@link ReplayRecorderData} JSON.
 */
export function parseReplayFile(jsonText: string, options?: ParseReplayOptions): ParsedReplayFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not parse replay JSON: ${detail}`);
  }

  if (!isPlainObject(parsed)) {
    throw new Error('Invalid replay file: expected a JSON object.');
  }

  if (parsed.format === SCIM_REPLAY_FILE_FORMAT) {
    if (parsed.version === SCIM_REPLAY_FILE_VERSION) {
      if (parsed.mode === 'inputs') {
        return decodeInputsEnvelope(parsed, options);
      }
      if (parsed.mode === 'delta') {
        return decodeDeltaEnvelope(parsed);
      }
      throw new Error(`Unsupported replay mode: ${String(parsed.mode)}.`);
    }
    if (parsed.version === SCIM_REPLAY_LEGACY_VERSION) {
      if (!isPlainObject(parsed.data)) {
        throw new Error('Invalid replay file: missing "data" payload.');
      }
      const name = typeof parsed.name === 'string' && parsed.name.length > 0 ? parsed.name : undefined;
      const description =
        typeof parsed.description === 'string' && parsed.description.length > 0 ? parsed.description : undefined;
      return decodeLegacyV1Data(parsed.data, name, description);
    }
    throw new Error(`Unsupported replay file version: ${String(parsed.version)}.`);
  }

  return decodeLegacyV1Data(parsed);
}

function isGzipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

async function transformThroughStream(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const readPromise = new Response(stream.readable).arrayBuffer();
  const writePromise = (async () => {
    await writer.write(new Uint8Array(bytes));
    await writer.close();
  })();
  const [buffer] = await Promise.all([readPromise, writePromise]);
  return new Uint8Array(buffer);
}

async function gzipCompress(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('Gzip compression is not supported in this runtime.');
  }
  return transformThroughStream(bytes, new CompressionStream('gzip'));
}

async function gzipDecompress(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Gzip decompression is not supported in this runtime.');
  }
  return transformThroughStream(bytes, new DecompressionStream('gzip'));
}

/**
 * Encodes a recording into bytes for disk/network transfer, optionally gzip-compressed
 * (`compress: true` by default).
 */
export async function encodeReplayBytes(
  data: ReplayRecorderData,
  options?: EncodeReplayBytesOptions,
): Promise<Uint8Array> {
  const json = serializeReplayFile(data, options);
  const utf8 = new TextEncoder().encode(json);
  if (options?.compress === false) {
    return utf8;
  }
  return gzipCompress(utf8);
}

/**
 * Parses a replay from raw bytes, transparently auto-detecting gzip compression vs plain UTF-8 JSON.
 */
export async function parseReplayBytes(
  input: Uint8Array | ArrayBuffer,
  options?: ParseReplayOptions,
): Promise<ParsedReplayFile> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const compressed = isGzipBytes(bytes);
  const payloadBytes = compressed ? await gzipDecompress(bytes) : bytes;
  const jsonText = new TextDecoder().decode(payloadBytes);
  const parsed = parseReplayFile(jsonText, options);
  return { ...parsed, compressed };
}

/** Resolves the encounter kind recorded in a replay, if present. */
export function replayEncounterKind(data: ReplayRecorderData): string | null {
  return data.runConfig?.encounter.kind ?? data.frames[0]?.state.encounter?.kind ?? null;
}

/** Triggers a browser download for a serialized replay (input-only or delta, compressed or JSON). */
export async function downloadReplayFile(data: ReplayRecorderData, options?: DownloadReplayOptions): Promise<void> {
  const mode: ReplayExportMode = options?.mode ?? (canExportInputOnlyReplay(data) ? 'inputs' : 'delta');
  const compress = options?.compress ?? true;
  const kind = replayEncounterKind(data) ?? 'scimgg';
  const ext = compress ? SCIM_REPLAY_FILE_EXTENSION : SCIM_REPLAY_JSON_EXTENSION;
  const baseName = options?.filename ?? `${kind}-${mode}`;
  const finalName = isReplayFileName(baseName) ? baseName : `${baseName}${ext}`;
  const bytes = await encodeReplayBytes(data, { ...options, mode, compress });
  const blob = new Blob([new Uint8Array(bytes)], {
    type: compress ? 'application/octet-stream' : 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = finalName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
