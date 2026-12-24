---
tags: [spec, oh-my-git, wave2a-domain-depth]
fecha: 2026-07-19
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-git — Wave 2a: Domain Depth (tag, cherry-pick, reset, rebase, remotes)

## Context

`oh-my-git` finished Wave 1 (progression/engagement: achievements, star scoring, save/load via
`localStorage`, incremental hints, a `basics`/`challenges` category on `Level`) with 8 levels (4
`basics` + 4 `challenges`). The engine (~536 lines total across `repo.ts`/`parser.ts`/`simulator.ts`)
simulates the real git grammar `add`/`commit`/`branch`/`checkout`/`merge`/`log` over a deterministic
commit graph: sequential integer-like ids (`c1`, `c2`, …), no hashes, no timers, no `Math.random()`.
Every commit has exactly one parent (or `null`) — `merge` never creates a merge commit, it only
fast-forwards a branch pointer, and explicitly refuses to merge diverged branches ("not supported in
this MVP", see the Wave 1/MVP design docs).

This document covers Wave 2a: domain depth. It adds five new git mechanics on top of the existing
engine and 10 new levels (category `advanced`) that teach them, gated behind completing all 4
`challenges` levels.

### Repo audit findings that shape this design

**1. The historical merge bug is fixed and still correct; the fix's *shape* is the actual risk for
new merge-adjacent mechanics.** The hub roadmap notes a real bug found during this project's
original build: "lógica de merge incompleta en oh-my-git (faltaba el caso simétrico de 'ya está al
día')". Reading `handleMerge` in `src/lib/engine/simulator.ts` (lines 106–137) today, and running the
existing `simulator.test.ts` suite (`describe('merge')`, 5 cases), confirms all of the branches that
apply to this engine's actual scope are present and passing:

  - fast-forward one way (current behind target) — tested, passes.
  - **the symmetric already-up-to-date case (target behind/equal to current, i.e. target is an
    ancestor of current)** — this is the exact case the roadmap note says was originally missing —
    tested (`'is a no-op when the target branch is already fully contained in the current branch'`),
    passes, and asserts the pointer does *not* move.
  - identical heads (trivial no-op) — tested, passes.
  - diverged branches — tested, correctly rejected with an error (by design; see below).
  - missing target branch — tested, correctly rejected.

  I added one additional regression test (`'fast-forwards when the current branch has no commits
  yet'`) for an edge path that was reachable in the code (falls through to the final `return` when
  `currentHead` is `undefined`) but had no explicit test — it passes against the unmodified code,
  confirming the fall-through behavior is correct, not accidental.

  Real three-way merge and conflict resolution are **not** part of this fix-check's scope: they were
  never implemented (documented MVP limitation, "Merges no fast-forward — sigue sin soportarse"), so
  their absence is a known, intentional limitation, not a regression. `rebase` (below) is this
  engine's first real answer to reconciling diverged branches — via linear replay, not a 3-way merge.

  **The actual lesson this history teaches for Wave 2a:** any new fast-forward-shaped operation
  (`rebase`, `push`) must independently re-derive and test its own two symmetric no-op cases — "our
  side already contains theirs" and "their side already contains ours" — rather than assuming one
  no-op check covers both directions. Every new mechanic below that has this shape gets explicit
  tests for both directions (see Scope §4 and §6).

**2. `levelValidation.ts`'s field-stripping failure class does *not* exist in this repo — but a
different, real plumbing risk does, and it is just as load-bearing.** `assertValidLevel` (in
`src/lib/game/levelValidation.ts`) validates each field of `raw` by hand but returns `raw as unknown
as Level` at the very end — it does **not** reconstruct a literal `{ id: raw.id, title: raw.title,
... }` object. This means a new *optional* field added to `Level`/`GitState` would technically survive
even without any validator change (silent-stripping is not the risk here).

  The real risk is the opposite direction and louder, not quieter: `validateObjectiveCheck` has a
  fixed `VALID_CHECK_TYPES` allow-list and rejects (throws `LevelValidationError`) any `check.type`
  not in it, and separately validates `commandRan.verb` against its own local `VALID_VERBS` copy
  (independent from `parser.ts`'s `VALID_VERBS`). **Any new `ObjectiveCheck` variant or any new
  `GitVerb` used in a `commandRan` check will make every level that uses it fail to register at all**
  (thrown at `registerLevel` time, i.e. at app startup) unless both allow-lists are updated in the
  same task that introduces the new type/verb. This is a hard requirement for every task below, not
  just a nice-to-have — see the Global Constraints section of the implementation plan.

**3. There is no enforced `basics` → `challenges` UI lock today, despite Wave 1's own design doc
describing one.** `src/screens/LevelSelect.svelte` renders `getAllLevels()` unconditionally — no
import of `playerSave`, no lock/disabled logic, no lock icon. `PlayerStats`/`achievements.ts`/
`scoring.ts`/`player.ts` are fully implemented and unit-tested, but never wired into any Svelte
screen (`+page.svelte`/`+layout.svelte` don't call `loadFromStorage()` either, and there is no
`Onboarding.svelte`). This is a real gap relative to Wave 1's own (approved) design doc, not a
gap introduced by this document.

  **Decision:** implementing a `challenges` → `advanced` lock while leaving `basics` → `challenges`
  permanently unlocked would be inconsistent (the newest tier would be the *only* gated one) and
  would contradict the very pattern this document is asked to extend "one tier further." Wave 2a
  therefore does the minimal wiring needed for **both** gates to actually work, using exactly the
  mechanism Wave 1 already designed (a pure predicate, category-based, no per-level `unlocks` chain)
  — not a new mechanism, and not a general Wave 1 UI retrofit (achievements strip, onboarding, and
  `loadFromStorage()`-on-mount remain explicitly out of scope; see below).

## Scope

### 1. Engine types (`src/lib/engine/repo.ts`) — additive only

```ts
export type FileStatus = 'untracked' | 'staged' | 'committed' | 'modified'

export interface Commit {
  id: string
  message: string
  parent: string | null
  /** Set when this commit was created by replaying another commit's message
   *  elsewhere in the graph (`cherry-pick`, or a `rebase` replay). Optional,
   *  purely informational — no existing code reads it. */
  replayedFrom?: string
}

export interface Tag {
  name: string
  commitId: string
  /** Present only for annotated tags (`git tag -a`). */
  message?: string
}

export interface GitState {
  files: Record<string, FileStatus>
  commits: Record<string, Commit>
  branches: Record<string, string>
  currentBranch: string
  /** Lightweight/annotated tags, keyed by tag name. Optional — absent/`{}` on
   *  every level that doesn't use tags (all 8 existing levels). */
  tags?: Record<string, Tag>
  /** Simulated remotes: remote name -> (branch name -> commit id). Optional —
   *  absent/`{}` on every level that doesn't use remotes. A remote must be
   *  pre-seeded in `initialState.remotes` (no `git remote add` verb — see
   *  "Explicitly out of scope"). */
  remotes?: Record<string, Record<string, string>>
}

export type GitVerb =
  | 'add' | 'commit' | 'branch' | 'checkout' | 'merge' | 'log'
  | 'tag' | 'cherry-pick' | 'reset' | 'rebase' | 'push' | 'fetch' | 'pull'

export interface ParsedCommand {
  verb: GitVerb
  path?: string
  message?: string
  name?: string
  /** commit id argument: `cherry-pick <commitId>`, `reset [mode] <commitId>`,
   *  or the target commit of an annotated/lightweight tag (defaults to the
   *  current branch head when omitted, exactly like real `git tag`). */
  commitId?: string
  /** `reset` mode; defaults to `'mixed'` when `--soft`/`--hard` are absent,
   *  matching real `git reset`. */
  mode?: 'soft' | 'mixed' | 'hard'
  /** remote name for `push`/`fetch`/`pull`; defaults to `'origin'` when
   *  omitted, matching real git's common-case default. */
  remote?: string
  /** true for `git tag -a`. */
  annotated?: boolean
}

export interface CommandResult {
  state: GitState
  output: string
  error?: boolean
  clear?: boolean
}
```

Every existing field on every existing type is untouched. `ParsedCommand`'s new fields are all
optional and never set by any of the 6 existing verbs' parse branches, so every existing
`ParsedCommand` literal in `parser.test.ts`/`simulator.test.ts` stays `toEqual`-identical.

### 2. Parser (`src/lib/engine/parser.ts`)

`VALID_VERBS` gains the 7 new verbs. New parse branches:

```ts
case 'tag': {
  const aFlagIndex = rest.indexOf('-a')
  const annotated = aFlagIndex !== -1
  const name = annotated ? rest[aFlagIndex + 1] : rest[0]
  const mFlagIndex = rest.indexOf('-m')
  const message = mFlagIndex !== -1 ? rest[mFlagIndex + 1] : undefined
  return { verb: 'tag', name, annotated, message }
}
case 'cherry-pick':
  return { verb: 'cherry-pick', commitId: rest[0] }
case 'reset': {
  const modeFlags: Record<string, 'soft' | 'mixed' | 'hard'> = { '--soft': 'soft', '--mixed': 'mixed', '--hard': 'hard' }
  const flagToken = rest.find((t) => t in modeFlags)
  const mode = flagToken ? modeFlags[flagToken] : 'mixed'
  const commitId = rest.find((t) => !(t in modeFlags))
  return { verb: 'reset', mode, commitId }
}
case 'rebase':
  return { verb: 'rebase', name: rest[0] }
case 'push':
  return { verb: 'push', remote: rest[0] ?? 'origin', name: rest[1] }
case 'fetch':
  return { verb: 'fetch', remote: rest[0] ?? 'origin' }
case 'pull':
  return { verb: 'pull', remote: rest[0] ?? 'origin', name: rest[1] }
```

**Required test update, not a new bug:** `parser.test.ts` has `it('rejects unknown git verbs')`
asserting `parseCommand('git push')` returns `null` — that example predates this feature and becomes
factually wrong once `push` is a real verb. The task that adds `push`/`fetch`/`pull` replaces that
example with `git status` (still genuinely unsupported, not part of this design), keeping the test's
intent ("unknown verbs are rejected") while fixing the now-stale example.

### 3. `git tag` (lightweight + annotated)

`handleTag` in `simulator.ts`:
- No `name` → error (`'"git tag" requires a tag name.'`).
- No commits yet on current branch (`branches[currentBranch]` undefined) → error (mirrors
  `handleBranch`'s existing no-commits guard).
- Tag name already exists → error (mirrors `handleBranch`'s existing duplicate-name guard).
- Otherwise: `tags[name] = { name, commitId: currentHead, message: cmd.message }` (message omitted
  key entirely when `cmd.annotated` is falsy, so lightweight tags have no `message` field at all).

### 4. `git cherry-pick`

`handleCherryPick`:
- No `commitId` → error.
- `commitId` not in `state.commits` → error.
- `commitId` is the current branch's head, or an ancestor of it (reusing the existing private
  `isAncestor` helper) → error (`'nothing to cherry-pick: already part of the current branch
  history.'`) — real `git cherry-pick` rejects an empty diff; this is the closest honest analogue
  given this engine has no file-content/diff model (documented simplification).
- Otherwise: create a new commit with a new sequential id (`nextCommitId`), the **same message** as
  the picked commit (matches real git's default), `parent = currentHead ?? null`, and
  `replayedFrom = commitId`. Advance `branches[currentBranch]` to the new id.

### 5. `git reset [--soft|--mixed|--hard] <commitId>`

`handleReset`:
- No `commitId` → error.
- `commitId` not in `state.commits`, or not an ancestor of (or equal to) the current branch head →
  error (`'error: <commitId> is not an ancestor of the current branch — reset only supports moving
  backward in history in this simulator.'`). This is a deliberate, documented simplification: real
  `git reset` can target any reachable commit; restricting to ancestors of the current head matches
  the pedagogical framing ("undo commits") and avoids inventing a detached-HEAD concept this engine
  doesn't otherwise have.
- Always: `branches[currentBranch] = commitId`.
- `mode === 'soft'`: no other change.
- `mode === 'mixed'` (default): every file currently `'staged'` becomes `'modified'` (unstages, keeps
  the change).
- `mode === 'hard'`: every file currently `'staged'` or `'modified'` becomes `'committed'` (discards
  the local change, working directory matches the target commit). This is the same "status-level,
  not content-level" simplification `add`/`commit` already use — there is no per-file commit-history
  tracking to restore an exact prior status against, so "matches HEAD" is approximated as
  `'committed'`.

### 6. `git rebase <branch>` (linear replay, no interactive mode)

This is the merge-adjacent mechanic the risk check above exists for. `handleRebase`:

- No `name` → error. Target branch doesn't exist → error (mirrors `handleMerge`).
- Let `currentHead = branches[currentBranch]`, `targetHead = branches[name]`.
- **Case A — identical heads:** `currentHead === targetHead` → no-op, output `'Current branch is
  already up to date.'`.
- **Case B — target is behind/contained in current** (`isAncestor(commits, targetHead,
  currentHead)`, i.e. current already has everything target has) → no-op, same "already up to date"
  output, pointer unchanged. **This is the direct analogue of the historical merge bug's missing
  case** — get this wrong and rebase silently replays commits that are already there.
- **Case C — current has no unique commits** (`currentHead === undefined`, i.e. the branch has no
  commits at all, **or** `isAncestor(commits, currentHead, targetHead)`, i.e. current is a strict
  ancestor of target) → fast-forward: `branches[currentBranch] = targetHead`, output
  `'Fast-forwarded <branch> to <target>.'`. No replay needed because there is nothing local to
  preserve.
- **Case D — true divergence:** walk `currentHead`'s ancestor chain collecting ids until hitting a
  commit that `isAncestor(commits, id, targetHead)` is true for (the merge-base), reverse that
  collected list to oldest-first, then replay each collected commit as a new commit (new sequential
  id, same message, `replayedFrom` set, parent chained starting from `targetHead`) in order. Set
  `branches[currentBranch]` to the last new id. Output reports how many commits were replayed.

Cases A/B/C are each given their own explicit test (plus the existing "identical heads" and
"contained" merge tests as a template) precisely because the historical bug was a missing symmetric
case in this exact shape of logic.

### 7. Remotes: `git push` / `git fetch` / `git pull`

`remotes: Record<string, Record<string, string>>` (remote name → branch name → commit id) is the
single source of truth for "what a remote has." A remote must already exist as a key in
`initialState.remotes` (seeded by the level, simulating "a teammate already pushed some commits") —
there is no `git remote add` verb (out of scope, see below).

- **`git push [remote] [branch]`** (`remote` defaults to `'origin'`, `branch` defaults to
  `currentBranch` when omitted — mirrors real git's "push current branch" default):
  - Remote doesn't exist in `state.remotes` → error.
  - Local `branch` doesn't exist → error.
  - `remoteHead = remotes[remote]?.[branch]`; `localHead = branches[branch]`.
  - `remoteHead === undefined` → first push: set it, output `* [new branch] <branch> -> <remote>/<branch>`.
  - `remoteHead === localHead` → no-op, `'Everything up-to-date.'` **(symmetric case, same shape as
    the merge/rebase no-op — tested explicitly.)**
  - `isAncestor(commits, remoteHead, localHead)` → fast-forward the remote: set
    `remotes[remote][branch] = localHead`.
  - Otherwise (remote has commits local doesn't, i.e. remote is ahead/diverged) → **reject**, error
    `'! [rejected] <branch> -> <branch> (non-fast-forward, fetch first)'`. `--force` is explicitly
    out of scope (see below).
- **`git fetch [remote]`**: remote must exist. For every branch the remote has, write/update a local
  remote-tracking ref into `branches` under the literal key `"<remote>/<branchName>"` (e.g.
  `"origin/main"`), set to that remote branch's commit id. This is the one piece of real state
  mutation `fetch` performs — and it's deliberately implemented this way (not as a no-op) because it
  lets `merge`/`checkout`/`log` work on the fetched ref **for free**, with zero new code in those
  handlers, exactly mirroring how remote-tracking branches work in real git. Materializing under a
  `"/"`-containing key can never collide with a real local branch name, since none of this engine's
  existing 8 levels (or the 10 new ones) name a branch with a `/` in it.
- **`git pull [remote] [branch]`**: exactly `fetch` followed by `merge "<remote>/<branch>"` against
  the *current* branch — implemented by literally calling the fetch logic then the existing
  `handleMerge` with the materialized ref name, so `pull` inherits `merge`'s already-correct
  fast-forward/no-op/diverged handling (including the historical bug fix) for free instead of
  re-implementing it.

### 8. New `ObjectiveCheck` variants (`src/lib/game/objectives.ts`)

```ts
export type ObjectiveCheck =
  | { type: 'fileStatus'; path: string; status: FileStatus }
  | { type: 'branchExists'; name: string }
  | { type: 'currentBranch'; name: string }
  | { type: 'branchHead'; name: string; commitId: string }
  | { type: 'commandRan'; verb: GitVerb; name?: string }
  | { type: 'tagExists'; name: string }
  | { type: 'tagPoints'; name: string; commitId: string }
  | { type: 'remoteBranchHead'; remote: string; branch: string; commitId: string }
```

Mirrors the existing `branchExists`/`branchHead` pairing exactly, for the same reason. `checkObjective`
in `levelManager.ts` gets 3 new `case` arms. No existing case changes. Because fetch materializes
`"<remote>/<branch>"` into `branches`, most rebase/cherry-pick/reset/fetch/pull level objectives can
still use plain `branchHead`/`fileStatus`/`commandRan` — `remoteBranchHead` exists specifically to
verify `push` landed correctly without requiring an extra fetch just to make it checkable via
`branchHead`.

### 9. `levelValidation.ts` — required plumbing (see risk finding #2 above)

In the **same task** that introduces each new verb/check type:
- `VALID_VERBS` (the local copy in `levelValidation.ts`) gains the 7 new `GitVerb`s.
- `VALID_CHECK_TYPES` gains `'tagExists'`, `'tagPoints'`, `'remoteBranchHead'`.
- `validateObjectiveCheck`'s switch gains a case per new check type, validating their fields
  (`name`/`commitId`/`remote`/`branch`, all non-empty strings).
- `validateGitState` gains: if `raw.tags` is present, it must be a record of `{ name, commitId,
  message? }`; if `raw.remotes` is present, it must be a record of records of commit-id strings.
  Both are validated **only when present** (optional, absent on all 8 existing levels — validating
  `undefined` as "missing" would break every existing level).

### 10. `LevelSelect.svelte` lock wiring (see risk finding #3 above)

New pure, unit-tested predicate in `src/lib/game/levelLock.ts` (new file, following this repo's
established "logic lives in a tested `.ts` module, the `.svelte` file is thin glue" convention — no
Svelte component-testing infra exists in this repo and this document doesn't add any):

```ts
export function isLevelLocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const gate: Partial<Record<LevelCategory, LevelCategory>> = { challenges: 'basics', advanced: 'challenges' }
  const requiredCategory = gate[level.category]
  if (!requiredCategory) return false
  return !allLevels
    .filter((l) => l.category === requiredCategory)
    .every((l) => progress[l.id]?.completed === true)
}
```

`LevelSelect.svelte` imports `playerSave` and `isLevelLocked`, renders a 🔒 icon plus a spoiler-free
"Completá todos los niveles de `<requiredCategory>` para desbloquear" message and a `disabled` button
(no `onclick`) for locked levels — matching the exact rendering Wave 1's own design doc already
specified but never wired up. `loadFromStorage()` is called once from `+layout.svelte` (it currently
calls neither `loadFromStorage` nor `registerAllLevels`'s sibling — only `registerAllLevels()` is
called today) so `playerSave` reflects real saved progress instead of always-empty defaults.

**Scope discipline:** this is the minimum wiring needed for the `advanced` gate to be meaningful and
consistent with the pattern it extends. It does not add the achievements strip, onboarding overlay,
or any other Wave 1 UI gap — those remain out of scope for this document.

### 11. `LevelCategory` gains `'advanced'`

```ts
export type LevelCategory = 'basics' | 'challenges' | 'advanced'
```

`levelValidation.ts`'s `VALID_CATEGORIES` gains `'advanced'`. Additive — `'basics'`/`'challenges'`
keep their exact existing meaning and validation.

### 12. 10 new levels (`src/levels/advanced-01.json` … `advanced-10.json`)

One level per mechanic (reset gets three, one per mode, since teaching the soft/mixed/hard
distinction *is* the point):

1. **`advanced-01` — "Marcá un lanzamiento"**: lightweight `git tag`.
2. **`advanced-02` — "Etiqueta anotada"**: annotated `git tag -a -m`.
3. **`advanced-03` — "Rescatá un hotfix"**: `git cherry-pick` a commit from a sibling branch onto
   `main` without merging the whole branch.
4. **`advanced-04` — "Deshacer sin perder el trabajo"**: `git reset --soft` — undo the last commit,
   keep it staged.
5. **`advanced-05` — "Sacar del staging"**: `git reset --mixed` (also exercisable as the default,
   flagless form) — unstage a file, keep the edit.
6. **`advanced-06` — "Borrón y cuenta nueva"**: `git reset --hard` — discard a bad commit and its
   changes entirely.
7. **`advanced-07` — "Reescribir la base"**: `git rebase` — a genuinely diverged `feature` branch
   replayed onto an updated `main` (Case D above), the richest single level in this tier.
8. **`advanced-08` — "Primer push"**: `git push` to an empty `origin`, then a second, fast-forward
   push after another commit.
9. **`advanced-09` — "Tu compañero ya subió cambios"**: `origin` is pre-seeded ahead of local `main`
   (simulating a teammate's prior push) — `git fetch` + `git merge origin/main` to reconcile.
10. **`advanced-10` — "Release completo"** (capstone): tag + cherry-pick + rebase + push chained in
    one scenario, combining every new mechanic.

Every objective's expected `commitId`/`branchHead`/`remoteBranchHead` value is computed by writing
each level's reference solution as a small script that runs the real, already-implemented
`parseCommand`/`applyCommand` pair (the same discipline Wave 1 used for the 4 `challenges` levels'
`maxCommands` and fast-forward-only solutions) — not worked out by hand — before the JSON is
finalized, so objective checks are verified against actual engine behavior, not assumption.

`src/levels/index.ts` imports and registers the 10 new modules alongside the existing 8, unchanged
otherwise.

## Explicitly out of scope

- **`git remote add`** as a command — remotes are pre-seeded via `initialState.remotes` only. Adding
  a mutating "register a new remote at runtime" verb has no pedagogical payoff this document's levels
  need and would add a verb with no matching depth (YAGNI).
- **`git push --force`** — real force-push is exactly the operation most likely to be misused by a
  learner; teaching "fetch first, then reconcile" is the intended lesson, not how to bypass it.
- **Interactive rebase** (`-i`, squash, reorder, drop) — `rebase` here is linear replay only, as the
  starting-ideas brief explicitly scoped it.
- **Real merge conflicts / conflict markers** — this engine has no file-content model (`FileStatus`
  is an enum, not text), so there is nothing to show a conflict marker *on*; simplified "resolve via
  a command" conflict resolution was considered per the brief and rejected for the same reason the
  brief itself flagged as a risk — it does not fit the existing state model without inventing a
  parallel content layer, which is a materially bigger and riskier change than this wave's other four
  mechanics combined.
- **`git stash`/`stash pop`** — considered and dropped. Modeling a faithful stash on top of a
  status-only (no per-file content/history) `FileStatus` model produces ambiguous semantics (what
  does a stashed `'staged'` file revert *to* — its status before the edit isn't tracked anywhere) that
  would need either inventing new state just to make stash coherent, or shipping a mechanic whose
  behavior doesn't actually match real git closely enough to teach correctly. The five mechanics kept
  are the ones that map cleanly onto the existing `files`/`commits`/`branches` shapes.
- **A full Wave 1 UI retrofit** (achievements strip in `LevelSelect`, onboarding overlay, general
  `loadFromStorage()` wiring beyond what the new lock needs) — real, pre-existing gaps, but not this
  document's job; flagged here for whoever picks up Wave 1 UI completion next.
- **Any change to the 4 `basics`/4 `challenges` level JSON files** — zero edits needed or made.

## Risk check

1. **Merge-bug-shaped risk (symmetric no-op cases):** re-verified `handleMerge` empirically (existing
   test suite, 114/114 green pre-change, plus one new regression test for the empty-branch
   fast-forward path) — the historical fix is intact and complete for this engine's actual scope.
   `rebase` (Scope §6, cases A/B/C) and `push` (Scope §7) are the two new mechanics with this exact
   fast-forward shape; both get independent tests for *both* directions of "already up to date," not
   just one, specifically because of this history.
2. **Level-validation plumbing risk:** confirmed `assertValidLevel` does **not** reconstruct fields
   (returns `raw as unknown as Level`), so the classic silent-stripping failure class from the sibling
   repos does not apply here. The real, equally load-bearing risk in *this* repo is the opposite
   failure mode — `VALID_CHECK_TYPES`/`VALID_VERBS` allow-lists are closed sets that **throw and
   prevent registration** for any unrecognized type/verb. Every task below that introduces a new verb
   or `ObjectiveCheck` variant updates `levelValidation.ts`'s allow-lists in the same commit — called
   out again in the implementation plan's Global Constraints so it can't be missed task-by-task.
3. **Backward compatibility:** every new field on `Commit`/`GitState`/`ParsedCommand` is optional;
   `LevelCategory` only gains a new member, doesn't change existing members; `GitVerb` only gains
   members. The 8 existing level JSON files are not edited. The 114 existing tests must stay green
   except the one deliberately-updated stale assertion (`parser.test.ts`'s `git push` example, Scope
   §2) and the one intentionally added regression test (Scope's merge re-check).
4. **`fetch`'s `"<remote>/<branch>"` key materialization into `branches`:** the one place this design
   reuses an existing collection for a new purpose instead of adding a new one. Checked for
   collisions against all 8 existing + 10 new level branch names — none contain `/`. Documented as a
   deliberate, minimal reuse (Scope §7), not an accidental overload.

## Next step

Implementation plan: `docs/superpowers/plans/2026-07-19-oh-my-git-wave2a-domain-depth.md` — one task
per mechanic, TDD (failing test → RED → implement → GREEN → commit), full suite + typecheck after
every task, then the 10 new levels, then final verification and push.
