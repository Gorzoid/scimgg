import type { EncounterCommand } from '../core/encounters/commands';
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
} from '../encounters/greatOlm/commands';
import {
  YAMA_SET_OPENING_MAGIC_COMMAND,
  YAMA_SET_OPENING_RANGE_COMMAND,
  YAMA_SPAWN_FIREBALL_COMMAND,
  YAMA_SPAWN_VOID_FLARE_COMMAND,
} from '../encounters/yamaP3/commands';
import { ZULRAH_TANZANITE_MAGIC_THEN_RANGE_COMMAND } from '../encounters/zulrah/commands';

export type TutorialEncounterCommandId =
  | 'yama-opening-magic'
  | 'yama-opening-range'
  | 'yama-spawn-fireball'
  | 'yama-spawn-void-flare'
  | 'zulrah-tanzanite-magic-then-range'
  | 'olm-setup-mage-3-0'
  | 'olm-setup-mage-3-0-demo'
  | 'olm-setup-melee-4-1-synced'
  | 'olm-setup-melee-4-1-auto-null'
  | 'olm-setup-melee-4-1-auto-auto'
  | 'olm-setup-melee-4-1-auto-special'
  | 'olm-setup-melee-4-1-special-auto'
  | 'olm-setup-melee-4-1-random-entry'
  | 'olm-setup-flame-skip';

export function resolveTutorialEncounterCommand(commandId: TutorialEncounterCommandId): EncounterCommand {
  switch (commandId) {
    case 'yama-opening-magic':
      return YAMA_SET_OPENING_MAGIC_COMMAND;
    case 'yama-opening-range':
      return YAMA_SET_OPENING_RANGE_COMMAND;
    case 'yama-spawn-fireball':
      return YAMA_SPAWN_FIREBALL_COMMAND;
    case 'yama-spawn-void-flare':
      return YAMA_SPAWN_VOID_FLARE_COMMAND;
    case 'zulrah-tanzanite-magic-then-range':
      return ZULRAH_TANZANITE_MAGIC_THEN_RANGE_COMMAND;
    case 'olm-setup-mage-3-0':
      return OLM_SETUP_MAGE_3_0_COMMAND;
    case 'olm-setup-mage-3-0-demo':
      return OLM_SETUP_MAGE_3_0_DEMO_COMMAND;
    case 'olm-setup-melee-4-1-synced':
      return OLM_SETUP_MELEE_4_1_SYNCED_COMMAND;
    case 'olm-setup-melee-4-1-auto-null':
      return OLM_SETUP_MELEE_4_1_AUTO_NULL_COMMAND;
    case 'olm-setup-melee-4-1-auto-auto':
      return OLM_SETUP_MELEE_4_1_AUTO_AUTO_COMMAND;
    case 'olm-setup-melee-4-1-auto-special':
      return OLM_SETUP_MELEE_4_1_AUTO_SPECIAL_COMMAND;
    case 'olm-setup-melee-4-1-special-auto':
      return OLM_SETUP_MELEE_4_1_SPECIAL_AUTO_COMMAND;
    case 'olm-setup-melee-4-1-random-entry':
      return OLM_SETUP_MELEE_4_1_RANDOM_ENTRY_COMMAND;
    case 'olm-setup-flame-skip':
      return OLM_SETUP_FLAME_SKIP_COMMAND;
    default: {
      const exhaustive: never = commandId;
      return exhaustive;
    }
  }
}

export class TutorialEncounterCommandSetupError extends Error {
  readonly name = 'TutorialEncounterCommandSetupError';

  constructor(readonly commandId: TutorialEncounterCommandId) {
    super(commandId);
  }
}
