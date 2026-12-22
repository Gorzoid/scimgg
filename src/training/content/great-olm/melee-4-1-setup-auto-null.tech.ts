import { tech } from '../../tech';
import { eastLabels } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_SETUP_GUIDANCE,
  MELEE_SETUP_PLAIN_PLACES,
  meleeSetupGoal,
  meleeSetupStart,
  SETUP_AUTO_NULL_EXAMPLE,
  SETUP_AUTO_NULL_SITUATION,
  SETUP_OPEN_TICKS,
} from './meleeFourOne';

/**
 * Setting up 4:1 Melee Hand when Olm's first two actions on Thumb are Auto then Null: you are
 * already synced, so leave for Mage Mid right after Null, drag back, and run to Pinky to lock 4:1.
 */
export default tech({
  id: 'olm-melee-4-1-setup-auto-null',
  title: 'Set up 4:1: Auto then Null',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'When Olm opens Auto then Null on Thumb, leave for Mage Mid right after Null to lock 4:1.',
  buildsOn: 'olm-melee-4-1-cycle',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: SETUP_AUTO_NULL_SITUATION,
  places: MELEE_SETUP_PLAIN_PLACES,
  placeLabels: eastLabels(MELEE_SETUP_PLAIN_PLACES, 'melee'),
  guidance: MELEE_SETUP_GUIDANCE,
  sections: [
    {
      id: 'setup',
      name: 'Auto then Null',
      start: meleeSetupStart(SETUP_OPEN_TICKS.autoNull),
      example: SETUP_AUTO_NULL_EXAMPLE,
      summary: 'Hit one tick after Auto 1, stay for Null, then run to Mage Mid, drag back, and run to Pinky.',
      goal: meleeSetupGoal({ within: 12, hasCrystalBurst: false }),
    },
  ],
});
