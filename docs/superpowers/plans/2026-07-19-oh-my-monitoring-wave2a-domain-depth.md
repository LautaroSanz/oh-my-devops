# oh-my-monitoring: Wave 2a Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add labeled/typed metrics, a synthetic `tick`-driven alert lifecycle (`pending`→`firing`→`resolved`, plus `silenced`), multi-condition alerts, recording rules, SLO/error-budget tracking, and silences — plus new levels teaching all of it.

**Architecture:** One function per verb in `simulator.ts` (existing convention, unchanged). Every data-model change is additive (new optional fields / new top-level keys), specifically to avoid two classes of regression already hit in sibling projects this session: (a) a required-field validation change breaking every shipped level's registration, and (b) — a NEW risk specific to THIS repo's stricter validator — silent field-dropping, since `levelValidation.ts` reconstructs objects field-by-field rather than doing presence/type checks on the original object. Read Global Constraints below before starting Task 1.

**Tech Stack:** TypeScript, Vitest, pnpm.

## Global Constraints

- No semicolons? — **check first**: run `grep -c ';$' src/lib/engine/simulator.ts` before writing any code, match whatever this repo's actual convention is.
- **`levelValidation.ts`'s validators RECONSTRUCT objects field-by-field — they do not spread-through or return the original object.** `validateInitialState` returns `{ metrics: ..., alerts: ..., logs: ... }` literally, and `validateAlertRule` returns `{ name, metric, threshold, status }` literally. Adding a new field to `MonitoringState`/`AlertRule` WITHOUT also adding it to the corresponding `validate*` function's return object means the field is **silently stripped from every level at registration time** — not a compile error, not a crash, just quietly wrong behavior (e.g. a level sets `forCycles: 3` expecting a 3-tick delay, but the alert fires on tick 1 because the field never survived validation). This is more dangerous than a loud crash and must be checked explicitly, not assumed, in every task that touches these types.
- Every new `MonitoringState`/`AlertRule` field is added as OPTIONAL with a sensible default when absent (`tick` defaults to `0`, `forCycles` to `0`/immediate-fire, etc.) — so none of the 8 shipped levels' JSON files need any edits.
- No timers, no `Math.random()`, no real elapsed time anywhere — `tick` is a purely synchronous counter advanced only by an explicit `mon tick` command.
- No level JSON changes needed for Tasks 1-6 (only Task 7 touches levels) — confirmed safe since no shipped level references any new field/verb yet. Verify this empirically per-task via the existing test suite.

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-monitoring/docs/superpowers/specs/2026-07-19-oh-my-monitoring-wave2a-domain-depth-design.md`

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-monitoring` first.

---

## Task 1: Data model + parser `--for` flag + validation guard updates + new `ObjectiveCheck` types

**Files:**
- Modify: `src/lib/engine/monitoring.ts`
- Modify: `src/lib/engine/parser.ts`
- Modify: `src/lib/game/objectives.ts`
- Modify: `src/lib/game/levelValidation.ts`
- Test: `src/lib/engine/parser.test.ts`, `src/lib/game/levelValidation.test.ts`

**Interfaces:** Produces every new type this whole plan depends on. This task deliberately does NOT implement any new verb's runtime behavior (Tasks 2-6 do) — it only makes the new shapes exist, parseable, and validated correctly.

- [ ] **Step 1: Confirm code style**

```bash
grep -c ';$' src/lib/engine/simulator.ts src/lib/engine/parser.ts
```

Match whatever you find in every step below.

- [ ] **Step 2: Write the failing tests**

Add to `src/lib/engine/parser.test.ts`:

```ts
  it('parses alert create with an optional --for flag', () => {
    const cmd = parseCommand('mon alert create slow_burn error_rate 5 --for 3')
    expect(cmd).toEqual({ verb: 'alertCreate', name: 'slow_burn', metric: 'error_rate', threshold: 5, forCycles: 3 })
  })

  it('alert create without --for has forCycles undefined', () => {
    const cmd = parseCommand('mon alert create high_cpu cpu_usage 80')
    expect(cmd?.forCycles).toBeUndefined()
  })

  it('parses mon tick', () => {
    expect(parseCommand('mon tick')).toEqual({ verb: 'tick' })
  })

  it('parses metrics set', () => {
    const cmd = parseCommand('mon metrics set cpu_usage 42')
    expect(cmd).toEqual({ verb: 'metricsSet', name: 'cpu_usage', value: 42 })
  })

  it('parses a labeled metric query', () => {
    const cmd = parseCommand('mon metrics http_requests_total{status=500}')
    expect(cmd?.verb).toBe('metrics')
    expect(cmd?.name).toBe('http_requests_total')
    expect(cmd?.labels).toEqual({ status: '500' })
  })

  it('parses record', () => {
    const cmd = parseCommand('mon record error_ratio http_errors_total / http_requests_total')
    expect(cmd).toEqual({ verb: 'record', name: 'error_ratio', metricA: 'http_errors_total', op: '/', metricB: 'http_requests_total' })
  })

  it('parses slo create', () => {
    const cmd = parseCommand('mon slo create checkout_slo success_rate 99.9')
    expect(cmd).toEqual({ verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 })
  })

  it('parses slo read', () => {
    const cmd = parseCommand('mon slo checkout_slo')
    expect(cmd).toEqual({ verb: 'sloRead', name: 'checkout_slo' })
  })

  it('parses silence', () => {
    const cmd = parseCommand('mon silence noisy_check 5')
    expect(cmd).toEqual({ verb: 'silence', name: 'noisy_check', cycles: 5 })
  })
```

Add to `src/lib/game/levelValidation.test.ts` (following its existing pattern):

```ts
  it('accepts an alert rule with the new optional lifecycle fields', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: {
        metrics: { m: 1 },
        alerts: { a: { name: 'a', metric: 'm', threshold: 0, status: 'pending', forCycles: 3, pendingSince: 0 } },
        logs: [],
      },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'metrics' } }],
      hints: [],
    })
    expect(level.initialState.alerts.a.forCycles).toBe(3)
    expect(level.initialState.alerts.a.pendingSince).toBe(0)
  })

  it('defaults tick to 0 when absent from initialState', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'metrics' } }],
      hints: [],
    })
    expect(level.initialState.tick).toBe(0)
  })

  it('defaults labeledMetrics to an empty array when absent', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'metrics' } }],
      hints: [],
    })
    expect(level.initialState.labeledMetrics).toEqual([])
  })

  it('accepts the new alertStatus values (pending/resolved/silenced)', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'alertStatus', name: 'a', status: 'silenced' } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'alertStatus', name: 'a', status: 'silenced' })
  })

  it('accepts a metricValue objective check', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'metricValue', name: 'error_ratio', value: 0.5 } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'metricValue', name: 'error_ratio', value: 0.5 })
  })

  it('accepts a sloBudget objective check', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'sloBudget', name: 'checkout_slo', minBudget: 0 } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'sloBudget', name: 'checkout_slo', minBudget: 0 })
  })
```

