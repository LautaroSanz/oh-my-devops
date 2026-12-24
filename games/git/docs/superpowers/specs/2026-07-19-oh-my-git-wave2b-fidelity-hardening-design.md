---
tags: [spec, oh-my-git, wave2b-fidelity-hardening]
fecha: 2026-07-19
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-git — Wave 2b: Fidelity & Verification Hardening

## Context

Wave 2a (domain depth: `tag`, `cherry-pick`, `reset`, `rebase`, simulated remotes — 8→18 levels) shipped
and was reviewed. Its own design doc closed with a clean risk check, but risk checks describe what a
change touched, not what a fresh read of the *whole* engine would find. This document is the fresh
pass: every file in `src/lib/engine/`, `src/lib/game/`, `src/lib/gamification/`, `src/lib/stores/`,
`src/levels/*.json`, and the two screen components was read in full, not just the files Wave 2a's diff
touched. Unlike Wave 2a (and unlike the sibling `oh-my-kube` project's Wave 1→2a arc), this is **not**
about new mechanics, verbs, or levels — it is the fidelity/realism hardening pass `oh-my-kube` ran as
its own Wave 2b, adapted to what this audit actually found in the git domain rather than Kubernetes.

Three questions framed the audit, and each is answered below with file:line evidence, not assumption:

### 1. Is the historical merge-bug shape (missing symmetric no-op case) still fully covered in `merge`/`rebase`/`cherry-pick`?

Re-read fresh, not assumed from Wave 2a's own risk check. `handleMerge` (`src/lib/engine/simulator.ts:106-137`),
`handleRebase` (`:222-279`), and `handleCherryPick` (`:163-193`) were each re-traced by hand against
their full `describe` blocks in `simulator.test.ts` (114 pre-Wave-2a tests, now 203 total). Findings:

- `handleMerge`: both no-op directions (identical heads; target contained in current) are present and
  tested (`simulator.test.ts:144-167`), plus the empty-current-branch fast-forward edge Wave 2a added
  (`:189-198`). No regression found.
- `handleRebase`: Case A (identical) and Case B (target contained in current — the direct analogue of
  the historical bug) are separate, independently-tested branches (`:235-244`, tests at
  `simulator.test.ts:390-414`). Case D's replay-boundary walk (`:257-263`) was re-derived by hand against
  a 4-commit fixture (`c1←c2` on `main`, `c1←c3←c4` on `feature`) and matches the test at `:442-461`
  exactly. No regression found.
- `handleCherryPick`: the "already an ancestor" guard (`:174-180`) correctly covers both "is the exact
  head" and "is a deeper ancestor" (tests at `simulator.test.ts:258-274`). Re-traced what happens when
  cherry-picking the same original commit twice in a row (not currently tested): the second pick is not
  rejected, because the new replayed commit's parent chain does not include the original id — this
  matches real `git cherry-pick`, which allows repeat picks (each is evaluated as an independent diff
  application), so this is confirmed *correct*, not a gap, and is not added as a new test (it doesn't
  change any code path — see "Explicitly out of scope").

  **Conclusion: no merge/rebase/cherry-pick regression found.** The Wave 2a fix and its extensions
  hold up under a fresh, independent re-trace.

### 2. Does the basics→challenges→advanced lock chain actually work, verified end to end?

The Wave 2a design doc's own risk finding #3 (`docs/superpowers/specs/2026-07-19-oh-my-git-wave2a-domain-depth-design.md`,
Scope §10) states plainly: *"no Svelte component-testing infra exists in this repo and this document
doesn't add any"* — the lock was wired into `src/screens/LevelSelect.svelte` (confirmed present: it
imports `playerSave` and `isLevelLocked`, computes `{@const locked = isLevelLocked(...)}` per level, and
sets `disabled={locked}` with a 🔒 prefix) and the gating predicate itself is unit-tested in
`src/lib/game/levelLock.test.ts` (4 cases, all passing) — but **the wiring itself was never exercised
by an automated test that renders the component and reads the real DOM**. `+layout.svelte` was checked
and does call both `registerAllLevels()` and `loadFromStorage()` (`src/routes/+layout.svelte:7-8`), so
the plumbing that would make this work in the real app is present — but "present in the source" and
"verified by a test that would fail if it silently broke" are different claims, and only the first one
was true going into this audit.

