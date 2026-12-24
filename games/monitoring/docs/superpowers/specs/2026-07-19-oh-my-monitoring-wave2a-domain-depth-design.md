# oh-my-monitoring: Wave 2a — Domain Depth (Labeled/Typed Metrics, Alert Lifecycle, Multi-Condition Rules, Recording Rules, SLOs, Silences)

## Context

`oh-my-monitoring` just finished Wave 1 (progression/engagement: onboarding, hints, scoring/stars) with 8 levels total, teaching: reading a metric, the `ok`→`firing`→`acked` alert lifecycle (computed once at creation, metrics are frozen per level), log-based root-causing, and triage under noisy/decoy alerts.

**Naming note:** matching the pattern already flagged in the sibling `oh-my-docker` project, this repo's own spec history uses "Ola 1/2/3/4" for a *different* roadmap than the cross-project "Wave 1/2a/2b" convention — here, **Ola 2** is a visual dashboard and **Ola 3** is a live config editor, not new levels. What this document covers is this repo's own **"Ola 4: profundidad de dominio."** This document is titled "Wave 2a" for cross-project consistency; treat it as the same work as this repo's internal Ola 4.

## Scope

### 1. Labeled/typed metrics (additive, not a breaking reshape)

Today's `metrics: Record<string, number>` stays completely unchanged (every existing level's `initialState.metrics` keeps working with zero migration). A NEW, separate field is added alongside it:

```ts
export type MetricType = 'counter' | 'gauge' | 'histogram'

export interface LabeledMetric {
  name: string
  type: MetricType
  labels: Record<string, string>
  value: number
}

export interface MonitoringState {
  metrics: Record<string, number>       // unchanged
  labeledMetrics: LabeledMetric[]       // new
  alerts: Record<string, AlertRule>
  logs: LogLine[]
  tick: number                          // new, see §2
}
```

