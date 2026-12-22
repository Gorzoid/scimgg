import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, TakeInput } from '../../model';
import { walkTo } from '../../tech';
import { EAST_TILES } from './binding';
import mageSplash from './mage-3-0-splash.tech';

const own = exampleTake(mageSplash).splash;

function changed(inputs: readonly OffsetInput[], offset: number, next: TakeInput | null): OffsetInput[] {
  return inputs.flatMap((entry) => {
    if (entry.beforeOffset !== offset) return [entry];
    return next === null ? [] : [{ ...entry, input: next }];
  });
}

export default controls(mageSplash, [
  { name: 'idle', take: {}, failsOn: { sectionId: 'splash', evidence: 'first cast', kind: 'outcome' } },
  {
    name: 'ignores the splash and runs to Mage Back instead of Mage Far',
    take: { splash: changed(own, 6, walkTo(EAST_TILES.mageBack)) },
    failsOn: { sectionId: 'splash', evidence: 'Mage Far', kind: 'outcome' },
  },
  {
    name: 'Guided accepts Mage Far after Hit 1 splashes',
    take: exampleTake(mageSplash),
    guidedAnswer: {
      sectionId: 'splash',
      offset: 6,
      click: walkTo(EAST_TILES.mageFar),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses Mage Back when Mage Far is due',
    take: exampleTake(mageSplash),
    guidedAnswer: {
      sectionId: 'splash',
      offset: 6,
      click: walkTo(EAST_TILES.mageBack),
      expect: { refused: /Mage Far/ },
    },
  },
  {
    name: 'Guided accepts clicking Mage Back directly when returning from Mage Far',
    take: exampleTake(mageSplash),
    guidedAnswer: {
      sectionId: 'splash',
      offset: 9,
      click: walkTo(EAST_TILES.mageBack),
      expect: 'accepted',
    },
  },
]);
