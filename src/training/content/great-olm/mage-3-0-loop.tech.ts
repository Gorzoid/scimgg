import { tech } from '../../tech';
import { eastLabels, olm } from './binding';
import { MAGE_3_0_EVIDENCE } from './evidence';
import {
  MAGE_LOOP_EXAMPLE,
  MAGE_LOOP_GOAL,
  MAGE_LOOP_PLACES,
  MAGE_LOOP_TICKS,
  MAGE_RHYTHM_TIP,
  mageComparability,
  mageGuidance,
  mageLoopStart,
  mageSituation,
} from './mageThreeZero';
import { MAGE_LOOP_SEEDS } from './seeds';

/**
 * The East-wall 3:0 Mage Hand loop with Sanguinesti staff on Accurate (range 7): three casts on a
 * four-tick cadence across Pinky (drag), Mage Mid, and Mage Back while turning Olm on every beat.
 */
export default tech({
  id: 'olm-mage-3-0-loop',
  title: 'Run the 3:0 mage hand loop',
  goalVersion: 1,
  purpose: 'method',
  topic: '3:0 Mage Hand',
  about: 'Turn Olm side to side every four ticks for three magic hits per loop with zero damage.',
  evidence: [...MAGE_3_0_EVIDENCE],
  situation: mageSituation(MAGE_LOOP_SEEDS, { mageHandAlwaysHit: true }),
  places: MAGE_LOOP_PLACES,
  placeLabels: eastLabels(MAGE_LOOP_PLACES, 'mage'),
  tips: [MAGE_RHYTHM_TIP],
  comparability: mageComparability('loop'),
  guidance: mageGuidance('loop', 'loop'),
  sections: [
    {
      id: 'loop',
      name: 'Loop',
      count: 2,
      endsWhen: {
        signal: olm.rightClawDied(),
        ending: 'The mage hand is down.',
      },
      start: mageLoopStart({ every: MAGE_LOOP_TICKS, within: MAGE_LOOP_TICKS }),
      example: MAGE_LOOP_EXAMPLE,
      summary:
        'Cast from Pinky to drag inward, run to Mage Mid for Hit 2, run to Mage Back for Hit 3, and return to Pinky.',
      goal: MAGE_LOOP_GOAL,
    },
  ],
});
