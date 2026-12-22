import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_SETUP_GUIDANCE,
  MELEE_SETUP_SPECIAL_PLACES,
  meleeSetupGoal,
  meleeSetupStart,
  SETUP_OPEN_TICKS,
  SETUP_SPECIAL_AUTO_EXAMPLE,
  SETUP_SPECIAL_AUTO_SITUATION,
} from './meleeFourOne';

/**
 * Setting up 4:1 Melee Hand when Olm's first two actions on Thumb are Special then Auto: dodge
 * Crystal Burst, return to Thumb for Null, then run to Mage Mid, drag back, and run to Pinky.
 */
export default tech({
  id: 'olm-melee-4-1-setup-special-auto',
  title: 'Set up 4:1: Special then Auto',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'When Olm opens Special then Auto on Thumb, dodge the crystal burst and leave after Null.',
  buildsOn: 'olm-melee-4-1-setup-auto-special',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: SETUP_SPECIAL_AUTO_SITUATION,
  places: MELEE_SETUP_SPECIAL_PLACES,
  placeLabels: eastLabels(MELEE_SETUP_SPECIAL_PLACES, 'melee'),
  guidance: MELEE_SETUP_GUIDANCE,
  sections: [
    {
      id: 'setup',
      name: 'Special then Auto',
      start: meleeSetupStart(SETUP_OPEN_TICKS.specialAuto),
      example: SETUP_SPECIAL_AUTO_EXAMPLE,
      summary:
        'Step off the crystal burst, return to Thumb for Null, then run to Mage Mid, drag back, and run to Pinky.',
      goal: meleeSetupGoal({ within: 16, hasCrystalBurst: true }),
    },
  ],
});
