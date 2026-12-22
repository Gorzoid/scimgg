import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, TakeInput } from '../../model';
import { walkTo } from '../../tech';
import { EAST_TILES } from './binding';
import setupAutoSpecial from './melee-4-1-setup-auto-special.tech';

const own = exampleTake(setupAutoSpecial).setup;

function changed(inputs: readonly OffsetInput[], offset: number, next: TakeInput | null): OffsetInput[] {
  return inputs.flatMap((entry) => {
    if (entry.beforeOffset !== offset) return [entry];
    return next === null ? [] : [{ ...entry, input: next }];
  });
}

export default controls(setupAutoSpecial, [
  { name: 'idle', take: {}, failsOn: { sectionId: 'setup', evidence: 'crystal burst', kind: 'outcome' } },
  {
    name: 'stays on Thumb instead of running to Mage Mid off the crystal burst',
    take: { setup: changed(own, 6, null) },
    failsOn: { sectionId: 'setup', evidence: 'crystal burst', kind: 'outcome' },
  },
  {
    name: 'skips the second 3:1 adjustment',
    take: { setup: changed(own, 30, null) },
    failsOn: { sectionId: 'setup', evidence: 'Auto 2 skip', kind: 'outcome' },
  },
  {
    name: 'Guided accepts Mage Mid to dodge the crystal burst and start the skip',
    take: exampleTake(setupAutoSpecial),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 6,
      click: walkTo(EAST_TILES.mageMid),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses clicking the crystal burst tile on Thumb',
    take: exampleTake(setupAutoSpecial),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 6,
      click: walkTo(EAST_TILES.thumb),
      expect: { refused: /crystal burst/ },
    },
  },
]);
