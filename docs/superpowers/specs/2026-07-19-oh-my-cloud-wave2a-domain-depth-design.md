# oh-my-cloud: Wave 2a — Domain Depth (Storage Classes/Lifecycle, Instance Sizing/Cost, Synthetic Load/Autoscale, IAM Allow/Deny, Tagging)

## Context

`oh-my-cloud` just finished Wave 1 (progression/engagement: onboarding, achievements, star scoring, `localStorage` save/load, a `basics`→`challenges` category-level unlock) with 8 levels (4 `basics` + 4 `challenges`), simulating an invented `cloud instance/storage/iam/autoscale` CLI (not a real vendor CLI — same spirit as sibling repos' invented `iac`/`helm`/`mon` domains). The engine (`src/lib/engine/cloud.ts`/`parser.ts`/`simulator.ts`) is a pure-reducer command interpreter: 6 verbs (`instance create/stop/list`, `storage create`, `iam grant`, `autoscale set`), 4 `ObjectiveCheck` types, zero timers, zero `Math.random()`.

Four sibling repos (`oh-my-kube`, `oh-my-docker`, `oh-my-monitoring`, `oh-my-networking`) already ran this exact "Wave 2a: domain depth" expansion this session. This document is `oh-my-cloud`'s equivalent, following the same recipe: additive-only engine depth, a hand-written level-validation guard kept in lockstep with every new field, and a new gated level tier reusing the existing `category` mechanism.

**Level-validation risk check, read first:** `src/lib/game/levelValidation.ts`'s `assertValidLevel()` does **not** reconstruct level objects field-by-field. It calls `collectLevelErrors(data)` (pure type/shape checks that push error strings) and then, if there are zero errors, returns `data as Level` — a cast of the *original* object, not a rebuilt literal. **This means the specific "silent field-stripping" regression that hit two sibling repos this session (a validator that returns `{ ...only known fields }`) cannot happen here** — no field this design adds can be silently dropped at registration time by this mechanism. The risk that *does* still apply, and that this document treats with the same seriousness: every new optional field and every new `ObjectiveCheck` variant must get its own validation rule added to `collectLevelErrors` (and its helper functions) **in the same task that introduces the field**, or malformed/misspelled level content for that field would pass validation silently (0 errors) even though it's wrong — a different failure shape (validation gap, not stripping) but the same root cause class (type surface grows, validator does not grow with it) and the same "no crash, quietly wrong" danger profile. See "Risk check" below for the concrete checklist this plan is held to.

## Scope

Five additive mechanics, each a complete vertical slice (types → parser → simulator → `ObjectiveCheck` → `levelManager` → `levelValidation`), plus one new gated level tier.

### 1. Storage classes and tick-driven lifecycle transitions

`BucketState` gains two new optional fields; the flat `{name, region}` shape every existing bucket (in all 8 shipped levels and every existing test) already has continues to satisfy the type as-is:

```ts
export const STORAGE_CLASSES = ['standard', 'nearline', 'coldline', 'archive'] as const
export type StorageClass = (typeof STORAGE_CLASSES)[number]

export interface BucketLifecycleRule {
  targetClass: StorageClass
  ticksRemaining: number
}

export interface BucketState {
  name: string
  region: string
  storageClass?: StorageClass       // NEW, absent = 'standard' everywhere it's read
  lifecycleRule?: BucketLifecycleRule // NEW, absent = no scheduled transition
}
```

New verbs:
- `cloud storage set-class <name> <class>` (verb `storage-set-class`) — sets `storageClass` directly, validated against `STORAGE_CLASSES`.
- `cloud storage lifecycle <name> <ticks> <targetClass>` (verb `storage-lifecycle`) — schedules a one-shot transition: `lifecycleRule = { targetClass, ticksRemaining: ticks }` (`ticks` must be a positive integer).
- `cloud clock tick` (verb `clock-tick`, new noun `clock`, no arguments) — the synthetic clock advance. Effect on storage (this task): for every bucket with a `lifecycleRule`, decrement `ticksRemaining`; at `<= 0`, set `storageClass = targetClass` and clear `lifecycleRule` (one-shot, not reapplied). No global tick counter is needed or added — the countdown lives entirely on the bucket, so `CloudState` gets no new required field for this. This is the same "no timers, purely player-driven counter" pattern `oh-my-monitoring` used for its own `tick`, adapted to not need a shared clock value at all.

New `ObjectiveCheck`: `{ type: 'bucketStorageClass'; name: string; storageClass: StorageClass }` — checks `(state.buckets[name]?.storageClass ?? 'standard') === storageClass`.

### 2. Instance sizing and hourly cost estimation

No change to `InstanceState.size: string`'s type (still an unrestricted string at the type level, matching `zone`) — the only code path that ever sets it to something other than `'small'` is the new, validated `instance-resize` verb, so type-level narrowing isn't needed and isn't done (avoids touching an existing field's declared shape).

