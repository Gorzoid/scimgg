import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_SETUP_GUIDANCE,
  MELEE_SETUP_PLAIN_PLACES,
  meleeSetupGoal,
  meleeSetupStart,
  SETUP_AUTO_AUTO_EXAMPLE,
  SETUP_AUTO_AUTO_SITUATION,
  SETUP_OPEN_TICKS,
} from './meleeFourOne';

/**
 * Setting up 4:1 Melee Hand when Olm's first two actions on Thumb are Auto then Auto: turn Olm on
 * Mage Mid to skip the special, drag back, run to Pinky, then do a 3:1 (one hit on Thumb) to lock.
 */
export default tech({
  id: 'olm-melee-4-1-setup-auto-auto',
  title: 'Set up 4:1: Auto then Auto',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'When Olm opens with two autos on Thumb, skip the special and do a 3:1 to lock 4:1.',
  buildsOn: 'olm-melee-4-1-setup-auto-null',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: SETUP_AUTO_AUTO_SITUATION,
  places: MELEE_SETUP_PLAIN_PLACES,
  placeLabels: eastLabels(MELEE_SETUP_PLAIN_PLACES, 'melee'),
  guidance: MELEE_SETUP_GUIDANCE,
  sections: [
    {
      id: 'setup',
      name: 'Auto then Auto',
      start: meleeSetupStart(SETUP_OPEN_TICKS.autoAuto),
      example: SETUP_AUTO_AUTO_EXAMPLE,
      summary:
        'After two autos, run to Mage Mid and Pinky to skip the special, then take one hit on Thumb (3:1) to lock 4:1.',
      goal: meleeSetupGoal({ within: 24, hasCrystalBurst: false }),
    },
  ],
});
