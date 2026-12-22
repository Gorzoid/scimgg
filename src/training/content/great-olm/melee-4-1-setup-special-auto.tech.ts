import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_SETUP_GUIDANCE,
  MELEE_SETUP_PLACES,
  meleeSetupGoal,
  meleeSetupStart,
  SETUP_OPEN_TICKS,
  SETUP_SPECIAL_AUTO_EXAMPLE,
  SETUP_SPECIAL_AUTO_SITUATION,
} from './meleeFourOne';

/**
 * Setting up 4:1 Melee Hand when Olm opens Special then Auto: starting one tile behind Thumb means
 * clicking the melee hand right after the special steps forward onto Thumb, dodging Crystal Burst
 * automatically; let three hits land on Thumb, then run Mage Mid, drag back, and run Pinky.
 */
export default tech({
  id: 'olm-melee-4-1-setup-special-auto',
  title: 'Set up 4:1: Special then Auto',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'Wait for Special, click the melee hand to dodge in, land three hits, then run Mage Mid.',
  buildsOn: 'olm-melee-4-1-setup-auto-auto',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: SETUP_SPECIAL_AUTO_SITUATION,
  places: MELEE_SETUP_PLACES,
  placeLabels: eastLabels(MELEE_SETUP_PLACES, 'melee'),
  guidance: MELEE_SETUP_GUIDANCE,
  sections: [
    {
      id: 'setup',
      name: 'Special then Auto',
      start: meleeSetupStart(SETUP_OPEN_TICKS.specialAuto),
      example: SETUP_SPECIAL_AUTO_EXAMPLE,
      summary:
        'Click the melee hand right after the special to step off the crystal, land three hits on Thumb, then run Mage Mid.',
      goal: meleeSetupGoal({ within: 16, hasCrystalBurst: true }),
    },
  ],
});
