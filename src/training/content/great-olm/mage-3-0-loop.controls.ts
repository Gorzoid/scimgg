import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, TakeInput } from '../../model';
import { walkTo } from '../../tech';
import { EAST_TILES } from './binding';
import mageLoop from './mage-3-0-loop.tech';

const own = exampleTake(mageLoop).loop;

function changed(inputs: readonly OffsetInput[], offset: number, next: TakeInput | null): OffsetInput[] {
  return inputs.flatMap((entry) => {
    if (entry.beforeOffset !== offset) return [entry];
    return next === null ? [] : [{ ...entry, input: next }];
  });
}

function delayed(inputs: readonly OffsetInput[], offset: number, by: number): OffsetInput[] {
  return inputs.map((entry) => (entry.beforeOffset === offset ? { ...entry, beforeOffset: offset + by } : entry));
}

export default controls(mageLoop, [
  { name: 'idle', take: {}, failsOn: { sectionId: 'loop', evidence: 'first cast', kind: 'outcome' } },
  {
    name: 'leaves for Mage Mid a tick late',
    take: { loop: delayed(own, 2, 1) },
    failsOn: { sectionId: 'loop', evidence: 'Mage Mid', kind: 'outcome' },
  },
  {
    name: 'stays on Mage Mid instead of running to Mage Back',
    take: { loop: changed(own, 6, null) },
    failsOn: { sectionId: 'loop', evidence: 'Mage Back', kind: 'outcome' },
  },
  {
    name: 'leaves for Pinky two ticks late',
    take: { loop: delayed(own, 10, 2) },
    failsOn: { sectionId: 'loop', evidence: 'Pinky', kind: 'outcome' },
  },
  {
    name: 'Guided accepts Mage Mid after Hit 1',
    take: exampleTake(mageLoop),
    guidedAnswer: {
      sectionId: 'loop',
      offset: 2,
      click: walkTo(EAST_TILES.mageMid),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses Mage Back when Mage Mid is due',
    take: exampleTake(mageLoop),
    guidedAnswer: {
      sectionId: 'loop',
      offset: 2,
      click: walkTo(EAST_TILES.mageBack),
      expect: { refused: /Mage Mid/ },
    },
  },
]);