- [ ] **Step 3: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/game/levelValidation.test.ts
```

- [ ] **Step 4: Extend `monitoring.ts`**

Change `AlertStatus` from:

```ts
export type AlertStatus = 'ok' | 'firing' | 'acked'
```

to:

```ts
export type AlertStatus = 'ok' | 'pending' | 'firing' | 'acked' | 'resolved' | 'silenced'
```

Add above `AlertRule`:

```ts
export interface AlertCondition {
  metric: string
  threshold: number
}
```

Change `AlertRule` from:

```ts
export interface AlertRule {
  name: string
  metric: string
  threshold: number
  status: AlertStatus
}
```

to:

```ts
export interface AlertRule {
  name: string
  metric: string
  threshold: number
  status: AlertStatus
  additionalConditions?: AlertCondition[]
  forCycles?: number
  pendingSince?: number
  silencedUntil?: number
}
```

Add:

```ts
export type MetricType = 'counter' | 'gauge' | 'histogram'

export interface LabeledMetric {
  name: string
  type: MetricType
  labels: Record<string, string>
  value: number
}

export interface SloRule {
  name: string
  metric: string
  target: number
}
```

Change `MonitoringState` from:

```ts
export interface MonitoringState {
  metrics: Record<string, number>
  alerts: Record<string, AlertRule>
  logs: LogLine[]
}
```

to:

```ts
export interface MonitoringState {
  metrics: Record<string, number>
  labeledMetrics: LabeledMetric[]
  alerts: Record<string, AlertRule>
  slos: Record<string, SloRule>
  logs: LogLine[]
  tick: number
}
```

Change `MonVerb` from:

```ts
export type MonVerb = 'metrics' | 'logs' | 'alertCreate' | 'alertList' | 'ack'
```

to:

```ts
export type MonVerb = 'metrics' | 'metricsSet' | 'logs' | 'alertCreate' | 'alertList' | 'ack' | 'tick' | 'record' | 'sloCreate' | 'sloRead' | 'silence'
```

Change `ParsedCommand` from:

```ts
export interface ParsedCommand {
  verb: MonVerb
  name?: string
  metric?: string
  threshold?: number
}
```

to:

```ts
export interface ParsedCommand {
  verb: MonVerb
  name?: string
  metric?: string
  threshold?: number
  forCycles?: number
  value?: number
  labels?: Record<string, string>
  metricA?: string
  metricB?: string
  op?: '+' | '-' | '*' | '/'
  cycles?: number
}
```

- [ ] **Step 5: Extend `parser.ts`**

Add `'tick'`, `'record'`, `'slo'`, `'silence'` to `VALID_VERBS`:

```ts
const VALID_VERBS: ReadonlySet<string> = new Set(['metrics', 'logs', 'alert', 'ack', 'tick', 'record', 'slo', 'silence'])
```

Change the `alert create` branch to parse an optional trailing `--for <N>`:

```ts
    if (subcommand === 'create') {
      const parsedThreshold = rest[2] !== undefined ? Number(rest[2]) : NaN
      let forCycles: number | undefined
      const forIdx = rest.indexOf('--for')
      if (forIdx !== -1 && rest[forIdx + 1] !== undefined) {
        const parsed = Number(rest[forIdx + 1])
        if (Number.isFinite(parsed)) forCycles = parsed
      }
      return {
        verb: 'alertCreate',
        name: rest[0],
        metric: rest[1],
        threshold: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
        forCycles,
      }
    }
```

Change the `metrics`/`logs`/`ack` dispatch block — add `set` handling for `metrics` and a labeled-selector parse. Change:

```ts
  const rest = tokens.slice(2)

  switch (verb) {
    case 'metrics':
      return { verb: 'metrics', name: rest[0] }
    case 'logs':
      return { verb: 'logs', name: rest[0] }
    case 'ack':
      return { verb: 'ack', name: rest[0] }
    default:
      return null
  }
```

to:

```ts
  const rest = tokens.slice(2)

  switch (verb) {
    case 'metrics': {
      if (rest[0] === 'set') {
        const value = rest[2] !== undefined ? Number(rest[2]) : NaN
        return { verb: 'metricsSet', name: rest[1], value: Number.isFinite(value) ? value : undefined }
      }
      const selector = rest[0] ?? ''
      const braceIdx = selector.indexOf('{')
      if (braceIdx === -1) return { verb: 'metrics', name: selector }
      const name = selector.slice(0, braceIdx)
      const labelPart = selector.slice(braceIdx + 1, selector.indexOf('}'))
      const labels: Record<string, string> = {}
      for (const pair of labelPart.split(',')) {
        const eqIdx = pair.indexOf('=')
        if (eqIdx === -1) continue
        labels[pair.slice(0, eqIdx)] = pair.slice(eqIdx + 1)
      }
      return { verb: 'metrics', name, labels }
    }
    case 'logs':
      return { verb: 'logs', name: rest[0] }
    case 'ack':
      return { verb: 'ack', name: rest[0] }
    case 'tick':
      return { verb: 'tick' }
    case 'record': {
      const op = rest[2]
      return {
        verb: 'record',
        name: rest[0],
        metricA: rest[1],
        op: (op === '+' || op === '-' || op === '*' || op === '/') ? op : undefined,
        metricB: rest[3],
      }
    }
    case 'slo': {
      if (rest[0] === 'create') {
        const target = rest[3] !== undefined ? Number(rest[3]) : NaN
        return { verb: 'sloCreate', name: rest[1], metric: rest[2], target: Number.isFinite(target) ? target : undefined }
      }
      return { verb: 'sloRead', name: rest[0] }
    }
    case 'silence': {
      const cycles = rest[1] !== undefined ? Number(rest[1]) : NaN
      return { verb: 'silence', name: rest[0], cycles: Number.isFinite(cycles) ? cycles : undefined }
    }
    default:
      return null
  }
```

(`mon metrics <name>{labels}` relies on the tokenizer treating `name{labels}` as ONE token since there's no whitespace inside — confirm this is true given the existing `tokenize` function, which splits only on whitespace/quotes; it is, since `{`/`}`/`,`/`=` aren't whitespace.)

- [ ] **Step 6: Add the 2 new `ObjectiveCheck` types to `objectives.ts`**

Change:

```ts
export type ObjectiveCheck =
  | { type: 'commandRan'; verb: MonVerb; name?: string }
  | { type: 'alertStatus'; name: string; status: AlertStatus }
