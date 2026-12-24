---
tags: [plan, oh-my-git, wave2a-domain-depth]
fecha: 2026-07-19
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-git — Wave 2a: Domain Depth — Implementation Plan

Spec: `docs/superpowers/specs/2026-07-19-oh-my-git-wave2a-domain-depth-design.md`. Read it first —
this plan assumes its type shapes and per-mechanic behavior are already decided.

## Global Constraints (apply to every task below — re-read before each commit)

1. **Additive only.** Every existing required field on every existing type (`Commit`, `GitState`,
   `ParsedCommand`, `Level`, `ObjectiveCheck`, `LevelCategory`) keeps its exact current shape and
   meaning. New depth = new optional fields, or new union members. Never rename/reshape/remove.
2. **Zero edits to the 8 existing level JSON files** (`basics-01..04.json`, `challenges-01..04.json`).
   If a task seems to need one, stop and reconsider the design — it means a "new optional field"
   isn't actually optional.
3. **`levelValidation.ts` plumbing is not optional, and it fails LOUD not silent in this repo.**
   `assertValidLevel` does not reconstruct objects field-by-field (confirmed in the spec's risk
   check), so the sibling repos' silent-stripping bug class does not apply here — but
   `VALID_CHECK_TYPES` and the local `VALID_VERBS` copy in `levelValidation.ts` are closed allow-lists
   that **throw `LevelValidationError` and block registration** for anything not on them. **Every
   task that adds a new `GitVerb` or a new `ObjectiveCheck` variant MUST update
   `levelValidation.ts`'s allow-lists (and add a validation case) in that same task's commit** — not
   deferred to the levels task. Forgetting this doesn't corrupt data quietly; it makes every level
   using the new thing fail to register at app startup. Verify by writing a
   `levelValidation.test.ts` case that a level using the new verb/check type registers without
   throwing.
4. **Merge-adjacent mechanics (`rebase`, `push`) must each test both directions of "already up to
   date" independently**, per the spec's risk check on the historical merge bug. Do not reuse a
   single no-op test and assume it covers both directions — write both.
5. **No timers, no `Math.random()`, no real hashes.** New commit-like objects (cherry-pick/rebase
   replays) use the existing sequential `nextCommitId` helper, nothing else.
6. **After every task:** run `pnpm exec vitest run` (expect 0 failures) and `pnpm run check` (expect
   `0 ERRORS`), and confirm the count of previously-passing tests only grows (never shrinks except
   the one deliberately-updated stale assertion in Task 1). Then do a brief self-review diff read
   before committing (see Task 10).
7. **Commit style:** conventional commits (`feat:`/`fix:`/`test:`/`docs:`), matching this repo's
   existing `git log` convention. Commit after each task, not one giant commit at the end.

---

## Task 0 — Merge-bug re-verification regression test

**Files:** `src/lib/engine/simulator.test.ts`

1. RED: add a test in the existing `describe('merge')` block:
   ```ts
   it('fast-forwards when the current branch has no commits yet', () => {
     const state = stateWith({
       commits: { c1: { id: 'c1', message: 'x', parent: null } },
       branches: { feature: 'c1' },
       currentBranch: 'main',
     })
     const result = applyCommand(state, parseCommand('git merge feature')!)
     expect(result.error).toBeUndefined()
     expect(result.state.branches['main']).toBe('c1')
   })
   ```
   Run `pnpm exec vitest run src/lib/engine/simulator.test.ts` — this exercises pre-existing,
   un-modified code, so it should already be GREEN. Confirm that (do not proceed to "fix" anything —
   the point of this task is empirical confirmation the historical fix still holds, not a code
   change). If it unexpectedly fails, STOP and treat it as a real regression to investigate before
   continuing any further task.
2. Commit: `test: add regression coverage confirming merge fast-forward from an empty branch`.

## Task 1 — `git tag` (lightweight + annotated)

**Files:** `src/lib/engine/repo.ts`, `src/lib/engine/parser.ts`, `src/lib/engine/parser.test.ts`,
`src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`, `src/lib/game/levelValidation.ts`,
`src/lib/game/levelValidation.test.ts`, `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`,
`src/lib/game/levelManager.test.ts`

