import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, TakeInput } from '../../model';
import { walkTo } from '../../tech';
import { EAST_TILES } from './binding';
import flameSkip from './flame-skip.tech';

const own = exampleTake(flameSkip)['flame-skip'];

function changed(inputs: readonly OffsetInput[], offset: number, next: TakeInput | null): OffsetInput[] {
  return inputs.flatMap((entry) => {
    if (entry.beforeOffset !== offset) return [entry];
    return next === null ? [] : [{ ...entry, input: next }];
  });
}

export default controls(flameSkip, [
  { name: 'idle', take: {}, failsOn: { sectionId: 'flame-skip', evidence: 'Hit 4 from Pinky', kind: 'outcome' } },
  {
    name: 'runs to Thumb instead of Flame Skip',
    take: { 'flame-skip': changed(own, 2, walkTo(EAST_TILES.thumb)) },
    failsOn: { sectionId: 'flame-skip', evidence: 'Flame Wall', kind: 'hazard' },
  },
  {
    name: 'stands on row 36 instead of row 35',
    take: { 'flame-skip': changed(own, 2, walkTo([36, 36])) },
    failsOn: { sectionId: 'flame-skip', evidence: 'Flame Wall', kind: 'hazard' },
  },
  {
    name: 'uses [36, 35] on row 35 for Flame Skip',
    take: { 'flame-skip': changed(own, 2, walkTo([36, 35])) },
    passes: true,
  },
  {
    name: 'Guided accepts [36, 35] on row 35',
    take: exampleTake(flameSkip),
    guidedAnswer: {
      sectionId: 'flame-skip',
      offset: 2,
      click: walkTo([36, 35]),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses [36, 36] where Flame Wall can still spawn',
    take: exampleTake(flameSkip),
    guidedAnswer: {
      sectionId: 'flame-skip',
      offset: 2,
      click: walkTo([36, 36]),
      expect: { refused: /row 35/ },
    },
  },
]);