```

to:

```ts
export type ObjectiveCheck =
  | { type: 'commandRan'; verb: MonVerb; name?: string }
  | { type: 'alertStatus'; name: string; status: AlertStatus }
  | { type: 'metricValue'; name: string; value: number }
  | { type: 'sloBudget'; name: string; minBudget: number }
```

- [ ] **Step 7: Update `levelValidation.ts` — this is the step most likely to silently drop a field if done carelessly**

Change `VALID_ALERT_STATUSES`:

```ts
const VALID_ALERT_STATUSES: ReadonlySet<string> = new Set(['ok', 'pending', 'firing', 'acked', 'resolved', 'silenced'])
```

Change `validateAlertRule` from:

```ts
function validateAlertRule(value: unknown, levelId: string, field: string): AlertRule {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
  const metric = requireNonEmptyString(value.metric, levelId, `${field}.metric`)
  if (typeof value.threshold !== 'number') fail(levelId, `${field}.threshold`, 'must be a number')
  const threshold = value.threshold as number
  const status = requireAlertStatus(value.status, levelId, `${field}.status`)
  return { name, metric, threshold, status }
}
```

to:

```ts
function validateAlertCondition(value: unknown, levelId: string, field: string): AlertCondition {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const metric = requireNonEmptyString(value.metric, levelId, `${field}.metric`)
  if (typeof value.threshold !== 'number') fail(levelId, `${field}.threshold`, 'must be a number')
  return { metric, threshold: value.threshold }
}

function validateAlertRule(value: unknown, levelId: string, field: string): AlertRule {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
  const metric = requireNonEmptyString(value.metric, levelId, `${field}.metric`)
  if (typeof value.threshold !== 'number') fail(levelId, `${field}.threshold`, 'must be a number')
  const threshold = value.threshold as number
  const status = requireAlertStatus(value.status, levelId, `${field}.status`)

  const rule: AlertRule = { name, metric, threshold, status }

  if (value.additionalConditions !== undefined) {
    if (!Array.isArray(value.additionalConditions)) fail(levelId, `${field}.additionalConditions`, 'must be an array when present')
    rule.additionalConditions = value.additionalConditions.map((c, i) => validateAlertCondition(c, levelId, `${field}.additionalConditions[${i}]`))
  }
  if (value.forCycles !== undefined) {
    if (typeof value.forCycles !== 'number') fail(levelId, `${field}.forCycles`, 'must be a number when present')
    rule.forCycles = value.forCycles
  }
  if (value.pendingSince !== undefined) {
    if (typeof value.pendingSince !== 'number') fail(levelId, `${field}.pendingSince`, 'must be a number when present')
    rule.pendingSince = value.pendingSince
  }
  if (value.silencedUntil !== undefined) {
    if (typeof value.silencedUntil !== 'number') fail(levelId, `${field}.silencedUntil`, 'must be a number when present')
    rule.silencedUntil = value.silencedUntil
  }

  return rule
}
```

Add a `validateLabeledMetric`/`validateLabeledMetrics` pair and a `validateSlos` function, and change `validateInitialState` from:

```ts
function validateInitialState(value: unknown, levelId: string): MonitoringState {
  const field = 'initialState'
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  return {
    metrics: validateMetrics(value.metrics, levelId, `${field}.metrics`),
    alerts: validateAlerts(value.alerts, levelId, `${field}.alerts`),
    logs: validateLogs(value.logs, levelId, `${field}.logs`),
  }
}
```

to:

```ts
const VALID_METRIC_TYPES: ReadonlySet<string> = new Set(['counter', 'gauge', 'histogram'])

function validateLabeledMetric(value: unknown, levelId: string, field: string): LabeledMetric {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
  const allowedTypes = `must be one of: ${[...VALID_METRIC_TYPES].join(', ')}`
  if (typeof value.type !== 'string' || !VALID_METRIC_TYPES.has(value.type)) fail(levelId, `${field}.type`, allowedTypes)
  if (!isRecord(value.labels)) fail(levelId, `${field}.labels`, 'must be an object of string to string')
  const labels: Record<string, string> = {}
  for (const [k, v] of Object.entries(value.labels)) {
    if (typeof v !== 'string') fail(levelId, `${field}.labels.${k}`, 'must be a string')
    labels[k] = v
  }
  if (typeof value.value !== 'number') fail(levelId, `${field}.value`, 'must be a number')
  return { name, type: value.type as MetricType, labels, value: value.value }
}

function validateLabeledMetrics(value: unknown, levelId: string, field: string): LabeledMetric[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail(levelId, field, 'must be an array when present')
  return value.map((entry, i) => validateLabeledMetric(entry, levelId, `${field}[${i}]`))
}

function validateSloRule(value: unknown, levelId: string, field: string): SloRule {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
  const metric = requireNonEmptyString(value.metric, levelId, `${field}.metric`)
  if (typeof value.target !== 'number') fail(levelId, `${field}.target`, 'must be a number')
  return { name, metric, target: value.target }
}

function validateSlos(value: unknown, levelId: string, field: string): Record<string, SloRule> {
  if (value === undefined) return {}
  if (!isRecord(value)) fail(levelId, field, 'must be an object of slo name to SloRule when present')
  const slos: Record<string, SloRule> = {}
  for (const [key, rule] of Object.entries(value)) {
    slos[key] = validateSloRule(rule, levelId, `${field}.${key}`)
  }
  return slos
}

function validateInitialState(value: unknown, levelId: string): MonitoringState {
  const field = 'initialState'
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const tick = value.tick
  if (tick !== undefined && typeof tick !== 'number') fail(levelId, `${field}.tick`, 'must be a number when present')
  return {
    metrics: validateMetrics(value.metrics, levelId, `${field}.metrics`),
    labeledMetrics: validateLabeledMetrics(value.labeledMetrics, levelId, `${field}.labeledMetrics`),
    alerts: validateAlerts(value.alerts, levelId, `${field}.alerts`),
    slos: validateSlos(value.slos, levelId, `${field}.slos`),
    logs: validateLogs(value.logs, levelId, `${field}.logs`),
    tick: typeof tick === 'number' ? tick : 0,
  }
}
```

Change `validateObjectiveCheck`'s final `if`/`return` chain — add 2 new branches before the terminal `fail`:

```ts
  if (value.type === 'metricValue') {
    const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
    if (typeof value.value !== 'number') fail(levelId, `${field}.value`, 'must be a number')
    return { type: 'metricValue', name, value: value.value }
  }

  if (value.type === 'sloBudget') {
    const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
    if (typeof value.minBudget !== 'number') fail(levelId, `${field}.minBudget`, 'must be a number')
    return { type: 'sloBudget', name, minBudget: value.minBudget }
  }

  return fail(levelId, `${field}.type`, 'must be one of: commandRan, alertStatus, metricValue, sloBudget')
