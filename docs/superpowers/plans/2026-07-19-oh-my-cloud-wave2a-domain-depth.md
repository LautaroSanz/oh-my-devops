# oh-my-cloud Wave 2a (Domain Depth) Implementation Plan

> **For agentic workers:** Tasks 1-6 modify a shared, evolving set of files sequentially and MUST run in order — later tasks import functions/types earlier tasks introduce (`clock-tick` is introduced in Task 1 and extended in Task 3; `cost.ts` in Task 2 reads `storageClass` from Task 1). Task 7 is final verification + push.

**Goal:** Add 5 domain-depth mechanics to the already-playable `oh-my-cloud` MVP+Wave1 (8 levels): storage classes + tick-driven lifecycle, instance sizing + hourly cost estimation, synthetic load + tick-driven autoscale recommendation, IAM allow/deny least-privilege evaluation, resource tagging — plus a new `expert` level tier (9 levels) gated behind `challenges` completion.

**Reference spec:** `docs/superpowers/specs/2026-07-19-oh-my-cloud-wave2a-domain-depth-design.md` — read it first, especially the "Risk check" section.

**Tech stack:** Same as Wave 1 (SvelteKit 2, Svelte 5, TypeScript strict, Vitest + jsdom, pnpm). No new dependencies.

## Global Constraints

- **Additive only.** No existing required field on `InstanceState`, `BucketState`, `IamGrant`, `AutoscaleConfig`, `CloudState`, `Level`, `LevelProgress`, `ObjectiveCheck`'s 4 existing variants, or `CloudVerb`'s 6 existing members changes shape, name, or meaning. New depth = new optional fields, new union members, new top-level types, new verbs. Zero edits to any of the 8 existing shipped level JSON files.
- **No timers, no `Math.random()`, no real elapsed time.** `clock-tick` is the only "time passing" concept and it only advances when the player runs `cloud clock tick` — never automatically, never via `setInterval`/`setTimeout`.
- **Level-validation completeness is mandatory, same task as the field.** `src/lib/game/levelValidation.ts`'s `assertValidLevel()` does NOT reconstruct objects field-by-field (it validates then does `return data as Level`, a pass-through cast) — so the sibling repos' literal "silent field-stripping" bug class cannot recur here. But every new optional field and every new `ObjectiveCheck` variant MUST still get a real validation rule in `collectLevelErrors`/its helpers in the exact same task that introduces the field, or malformed level content for that field passes with zero validation errors (a validation-completeness gap, not a stripping bug, but the same "type surface grew, validator did not" root cause and the same "no crash, quietly wrong" danger). Each task below lists its exact validator checklist item(s) — do not defer them.
- **`LevelCategory` gaining `'expert'`** must land in the same task as the first `expert-*` level JSON, or `assertValidLevel` throws at import time (a loud failure — still must not ship broken, fix in-task).
- Every commit: run `pnpm test && pnpm check`, confirm 0 failures / 0 type errors, AND confirm `src/levels/index.test.ts` still shows all pre-existing levels (8, growing to 17 after Task 6) registering and solving correctly.
- Commit messages: `feat:`/`fix:`/`test:`/`docs:` conventional style, matching this repo's existing log (see Wave 1 commits: `feat: add star-based scoring`, etc.) — one commit per task, created fresh (no `--amend`).

---

## Task 1: Storage classes + tick-driven lifecycle (`storage-set-class`, `storage-lifecycle`, `clock-tick`)

