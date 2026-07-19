---
tags: [plan, oh-my-git, wave2b-fidelity-hardening]
fecha: 2026-07-19
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-git — Wave 2b: Fidelity & Verification Hardening — Implementation Plan

Spec: `docs/superpowers/specs/2026-07-19-oh-my-git-wave2b-fidelity-hardening-design.md`. Read it first —
this plan assumes its findings and per-fix rationale are already decided.

## Global Constraints (apply to every task below)

1. **Cosmetic/hardening only.** No new `GitVerb`, no new `ObjectiveCheck` variant, no level JSON edits,
   no new command mechanics. If a task seems to need one, stop — it's out of this wave's scope.
2. **Zero edits to any of the 18 shipped level JSON files.**
3. **After every task:** run `pnpm exec vitest run` (expect 0 failures, count only growing) and
   `pnpm run check` (expect `0 ERRORS`), AND run `pnpm exec vitest run src/levels/index.test.ts`
   specifically to re-confirm all 18 levels register and every scripted solution still satisfies all
   its objectives unchanged (the spec's risk check requires this be re-verified empirically per task,
   not assumed once at the end).
4. **Commit style:** conventional commits (`feat:`/`fix:`/`test:`), one per task, matching this repo's
   existing `git log` convention.
5. **TDD:** RED (failing test against real git-verified expected output) → GREEN (implement) → confirm
   full suite + level-solvability green → commit.

---

## Task 1 — `nextCommitId` phantom-collision fix

**Files:** `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`

1. RED: add a test (new `describe('nextCommitId behavior', ...)` or inline in an existing `describe`)
   that builds a state with a *gapped* commit map (`{ c1: {...}, c3: {...} }`, current branch head
   `c3`) and asserts that committing a staged file produces a new commit keyed `"c4"`, not `"c3"`
   (which would silently clobber the existing `c3` entry under the current count-based logic). Run —
   confirm RED (current code produces `"c3"`).
2. GREEN: replace `nextCommitId`'s body with the max-numeric-suffix derivation from the spec. Run —
   GREEN.
3. Run the full suite + `pnpm run check` + `index.test.ts` level-solvability replay — confirm all
   pre-existing tests and all 18 levels are unaffected (every shipped level's commit map is contiguous,
   so this must produce byte-identical ids for all of them).
4. Commit: `fix: derive the next commit id from the highest existing suffix, not the commit count`.

## Task 2 — `git reset` per-mode output messages

**Files:** `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`

