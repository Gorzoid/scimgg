import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_SETUP_GUIDANCE,
  MELEE_SETUP_PLACES,
  meleeSetupGoal,
  meleeSetupStart,
  SETUP_AUTO_AUTO_EXAMPLE,
  SETUP_AUTO_AUTO_SITUATION,
  SETUP_OPEN_TICKS,
} from './meleeFourOne';

/**
 * Setting up 4:1 Melee Hand when Olm opens Auto then Auto: click the melee hand right after Auto to
 * step onto Thumb, immediately run Mage Mid after the second Auto to skip the special, then do one 3:1.
 */
export default tech({
  id: 'olm-melee-4-1-setup-auto-auto',
  title: 'Set up 4:1: Auto then Auto',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'Wait for Auto, click the melee hand, read a second Auto, then skip and do one 3:1.',
  buildsOn: 'olm-melee-4-1-setup-auto-null',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: SETUP_AUTO_AUTO_SITUATION,
  places: MELEE_SETUP_PLACES,
  placeLabels: eastLabels(MELEE_SETUP_PLACES, 'melee'),
  guidance: MELEE_SETUP_GUIDANCE,
  sections: [
    {
      id: 'setup',
      name: 'Auto then Auto',
      start: meleeSetupStart(SETUP_OPEN_TICKS.autoAuto),
      example: SETUP_AUTO_AUTO_EXAMPLE,
      summary:
        'Click the melee hand right after Olm attacks. After a second Auto, run Mage Mid to skip the special, then do one 3:1.',
      goal: meleeSetupGoal({ within: 24, hasCrystalBurst: false }),
    },
  ],
});
