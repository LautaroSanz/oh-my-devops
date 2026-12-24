# oh-my-monitoring: Wave 2b — Engine Fidelity Hardening

## Context

Wave 2a (domain depth: labeled/typed metrics, `tick`-driven alert lifecycle, multi-condition alerts,
recording rules, SLO/error-budget tracking, silences — 8→18 levels) shipped and was reviewed. Per the
sibling `oh-my-kube` project's own two-wave arc, this document is this repo's **Wave 2b**: not new
mechanics or levels, but a fidelity/realism hardening pass over the engine that already exists.

A fresh, full read of every file in `src/lib/engine/` (`monitoring.ts`, `parser.ts`, `simulator.ts`) and
`src/lib/game/` (`levelManager.ts`, `levelValidation.ts`, `objectives.ts`, `scoring.ts`) — the whole
engine, not just what Wave 2a touched — found a small, concrete set of gaps. Unlike `oh-my-kube`'s
three-front split, this repo's gaps don't warrant three separate documents: there is no
"phantom resource/verb" class of bug here (every `AlertStatus` value and every `MonVerb` is reachable
through a real, parseable command — verified by grep across `parser.ts`/`simulator.ts`), and the
"real simulated time" front does not apply either (see below). What remains is one front of real bugs
plus one front of output-formatting fidelity, both small enough to land together.

### Time-fidelity check (performed, not applicable)

This repo already has its own synthetic `tick` (`MonitoringState.tick`), added in Wave 2a and advanced
only by the explicit `mon tick` command (`handleTick`, `simulator.ts:197-204`) — there is no
`Date.now()`/`setTimeout`/wall-clock anywhere in the engine (confirmed by grep). The audit's job here
was narrower: verify `tick` is read consistently everywhere it plausibly should be, not "make time
real" from scratch (that was already done in Wave 2a).

Grepping every read of `state.tick`/`currentTick` (`simulator.ts:26,36,47,51,53,66,128,190,198,201,203`)
shows every one of them feeds `reevaluateAlert`'s pending/silence math or `handleTick`'s own
`tick ${tick}` echo — there is no second, stale, or hardcoded tick-like value anywhere in the engine or
in `src/lib/stores/game.ts` / `src/screens/Game.svelte` / `src/components/Terminal.svelte` (all three
render `applyCommand`'s live output verbatim; none cache or recompute alert-adjacent text themselves).
**Finding: no bug.** The actual gap adjacent to this concern is not a stale value but an *omission* —
`mon alert list` never surfaces `pendingSince`/`silencedUntil` at all, even though both are already
tracked and already correct. That omission is folded into the output-fidelity scope below (§2) rather
than being its own front, since it is a formatting gap, not a time-tracking bug.

## Scope

### 1. Real bugs and cheap wins

#### 1a. `mon slo create` skips two validations every sibling "create" handler already has

`handleSloCreate` (`simulator.ts:242-251`) only checks that `name`/`metric`/`target` are present. Compare
with `handleAlertCreate` (`simulator.ts:108-134`), which additionally rejects:
- a duplicate name (`hasOwn(state.alerts, cmd.name)` → `` `Error: alert rule "${name}" already exists.` ``)
- a metric that doesn't exist (`hasOwn(state.metrics, cmd.metric)` → `` `Error: metric not found: ${metric}` ``)

`handleRecord` (`simulator.ts:206-231`) independently enforces the same "referenced metric must exist"
rule for both its operands. `handleSloCreate` has neither guard: `mon slo create x nonexistent_metric 99.9`
silently succeeds, and `mon slo <x>` then reports "current 0%" forever with no error — indistinguishable
from a real metric that legitimately reads 0. Re-running `mon slo create checkout_slo <metric> <target>`
with a name that already exists silently overwrites the old rule's metric/target with no warning, unlike
every other "create" verb in this engine.

**Fix:** add the same two guards to `handleSloCreate`, in the same order `handleAlertCreate` uses
(duplicate-name check, then metric-existence check), reusing the exact existing message wording
(`` `Error: SLO "${name}" already exists.` `` mirroring the alert-rule phrasing; `` `Error: metric not
found: ${metric}` `` reused verbatim, since that message is already entity-agnostic and used identically
by `handleAlertCreate` and `handleRecord`).

**Risk check:** both shipped levels that call `slo create` (`advanced-06`, `advanced-10`) create a
fresh SLO name against a metric that already exists in `state.metrics` at the time of the call (verified
by reading `src/levels/advanced-06.json`, `src/levels/advanced-10.json`, and their scripted solutions in
`src/levels/index.test.ts`) — neither guard rejects anything either shipped level's hinted solution does.

#### 1b. `mon metrics name{label=value` (missing closing brace) silently truncates the last character

`parser.ts:54`, the labeled-metric selector parser:
```ts
const labelPart = selector.slice(braceIdx + 1, selector.indexOf('}'))
```
When the closing `}` is missing (a very plausible typo — forgetting the brace, not the equals sign),
`selector.indexOf('}')` returns `-1`, and `String.prototype.slice(start, -1)` silently drops the *last
character of the whole string* instead of erroring or taking the rest of the string. E.g.
`mon metrics http_error_rate{region=us-east` (trailing brace forgotten) parses as label value `us-eas`
(the trailing `t` silently eaten) rather than `us-east` or a parse error — a confusing, silent
off-by-one that produces a plausible-looking but wrong selector instead of failing loudly.

**Fix:** compute the label-part end index as `selector.indexOf('}') === -1 ? selector.length :
selector.indexOf('}')`, so a missing closing brace takes the rest of the string as-is instead of
truncating it. This changes behavior only when the brace is genuinely absent; every well-formed
selector (brace present) computes the exact same index as today.

**Risk check:** every shipped level's labeled-metric selector (`advanced-01`, `advanced-10`, and their
hints) has a properly closed brace — grepped across all 18 level JSON files. Zero behavior change for
any shipped level or hint.