```

Add the new type imports at the top of `levelValidation.ts`: `MetricType, LabeledMetric, SloRule, AlertCondition` alongside the existing `MonitoringState, AlertRule, LogLine, MonVerb, AlertStatus` import from `'../engine/monitoring'`.

- [ ] **Step 8: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/game/levelValidation.test.ts
```

- [ ] **Step 9: Confirm the FULL suite and type-check still pass — this task should NOT leave anything red**

Unlike the analogous foundational task in a sibling project, this task does not need to leave `simulator.ts` in a deliberately-broken state, because `MonitoringState`'s new fields (`labeledMetrics`, `slos`, `tick`) are additive to an object literal `createMonitoringState()` already constructs in one place — update it now:

```ts
export function createMonitoringState(): MonitoringState {
  return { metrics: {}, labeledMetrics: {}, alerts: {}, slos: {}, logs: [], tick: 0 }
}
```

Wait — `labeledMetrics` is an ARRAY (`LabeledMetric[]`), not a record; fix: `labeledMetrics: []`. And `applyCommand`'s switch in `simulator.ts` needs a stub or fallthrough for the 6 new `MonVerb` members (`metricsSet`, `tick`, `record`, `sloCreate`, `sloRead`, `silence`) to satisfy exhaustiveness — add:

```ts
    case 'metricsSet': return { state, output: 'not yet implemented', error: true }
    case 'tick': return { state, output: 'not yet implemented', error: true }
    case 'record': return { state, output: 'not yet implemented', error: true }
    case 'sloCreate': return { state, output: 'not yet implemented', error: true }
    case 'sloRead': return { state, output: 'not yet implemented', error: true }
    case 'silence': return { state, output: 'not yet implemented', error: true }
```

```bash
pnpm check && pnpm exec vitest run
```

Expected: 0 type errors, full suite green (this task adds test coverage and type/validation plumbing without leaving any deliberate RED — the 6 stub verbs are unreachable from any existing level, so nothing regresses).

- [ ] **Step 10: Commit**

```bash
git add src/lib/engine/monitoring.ts src/lib/engine/parser.ts src/lib/engine/simulator.ts src/lib/game/objectives.ts src/lib/game/levelValidation.ts src/lib/engine/parser.test.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add labeled/typed metrics, alert lifecycle fields, SLO/multi-condition types, --for flag, new objective checks"
```

---

## Task 2: Labeled metrics (`mon metrics <name>{labels}`)

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleMetrics`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
  it('reads a labeled metric by exact label match', () => {
    const state = { ...createMonitoringState(), labeledMetrics: [
      { name: 'http_requests_total', type: 'counter' as const, labels: { status: '500' }, value: 12 },
      { name: 'http_requests_total', type: 'counter' as const, labels: { status: '200' }, value: 943 },
    ] }
    const result = applyCommand(state, { verb: 'metrics', name: 'http_requests_total', labels: { status: '500' } })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('12')
  })

  it('errors when no labeled series matches', () => {
    const state = { ...createMonitoringState(), labeledMetrics: [
      { name: 'http_requests_total', type: 'counter' as const, labels: { status: '200' }, value: 943 },
    ] }
    const result = applyCommand(state, { verb: 'metrics', name: 'http_requests_total', labels: { status: '500' } })
    expect(result.error).toBe(true)
  })

  it('errors when more than one labeled series matches (ambiguous selector)', () => {
    const state = { ...createMonitoringState(), labeledMetrics: [
      { name: 'http_requests_total', type: 'counter' as const, labels: { status: '500', method: 'GET' }, value: 5 },
      { name: 'http_requests_total', type: 'counter' as const, labels: { status: '500', method: 'POST' }, value: 7 },
    ] }
    const result = applyCommand(state, { verb: 'metrics', name: 'http_requests_total', labels: { status: '500' } })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Extend `handleMetrics`**

Change:

```ts
function handleMetrics(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"mon metrics" requires a metric name.', error: true }
  }

  if (!hasOwn(state.metrics, cmd.name)) {
    return { state, output: `Error: metric not found: ${cmd.name}`, error: true }
  }

  const value = state.metrics[cmd.name]
  return { state, output: `${cmd.name} = ${value}` }
}
```

to:

```ts
function handleMetrics(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"mon metrics" requires a metric name.', error: true }
  }

  if (cmd.labels) {
    const matches = state.labeledMetrics.filter(
      (m) => m.name === cmd.name && Object.entries(cmd.labels!).every(([k, v]) => m.labels[k] === v),
    )
    if (matches.length === 0) {
      return { state, output: `Error: no series found for ${cmd.name}{${formatLabels(cmd.labels)}}`, error: true }
    }
    if (matches.length > 1) {
      return { state, output: `Error: ambiguous selector, ${matches.length} series match ${cmd.name}{${formatLabels(cmd.labels)}}`, error: true }
    }
    return { state, output: `${cmd.name}{${formatLabels(matches[0].labels)}} = ${matches[0].value}` }
  }

  if (!hasOwn(state.metrics, cmd.name)) {
    return { state, output: `Error: metric not found: ${cmd.name}`, error: true }
  }

  const value = state.metrics[cmd.name]
  return { state, output: `${cmd.name} = ${value}` }
}
```

Add a small helper near the top of the file:

```ts
function formatLabels(labels: Record<string, string>): string {
  return Object.entries(labels).map(([k, v]) => `${k}="${v}"`).join(',')
}
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: mon metrics <name>{labels} reads a labeled metric series by exact match"
```

---

## Task 3: `mon tick` + alert re-evaluation

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleTick`, a shared `reevaluateAlert` helper, and `handleAlertCreate`'s status computation reworked to use it)
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:** `reevaluateAlert(rule, state, currentTick)` is the single source of truth for alert-status transitions, used by both `alert create`'s initial computation (at `tick=0`) and every subsequent `mon tick`.

- [ ] **Step 1: Write the failing tests**

