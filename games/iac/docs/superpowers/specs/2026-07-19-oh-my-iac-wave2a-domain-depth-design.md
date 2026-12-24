# oh-my-iac: Wave 2a — Domain Depth (Dependencies, Modules, Variables, Workspaces, State Locking)

## Context

`oh-my-iac` just finished Wave 1 (progression/engagement: achievements, save/load, star scoring, incremental hints, onboarding) with 8 levels total (4 "basics" + 4 "challenges") covering the full existing verb set: `plan`, `apply`, `destroy`, `state`, `show`, `import`, over 4 resource statuses (`planned`/`applied`/`drifted`/`unmanaged`). The engine (`src/lib/engine/*`) is fully synchronous and deterministic — no timers, no `Math.random()` — and is the smallest in the ecosystem aside from `oh-my-networking` (parser ~85 lines, simulator ~90 lines, resources ~30 lines).

Four sibling repos (`oh-my-kube`, `oh-my-docker`, `oh-my-monitoring`, `oh-my-networking`) went through this same "Wave 2a: domain depth" expansion this session, each following the same recipe: read the real engine, design 3-6 additive mechanics, spec + plan, TDD-implement, add an "advanced" level tier gated behind "challenges," verify, push. This document is `oh-my-iac`'s version of that pass.

**Naming note (matches `oh-my-docker`'s spec):** this repo's Wave 1 spec already used "Wave 1" for progression/engagement and earmarked a future "Ola 4 — profundidad de dominio" for domain depth (see `docs/superpowers/specs/2026-07-16-oh-my-iac-wave1-progression-design.md`, "Fuera de alcance"). This document is titled "Wave 2a" for cross-project consistency with the label the user is tracking session-to-session; it is the same piece of work this repo's own history calls "Ola 4."

## Critical risk check performed first

Per the task brief, `src/lib/game/levelValidation.ts` was read in full before any design work. **The field-stripping regression class from sibling repos does NOT reproduce here**: `assertValidLevel` (line 147-156) returns the original `data` object cast to `Level` (`return data as Level`), not a reconstructed literal. `validateLevel`/`validateResourceState`/`validateInitialState`/`validateObjectiveCheck` only *check* shape and push error strings — they never rebuild a `{ field1, field2, ... }` literal that could omit an unlisted field. So a new optional field added to `ResourceState`/`IacState`/`ObjectiveCheck` cannot be silently stripped at registration time the way it was in the affected sibling repos.

However, this validator **does not currently recognize any of the new fields this design introduces**, which means malformed data for those new fields would pass through validation uncaught (not stripped — worse in a different way, a loud bug would just not be caught early). Because there is no stripping risk, this is treated as a normal "extend the validator" task rather than an emergency, but it is still mandatory: **every new field/verb/check-type this design adds must get a corresponding validation branch in the SAME task that introduces it** (see Global Constraints in the plan). This includes updating `levelValidation.ts`'s own locally-duplicated `VALID_VERBS` set (line 4 — a second copy of the verb list that is NOT imported from `parser.ts` and must be kept in sync by hand) and `VALID_CHECK_TYPES` set.

## Scope

### 1. Resource dependencies + destroy-order enforcement

`resources.ts`:

```ts
export interface ResourceState {
  type: string
  name: string
  attributes: Record<string, string>
  status: ResourceStatus
  desiredAttributes: Record<string, string>
  dependsOn?: string[]   // NEW — resource keys ("type.name") this resource depends on
}
```

`simulator.ts` behavior changes (both additive — no-op when `dependsOn` is absent, so all 8 shipped levels are unaffected):

- **`apply`**: before applying, any planned/drifted resource whose `dependsOn` includes a key that either doesn't exist in `state.resources` or is `status: 'unmanaged'` blocks the whole `apply` call with an error naming the blocked resource(s) ("unmet dependencies — resolve them first, e.g. import them"). Matches the real Terraform idea that a dependency must exist/be adopted before its dependent can be created — teaches the forward direction.
- **`destroy`**: rejects destroying a resource that any other *currently-existing* resource still lists in its `dependsOn` ("still depended on by X, Y — destroy those first"). Teaches the reverse-dependency-order rule from real `terraform destroy`.

No new `ObjectiveCheck` variant needed — a level teaches this by scripting a `dependsOn` chain and using existing `resourceStatus`/`resourceNotExists` checks on the outcome.

### 2. Variables: validation + interpolation

`resources.ts`:

```ts
export interface VariableState {
  value: string
  allowedValues?: string[]   // validation rule — simple enum, no expression language
}

export interface IacState {
  resources: Record<string, ResourceState>
  variables?: Record<string, VariableState>   // NEW — defaults to absent
}
```

Variables must be **declared by the level** (in `initialState.variables`), matching real Terraform where you can only set values for variables already declared in configuration — the CLI can't invent new ones. `iac var set NAME VALUE` overwrites the `value` of an already-declared variable and re-validates against `allowedValues` if present; targeting an undeclared name is an error. `iac var list` prints `name = value` per line.

**Interpolation:** a `desiredAttributes` value that is *exactly* `${var.NAME}` (whole-string match, no partial/multi-token interpolation — deliberately simple, see "Explicitly out of scope") is resolved against `state.variables` at the point `apply`/`import` need the desired value:

- `apply`: resolves every to-be-applied resource's `desiredAttributes` before copying into `attributes`; if any referenced variable is undeclared/unset, the whole `apply` call errors ("variable X is not set — use iac var set X <value> first") without mutating state (matches the engine's existing all-or-nothing `apply` semantics — no partial application exists anywhere else in this engine either).
- `import`: resolves `desiredAttributes` the same way before the existing `attributesMatch` drift comparison, so a variable-driven desired value compares correctly against the resource's actual `attributes`.
- `plan`: unchanged — it only reads `status`, never diffs textual values, so no resolution is needed there.

