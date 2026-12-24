# oh-my-cloud: Wave 2b — Fidelity/Realism Hardening

## Context

Wave 2a (domain depth: storage classes + tick-driven lifecycle, instance sizing + cost estimation,
synthetic load + tick-driven autoscale recommendations, IAM allow/deny least-privilege evaluation,
resource tagging — 8→17 levels) shipped and was reviewed. A sibling repo, `oh-my-kube`, ran the exact
same two-wave arc earlier and then did a third, qualitatively different wave — "Wave 2b" — not new
mechanics, but a fidelity/realism hardening pass over the whole engine, triggered by a dedicated audit.
This document is `oh-my-cloud`'s equivalent: a fresh, full read of every engine file
(`cloud.ts`, `parser.ts`, `simulator.ts`, `cost.ts`, `iamPolicy.ts`) and every game-logic file
(`objectives.ts`, `levelManager.ts`, `levelValidation.ts`, `scoring.ts`, `achievements.ts`, the store
layer, `Terminal.svelte`), looking for the same three categories of gap `oh-my-kube`'s audit used:
real bugs/cheap wins, real simulated time, real per-kind output formatting.

`oh-my-cloud`'s engine is much smaller than `oh-my-kube`'s (16 verbs, 9 `ObjectiveCheck` types, no
generic-dispatch resource layer, no `describe`/`-o yaml`/`-o json` machinery at all), so this audit's
findings are correspondingly smaller. They fit in one document; no need to split into i/ii/iii fronts
the way `oh-my-kube` did.

### Finding 1 — `iam grant` cannot ever re-allow a role once denied (real bug)

`handleIamGrant` (`src/lib/engine/simulator.ts:87`):

```ts
const alreadyGranted = state.iamGrants.some((g) => g.principal === cmd.principal && g.role === cmd.role)
```

This matches **any** existing grant for that exact `principal`+`role` pair, regardless of `effect`. Its
sibling, `handleIamDeny` (`simulator.ts:197`), correctly scopes the equivalent check to same-effect
entries only:

```ts
const alreadyDenied = state.iamGrants.some(
  (g) => g.principal === cmd.principal && g.role === cmd.role && g.effect === 'deny',
)
```

The engine's own test suite (`simulator.test.ts:462`, `'does not conflict with an existing allow grant
for the same principal/role'`) establishes the intended design: an `allow` and a `deny` entry for the
identical `principal`+`role` pair are independent, coexisting array entries — denying a role that
already has an allow grant succeeds and adds a second entry, it does not "already exist." By symmetry,
granting a role that already has only a *deny* entry for it should also succeed (a player fixing an
earlier `iam deny` mistake by re-granting the same role) — but today it doesn't. `handleIamGrant`'s
unscoped check treats the existing deny entry as if it were an allow, and blocks with
`Error: "X" already has role "Y".` — a factually wrong message, since no allow grant exists at all.
There is no `iam revoke`/`iam undeny` verb in this engine (confirmed: `VALID_VERBS` in `parser.ts:3`
has no such entry), so once a role is denied for a principal, this bug makes it **permanently
unrecoverable** as an allow for that exact pair — the only asymmetric, unrecoverable state transition
in the whole engine.

**Fix:** scope `alreadyGranted` the same way `alreadyDenied` is scoped: only count an existing entry as
"already granted" when its effect is (implicitly or explicitly) `allow`.

### Finding 2 — `iam grant`/`iam deny` don't validate `role` against the known catalog (cheap win / validation gap)

Three simulator handlers reject a value outside its documented closed enum with a clear error:
`handleInstanceResize` checks `VALID_SIZES` (`simulator.ts:277-278`, backed by
`Object.keys(SIZE_COST_PER_HOUR)`), `handleStorageSetClass` and `handleStorageLifecycle` both check
`VALID_STORAGE_CLASSES` (`simulator.ts:126`, `150`, backed by `STORAGE_CLASSES`). `handleIamGrant`
(`simulator.ts:82`) and `handleIamDeny` (`simulator.ts:192`) are structurally the same shape — a value
drawn from a small closed catalog with real domain meaning (`ROLE_PERMISSIONS` in `iamPolicy.ts:3`,
`{ viewer, editor, admin }`) — but neither validates `cmd.role` against it at all. `cloud iam grant
maria superadmin` silently succeeds today, storing a grant that (via `roleHasPermission`'s
`ROLE_PERMISSIONS[role] ?? []`) confers zero permissions forever, with no feedback that the role name
doesn't exist. This is the same "silent validation gap on a closed enum" shape as the other two flows
that already got it right — not a state-corrupting bug like a stray `NaN`, but an inconsistent
validation posture across three structurally identical flows in the same file.

**Fix:** add a `VALID_ROLES` set (`Object.keys(ROLE_PERMISSIONS)`), checked in both `handleIamGrant` and
`handleIamDeny`, matching the existing `VALID_SIZES`/`VALID_STORAGE_CLASSES` error-message style
(`Error: role must be one of viewer, editor, admin.`).