### 2. Output-formatting fidelity

#### 2a. `mon alert list` has no header row and hides lifecycle data it already tracks

`handleAlertList` (`simulator.ts:136-144`) renders each rule as a bare padded row with no column header
at all — every other tabular-output tool a player might have seen (including this game's own domain,
`kubectl get`, `docker ps`, `amtool alert query`) labels its columns. It also never surfaces
`pendingSince`/`silencedUntil`, even though both are already computed correctly and already displayed
nowhere else — a `pending` alert gives no indication of when it started or a `silenced` one of when it
expires, despite the engine tracking both exactly for this purpose.

**Fix:** add a header row (`NAME`, `METRIC`, `THRESHOLD`, `STATUS`, `SINCE`) and a `SINCE` column:
- `pending` → `pending since tick ${pendingSince}` (real, already-tracked data)
- `silenced` → `until tick ${silencedUntil}` (real, already-tracked data; `<none>` in the edge case where
  a level author set `status: 'silenced'` in a level's `initialState` without a `silencedUntil` — an
  indefinite silence, which the type already permits since the field is optional)
- `ok` / `firing` / `acked` / `resolved` → `<none>` — this engine does not track a "firing since" tick
  (no `firingSince` field exists, and adding one is new state, out of scope per the "no new mechanics"
  constraint), so `<none>` is the honest placeholder a real tool would show for untracked data, not an
  invented duration.

Drop the current inline `threshold ${value}` label from each data row (redundant once a real `THRESHOLD`
header exists — kept as bare padded values only, matching the header/data convention of every other
column).

#### 2b. `mon slo <name>` mixes formatted and unformatted numbers, and never states pass/fail plainly

`handleSloRead` (`simulator.ts:253-261`) formats `budgetRemaining` with `.toFixed(2)` but prints the
`current` metric value completely unformatted in the same line — e.g. `current 99.5%` next to `budget
remaining 0.10` is already inconsistent, and a metric like `99.949999...` would print far more decimal
places than the budget figure beside it. Additionally, the player has to mentally compare
`budgetRemaining`'s sign to 0 to know if the SLO is in good shape — the exact `>= 0` comparison this
engine's own `sloBudget` objective check already uses (`levelManager.ts:26`) is never surfaced as a word.