`mon metrics <name>` (no braces) keeps reading the flat dict exactly as today. `mon metrics <name>{label=value,label2=value2}` is new syntax that filters `labeledMetrics` by name + exact label match, erroring if zero or more than one series matches (real PromQL returns a vector; this engine's teaching scope is "find the one series you mean," so ambiguity is an error, not a list). `MetricType` is informational for teaching vocabulary ("this is a counter, so real Prometheus semantics say it only goes up") — no type-specific computation logic (histograms are just another labeled series, e.g. using a `le` label for buckets; no bucket math).

### 2. Alert lifecycle: `pending` → `firing` → `resolved`, plus `silenced`, via a synthetic `tick`

`AlertStatus` extends from `'ok' | 'firing' | 'acked'` to add `'pending' | 'resolved' | 'silenced'`. `AlertRule` extends **additively** (no existing field renamed or removed, so no shipped level's pre-seeded `initialState.alerts` fixtures need changing):

```ts
export interface AlertCondition {
  metric: string
  threshold: number
}

export interface AlertRule {
  name: string
  metric: string                              // unchanged — the primary condition
  threshold: number                           // unchanged
  status: AlertStatus
  additionalConditions?: AlertCondition[]      // new, §3
  forCycles?: number                          // new — ticks required before pending→firing; UNSET/0 = today's exact immediate-firing behavior
  pendingSince?: number                       // new — tick count when pending started
  silencedUntil?: number                      // new — tick count when a silence expires
}
```

**Backward compatibility is the load-bearing design constraint here** (a real regression already happened once this session in a sibling project from a field validation gap — this spec is written specifically to avoid repeating that class of mistake): every existing shipped level's `alert create` call has no `--for` flag, so `forCycles` is unset/`0`, meaning the alert fires immediately exactly as it does today — the entire pending/tick mechanism is inert unless a level opts in via `--for`.

**`mon tick`** (new verb, no arguments) increments `state.tick` by 1 and re-evaluates every alert rule against current conditions (see §4 for what makes conditions able to change at all):

- `ok` + condition now holds → `pending` (if `forCycles > 0`) or straight to `firing` (if `forCycles` unset/0, matching today's behavior).
- `pending` + `tick - pendingSince >= forCycles` → `firing`. `pending` + condition no longer holds → back to `ok`.
- `firing` + condition no longer holds → `resolved`. `acked` + condition no longer holds → `resolved`.
- `resolved` + condition holds again → re-enters `pending`/`firing` per the same rule as `ok`.
- `silenced` + `tick >= silencedUntil` → re-evaluated fresh per the rules above. `silenced` + not yet expired → stays `silenced` regardless of condition.

`alert create`'s own status computation at creation time is unchanged in spirit — it is just the FIRST re-evaluation, using the same logic `tick` uses, at `tick = 0`.

### 3. Multi-condition alerts

`additionalConditions?: AlertCondition[]` — when present, ALL conditions (the primary `metric`/`threshold` plus every entry in `additionalConditions`) must hold (AND) for the rule to be considered "condition holds" in §2's re-evaluation. Absent/empty = today's single-condition behavior exactly.

### 4. `mon metrics set <name> <value>` and `mon record <newName> <metricA> <op> <metricB>`

The ONLY way an alert's underlying condition can change between ticks (making `resolved`/re-firing meaningfully teachable, not just theoretical) is a new verb: `mon metrics set <name> <value>` — mutates `state.metrics[name]` (flat dict only, not `labeledMetrics`). A level's narrative uses this to represent "you fixed the root cause, now reflect that in the metric," followed by `mon tick` to let the alert re-evaluate and resolve.

`mon record <newName> <metricA> <op> <metricB>` (op ∈ `+`/`-`/`*`/`/`) computes a new flat metric from two existing ones and stores it — no real expression parser, just a fixed two-operand arithmetic grammar (YAGNI: real recording rules support arbitrary PromQL expressions, this teaches the *concept* of a derived metric without needing one).

### 5. SLO / error budget

```ts
export interface SloRule {
  name: string
  metric: string
  target: number   // percent, e.g. 99.9
}
```

New verb `mon slo create <name> <metric> <target>`, read via `mon slo <name>`. The underlying `metric` is treated as a success-rate percentage (0-100). Computed on read (not stored/cached, so it always reflects the current metric value — including after `metrics set`): `errorBudgetAllowed = 100 - target`; `errorBudgetUsed = 100 - metricValue`; `budgetRemaining = errorBudgetAllowed - errorBudgetUsed`. Deliberately no time-window/burn-rate math (real SLOs roll up over a window) — this teaches the core "how much room do I have before I breach" concept with pure arithmetic.

### 6. Silences

`mon silence <alertName> <cycles>` — sets `silencedUntil = state.tick + cycles`, status → `'silenced'`. Rejects if the alert doesn't exist. No new resource type — reuses `AlertRule.silencedUntil`.

### 7. Parser prerequisite: a `--for <N>` flag on `alert create`

Today's parser is pure positional tokenizing (`mon alert create <name> <metric> <threshold>`), no flag support at all. This needs exactly one optional flag, `--for <cycles>`, parsed after the 3 positional args — the minimal addition needed for §2, not a general flag-parsing overhaul (no other verb in this spec needs a flag).

## Explicitly out of scope

- **Real PromQL** (aggregation operators, `rate()`, `by`, `sum`, range vectors) — labeled-metric filtering in §1 is exact-match only, not a query language.
- **Real time/wall-clock windows for SLOs** — `tick`-based, not calendar-based.
- **Notification routing** — no notification concept exists in this engine at all; out of scope per the audit (low value, no foundation to build on).
- **Multi-target/service topology, dashboards with panels** — already deferred to this repo's own Ola 2/3, not this document's concern.
- **Histogram bucket math** (`histogram_quantile`, `_bucket`/`_sum`/`_count` semantics) — `MetricType: 'histogram'` is a labeled series like any other, no special aggregation.

## Risk check

No shipped level's `ObjectiveCheck`/`initialState` references `labeledMetrics`, `tick`, `additionalConditions`, `forCycles`, `pendingSince`, `silencedUntil`, `mon record`, `mon slo`, or `mon silence` (none exist yet), so every addition here is additive and safe to the 8 shipped levels — verify this empirically during implementation (run the existing level-solvability tests after each task), not just by this argument. The one field that DOES touch every shipped level indirectly is `AlertStatus`'s extension (3 new members) — any hand-written validation guard enumerating valid statuses (check whether one exists, mirroring the `VALID_CHECK_TYPES`-style guards found in sibling projects) must have the 3 new values added in the SAME task that extends the type, not a later one — this is exactly the failure mode that broke registration for all 8 levels in a sibling project's Wave 2a, and must not repeat here.