**Risk check for both IAM findings:** every `iamGrants` entry across all 17 level JSON files uses only
`viewer`/`editor`/`admin` (confirmed by reading every level file); no level's initial state or scripted
hint grants/denies a role outside that catalog, and no level's hints re-grant a role after denying it.
Both fixes are safe against shipped level content — re-verified empirically in the Plan phase by running
`src/levels/index.test.ts` (registers all 17 levels and replays each one's scripted solution).

### Finding 3 — tick-mechanism consistency: audited, no gap found (not pursued)

This repo's own Wave 2a already added a `clock-tick` verb (`handleClockTick`, `simulator.ts:165`) driving
two concepts: bucket storage-class lifecycle transitions (`ticksRemaining` countdown) and autoscale
`currentInstances` recommendation (recomputed fresh from `state.load` every tick, not accumulated). The
audit specifically checked whether every resource that plausibly has an age/created concept actually
renders through this tick counter, or whether something still shows a hardcoded/static time-like value
alongside the parts that already tick.

Full-repo grep for `age|since|elapsed|createdAt|tick` (engine, game, and UI directories) turns up
exactly those two tick-driven concepts and nothing else: **no resource in this engine has an
age/creation-time concept of any kind** — `InstanceState` and `BucketState` (`cloud.ts:3-25`) have no
timestamp field, and no output anywhere (the only tabular output is `handleInstanceList`, see Finding 4)
renders a "how long ago" value, hardcoded or otherwise. There is nothing to be inconsistent *with*.

This isn't a gap to close by analogy with `oh-my-kube`'s Wave 2b-ii (which added `AGE` columns because
`kubectl get` always shows one by default). This domain's zone/region vocabulary
(`us-east1`, `us-west1`, `us-central1`, `europe-west1`) matches real GCP region names exactly, and real
`gcloud compute instances list` / `gcloud storage buckets list` do **not** show a creation-age column by
default (unlike `kubectl get`, which always does) — inventing one here would reduce fidelity to the
real CLI convention this domain already follows, not increase it. Both existing tick-driven concepts
(lifecycle transitions, autoscale recommendation) already correctly re-derive from the tick counter with
no cumulative/stale state (covered by the existing `'clock tick'` and `'clock tick (autoscale
recommendation)'` test blocks in `simulator.test.ts:277-440`, including a test that explicitly checks
recomputation is fresh, not cumulative, across repeated ticks).

**Conclusion: this front is genuinely closed. No code change proposed.**

### Finding 4 — `instance list` has no header row and renders STATUS in the stored (lowercase) form (output fidelity)

`handleInstanceList` (`simulator.ts:57-65`) is the **only** tabular/listing-style output in the entire
engine — there is no `storage-list` or `iam-list` verb (confirmed: `VALID_VERBS` in `parser.ts:3-10` has
no such entries; buckets can only be inspected indirectly, via objective feedback, never listed). Its
current output jumps straight into padded data rows with no column header at all:

```ts
const lines = instances.map(
  (i) => `${i.name.padEnd(20)}${i.zone.padEnd(14)}${i.size.padEnd(8)}${i.status}`,
)
```

Every real cloud CLI table (`gcloud compute instances list`, `aws ec2 describe-instances --output
table`, `az vm list -o table`) prints a header line above the data rows. Omitting one is closer to a raw
data dump than "real-cloud-CLI-accurate" formatting. Separately, `gcloud compute instances list`'s
`STATUS` column is always upper-case (`RUNNING`, `TERMINATED`, ...); this engine's stored
`InstanceStatus` values are lower-case (`'running'`/`'stopped'`) and always have been since Wave 1 — that
vocabulary choice is embedded in every level's hints/descriptions/objectives and is **not** being
revisited here (renaming the underlying status concept is a vocabulary decision, not a formatting fix,
and touching it would ripple through content this spec must not change). But rendering the *existing*
value in upper case for this one display column, without touching `InstanceState.status` itself, is a
contained, real-gcloud-accurate formatting win with no effect on any stored value or `ObjectiveCheck`.

**Fix:** add a header row (`NAME`, `ZONE`, `SIZE`, `STATUS`, padded to the same column widths already
used for data rows) above the instance list, and upper-case the `STATUS` value in the rendered row only
(the `status` field stored in `CloudState` is untouched).

**Risk check:** `objectives.ts`'s `ObjectiveCheck` type (9 variants, `objectives.ts:3-12`) and
`checkObjective` (`levelManager.ts:6-37`) never read command **output text** for any check — every
check reads structured `CloudState` fields (`instance.status`, `bucket.storageClass`, `iamGrants`,
`autoscale.currentInstances`, `tags`) or the `ranCommands` array of parsed commands (verb + name), never
the string a command printed. Confirmed by grep: no file in `src/lib/game/` references `.output`.
`simulator.test.ts`'s existing `instance list` tests (`simulator.test.ts:81-97`) use `.toContain(...)`
substring assertions for the non-empty case, so a prepended header line is compatible with them as-is;
the empty-state test (`.toBe('No instances created.')`) is a distinct code path, untouched by this fix.

## Scope

1. Fix `handleIamGrant`'s duplicate-check scoping (`simulator.ts:87`) to match `handleIamDeny`'s
   effect-scoped pattern (Finding 1).
2. Add role validation to `handleIamGrant` and `handleIamDeny` against a new `VALID_ROLES` set derived
   from `ROLE_PERMISSIONS` (Finding 2).
3. Add a header row and upper-cased `STATUS` rendering to `handleInstanceList` (Finding 4).

## Explicitly out of scope

- **Any new verb, resource kind, or level** — this is a fidelity pass over the 16 verbs and 17 levels
  that already exist, not new mechanics. In particular: no `storage-list`/`iam-list` verb (even though
  its absence is the reason bucket output fidelity can't be addressed at all in this pass — buckets have
  no listing surface to improve), no `instance-start`/`iam-revoke` verb (even though Finding 1's
  "permanently unrecoverable" framing might suggest one — the fix there is a bug fix to existing
  `iam grant` semantics, not a new command).
- **Requiring an instance to be stopped before `instance resize`.** Real GCP requires this
  (`gcloud compute instances set-machine-type` fails on a running instance). This engine's
  `handleInstanceResize` allows resizing regardless of status — a deliberate Wave 2a simplification.
  Three shipped levels (`expert-01`, `expert-07`, `expert-09`) resize instances that start in `running`
  status via their scripted hints; enforcing real GCP's stopped-only rule would break all three. Not
  touched.
- **The "Error:" prefix inconsistency between "missing required argument" messages (no prefix) and every
  other error message (has the prefix).** Reviewed: this split is itself consistent (every "requires a
  name/zone/etc." usage message omits it, every runtime/state error includes it) and the terminal UI
  colors output red based on `result.error: boolean`, never by sniffing the string — so this is a
  stylistic split with no functional or fidelity impact, not the kind of "internally inconsistent"
  message this pass targets.
- **`checkAchievements`'s stale `totalLevels: number = 8` default parameter** (`achievements.ts:61`,
  repo now has 17 levels). Both production call sites (`stores/game.ts:129`,
  `screens/LevelSelect.svelte:10`) always pass the real, current `getAllLevels().length`/`levels.length`
  explicitly; the default is only exercised by its own dedicated test
  (`achievements.test.ts:64-67`, `'defaults totalLevels to 8 when not provided'`). Unreachable in
  production, not a live bug — left as-is.
- **`iam check`'s `action` parameter staying unvalidated.** Unlike `iam grant`/`iam deny`, `iam check` is
  read-only and never persists a value — an unrecognized action just correctly evaluates to `CANNOT`
  via the same `ROLE_PERMISSIONS[role] ?? []` fallback every role already uses for unknown actions. No
  silent state corruption, nothing to fix.
- **Any new `describe`/`-o yaml`/`-o json` output mode.** This engine has no such machinery today (no
  serializers, no `-o` flag parsing) — building one from scratch is new formatting infrastructure, not a
  cheap fidelity win, and out of scope for this pass.
- **Bucket-side output fidelity** (a "real gsutil/gcloud storage" table). No verb lists buckets at all
  today; adding one is a new verb, explicitly out of scope per the task framing for this wave.

## Risk check: zero level JSON impact

Every fix in this spec touches either `handleIamGrant`/`handleIamDeny`'s internal duplicate/validation
guards or `handleInstanceList`'s rendered string — never the shape or semantics of `CloudState`,
`ParsedCommand`, or `ObjectiveCheck`.

- `ObjectiveCheck` (`objectives.ts:3-12`, the real, current type) has 9 variants:
  `instanceStatus`, `iamGrantExists`, `autoscaleConfig`, `commandRan`, `bucketStorageClass`,
  `costUnderBudget`, `autoscaleCurrentInstances`, `iamAccessCheck`, `resourceTagged`. All 9 read
  structured `CloudState` fields or the `ranCommands` list of parsed commands — never command output
  text, never a role's validity, never grant-array ordering.
- All 17 shipped level JSON files (`src/levels/*.json`) were read in full during this audit: every
  `iamGrants` entry (initial-state or hint-scripted) uses `viewer`, `editor`, or `admin` — never a role
  outside `ROLE_PERMISSIONS`, and never a re-grant of a role after denying that same role. Finding 1 and
  Finding 2's fixes are additive-only relaxations/tightenings that no shipped level's scripted solution
  currently depends on the old (buggy/permissive) behavior of.
- `src/levels/index.test.ts` registers all 17 levels and replays each one's scripted `SOLUTIONS[...]`
  command sequence against the real engine, then asserts every objective passes — this is the concrete,
  empirical confirmation this spec's risk claims are held to, re-run after every implementation task,
  not just asserted here.

## Testing

Each fix gets a RED→GREEN test in the file that already covers that area:
`simulator.test.ts`'s existing `'iam grant'`/`'iam deny'` blocks gain cases for Findings 1 and 2;
`simulator.test.ts`'s existing `'instance list'` block gains cases for Finding 4 (header row present,
STATUS upper-cased in the row, while the no-instances message is untouched). No new test files — this
spec's fixes are additive to existing coverage areas, not a new domain, matching the pattern
`oh-my-cloud`'s own Wave 2a plan and `oh-my-kube`'s Wave 2b-i both used.