**Fix:** format `current` with the same `.toFixed(2)` used for `budgetRemaining`, and append an explicit
`— OK`/`— BREACHED` status word derived from the sign of the already-computed `budgetRemaining` (`>= 0`
→ `OK`, matching the exact threshold every shipped SLO objective already checks against). This is a
derived label from data the engine already computes, not a new computation or new mechanic.

**Risk check:** no shipped level or test asserts the exact unformatted `current` substring — the two
existing `slo read` tests (`simulator.test.ts`) assert on the `budgetRemaining` substring only
(`'0.05'`, `'-0.4'`), both of which round-trip unchanged through `.toFixed(2)`.

## Explicitly out of scope

- **Multi-condition alert creation via a live command.** `AlertCondition`/`additionalConditions` are
  fully modeled and evaluated (`conditionHolds`, `simulator.ts:15-23`), but the only way to create one is
  a level's `initialState` JSON — there is no `--and <metric> <threshold>` flag on `mon alert create`.
  This is unlike `oh-my-kube`'s ReplicaSet case (a resource other *commands* create as a side effect that
  `get`/`describe` then couldn't reach): here, nothing a player types ever produces a multi-condition
  alert as a side effect, so there is no existing internal wiring to connect — adding one would mean
  designing new CLI syntax, which is a new mechanic, not a fidelity fix. Left alone.
- **Negative/zero `--for`/silence-cycle validation.** `--for -3` or `mon silence x -1` produce unusual
  but non-crashing lifecycle behavior (verified by tracing `reevaluateAlert`). Unlike §1a/1b, there is no
  existing sibling guard in this codebase to extend to cover this case (i.e., it would be a brand-new
  validation rule, not a fix for an inconsistency between two already-existing code paths) — left alone
  per the same reasoning that excludes new mechanics.
- **Rewriting `AlertStatus` vocabulary to match raw Prometheus terms** (`inactive` instead of `ok`, etc.).
  Every shipped level's `initialState.alerts[*].status` and every `alertStatus` objective check is a
  literal string from today's vocabulary; renaming would require touching all 18 level JSON files' actual
  values (not just cosmetic output), which the hard constraint on this wave forbids.
- **A multi-line, `describe`-style redesign of `mon slo <name>`'s output**, or extending `<name>{labels}`
  and `TYPE` metadata into `mon metrics` output. Both were considered and rejected: the former is a bigger
  redesign than the two concrete numeric/format problems in §2b warrant; the latter would actually be
  *less* faithful to real Prometheus ad-hoc query output, which does not show a series' type alongside a
  value query either.

## Risk check (level content)

`ObjectiveCheck` (`src/lib/game/objectives.ts:5-9`) has exactly four variants — `commandRan` (verb + ran
name), `alertStatus` (rule status field), `metricValue` (a metric's numeric value), `sloBudget`
(`computeSloBudgetRemaining(...) >= minBudget`) — and `checkObjective` (`levelManager.ts:5-29`) reads
only structured `MonitoringState`/`ranCommands` fields, never any command's rendered `output` string.
Grepped all 18 shipped level JSON files (`src/levels/*.json`): none reference `additionalConditions`
being created live, none reuse an SLO name, none reference a nonexistent metric in `slo create`, and none
use a labeled-metric selector with a missing closing brace. Every fix in this document either (a) adds a
new-but-unreachable-by-any-shipped-level validation rejection, or (b) changes only `CommandResult.output`
text, which no `ObjectiveCheck` variant ever reads — confirmed by reading the type and every call site,
not assumed. `src/levels/index.test.ts`'s scripted-solution replay (all 18 levels) is the empirical
re-verification to run after implementation, per the hard constraint on this wave.
