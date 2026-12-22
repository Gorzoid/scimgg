import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MAGE_3_0_EVIDENCE } from './evidence';
import {
  MAGE_SPLASH_EXAMPLE,
  MAGE_SPLASH_GOAL,
  MAGE_SPLASH_PLACES,
  mageComparability,
  mageGuidance,
  mageLoopStart,
  mageSituation,
} from './mageThreeZero';
import { MAGE_SPLASH_SEEDS } from './seeds';

/**
 * Recovering when Hit #1 of 3:0 Mage Hand splashes: Olm turns RIGHT to MIDDLE instead of LEFT on
 * Mage Mid, so you run north to Mage Far to pull the head LEFT before resuming on Mage Back.
 */
export default tech({
  id: 'olm-mage-3-0-splash',
  title: 'Recover from a 3:0 splash',
  goalVersion: 1,
  purpose: 'method',
  topic: '3:0 Mage Hand',
  about: 'When Hit 1 splashes and Olm turns middle, run north to Mage Far before heading back.',
  buildsOn: 'olm-mage-3-0-loop',
  evidence: [...MAGE_3_0_EVIDENCE],
  situation: mageSituation(MAGE_SPLASH_SEEDS),
  places: MAGE_SPLASH_PLACES,
  placeLabels: eastLabels(MAGE_SPLASH_PLACES, 'mage'),
  comparability: mageComparability('splash'),
  guidance: mageGuidance('splash', 'splash'),
  sections: [
    {
      id: 'splash',
      name: 'Splash recovery',
      start: mageLoopStart({ within: 5 }),
      example: MAGE_SPLASH_EXAMPLE,
      summary:
        'When Hit 1 splashes, Olm turns middle on Mage Mid. Run north to Mage Far to pull Olm left, then run to Mage Back and Pinky.',
      goal: MAGE_SPLASH_GOAL,
    },
  ],
});
