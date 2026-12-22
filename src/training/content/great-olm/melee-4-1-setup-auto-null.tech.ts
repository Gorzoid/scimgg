import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_SETUP_GUIDANCE,
  MELEE_SETUP_PLACES,
  meleeSetupGoal,
  meleeSetupStart,
  SETUP_AUTO_NULL_EXAMPLE,
  SETUP_AUTO_NULL_SITUATION,
  SETUP_OPEN_TICKS,
} from './meleeFourOne';

/**
 * Setting up 4:1 Melee Hand when Olm opens Auto then Null: start one tile behind Thumb, click the
 * melee hand right after Auto to step onto Thumb, wait for Null, then run Mage Mid to lock 4:1.
 */
export default tech({
  id: 'olm-melee-4-1-setup-auto-null',
  title: 'Set up 4:1: Auto then Null',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'Wait for Auto, click the melee hand, read Null, then run Mage Mid to lock 4:1.',
  buildsOn: 'olm-melee-4-1-cycle',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: SETUP_AUTO_NULL_SITUATION,
  places: MELEE_SETUP_PLACES,
  placeLabels: eastLabels(MELEE_SETUP_PLACES, 'melee'),
  guidance: MELEE_SETUP_GUIDANCE,
  sections: [
    {
      id: 'setup',
      name: 'Auto then Null',
      start: meleeSetupStart(SETUP_OPEN_TICKS.autoNull),
      example: SETUP_AUTO_NULL_EXAMPLE,
      summary:
        'Click the melee hand right after Olm attacks to step onto Thumb. After Null, run Mage Mid, drag back, and run Pinky.',
      goal: meleeSetupGoal({ within: 12, hasCrystalBurst: false }),
    },
  ],
});
