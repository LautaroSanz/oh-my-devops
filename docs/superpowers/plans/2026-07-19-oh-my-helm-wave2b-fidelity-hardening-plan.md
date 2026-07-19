# oh-my-helm Wave 2b: Fidelity Hardening — Implementation Plan

Implements:
- `docs/superpowers/specs/2026-07-19-oh-my-helm-wave2b-i-bugfix-and-real-time-design.md`
- `docs/superpowers/specs/2026-07-19-oh-my-helm-wave2b-ii-output-fidelity-design.md`

Baseline before starting: `pnpm test` → 178 passed (10 files), `pnpm check` → 0 errors, 0 warnings.

Ground rules for every task below:
- RED → GREEN → refactor, one task at a time.
- After every task: `pnpm test` full suite green, `pnpm check` clean, and `src/levels/index.test.ts` (registers all 18 levels + replays every scripted solution) passing unchanged — this is the empirical "18 levels still register/pass" verification, already wired into the normal test run.
- Commit after each task with a conventional-commit message.

## Task 1 — Fix the category validation message bug

- **RED**: in `src/lib/game/levelValidation.test.ts`, tighten the existing `'rejects an invalid category'` test (or add a new one) to assert the thrown message actually enumerates all three valid categories, e.g. `toThrow(/basics\|challenges\|advanced/)`.
- **GREEN**: in `src/lib/game/levelValidation.ts:117`, change the message from `must be one of basics|challenges` to `must be one of basics|challenges|advanced`.
- Verify: full suite + typecheck.

## Task 2 — `HelmState.time` and the mutating-verb tick

- **RED**: new `src/lib/engine/time.test.ts` covering:
  - `currentTime(state)` returns `0` when `state.time` is `undefined`, and the stored value otherwise.
  - `tickIfMutating(state, verb)` returns a **new** object with `time` advanced by `TICK_SECONDS` for each of `install`/`upgrade`/`rollback`/`uninstall`, and returns the **same** `time` value (structurally unchanged) for `list`/`history`/`repoAdd`/`repoList`/`repoRemove`.
  - Confirms immutability: the input `state` object is never mutated (matches the existing `'never mutates state'` pattern already used in `simulator.test.ts`).
- **GREEN**: create `src/lib/engine/time.ts` exporting `TICK_SECONDS = 60`, `currentTime()`, `tickIfMutating()`. Add `time?: number` to `HelmState` in `src/lib/engine/releases.ts`; set `time: 0` explicitly in `createHelmState()` (`simulator.ts`).
- Wire `tickIfMutating` into `applyCommand` (`simulator.ts`): compute the ticked state once at the top, pass it to every handler branch in the switch.
- **RED/GREEN** in `simulator.test.ts`: add a `describe('time')` block asserting a mutating verb advances `result.state.time` by 60 and a read-only verb does not change it.
- Verify: full suite + typecheck.

## Task 3 — `Revision.deployedAt` and `formatElapsed`

- **RED**: extend `time.test.ts` with `formatElapsed(seconds)` cases: `0` → `'0s'`, `45` → `'45s'`, `60` → `'1m'`, `180` → `'3m'`, `3600` → `'1h'`.
- **GREEN**: add `formatElapsed` to `time.ts`.
- **RED**: for `simulator.ts`'s `handleInstall`/`handleUpgrade`/`handleRollback`, add tests (in `simulator.test.ts`) that a newly created revision's `deployedAt` equals the post-tick `state.time`.
- **GREEN**: add `deployedAt?: number` to `Revision` (`releases.ts`, the types file); stamp `deployedAt: state.time` on the revision object created in `handleInstall`, `handleUpgrade`, `handleRollback` (all in `simulator.ts`; the ticked `state` is already threaded in from Task 2).
- **Update the three pre-existing exact-object-equality assertions** in `simulator.test.ts` that check a freshly created revision's full shape (install's revision-1 check, upgrade's revision-2 check, rollback's revision-3 check) to include the now-real `deployedAt` value. This is expected fallout from a deliberate behavior change to engine-internal unit tests, not a level-content change.
- Verify: full suite + typecheck.

## Task 4 — `helm repo list` header

- **RED**: `simulator.test.ts`, extend the `'lists added repositories'` repo test (or add one) asserting the output's first line is `NAME`.padEnd(20) + `URL``.
- **GREEN**: create `src/lib/engine/format.ts`; add `formatRepoListHeader()`; use it in `handleRepoList` (`simulator.ts`).
- Verify: full suite + typecheck.

## Task 5 — `helm list` real columns

- **RED**: `simulator.test.ts`'s `describe('list')` block — add/extend tests asserting: a header row containing `NAME`, `NAMESPACE`, `REVISION`, `UPDATED`, `STATUS`, `CHART`, `APP VERSION`; a data row containing the release's namespace even without `-A`; the `UPDATED` value renders via `formatElapsed` (e.g. after one mutating command, contains `1m`); `APP VERSION` shows the resolved chart's version string.
- **GREEN**: add `formatListHeader()`/`formatListRow()` to `format.ts`; rewrite `handleList` (`simulator.ts`) to build output via these instead of its current inline `padEnd` string-building, always including the namespace column (removing the current `-A`-only namespace branch, matching real Helm).
- Verify: full suite + typecheck (watch for the existing `-A` tests in the `namespaces` describe block — update if the removed `-A`-only-namespace-column branching changes any assertion, though those tests already only use `toContain`).

## Task 6 — `helm history` real columns, including `DESCRIPTION`

- **RED**: `simulator.test.ts`'s `describe('history')` block — add/extend tests asserting: a header row containing `REVISION`, `UPDATED`, `STATUS`, `CHART`, `APP VERSION`, `DESCRIPTION`; an install-created revision's row contains `Install complete`; an upgrade-created revision's row contains `Upgrade complete`; a rollback-created revision's row contains `Rollback to 1` (or whatever target revision the test rolls back to).
- **GREEN**: add `description?: string` to `Revision` (`releases.ts`, the types file); stamp it in `handleInstall` (`'Install complete'`), `handleUpgrade` (`'Upgrade complete'`), `handleRollback` (`` `Rollback to ${target.number}` ``) — all in `simulator.ts`. Add `defaultDescription(revisionNumber)` to `format.ts` (revision `1` → `'Install complete'`, else `'Upgrade complete'`) for revisions with no stamped `description` (static level-JSON revisions). Add `formatHistoryHeader()`/`formatHistoryRow()` to `format.ts`; rewrite `handleHistory` (`simulator.ts`) to use them.
- Verify: full suite + typecheck.

## Task 7 — Final pass

- Re-read the full diff against both specs' scope sections; confirm nothing outside scope crept in.
- Run `pnpm test` and `pnpm check` one more time, clean.
- Re-run `src/levels/index.test.ts` specifically (it's part of the full suite already) and confirm: exactly 18 levels register, every one of the 18 scripted solutions in `SOLUTIONS` still satisfies all its objectives, and the 4/4/10 basics/challenges/advanced category split still holds — i.e. zero behavioral drift in level content.
- Commit, then push to `origin/master`.