New `ObjectiveCheck` variant: `{ type: 'variableEquals'; name: string; value: string }`.

### 3. Modules (grouping)

`resources.ts`:

```ts
export interface ResourceState {
  // ...existing fields unchanged...
  module?: string   // NEW — optional grouping tag
}
```

`iac state` gains an optional `--module NAME` flag (the `state` verb already accepts flags today, just never used any) that filters the resource listing to `resource.module === NAME`.

New `ObjectiveCheck` variant: `{ type: 'moduleSynced'; module: string }` — true when at least one resource has that `module` tag and every resource with that tag is `applied` (mirrors `allSynced`'s semantics, scoped to a module instead of the whole state).

### 4. Workspaces (isolated state per workspace)

`resources.ts`:

```ts
export interface IacState {
  resources: Record<string, ResourceState>
  variables?: Record<string, VariableState>
  workspaces?: Record<string, Record<string, ResourceState>>   // NEW — archived (non-active) workspaces' resource maps
  currentWorkspace?: string                                     // NEW — active workspace name; absent means "default"
}
```

Invariant: `state.resources` is always the **active** workspace's resource map; `state.workspaces` holds every *other* (non-active) workspace's resource map keyed by name. Switching workspaces archives the outgoing active map under its own name and promotes the target's archived map to `resources`. This keeps every existing objective check (`resourceStatus`, `allSynced`, etc.) working unmodified against "whatever workspace is currently active" with zero changes to `levelManager.ts`'s check logic.

- **`iac workspace new NAME`**: errors if `NAME` is the current workspace or already exists in `workspaces`; otherwise archives current resources under the current name (`currentWorkspace ?? 'default'`), sets `resources: {}` (a brand-new workspace starts empty, matching real Terraform), and switches to `NAME`.
- **`iac workspace select NAME`**: errors if `NAME` is the current workspace or doesn't exist in `workspaces`; otherwise swaps active/archived maps and switches to `NAME`.
- **`iac workspace list`**: prints every known workspace name (current workspace plus every key in `workspaces`, deduplicated, `default` always implicitly included even if no workspace command ever ran), current one prefixed `* `.

New `ObjectiveCheck` variant: `{ type: 'workspaceIs'; name: string }` — true when `currentWorkspace ?? 'default'` equals `name`. Combined with existing `resourceStatus`, a level can require "be in workspace prod AND have instance.web applied there."

### 5. State locking (simulated concurrent operator)

`resources.ts`:

```ts
export interface IacState {
  // ...
  lock?: { holder: string } | null   // NEW — absent/null means unlocked
}
```

- **`iac state lock`**: errors if already locked; otherwise sets `lock: { holder: 'you' }`.
- **`iac state unlock`**: errors "state is not locked" if unlocked. If locked by `'you'`, unlocks unconditionally. If locked by anyone else, requires `--force` (`iac state unlock --force`) — otherwise errors naming the holder and pointing at `--force`, mirroring real Terraform's `force-unlock`. Always ends with `lock: null`.
- **`apply`, `destroy`, `import`** (the three verbs that mutate `resources`/status) are rejected with "state is locked (held by X)" while `state.lock` is truthy. `plan`, `show`, `state`, `var set`/`var list`, `workspace list` stay unaffected — a deliberate simplification so a locked-out player can still fully inspect state while resolving the lock, which is better for teaching than blocking everything.

No new `ObjectiveCheck` variant needed — a level teaches this by starting `initialState.lock` already held by someone else (simulating an interrupted colleague's run — no timers/concurrency needed, it's just pre-seeded level state) and requiring the player to unlock (observable via the existing `commandRan` check with `verb: 'stateUnlock'`) before an `apply`/`resourceStatus` objective can pass.

### 6. Parser + verb list changes

`resources.ts`:

```ts
export type IacVerb =
  | 'plan' | 'apply' | 'destroy' | 'state' | 'show' | 'import'
  | 'varSet' | 'varList'
  | 'workspaceNew' | 'workspaceSelect' | 'workspaceList'
  | 'stateLock' | 'stateUnlock'

export interface ParsedCommand {
  verb: IacVerb
  name?: string
  value?: string        // NEW — second positional arg, only ever set for varSet (the variable's new value)
  flags: Record<string, string | boolean>
  args: string[]
}
```

`value` is only ever populated for `varSet`; every other verb's returned object simply omits the key, so every existing `toEqual({ verb, flags, args })`-shape assertion in `parser.test.ts` keeps passing unchanged (unlike `oh-my-docker`'s `repeatedFlags`, which is unconditionally present on every command and forced every existing assertion to be updated — that doesn't apply here because `value` is conditionally absent, not unconditionally `undefined`-defaulted).

`parser.ts` gains two-token verb matching (same technique `oh-my-docker`'s parser already uses for `network create`/`compose up`) ahead of the existing single-word verb set, so `iac state` (no second token, or a second token that isn't `lock`/`unlock`) is untouched:

```
iac var set NAME VALUE      → { verb: 'varSet', name: NAME, value: VALUE }
iac var list                → { verb: 'varList' }
iac workspace new NAME      → { verb: 'workspaceNew', name: NAME }
iac workspace select NAME   → { verb: 'workspaceSelect', name: NAME }
iac workspace list          → { verb: 'workspaceList' }
iac state lock              → { verb: 'stateLock' }
iac state unlock [--force]  → { verb: 'stateUnlock' }
```

**Deliberate divergence from real Terraform CLI shape:** real Terraform's lock override is a top-level `terraform force-unlock`, not nested under `state`. Nesting `lock`/`unlock` under the existing `state` verb (rather than adding two more bare top-level verbs) keeps the grouping intuitive in-engine ("state-related actions live under `state`") and avoids a `lock`/`unlock` bare-verb collision surface; called out explicitly here as a compromise, same spirit as `oh-my-docker`'s own noted naming compromises.

### 7. Level tier: `advanced-*`, gated behind all `challenges-*`

`progression.ts` extends the existing category-prefix gate one tier further (exact convention already used by sibling repos `oh-my-docker`, `oh-my-kube`, `oh-my-monitoring` for their own third tier — confirmed by inspection, not invented here):

```ts
const BASICS_PREFIX = 'basics'
const CHALLENGES_PREFIX = 'challenges'
const ADVANCED_PREFIX = 'advanced'

export function isLevelUnlocked(level, allLevels, progress): boolean
// 'advanced-*' unlocked only when every 'challenges-*' level is completed
// 'challenges-*' unlocked only when every 'basics-*' level is completed (unchanged)
// everything else always unlocked (unchanged)
```

`LevelSelect.svelte` gets a third section ("Avanzado," matching the existing "Básicos"/"Desafíos" Spanish labeling) with the same lock-icon/disabled-button/lock-note pattern already used for "Desafíos."

### 8. Level content (9 new `advanced-*` levels)

One level (or two, for the meatier mechanics) per axis, plus a capstone — same shape as the existing `challenges-04` capstone:

| id | Mechanic | Teaches |
|----|----------|---------|
| `advanced-01` | Dependencies | `destroy` blocked while a dependent still exists; correct reverse order |
| `advanced-02` | Dependencies | `apply` blocked by an unmet (unmanaged) dependency; import first, then apply |
| `advanced-03` | Modules | `moduleSynced` on one module while a decoy resource in a different module is left untouched |
| `advanced-04` | Variables | declared variable + `allowedValues`, correct `var set` unblocks `apply` via interpolation |
| `advanced-05` | Variables | validation rejection is load-bearing — an invalid `var set` attempt (per hints) must be corrected before `apply` succeeds |
| `advanced-06` | Workspaces | `workspace new`, apply inside the new workspace, `workspaceIs` + `resourceStatus` checked there |
| `advanced-07` | Workspaces | two pre-seeded workspaces (`default` + `prod` via `initialState.workspaces`), must `workspace select prod` to fix drift there |
| `advanced-08` | State locking | state starts locked by another holder; must `state unlock --force` before `apply` |
| `advanced-09` | Capstone | combines dependencies + variables + modules + a workspace switch in one level, mirroring `challenges-04`'s "migración completa" capstone role |

Exact hint text, exact resource names, and exact canonical solutions are plan-work (needed for `index.test.ts`'s per-level solved-solution verification), not spec-work.

## Explicitly out of scope

- **Partial/interpolated strings** (e.g. `"prefix-${var.x}-suffix"`) — only a whole-value `${var.NAME}` token resolves; anything else stays a literal string. A real templating engine is unjustified complexity for a teaching tool at this scope (YAGNI).
- **Variable types beyond string, and expression-based validation (`condition = ...`)** — `allowedValues` (a simple enum) is the only validation rule. Real Terraform's arbitrary boolean-expression validation blocks would need an expression evaluator this engine has no other reason to have.
- **Module variable/output passing** (real Terraform modules pass `variable`/`output` blocks between module boundaries) — `module` here is a flat grouping tag on `ResourceState`, not a nested configuration scope. Full module input/output wiring is a much bigger feature with no other engine primitive to hang it on; the grouping-tag version is the coherent-sized slice for this wave.
- **Apply-time dependency *ordering* beyond the existing unmet-dependency block** — this engine's `apply` has always been a single synchronous "apply everything eligible at once" operation with no per-resource sequencing model; real Terraform's topological apply order isn't meaningfully representable without inventing a multi-step apply, which would touch the existing `apply` contract far beyond additive. The unmet-dependency guard captures the pedagogically important part (you can't create a dependent before its dependency is ready) without that rewrite.
- **Concurrent/real locking, timers, `Math.random()`** — the "second operator" is entirely level-scripted initial state (`initialState.lock` pre-set), never a real second session or elapsed time, per the hard constraint.
- **A dedicated achievements/UI surface for the new mechanics** (no new achievement definitions, no lock/workspace indicator chrome beyond the terminal output itself) — Wave 1's achievement set and `LevelSelect` badge stay as they are; this wave is domain depth, not more progression/engagement surface. `getAllLevels().length` already flows into `totalLevels` for achievements, so `infra-master`/`perfectionist` automatically extend to cover the new levels with no code change.

## Risk check

- **Field-stripping class:** confirmed absent (see "Critical risk check performed first" above) — `assertValidLevel` returns the original object, never reconstructs a literal.
- **Validator coverage (the actual risk here):** every new optional field (`dependsOn`, `module` on `ResourceState`; `variables`, `workspaces`, `currentWorkspace`, `lock` on `IacState`) and every new `ObjectiveCheck` variant (`moduleSynced`, `variableEquals`, `workspaceIs`) and every new verb (7 of them) MUST get a validation branch in `levelValidation.ts` in the same task that introduces the field/type/verb — enumerated explicitly, task-by-task, in the implementation plan's Global Constraints. This includes the standalone `VALID_VERBS` set duplicated inside `levelValidation.ts` itself (not imported from `parser.ts`), which is easy to forget since it looks like it should already be in sync but isn't wired to the source of truth.
- **Backward compatibility of the 8 shipped levels:** every new field is optional and every new state collection (`variables`, `workspaces`, `lock`) defaults to absent/undefined; `dependsOn ?? []`/`module === undefined` patterns mean the new `apply`/`destroy`/`state` logic branches are unreachable no-ops when the new fields are absent, which is the case for all 8 existing level JSON files. No existing level JSON needs to change. Verify empirically per-task via the full existing test suite, not just by this argument.
- **`ParsedCommand.value` vs `oh-my-docker`'s `repeatedFlags` precedent:** `value` is conditionally set (only for `varSet`), not unconditionally defaulted like `repeatedFlags` was — so no mass update of existing `toEqual({...})` assertions in `parser.test.ts` is required. Confirmed by inspection of every existing assertion in that file (none assert `value` is absent in a way a conditionally-absent key would break).

## Next step

Invoke the implementation plan (`docs/superpowers/plans/2026-07-19-oh-my-iac-wave2a-domain-depth.md`) task-by-task with strict TDD (test → RED → implement → GREEN → commit), in dependency order: types (`resources.ts`) → parser → simulator (dependencies → variables → modules → workspaces → locking, each thoroughly validator-extended) → `objectives.ts` + `levelManager.ts` checks → `progression.ts` third tier → `levelValidation.ts` full sweep → 9 `advanced-*` levels → `LevelSelect.svelte` → final full-suite/typecheck verification → `README.md` update.
