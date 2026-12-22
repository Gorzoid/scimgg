import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, TakeInput } from '../../model';
import { walkTo } from '../../tech';
import { EAST_TILES } from './binding';
import setupAutoAuto from './melee-4-1-setup-auto-auto.tech';

const own = exampleTake(setupAutoAuto).setup;

function changed(inputs: readonly OffsetInput[], offset: number, next: TakeInput | null): OffsetInput[] {
  return inputs.flatMap((entry) => {
    if (entry.beforeOffset !== offset) return [entry];
    return next === null ? [] : [{ ...entry, input: next }];
  });
}

export default controls(setupAutoAuto, [
  { name: 'idle', take: {}, failsOn: { sectionId: 'setup', evidence: 'no extra specials', kind: 'outcome' } },
  {
    name: 'stays on Thumb instead of doing the 3:1 adjustment',
    take: { setup: changed(own, 18, null) },
    failsOn: { sectionId: 'setup', evidence: 'Auto 2 skip', kind: 'outcome' },
  },
  {
    name: 'Guided accepts Mage Mid to start the 3:1',
    take: exampleTake(setupAutoAuto),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 18,
      click: walkTo(EAST_TILES.mageMid),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses Pinky when Mage Mid is due',
    take: exampleTake(setupAutoAuto),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 18,
      click: walkTo(EAST_TILES.pinky),
      expect: { refused: /Mage Mid/ },
    },
  },
]);