New file `src/lib/engine/cost.ts` (single source of truth for both catalogs, so `instance-resize`'s validation and `cost-estimate`'s math never drift apart):

```ts
export const SIZE_COST_PER_HOUR: Record<string, number> = { small: 1, medium: 3, large: 8 }
export const STORAGE_CLASS_COST_PER_HOUR: Record<StorageClass, number> = {
  standard: 0.5, nearline: 0.2, coldline: 0.1, archive: 0.05,
}

export function estimateHourlyCost(state: CloudState): number
```

`estimateHourlyCost` sums `SIZE_COST_PER_HOUR[size]` for every `running` instance (stopped = $0/hour — the FinOps lesson already implicit in `instance stop`) plus `STORAGE_CLASS_COST_PER_HOUR[storageClass ?? 'standard']` for every bucket, rounded to 2 decimals.

New verbs:
- `cloud instance resize <name> <size>` (verb `instance-resize`) — `size` validated against `Object.keys(SIZE_COST_PER_HOUR)`.
- `cloud cost estimate` (verb `cost-estimate`, new noun `cost`) — read-only, prints `Estimated cost: $X.XX/hour.`.

New `ObjectiveCheck`: `{ type: 'costUnderBudget'; maxHourlyCost: number }` — checks `estimateHourlyCost(state) <= maxHourlyCost`.

### 3. Synthetic load and tick-driven autoscale recommendation

```ts
export interface AutoscaleConfig {
  min: number
  max: number
  currentInstances?: number   // NEW, absent until the first tick after both autoscale and load exist
}

export interface CloudState {
  instances: Record<string, InstanceState>
  buckets: Record<string, BucketState>
  iamGrants: IamGrant[]
  autoscale: AutoscaleConfig | null
  load?: number                // NEW, absent by default — createCloudState()'s existing baseline test is untouched
}
```

