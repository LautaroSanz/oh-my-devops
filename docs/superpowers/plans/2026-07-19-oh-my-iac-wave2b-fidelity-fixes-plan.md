# oh-my-iac: Wave 2b Fidelity Fixes — Implementation Plan

Spec: `docs/superpowers/specs/2026-07-19-oh-my-iac-wave2b-fidelity-fixes-design.md`

## Global constraints (checked after every task)

- Full suite (`pnpm test`) green.
- Typecheck (`pnpm check`) clean.
- `src/levels/index.test.ts` still reports "registers exactly 17 levels" and every `solving <id> satisfies all its objectives` case green — this is the empirical proof all 17 shipped levels still register and their scripted solutions still pass unchanged.
- Any new optional field on `IacState` gets a validation branch in `levelValidation.ts` in the same task (per this repo's own established Wave 2a discipline).
- RED → GREEN for every behavior change: write the failing test first.

## Task 1 — Workspace-scoped state lock

Files: `src/lib/engine/resources.ts`, `src/lib/engine/simulator.ts`, `src/lib/game/levelValidation.ts`, `src/lib/engine/simulator.test.ts`, `src/lib/game/levelValidation.test.ts`.

1. RED: add failing tests to `simulator.test.ts`'s `describe('workspaces', ...)` (or a new `describe('workspace-scoped locking', ...)`):
   - "a lock does not leak into a brand-new workspace": state with `lock: { holder: 'you' }`, run `iac workspace new sandbox`, assert `result.state.lock` is `null`.
   - "switching away and back restores that workspace's own lock": state with `lock: { holder: 'you' }`, run `iac workspace new sandbox` then `iac workspace select default`, assert the final `lock` equals `{ holder: 'you' }` again.
   - "workspace select archives the outgoing workspace's lock before restoring the target's": three-workspace round trip (`default` locked → `new prod` (unlocked) → lock prod as `'you'` → `select default` restores `null` → `select prod` restores `{holder:'you'}`).
2. GREEN:
   - `resources.ts`: add `workspaceLocks?: Record<string, { holder: string } | null>` to `IacState`.
   - `simulator.ts`'s `handleWorkspaceNew`: archive `state.lock ?? null` into `workspaceLocks[current]`, reset `lock: null` on the new workspace.
   - `simulator.ts`'s `handleWorkspaceSelect`: archive the outgoing lock the same way, restore `state.workspaceLocks?.[cmd.name] ?? null` as the new active `lock`, drop the target's entry out of the archived `workspaceLocks` map (mirrors how `workspaces` drops the promoted entry).
3. Validator: add `validateWorkspaceLocks` to `levelValidation.ts` (refactor `validateLock` to accept a reusable label parameter so both call sites share the same shape check), wire it into `validateInitialState`. Add matching tests to `levelValidation.test.ts` (accepts a valid `workspaceLocks` map, flags a malformed entry).
4. Verify: full suite, typecheck, `index.test.ts` level-solvability all green.
5. Commit.

## Task 2 — `iac plan` summary line

Files: `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`.

1. RED: add a test asserting `iac plan` output contains `Plan: 1 to add, 1 to change, 0 to destroy.` when one resource is `planned` and one is `drifted`; add a test confirming the idle "No changes." message is unaffected when nothing needs planning.
2. GREEN: `handlePlan` counts `planned`/`drifted` resources while building `lines`, appends `\n\n${summary}` when `lines.length > 0`.
3. Verify: full suite, typecheck, `index.test.ts` green (plan output text isn't read by any objective, but confirm empirically anyway).
4. Commit.

## Task 3 — `iac apply` completion message

Files: `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`.

1. RED: add tests asserting `iac apply`'s success output is `Apply complete! Resources: 1 added, 0 changed, 0 destroyed.` for a purely-planned resource, and `Apply complete! Resources: 0 added, 1 changed, 0 destroyed.` for a purely-drifted one, and correctly mixed counts for a state with one of each.
2. GREEN: `handleApply` computes `added`/`changed` counts from `toApply`'s prior status before building the new `resources` map, replaces the output string.
3. Verify: full suite, typecheck, `index.test.ts` green.
4. Commit.

## Task 4 — `iac destroy` completion message

Files: `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`.

1. RED: add a test asserting `iac destroy <name>`'s success output equals `` `${name}: Destruction complete after 0s\n\nDestroy complete! Resources: 1 destroyed.` ``.
2. GREEN: update `handleDestroy`'s success return.
3. Verify: full suite, typecheck, `index.test.ts` green.
4. Commit.

## Task 5 — Final sweep

1. Run full suite + typecheck one more time from a clean state.
2. Re-run `index.test.ts` explicitly and confirm "registers exactly 17 levels" plus all 17 "solving X" cases pass.
3. Skim `git log`/`git diff` for the whole branch of work as a self-review pass.
4. Push directly to `origin/master`.