**Files:**
- Modify: `src/lib/engine/cloud.ts` (add `STORAGE_CLASSES`/`StorageClass`, `BucketLifecycleRule`, `BucketState.storageClass?`/`lifecycleRule?`, `CloudVerb` += `'storage-set-class' | 'storage-lifecycle' | 'clock-tick'`, `ParsedCommand` += `storageClass?: string`, `ticks?: number`)
- Modify: `src/lib/engine/parser.ts` (VALID_VERBS += 3, export the set as `VALID_VERBS` for reuse in Task 6's validator dedup; 3 new switch cases)
- Modify: `src/lib/engine/parser.test.ts` (parse cases for the 3 new verbs, including the missing-args → `undefined` shape already used for other verbs)
- Modify: `src/lib/engine/simulator.ts` (3 new handlers: `handleStorageSetClass`, `handleStorageLifecycle`, `handleClockTick`; wire into `applyCommand`)
- Modify: `src/lib/engine/simulator.test.ts` (tests per handler, immutability tests matching existing `never mutates state` pattern)
- Modify: `src/lib/game/objectives.ts` (`ObjectiveCheck` += `{ type: 'bucketStorageClass'; name: string; storageClass: StorageClass }`)
- Modify: `src/lib/game/levelManager.ts` (`checkObjective` += `bucketStorageClass` case)
- Modify: `src/lib/game/levelManager.test.ts` (test for the new check)
- Modify: `src/lib/game/levelValidation.ts` (**validator checklist:** `validateBucket` rejects invalid `storageClass` and malformed `lifecycleRule`; `VALID_CHECK_TYPES` += `'bucketStorageClass'`; `validateObjectiveCheck` validates its `name`/`storageClass` fields; `VALID_VERBS` += 3 new verbs so `commandRan` checks referencing them validate)
- Modify: `src/lib/game/levelValidation.test.ts` (tests for each new validation rule)

**Interfaces produced:**
```ts
export const STORAGE_CLASSES = ['standard', 'nearline', 'coldline', 'archive'] as const
export type StorageClass = (typeof STORAGE_CLASSES)[number]
export interface BucketLifecycleRule { targetClass: StorageClass; ticksRemaining: number }
```
Parser: `cloud storage set-class <name> <class>` → `{ verb: 'storage-set-class', name, storageClass }`. `cloud storage lifecycle <name> <ticks> <targetClass>` → `{ verb: 'storage-lifecycle', name, ticks: parseIntOrUndefined(ticks), storageClass: targetClass }`. `cloud clock tick` (new noun `clock`) → `{ verb: 'clock-tick' }`.

Simulator behavior:
- `storage-set-class`: errors if name/class missing, if bucket doesn't exist, or if class isn't in `STORAGE_CLASSES`. Success: `storageClass` set, `lifecycleRule` untouched.
- `storage-lifecycle`: errors if name/ticks/class missing, bucket doesn't exist, `ticks <= 0`, or class invalid. Success: `lifecycleRule = { targetClass, ticksRemaining: ticks }` (overwrites any existing rule).
- `clock-tick`: for every bucket with a `lifecycleRule`, decrement `ticksRemaining`; at `<= 0`, apply `storageClass = targetClass` and clear `lifecycleRule`. No state field for a global tick counter — countdown lives entirely per-bucket.

- [ ] **Step 1 — baseline:** `cd /home/lautaro/Documentos/GitHub/oh-my-cloud && pnpm test && pnpm check` — confirm current green state (8 levels, all Wave 1 tests).
- [ ] **Step 2 — RED:** Add the parser tests (3 new verbs, plus a rejects-unknown-noun-`clock` case doesn't apply since `clock` becomes valid) to `parser.test.ts`, the simulator tests (success/error/immutability cases for all 3 handlers, including "ticks down without reaching zero yet" and "reaches zero and transitions" and "no lifecycleRule = untouched by tick" for `clock-tick`) to `simulator.test.ts`, the `checkObjective` test for `bucketStorageClass` to `levelManager.test.ts`, and the validator tests to `levelValidation.test.ts`. Run `pnpm test` — confirm failures (missing exports/types, unhandled verbs).
- [ ] **Step 3 — GREEN:** Implement `cloud.ts` type additions, `parser.ts` cases, `simulator.ts` handlers, `objectives.ts` union addition, `levelManager.ts` check case, `levelValidation.ts` validator rules (per the checklist above). Run `pnpm test && pnpm check` until green.
- [ ] **Step 4 — commit:** `git add -A -- src/lib/engine src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts && git commit -m "feat: add storage classes and tick-driven lifecycle transitions"`

---

## Task 2: Instance sizing + hourly cost estimation (`instance-resize`, `cost-estimate`)

**Files:**
- Create: `src/lib/engine/cost.ts`, `src/lib/engine/cost.test.ts`
- Modify: `src/lib/engine/cloud.ts` (`CloudVerb` += `'instance-resize' | 'cost-estimate'`, `ParsedCommand` += `size?: string`)
- Modify: `src/lib/engine/parser.ts`/`parser.test.ts` (2 new verbs; `cost-estimate` is a no-arg read verb like `instance-list`)
- Modify: `src/lib/engine/simulator.ts`/`simulator.test.ts` (`handleInstanceResize` validates against `Object.keys(SIZE_COST_PER_HOUR)`; `handleCostEstimate` is read-only, calls `estimateHourlyCost`)
- Modify: `src/lib/game/objectives.ts` (`ObjectiveCheck` += `{ type: 'costUnderBudget'; maxHourlyCost: number }`)
- Modify: `src/lib/game/levelManager.ts`/`.test.ts` (new check case, importing `estimateHourlyCost` from `../engine/cost`)
- Modify: `src/lib/game/levelValidation.ts`/`.test.ts` (**validator checklist:** `VALID_CHECK_TYPES` += `'costUnderBudget'`, `validateObjectiveCheck` validates `maxHourlyCost` is a number, `VALID_VERBS` += 2)

**Interfaces produced:**
```ts
export const SIZE_COST_PER_HOUR: Record<string, number> = { small: 1, medium: 3, large: 8 }
export const STORAGE_CLASS_COST_PER_HOUR: Record<StorageClass, number> = {
  standard: 0.5, nearline: 0.2, coldline: 0.1, archive: 0.05,
}
export function estimateHourlyCost(state: CloudState): number
```
`estimateHourlyCost`: sum `SIZE_COST_PER_HOUR[size]` over `status === 'running'` instances (stopped = 0) + sum `STORAGE_CLASS_COST_PER_HOUR[storageClass ?? 'standard']` over all buckets, `Math.round(total * 100) / 100`.

`instance-resize`: errors if name/size missing, instance doesn't exist, or size not in `SIZE_COST_PER_HOUR`'s keys. Success: `size` updated, everything else on the instance unchanged (including `tags` once Task 5 adds them — spread the existing object).

- [ ] **Step 1 — RED:** `cost.test.ts` (unit tests for `estimateHourlyCost`: zero state → 0; running instances of each size; stopped instances contribute 0; buckets of each storage class; mixed). Parser/simulator/levelManager/levelValidation tests for the 2 verbs + check type. Run `pnpm test` — confirm failures (`./cost` doesn't exist, unhandled verbs).
- [ ] **Step 2 — GREEN:** Implement `cost.ts`, wire the rest. Run `pnpm test && pnpm check` until green. Confirm existing `autoscale` `toEqual` tests in `simulator.test.ts` are unaffected (they will be, since no `AutoscaleConfig` field changes in this task).
- [ ] **Step 3 — commit:** `git add src/lib/engine/cost.ts src/lib/engine/cost.test.ts src/lib/engine/cloud.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts && git commit -m "feat: add instance sizing and hourly cost estimation"`

---

## Task 3: Synthetic load + tick-driven autoscale recommendation (`load-set`, `clock-tick` extended)

**Files:**
- Modify: `src/lib/engine/cloud.ts` (`AutoscaleConfig.currentInstances?: number`, `CloudState.load?: number`, `CloudVerb` += `'load-set'`, `ParsedCommand` += `load?: number`)
- Modify: `src/lib/engine/parser.ts`/`.test.ts` (`cloud load set <value>`, new noun `load`)
- Modify: `src/lib/engine/simulator.ts`/`.test.ts` (`handleLoadSet` validates `0..100`; extend the EXISTING `handleClockTick` from Task 1 with the autoscale recompute branch — do not duplicate the function)
- Modify: `src/lib/game/objectives.ts` (`ObjectiveCheck` += `{ type: 'autoscaleCurrentInstances'; count: number }`)
- Modify: `src/lib/game/levelManager.ts`/`.test.ts` (new check case: `state.autoscale?.currentInstances === count`)
- Modify: `src/lib/game/levelValidation.ts`/`.test.ts` (**validator checklist:** `validateInitialState`'s existing autoscale branch also validates `currentInstances` when present (must be a number) and a new `load` check (must be a number when present); `VALID_CHECK_TYPES` += `'autoscaleCurrentInstances'`; `validateObjectiveCheck` validates `count`; `VALID_VERBS` += `'load-set'`)

**Interfaces produced:** as in spec §3. Recompute formula: `currentInstances = Math.round(min + (max - min) * load / 100)`, only when `autoscale !== null && load !== undefined`; recomputed fresh every tick (not incremental). `autoscale-set`'s existing handler is NOT modified to set `currentInstances` — it stays absent until the next `clock-tick` (a reconfigured min/max invalidates any stale recommendation).

- [ ] **Step 1 — RED:** Parser test for `load-set` (including out-of-range and missing-value cases returning the established error shape). Simulator tests: `load-set` success/error/immutability; extend `clock-tick`'s describe block with cases — "computes currentInstances at 0% load = min", "at 100% load = max", "at 50% load = rounded midpoint", "does nothing when load is unset", "does nothing when autoscale is null", "recomputes fresh (not cumulative) across repeated ticks with unchanged load". `levelManager`/`levelValidation` tests for the new check + validation rules. Run `pnpm test` — confirm failures.
- [ ] **Step 2 — GREEN:** Implement. Run `pnpm test && pnpm check` until green — pay special attention to the existing `autoscale set` `toEqual({min, max})` tests in `simulator.test.ts` (Task 1/2 already confirmed `toEqual` ignores `undefined`-valued keys; re-verify here since this task is what actually introduces `currentInstances` as a live value on some states).
- [ ] **Step 3 — commit:** `git add src/lib/engine/cloud.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts && git commit -m "feat: add synthetic load and tick-driven autoscale recommendation"`

---

## Task 4: IAM allow/deny least-privilege evaluation (`iam-deny`, `iam-check`)

**Files:**
- Create: `src/lib/engine/iamPolicy.ts`, `src/lib/engine/iamPolicy.test.ts`
- Modify: `src/lib/engine/cloud.ts` (`IamEffect = 'allow' | 'deny'`, `IamGrant.effect?: IamEffect`, `CloudVerb` += `'iam-deny' | 'iam-check'`, `ParsedCommand` += `action?: string`)
- Modify: `src/lib/engine/parser.ts`/`.test.ts` (2 new verbs under existing `iam` noun)
- Modify: `src/lib/engine/simulator.ts`/`.test.ts` (`handleIamDeny` mirrors `handleIamGrant`'s duplicate-check pattern with `effect: 'deny'`; `handleIamCheck` is read-only and calls `evaluateIamAccess`)
- Modify: `src/lib/game/objectives.ts` (`ObjectiveCheck` += `{ type: 'iamAccessCheck'; principal: string; action: string; expected: boolean }`)
- Modify: `src/lib/game/levelManager.ts`/`.test.ts` (new check case calling `evaluateIamAccess`)
- Modify: `src/lib/game/levelValidation.ts`/`.test.ts` (**validator checklist:** `validateIamGrant` rejects `effect` values other than `'allow'`/`'deny'`/absent; `VALID_CHECK_TYPES` += `'iamAccessCheck'`; `validateObjectiveCheck` validates `principal`/`action`/`expected`; `VALID_VERBS` += 2)

**Interfaces produced:**
```ts
export const ROLE_PERMISSIONS: Record<string, readonly string[]> = {
  viewer: ['read'], editor: ['read', 'write'], admin: ['read', 'write', 'admin'],
}
export function evaluateIamAccess(state: CloudState, principal: string, action: string): boolean
```
Role-scoped deny: a `deny` grant for role R cancels only R's own contribution for that principal (a separately granted, non-denied role's permissions still apply); `true` iff some allow/absent-effect grant for a non-denied role covers `action`. `iam-check` command and `iamAccessCheck` objective both call this one function — no duplicated evaluation logic.

- [ ] **Step 1 — RED:** `iamPolicy.test.ts` (pure function tests: no grants → false; allow-only → matches role's permissions; deny overrides a broader allow for the same action; deny of an unrelated action doesn't block; unknown role → no permissions). Parser/simulator tests for `iam-deny`/`iam-check` (including the duplicate-deny error, mirroring `iam-grant`'s existing "errors when that exact grant already exists" test). `levelManager`/`levelValidation` tests. Run `pnpm test` — confirm failures.
- [ ] **Step 2 — GREEN:** Implement `iamPolicy.ts`, wire the rest. Run `pnpm test && pnpm check` until green.
- [ ] **Step 3 — commit:** `git add src/lib/engine/iamPolicy.ts src/lib/engine/iamPolicy.test.ts src/lib/engine/cloud.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts && git commit -m "feat: add IAM allow/deny least-privilege evaluation"`

---

## Task 5: Resource tagging (`instance-tag`, `storage-tag`)

**Files:**
- Modify: `src/lib/engine/cloud.ts` (`InstanceState.tags?: Record<string,string>`, `BucketState.tags?: Record<string,string>`, `CloudVerb` += `'instance-tag' | 'storage-tag'`, `ParsedCommand` += `key?: string`, `value?: string`)
- Modify: `src/lib/engine/parser.ts`/`.test.ts` (2 new verbs)
- Modify: `src/lib/engine/simulator.ts`/`.test.ts` (`handleInstanceTag`/`handleStorageTag`: error if resource missing/args missing; success sets/overwrites one key in `tags`, creating the map if absent, spreading the rest of the resource unchanged)
- Modify: `src/lib/game/objectives.ts` (`ObjectiveCheck` += `{ type: 'resourceTagged'; kind: 'instance' | 'bucket'; name: string; key: string; value: string }`)
- Modify: `src/lib/game/levelManager.ts`/`.test.ts` (new check case, dispatches on `kind` to read `state.instances[name]` or `state.buckets[name]`)
- Modify: `src/lib/game/levelValidation.ts`/`.test.ts` (**validator checklist:** `validateInstance`/`validateBucket` validate `tags` is `Record<string,string>` when present; `VALID_CHECK_TYPES` += `'resourceTagged'`; `validateObjectiveCheck` validates `kind` ∈ `{instance, bucket}`/`name`/`key`/`value`; `VALID_VERBS` += 2)

- [ ] **Step 1 — RED:** Parser/simulator tests (tag a fresh resource; overwrite an existing tag key; error on missing resource; immutability). `levelManager`/`levelValidation` tests. Run `pnpm test` — confirm failures.
- [ ] **Step 2 — GREEN:** Implement. Run `pnpm test && pnpm check` until green.
- [ ] **Step 3 — commit:** `git add src/lib/engine/cloud.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts && git commit -m "feat: add resource tagging for instances and buckets"`

---

## Task 6: `expert` level tier — unlock rule + 9 new levels

**Files:**
- Modify: `src/lib/game/objectives.ts` (`LEVEL_CATEGORIES` const array + `LevelCategory` derived type, per spec §6)
- Modify: `src/lib/game/levelValidation.ts`/`.test.ts` (`VALID_CATEGORIES = new Set(LEVEL_CATEGORIES)`, importing the const instead of a second hand-typed list — **this is the dedup fix from the spec's Risk check, do it here**)
- Modify: `src/lib/game/levelManager.ts`/`.test.ts` (add `areCategoryComplete`/`areChallengesComplete`, extend `isLevelUnlocked` for `'expert'`, per spec §6 — `areBasicsComplete`'s signature/behavior must stay identical, existing tests for it must pass unmodified)
- Create: `src/levels/expert-01.json` .. `expert-09.json` (per spec §6's 9 designs)
- Modify: `src/levels/index.ts` (import + register the 9 new levels)
- Modify: `src/levels/index.test.ts` (extend `SOLUTIONS` map with all 9 new ids + their reference command sequences; the existing solvability loop and "every level has a scripted solution" check then automatically cover them; add/extend the unlock-rule integration tests for the 3rd tier, mirroring the existing `challenges unlock rule (real registered levels)` describe block)
- Modify: `src/screens/LevelSelect.svelte` **only if** the existing single lock icon / disabled-button rendering doesn't already generalize to a 3rd tier — inspect first; `isLevelUnlocked`/`unlocked()` is called per-level already so the existing template likely needs zero changes (verify by running the app or reasoning from the `{#each levels as level}` loop — it doesn't hardcode `'challenges'` anywhere, it delegates entirely to `isLevelUnlocked`)

**Level designs (command sequences — precompute the exact numbers so `costUnderBudget`/`autoscaleCurrentInstances` targets are satisfiable and `maxCommands` matches the reference solution length):**

1. `expert-01` "Bajar el gasto": initial state has instance `batch` running, size `large` ($8/hr). Objectives: `commandRan` verb=`instance-resize` name=`batch`; `costUnderBudget` maxHourlyCost=`2`. Reference solution: `cloud instance resize batch small` (→ $1/hr). `maxCommands: 1`.
2. `expert-02` "Clases de almacenamiento": initial state has bucket `cold-data` (region `us-east1`, no storageClass). Objective: `bucketStorageClass` name=`cold-data` storageClass=`archive`. Reference: `cloud storage set-class cold-data archive`. `maxCommands: 1`.
3. `expert-03` "Ciclo de vida automático": initial state has bucket `logs`. Objectives: `commandRan` verb=`storage-lifecycle` name=`logs`; `bucketStorageClass` name=`logs` storageClass=`coldline`. Reference: `cloud storage lifecycle logs 2 coldline`, `cloud clock tick`, `cloud clock tick`. `maxCommands: 3`.
4. `expert-04` "Tráfico en aumento": initial state has `autoscale: {min: 2, max: 10}`. Objective: `autoscaleCurrentInstances` count=`6` (load 50 → `round(2 + 8*0.5) = 6`). Reference: `cloud load set 50`, `cloud clock tick`. `maxCommands: 2`.
5. `expert-05` "Acceso denegado": initial state has `iamGrants: [{principal: 'temp', role: 'editor'}]` (broad allow, no effect = allow). Objectives: `iamAccessCheck` principal=`temp` action=`write` expected=`false`; `iamAccessCheck` principal=`temp` action=`read` expected=`true`. Reference: `cloud iam deny temp editor` — wait, denying the exact `editor` role blocks BOTH `read` and `write` (editor covers both) since deny-wins is role-scoped, not action-scoped; re-derive: to keep `read` true while blocking `write`, initial grants must be TWO separate role grants (`viewer` allow + `editor` allow, both to `temp` — redundant but plausible "over-provisioned" narrative), and the fix denies only `editor`: `cloud iam deny temp editor`. Then `viewer`'s allow still covers `read` (true), `editor`'s deny blocks `write` (false) since no other grant allows `write`. Initial `iamGrants: [{principal:'temp', role:'viewer'}, {principal:'temp', role:'editor'}]`. `maxCommands: 1`.
6. `expert-06` "Etiquetar para cost centers": initial state has instance `web` and bucket `data`. Objectives: `resourceTagged` kind=`instance` name=`web` key=`team` value=`payments`; `resourceTagged` kind=`bucket` name=`data` key=`team` value=`payments`. Reference: `cloud instance tag web team payments`, `cloud storage tag data team payments`. `maxCommands: 2`.
7. `expert-07` "Auditoría de gastos": initial state has instances `api` (medium, $3/hr) and `worker` (large, $8/hr), both running (total $11/hr). Objectives: `costUnderBudget` maxHourlyCost=`4`; `resourceTagged` kind=instance name=`api` key=`audited` value=`yes`; `resourceTagged` kind=instance name=`worker` key=`audited` value=`yes`. Reference: `cloud instance resize api small` ($1), `cloud instance resize worker small` ($1, total $2), `cloud instance tag api audited yes`, `cloud instance tag worker audited yes`. `maxCommands: 4`.
8. `expert-08` "Archivo seguro": initial state has bucket `contracts` and `iamGrants: [{principal:'contractor', role:'editor'}]`. Objectives: `resourceTagged` kind=bucket name=`contracts` key=`retention` value=`legal`; `bucketStorageClass` name=`contracts` storageClass=`archive`; `iamAccessCheck` principal=`contractor` action=`write` expected=`false`. Reference: `cloud storage tag contracts retention legal`, `cloud storage lifecycle contracts 1 archive`, `cloud clock tick`, `cloud iam deny contractor editor`. `maxCommands: 4`.
9. `expert-09` "Auditoría completa de la nube" (capstone): combine all 5 mechanics — instance resize+cost, load+tick+autoscale, bucket lifecycle+tick, iam deny, tagging — across ~6-7 objectives/commands, sized similarly to `challenges-04`'s role as the Wave 1 capstone. Work out exact initial state and reference solution during implementation, keeping `maxCommands` equal to the actual solution length (do not guess a round number and hope it matches).

- [ ] **Step 1 — RED:** Extend `levelValidation.test.ts` for `VALID_CATEGORIES` accepting `'expert'`. Extend `levelManager.test.ts` for `areChallengesComplete` and the 3-tier `isLevelUnlocked` (basics always unlocked; challenges gated on basics; expert gated on challenges — mirroring the existing describe blocks' structure). Run `pnpm test` — confirm failures.
- [ ] **Step 2 — GREEN (unlock rule):** Implement the `LEVEL_CATEGORIES` const, `VALID_CATEGORIES` dedup, `areCategoryComplete`/`areChallengesComplete`/`isLevelUnlocked` changes. Run `pnpm test && pnpm check` — confirm green, confirm `areBasicsComplete`'s existing tests are byte-for-byte still passing.
- [ ] **Step 3 — commit:** `git add src/lib/game/objectives.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts && git commit -m "feat: add expert-tier unlock rule (gated on challenges completion)"`
- [ ] **Step 4 — RED (levels):** Add the 9 `expert-*` entries to `index.test.ts`'s `SOLUTIONS` map (this makes the "every registered level has a scripted solution" and per-level solvability tests fail immediately, since `registerAllLevels()` doesn't know about them yet and/or the JSON files don't exist). Run `pnpm test -- levels/index` — confirm failures.
- [ ] **Step 5 — GREEN (levels):** Author the 9 JSON files per the designs above, working out `expert-09`'s exact numbers by hand-tracing the reference solution against the real `applyCommand`/`checkAllObjectives` logic (or a scratch script) rather than guessing. Wire them into `src/levels/index.ts`. Run `pnpm test && pnpm check` until green — confirm `getAllLevels().length === 17` and every level (all 17) solves via its scripted solution.
- [ ] **Step 6 — commit:** `git add src/levels/expert-01.json src/levels/expert-02.json src/levels/expert-03.json src/levels/expert-04.json src/levels/expert-05.json src/levels/expert-06.json src/levels/expert-07.json src/levels/expert-08.json src/levels/expert-09.json src/levels/index.ts src/levels/index.test.ts && git commit -m "feat: add 9 expert-tier levels (storage/cost/load/iam/tagging depth)"`

---

## Task 7: Final verification, self-review, push

- [ ] Run `pnpm test && pnpm check` one final time from a clean state; confirm 0 failures, 0 type errors.
- [ ] Confirm all 8 pre-Wave-2a levels (`basics-01..04`, `challenges-01..04`) are byte-for-byte unmodified (`git diff` against the commit before Task 1 touches nothing under those 8 filenames).
- [ ] Read back every new/modified source file once end-to-end for a self-review pass: naming consistency with the existing style (English CLI error strings, Spanish level prose), no leftover debug output, no duplicated catalog/list that should have been centralized, `applyCommand`'s switch has no unhandled verb, every new `ObjectiveCheck` variant has both a `levelManager.checkObjective` case and a `levelValidation` rule (cross-check against the spec's Risk check list one more time).
- [ ] `git log --oneline` — confirm one commit per task, clean history.
- [ ] `git push` to `origin/master` (already authorized, no further confirmation needed).