1. RED — types: add `Tag`, `tags?` on `GitState`, `'tag'` to `GitVerb`, `commitId?`/`mode?`/
   `remote?`/`annotated?` to `ParsedCommand` (add all four now, per spec, even though only `message`/
   `annotated` are used by this task — avoids re-touching this interface 5 times). This is a types-only
   change, nothing to test yet.
2. RED — parser: add tests to `parser.test.ts`:
   - `parseCommand('git tag v1.0')` → `{ verb: 'tag', name: 'v1.0', annotated: false, message: undefined }`
   - `parseCommand('git tag -a v1.0 -m "Release 1.0"')` → `{ verb: 'tag', name: 'v1.0', annotated: true, message: 'Release 1.0' }`
   - Update `it('rejects unknown git verbs')`: `git push` is being removed from the "unknown" example
     list in Task 5 (when `push` becomes valid) — for *this* task, `tag` isn't unknown yet either way,
     leave that test untouched here; Task 5 handles the `git push` swap.
   Run vitest — RED (verb not yet recognized).
3. GREEN — implement the `'tag'` parse branch exactly as in the spec. Run vitest — GREEN.
4. RED — simulator: add `describe('tag')` to `simulator.test.ts`:
   - errors with no name; errors with no commits yet; errors on duplicate tag name; creates a
     lightweight tag at current head (no `message` key); creates an annotated tag with a `message`.
   Run vitest — RED (verb not wired into `applyCommand`).
5. GREEN — implement `handleTag` and wire it into `applyCommand`'s switch. Run vitest — GREEN.
6. RED — `levelValidation.ts`: add to `levelValidation.test.ts` — a level whose `objectives` includes
   `{ type: 'tagExists', name: 'v1' }` and one with `{ type: 'tagPoints', name: 'v1', commitId: 'c1' }`
   registers without throwing; a level with `initialState.tags` present and well-formed registers;
   one with a malformed tag (`commitId` not a string) throws naming the field. Run vitest — RED.
7. GREEN — add `'tag'` to `levelValidation.ts`'s `VALID_VERBS`, add `'tagExists'`/`'tagPoints'` to
   `VALID_CHECK_TYPES` with validation cases, add optional `tags` validation to `validateGitState`
   (validate only when `raw.tags !== undefined`). Run vitest — GREEN.
8. RED — `objectives.ts`/`levelManager.ts`: add the two new `ObjectiveCheck` union members, add tests
   in `levelManager.test.ts` for `checkObjective` on `tagExists` (true/false) and `tagPoints`
   (true/false-wrong-commit/false-missing-tag). Run vitest — RED (new cases don't exist / TS error on
   unreached switch member).
9. GREEN — add the two `case` arms to `checkObjective`. Run vitest — GREEN.
10. Run full suite + `pnpm run check`. Self-review the diff (small, single-mechanic). Commit:
    `feat: add lightweight and annotated git tag support`.

## Task 2 — `git cherry-pick`

**Files:** `src/lib/engine/parser.ts`, `parser.test.ts`, `simulator.ts`, `simulator.test.ts`