1. RED: in the existing `describe('reset')` block, add/replace assertions for `result.output`:
   - `--soft` → `expect(result.output).toBe('')`.
   - `--mixed` with a staged file present → `expect(result.output).toBe('Unstaged changes after reset:\nM\ta.txt')`.
   - `--mixed`/bare with **no** staged file transitioning → `expect(result.output).toBe('')`.
   - `--hard` → `expect(result.output).toBe('HEAD is now at c1 first')` (using the existing
     `twoCommitState` fixture's `c1` message, `'first'`).
   Run — confirm RED against the current generic template.
2. GREEN: implement the three-branch output logic in `handleReset` exactly per the spec (soft: `''`;
   mixed: conditional `Unstaged changes after reset:` + `M\t<path>` lines from the paths already being
   transitioned `staged`→`modified`; hard: `HEAD is now at <id> <target commit's message>`). Do not
   change any of the existing file-status-transition logic, only the `output` string construction.
   Run — GREEN.
3. Full suite + typecheck + level-solvability replay (no `ObjectiveCheck` reads `output`, so this must
   be a no-op for all 18 levels — confirm empirically, don't just cite the spec's risk check).
4. Commit: `fix: give git reset three real per-mode output messages instead of one generic template`.

## Task 3 — `git push` unified, real-git-shaped output messages

**Files:** `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`

1. RED: in the existing `describe('push')` block, add/replace `result.output` assertions:
   - first push (new branch) → `expect(result.output).toBe('To origin\n * [new branch]      main -> main')`.
   - fast-forward → `` expect(result.output).toBe(`To origin\n   c1..c2  main -> main`) `` (using the
     existing fixture's `c1`/`c2` ids).
   - rejected → `` expect(result.output).toBe(`To origin\n ! [rejected]        main -> main (non-fast-forward, fetch first)`) ``.
   Run — confirm RED against the current three-inconsistent-templates code.
2. GREEN: implement the one shared `To ${remote}\n <marker-line>` shape for all three outcomes exactly
   per the spec (drop the `${remote}/${branch}` right-hand side on the new-branch case; replace the
   "Pushed X to Y" sentence on the fast-forward case; restate the already-correct rejected case in the
   same shared shape). Leave the `'Everything up-to-date.'` no-op message untouched. Run — GREEN.
3. Full suite + typecheck + level-solvability replay (`advanced-08`/`advanced-09`/`advanced-10` exercise
   push — confirm their objectives, which check `remoteBranchHead`/state, not `output`, still pass).
4. Commit: `fix: unify git push output into one consistent, real-git-shaped message`.

## Task 4 — `git rebase` no-op message wording

**Files:** `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`

1. RED: in the existing `describe('rebase')` block, add `result.output` assertions for Case A and
   Case B: `` expect(result.output).toBe('Current branch main is up to date.') `` (using each test's
   existing `currentBranch: 'main'` fixture). Run — confirm RED against today's
   `'Current branch is already up to date.'`.
2. GREEN: update both return statements to `` `Current branch ${state.currentBranch} is up to date.` ``.
   Do not touch Case C's or Case D's messages (explicitly out of scope per the spec). Run — GREEN.
3. Full suite + typecheck + level-solvability replay (`advanced-07`/`advanced-10` exercise rebase's
   Case D path, unaffected by this Case A/B-only change — confirm empirically).
4. Commit: `fix: match git rebase's no-op message wording to real git and to merge's equivalent case`.

## Task 5 — Svelte component-testing infra + lock-chain end-to-end test

**Files:** `vitest.config.ts`, `src/screens/LevelSelect.test.ts` (new)

1. Update `vitest.config.ts`: add the `svelte()` plugin from `@sveltejs/vite-plugin-svelte` (already a
   `devDependency`) to `plugins`, and add `resolve: { conditions: ['browser'] }`. Do **not** touch
   `vite.config.js`. Run the existing full suite first, before adding any new test — confirm all 203
   pre-existing tests still pass with this config change alone (proves the change is inert for every
   non-Svelte-importing test file).
2. RED: write `src/screens/LevelSelect.test.ts` with the `// @vitest-environment jsdom` pragma
   (matching `player.test.ts`'s existing convention). Register three minimal fixture levels (one
   `basics`, one `challenges`, one `advanced`, distinct ids not colliding with any other test file's
   registrations — module registry is fresh per test file). For each of the three progress states
   (no progress; basics completed; basics+challenges completed), set `playerSave` directly, `mount`
   the real `LevelSelect.svelte` to `document.body`, and assert on the real rendered `<button>`
   elements:
   - no progress: basics button `disabled === false`; challenges and advanced buttons
     `disabled === true` and their text includes `'🔒'`.
   - basics completed: challenges button now `disabled === false` and its text no longer includes
     `'🔒'`; advanced still `disabled === true`.
   - basics + challenges completed: advanced button now `disabled === false`.
   Unmount and clear `document.body` between tests (`afterEach`). Run — confirm RED first if the
   plugin/config isn't wired correctly (import failure) or, once import succeeds, GREEN immediately
   (since the underlying wiring already exists per the Wave 2a work) — either way, verify by actually
   running it, do not assume.
3. If step 2 goes green on the first real attempt (expected, since the lock wiring itself already
   exists and is correct — this task is closing a *verification* gap, not fixing a behavior bug),
   confirm this explicitly in the commit message rather than treating it as suspicious: the point of
   this task is that the test now exists and would catch a future regression, not that it was red
   first for a code reason.
4. Full suite + typecheck (`svelte-check` must also pass against the new `.test.ts` file) +
   level-solvability replay.
5. Commit: `test: add end-to-end DOM verification for the basics/challenges/advanced lock chain`.

## Task 6 — Final verification and push

1. `pnpm exec vitest run` — 0 failures, count strictly greater than the 203 baseline.
2. `pnpm run check` — `0 ERRORS`.
3. `pnpm exec vitest run src/levels/index.test.ts` one final time — 18 levels registered, all scripted
   solutions pass.
4. `git status` clean, `git log --oneline` shows one commit per task above.
5. `git push origin master`.
6. Write the final report per the parent task's instructions.
