import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_SETUP_GOAL,
  MELEE_SETUP_GUIDANCE,
  MELEE_SETUP_PLACES,
  MELEE_SETUP_START,
  MELEE_SETUP_VARIATIONS,
  SETUP_AUTO_NULL_EXAMPLE,
  SETUP_AUTO_NULL_SITUATION,
} from './meleeFourOne';

/**
 * Entering 4:1 Melee Hand from all four real cycle offsets on Thumb:
 * - Auto then Null: already synced, leave for Mage Mid right after Null.
 * - Auto then Auto: finish the turn to skip the special, then do one 3:1 (one hit on Thumb).
 * - Auto then Special: dodge the crystal, stay melee through Auto 1 and Null, then leave.
 * - Special then Auto: dodge the crystal, stay melee through Null, then leave.
 */
export default tech({
  id: 'olm-melee-4-1-setup',
  title: 'Set up 4:1 from any cycle',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'Read two Olm actions on Thumb and adjust so you lock cleanly into 4:1.',
  buildsOn: 'olm-melee-4-1-cycle',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: SETUP_AUTO_NULL_SITUATION,
  places: MELEE_SETUP_PLACES,
  placeLabels: eastLabels(MELEE_SETUP_PLACES),
  guidance: MELEE_SETUP_GUIDANCE,
  sections: [
    {
      id: 'setup',
      name: 'Setup',
      start: MELEE_SETUP_START,
      example: SETUP_AUTO_NULL_EXAMPLE,
      summary:
        'Hit one tick after Olm on Thumb and read two actions: leave after Null, or skip the special and do a 3:1 after two autos.',
      goal: MELEE_SETUP_GOAL,
    },
  ],
  variations: MELEE_SETUP_VARIATIONS,
});
