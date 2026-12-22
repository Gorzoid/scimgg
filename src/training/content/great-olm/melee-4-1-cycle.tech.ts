import { tech } from '../../tech';
import { eastLabels, olm } from './binding';
import { MELEE_4_1_EVIDENCE } from './evidence';
import {
  MELEE_CYCLE_EXAMPLE,
  MELEE_CYCLE_GOAL,
  MELEE_CYCLE_GUIDANCE,
  MELEE_CYCLE_OPEN_TICK,
  MELEE_CYCLE_PLACES,
  MELEE_CYCLE_SITUATION,
  MELEE_CYCLE_TICKS,
  meleeCycleComparability,
  meleeCycleStart,
} from './meleeFourOne';

/**
 * The East-wall 16-tick 4:1 Melee Hand cycle (Dragon hunter lance, Mage Hand dead): four melee
 * hits per cycle, tanking only Auto 1, turning Olm on Mage Mid to skip Auto 2, and turning Olm on
 * Pinky to skip the claw special.
 */
export default tech({
  id: 'olm-melee-4-1-cycle',
  title: 'Run the 4:1 melee cycle',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'Land four melee hits per cycle, tank only Auto 1, and skip Auto 2 and the special beat.',
  evidence: [...MELEE_4_1_EVIDENCE],
  situation: MELEE_CYCLE_SITUATION,
  places: MELEE_CYCLE_PLACES,
  placeLabels: eastLabels(MELEE_CYCLE_PLACES, 'melee'),
  comparability: meleeCycleComparability(MELEE_CYCLE_OPEN_TICK),
  guidance: MELEE_CYCLE_GUIDANCE,
  sections: [
    {
      id: 'cycle',
      name: 'Cycle',
      count: 2,
      endsWhen: {
        signal: olm.leftClawDied(),
        ending: 'The melee hand is down.',
      },
      start: meleeCycleStart(MELEE_CYCLE_OPEN_TICK, { every: MELEE_CYCLE_TICKS, within: MELEE_CYCLE_TICKS }),
      example: MELEE_CYCLE_EXAMPLE,
      summary:
        'Hit from Pinky, run to Thumb for Auto 1 and Null, run to Mage Mid after Hit 2, drag back for Hit 3, and run to Pinky.',
      goal: MELEE_CYCLE_GOAL,
    },
  ],
});
