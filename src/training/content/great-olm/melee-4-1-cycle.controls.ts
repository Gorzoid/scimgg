import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, TakeInput } from '../../model';
import { walkTo } from '../../tech';
import { EAST_TILES } from './binding';
import meleeCycle from './melee-4-1-cycle.tech';

const own = exampleTake(meleeCycle).cycle;

function changed(inputs: readonly OffsetInput[], offset: number, next: TakeInput | null): OffsetInput[] {
  return inputs.flatMap((entry) => {
    if (entry.beforeOffset !== offset) return [entry];
    return next === null ? [] : [{ ...entry, input: next }];
  });
}

export default controls(meleeCycle, [
  { name: 'idle', take: {}, failsOn: { sectionId: 'cycle', evidence: 'Hit 4 from Pinky', kind: 'outcome' } },
  {
    name: 'steps only to Mage Back instead of Mage Mid',
    take: { cycle: changed(own, 10, walkTo(EAST_TILES.mageBack)) },
    failsOn: { sectionId: 'cycle', evidence: 'Mage Mid', kind: 'outcome' },
  },
  {
    name: 'stays on Thumb instead of running to Pinky',
    take: { cycle: changed(own, 14, null) },
    failsOn: { sectionId: 'cycle', evidence: 'Pinky', kind: 'outcome' },
  },
  {
    name: 'Guided accepts Mage Mid after Hit 2',
    take: exampleTake(meleeCycle),
    guidedAnswer: {
      sectionId: 'cycle',
      offset: 10,
      click: walkTo(EAST_TILES.mageMid),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses Mage Back when Mage Mid is due',
    take: exampleTake(meleeCycle),
    guidedAnswer: {
      sectionId: 'cycle',
      offset: 10,
      click: walkTo(EAST_TILES.mageBack),
      expect: { refused: /Mage Mid/ },
    },
  },
]);
