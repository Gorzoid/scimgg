import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_SETUP_GUIDANCE,
  MELEE_SETUP_PLACES,
  meleeSetupGoal,
  meleeSetupStart,
  SETUP_AUTO_SPECIAL_EXAMPLE,
  SETUP_AUTO_SPECIAL_SITUATION,
  SETUP_OPEN_TICKS,
} from './meleeFourOne';

/**
 * Setting up 4:1 Melee Hand when Olm opens Auto then Special (the trickiest entry, taught last):
 * click the melee hand after Auto to step onto Thumb, then use the same Mage Mid skip after Hit 2
 * to dodge Crystal Burst and skip Auto 1 and Null, followed by two 3:1 cycles to lock into 4:1.
 */
export default tech({
  id: 'olm-melee-4-1-setup-auto-special',
  title: 'Set up 4:1: Auto then Special',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'After Auto then Special, run Mage Mid as usual, then do two 3:1s to lock 4:1.',
  buildsOn: 'olm-melee-4-1-setup-special-auto',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: SETUP_AUTO_SPECIAL_SITUATION,
  places: MELEE_SETUP_PLACES,
  placeLabels: eastLabels(MELEE_SETUP_PLACES, 'melee'),
  guidance: MELEE_SETUP_GUIDANCE,
  sections: [
    {
      id: 'setup',
      name: 'Auto then Special',
      start: meleeSetupStart(SETUP_OPEN_TICKS.autoSpecial),
      example: SETUP_AUTO_SPECIAL_EXAMPLE,
      summary:
        'Click after Auto. On Special, run Mage Mid right after Hit 2 to dodge the crystal, then do two 3:1s to lock 4:1.',
      goal: meleeSetupGoal({ within: 36, hasCrystalBurst: true }),
    },
  ],
});
