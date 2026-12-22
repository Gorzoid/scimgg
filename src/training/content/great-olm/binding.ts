import type { DamageType } from '../../../core/combat/attackTypes';
import type { GreatOlmSnapshot } from '../../../core/encounters/snapshot';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import { isCoreEvent } from '../../../core/events/types';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import {
  GREAT_OLM_KIND,
  OLM_CLAW_SPECIAL_EVENT,
  OLM_TARGETED_CRYSTALS_CAST_EVENT,
  type OlmElement,
} from '../../../encounters/greatOlm/constants';
import {
  buildGreatOlmControls,
  OLM_ELEMENT_KEY,
  OLM_SIDE_KEY,
  OLM_START_PHASE_KEY,
} from '../../../encounters/greatOlm/controls';
import { OLM_LEFT_CLAW_ACTOR_ID, OLM_RIGHT_CLAW_ACTOR_ID, OLM_SEQS } from '../../../npcs/olm/constants';
import type { PlayerEquipment } from '../../../rs/model/PlayerModelLoader';
import { getWeaponCategoryKey } from '../../../types/attackStyles';
import { cloneCombatSupplies, createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import type { Inventory } from '../../../types/inventory';
import { createDefaultStats } from '../../../types/playerState';
import { type MechanicsConfig, PrayerType } from '../../../types/simulation';
import type { Baseline, Hazard, Sample, Signal, Situation, TakeInput, TickInput, Tile } from '../../model';

/**
 * Great Olm, as lessons see it: pinned East-wall setups from the Wiki's Max (Sanguinesti) preset,
 * neutral event/snapshot readers, and shared East-wall solo tiles (pinned to the
 * `great_olm_standard_east` tile pack in `__tests__/olmRoutes.test.ts`).
 *
 * Facts: `docs/encounters/great-olm-facts-spec.md`; simulator policy:
 * `docs/encounters/great-olm-policy.md`.
 */

const PLAYER = 'player';
export const MAGE_HAND = OLM_RIGHT_CLAW_ACTOR_ID;
export const MELEE_HAND = OLM_LEFT_CLAW_ACTOR_ID;

/**
 * East-wall solo tiles: `great_olm_standard_east` with `mageBack` moved two tiles south onto
 * `[37, 41]` (the same tile as `thumb`) for cleaner run-energy cadence, plus `[36, 41]` (one tile
 * behind Thumb for 4:1 setup drag-in), `[37, 40]` (Crystal Burst dodge) and `[37, 35]` (Flame Skip).
 */
export const EAST_TILES = {
  pinky: [37, 38] as Tile,
  burstDodge: [37, 40] as Tile,
  thumb: [37, 41] as Tile,
  behindThumb: [36, 41] as Tile,
  mageBack: [37, 41] as Tile,
  mageMid: [37, 45] as Tile,
  mageFar: [37, 50] as Tile,
  flameSkip: [37, 35] as Tile,
} as const;

const MAGE_TILE_LABELS: ReadonlyMap<string, string> = new Map([
  [tileKey(EAST_TILES.pinky), 'Pinky'],
  [tileKey(EAST_TILES.mageBack), 'Mage Back'],
  [tileKey(EAST_TILES.mageMid), 'Mage Mid'],
  [tileKey(EAST_TILES.mageFar), 'Mage Far'],
]);

const MELEE_TILE_LABELS: ReadonlyMap<string, string> = new Map([
  [tileKey(EAST_TILES.pinky), 'Pinky'],
  [tileKey(EAST_TILES.burstDodge), 'Dodge'],
  [tileKey(EAST_TILES.thumb), 'Thumb'],
  [tileKey(EAST_TILES.mageMid), 'Mage Mid'],
  [tileKey(EAST_TILES.flameSkip), 'Flame Skip'],
]);

function tileKey(tile: Tile): string {
  return `${tile[0]},${tile[1]}`;
}

/** Marker labels for a list of East-wall solo tiles (`mage` labels `[37, 41]` as Mage Back, `melee` as Thumb). */
export function eastLabels(tiles: readonly Tile[], role: OlmGear = 'melee'): readonly string[] {
  const table = role === 'mage' ? MAGE_TILE_LABELS : MELEE_TILE_LABELS;
  return tiles.map((tile) => {
    const label = table.get(tileKey(tile));
    if (label === undefined) throw new Error(`[${tile[0]}, ${tile[1]}] has no East-wall ${role} label`);
    return label;
  });
}

export function sameTile(a: readonly number[], b: readonly number[]): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

export function standsOn(sample: Sample, tile: Tile): boolean {
  return sameTile(sample.state.playerPosition, tile);
}

/** Attacking or already targeting `id` (prevents Guided from asking for an already-selected target). */
export function targetingNpc(sample: Sample, id: string): boolean {
  return sample.state.attackTarget === id;
}

export const ATTACK_MAGE_HAND: TakeInput = { kind: 'action', action: { type: 'attackTarget', targetId: MAGE_HAND } };
export const ATTACK_MELEE_HAND: TakeInput = { kind: 'action', action: { type: 'attackTarget', targetId: MELEE_HAND } };

export const PROTECT_MAGIC: TakeInput = {
  kind: 'action',
  action: { type: 'protectionPrayer', prayer: PrayerType.ProtectMagic },
};
export const AUGURY: TakeInput = { kind: 'action', action: { type: 'offensivePrayer', prayer: PrayerType.Augury } };
export const PIETY: TakeInput = { kind: 'action', action: { type: 'offensivePrayer', prayer: PrayerType.Piety } };

const HEAD_ATTACK_SEQS: ReadonlySet<number> = new Set([
  OLM_SEQS.headNormal.attackLeft,
  OLM_SEQS.headNormal.attackMiddle,
  OLM_SEQS.headNormal.attackRight,
  OLM_SEQS.headEmpowered.attackLeft,
  OLM_SEQS.headEmpowered.attackMiddle,
  OLM_SEQS.headEmpowered.attackRight,
]);

const HEAD_TURN_SEQS: ReadonlySet<number> = new Set([
  OLM_SEQS.headNormal.turnMiddleToLeft,
  OLM_SEQS.headNormal.turnLeftToMiddle,
  OLM_SEQS.headNormal.turnMiddleToRight,
  OLM_SEQS.headNormal.turnRightToMiddle,
  OLM_SEQS.headNormal.turnRightToLeft,
  OLM_SEQS.headNormal.turnLeftToRight,
  OLM_SEQS.headEmpowered.turnMiddleToLeft,
  OLM_SEQS.headEmpowered.turnLeftToMiddle,
  OLM_SEQS.headEmpowered.turnMiddleToRight,
  OLM_SEQS.headEmpowered.turnRightToMiddle,
  OLM_SEQS.headEmpowered.turnRightToLeft,
  OLM_SEQS.headEmpowered.turnLeftToRight,
]);

/** The Great Olm snapshot state on `sample`, or null on any other encounter. */
export function olmState(sample: Sample): GreatOlmSnapshot['state'] | null {
  const { encounter } = sample.state;
  return encounter.kind === GREAT_OLM_KIND ? encounter.state : null;
}

export function npcAlive(sample: Sample, id: string): boolean {
  return sample.state.npcs.some((npc) => npc.id === id && npc.alive);
}

export function rightClawAlive(sample: Sample): boolean {
  return npcAlive(sample, MAGE_HAND);
}

export function leftClawAlive(sample: Sample): boolean {
  return npcAlive(sample, MELEE_HAND);
}

export function diedOn(sample: Sample, id: string): boolean {
  return sample.events.some((event) => isCoreEvent(event, 'actor_died') && event.actorId === id);
}

/** True when Olm's head started an attack animation on this sample (auto, sphere, elemental, or nulled Flame Wall). */
export function headAttackedOn(sample: Sample): boolean {
  const state = olmState(sample);
  return state !== null && state.head.seqStartTick === sample.tick && HEAD_ATTACK_SEQS.has(state.head.seqId);
}

/** True when Olm's head started a turn animation on this sample. */
export function headTurnedOn(sample: Sample): boolean {
  const state = olmState(sample);
  return state !== null && state.head.seqStartTick === sample.tick && HEAD_TURN_SEQS.has(state.head.seqId);
}

/** True when Olm's Left Claw cast a special on this sample. */
export function clawSpecialOn(sample: Sample): boolean {
  return sample.events.some((event) => event.type === OLM_CLAW_SPECIAL_EVENT);
}

/** True when Olm cast a Flame Wall that spawned walls on this sample. */
export function flameWallCastOn(sample: Sample): boolean {
  if (!headAttackedOn(sample)) return false;
  return sample.events.some(
    (event) => isEncounterVisualEvent(event) && event.projectiles.some((proj) => proj.spotAnimId === 1347),
  );
}

/**
 * True when Olm played a blank head attack on this sample: head attack animation with no head
 * projectile and no Targeted Falling Crystals cast (a Flame Skip).
 */
export function flameWallSkippedOn(sample: Sample): boolean {
  if (!headAttackedOn(sample)) return false;
  const hasProjectile = sample.events.some((event) => isEncounterVisualEvent(event) && event.projectiles.length > 0);
  const hasTargetedCrystals = sample.events.some((event) => event.type === OLM_TARGETED_CRYSTALS_CAST_EVENT);
  return !hasProjectile && !hasTargetedCrystals;
}

/** True when a Crystal Burst hit the player on this sample. */
export function crystalBurstHitOn(sample: Sample): boolean {
  return sample.state.damageHistory.some(
    (entry) => entry.tick === sample.tick && entry.targetId === PLAYER && entry.source === 'OlmCrystalBurst',
  );
}

/** True when the player started an attack on `targetId` on this sample, optionally matching `style`. */
export function attackedPart(sample: Sample, targetId: string, style?: DamageType): boolean {
  return sample.events.some(
    (event) =>
      isCoreEvent(event, 'attack_started') &&
      event.sourceId === PLAYER &&
      event.targetId === targetId &&
      (style === undefined || event.style === style),
  );
}

/** True when Lightning bolts, a Teleport Portal, or a Flame Wall are currently active on the floor. */
export function hasDisruptiveSpecial(sample: Sample): boolean {
  const state = olmState(sample);
  return (
    state !== null &&
    (state.lightningBolts.length > 0 || state.portals.length > 0 || (state.flameWalls?.length ?? 0) > 0)
  );
}

/** True when a Crystal Burst sits on `tile` and will erupt on or before `throughTick + 1`. */
export function hasBurstEruptingOn(sample: Sample, tile: Tile, throughTick: number): boolean {
  const state = olmState(sample);
  if (state === null) return false;
  return state.crystalBursts.some(
    (burst) =>
      !burst.erupted &&
      burst.x === tile[0] &&
      burst.y === tile[1] &&
      sample.tick + burst.ticksRemaining <= throughTick + 1,
  );
}

/**
 * Gear setups derived from `EQUIPMENT_PRESETS.great_olm.max_sang_tbow` by wearing either its Mage
 * switch (Sanguinesti staff on Accurate, range 7) or its Melee switch (Dragon hunter lance +
 * Avernic defender) while moving the displaced pieces into the freed inventory slots.
 */
export type OlmGear = 'mage' | 'melee';

function loadoutFor(gear: OlmGear): {
  readonly equipment: PlayerEquipment;
  readonly inventory: Inventory;
  readonly style: number;
} {
  const preset = EQUIPMENT_PRESETS.great_olm.max_sang_tbow;
  const inventory: Inventory = preset.inventory.map((slot) => (slot === null ? null : { ...slot }));
  if (gear === 'mage') {
    const swaps: readonly [slot: keyof PlayerEquipment, invIndex: number][] = [
      ['weapon', 0], // Sanguinesti staff <-> Elder maul
      ['amulet', 1], // Occult necklace <-> Amulet of rancour
      ['legs', 2], // Ancestral robe bottom <-> Torva platelegs
      ['head', 3], // Ancestral hat <-> Torva full helm
      ['hands', 4], // Confliction gauntlets <-> Ferocious gloves
      ['body', 5], // Ancestral robe top <-> Torva platebody
      ['cape', 6], // Imbued saradomin cape <-> Infernal cape
      ['shield', 7], // Elidinis' ward (f) <-> empty (Elder maul was 2H)
    ];
    const equipment: Record<string, number | undefined> = { ...preset.equipment };
    for (const [slot, invIndex] of swaps) {
      const next = inventory[invIndex]?.id;
      const prev = equipment[slot];
      equipment[slot] = next;
      inventory[invIndex] = prev === undefined ? null : { id: prev };
    }
    return { equipment: equipment as PlayerEquipment, inventory, style: 0 };
  }
  const equipment: PlayerEquipment = {
    ...preset.equipment,
    weapon: inventory[11]?.id, // Dragon hunter lance
    shield: inventory[15]?.id, // Avernic defender
  };
  inventory[11] = preset.equipment.weapon === undefined ? null : { id: preset.equipment.weapon };
  inventory[15] = null;
  return { equipment, inventory, style: 0 };
}

/** Track cycles where Olm already attacked once so a second attack says "again". */
const headAttackedIn = new WeakSet<Sample>();

export const olmHeadAttack: Hazard = {
  name: "Olm's attack",
  observe: (sample, cycle) => {
    if (!headAttackedOn(sample)) return null;
    if (headAttackedIn.has(cycle.start)) return 'Olm attacked again.';
    headAttackedIn.add(cycle.start);
    return 'Olm got an attack in.';
  },
};

export const olmClawSpecial: Hazard = {
  name: "Olm's special",
  observe: (sample) => (clawSpecialOn(sample) ? 'Olm used a claw special.' : null),
};

export const olm = {
  trainingMenu: {
    summary: 'Learn the 3:0 mage hand loop, the 4:1 melee cycle, setting up 4:1, and Flame Skip.',
    intro:
      'Great Olm acts every four ticks on a four-step cycle: Auto, Null, Auto, Special. Stand outside where the head is facing on its tick to make it turn instead of attack.',
    topics: {
      '3:0 Mage Hand': 'Turn the head side to side to land three magic hits every twelve ticks without taking a hit.',
      '4:1 Melee Hand': 'Land four melee hits for every Olm auto, skip every special, and set up 4:1 from any cycle.',
    },
  },

  /**
   * East-wall P1 Great Olm setup with the Wiki's Max (Sanguinesti) gear switched into either Mage
   * or Lance melee. Health, prayer, and run energy are infinite so the lessons focus on head turns
   * and cycle timing rather than supplies. Both seeds are pinned.
   */
  situation(options: {
    readonly gear: OlmGear;
    readonly start: Tile;
    readonly encounterSeed: number;
    readonly combatSeed: number;
    readonly mageHandDead?: boolean;
    readonly specials?: boolean;
    readonly mageHandAlwaysHit?: boolean;
    readonly element?: OlmElement;
    readonly prefix?: readonly TickInput[];
    readonly throughTick?: number;
  }): Situation {
    const preset = EQUIPMENT_PRESETS.great_olm.max_sang_tbow;
    const { equipment, inventory, style } = loadoutFor(options.gear);
    const mechanics: Partial<MechanicsConfig> = {
      ...buildGreatOlmControls().defaultMechanicsConfig,
      [OLM_START_PHASE_KEY]: '1',
      [OLM_SIDE_KEY]: 'east',
      [OLM_ELEMENT_KEY]: options.element ?? 'crystal',
      olmMageHandDead: options.mageHandDead === true,
      olmAttacks: true,
      olmSpecials: options.specials !== false,
      ...(options.mageHandAlwaysHit === true ? { olmMageHandAlwaysHit: true } : {}),
      infiniteHealth: true,
      infinitePrayer: true,
      infiniteStamina: true,
    };
    const baseline: Baseline = {
      mechanics,
      seeds: { encounterSeed: options.encounterSeed },
      combatSeed: options.combatSeed,
      start: [options.start[0], options.start[1]],
      stats: createDefaultStats(),
      inventory,
      equipment,
      supplies: cloneCombatSupplies(preset.supplies ?? createEmptyCombatSupplies()),
      attackStylePerCategory: { [getWeaponCategoryKey(equipment.weapon)]: style },
      prepot: false,
      openingCommands: [],
      // Mage lessons rely on Sanguinesti staff range (7 on Accurate) and hit/splash rolls from item stats.
      ...(options.gear === 'mage' ? { reliesOnItemStats: true as const } : {}),
    };
    return {
      encounter: GREAT_OLM_KIND,
      trainingMenu: olm.trainingMenu,
      baseline,
      prefix: options.prefix ?? [],
      throughTick: options.throughTick ?? 0,
    };
  },

  rightClawDied(): Signal {
    return { name: "the mage hand's death", matches: (sample) => diedOn(sample, MAGE_HAND) };
  },

  leftClawDied(): Signal {
    return { name: "the melee hand's death", matches: (sample) => diedOn(sample, MELEE_HAND) };
  },
};
