import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, TakeInput } from '../../model';
import { techVariation, walkTo } from '../../tech';
import { EAST_TILES } from './binding';
import meleeSetup from './melee-4-1-setup.tech';

const autoAutoOwn = exampleTake(techVariation(meleeSetup, 1)).setup;
const autoSpecialOwn = exampleTake(techVariation(meleeSetup, 2)).setup;
const specialAutoOwn = exampleTake(techVariation(meleeSetup, 3)).setup;

function changed(inputs: readonly OffsetInput[], offset: number, next: TakeInput | null): OffsetInput[] {
  return inputs.flatMap((entry) => {
    if (entry.beforeOffset !== offset) return [entry];
    return next === null ? [] : [{ ...entry, input: next }];
  });
}

export default controls(meleeSetup, [
  {
    name: 'idle on Auto then Null',
    variation: 'Auto then Null',
    take: {},
    failsOn: { sectionId: 'setup', evidence: 'no extra specials', kind: 'outcome' },
  },
  {
    name: 'idle on Auto then Auto',
    variation: 'Auto then Auto',
    take: {},
    failsOn: { sectionId: 'setup', evidence: 'no extra specials', kind: 'outcome' },
  },
  {
    name: 'idle on Auto then Special',
    variation: 'Auto then Special',
    take: {},
    failsOn: { sectionId: 'setup', evidence: 'crystal burst', kind: 'outcome' },
  },
  {
    name: 'idle on Special then Auto',
    variation: 'Special then Auto',
    take: {},
    failsOn: { sectionId: 'setup', evidence: 'crystal burst', kind: 'outcome' },
  },
  {
    name: 'does not step off the crystal burst on Auto then Special',
    variation: 'Auto then Special',
    take: { setup: changed(autoSpecialOwn, 6, null) },
    failsOn: { sectionId: 'setup', evidence: 'crystal burst', kind: 'outcome' },
  },
  {
    name: 'does not step off the crystal burst on Special then Auto',
    variation: 'Special then Auto',
    take: { setup: changed(specialAutoOwn, 2, null) },
    failsOn: { sectionId: 'setup', evidence: 'crystal burst', kind: 'outcome' },
  },
  {
    name: 'misses the 3:1 after skipping the special',
    variation: 'Auto then Auto',
    take: { setup: changed(autoAutoOwn, 18, null) },
    failsOn: { sectionId: 'setup', evidence: 'Auto 2 skip', kind: 'outcome' },
  },
  {
    name: 'Guided accepts stepping off the crystal onto a clear tile',
    variation: 'Special then Auto',
    take: { setup: specialAutoOwn },
    guidedAnswer: {
      sectionId: 'setup',
      offset: 2,
      click: walkTo(EAST_TILES.burstDodge),
      expect: 'accepted',
    },
  },
  {
    name: 'Guided refuses clicking the crystal tile itself',
    variation: 'Special then Auto',
    take: { setup: specialAutoOwn },
    guidedAnswer: {
      sectionId: 'setup',
      offset: 2,
      click: walkTo(EAST_TILES.thumb),
      expect: { refused: /crystal burst/ },
    },
  },
]);
