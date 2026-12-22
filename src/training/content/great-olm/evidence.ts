/** Committed facts shared by every Great Olm solo method lesson. */
const SHARED_OLM_EVIDENCE = [
  'docs/encounters/great-olm-facts-spec.md#arena--coordinates-direct-osrs-space',
  'docs/encounters/great-olm-facts-spec.md#4-tick-cycle--head-turning',
  'docs/encounters/great-olm-facts-spec.md#combat-specials--phases',
  'docs/encounters/great-olm-policy.md',
  'src/encounters/greatOlm/constants.ts',
  'src/data/playerPresets.ts',
  'src/encounters/greatOlm/__tests__/soloMethods.test.ts',
  'src/training/content/great-olm/__tests__/olmRoutes.test.ts',
] as const;

export const MAGE_3_0_EVIDENCE = [...SHARED_OLM_EVIDENCE] as const;

export const MELEE_4_1_EVIDENCE = [...SHARED_OLM_EVIDENCE] as const;

export const FLAME_SKIP_EVIDENCE = [
  ...SHARED_OLM_EVIDENCE,
  'src/encounters/greatOlm/__tests__/flamePhase.test.ts',
] as const;
