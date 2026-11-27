import { describe, expect, it } from 'vitest';
import { ReplayRecorder, type ReplayViewportState } from '../../core/ReplayRecorder';
import { createSimulationEngineForNewRun, reconstructReplayPrefix } from '../../encounters/simulationEngineFactory';
import { createEmptyCombatSupplies } from '../../types/encounterLoadout';
import { createEmptyInventory } from '../../types/inventory';
import { createDefaultStats } from '../../types/playerState';
import { PrayerType } from '../../types/simulation';
import { applyObjectDelta, computeObjectDelta } from '../replayDelta';
import {
  canExportInputOnlyReplay,
  encodeReplayBytes,
  isReplayFileName,
  parseReplayBytes,
  parseReplayFile,
  replayEncounterKind,
  SCIM_REPLAY_FILE_FORMAT,
  SCIM_REPLAY_FILE_VERSION,
  SCIM_REPLAY_LEGACY_VERSION,
  serializeReplayFile,
} from '../replayFile';
import { diffResumableState } from '../resumableState';

const SAMPLE_VIEWPORT_A: ReplayViewportState = {
  kind: 'orbit3d',
  pitchDeg: 32.5,
  yawDeg: 180,
  fovScale: 1,
  target: { x: 31.5, y: 0, z: 37.5 },
};

const SAMPLE_VIEWPORT_B: ReplayViewportState = {
  kind: 'orbit3d',
  pitchDeg: 38.25,
  yawDeg: 192.5,
  fovScale: 1.1,
  target: { x: 31.5, y: 0, z: 38.5 },
};

function recordSampleRun(
  options: { readonly toggleMechanicsMidRun?: boolean; readonly includeLiveTracks?: boolean } = {},
) {
  const engine = createSimulationEngineForNewRun({
    encounterConfig: { kind: 'yama_p3', mechanics: { infiniteHealth: true } },
    enableIntro: false,
    stats: createDefaultStats(),
    inventory: createEmptyInventory(),
    equipment: {},
    combatSupplies: createEmptyCombatSupplies(),
    attackStylePerCategory: {},
    startPosition: [31, 37],
    combatSeed: 4242,
  });
  const primaryNpcId = engine.getState().npcs[0]?.id ?? null;

  const recorder = new ReplayRecorder();
  recorder.startRun(engine.getRunConfig(), {
    tileMarkers: [{ x: 31, y: 37, color: '#00ff00', opacity: 0.7, label: 'Start' }],
    showTileMarkers: true,
    showTileMarkerLabels: true,
    tileMarkerWidth: 2,
    lineMarkers: [],
    showLineMarkers: false,
    showLineMarkerLabels: false,
    lineMarkerWidth: 1,
  });
  const initState = engine.getState();
  recorder.recordFrame(initState.currentTick, initState.playerPosition, initState, [], {
    recordedAtMs: 0,
    ...(options.includeLiveTracks ? { viewportState: SAMPLE_VIEWPORT_A } : {}),
  });

  const frameRect = { left: 0, top: 0, width: 1280, height: 720 };
  for (let tick = 1; tick <= 8; tick++) {
    if (options.toggleMechanicsMidRun && tick === 4) {
      engine.setMechanicsConfig({ ...engine.getState().mechanicsConfig, infiniteHealth: false });
    }
    if (tick === 1) {
      const prayerAction = { type: 'protectionPrayer', prayer: PrayerType.ProtectMagic } as const;
      recorder.recordAction(prayerAction);
      engine.applyAction(prayerAction);
      if (primaryNpcId) {
        recorder.recordAction({ type: 'attackTarget', targetId: primaryNpcId });
        engine.setAttackTarget(primaryNpcId);
      }
    } else if (tick === 5) {
      recorder.recordAction({ type: 'attackTarget', targetId: null });
      engine.setAttackTarget(null);
    }
    const target: [number, number] = tick <= 4 ? [31, 37] : [33, 37];
    engine.advanceTick(target);
    const state = engine.getState();
    const vp = tick <= 4 ? SAMPLE_VIEWPORT_A : SAMPLE_VIEWPORT_B;
    recorder.recordFrame(state.currentTick, target, state, engine.getLastTickEvents(), {
      recordedAtMs: tick * 600,
      uiState: { activeGamePanelTab: tick >= 6 ? 'prayer' : 'inventory' },
      ...(options.includeLiveTracks ? { viewportState: vp } : {}),
    });
    if (options.includeLiveTracks) {
      recorder.recordCursorSample(400 + tick * 12, 300 + tick * 5, 1, frameRect, tick * 600 + 50, vp);
      if (tick === 1 || tick === 5) {
        recorder.recordCursorClick(400 + tick * 12, 300 + tick * 5, 'red', 1, frameRect, tick * 600 + 80, vp);
      }
    }
  }
  return recorder;
}

