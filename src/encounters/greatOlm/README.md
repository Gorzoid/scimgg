# Great Olm (work in progress)

Solo Great Olm encounter at the Chambers of Xeric (`kind: 'great_olm'`, slug `/olm`): 4-tick head
cycle (`AUTO_1 -> NULL -> AUTO_2 -> SPECIAL`), East and West walls, solo head-turning & catch-up
(`shiftedAuto`), Prayer Spheres, Left Claw specials (Crystal Burst, Lightning, Teleport Portals,
P3 Auto-Heal), Acid/Flame/Crystal elemental phases, Flame Skip, P3 34-tick claw-cripple sync, and
Head Phase with ceiling crystals and Life Siphon.

- Sourced facts: [facts spec](../../../docs/encounters/great-olm-facts-spec.md)
- UX and design decisions: [policy](../../../docs/encounters/great-olm-policy.md)
- Open fidelity gaps: [open questions](../../../docs/encounters/great-olm-open-questions.md)
- Solo tutorials & roadmap: [tutorial guide](../../../docs/encounters/great-olm-tutorial.md)

## Code map

| File | Role |
|---|---|
| [`GreatOlmEncounter.ts`](./GreatOlmEncounter.ts) | Phase machine (`P1 -> P2 -> P3 -> Head -> Victory`), 4-tick cycle, head turning, claw/elemental specials, and tutorial drill modes |
| [`constants.ts`](./constants.ts) | NPC/LOC/projectile/spotanim IDs, East/West coordinates, East solo reference tiles (`OLM_EAST_SOLO_TILES`), and tutorial event/scenario types |
| [`controls.ts`](./controls.ts) | Setup choices (Start Phase, Wall, Element), solo-drill aids, mechanic toggles, and debug special triggers |
| [`commands.ts`](./commands.ts) | Tutorial drill commands (`setup-mage-3-0-drill`, `setup-melee-4-1-drill`, `setup-flame-skip-drill`) used by [3:0 Mage](../../tutorial/content/olm-mage-3-0.ts) and [4:1 Melee](../../tutorial/content/olm-melee-4-1.ts) |
| [`snapshot.ts`](./snapshot.ts) | Public encounter snapshot, including `headActionTimer`, `lastTwoActions`, `activeEntryScenario`, and `entryObservationCount` for tutorial cues |
| [`renderConfig.ts`](./renderConfig.ts), [`OlmSceneObjectController.ts`](./OlmSceneObjectController.ts) | Animated wall-pocket LOCs (`29880..29888`), posed Head clickbox, and 5x5 claw clickboxes |

## Events for tutorials

- `olm_head_action`: emitted on every 4-tick Olm action with `outcome` (`'turn' | 'auto' | 'null' | 'special' | 'auto_and_special' | 'flame_skip'`), `completedMage30Cycle`, `completedMelee41Cycle`, and `entryScenario`.