**Conclusion: this is a real, explicitly-flagged verification gap.** Closing it does not mean writing
another test of `isLevelLocked` (already covered) — it means rendering the actual `.svelte` component
and asserting on the resulting DOM, which no test in this repo does yet for *any* component.

### 3. Does per-verb output formatting genuinely resemble real git, or is any of it generic/placeholder-ish?

Every `CommandResult.output` string in `simulator.ts` was compared against real `git`'s actual output,
verified empirically (a scratch local repo, real `git` binary, not recalled from memory) rather than
assumed. Full transcript of the verification commands is not reproduced here; the substantive findings:

- `checkout`, `merge`'s "Already up to date.", `add`'s pathspec error, and `commit`'s `[branch id] msg`
  already match real git closely. No action.
- **`handleReset` (`simulator.ts:195-220`) uses one generic templated message for all three modes**:
  `` `HEAD is now at ${cmd.commitId} (${mode} reset).` ``. Real git's three modes have three genuinely
  different, well-known conventions, confirmed empirically: `--soft` prints **nothing**; `--mixed`
  (and bare `git reset`) prints `Unstaged changes after reset:` followed by one `M\t<path>` line per
  file that left the index, *only when at least one file actually did*; `--hard` prints
  `HEAD is now at <id> <first line of the target commit's message>`. This is the clearest instance of
  the "generic/placeholder output" pattern the audit was looking for — one templated sentence standing
  in for three conventions that real git deliberately keeps distinct.
- **`handlePush` (`:281-318`) uses three internally-inconsistent templates across its three outcomes**,
  confirmed by reading the function's three `return` statements side by side: the reject path already
  writes `${branch} -> ${branch}` (plain branch names, matching real git); the *first-push* path writes
  `${branch} -> ${remote}/${branch}` (a "remote/" prefix real git's own push-confirmation line never
  uses — that prefix is a local remote-tracking-ref convention, not a push-confirmation one); the
  *fast-forward* path abandons the arrow convention entirely for an unrelated sentence,
  `` `Pushed ${branch} to ${remote}: ${remoteHead}..${localHead}` ``. Three shapes for three closely
  related outcomes of the same command is exactly the "internally-inconsistent messages between related
  code paths" pattern named in this wave's brief — verified empirically against real `git push` output
  for all three cases (new branch, fast-forward, rejected).
- **`handleRebase`'s Case A/B no-op message** (`:236`, `:243`) reads `'Current branch is already up to
  date.'` — real git's actual wording (verified empirically) is `` `Current branch ${branch} is up to
  date.` `` (names the branch, no "already"). `handleMerge`'s equivalent no-op message already matches
  real git's `'Already up to date.'` exactly, so today the two commands use two different phrasings for
  conceptually the same situation — a smaller instance of the same internal-inconsistency pattern.
- `tag`/`branch`'s "created" acknowledgements, and `cherry-pick`'s `[branch id] msg (cherry picked from
  X)` line, are deliberate feedback-for-otherwise-silent-commands choices, established consistently
  since the Wave 1 MVP design and re-confirmed empirically as a genuine, intentional divergence (real
  `git add`/`git branch`/`git tag` are silent on success) — not an accident, and not touched here.
- `log`'s `<id> <message>` one-line-per-commit format was checked against both `git log` (verbose,
  Author/Date per commit) and `git log --oneline` (hash + message only, no date). It matches the
  `--oneline` shape, which is the honest option given this engine has no author/date model at all —
  not a gap.

