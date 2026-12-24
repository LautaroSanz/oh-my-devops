# oh-my-iac: Wave 2b — Fidelity/Realism Hardening

## Context

Wave 2a (domain depth: dependencies, variables, modules, workspaces, state locking — 8→17 levels) shipped and was reviewed. This is the follow-up fidelity/realism audit that sibling repo `oh-my-kube` ran as its own "Wave 2b" after its equivalent Wave 2a: NOT new mechanics or levels, but a fresh read of the whole engine (`src/lib/engine/*`, `src/lib/game/*`, `src/lib/gamification/*`, `src/lib/stores/*`) hunting for real bugs, phantom states, internally-inconsistent messages, and generic/placeholder output — especially around the newest Wave 2a additions.

The entire engine was re-read in full for this pass: `resources.ts` (45 lines), `parser.ts` (112 lines), `simulator.ts` (252 lines), `objectives.ts`, `levelManager.ts`, `levelValidation.ts`, `progression.ts`, `scoring.ts`, `achievements.ts`, `stores/game.ts`, `stores/iac.ts`, `stores/player.ts`, `components/Terminal.svelte`, and all 17 shipped level JSON files.

### Re-verifying the two leads Wave 2a's own audit flagged

1. **`applyCommand`'s switch exhaustiveness** (`src/lib/engine/simulator.ts:236-251`): the temporary `default:` case is confirmed gone. The switch has exactly 13 `case` arms, one per member of the `IacVerb` union (`resources.ts:26-30`), and no `default` arm remains — TypeScript's control-flow analysis treats it as exhaustive (verified by `pnpm check` staying clean with `strict: true`). The same pattern holds in `checkObjective`'s switch (`src/lib/game/levelManager.ts:9-33`), exhaustive over `ObjectiveCheck['type']`'s 7 members, also no `default`. **Clean, no drift.**

2. **`VALID_VERBS`/`VALID_CHECK_TYPES` enum-set sync** (`src/lib/game/levelValidation.ts:4-16`): `VALID_VERBS` has exactly the same 13 entries as the `IacVerb` union in `resources.ts:26-30`. `VALID_CHECK_TYPES` has exactly the same 7 entries as `ObjectiveCheck['type']` in `objectives.ts:3-10`. Both hand-maintained sets are re-verified still in sync after all of Wave 2a's additions. **Clean, no drift.**

### New finding: state lock is not workspace-scoped (real bug)

`IacState.lock` (`resources.ts:23`) is a single flat field, but `state.resources`/`state.workspaces` model full per-workspace isolation (switching workspaces archives/restores the entire resource map, per the invariant documented in the Wave 2a spec). `handleWorkspaceNew`/`handleWorkspaceSelect` (`simulator.ts:172-207`) archive and restore `resources` correctly but never touch `lock` — the `...state` spread in both handlers carries whatever `lock` value was active straight through, unarchived and unrestored.

