# Great Olm — Open Questions

Tracked fidelity gaps and verification follow-ups for `great_olm`. Each item gives what the simulator
does now, what we observed, and why it is not settled. "The recordings" are the outside.wiki encounter
recordings (local archive, revisions 242/243): nine raids, one solo (P1 only) and the rest groups of 2-5.

Chambers of Xeric scaling changes Olm's damage and max hit with party size, so damage numbers from the
scaled group raids do not give base-scale (solo) values. Timing, cadence and message facts carry over;
damage magnitudes do not.

1. **Protection reduction (75% vs 80%)**: the matching protection prayer lets `floor(raw * 0.2)` of a
   standard auto through (80%). Within a single group raid we see protected hits of `7` next to
   unprotected maxima around `29`, which fits 75% (`floor(raw / 4)`) better. Those raids are scaled and
   the samples small, so it is unsettled for the base scale.
2. **Max hit (33)**: solo standard autos use a max hit of `33` in every phase (Wiki). The highest
   unprotected autos in the group recordings are P1 `29`, P2 `28`, P3 `32`, Head `31`, and the Wiki
   infobox gives `27`/`28`/`29` (P1-2 / P3 / Head), but the recordings are mostly scaled raids and the
   one solo raid has too few unprotected hits (max `13`) to give the solo base. We need the source of
   `33` and the scaling it applies to. RSProx `sub-820` (24+ scale) shows up to `55` unprayed / `49`
   prayed, which also shows how far scaling moves it.
3. **Style switch**: a standard auto keeps the previous auto's style with an 80% chance; spheres do not
   roll. About 26% of consecutive autos switch style in the recordings, which would fit a 1-in-5 roll
   made on every head attack, spheres included, rather than only on standard autos. Unconfirmed.
4. **Sphere frequency and the 20-tick cooldown**: each head attack fires a sphere with a 1/3 chance
   (1/2 in Head Phase) unless one fired in the last 20 ticks (simulator policy). In the solo recording
   spheres were 5 of 69 head attacks, against roughly 18% with this roll, and the closest two spheres
   in any recording were 24 ticks apart. Spheres may come from a pool shared with the elemental attacks
   (firing a normal auto when an unimplemented one is picked); we have no source for the cooldown.
5. **Clench window**: the Left Claw clenches after ≥ 30 Melee damage within a rolling 8 ticks, taking
   effect on the next `NULL` step. The recordings show 75 and 91 damage within 8 ticks with no clench,
   which would fit counting damage since the last `NULL` step instead, but we cannot tell which of
   those hits were Melee. Only Melee damage counts here; the group recordings cannot confirm that either.
   The threshold is the solo `30`; a party-scaled threshold (Mod Ash: base claw HP / 20) is not modelled.
6. **P1 opening**: P1 opens already risen with the first head action at tick `4`. The recordings show
   the P1 parts attackable 6 ticks after the rise and the first action at **+7** in 7 of 9 raids (the
   other 2 fit a silent first turn at +7); RSProx captures show `5–6t`. Unchanged until the opening is
   modelled.
7. **Off-style damage**: off-style hits on the claws and the head deal `floor(dmg / 3)` (Wiki: 66%
   mitigation). The recordings cannot verify it without each attacker's max hit.
8. **Sphere chat colour**: `@mes_hl_blu@` renders as `#0000ff` (`CHAT_HIGHLIGHT_COLORS.blue`), the
   example expansion in RuneLite's `macroExpand` documentation (provisional); no capture shows the
   expanded colour, nor a transparent-chatbox variant.
9. **Group scaling**: only solo values are implemented: `800` head / `600` claw HP, `6t` sphere flight
   (group raids also show `4t` for a second sphere launched the same tick), and the auto max hit above.