```ts
  function withMetricAndAlert(metricValue: number, threshold: number, forCycles?: number) {
    let state = { ...createMonitoringState(), metrics: { m: metricValue } }
    const cmd: ParsedCommand = { verb: 'alertCreate', name: 'a', metric: 'm', threshold, forCycles }
    return applyCommand(state, cmd).state
  }

  it('alert create with --for starts pending, not firing, when the condition holds', () => {
    const state = withMetricAndAlert(90, 80, 3)
    expect(state.alerts.a.status).toBe('pending')
    expect(state.alerts.a.pendingSince).toBe(0)
  })

  it('tick promotes pending to firing once forCycles have elapsed', () => {
    let state = withMetricAndAlert(90, 80, 2)
    state = applyCommand(state, { verb: 'tick' }).state
    expect(state.alerts.a.status).toBe('pending')
    state = applyCommand(state, { verb: 'tick' }).state
    expect(state.alerts.a.status).toBe('firing')
  })

  it('without --for, alert create still fires immediately (backward compatible)', () => {
    const state = withMetricAndAlert(90, 80)
    expect(state.alerts.a.status).toBe('firing')
  })

  it('tick resolves a firing alert once the metric drops below threshold via metrics set', () => {
    let state = withMetricAndAlert(90, 80)
    state = applyCommand(state, { verb: 'metricsSet', name: 'm', value: 50 }).state
    state = applyCommand(state, { verb: 'tick' }).state
    expect(state.alerts.a.status).toBe('resolved')
  })

  it('tick resolves an acked alert once the metric clears', () => {
    let state = withMetricAndAlert(90, 80)
    state = applyCommand(state, { verb: 'ack', name: 'a' }).state
    state = applyCommand(state, { verb: 'metricsSet', name: 'm', value: 50 }).state
    state = applyCommand(state, { verb: 'tick' }).state
    expect(state.alerts.a.status).toBe('resolved')
  })

  it('a silenced alert stays silenced until its cycle count expires, regardless of condition', () => {
    let state = withMetricAndAlert(90, 80)
    state = applyCommand(state, { verb: 'silence', name: 'a', cycles: 2 }).state
    state = applyCommand(state, { verb: 'tick' }).state
    expect(state.alerts.a.status).toBe('silenced')
    state = applyCommand(state, { verb: 'tick' }).state
    expect(state.alerts.a.status).not.toBe('silenced')
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add `reevaluateAlert` and `handleTick`, rework `handleAlertCreate`**

Add near the top of `simulator.ts`, after `hasOwn`:

```ts
function conditionHolds(rule: AlertRule, state: MonitoringState): boolean {
  const primary = hasOwn(state.metrics, rule.metric) ? state.metrics[rule.metric] : undefined
  if (primary === undefined || !(primary > rule.threshold)) return false
  for (const cond of rule.additionalConditions ?? []) {
    const value = hasOwn(state.metrics, cond.metric) ? state.metrics[cond.metric] : undefined
    if (value === undefined || !(value > cond.threshold)) return false
  }
  return true
}

function reevaluateAlert(rule: AlertRule, state: MonitoringState, currentTick: number): AlertRule {
  if (rule.status === 'silenced') {
    if (rule.silencedUntil !== undefined && currentTick >= rule.silencedUntil) {
      return reevaluateAlert({ ...rule, status: 'ok', silencedUntil: undefined }, state, currentTick)
    }
    return rule
  }

  const holds = conditionHolds(rule, state)

  if (rule.status === 'ok' || rule.status === 'resolved') {
    if (!holds) return { ...rule, status: 'ok' }
    if (!rule.forCycles) return { ...rule, status: 'firing' }
    return { ...rule, status: 'pending', pendingSince: currentTick }
  }

  if (rule.status === 'pending') {
    if (!holds) return { ...rule, status: 'ok', pendingSince: undefined }
    const since = rule.pendingSince ?? currentTick
    if (currentTick - since >= (rule.forCycles ?? 0)) return { ...rule, status: 'firing', pendingSince: undefined }
    return rule
  }

  if (rule.status === 'firing' || rule.status === 'acked') {
    if (!holds) return { ...rule, status: 'resolved' }
    return rule
  }

  return rule
}
```

Change `handleAlertCreate`'s status computation — from:

```ts
  const value = state.metrics[cmd.metric]

  const rule: AlertRule = {
    name: cmd.name,
    metric: cmd.metric,
    threshold: cmd.threshold,
    status: value > cmd.threshold ? 'firing' : 'ok',
  }
```

to:

```ts
  const draft: AlertRule = {
    name: cmd.name,
    metric: cmd.metric,
    threshold: cmd.threshold,
    status: 'ok',
    forCycles: cmd.forCycles,
  }
  const rule = reevaluateAlert(draft, state, state.tick)
```

Add `handleTick`:

```ts
function handleTick(state: MonitoringState): CommandResult {
  const tick = state.tick + 1
  const alerts: Record<string, AlertRule> = {}
  for (const [key, rule] of Object.entries(state.alerts)) {
    alerts[key] = reevaluateAlert(rule, state, tick)
  }
  return { state: { ...state, tick, alerts }, output: `tick ${tick}` }
}
```

Replace the `case 'tick':` stub in `applyCommand`'s switch with:

```ts
    case 'tick': return handleTick(state)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: mon tick re-evaluates every alert (pending/firing/resolved/silenced lifecycle)"
```

---

## Task 4: `mon metrics set` + `mon record`

**Already done — read before starting:** Task 3's implementer found that its own brief tests required `mon metrics set` to actually work before `mon tick` could resolve a firing alert, so they pulled `handleMetricsSet` forward verbatim from this task's Step 3 below, plus its 2 tests (already committed in `4653f2b`, verified against this task's own code). **Only `handleRecord` remains to implement in this task.** Skip re-implementing `handleMetricsSet` — confirm it's present (`grep -n "function handleMetricsSet" src/lib/engine/simulator.ts`) and its 2 tests pass, then proceed straight to `handleRecord`.

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleRecord` only — `handleMetricsSet` already done, see above)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing test (only the `record` tests — `metricsSet` tests already exist)**