## Scope

### 1. `nextCommitId` — remove a latent phantom-collision risk

`src/lib/engine/simulator.ts:7-9`:
```ts
function nextCommitId(commits: Record<string, Commit>): string {
  return `c${Object.keys(commits).length + 1}`
}
```
This assumes `commits` is always a contiguous `c1..cN` set matching its own size. That invariant holds
for all 18 shipped levels today (verified by inspection of every `initialState.commits` object in
`src/levels/*.json`) and is preserved by every existing operation (`commit`/`cherry-pick`/`rebase` only
ever *add* entries, never remove or renumber — confirmed by re-reading all three handlers). But nothing
in `levelValidation.ts` enforces this contiguity for level authors, so a future level seeded with a
gap (e.g. `{ c1, c3 }`, count 2) would make the *next* real commit compute `"c3"` and silently overwrite
the existing `c3` entry — an unreachable-today, genuinely wrong "phantom collision" class of bug in a
primitive shared by three verbs. This is a one-line, zero-behavior-change-for-any-contiguous-state fix:
derive the next id from the highest existing numeric suffix instead of the count.

```ts
function nextCommitId(commits: Record<string, Commit>): string {
  const maxN = Object.keys(commits).reduce((max, id) => {
    const n = Number(id.slice(1))
    return Number.isFinite(n) && n > max ? n : max
  }, 0)
  return `c${maxN + 1}`
}
```
Produces the identical id for every currently-contiguous state (all 18 levels, every existing test
fixture), and the correct id for a hypothetical gapped state. New test: a hand-built gapped commit map
(`{ c1, c3 }`) followed by a commit produces `"c4"`, not `"c3"`.

### 2. `git reset` — three real per-mode messages instead of one generic template

`src/lib/engine/simulator.ts:195-220`. Replace the single `HEAD is now at ${commitId} (${mode} reset).`
with:
- `--soft`: `output: ''` (matches real git's silence; the terminal already renders an empty
  `result.output` as a blank line before the next prompt via `term.writeln(result.output)` in
  `Terminal.svelte`, which is exactly how a real terminal shows a silent command — no UI change needed).
- `--mixed` (default, including the bare `git reset <id>` form): collect the paths that transition
  `'staged'` → `'modified'` as part of this reset (the same set the existing logic already computes);
  if that set is non-empty, output `` `Unstaged changes after reset:\n${paths.map(p => `M\t${p}`).join('\n')}` ``;
  if empty (nothing was staged), output `''` — matching real git's behavior of printing nothing at all
  when there is nothing to report (verified empirically: `git reset` with no staged changes produces no
  output).
- `--hard`: `` `HEAD is now at ${commitId} ${state.commits[commitId].message}` `` — this engine's commit
  messages are always single-line, so no truncation logic is needed to match real git's "first line
  only" behavior.

This is a "status-level, not content-level" formatting change only — the same simplification class
`add`/`commit` already use per the Wave 2a design doc — mapped onto the *existing* file-status
transitions the handler already computes; no new state is introduced.

### 3. `git push` — one consistent, real-git-shaped message for all three outcomes

`src/lib/engine/simulator.ts:281-318`. Replace the three inconsistent templates with one shared shape,
`` `To ${remote}\n <marker>` ``, matching real git's two-line push confirmation (verified empirically):
- new branch: `` `To ${remote}\n * [new branch]      ${branch} -> ${branch}` `` (drops the incorrect
  `${remote}/${branch}` right-hand side).
