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
    name: 'stands on the crystal burst instead of stepping off',
    take: { setup: changed(own, 2, null) },
    failsOn: { sectionId: 'setup', evidence: 'crystal burst', kind: 'outcome' },
  },
  {
    name: 'Guided accepts stepping off the crystal burst',
    take: exampleTake(setupSpecialAuto),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 2,
      click: walkTo(EAST_TILES.burstDodge),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses clicking the crystal burst tile itself',
    take: exampleTake(setupSpecialAuto),
    guidedAnswer: {
      sectionId: 'setup',
      offset: 2,
      click: walkTo(EAST_TILES.thumb),
      expect: { refused: /crystal burst/ },
    },
  },
]);