```ts
  it('record computes a derived metric from two existing ones', () => {
    const state = { ...createMonitoringState(), metrics: { errors: 5, requests: 100 } }
    const result = applyCommand(state, { verb: 'record', name: 'error_ratio', metricA: 'errors', op: '/', metricB: 'requests' })
    expect(result.error).toBeFalsy()
    expect(result.state.metrics.error_ratio).toBe(0.05)
  })

  it('record errors when a referenced metric does not exist', () => {
    const state = { ...createMonitoringState(), metrics: { errors: 5 } }
    const result = applyCommand(state, { verb: 'record', name: 'error_ratio', metricA: 'errors', op: '/', metricB: 'requests' })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add `handleRecord`** (`handleMetricsSet` already exists — do not re-add it)

```ts
function handleRecord(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.metricA || !cmd.op || !cmd.metricB) {
    return { state, output: '"mon record" requires a name, two metrics, and an operator (+, -, *, /).', error: true }
  }
  if (!hasOwn(state.metrics, cmd.metricA)) {
    return { state, output: `Error: metric not found: ${cmd.metricA}`, error: true }
  }
  if (!hasOwn(state.metrics, cmd.metricB)) {
    return { state, output: `Error: metric not found: ${cmd.metricB}`, error: true }
  }

  const a = state.metrics[cmd.metricA]
  const b = state.metrics[cmd.metricB]
  let value: number
  switch (cmd.op) {
    case '+': value = a + b; break
    case '-': value = a - b; break
    case '*': value = a * b; break
    case '/': value = b === 0 ? NaN : a / b; break
  }

  return {
    state: { ...state, metrics: { ...state.metrics, [cmd.name]: value } },
    output: `${cmd.name} = ${value}`,
  }
}
```

Replace the `case 'record':` stub with (the `case 'metricsSet':` case is already wired by Task 3 — do not touch it):

```ts
    case 'record': return handleRecord(state, cmd)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: mon record computes a derived metric from two existing ones"