- fast-forward: `` `To ${remote}\n   ${remoteHead}..${localHead}  ${branch} -> ${branch}` `` (replaces
  the unrelated "Pushed X to Y" sentence with real git's `<old>..<new>  branch -> branch` line).
- rejected: unchanged in spirit, restated in the same shared shape for consistency:
  `` `To ${remote}\n ! [rejected]        ${branch} -> ${branch} (non-fast-forward, fetch first)` `` (this
  path already used plain `branch -> branch`; only the added `To ${remote}` header line is new here).

`'Everything up-to-date.'` (the no-op case) is untouched — it already matches real git's message
closely and isn't part of the three-different-templates inconsistency this fix targets.

### 4. `git rebase`'s no-op message — match real git's wording, align with `merge`'s equivalent case

`src/lib/engine/simulator.ts:236,243`: both Case A and Case B currently return
`'Current branch is already up to date.'`. Change to `` `Current branch ${state.currentBranch} is up to
date.` `` — matches real git's verified wording and removes the phrasing mismatch against `merge`'s
already-correct `'Already up to date.'` for the equivalent situation. (Case C's fast-forward message and
Case D's "Rebased N commit(s)..." message are intentionally **not** changed — see "Explicitly out of
scope".)

### 5. Close the lock-chain verification gap with a real, DOM-level component test

New file `src/screens/LevelSelect.test.ts`. This repo has no Svelte-component-testing precedent, so this
adds the minimum needed, following the officially-documented Svelte 5 + Vitest pattern (`mount`/`unmount`
from `'svelte'`, `// @vitest-environment jsdom` file-level pragma — the exact same per-file opt-in
`player.test.ts` already uses, not a global environment change):

- `vitest.config.ts` gains the `@sveltejs/vite-plugin-svelte` plugin (already an installed
  `devDependency`, currently unused by the vitest config — only `vite.config.js`'s `sveltekit()` uses it
  today) so `.svelte` files can be transformed in tests, plus `resolve: { conditions: ['browser'] }` so
  Svelte resolves its client-side (DOM-producing) entry point under Vitest's Node-hosted jsdom
  environment instead of its SSR entry point. Both are additive to the existing config (`test.include`
  untouched) and scoped to this file only — `vite.config.js` (used by `vite dev`/`vite build`) is not
  touched, so the real app's dev/build/preview behavior cannot regress from this change.
- The new test registers three minimal fixture levels (one per category), drives `playerSave` through
  the three progress states that matter (empty; basics done; basics+challenges done), mounts the real
  `LevelSelect.svelte`, and asserts directly on the rendered `<button>` elements' `disabled` property and
  🔒-prefixed text — i.e., it exercises the exact code path a player's browser runs, not a re-test of
  `isLevelLocked` (already covered elsewhere).

## Explicitly out of scope

- **A synthetic "relative time" / simulated-clock concept** (the sibling `oh-my-kube` project's Wave
  2b-ii). Investigated and rejected, not merely skipped for time: `oh-my-kube`'s case existed because
  `kubectl get`'s `AGE` is a real, literal, constantly-visible column name that was present but
  permanently stuck at `0s` — a visibly broken real field. `oh-my-git` has no equivalent surface. There
  is no `status`/`show`/`branch -v` verb in this engine (all deliberately out of scope, Wave 2a and
  earlier) to hang a timestamp or age column off of, and adding one would itself be a new verb, which
  this wave is explicitly not about. The one place a timestamp *could* attach — `git log`'s one-line
  output — was deliberately built to match real `git log --oneline`'s shape, and real `--oneline` shows
  **no date at all** (only the full, verbose `git log` format does, verified empirically above); bolting
  a synthetic "N commands ago" annotation onto the `--oneline`-shaped format would make it *less* faithful
  to the real convention it already matches, not more. A "commands ago" unit also has no real-git
  analogue to be faithful to — it would be invented vocabulary, not a realism fix. Conclusion: decorative
  noise with no teaching value for this specific engine; skipped.
- **`handleRebase`'s Case C (fast-forward) and Case D (replay) messages.** Real git's actual final-line
  wording for both is the same generic `` `Successfully rebased and updated refs/heads/${branch}.` ``
  (verified empirically) — real git's *only* place a replayed-commit-count appears is a transient,
  carriage-return-overwritten `Rebasing (i/n)` progress line, not retained in any real terminal's
  scrollback. This engine's terminal has no equivalent transient-progress channel, so Case D's current
  message (`` `Rebased ${n} commit(s) onto "${target}" (now at ${parentId}).` ``) is *more* informative
  than real git's static output would be, not less — matching real git's terse final line exactly here
  would remove genuinely useful, currently-working feedback for a net fidelity loss. Left unchanged.
- **`git tag <name> <commitId>` (tagging an arbitrary commit, not just current HEAD).** Real git
  supports this; this engine's `handleTag` only tags the current branch head, a documented Wave 2a
  simplification. Extending it is a capability change to an existing mechanic, not a formatting fix —
  out of scope for a non-mechanic-adding wave.
- **`fetch`'s and `pull`'s output messages** (`'Fetched from ${remote}.'`, and `pull`'s reuse of
  `merge`'s output). Real `git fetch` output is dominated by object-counting/transfer noise this engine
  has no model for (no object graph size, no network transfer simulation) — inventing plausible-looking
  numbers would be decorative noise, not realism. Left unchanged.
- **Any other command's success-message wording** (`add`, `branch`, `tag`, `checkout`, `commit`,
  `cherry-pick`, `merge`'s fast-forward line, `'Everything up-to-date.'`). Re-verified empirically
  during this audit and found to already either match real git closely or reflect the established,
  deliberate "give feedback where real git is silent" pedagogical choice from the Wave 1 MVP design.
  Touching these would be scope creep with no corresponding finding.
- **Any change to level JSON content**, and **any new `GitVerb` or `ObjectiveCheck` variant**. This wave
  is cosmetic/hardening only.

## Risk check

Every `ObjectiveCheck` variant (`src/lib/game/objectives.ts:5-13`: `fileStatus`, `branchExists`,
`currentBranch`, `branchHead`, `commandRan`, `tagExists`, `tagPoints`, `remoteBranchHead`) was re-read
against `checkObjective` (`src/lib/game/levelManager.ts:5-30`): every single variant reads
`GitState` fields (`files`, `branches`, `currentBranch`, `tags`, `remotes`) or `ParsedCommand` fields
(`verb`, `name`) from the already-applied state — **none reads `CommandResult.output`**. This was
confirmed by grep (no `.output` reference anywhere in `objectives.ts`/`levelManager.ts`/`levelValidation.ts`),
not assumed. Therefore:

- The `reset`/`push`/`rebase` message rewrites (Scope §2-4) touch only `CommandResult.output` strings —
  zero risk to any objective, in any of the 18 shipped levels, by construction.
- The `nextCommitId` fix (Scope §1) produces byte-identical ids for every currently-contiguous commit
  map — verified by inspection that all 18 levels' `initialState.commits` are contiguous `c1..cN` sets
  — so no shipped level's `branchHead`/`tagPoints`/`remoteBranchHead` expected `commitId` values change.
- The `vitest.config.ts` change (Scope §5) only affects the test runner; `vite.config.js` (the file
  `vite dev`/`vite build`/`vite preview` actually use) is untouched, so the shipped app's runtime
  behavior — including `LevelSelect.svelte`'s actual rendering — cannot regress from a test-tooling
  change.

**Empirical re-verification required during implementation** (not assumed from this document): after
each task, run the full suite, run `pnpm run check`, and re-run `src/levels/index.test.ts`'s full
scripted-solution replay for all 18 levels (it already asserts registration count and replays each
level's real solution through `parseCommand`/`applyCommand`, then checks every objective) to confirm
none of the four `CommandResult.output`/`nextCommitId` changes above altered any level's pass/fail
outcome.

## Next step

Implementation plan: `docs/superpowers/plans/2026-07-19-oh-my-git-wave2b-fidelity-hardening-plan.md`.