1. RED — parser test: `parseCommand('git cherry-pick c2')` → `{ verb: 'cherry-pick', commitId: 'c2' }`.
2. GREEN — add the parse branch (`'cherry-pick'` already in `GitVerb` from Task 1's types edit —
   confirm it's actually there; if Task 1 only added `'tag'`, add `'cherry-pick'` now).
3. RED — simulator tests in a new `describe('cherry-pick')`:
   - errors with no `commitId`; errors when `commitId` doesn't exist; errors when `commitId` is the
     current head; errors when `commitId` is an ancestor of current head; creates a new commit with
     the picked commit's message, `replayedFrom` set, correct parent, and advances the branch pointer,
     when picking a commit that exists elsewhere in the graph but isn't yet an ancestor of current
     head (e.g. picking a `feature` commit onto `main`).
4. GREEN — implement `handleCherryPick`, wire into `applyCommand`.
5. Full suite + typecheck. Self-review. Commit: `feat: add git cherry-pick`.

(No `levelValidation.ts` or `ObjectiveCheck` changes needed for this task — cherry-pick's outcome is
fully checkable via the existing `branchHead`/`commandRan` checks. `'cherry-pick'` must still be added
to `levelValidation.ts`'s `VALID_VERBS` so a `commandRan` check referencing it doesn't throw — add a
`levelValidation.test.ts` case proving a level with `{ type: 'commandRan', verb: 'cherry-pick' }`
registers cleanly, RED it first if `'cherry-pick'` isn't already in that allow-list.)

## Task 3 — `git reset` (soft / mixed / hard)

**Files:** `parser.ts`, `parser.test.ts`, `simulator.ts`, `simulator.test.ts`, `levelValidation.ts`
(`VALID_VERBS` only — no new check type needed, `branchHead`/`fileStatus` already cover reset's
effects)

1. RED — parser tests: `git reset --soft c1` / `--mixed c1` / `--hard c1` / `git reset c1` (bare,
   defaults to `mixed`) each parse to the expected `{ verb: 'reset', mode, commitId }`.
2. GREEN — implement the parse branch.
3. RED — simulator tests in `describe('reset')`:
   - errors with no `commitId`; errors when `commitId` doesn't exist; errors when `commitId` is not
     an ancestor of (or equal to) current head.
   - `--soft`: moves the branch pointer, leaves a `'staged'` file `'staged'`.
   - `--mixed` (and bare/default): moves the pointer, turns a `'staged'` file into `'modified'`,
     leaves a `'committed'` file untouched.
   - `--hard`: moves the pointer, turns both a `'staged'` and a `'modified'` file into `'committed'`.
4. GREEN — implement `handleReset`, wire into `applyCommand`.
5. RED (small) — add a `levelValidation.test.ts` case: a level with `{ type: 'commandRan', verb:
   'reset' }` registers cleanly. Confirm it fails first if `'reset'` isn't yet in `VALID_VERBS`.
6. GREEN — add `'reset'` to `VALID_VERBS`.
7. Full suite + typecheck. Self-review. Commit: `feat: add git reset with soft, mixed, and hard modes`.

## Task 4 — `git rebase` (linear replay)

**Files:** `parser.ts`, `parser.test.ts`, `simulator.ts`, `simulator.test.ts`, `levelValidation.ts`

This is the highest-risk task — re-read the spec's Scope §6 and risk check before starting.

1. RED — parser test: `parseCommand('git rebase main')` → `{ verb: 'rebase', name: 'main' }`.
2. GREEN — add the parse branch.
3. RED — simulator tests in `describe('rebase')`, one per case, named after the spec's case letters
   so the historical-bug link stays legible in the test output:
   - `'errors when the target branch does not exist'`
   - `'Case A: is a no-op when both branches are at the same commit'`
   - `'Case B: is a no-op when the target is already fully contained in the current branch'`
     (symmetric case — **this is the one shaped like the historical merge bug; do not skip it**)
   - `'Case C: fast-forwards when the current branch has no unique commits'` (current strictly
     behind target)
   - `'Case C: fast-forwards when the current branch has no commits at all yet'`
   - `'Case D: replays diverged commits on top of the target, oldest first, with new sequential ids'`
     — build a concrete 3-commit-diverged fixture, assert the exact new commit ids, messages,
     `replayedFrom` values, and parent chain, and that `branches[currentBranch]` ends at the last
     replayed commit.
4. GREEN — implement `handleRebase` per the spec's four cases, wire into `applyCommand`.
5. RED (small) — `levelValidation.test.ts`: a level with `{ type: 'commandRan', verb: 'rebase' }`
   registers cleanly (fails first without the `VALID_VERBS` entry).
6. GREEN — add `'rebase'` to `VALID_VERBS`.
7. Full suite + typecheck. **Do the self-review pass for this task specifically against the risk
   check** (re-read `handleRebase` and confirm cases A/B/C really are distinct branches in the code,
   not one condition accidentally covering two spec cases). Commit: `feat: add git rebase with
   linear commit replay`.

## Task 5 — Remotes: `git push` / `git fetch` / `git pull`

**Files:** `repo.ts` (if `remotes?`/`push`/`fetch`/`pull` weren't already added to types in Task 1 —
confirm and add if missing), `parser.ts`, `parser.test.ts`, `simulator.ts`, `simulator.test.ts`,
`objectives.ts`, `levelManager.ts`, `levelManager.test.ts`, `levelValidation.ts`,
`levelValidation.test.ts`

1. RED — parser tests:
   - Update `it('rejects unknown git verbs')`: replace the `git push` example with `git status`
     (still genuinely unsupported) — this assertion is about to become false for `push`, and this is
     the one deliberate pre-existing-test edit in this whole plan; note it in the commit message.
   - `parseCommand('git push origin main')` → `{ verb: 'push', remote: 'origin', name: 'main' }`
   - `parseCommand('git push')` → `{ verb: 'push', remote: 'origin', name: undefined }` (defaults)
   - `parseCommand('git fetch origin')` → `{ verb: 'fetch', remote: 'origin' }`
   - `parseCommand('git fetch')` → `{ verb: 'fetch', remote: 'origin' }` (default)
   - `parseCommand('git pull origin main')` → `{ verb: 'pull', remote: 'origin', name: 'main' }`
2. GREEN — add the three parse branches, and add `'push' | 'fetch' | 'pull'` to `GitVerb` if not
   already present.
3. RED — simulator tests in `describe('push')`:
   - errors when the remote doesn't exist; errors when the local branch doesn't exist.
   - first push (`remoteHead === undefined`) sets the remote branch to local head.
   - **no-op** when remote and local heads are already equal (`'Everything up-to-date.'`) — symmetric
     no-op case, same historical-bug shape, test explicitly.
   - fast-forwards the remote when local is ahead.
   - **rejects** when the remote has commits the local branch doesn't (diverged/remote-ahead) —
     the *other* direction, test explicitly, don't assume the FF test covers it.
4. GREEN — implement `handlePush`.
5. RED — simulator tests in `describe('fetch')`:
   - errors when the remote doesn't exist.
   - materializes `branches['origin/main']` (etc.) for every branch the remote has, without touching
     any existing local branch.
6. GREEN — implement `handleFetch`.
7. RED — simulator tests in `describe('pull')`:
   - errors when the remote doesn't exist.
   - fetches then fast-forwards local `main` when `origin/main` is ahead.
   - no-op when local already has everything the remote has.
   - materializes the tracking ref as a side effect (assert `branches['origin/main']` too).
8. GREEN — implement `handlePull` by composing the fetch logic with a call into the existing
   `handleMerge` against the materialized ref name (reuse, don't reimplement FF/no-op/diverged logic).
9. RED — `objectives.ts`/`levelManager.ts`: add `{ type: 'remoteBranchHead'; remote; branch; commitId }`
   to `ObjectiveCheck`; add `levelManager.test.ts` cases for `checkObjective` on `remoteBranchHead`
   (true/false/missing-remote/missing-branch).
10. GREEN — add the `case` arm to `checkObjective`.
11. RED — `levelValidation.test.ts`: `'push'`/`'fetch'`/`'pull'` in a `commandRan` check register
    cleanly; `'remoteBranchHead'` check registers cleanly; a level with `initialState.remotes`
    present and well-formed registers; malformed `remotes` (non-string leaf) throws naming the field.
12. GREEN — add the 3 verbs to `VALID_VERBS`, `'remoteBranchHead'` to `VALID_CHECK_TYPES` with a
    validation case, and optional `remotes` validation to `validateGitState` (only when
    `raw.remotes !== undefined`).
13. Full suite + typecheck. Self-review — this is the largest task, re-read the whole diff once more
    end to end. Commit: `feat: add simulated remotes with git push, fetch, and pull`.

## Task 6 — `advanced` category + lock wiring

**Files:** `src/lib/game/objectives.ts` (`LevelCategory`), `src/lib/game/levelValidation.ts`
(`VALID_CATEGORIES`), `src/lib/game/levelLock.ts` (new), `src/lib/game/levelLock.test.ts` (new),
`src/screens/LevelSelect.svelte`, `src/routes/+layout.svelte`

1. RED — `levelValidation.test.ts`: a level with `category: 'advanced'` registers cleanly (fails
   first, since `'advanced'` isn't in `VALID_CATEGORIES` yet).
2. GREEN — add `'advanced'` to `LevelCategory` and to `VALID_CATEGORIES`.
3. RED — `levelLock.test.ts` (new file) for the new pure `isLevelLocked` function:
   - a `'basics'` level is never locked.
   - a `'challenges'` level is locked when not all `'basics'` levels are completed, unlocked when
     they all are.
   - an `'advanced'` level is locked when not all `'challenges'` levels are completed, unlocked when
     they all are (**and** stays independent of whether `'basics'` is done — only the immediately
     preceding tier gates it, matching the spec's `gate` map).
4. GREEN — implement `isLevelLocked` in the new `levelLock.ts` exactly per the spec.
5. Wire `LevelSelect.svelte`: import `playerSave` (`$playerSave`) and `isLevelLocked`; for each
   level, if locked, render a disabled button with a 🔒 prefix and a generic "Completá todos los
   niveles de `<requiredCategory>` para desbloquear" line instead of the real description, no
   `onclick`. Add `loadFromStorage()` call in `+layout.svelte` alongside the existing
   `registerAllLevels()` call so `playerSave` reflects real saved state (this file currently calls
   neither). No test for the `.svelte` file itself (no component-testing infra in this repo, matches
   existing convention — see spec §10); the gating logic itself is fully covered by `levelLock.test.ts`.
6. Full suite + typecheck. Manually sanity-check by reasoning through the code (or `pnpm dev` if
   quick) that `LevelSelect` still renders all 8 existing levels unlocked-by-default behavior
   unchanged (no saved progress → `basics` unlocked, `challenges`/`advanced` locked — this *is* a
   behavior change from today's "everything always unlocked," which is the intended fix, not a
   regression; call it out in the commit body).
7. Self-review. Commit: `feat: wire basics/challenges/advanced level-tier locking into LevelSelect`.

## Task 7 — Author 10 `advanced` levels

**Files:** `src/levels/advanced-01.json` … `advanced-10.json` (new), `src/levels/index.ts`,
`src/levels/index.test.ts`

1. Before writing final JSON: for each level, write its reference command solution and run it
   through the real `parseCommand`/`applyCommand` pair (a throwaway script or a temporary test) to
   read off the exact resulting commit ids / branch heads / remote state — do not hand-calculate.
   Delete/don't commit the throwaway script; the *levels* are the deliverable.
2. Write the 10 level JSON files per the spec's Scope §12 list (topics, titles, descriptions,
   `initialState`, `objectives` with verified `commitId`s, `hints` as a full step-by-step solution
   matching this repo's existing convention, `maxCommands` set to the exact reference-solution
   length), each `"category": "advanced"`.
3. RED — `index.test.ts`: extend its "registers every level without throwing" (or equivalent)
   assertion to cover the 10 new modules; add/extend a count assertion expecting 18 total levels.
   Wire the 10 new imports into `RAW_LEVELS` in `index.ts`. Run — should go GREEN immediately since
   registration is the same path already exercised by the existing 8 (if it doesn't, a level JSON has
   a validation problem — fix the JSON, not the validator).
4. Run the full suite + typecheck; specifically confirm all **18** levels register (8 old + 10 new)
   and the 8 pre-existing level JSON files are byte-for-byte untouched (`git diff --stat` should show
   only new files touching `src/levels/`, plus the `index.ts` import list).
5. Self-review: re-read each new level's objectives against its `initialState` once more for
   solvability (a bad `commitId` in an objective is a silent design bug, not a thrown error — nothing
   in `levelValidation.ts` can catch "this level is unsolvable," only "this level is malformed").
6. Commit: `feat: add 10 advanced levels teaching tag, cherry-pick, reset, rebase, and remotes`.

## Task 8 — Final verification and push

1. `pnpm exec vitest run` — 0 failures, count strictly greater than the 114 baseline.
2. `pnpm run check` — `0 ERRORS`.
3. Confirm `git log --oneline` shows one commit per task above (no squashing needed, but no stray
   unrelated diffs either — check `git status` is clean before each commit throughout, not just now).
4. `git push origin master`.
5. Write the final report per the parent task's instructions (status, mechanics added, level count,
   test/typecheck results, the two risk-check outcomes, commit count + SHAs, push confirmation, any
   concerns).
