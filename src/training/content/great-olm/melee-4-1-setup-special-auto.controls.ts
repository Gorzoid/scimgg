import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, TakeInput } from '../../model';
import { walkTo } from '../../tech';
import { EAST_TILES } from './binding';
import setupSpecialAuto from './melee-4-1-setup-special-auto.tech';

const own = exampleTake(setupSpecialAuto).setup;

function changed(inputs: readonly OffsetInput[], offset: number, next: TakeInput | null): OffsetInput[] {
  return inputs.flatMap((entry) => {
    if (entry.beforeOffset !== offset) return [entry];
    return next === null ? [] : [{ ...entry, input: next }];
  });
}

export default controls(setupSpecialAuto, [
  { name: 'idle', take: {}, failsOn: { sectionId: 'setup', evidence: 'crystal burst', kind: 'outcome' } },
  {
    name: 'skips running to Mage Mid after the third hit',
    take: { setup: changed(own, 10, null) },
    failsOn: { sectionId: 'setup', evidence: 'Auto 2 skip', kind: 'outcome' },
  },
  {
    name: 'Guided accepts Mage Mid after three hits on Thumb',
    take: exampleTake(setupSpecialAuto),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 10,
      click: walkTo(EAST_TILES.mageMid),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses row 43 when Mage Mid is due',
    take: exampleTake(setupSpecialAuto),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 10,
      click: walkTo([37, 43]),
      expect: { refused: /Mage Mid/ },
    },
  },
]);