describe('replayDelta recursive diff/patch', () => {
  it('handles nested updates, key deletions, and NPC array-element diffs losslessly', () => {
    const prev: Record<string, unknown> = {
      hp: 99,
      temporaryFlag: true,
      nested: { a: 1, b: 2, gone: 'old' },
      npcs: [
        { id: 'olm-head', hp: 800, seq: 7336 },
        { id: 'olm-right', hp: 600, seq: 7355 },
      ],
    };
    const next: Record<string, unknown> = {
      hp: 95,
      nested: { a: 1, b: 3, added: 'new' },
      npcs: [
        { id: 'olm-head', hp: 800, seq: 7336 },
        { id: 'olm-right', hp: 572, seq: 7355 },
      ],
    };
    const delta = computeObjectDelta(prev, next);
    expect(delta).toBeDefined();
    expect(applyObjectDelta(prev, delta)).toEqual(next);

    // Unchanged objects produce undefined delta.
    expect(computeObjectDelta(next, structuredClone(next))).toBeUndefined();
  });
});

describe('replayFile v2 input-only, delta-snapshot, gzip, and legacy v1 codec', () => {
  it('round-trips a recorded run in compact input-only mode (JSON + gzip) with 0 state diffs and Take Over parity', async () => {
    const recorder = recordSampleRun({ toggleMechanicsMidRun: true, includeLiveTracks: true });
    const exported = recorder.exportData();
    expect(canExportInputOnlyReplay(exported)).toBe(true);

    const json = serializeReplayFile(exported, {
      mode: 'inputs',
      name: 'Compact Inputs',
      description: 'Deterministic input-only recording.',
    });
    const envelope = JSON.parse(json) as {
      format: string;
      version: number;
      mode: string;
      viewports?: unknown[];
      checksum?: string;
    };
    expect(envelope.format).toBe(SCIM_REPLAY_FILE_FORMAT);
    expect(envelope.version).toBe(SCIM_REPLAY_FILE_VERSION);
    expect(envelope.mode).toBe('inputs');
    expect(envelope.viewports).toHaveLength(2); // Deduplicated across all frames, cursor samples & clicks!
    expect(typeof envelope.checksum).toBe('string');

    // Gzipped bytes round-trip & shrink dramatically vs raw JSON.
    const gzBytes = await encodeReplayBytes(exported, {
      mode: 'inputs',
      compress: true,
      name: 'Compact Inputs',
      description: 'Deterministic input-only recording.',
    });
    expect(gzBytes[0]).toBe(0x1f);
    expect(gzBytes[1]).toBe(0x8b);
    expect(gzBytes.byteLength).toBeLessThan(json.length);

    const parsed = await parseReplayBytes(gzBytes);
    expect(parsed.mode).toBe('inputs');
    expect(parsed.compressed).toBe(true);
    expect(parsed.checksumMismatch).toBeUndefined();
    expect(parsed.name).toBe('Compact Inputs');
    expect(parsed.description).toBe('Deterministic input-only recording.');
    expect(replayEncounterKind(parsed.data)).toBe('yama_p3');
    expect(parsed.data.overlays?.tileMarkers).toHaveLength(1);
    expect(parsed.data.cursorSamples.length).toBe(exported.cursorSamples.length);
    expect(parsed.data.cursorClicks.length).toBe(exported.cursorClicks.length);
    expect(parsed.data.viewportSamples.length).toBe(exported.viewportSamples.length);

    const loaded = new ReplayRecorder();
    loaded.load(parsed.data);
    expect(loaded.getFrameCount()).toBe(9);

    for (let i = 0; i < loaded.getFrameCount(); i++) {
      const expectedFrame = recorder.getFrame(i);
      const actualFrame = loaded.getFrame(i);
      expect(actualFrame).toBeDefined();
      if (!expectedFrame || !actualFrame) continue;
      expect(actualFrame.uiState).toEqual(expectedFrame.uiState);
      expect(actualFrame.viewportState).toEqual(expectedFrame.viewportState);
      expect(diffResumableState(expectedFrame.state, actualFrame.state)).toEqual([]);
    }

    // Verify scim.gg Take Over reconstruction matches the loaded final frame with zero diffs.
    const finalFrame = loaded.getFrame(8);
    const runConfig = loaded.getRunConfig();
    expect(runConfig).not.toBeNull();
    if (!runConfig || !finalFrame) return;
    const rebuilt = reconstructReplayPrefix(runConfig, loaded.getReconstructionFrames(), 8, null);
    expect(rebuilt).not.toBeNull();
    if (!rebuilt) return;
    expect(diffResumableState(finalFrame.state, rebuilt.getState())).toEqual([]);
  });

  it('flags checksumMismatch without failing when an input-only checksum differs', () => {
    const recorder = recordSampleRun();
    const json = serializeReplayFile(recorder.exportData(), { mode: 'inputs' });
    const tampered = JSON.stringify({ ...(JSON.parse(json) as Record<string, unknown>), checksum: 'deadbeef' });
    const parsed = parseReplayFile(tampered);
    expect(parsed.mode).toBe('inputs');
    expect(parsed.checksumMismatch).toBe(true);
    expect(parsed.data.frames).toHaveLength(9);
  });

  it('round-trips a full version-proof delta-snapshot replay (JSON + gzip), even without runConfig', async () => {
    const recorder = recordSampleRun({ includeLiveTracks: true });
    const exported = recorder.exportData();

    const legacyRawSize = JSON.stringify(exported).length;
    const deltaJson = serializeReplayFile(exported, {
      mode: 'delta',
      name: 'Olm Delta Snapshot',
      description: 'Version-proof full delta snapshot.',
    });
    expect(deltaJson.length).toBeLessThan(legacyRawSize * 0.5);

    const gzBytes = await encodeReplayBytes(exported, { mode: 'delta', compress: true });
    expect(gzBytes.byteLength).toBeLessThan(deltaJson.length);

    const parsed = await parseReplayBytes(gzBytes);
    expect(parsed.mode).toBe('delta');
    expect(parsed.compressed).toBe(true);
    expect(parsed.data.frames).toHaveLength(9);

    const loaded = new ReplayRecorder();
    loaded.load(parsed.data);
    for (let i = 0; i < loaded.getFrameCount(); i++) {
      const expectedFrame = recorder.getFrame(i);
      const actualFrame = loaded.getFrame(i);
      expect(actualFrame).toBeDefined();
      if (!expectedFrame || !actualFrame) continue;
      expect(actualFrame.state.playerHistory).toBeInstanceOf(Map);
      expect(actualFrame.state.primaryNpcHistory).toBeInstanceOf(Map);
      for (const npc of actualFrame.state.npcs) {
        expect(npc.history).toBeInstanceOf(Map);
      }
      expect(actualFrame.uiState).toEqual(expectedFrame.uiState);
      expect(actualFrame.viewportState).toEqual(expectedFrame.viewportState);
      expect(actualFrame.events).toEqual(expectedFrame.events);
      expect(actualFrame.actions).toEqual(expectedFrame.actions);
      expect(diffResumableState(expectedFrame.state, actualFrame.state)).toEqual([]);
    }

    // Delta mode also works when runConfig is absent (no bootstrap available for input-only).
    const noConfigData = { ...exported, runConfig: null };
    expect(canExportInputOnlyReplay(noConfigData)).toBe(false);
    expect(() => serializeReplayFile(noConfigData, { mode: 'inputs' })).toThrow(/no resumable runConfig bootstrap/);
    const autoSerialized = serializeReplayFile(noConfigData);
    const parsedAuto = parseReplayFile(autoSerialized);
    expect(parsedAuto.mode).toBe('delta');
    expect(parsedAuto.data.frames).toHaveLength(9);
  });

  it('maintains backward compatibility with legacy v1 envelopes and raw ReplayRecorderData JSON', async () => {
    const recorder = recordSampleRun();
    const exported = recorder.exportData();

    const v1Envelope = JSON.stringify({
      format: SCIM_REPLAY_FILE_FORMAT,
      version: SCIM_REPLAY_LEGACY_VERSION,
      name: 'Legacy V1',
      data: exported,
    });
    const parsedV1 = await parseReplayBytes(new TextEncoder().encode(v1Envelope));
    expect(parsedV1.mode).toBe('legacy-v1');
    expect(parsedV1.compressed).toBe(false);
    expect(parsedV1.name).toBe('Legacy V1');
    expect(parsedV1.data.frames).toHaveLength(9);
    expect(parsedV1.data.frames[0].state.playerHistory).toBeInstanceOf(Map);

    const parsedRaw = parseReplayFile(JSON.stringify(exported));
    expect(parsedRaw.mode).toBe('legacy-v1');
    expect(parsedRaw.data.frames).toHaveLength(9);
  });

  it('recognizes supported replay extensions and rejects malformed inputs', () => {
    expect(isReplayFileName('olm.scimreplay')).toBe(true);
    expect(isReplayFileName('olm.scimreplay.gz')).toBe(true);
    expect(isReplayFileName('olm.scimreplay.json')).toBe(true);
    expect(isReplayFileName('olm.JSON')).toBe(true);
    expect(isReplayFileName('notes.txt')).toBe(false);

    expect(() => parseReplayFile('{not valid json')).toThrow(/Could not parse replay JSON/);
    expect(() => parseReplayFile(JSON.stringify({ frames: [] }))).toThrow(/contains no frames/);
    expect(() =>
      parseReplayFile(JSON.stringify({ format: SCIM_REPLAY_FILE_FORMAT, version: 99, data: { frames: [{}] } })),
    ).toThrow(/Unsupported replay file version/);
    expect(() =>
      parseReplayFile(
        JSON.stringify({ format: SCIM_REPLAY_FILE_FORMAT, version: SCIM_REPLAY_FILE_VERSION, mode: 'unknown' }),
      ),
    ).toThrow(/Unsupported replay mode/);
  });
});
