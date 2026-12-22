import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_SETUP_GUIDANCE,
  MELEE_SETUP_SPECIAL_PLACES,
  meleeSetupGoal,
  meleeSetupStart,
  SETUP_AUTO_SPECIAL_EXAMPLE,
  SETUP_AUTO_SPECIAL_SITUATION,
  SETUP_OPEN_TICKS,
} from './meleeFourOne';

/**
 * Setting up 4:1 Melee Hand when Olm's first two actions on Thumb are Auto then Special: step off
 * Crystal Burst while staying in melee range through Auto 1 and Null, then run Mage Mid and Pinky.
 */
export default tech({
  id: 'olm-melee-4-1-setup-auto-special',
  title: 'Set up 4:1: Auto then Special',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'When Olm opens Auto then Special on Thumb, dodge the crystal burst and leave after Null.',
  buildsOn: 'olm-melee-4-1-setup-auto-auto',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: SETUP_AUTO_SPECIAL_SITUATION,
  places: MELEE_SETUP_SPECIAL_PLACES,
  placeLabels: eastLabels(MELEE_SETUP_SPECIAL_PLACES, 'melee'),
  guidance: MELEE_SETUP_GUIDANCE,
  sections: [
    {
      id: 'setup',
      name: 'Auto then Special',
      start: meleeSetupStart(SETUP_OPEN_TICKS.autoSpecial),
      example: SETUP_AUTO_SPECIAL_EXAMPLE,
      summary:
        'Step off the crystal burst, return to Thumb through Auto 1 and Null, then run to Mage Mid, drag back, and run to Pinky.',
      goal: meleeSetupGoal({ within: 20, hasCrystalBurst: true }),
    },
  ],
});
