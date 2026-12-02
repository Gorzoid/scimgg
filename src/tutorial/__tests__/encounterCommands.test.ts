import { describe, expect, it } from 'vitest';
import {
  OLM_SETUP_FLAME_SKIP_COMMAND,
  OLM_SETUP_MAGE_3_0_COMMAND,
  OLM_SETUP_MAGE_3_0_DEMO_COMMAND,
  OLM_SETUP_MELEE_4_1_AUTO_AUTO_COMMAND,
  OLM_SETUP_MELEE_4_1_AUTO_NULL_COMMAND,
  OLM_SETUP_MELEE_4_1_AUTO_SPECIAL_COMMAND,
  OLM_SETUP_MELEE_4_1_RANDOM_ENTRY_COMMAND,
  OLM_SETUP_MELEE_4_1_SPECIAL_AUTO_COMMAND,
  OLM_SETUP_MELEE_4_1_SYNCED_COMMAND,
} from '../../encounters/greatOlm/commands';
import {
  YAMA_SET_OPENING_MAGIC_COMMAND,
  YAMA_SET_OPENING_RANGE_COMMAND,
  YAMA_SPAWN_FIREBALL_COMMAND,
  YAMA_SPAWN_VOID_FLARE_COMMAND,
} from '../../encounters/yamaP3/commands';
import { ZULRAH_TANZANITE_MAGIC_THEN_RANGE_COMMAND } from '../../encounters/zulrah/commands';
import { resolveTutorialEncounterCommand, type TutorialEncounterCommandId } from '../encounterCommands';

describe('resolveTutorialEncounterCommand', () => {
  it.each([
    ['yama-opening-magic', YAMA_SET_OPENING_MAGIC_COMMAND],
    ['yama-opening-range', YAMA_SET_OPENING_RANGE_COMMAND],
    ['yama-spawn-fireball', YAMA_SPAWN_FIREBALL_COMMAND],
    ['yama-spawn-void-flare', YAMA_SPAWN_VOID_FLARE_COMMAND],
    ['zulrah-tanzanite-magic-then-range', ZULRAH_TANZANITE_MAGIC_THEN_RANGE_COMMAND],
    ['olm-setup-mage-3-0', OLM_SETUP_MAGE_3_0_COMMAND],
    ['olm-setup-mage-3-0-demo', OLM_SETUP_MAGE_3_0_DEMO_COMMAND],
    ['olm-setup-melee-4-1-synced', OLM_SETUP_MELEE_4_1_SYNCED_COMMAND],
    ['olm-setup-melee-4-1-auto-null', OLM_SETUP_MELEE_4_1_AUTO_NULL_COMMAND],
    ['olm-setup-melee-4-1-auto-auto', OLM_SETUP_MELEE_4_1_AUTO_AUTO_COMMAND],
    ['olm-setup-melee-4-1-auto-special', OLM_SETUP_MELEE_4_1_AUTO_SPECIAL_COMMAND],
    ['olm-setup-melee-4-1-special-auto', OLM_SETUP_MELEE_4_1_SPECIAL_AUTO_COMMAND],
    ['olm-setup-melee-4-1-random-entry', OLM_SETUP_MELEE_4_1_RANDOM_ENTRY_COMMAND],
    ['olm-setup-flame-skip', OLM_SETUP_FLAME_SKIP_COMMAND],
  ] as const satisfies readonly (readonly [
    TutorialEncounterCommandId,
    object,
  ])[])('resolves %s to its typed command DTO', (commandId, expected) => {
    expect(resolveTutorialEncounterCommand(commandId)).toEqual(expected);
  });
});
