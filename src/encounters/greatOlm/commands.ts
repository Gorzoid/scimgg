import type { DebugActionInfo } from '../../core/encounters/types';
import type { OlmMeleeEntryScenario, OlmPhase, PrayerSphereType } from './constants';

export type GreatOlmEncounterCommand =
  | { readonly encounter: 'great_olm'; readonly type: 'trigger-crystal-burst' }
  | { readonly encounter: 'great_olm'; readonly type: 'trigger-lightning' }
  | { readonly encounter: 'great_olm'; readonly type: 'trigger-portal' }
  | { readonly encounter: 'great_olm'; readonly type: 'trigger-prayer-sphere'; readonly sphere: PrayerSphereType }
  | { readonly encounter: 'great_olm'; readonly type: 'trigger-acid-drip' }
  | { readonly encounter: 'great_olm'; readonly type: 'trigger-flame-wall' }
  | { readonly encounter: 'great_olm'; readonly type: 'trigger-crystal-bomb' }
  | { readonly encounter: 'great_olm'; readonly type: 'trigger-life-siphon' }
  | { readonly encounter: 'great_olm'; readonly type: 'jump-phase'; readonly phase: OlmPhase }
  | { readonly encounter: 'great_olm'; readonly type: 'setup-mage-3-0-drill'; readonly demoMode?: boolean }
  | {
      readonly encounter: 'great_olm';
      readonly type: 'setup-melee-4-1-drill';
      readonly scenario: OlmMeleeEntryScenario;
      readonly autoAdvanceRandom?: boolean;
    }
  | { readonly encounter: 'great_olm'; readonly type: 'setup-flame-skip-drill' };

export const OLM_SETUP_MAGE_3_0_COMMAND = {
  encounter: 'great_olm',
  type: 'setup-mage-3-0-drill',
} as const satisfies GreatOlmEncounterCommand;

export const OLM_SETUP_MAGE_3_0_DEMO_COMMAND = {
  encounter: 'great_olm',
  type: 'setup-mage-3-0-drill',
  demoMode: true,
} as const satisfies GreatOlmEncounterCommand;

export const OLM_SETUP_MELEE_4_1_SYNCED_COMMAND = {
  encounter: 'great_olm',
  type: 'setup-melee-4-1-drill',
  scenario: 'synced',
} as const satisfies GreatOlmEncounterCommand;

export const OLM_SETUP_MELEE_4_1_AUTO_NULL_COMMAND = {
  encounter: 'great_olm',
  type: 'setup-melee-4-1-drill',
  scenario: 'auto-null',
} as const satisfies GreatOlmEncounterCommand;

export const OLM_SETUP_MELEE_4_1_AUTO_AUTO_COMMAND = {
  encounter: 'great_olm',
  type: 'setup-melee-4-1-drill',
  scenario: 'auto-auto',
} as const satisfies GreatOlmEncounterCommand;

export const OLM_SETUP_MELEE_4_1_AUTO_SPECIAL_COMMAND = {
  encounter: 'great_olm',
  type: 'setup-melee-4-1-drill',
  scenario: 'auto-special',
} as const satisfies GreatOlmEncounterCommand;

export const OLM_SETUP_MELEE_4_1_SPECIAL_AUTO_COMMAND = {
  encounter: 'great_olm',
  type: 'setup-melee-4-1-drill',
  scenario: 'special-auto',
} as const satisfies GreatOlmEncounterCommand;

export const OLM_SETUP_MELEE_4_1_RANDOM_ENTRY_COMMAND = {
  encounter: 'great_olm',
  type: 'setup-melee-4-1-drill',
  scenario: 'random',
  autoAdvanceRandom: true,
} as const satisfies GreatOlmEncounterCommand;

export const OLM_SETUP_FLAME_SKIP_COMMAND = {
  encounter: 'great_olm',
  type: 'setup-flame-skip-drill',
} as const satisfies GreatOlmEncounterCommand;

export const GREAT_OLM_DEBUG_ACTIONS: readonly DebugActionInfo[] = [
  { command: { encounter: 'great_olm', type: 'trigger-crystal-burst' }, label: 'Crystal Burst' },
  { command: { encounter: 'great_olm', type: 'trigger-lightning' }, label: 'Lightning' },
  { command: { encounter: 'great_olm', type: 'trigger-portal' }, label: 'Teleport Portal' },
  { command: { encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'magic' }, label: 'Magic Sphere' },
  { command: { encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'range' }, label: 'Ranged Sphere' },
  { command: { encounter: 'great_olm', type: 'trigger-prayer-sphere', sphere: 'melee' }, label: 'Melee Sphere' },
  { command: { encounter: 'great_olm', type: 'trigger-acid-drip' }, label: 'Acid Drip' },
  { command: { encounter: 'great_olm', type: 'trigger-flame-wall' }, label: 'Flame Wall' },
  { command: { encounter: 'great_olm', type: 'trigger-crystal-bomb' }, label: 'Crystal Bomb' },
  { command: { encounter: 'great_olm', type: 'trigger-life-siphon' }, label: 'Life Siphon' },
  { command: { encounter: 'great_olm', type: 'jump-phase', phase: 3 }, label: 'Jump to Phase 3' },
  { command: { encounter: 'great_olm', type: 'jump-phase', phase: 'head' }, label: 'Jump to Head Phase' },
];
