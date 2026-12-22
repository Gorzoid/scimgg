import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, TakeInput } from '../../model';
import { walkTo } from '../../tech';
import { EAST_TILES } from './binding';
import setupAutoNull from './melee-4-1-setup-auto-null.tech';

const own = exampleTake(setupAutoNull).setup;

function changed(inputs: readonly OffsetInput[], offset: number, next: TakeInput | null): OffsetInput[] {
  return inputs.flatMap((entry) => {
    if (entry.beforeOffset !== offset) return [entry];
    return next === null ? [] : [{ ...entry, input: next }];
  });
}

export default controls(setupAutoNull, [
  { name: 'idle', take: {}, failsOn: { sectionId: 'setup', evidence: 'Auto 2 skip', kind: 'outcome' } },
  {
    name: 'skips running to Pinky after dragging back',
    take: { setup: changed(own, 10, null) },
    failsOn: { sectionId: 'setup', evidence: '4:1 lock', kind: 'outcome' },
  },
  {
    name: 'Guided accepts Mage Mid after Null',
    take: exampleTake(setupAutoNull),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 6,
      click: walkTo(EAST_TILES.mageMid),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses row 43 when Mage Mid is due',
    take: exampleTake(setupAutoNull),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 6,
      click: walkTo([37, 43]),
      expect: { refused: /Mage Mid/ },
    },
  },
]);
