# Great Olm — Open Questions

Tracked fidelity gaps and verification follow-ups for `great_olm`:

1. **Group Scaling**: Only solo (1-player) HP (`800` head / `600` claws), solo Prayer Sphere timing (`6t` vs `4t`/`6t` in `sub-820`), and solo auto max hit (`33` vs up to `55` unprayed / `49` prayed in 24+-scale `sub-820`) are implemented.
2. **Phase 1 Initial `rise -> firstAction` Delay**: RSProx captures show Phase 1 opening `rise -> firstAction` at `5–6t` (while inter-phase `headFall -> firstAction` is invariant at `44t` / `8–9t` after rise); `initializeFreshState` currently opens `P1` already risen with `headActionTimer = 4`.
3. **Phase 3 Pre-Head Head Damage**: Normal-world RuneLogs captures show real hitsplats (`3–44`) on Head (`7554`) during Phase 3 with Eclipse atlatl (`28922`) and Twisted Bow (`20997`) while claws remain up; exact OSRS pre-head heal-back / exemption rules need verification before allowing pre-head hits.