New verb `cloud load set <value>` (verb `load-set`, new noun `load`) sets `state.load` (validated to `0..100`, integer — consistent with `autoscale set`'s existing integer-only min/max).

`cloud clock tick` (already introduced in §1) gains a second effect: when `autoscale !== null` and `load !== undefined`, recompute fresh (not incrementally) every tick: `currentInstances = round(min + (max - min) * load / 100)` — pure linear interpolation between the configured floor and ceiling, no arbitrary thresholds, easy to teach and to hand-verify. `autoscale-set` does not set `currentInstances` — it stays absent until the next tick, since a reconfigured min/max makes any previous recommendation stale.

New `ObjectiveCheck`: `{ type: 'autoscaleCurrentInstances'; count: number }` — checks `state.autoscale?.currentInstances === count`.

### 4. IAM allow/deny least-privilege evaluation

```ts
export type IamEffect = 'allow' | 'deny'

export interface IamGrant {
  principal: string
  role: string
  effect?: IamEffect   // NEW, absent = 'allow' everywhere it's read — every existing grant (shipped levels, tests, `iam-grant`'s own handler) stays exactly 'allow' behavior with zero changes
}
```

New file `src/lib/engine/iamPolicy.ts` — a small, fixed role→permission catalog (informational vocabulary, not a general policy language — same YAGNI posture `oh-my-monitoring` took with its recording-rule arithmetic):

```ts
export const ROLE_PERMISSIONS: Record<string, readonly string[]> = {
  viewer: ['read'],
  editor: ['read', 'write'],
  admin: ['read', 'write', 'admin'],
}

export function evaluateIamAccess(state: CloudState, principal: string, action: string): boolean
```

`evaluateIamAccess` implements **role-scoped deny**: a `deny` grant for role `R` cancels only role `R`'s own contribution to `principal`'s effective permissions — it does not reach across to cancel a *different* role separately granted to the same principal. Concretely: collect every grant for `principal`; a role counted toward "allowed" must have an `allow` (or effect-absent) grant for that exact role AND no `deny` grant for that exact same role; the result is `true` iff some such surviving role covers `action`. This is the least-privilege puzzle primitive: an over-broad role (e.g. `editor`, granted by mistake) can be revoked with a targeted `deny` on that one role, while a separately granted narrower role (e.g. `viewer`) keeps working untouched — without deleting or rewriting the original grants. (A global "any deny anywhere blocks the action everywhere," AWS-IAM-statement style, was considered and rejected: this engine denies *roles*, not fine-grained actions/resources like real IAM does, so a global veto would make "deny an over-provisioned role" indistinguishable from "deny this whole principal," which is a less interesting and less teachable puzzle than narrowing one role while another keeps working.)

New verbs:
- `cloud iam deny <principal> <role>` (verb `iam-deny`) — adds an `effect: 'deny'` grant (errors if that exact principal+role+deny grant already exists, mirroring `iam-grant`'s existing duplicate check).
- `cloud iam check <principal> <action>` (verb `iam-check`) — read-only, prints `CAN`/`CANNOT`, calls the same `evaluateIamAccess` the objective check uses (no duplicated logic between the player-facing command and the objective evaluator).

New `ObjectiveCheck`: `{ type: 'iamAccessCheck'; principal: string; action: string; expected: boolean }`.

### 5. Resource tagging

```ts
export interface InstanceState {
  name: string
  zone: string
  size: string
  status: InstanceStatus
  tags?: Record<string, string>   // NEW, absent = untagged
}

export interface BucketState {
  // ...(§1 fields)
  tags?: Record<string, string>   // NEW
}
```

New verbs: `cloud instance tag <name> <key> <value>` (verb `instance-tag`) and `cloud storage tag <name> <key> <value>` (verb `storage-tag`) — both set/overwrite one key in the resource's `tags` map (creating the map if absent), erroring if the resource doesn't exist.

New `ObjectiveCheck`: `{ type: 'resourceTagged'; kind: 'instance' | 'bucket'; name: string; key: string; value: string }`.

### 6. New `expert` level tier (9 levels), gated on `challenges` completion

`LevelCategory` extends from a hardcoded 2-value union to a `const`-array-derived union (a small refactor bundled into this task specifically because it eliminates the exact class of drift this document's risk check is worried about — see "Decisions" below):

```ts
// src/lib/game/objectives.ts
export const LEVEL_CATEGORIES = ['basics', 'challenges', 'expert'] as const
export type LevelCategory = (typeof LEVEL_CATEGORIES)[number]
```

`levelValidation.ts`'s `VALID_CATEGORIES` becomes `new Set(LEVEL_CATEGORIES)` instead of a second hand-typed set — one source of truth instead of two lists that must be kept in sync by hand (the exact hazard this document's risk section is about, fixed at its root for this one case).

`levelManager.ts` extends the unlock rule one tier further, **without touching the existing exported `areBasicsComplete` signature or behavior** (existing tests keep passing unmodified):

```ts
function areCategoryComplete(category: LevelCategory, progress: Record<string, LevelProgress>, levels: Level[]): boolean {
  const inCategory = levels.filter((l) => l.category === category)
  return inCategory.length > 0 && inCategory.every((l) => progress[l.id]?.completed === true)
}

export function areBasicsComplete(progress: Record<string, LevelProgress>, levels: Level[]): boolean {
  return areCategoryComplete('basics', progress, levels)
}

export function areChallengesComplete(progress: Record<string, LevelProgress>, levels: Level[]): boolean {
  return areCategoryComplete('challenges', progress, levels)
}

export function isLevelUnlocked(level: Level, levels: Level[], progress: Record<string, LevelProgress>): boolean {
  if (level.category === 'basics') return true
  if (level.category === 'challenges') return areBasicsComplete(progress, levels)
  return areChallengesComplete(progress, levels)
}
```

9 new levels in `src/levels/expert-0{1..9}.json`, `category: "expert"`, each teaching one (or, in the last two, several combined) of the 5 mechanics above:

1. `expert-01` "Bajar el gasto" — resize an oversized `large` instance down, then verify the estimated cost is under budget. (`commandRan` verb=`instance-resize` + `costUnderBudget`)
2. `expert-02` "Clases de almacenamiento" — set a bucket's storage class directly. (`bucketStorageClass`)
3. `expert-03` "Ciclo de vida automático" — schedule a lifecycle rule, then tick the clock enough times for it to fire. (`commandRan` verb=`storage-lifecycle` + `bucketStorageClass`)
4. `expert-04` "Tráfico en aumento" — set load, tick once, hit a precomputed `currentInstances` target. (`autoscaleCurrentInstances`)
5. `expert-05` "Acceso denegado" — narrow an over-broad existing grant with a targeted `iam deny`, leaving a different permission intact. (2× `iamAccessCheck`)
6. `expert-06` "Etiquetar para cost centers" — tag one instance and one bucket. (2× `resourceTagged`)
7. `expert-07` "Auditoría de gastos" — resize + tag two instances to land the estimated cost under a target budget. (`costUnderBudget` + 2× `resourceTagged`)
8. `expert-08` "Archivo seguro" — tag a bucket, schedule its lifecycle to `archive`, tick it through, and deny a departing contractor's write access. (`resourceTagged` + `bucketStorageClass` + `iamAccessCheck`)
9. `expert-09` "Auditoría completa de la nube" (capstone) — combines resize+cost, load+tick+autoscale, lifecycle+tick, iam deny, and tagging in one scenario, mirroring `challenges-04`'s role as the Wave 1 capstone.

Each level's `maxCommands` is set to its reference solution's exact command count (same convention as all 8 existing levels), and every new verb's `commandRan` entry is exercised by at least one level's solution (verified empirically by extending `src/levels/index.test.ts`'s `SOLUTIONS` map + solvability loop to include the 9 new ids, the same mechanism that already covers all 8 existing levels).

## Explicitly out of scope

- **Real per-GB/per-request storage billing, cross-region replication cost, or any capacity/size concept for buckets** — `STORAGE_CLASS_COST_PER_HOUR` is a flat per-bucket proxy rate, not a real cost model. Buckets have no size field today and this document does not add one.
- **A general IAM policy/expression language, custom roles, or resource-scoped grants** — `ROLE_PERMISSIONS` is a fixed 3-role catalog (`viewer`/`editor`/`admin`), same as the `iam grant` verb already assumes informally; `iam-deny`/`iam-check` teach the *role-scoped explicit deny* concept, not a full policy engine.
- **A real global tick/wall-clock counter on `CloudState`** — deliberately not added (see §1); lifecycle countdowns live per-bucket, autoscale recomputes fresh from current `load` every tick, neither needs a shared counter.
- **Automatic instance provisioning from the autoscale recommendation** — `currentInstances` is a read/teachable *recommendation* the player observes and can act on manually (e.g. via `instance create`/`instance stop`); `clock tick` never creates or stops instances itself. Auto-provisioning would blur "objective check reads present state" with "engine silently mutates instances," which is a bigger, riskier change for no proportional teaching value at this stage.
- **New achievements or `PlayerStats` categories for the new tier** — achievements/scoring are Wave 1's concern; `cloud-architect`/`perfectionist` already scale automatically to any `totalLevels` value since callers always pass `getAllLevels().length` dynamically, so the existing 8 shipped achievements already cover the expanded level count with zero code changes needed.
- **A visual dashboard, live config editor, or terminal autocomplete for the new verbs** — out of this document's wave (Waves 2b/3 elsewhere in the cross-project roadmap), not domain depth.
- **Updating `docs/Roadmap.md` in the hub repo, or the level-validation finding for the other 5 sibling repos** — each repo gets its own Wave 2a pass; this document only covers `oh-my-cloud`.

## Risk check

**The literal "validator reconstructs a literal object and silently drops unlisted fields" failure mode that broke two sibling repos this session does not exist in `oh-my-cloud`.** Read `src/lib/game/levelValidation.ts` in full before assuming otherwise: `assertValidLevel()` is `collectLevelErrors(data); if (errors.length) throw; return data as Level` — a cast of the original parsed object, never a rebuilt literal. No field this document adds can be silently stripped by this function.

The risk that *does* apply, and that every task in the implementation plan is held to: **`collectLevelErrors` (and its four helper functions `validateInstance`/`validateBucket`/`validateInitialState`/`validateObjectiveCheck`) must gain a rule for every new optional field and every new `ObjectiveCheck` variant in the exact same task that introduces the field/variant** — not a later cleanup task. If a task adds, say, `BucketState.storageClass` but forgets to teach `validateBucket` about it, a level author who typos `"storageClas"` or passes a bogus value gets **zero validation errors** (the field is simply never inspected) and a broken level silently reaches players. This is milder than field-stripping (the data isn't lost, just unchecked) but shares the identical root cause (type surface grew, validator did not) and the identical "no crash, quietly wrong" danger profile the task brief warns about. Concretely, each task's checklist:

- New `BucketState.storageClass`/`lifecycleRule` (§1) → `validateBucket` must reject invalid `storageClass` strings and malformed `lifecycleRule` shapes.
- New `CloudState.load` and `AutoscaleConfig.currentInstances` (§3) → `validateInitialState` must validate both when present.
- New `IamGrant.effect` (§4) → `validateIamGrant` must reject anything other than `'allow'`/`'deny'`/absent.
- New `InstanceState.tags`/`BucketState.tags` (§5) → `validateInstance`/`validateBucket` must validate the shape (`Record<string, string>`) when present.
- Every new `ObjectiveCheck` variant (`bucketStorageClass`, `costUnderBudget`, `autoscaleCurrentInstances`, `iamAccessCheck`, `resourceTagged`) → added to `VALID_CHECK_TYPES` and given a real validation branch in `validateObjectiveCheck`, not just accepted as an opaque `{type, ...}` blob.
- Every new verb (`storage-set-class`, `storage-lifecycle`, `clock-tick`, `instance-resize`, `cost-estimate`, `load-set`, `iam-deny`, `iam-check`, `instance-tag`, `storage-tag`) → added to the verb set `validateObjectiveCheck`'s `commandRan` branch checks against.
- `LevelCategory` gaining `'expert'` (§6) → `VALID_CATEGORIES` must accept it in the same task the first `expert-*` level JSON is added, or `assertValidLevel` throws at import time for all 9 new levels (a loud, easy-to-catch version of this same class of bug — still must not ship broken).

As a structural fix to reduce recurrence of exactly this hazard, §6 also collapses the duplicated basics/challenges string list (previously hand-typed once in `objectives.ts`'s type and once more in `levelValidation.ts`'s `VALID_CATEGORIES`) into one `const` array both sides import — one source of truth instead of two lists a future change can forget to update together. The verb list has the same duplication today (`parser.ts`'s `VALID_VERBS` and `levelValidation.ts`'s own separate `VALID_VERBS`); this plan also collapses that into a single exported constant from `parser.ts`, imported by the validator, for the same reason.

Every task's TDD loop (write test → RED → implement → GREEN) additionally re-runs the full suite including `src/levels/index.test.ts`'s per-level solvability loop, which registers every real shipped level (including, from the point that task lands, every new `expert-*` level) through the real `assertValidLevel` path — so a validation gap that lets a genuinely broken level through would still likely surface as a wrong `checkAllObjectives` result in that test, not just as an absence of a thrown error.

## Next step

`writing-plans` → `docs/superpowers/plans/2026-07-19-oh-my-cloud-wave2a-domain-depth.md`, one task per mechanic (6 tasks: §1 storage, §2 cost, §3 autoscale, §4 iam, §5 tags, §6 levels) plus a final verification/push task.
