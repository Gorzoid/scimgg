import type { SimulationState } from '../types/simulation';

/** Sentinel marking a key present in the previous frame's object that was deleted in the next frame. */
export const REPLAY_DELTA_DELETE = { $d: 1 } as const;

/** Sentinel marking an element-by-element array delta when two NPC arrays share identical IDs. */
const ARRAY_INDEX_DELTA_KEY = '$a' as const;

/**
 * Ephemeral / log keys stripped from persisted `SimulationState` snapshots because `ReplayRecorder`
 * already empties them (or stores `damageHistory` once at the recording root) and `parseReplayFile`
 * rehydrates them on load.
 */
const EPHEMERAL_STATE_KEYS: ReadonlySet<string> = new Set([
  'eventLog',
  'damageHistory',
  'playerHistory',
  'primaryNpcHistory',
]);

/** Ignored keys matching `resumableState.ts` so checksums reflect deterministic simulation state. */
const HASH_IGNORED_KEYS: ReadonlySet<string> = new Set([
  'eventLog',
  'playerHistory',
  'primaryNpcHistory',
  'history',
  'crawlMovement',
]);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isDeleteSentinel(value: unknown): boolean {
  return isPlainObject(value) && value.$d === 1 && Object.keys(value).length === 1;
}

function isArrayIndexDelta(value: unknown): value is { readonly $a: Record<string, unknown> } {
  return isPlainObject(value) && isPlainObject(value[ARRAY_INDEX_DELTA_KEY]) && Object.keys(value).length === 1;
}

/** Deep structural equality for JSON-compatible replay values. */
export function jsonDeepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
      if (!jsonDeepEqual(left[i], right[i])) return false;
    }
    return true;
  }
  if (!isPlainObject(left) || !isPlainObject(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  for (const key of leftKeys) {
    if (!Object.hasOwn(right, key)) return false;
    if (!jsonDeepEqual(left[key], right[key])) return false;
  }
  return true;
}

/**
 * Strips ephemeral / non-JSON `Map` history fields from a `SimulationState` before serializing a
 * snapshot or computing deltas.
 */
export function stripStateForSerialization(state: SimulationState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const raw = state as unknown as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (EPHEMERAL_STATE_KEYS.has(key)) continue;
    const value = raw[key];
    if (value === undefined) continue;
    if (key === 'npcs' && Array.isArray(value)) {
      out.npcs = value.map((npc) => {
        if (!isPlainObject(npc)) return structuredClone(npc);
        const strippedNpc: Record<string, unknown> = {};
        for (const npcKey of Object.keys(npc)) {
          if (npcKey === 'history') continue;
          const npcVal = npc[npcKey];
          if (npcVal !== undefined) strippedNpc[npcKey] = structuredClone(npcVal);
        }
        return strippedNpc;
      });
    } else {
      out[key] = structuredClone(value);
    }
  }
  return out;
}

/**
 * Rehydrates a stripped plain-object state back into a full `SimulationState` with fresh `Map`
 * histories and empty `eventLog` / `damageHistory` arrays.
 */
export function rehydrateSerializedState(rawState: Record<string, unknown>): SimulationState {
  const rawNpcs = Array.isArray(rawState.npcs) ? rawState.npcs : [];
  const npcs = rawNpcs.map((npc) => (isPlainObject(npc) ? { ...structuredClone(npc), history: new Map() } : npc));
  return {
    ...structuredClone(rawState),
    eventLog: Array.isArray(rawState.eventLog) ? structuredClone(rawState.eventLog) : [],
    damageHistory: Array.isArray(rawState.damageHistory) ? structuredClone(rawState.damageHistory) : [],
    playerHistory: new Map(),
    primaryNpcHistory: new Map(),
    npcs,
  } as unknown as SimulationState;
}

function canDiffElementwiseById(prev: readonly unknown[], next: readonly unknown[]): boolean {
  if (prev.length === 0 || prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    const a = prev[i];
    const b = next[i];
    if (!isPlainObject(a) || !isPlainObject(b)) return false;
    if (typeof a.id !== 'string' || a.id !== b.id) return false;
  }
  return true;
}

/**
 * Computes a minimal recursive JSON delta transforming `prev` into `next`.
 * Returns `undefined` when `prev` and `next` are deeply equal.
 */
export function computeObjectDelta(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const delta: Record<string, unknown> = {};
  let changed = false;

  for (const key of Object.keys(prev)) {
    if (!Object.hasOwn(next, key) || next[key] === undefined) {
      delta[key] = REPLAY_DELTA_DELETE;
      changed = true;
    }
  }

  for (const key of Object.keys(next)) {
    const nextVal = next[key];
    if (nextVal === undefined) continue;
    const prevVal = prev[key];
    if (jsonDeepEqual(prevVal, nextVal)) continue;

    changed = true;
    if (isPlainObject(prevVal) && isPlainObject(nextVal)) {
      const nested = computeObjectDelta(prevVal, nextVal);
      if (nested !== undefined) {
        delta[key] = nested;
      }
    } else if (Array.isArray(prevVal) && Array.isArray(nextVal) && canDiffElementwiseById(prevVal, nextVal)) {
      const arrayPatch: Record<string, unknown> = {};
      for (let i = 0; i < nextVal.length; i++) {
        const elemDelta = computeObjectDelta(
          prevVal[i] as Record<string, unknown>,
          nextVal[i] as Record<string, unknown>,
        );
        if (elemDelta !== undefined) {
          arrayPatch[String(i)] = elemDelta;
        }
      }
      delta[key] = { [ARRAY_INDEX_DELTA_KEY]: arrayPatch };
    } else {
      delta[key] = structuredClone(nextVal);
    }
  }

  return changed ? delta : undefined;
}

/**
 * Applies a delta produced by {@link computeObjectDelta} to `prev`, returning a fresh cloned object.
 */
export function applyObjectDelta(
  prev: Record<string, unknown>,
  delta: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out = structuredClone(prev);
  if (!delta) return out;

  for (const key of Object.keys(delta)) {
    const patch = delta[key];
    if (isDeleteSentinel(patch)) {
      delete out[key];
      continue;
    }
    const existing = out[key];
    if (isArrayIndexDelta(patch) && Array.isArray(existing)) {
      const elemPatches = patch[ARRAY_INDEX_DELTA_KEY];
      for (const indexKey of Object.keys(elemPatches)) {
        const idx = Number(indexKey);
        const currentElem = existing[idx];
        const elemDelta = elemPatches[indexKey];
        if (Number.isInteger(idx) && isPlainObject(currentElem) && isPlainObject(elemDelta)) {
          existing[idx] = applyObjectDelta(currentElem, elemDelta);
        }
      }
      continue;
    }
    if (isPlainObject(existing) && isPlainObject(patch)) {
      out[key] = applyObjectDelta(existing, patch);
      continue;
    }
    out[key] = structuredClone(patch);
  }

  return out;
}

function canonicalizeForHash(value: unknown): unknown {
  if (value instanceof Map) return null;
  if (Array.isArray(value)) return value.map(canonicalizeForHash);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record).sort()) {
      if (HASH_IGNORED_KEYS.has(key)) continue;
      const entry = record[key];
      if (entry === undefined) continue;
      out[key] = canonicalizeForHash(entry);
    }
    return out;
  }
  return value;
}

/**
 * Computes a deterministic 32-bit FNV-1a hex checksum over a `SimulationState`'s resumable fields
 * so input-only replays can detect simulation drift across future engine updates.
 */
export function hashResumableState(state: SimulationState): string {
  const text = JSON.stringify(canonicalizeForHash(state));
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