This is reachable in **every level**, not just a contrived combination: workspace verbs are always available regardless of level content. Concretely, in `advanced-08` (`src/levels/advanced-08.json`, initial `lock: { holder: "ci-pipeline" }`, no workspace content at all), a player can freely type `iac workspace new sandbox` mid-level — the brand-new, never-locked workspace `sandbox` would incorrectly report itself locked by `ci-pipeline`, since `lock` never resets on `workspace new` the way `resources` does (`resources: {}` is explicitly reset there). Symmetrically, `workspace select` back to a workspace that *was* locked before switching away loses that lock entirely (it's gone, not archived).

Real Terraform locking is scoped per state file, and each workspace is a separate state file — so per-workspace lock isolation is the real, correct semantic this repo's own `dependsOn`/`module`/`workspaces` precedent already follows for every other piece of per-workspace data. This is a genuine silent inconsistency between two Wave 2a features (workspaces, locking) that were each correctly built in isolation but never reconciled against each other — exactly the class of gap this audit is meant to catch.

**Verified empirically**: none of the 17 shipped levels' objectives or hints combine workspace-switching with locking (read every level JSON — only `advanced-06`/`advanced-07` use workspaces, only `advanced-08` uses locking, never both). Zero risk to fix.

### Front 2 investigated: real simulated time — determined not applicable

Real `terraform state list`/`terraform show` do not display per-resource ages (unlike `kubectl`'s `AGE` column convention) — there is no existing per-resource timestamp concept in this engine to make "more honest," and none was invented in Wave 2a. Checked for an adjacent, genuinely-fitting timing concept per the task brief's suggestion (plan/apply ordering, drift-detection staleness): this engine's `plan` is a stateless synchronous read of each resource's `status` field with no "staleness" or "last refreshed" concept anywhere, and real Terraform's drift detection comes from an implicit `refresh` step this engine has never modeled (drift here is either pre-seeded by level JSON or produced by `import`'s attribute comparison — both already fully deterministic, no simulated staleness to make honest). Introducing a `refresh` verb or any staleness concept would be a new mechanic, which is explicitly Wave 2a's domain, not Wave 2b's. **Conclusion: no genuine fit found. Not pursued, per the task's own instruction to investigate honestly rather than force one.**

### Front 3: output formatting fidelity

Reviewed every command's output message against real Terraform's actual CLI conventions:

- **Already good, left unchanged**: `handlePlan`'s `+`/`~` diff markers and dotted resource-address naming (`type.name`, matching Terraform's `resource_type.name` convention); the exact idle message `"No changes. Infrastructure is up-to-date."` (this is verbatim Terraform's real message); `handleWorkspaceList`'s `* current` / plain-other-lines format (verbatim Terraform's `workspace list` convention); `handleImport`'s resulting-status message (more informative than Terraform's generic "Import successful!" boilerplate, appropriate for a teaching tool); `iac var set`/`iac var list` (invented DSL verbs with no literal Terraform equivalent — clear, not placeholder-y).
- **Generic/placeholder gaps found** (all three below are pure output-string changes, verified against `checkObjective` in `levelManager.ts` to confirm no `ObjectiveCheck` variant ever reads `result.output` — only `state` and `ranCommands`):
  1. `handlePlan` (`simulator.ts:35-43`) never prints Terraform's real trailing summary line. Real Terraform always ends a non-empty plan with `Plan: X to add, Y to change, Z to destroy.` This engine's `plan` never destroys anything (destroy is a separate, immediate, single-resource verb — not part of the plan/apply cycle), so `Z` is always honestly `0`, matching this repo's existing convention of documenting engine-honest constants rather than inventing data.
  2. `handleApply`'s success message (`simulator.ts:77`) is `Applied ${toApply.length} resource(s).` — generic and unlike anything Terraform actually prints. Real Terraform's convention is `Apply complete! Resources: X added, Y changed, Z destroyed.` This engine already knows, per resource in `toApply`, whether its prior status was `'planned'` (→ added) or `'drifted'` (→ changed); `destroyed` is honestly always `0` (apply never destroys).
  3. `handleDestroy`'s success message (`simulator.ts:99`) is `Destroyed ${cmd.name}.` — real Terraform's two-part convention is a per-resource `<address>: Destruction complete after Xs` line followed by a `Destroy complete! Resources: N destroyed.` summary. Since this engine only ever destroys exactly one resource per command, `N` is always honestly `1`, and the elapsed time is an honestly-constant `0s` (this engine doesn't measure destroy duration, precisely mirroring the "Jobs complete instantly, DURATION always 0s" precedent from the sibling `oh-my-kube` repo's own Wave 2b-iii spec).

## Scope

1. **Fix**: workspace-scoped state lock. Add `workspaceLocks?: Record<string, { holder: string } | null>` to `IacState` (`resources.ts`). `handleWorkspaceNew` archives the outgoing workspace's `lock` into `workspaceLocks[current]` and resets the new workspace to `lock: null` (a brand-new workspace was never locked, matching the existing `resources: {}` reset). `handleWorkspaceSelect` archives the outgoing lock the same way and restores whatever lock (or `null`) was previously archived for the target workspace. `levelValidation.ts` gets a matching optional-field validation branch (`validateWorkspaceLocks`, mirroring the existing `validateLock`), per this repo's own established discipline (Wave 2a spec: "every new optional field ... MUST get a validation branch in the same task that introduces it").
2. **Fix**: `iac plan` gains a real Terraform-style summary line (`Plan: X to add, Y to change, 0 to destroy.`) after the per-resource diff lines, only when there is at least one line to show.
3. **Fix**: `iac apply`'s completion message becomes `Apply complete! Resources: X added, Y changed, 0 destroyed.`
4. **Fix**: `iac destroy`'s completion message becomes `${name}: Destruction complete after 0s\n\nDestroy complete! Resources: 1 destroyed.`

## Explicitly out of scope

- No new verbs, mechanics, resource types, or levels (that was Wave 2a).
- No simulated time, no `Date.now()`/`setTimeout`/wall-clock of any kind. The `0s` in the destroy message is a hardcoded string literal representing "not measured, by design" — never derived from any timer.
- No per-resource `Creating.../Modifying...` progress lines for `apply` (unlike `destroy`, `apply` can touch many resources per call; replicating full per-resource progress text for an unbounded list is materially bigger than a cheap win and lower value than the summary line itself).
- No change to `iac show`/`iac state`'s existing formats — reviewed, already serve the game's own teaching-oriented (not literally Terraform-mirroring) design established in Wave 1/MVP, untouched by this pass.
- No change to lock/unlock's own messages, or to whether workspace-switching is blocked while locked (it correctly isn't, per the Wave 2a design's explicit "plan, show, state, var set/list, workspace list stay unaffected" decision) — only the *lock value's* persistence across workspace switches was buggy, not the blocking rule itself.
- `achievements.ts`'s `checkAchievements`'s stale `totalLevels: number = 8` default (now 17 levels shipped) was noted during the audit but is never actually relied upon — both real call sites (`stores/game.ts:128`, `LevelSelect.svelte:15`) always pass an explicit count. Left as-is; not a reachable bug.

## Risk check

`ObjectiveCheck` (`src/lib/game/objectives.ts:3-10`) has exactly 7 variants: `resourceStatus`, `allSynced`, `resourceNotExists`, `commandRan`, `variableEquals`, `moduleSynced`, `workspaceIs`. `checkObjective` (`levelManager.ts:9-33`) evaluates every one of them against `state` (`IacState`) and `ranCommands` (`ParsedCommand[]`) — **never against `CommandResult.output`**. None of the four fixes above change `IacState`'s existing fields' values, `ParsedCommand` shape, or any check's evaluation logic; fixes 2-4 change only `CommandResult.output` strings, and fix 1 adds a new optional field (`workspaceLocks`) that no `ObjectiveCheck` variant reads and no shipped level JSON declares.

All 17 shipped level JSON files (`src/levels/*.json`) were read in full for this audit: none declares `workspaceLocks`, none combines `workspaces` and `lock` in the same level, and no level's hints or scripted solution depend on any command's output text (`src/levels/index.test.ts`'s solvability harness only ever inspects `result.state` via `checkAllObjectives`, never `result.output`). Confirmed safe to implement without touching any level JSON.
