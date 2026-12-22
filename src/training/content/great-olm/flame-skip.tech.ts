import { tech } from '../../tech';
import { eastLabels } from './binding';
import { FLAME_SKIP_EVIDENCE } from './evidence';
import {
  FLAME_SKIP_EXAMPLE,
  FLAME_SKIP_GOAL,
  FLAME_SKIP_GUIDANCE,
  FLAME_SKIP_OPEN_TICK,
  FLAME_SKIP_PLACES,
  FLAME_SKIP_SITUATION,
  meleeCycleComparability,
  meleeCycleStart,
} from './meleeFourOne';

/**
 * Skipping Flame Wall in 4:1 Melee Hand: in Flame phase, step from Pinky onto row 35 (`[37, 35]`)
 * before Auto 1 so Flame Wall fails silently with no walls or projectiles, then click the melee
 * hand on Auto 1 to drag back into melee range with zero lost ticks.
 */
export default tech({
  id: 'olm-flame-skip',
  title: 'Skip Flame Wall in 4:1',
  goalVersion: 1,
  purpose: 'method',
  topic: '4:1 Melee Hand',
  about: 'Step onto row 35 before Auto 1 so Flame Wall fails, then drag back in without losing a tick.',
  buildsOn: 'olm-melee-4-1-setup-auto-special',
  evidence: [...FLAME_SKIP_EVIDENCE],
  situation: FLAME_SKIP_SITUATION,
  places: FLAME_SKIP_PLACES,
  placeLabels: eastLabels(FLAME_SKIP_PLACES, 'melee'),
  comparability: meleeCycleComparability(FLAME_SKIP_OPEN_TICK),
  guidance: FLAME_SKIP_GUIDANCE,
  sections: [
    {
      id: 'flame-skip',
      name: 'Flame Skip',
      start: meleeCycleStart(FLAME_SKIP_OPEN_TICK, { within: 5 }),
      example: FLAME_SKIP_EXAMPLE,
      summary:
        'Hit from Pinky, run south to row 35 so Flame Wall fails on Auto 1, click the melee hand to drag back in, and finish the 4:1 cycle.',
      goal: FLAME_SKIP_GOAL,
    },
  ],
});