```

---

## Task 5: SLO / error budget (`mon slo create`, `mon slo <name>`)

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleSloCreate`, `handleSloRead`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
  it('slo create registers a new SLO rule', () => {
    const state = { ...createMonitoringState(), metrics: { success_rate: 99.95 } }
    const result = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 })
    expect(result.error).toBeFalsy()
    expect(result.state.slos.checkout_slo).toEqual({ name: 'checkout_slo', metric: 'success_rate', target: 99.9 })
  })

  it('slo read computes the current error budget remaining from the live metric', () => {
    let state = { ...createMonitoringState(), metrics: { success_rate: 99.95 } }
    state = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 }).state
    const result = applyCommand(state, { verb: 'sloRead', name: 'checkout_slo' })
    expect(result.output).toContain('0.05')
  })

  it('slo read reflects a metric change without recreating the SLO', () => {
    let state = { ...createMonitoringState(), metrics: { success_rate: 99.95 } }
    state = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 }).state
    state = applyCommand(state, { verb: 'metricsSet', name: 'success_rate', value: 99.5 }).state
    const result = applyCommand(state, { verb: 'sloRead', name: 'checkout_slo' })
    expect(result.output).toContain('-0.4')
  })

  it('slo read errors when the slo does not exist', () => {
    const result = applyCommand(createMonitoringState(), { verb: 'sloRead', name: 'ghost' })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add `computeSloBudgetRemaining`, `handleSloCreate`/`handleSloRead`**

**Ground truth check (already resolved — do not re-derive):** Task 1 committed `target?: number` as its own distinct field on `ParsedCommand` (not a reuse of `threshold`) — confirmed via `grep -n "sloCreate\|target" src/lib/engine/parser.ts src/lib/engine/monitoring.ts`, which shows `parser.ts`'s `sloCreate` branch already populates `target: Number.isFinite(target) ? target : undefined`. Use `cmd.target` below, not `cmd.threshold`.

Export a standalone budget-computation helper so Task 7 can reuse the exact same formula from `levelManager.ts`'s `checkObjective` (DRY — the formula must not be duplicated):

```ts
export function computeSloBudgetRemaining(rule: SloRule, state: MonitoringState): number {
  const metricValue = hasOwn(state.metrics, rule.metric) ? state.metrics[rule.metric] : 0
  const errorBudgetAllowed = 100 - rule.target
  const errorBudgetUsed = 100 - metricValue
  return errorBudgetAllowed - errorBudgetUsed
}

function handleSloCreate(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.metric || cmd.target === undefined) {
    return { state, output: '"mon slo create" requires a name, a metric and a target percent.', error: true }
  }
  const rule: SloRule = { name: cmd.name, metric: cmd.metric, target: cmd.target }
  return {
    state: { ...state, slos: { ...state.slos, [cmd.name]: rule } },
    output: `SLO "${cmd.name}" created on ${cmd.metric} (target ${cmd.target}%).`,
  }
}

function handleSloRead(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"mon slo" requires an SLO name.', error: true }
  if (!hasOwn(state.slos, cmd.name)) {
    return { state, output: `Error: SLO not found: ${cmd.name}`, error: true }
  }
  const rule = state.slos[cmd.name]
  const budgetRemaining = computeSloBudgetRemaining(rule, state)
  return { state, output: `${cmd.name}: budget remaining ${budgetRemaining.toFixed(2)} (target ${rule.target}%, current ${hasOwn(state.metrics, rule.metric) ? state.metrics[rule.metric] : 0}%)` }
}
```

Replace the `case 'sloCreate':`/`case 'sloRead':` stubs with:

```ts
    case 'sloCreate': return handleSloCreate(state, cmd)
    case 'sloRead': return handleSloRead(state, cmd)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: mon slo create/read computes error budget remaining from the live metric"
```

---

## Task 6: Silences (`mon silence`)

**Already done — this task is verify-only, do not re-implement.** Task 3's implementer found that its own brief tests required `mon silence` to actually work before a silenced alert's expiry could be tested, so they pulled `handleSilence` forward verbatim from Step 3 below, plus its 2 tests, plus the switch-case wiring (already committed in `4653f2b`). Every step below is satisfied already. Run Step 4's commands to confirm (`grep -n "function handleSilence" src/lib/engine/simulator.ts` should find it; `grep -n "not yet implemented" src/lib/engine/simulator.ts` should return nothing since Task 4/5 close out the remaining stubs), then skip straight to reporting DONE — no new commit needed for this task since there is nothing left to change.

One disclosed fix already applied during Task 3: the Step 1 test below's first `let state = …` needed an explicit `: MonitoringState` type annotation (a real TS structural-typing gap in this exact snippet — without it, `state`'s inferred type is the literal `{ metrics: { m: number } }` rather than `MonitoringState`, which then fails to accept the broader `Record<string, number>` shape on reassignment). The committed test already has this fix; if you were about to write this test fresh, use `let state: MonitoringState = { ...createMonitoringState(), metrics: { m: 90 } }`.

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleSilence`) — already done, see above
- Test: `src/lib/engine/simulator.test.ts` — already done, see above

- [ ] **Step 1: Write the failing tests**

```ts
  it('silence sets an alert to silenced for N cycles', () => {
    let state = { ...createMonitoringState(), metrics: { m: 90 } }
    state = applyCommand(state, { verb: 'alertCreate', name: 'a', metric: 'm', threshold: 80 }).state
    const result = applyCommand(state, { verb: 'silence', name: 'a', cycles: 3 })
    expect(result.error).toBeFalsy()
    expect(result.state.alerts.a.status).toBe('silenced')
    expect(result.state.alerts.a.silencedUntil).toBe(3)
  })

  it('silence errors when the alert does not exist', () => {
    const result = applyCommand(createMonitoringState(), { verb: 'silence', name: 'ghost', cycles: 3 })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add `handleSilence`**

```ts
function handleSilence(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || cmd.cycles === undefined) {
    return { state, output: '"mon silence" requires an alert name and a cycle count.', error: true }
  }
  if (!hasOwn(state.alerts, cmd.name)) {
    return { state, output: `Error: alert rule "${cmd.name}" not found.`, error: true }
  }
  const existing = state.alerts[cmd.name]
  const rule: AlertRule = { ...existing, status: 'silenced', silencedUntil: state.tick + cmd.cycles }
  return {
    state: { ...state, alerts: { ...state.alerts, [cmd.name]: rule } },
    output: `Alert rule "${cmd.name}" silenced for ${cmd.cycles} cycle(s).`,
  }
}
```

Replace the `case 'silence':` stub with:

```ts
    case 'silence': return handleSilence(state, cmd)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check && pnpm exec vitest run
```

Expected: full suite green, and NO stub cases remain in `applyCommand`'s switch (confirm via `grep -n "not yet implemented" src/lib/engine/simulator.ts` — should return nothing).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: mon silence suppresses an alert for N tick cycles"
```

---

## Task 7: The `advanced` levels + registry wiring

**Plan amendment (found by Task 1's implementer, fixed here — read before starting):** Task 1 added the `metricValue`/`sloBudget` `ObjectiveCheck` variants to the type union, which made `levelManager.ts`'s `checkObjective` switch non-exhaustive. No task in the original 8-task plan wired real evaluation logic for them, so Task 1's implementer correctly added temporary `return false` (fail-closed) stubs for both cases to keep the build green, and flagged that whichever task authors levels using these checks (this one) must replace the stubs with real logic first — otherwise advanced-05/advanced-06 below can never be completed by a player. **Step 0 below does that. Do it before authoring any level JSON.**

**Files:**
- Modify: `src/lib/game/levelManager.ts` (`checkObjective`'s `metricValue`/`sloBudget` cases — replace the Task 1 stubs with real logic)
- Test: `src/lib/game/levelManager.test.ts`
- Create: `src/levels/advanced-01.json` through `advanced-10.json` (adjust count during authoring if natural groupings suggest 8-12)
- Modify: `src/levels/index.ts`
- Modify: `src/lib/game/objectives.ts`'s `LevelCategory` (add `'advanced'`)
- Modify: `src/lib/game/levelValidation.ts`'s `VALID_CATEGORIES` (add `'advanced'`)
- Test: whatever this repo's level-registration/solvability test is (find it — check for a pattern like `oh-my-docker`'s `index.test.ts` SOLUTIONS-replay harness, don't assume one doesn't exist)

- [ ] **Step 0: Wire real `metricValue`/`sloBudget` evaluation into `checkObjective`**

Write the failing tests first, in `src/lib/game/levelManager.test.ts` (match the existing `checkObjective` test style in that file):

```ts
  it('metricValue objective is satisfied when the metric equals the expected value', () => {
    const state = { ...createMonitoringState(), metrics: { error_ratio: 0.05 } }
    const check: ObjectiveCheck = { type: 'metricValue', name: 'error_ratio', value: 0.05 }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('metricValue objective is not satisfied when the metric differs', () => {
    const state = { ...createMonitoringState(), metrics: { error_ratio: 0.2 } }
    const check: ObjectiveCheck = { type: 'metricValue', name: 'error_ratio', value: 0.05 }
    expect(checkObjective(check, state, [])).toBe(false)
  })

  it('metricValue objective is not satisfied when the metric does not exist', () => {
    const state = createMonitoringState()
    const check: ObjectiveCheck = { type: 'metricValue', name: 'ghost', value: 0.05 }
    expect(checkObjective(check, state, [])).toBe(false)
  })

  it('sloBudget objective is satisfied when remaining budget meets the minimum', () => {
    const state = {
      ...createMonitoringState(),
      metrics: { success_rate: 99.95 },
      slos: { checkout_slo: { name: 'checkout_slo', metric: 'success_rate', target: 99.9 } },
    }
    const check: ObjectiveCheck = { type: 'sloBudget', name: 'checkout_slo', minBudget: 0 }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('sloBudget objective is not satisfied when remaining budget is below the minimum', () => {
    const state = {
      ...createMonitoringState(),
      metrics: { success_rate: 99.5 },
      slos: { checkout_slo: { name: 'checkout_slo', metric: 'success_rate', target: 99.9 } },
    }
    const check: ObjectiveCheck = { type: 'sloBudget', name: 'checkout_slo', minBudget: 0 }
    expect(checkObjective(check, state, [])).toBe(false)
  })

  it('sloBudget objective is not satisfied when the slo does not exist', () => {
    const state = createMonitoringState()
    const check: ObjectiveCheck = { type: 'sloBudget', name: 'ghost', minBudget: 0 }
    expect(checkObjective(check, state, [])).toBe(false)
  })
```

Run `pnpm exec vitest run src/lib/game/levelManager.test.ts` — the 6 new tests fail (the current stubs always `return false`, so the 2 "satisfied" tests fail).

Replace the Task 1 stub cases in `checkObjective`:

```ts
    case 'metricValue':
    case 'sloBudget':
      // Real evaluation lands in a later task; unreachable from any currently
      // shipped level, so fail closed rather than silently passing.
      return false
```

with:

```ts
    case 'metricValue': {
      const metricValue = state.metrics[check.name]
      return metricValue === check.value
    }
    case 'sloBudget': {
      const rule = state.slos[check.name]
      if (!rule) return false
      return computeSloBudgetRemaining(rule, state) >= check.minBudget
    }
```

Import `computeSloBudgetRemaining` from `'../engine/simulator'` at the top of `levelManager.ts` (the function Task 5 exports — reuses the exact same budget formula `mon slo` read output uses, so a level's `sloBudget` objective always agrees with what the player sees from running `mon slo <name>` themselves).

Run `pnpm exec vitest run src/lib/game/levelManager.test.ts` again — all tests (existing + 6 new) pass. Commit:

```bash
git add src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "fix: wire real metricValue/sloBudget evaluation into checkObjective"
```

**Level topics** (one concept-cluster per level; author real, complete JSON — no placeholders; hints in Spanish matching the existing 8 levels' tone):

1. **advanced-01**: read a labeled metric series — verify with `commandRan` (verb `'metrics'`, name matching the base metric name).
2. **advanced-02**: `alert create --for N` starts `pending`, then `mon tick` × N promotes to `firing` — verify with `alertStatus: 'firing'`.
3. **advanced-03**: `metrics set` + `tick` resolves a firing alert — verify with `alertStatus: 'resolved'`.
4. **advanced-04**: multi-condition alert (`additionalConditions`) — pre-seed an alert whose primary condition holds but an additional one doesn't, player fixes the SECOND metric via `metrics set` then `tick`, verify `alertStatus: 'firing'` only becomes true once both hold (design the level so the player must act on the right metric, not just tick blindly).
5. **advanced-05**: `mon record` computing a derived metric — verify with `metricValue`.
6. **advanced-06**: `mon slo create` + `mon slo <name>` — verify with `sloBudget` (a `minBudget` the player must ensure is met, possibly requiring a `metrics set` first if the pre-seeded metric doesn't already meet target).
7. **advanced-07**: `mon silence` on a noisy alert, then confirm it's silenced — verify with `alertStatus: 'silenced'`.
8. **advanced-08**: a silence that expires — silence for a short cycle count, `tick` past expiry, verify the alert re-evaluates back to its real status (`alertStatus` for whatever the re-evaluated status is, given the level's pre-seeded metric).
9. **advanced-09**: a full incident lifecycle in one level — alert fires (`--for` pending first), player investigates via `logs`, fixes via `metrics set`, ticks to `resolved` — multiple objectives spanning `alertStatus: 'pending'`→ eventually `alertStatus: 'resolved'` is too fragile to check both at once, so use 2 objectives: one for reaching `firing` (via `commandRan` verb `'tick'` to prove the player advanced the clock) and one for the final `resolved`.
10. **advanced-10 (capstone)**: combine several — labeled metric read, an SLO check, a multi-condition alert, and silence — across one richer scenario.

- [ ] **Step 1: Read all 8 existing levels + `levelManager.ts`/`levelValidation.ts` once more for the exact JSON schema, then check whether this repo has a solvability-replay test harness (grep for something that imports `parseCommand`/`applyCommand` alongside level JSON) before authoring anything**

- [ ] **Step 2: Author the 10 level JSON files**, each `initialState` including `metrics`, `alerts`, `logs` (as today) plus `labeledMetrics`/`slos`/`tick` only where a level actually needs them (all 3 are optional-with-defaults per Task 1, so a level that doesn't use labeled metrics/SLOs can omit them entirely, matching the "no unnecessary churn" principle — don't add empty arrays/objects to every level defensively, only where the level's own content needs them).

- [ ] **Step 3: Add `'advanced'` to `LevelCategory` (`objectives.ts`) and `VALID_CATEGORIES` (`levelValidation.ts`)** — same sync discipline as Task 1's `AlertStatus` extension.

- [ ] **Step 4: Wire into `src/levels/index.ts`**, following the exact existing import/registration pattern.

- [ ] **Step 5: Check how `challenges` is gated behind `basics` completion** (grep `src/screens/*.svelte` / `src/lib/stores/*.ts` for the category-lock mechanism) and replicate the same mechanism for `advanced` behind `challenges`.

- [ ] **Step 6: Run the full suite** `pnpm exec vitest run` and `pnpm check` — confirm every new level registers without a `validateLevel` throw, and if a solvability-replay harness exists, extend it for all 10 new levels and confirm each passes individually.

- [ ] **Step 7: Commit**

```bash
git add src/levels/advanced-*.json src/levels/index.ts src/lib/game/objectives.ts src/lib/game/levelValidation.ts
git commit -m "feat: add advanced tier — 10 new levels (labeled metrics, alert lifecycle, multi-condition rules, recording rules, SLOs, silences)"
```

---

## Task 8: Full regression check + push

- [ ] **Step 1:** `pnpm check && pnpm exec vitest run`
- [ ] **Step 2:** `git log origin/master..HEAD --oneline && git push`

---

## Self-Review Notes (writing-plans skill requirement)

**Spec coverage:** all 7 spec items covered across 7 feature tasks + 1 verification task.

**Placeholder scan:** every step has real, complete code reflecting the actual current state of each file (verified live before writing this plan) — Task 7's 10 levels are described by topic, matching how both sibling projects' equivalent content tasks were planned this session.

**Type consistency check:** `reevaluateAlert`'s recursive self-call (silenced→ok transition) reuses the exact same function rather than duplicating logic — traced by hand for the silenced+expired+condition-holds case to confirm it correctly falls through to firing/pending, not just `ok`. `ParsedCommand`'s new optional fields (`forCycles`, `value`, `labels`, `metricA`, `metricB`, `op`, `cycles`) are consumed with the exact names Task 1 defines them with, across Tasks 2-6.

**Amendment log:** after Task 1 executed, its implementer found and disclosed two real plan gaps, both fixed in this doc before Task 2 started: (1) `mon slo create`'s target field is `ParsedCommand.target` (Task 1 committed it as a distinct field, not a reuse of `threshold`) — Task 5's `handleSloCreate`/`handleSloRead` above are already updated to use `cmd.target`; (2) `checkObjective` had no task wiring real `metricValue`/`sloBudget` evaluation, only Task 1's fail-closed stubs — Task 7 Step 0 now replaces those stubs with real logic (reusing a new `computeSloBudgetRemaining` export from Task 5) before any level using those checks is authored.

After Task 3 executed, its implementer found a third gap: Task 3's own brief tests exercise `mon metrics set` and `mon silence` (to mutate metrics/status before ticking), but those verbs' real handlers weren't scheduled until Task 4 and Task 6 — both were still `'not yet implemented'` stubs. Rather than leave 4 of Task 3's 6 required tests red, the implementer pulled `handleMetricsSet` (from Task 4 §Step 3) and `handleSilence` (from Task 6 §Step 3) forward verbatim, with their own brief-specified tests, so Task 3 lands as a fully green, self-contained commit. Full details and hand-traced verification in `.superpowers/sdd/task-3-report.md`. **Consequence:** Task 4 now only needs `handleRecord` (metricsSet is done); Task 6 is already fully implemented and tested — its Step 3 should be treated as a verification pass, not a re-implementation.
