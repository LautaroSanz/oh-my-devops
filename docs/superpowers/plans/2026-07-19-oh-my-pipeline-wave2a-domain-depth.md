# oh-my-pipeline Wave 2a (Domain Depth) Implementation Plan

**Goal:** Add 5 new CI/CD mechanics (fan-out/fan-in stage dependencies, artifacts between stages, N-of-M approval gates, deterministic caching, optional/skippable stages) and 9 new `advanced` levels, gated behind completing all `challenges` levels, without breaking any of the 8 already-shipped `basics`/`challenges` levels.

**Reference spec:** `docs/superpowers/specs/2026-07-19-oh-my-pipeline-wave2a-domain-depth-design.md`

## Global Constraints

- **Every existing required field on every existing type keeps its exact shape.** All Wave 2a additions are new optional fields on `Stage`/`PipelineState`, a widened `PipelineVerb`/`LevelCategory` union, or a new `ObjectiveCheck` variant — never a rename/reshape of an existing field.
- **Zero edits to `basics-01..04.json` or `challenges-01..04.json`.** All 8 already-shipped levels must register and pass their scripted solutions completely unchanged after every task in this plan.
- **No timers, no `Math.random()`, no real elapsed time.** `cached` is a static level-authored boolean. The multi-pass `advance()` fixed-point loop is bounded, synchronous iteration inside a single function call — never anything resembling simulated wall-clock time.
- **Validator parity rule:** every new optional field introduced on `Stage`/`PipelineState`, every new `ObjectiveCheck` variant, every new `LevelCategory` value, and every new verb MUST be threaded through `src/lib/game/levelValidation.ts` in the SAME task that introduces it — never deferred to a later cleanup task. (Confirmed in the spec's Risk Check: this validator validates-then-casts, not validates-then-reconstructs, so there's no field-stripping risk — but an unvalidated new field is still a silent-acceptance-of-malformed-content risk, which this rule closes.)
- **`replaceStage`/`handleCancel` must preserve `state.artifacts`.** Both currently reconstruct `PipelineState` as a bare `{ stages }` literal; Task 4 fixes both to `{ ...state, stages }` as part of introducing `artifacts` — this is required, not optional, or `cancel`/`retry`/`approve` would silently wipe accumulated artifacts.
- **Skip does not auto-produce artifacts.** `optional` stages are for outputs nothing downstream needs; keep `cached` (reuse known-good output) and `skip` (consciously produce nothing) semantically distinct.
- After every task: run the full test suite (`pnpm test`), the type checker (`pnpm check`), and confirm all 8 previously-shipped levels still register and solve unchanged. Do not proceed to the next task if any of these regress.
- Every step that changes code shows complete file content or precise diffs — no "similar to Task N" hand-waving.
- All prose shown to the player (level titles/descriptions/hints, new error/output strings) is in Spanish, except output strings for state that mirrors existing English-language simulator output (e.g. `"Error: ..."`, `"No such stage"`) which stay English to match the existing engine's established convention (`simulator.ts` today is 100% English output; level JSON prose is 100% Spanish — Wave 2a preserves this split exactly).

---

## Task 1: Extend core types

**Files:**
- Modify: `src/lib/engine/resources.ts`
- Modify: `src/lib/game/objectives.ts`

**Interfaces produced:** `Stage` gains 7 optional fields; `PipelineState` gains optional `artifacts`; `PipelineVerb` gains `'skip' | 'artifacts'`; `LevelCategory` gains `'advanced'`; `ObjectiveCheck` gains `{ type: 'artifactExists'; artifact: string }`.

Type-only change, no new behavior — same convention as Wave 1 Task 1 (no dedicated RED/GREEN cycle; edit, then verify the whole suite is still green since nothing new can fail yet).

- [ ] **Step 1: Modify `src/lib/engine/resources.ts`**

```ts
export type StageStatus = 'pending' | 'running' | 'success' | 'failed' | 'waiting-approval' | 'cancelled'

export interface Stage {
  name: string
  status: StageStatus
  logs: string[]
  requiresApproval: boolean
  willFailOnce: boolean
  dependsOn?: string[]
  producesArtifact?: string
  requiresArtifacts?: string[]
  requiredApprovals?: number
  approvalsGranted?: number
  cached?: boolean
  optional?: boolean
}

export interface PipelineState {
  stages: Stage[]
  artifacts?: Record<string, boolean>
}

export type PipelineVerb = 'trigger' | 'status' | 'logs' | 'retry' | 'approve' | 'cancel' | 'skip' | 'artifacts'

export interface ParsedCommand {
  verb: PipelineVerb
  stage?: string
  flags: Record<string, string | boolean>
  args: string[]
}

export interface CommandResult {
  state: PipelineState
  output: string
  error?: boolean
  clear?: boolean
}
```

- [ ] **Step 2: Modify `src/lib/game/objectives.ts`**

```ts
import type { PipelineState, PipelineVerb, StageStatus } from '../engine/resources'

export type LevelCategory = 'basics' | 'challenges' | 'advanced'

export type ObjectiveCheck =
  | { type: 'stageStatus'; stage: string; status: StageStatus }
  | { type: 'pipelineSucceeded' }
  | { type: 'commandRan'; verb: PipelineVerb; stage?: string }
  | { type: 'artifactExists'; artifact: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: PipelineState
  objectives: Objective[]
  hints: string[]
  maxCommands?: number
}

export interface LevelProgress {
  completed: boolean
  stars: number
  bestCommands?: number
  hintsUsed: number
}
```

- [ ] **Step 3: Verify**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test   # expect: same 139 tests as after the Wave 1 catch-up, all green
pnpm check  # expect: 0 ERRORS 0 WARNINGS
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/engine/resources.ts src/lib/game/objectives.ts
git commit -m "feat: extend Stage/PipelineState/Level types for Wave 2a mechanics"
```

---

## Task 2: Validator parity — thread every new field through `levelValidation.ts`

**Files:**
- Modify: `src/lib/game/levelValidation.ts`
- Modify: `src/lib/game/levelValidation.test.ts`

**Interfaces consumed:** types from Task 1. **Produces:** `collectLevelErrors`/`assertValidLevel` now validate every new field.

- [ ] **Step 1: Write failing tests** — append to `levelValidation.test.ts`:

```ts
describe('Wave 2a field validation', () => {
  it('accepts a stage with all Wave 2a fields set validly', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      {
        name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false,
        dependsOn: [], producesArtifact: 'bundle', requiresArtifacts: ['x'],
        requiredApprovals: 2, approvalsGranted: 1, cached: true, optional: true,
      },
    ]
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a non-array dependsOn', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, dependsOn: 'build' },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('dependsOn'))).toBe(true)
  })

  it('flags a non-string producesArtifact', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, producesArtifact: 42 },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('producesArtifact'))).toBe(true)
  })

  it('flags a non-array requiresArtifacts', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, requiresArtifacts: 'x' },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('requiresArtifacts'))).toBe(true)
  })

  it('flags requiredApprovals below 1', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, requiredApprovals: 0 },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('requiredApprovals'))).toBe(true)
  })

  it('flags a negative approvalsGranted', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, approvalsGranted: -1 },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('approvalsGranted'))).toBe(true)
  })

  it('flags a non-boolean cached', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, cached: 'yes' },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('cached'))).toBe(true)
  })

  it('flags a non-boolean optional', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, optional: 'yes' },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('optional'))).toBe(true)
  })

  it('accepts initialState.artifacts as a boolean-valued object', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).artifacts = { bundle: true }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags initialState.artifacts that is not an object', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).artifacts = 'nope'
    expect(collectLevelErrors(level).some((e) => e.includes('artifacts'))).toBe(true)
  })

  it('flags initialState.artifacts with a non-boolean value', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).artifacts = { bundle: 'yes' }
    expect(collectLevelErrors(level).some((e) => e.includes('artifacts'))).toBe(true)
  })

  it('accepts category "advanced"', () => {
    const level = { ...validLevel(), category: 'advanced' }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('accepts an artifactExists objective check', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'artifactExists', artifact: 'bundle' } }]
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags an artifactExists check missing its artifact name', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'artifactExists' } }]
    expect(collectLevelErrors(level).some((e) => e.includes('artifact'))).toBe(true)
  })

  it('accepts commandRan checks for the new skip and artifacts verbs', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'commandRan', verb: 'skip', stage: 'lint' } }]
    expect(collectLevelErrors(level)).toEqual([])
    level.objectives = [{ description: 'y', check: { type: 'commandRan', verb: 'artifacts' } }]
    expect(collectLevelErrors(level)).toEqual([])
  })
})
```

- [ ] **Step 2: Run tests, confirm they fail** (new fields/values/checks not yet validated — most "accepts" cases will actually already pass since unknown extra fields aren't rejected today, but every "flags" case will fail since nothing currently checks these fields, and "accepts artifactExists"/"accepts advanced category" cases will fail since those aren't recognized as valid values yet)

```bash
pnpm test
```

- [ ] **Step 3: Modify `src/lib/game/levelValidation.ts`**

Full replacement content:

```ts
import type { Level } from './objectives'

const VALID_STAGE_STATUSES: ReadonlySet<string> = new Set([
  'pending',
  'running',
  'success',
  'failed',
  'waiting-approval',
  'cancelled',
])

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges', 'advanced'])

const VALID_OBJECTIVE_TYPES: ReadonlySet<string> = new Set([
  'stageStatus',
  'pipelineSucceeded',
  'commandRan',
  'artifactExists',
])

const VALID_VERBS: ReadonlySet<string> = new Set([
  'trigger',
  'status',
  'logs',
  'retry',
  'approve',
  'cancel',
  'skip',
  'artifacts',
])

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string')
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function collectStageErrors(stage: unknown, index: number): string[] {
  if (typeof stage !== 'object' || stage === null) {
    return [`initialState.stages[${index}] must be an object`]
  }
  const s = stage as Record<string, unknown>
  const errors: string[] = []

  if (!isNonEmptyString(s.name)) {
    errors.push(`initialState.stages[${index}].name must be a non-empty string`)
  }
  if (typeof s.status !== 'string' || !VALID_STAGE_STATUSES.has(s.status)) {
    errors.push(`initialState.stages[${index}].status must be one of ${[...VALID_STAGE_STATUSES].join(', ')}`)
  }
  if (!isStringArray(s.logs)) {
    errors.push(`initialState.stages[${index}].logs must be a string[]`)
  }
  if (typeof s.requiresApproval !== 'boolean') {
    errors.push(`initialState.stages[${index}].requiresApproval must be a boolean`)
  }
  if (typeof s.willFailOnce !== 'boolean') {
    errors.push(`initialState.stages[${index}].willFailOnce must be a boolean`)
  }

  if (s.dependsOn !== undefined && !isStringArray(s.dependsOn)) {
    errors.push(`initialState.stages[${index}].dependsOn must be a string[] when present`)
  }
  if (s.producesArtifact !== undefined && !isNonEmptyString(s.producesArtifact)) {
    errors.push(`initialState.stages[${index}].producesArtifact must be a non-empty string when present`)
  }
  if (s.requiresArtifacts !== undefined && !isStringArray(s.requiresArtifacts)) {
    errors.push(`initialState.stages[${index}].requiresArtifacts must be a string[] when present`)
  }
  if (s.requiredApprovals !== undefined && (typeof s.requiredApprovals !== 'number' || s.requiredApprovals < 1)) {
    errors.push(`initialState.stages[${index}].requiredApprovals must be a number >= 1 when present`)
  }
  if (s.approvalsGranted !== undefined && (typeof s.approvalsGranted !== 'number' || s.approvalsGranted < 0)) {
    errors.push(`initialState.stages[${index}].approvalsGranted must be a number >= 0 when present`)
  }
  if (s.cached !== undefined && typeof s.cached !== 'boolean') {
    errors.push(`initialState.stages[${index}].cached must be a boolean when present`)
  }
  if (s.optional !== undefined && typeof s.optional !== 'boolean') {
    errors.push(`initialState.stages[${index}].optional must be a boolean when present`)
  }

  return errors
}

function collectArtifactsErrors(artifacts: unknown): string[] {
  if (artifacts === undefined) return []
  if (!isPlainObject(artifacts)) return ['initialState.artifacts must be an object when present']
  const badValue = Object.values(artifacts).some((v) => typeof v !== 'boolean')
  return badValue ? ['initialState.artifacts values must all be booleans'] : []
}

function collectObjectiveCheckErrors(check: unknown, index: number): string[] {
  if (typeof check !== 'object' || check === null) {
    return [`objectives[${index}].check must be an object`]
  }
  const c = check as Record<string, unknown>

  if (typeof c.type !== 'string' || !VALID_OBJECTIVE_TYPES.has(c.type)) {
    return [`objectives[${index}].check.type must be one of ${[...VALID_OBJECTIVE_TYPES].join(', ')}`]
  }

  const errors: string[] = []

  if (c.type === 'stageStatus') {
    if (!isNonEmptyString(c.stage)) {
      errors.push(`objectives[${index}].check.stage must be a non-empty string`)
    }
    if (typeof c.status !== 'string' || !VALID_STAGE_STATUSES.has(c.status)) {
      errors.push(`objectives[${index}].check.status must be one of ${[...VALID_STAGE_STATUSES].join(', ')}`)
    }
  }

  if (c.type === 'commandRan') {
    if (typeof c.verb !== 'string' || !VALID_VERBS.has(c.verb)) {
      errors.push(`objectives[${index}].check.verb must be one of ${[...VALID_VERBS].join(', ')}`)
    }
    if (c.stage !== undefined && !isNonEmptyString(c.stage)) {
      errors.push(`objectives[${index}].check.stage must be a non-empty string when present`)
    }
  }

  if (c.type === 'artifactExists') {
    if (!isNonEmptyString(c.artifact)) {
      errors.push(`objectives[${index}].check.artifact must be a non-empty string`)
    }
  }

  return errors
}

function collectObjectiveErrors(objective: unknown, index: number): string[] {
  if (typeof objective !== 'object' || objective === null) {
    return [`objectives[${index}] must be an object`]
  }
  const o = objective as Record<string, unknown>
  const errors: string[] = []

  if (!isNonEmptyString(o.description)) {
    errors.push(`objectives[${index}].description must be a non-empty string`)
  }
  errors.push(...collectObjectiveCheckErrors(o.check, index))

  return errors
}

export function collectLevelErrors(data: unknown): string[] {
  if (typeof data !== 'object' || data === null) {
    return ['level must be an object']
  }
  const l = data as Record<string, unknown>
  const errors: string[] = []

  if (!isNonEmptyString(l.id)) errors.push('id must be a non-empty string')
  if (!isNonEmptyString(l.title)) errors.push('title must be a non-empty string')
  if (typeof l.description !== 'string') errors.push('description must be a string')
  if (typeof l.category !== 'string' || !VALID_CATEGORIES.has(l.category)) {
    errors.push(`category must be one of ${[...VALID_CATEGORIES].join(', ')}`)
  }
  if (!isStringArray(l.hints)) errors.push('hints must be a string[]')
  if (l.maxCommands !== undefined && typeof l.maxCommands !== 'number') {
    errors.push('maxCommands must be a number when present')
  }

  if (typeof l.initialState !== 'object' || l.initialState === null) {
    errors.push('initialState must be an object')
  } else {
    const initialState = l.initialState as Record<string, unknown>
    const stages = initialState.stages
    if (!Array.isArray(stages)) {
      errors.push('initialState.stages must be an array')
    } else {
      stages.forEach((stage, i) => errors.push(...collectStageErrors(stage, i)))
    }
    errors.push(...collectArtifactsErrors(initialState.artifacts))
  }

  if (!Array.isArray(l.objectives)) {
    errors.push('objectives must be an array')
  } else {
    l.objectives.forEach((objective, i) => errors.push(...collectObjectiveErrors(objective, i)))
  }

  return errors
}

export function isValidLevel(data: unknown): data is Level {
  return collectLevelErrors(data).length === 0
}

function extractId(data: unknown): string {
  if (typeof data === 'object' && data !== null && 'id' in data) {
    const id = (data as Record<string, unknown>).id
    if (typeof id === 'string' && id.length > 0) return id
  }
  return '<unknown id>'
}

export function assertValidLevel(data: unknown, sourceLabel: string): Level {
  const errors = collectLevelErrors(data)
  if (errors.length > 0) {
    const message = `Invalid level "${extractId(data)}" (${sourceLabel}):\n  - ${errors.join('\n  - ')}`
    console.error(message)
    throw new Error(message)
  }
  return data as Level
}
```

- [ ] **Step 4: Run tests, confirm green; type-check**

```bash
pnpm test
pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: validate all Wave 2a Stage/PipelineState/ObjectiveCheck fields"
```

---

## Task 3: Parser — new verbs

**Files:**
- Modify: `src/lib/engine/parser.ts`
- Modify: `src/lib/engine/parser.test.ts`

- [ ] **Step 1: Add failing tests** to `parser.test.ts`:

```ts
it('parses pipeline skip with a stage name', () => {
  const cmd = parseCommand('pipeline skip lint')
  expect(cmd).toEqual({ verb: 'skip', stage: 'lint', flags: {}, args: ['lint'] })
})

it('parses pipeline artifacts with no stage', () => {
  const cmd = parseCommand('pipeline artifacts')
  expect(cmd).toEqual({ verb: 'artifacts', flags: {}, args: [] })
})
```

- [ ] **Step 2: Run tests, confirm they fail** (`skip`/`artifacts` rejected as unknown verbs today)

- [ ] **Step 3: Modify `src/lib/engine/parser.ts`** — two one-line changes:

```ts
const VALID_VERBS: ReadonlySet<string> = new Set(['trigger', 'status', 'logs', 'retry', 'approve', 'cancel', 'skip', 'artifacts'])
const VERBS_WITH_STAGE_ARG: ReadonlySet<string> = new Set(['logs', 'retry', 'skip'])
```

(Rest of `parser.ts` unchanged.)

- [ ] **Step 4: Run tests, confirm green; type-check**

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: parse new skip and artifacts pipeline verbs"
```

---

## Task 4: Simulator — dependency-aware `advance()`, artifacts, N-of-M approvals, skip

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Modify: `src/lib/engine/simulator.test.ts`

**This is the highest-risk task in the plan.** Every existing test in `simulator.test.ts` must pass completely UNMODIFIED at the end — if making a new test pass requires editing an existing one, stop and reconsider the design rather than "fixing" the old test.

- [ ] **Step 1: Add failing tests** — append to `simulator.test.ts` (existing content above stays untouched):

```ts
describe('Wave 2a: dependsOn (fan-out/fan-in)', () => {
  it('two independent branches both advance from a shared dependency in one trigger', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build' }),
        stage({ name: 'testA', dependsOn: ['build'] }),
        stage({ name: 'testB', dependsOn: ['build'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
  })

  it('a fan-in stage waits for every named dependency', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'testA' }),
        stage({ name: 'testB', willFailOnce: true }),
        stage({ name: 'deploy', dependsOn: ['testA', 'testB'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    const [testA, testB, deploy] = result.state.stages
    expect(testA.status).toBe('success')
    expect(testB.status).toBe('failed')
    expect(deploy.status).toBe('pending')
  })

  it('an independent branch is unaffected by a sibling branch failing', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build' }),
        stage({ name: 'testA', dependsOn: ['build'], willFailOnce: true }),
        stage({ name: 'testB', dependsOn: ['build'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    const [build, testA, testB] = result.state.stages
    expect(build.status).toBe('success')
    expect(testA.status).toBe('failed')
    expect(testB.status).toBe('success')
  })

  it('resolves dependencies declared out of array order', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'deploy', dependsOn: ['build'] }),
        stage({ name: 'build' }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
  })
})

describe('Wave 2a: artifacts', () => {
  it('a stage that produces an artifact adds it to state.artifacts on success', () => {
    const state: PipelineState = { stages: [stage({ name: 'build', producesArtifact: 'bundle' })] }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.artifacts?.bundle).toBe(true)
  })

  it('a stage requiring a missing artifact fails with a diagnostic log', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', requiresArtifacts: ['bundle'] })],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[0].status).toBe('failed')
    expect(result.state.stages[0].logs.some((l) => l.includes('bundle'))).toBe(true)
  })

  it('a stage succeeds when its required artifact was produced upstream', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', producesArtifact: 'bundle' }),
        stage({ name: 'deploy', dependsOn: ['build'], requiresArtifacts: ['bundle'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
  })

  it('cancel preserves accumulated artifacts', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', status: 'success', producesArtifact: 'bundle' }),
        stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true }),
      ],
      artifacts: { bundle: true },
    }
    const result = applyCommand(state, parseCommand('pipeline cancel')!)
    expect(result.state.artifacts?.bundle).toBe(true)
  })

  it('retry preserves accumulated artifacts', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', status: 'success' }),
        stage({ name: 'test', status: 'failed', willFailOnce: true }),
      ],
      artifacts: { bundle: true },
    }
    const result = applyCommand(state, parseCommand('pipeline retry test')!)
    expect(result.state.artifacts?.bundle).toBe(true)
  })
})

describe('Wave 2a: pipeline artifacts verb', () => {
  it('lists produced artifacts', () => {
    const state: PipelineState = { stages: [], artifacts: { bundle: true, report: true } }
    const result = applyCommand(state, parseCommand('pipeline artifacts')!)
    expect(result.output).toContain('bundle')
    expect(result.output).toContain('report')
  })

  it('reports none produced yet', () => {
    const result = applyCommand({ stages: [] }, parseCommand('pipeline artifacts')!)
    expect(result.output).toBe('No artifacts produced yet.')
  })
})

describe('Wave 2a: N-of-M approvals', () => {
  it('a single approve still fully clears a gate with no requiredApprovals set', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true })],
    }
    const result = applyCommand(state, parseCommand('pipeline approve')!)
    expect(result.state.stages[0].status).toBe('success')
  })

  it('requires exactly N approvals before releasing the gate', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true, requiredApprovals: 2 })],
    }
    const once = applyCommand(state, parseCommand('pipeline approve')!)
    expect(once.state.stages[0].status).toBe('waiting-approval')
    expect(once.state.stages[0].approvalsGranted).toBe(1)

    const twice = applyCommand(once.state, parseCommand('pipeline approve')!)
    expect(twice.state.stages[0].status).toBe('success')
  })
})

describe('Wave 2a: cached stages', () => {
  it('a cached stage succeeds immediately, bypassing willFailOnce', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'build', cached: true, willFailOnce: true })],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[0].status).toBe('success')
  })

  it('a cached stage still produces its declared artifact', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'build', cached: true, producesArtifact: 'bundle' })],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.artifacts?.bundle).toBe(true)
  })

  it('a cached stage still waits for its own unmet dependencies', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', willFailOnce: true }),
        stage({ name: 'test', cached: true, dependsOn: ['build'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[1].status).toBe('pending')
  })
})

describe('Wave 2a: pipeline skip verb', () => {
  it('skips a pending optional stage straight to success', () => {
    const state: PipelineState = { stages: [stage({ name: 'lint', optional: true })] }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.state.stages[0].status).toBe('success')
  })

  it('skips a failed optional stage', () => {
    const state: PipelineState = { stages: [stage({ name: 'lint', status: 'failed', optional: true })] }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.state.stages[0].status).toBe('success')
  })

  it('does not produce an artifact when skipping', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'lint', optional: true, producesArtifact: 'lint-report' })],
    }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.state.artifacts?.['lint-report']).toBeUndefined()
  })

  it('errors when the stage is not optional', () => {
    const state: PipelineState = { stages: [stage({ name: 'build' })] }
    const result = applyCommand(state, parseCommand('pipeline skip build')!)
    expect(result.error).toBe(true)
  })

  it('errors when the stage does not exist', () => {
    const result = applyCommand({ stages: [] }, parseCommand('pipeline skip nope')!)
    expect(result.error).toBe(true)
  })

  it('errors when the stage is already success', () => {
    const state: PipelineState = { stages: [stage({ name: 'lint', status: 'success', optional: true })] }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.error).toBe(true)
  })

  it('errors when the stage still has unmet dependencies', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', willFailOnce: true }),
        stage({ name: 'lint', optional: true, dependsOn: ['build'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.error).toBe(true)
  })

  it('requires a stage name', () => {
    const result = applyCommand({ stages: [] }, parseCommand('pipeline skip')!)
    expect(result.error).toBe(true)
  })
})

describe('Wave 2a: formatStatus approval-progress suffix', () => {
  it('shows N/M only when requiredApprovals > 1', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', status: 'waiting-approval', requiredApprovals: 3, approvalsGranted: 1 })],
    }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    expect(result.output).toContain('1/3 approvals')
  })

  it('is unchanged for a plain waiting-approval stage (no requiredApprovals)', () => {
    const state: PipelineState = { stages: [stage({ name: 'deploy', status: 'waiting-approval' })] }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    expect(result.output).toBe('deploy      waiting-approval')
  })
})
```

- [ ] **Step 2: Run tests, confirm the new ones fail** (and confirm the pre-existing 12 tests in this file still pass — they should, since nothing has changed yet)

- [ ] **Step 3: Rewrite `src/lib/engine/simulator.ts`** (full file):

```ts
import type { PipelineState, Stage, StageStatus, ParsedCommand, CommandResult } from './resources'

export function createPipelineState(): PipelineState {
  return { stages: [] }
}

const CANCELLABLE: ReadonlySet<StageStatus> = new Set(['pending', 'running', 'waiting-approval'])
const DEFAULT_REQUIRED_APPROVALS = 1

function findStage(state: PipelineState, name: string): Stage | undefined {
  return state.stages.find((s) => s.name === name)
}

function replaceStage(state: PipelineState, name: string, updater: (s: Stage) => Stage): PipelineState {
  return { ...state, stages: state.stages.map((s) => (s.name === name ? updater(s) : s)) }
}

function formatStatus(state: PipelineState): string {
  if (state.stages.length === 0) return 'No stages defined.'
  return state.stages
    .map((s) => {
      const showApprovalProgress =
        s.status === 'waiting-approval' && s.requiredApprovals !== undefined && s.requiredApprovals > 1
      const suffix = showApprovalProgress ? ` (${s.approvalsGranted ?? 0}/${s.requiredApprovals} approvals)` : ''
      return `${s.name.padEnd(12)}${s.status}${suffix}`
    })
    .join('\n')
}

function effectiveDependencies(stage: Stage, index: number, stages: Stage[]): string[] {
  if (stage.dependsOn) return stage.dependsOn
  return index === 0 ? [] : [stages[index - 1].name]
}

function dependenciesSatisfied(stage: Stage, index: number, stages: Stage[]): boolean {
  return effectiveDependencies(stage, index, stages).every(
    (depName) => stages.find((s) => s.name === depName)?.status === 'success',
  )
}

function missingArtifacts(stage: Stage, artifacts: Record<string, boolean>): string[] {
  if (!stage.requiresArtifacts) return []
  return stage.requiresArtifacts.filter((a) => artifacts[a] !== true)
}

// Repeatedly sweeps the stage array, advancing any stage whose dependencies
// are satisfied, until a full pass produces no change (bounded by
// stages.length + 1 passes — sufficient for any acyclic dependency set
// regardless of declaration order; cycles are undefined behavior, matching
// the fact that nothing validates DAG-acyclicity at registration time).
function advance(state: PipelineState): PipelineState {
  const stages = state.stages.map((s) => ({ ...s }))
  const artifacts: Record<string, boolean> = { ...(state.artifacts ?? {}) }

  let changed = true
  let iterations = 0
  while (changed && iterations <= stages.length) {
    changed = false
    iterations++

    for (let i = 0; i < stages.length; i++) {
      const s = stages[i]
      if (s.status !== 'pending') continue
      if (!dependenciesSatisfied(s, i, stages)) continue

      if (s.cached) {
        stages[i] = { ...s, status: 'success' }
        if (s.producesArtifact) artifacts[s.producesArtifact] = true
        changed = true
        continue
      }

      const missing = missingArtifacts(s, artifacts)
      if (missing.length > 0) {
        stages[i] = { ...s, status: 'failed', logs: [...s.logs, `Missing artifact: ${missing.join(', ')}`] }
        changed = true
        continue
      }

      if (s.willFailOnce) {
        stages[i] = { ...s, status: 'failed' }
        changed = true
        continue
      }

      if (s.requiresApproval) {
        stages[i] = { ...s, status: 'waiting-approval' }
        changed = true
        continue
      }

      stages[i] = { ...s, status: 'success' }
      if (s.producesArtifact) artifacts[s.producesArtifact] = true
      changed = true
    }
  }

  return { stages, artifacts }
}

function handleTrigger(state: PipelineState): CommandResult {
  const blocked = state.stages.some((s) => s.status === 'failed' || s.status === 'waiting-approval')
  if (blocked) {
    return {
      state,
      output: 'Pipeline is waiting on a failed or pending stage. Use retry or approve.',
      error: true,
    }
  }

  const alreadyDone = state.stages.length > 0 && state.stages.every((s) => s.status === 'success' || s.status === 'cancelled')
  if (alreadyDone) {
    return { state, output: 'Pipeline already finished. Nothing to trigger.', error: true }
  }

  const nextState = advance(state)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleStatus(state: PipelineState): CommandResult {
  return { state, output: formatStatus(state) }
}

function handleLogs(state: PipelineState, cmd: ParsedCommand): CommandResult {
  if (!cmd.stage) return { state, output: '"pipeline logs" requires a stage name.', error: true }

  const stage = findStage(state, cmd.stage)
  if (!stage) return { state, output: `Error: no such stage: ${cmd.stage}`, error: true }

  return { state, output: stage.logs.join('\n') }
}

function handleRetry(state: PipelineState, cmd: ParsedCommand): CommandResult {
  if (!cmd.stage) return { state, output: '"pipeline retry" requires a stage name.', error: true }

  const stage = findStage(state, cmd.stage)
  if (!stage) return { state, output: `Error: no such stage: ${cmd.stage}`, error: true }

  if (stage.status !== 'failed') {
    return { state, output: `Error: stage '${cmd.stage}' is not in a failed state.`, error: true }
  }

  const resetState = replaceStage(state, cmd.stage, (s) => ({ ...s, status: 'pending', willFailOnce: false }))
  const nextState = advance(resetState)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleApprove(state: PipelineState): CommandResult {
  const pending = state.stages.find((s) => s.status === 'waiting-approval')
  if (!pending) return { state, output: 'Error: no stage is waiting for approval.', error: true }

  const required = pending.requiredApprovals ?? DEFAULT_REQUIRED_APPROVALS
  const grantedNow = (pending.approvalsGranted ?? 0) + 1

  if (grantedNow < required) {
    const partialState = replaceStage(state, pending.name, (s) => ({ ...s, approvalsGranted: grantedNow }))
    return {
      state: partialState,
      output: `Approval ${grantedNow}/${required} recorded for '${pending.name}'. Needs ${required - grantedNow} more.`,
    }
  }

  const approvedState = replaceStage(state, pending.name, (s) => ({
    ...s,
    status: 'pending',
    requiresApproval: false,
    approvalsGranted: grantedNow,
  }))
  const nextState = advance(approvedState)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleCancel(state: PipelineState): CommandResult {
  const hasActive = state.stages.some((s) => CANCELLABLE.has(s.status))
  if (!hasActive) return { state, output: 'Error: nothing to cancel.', error: true }

  const stages = state.stages.map((s) => (CANCELLABLE.has(s.status) ? { ...s, status: 'cancelled' as StageStatus } : s))
  return { state: { ...state, stages }, output: 'Pipeline cancelled.' }
}

function handleSkip(state: PipelineState, cmd: ParsedCommand): CommandResult {
  if (!cmd.stage) return { state, output: '"pipeline skip" requires a stage name.', error: true }

  const stage = findStage(state, cmd.stage)
  if (!stage) return { state, output: `Error: no such stage: ${cmd.stage}`, error: true }

  if (!stage.optional) {
    return { state, output: `Error: stage '${cmd.stage}' is not optional and cannot be skipped.`, error: true }
  }
  if (stage.status !== 'pending' && stage.status !== 'failed') {
    return { state, output: `Error: stage '${cmd.stage}' cannot be skipped from its current state (${stage.status}).`, error: true }
  }

  const index = state.stages.findIndex((s) => s.name === cmd.stage)
  if (!dependenciesSatisfied(stage, index, state.stages)) {
    return { state, output: `Error: stage '${cmd.stage}' still has unmet dependencies.`, error: true }
  }

  const skippedState = replaceStage(state, cmd.stage, (s) => ({ ...s, status: 'success' }))
  const nextState = advance(skippedState)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleArtifacts(state: PipelineState): CommandResult {
  const names = Object.entries(state.artifacts ?? {})
    .filter(([, present]) => present)
    .map(([name]) => name)
  return { state, output: names.length === 0 ? 'No artifacts produced yet.' : names.join('\n') }
}

export function applyCommand(state: PipelineState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'trigger': return handleTrigger(state)
    case 'status': return handleStatus(state)
    case 'logs': return handleLogs(state, cmd)
    case 'retry': return handleRetry(state, cmd)
    case 'approve': return handleApprove(state)
    case 'cancel': return handleCancel(state)
    case 'skip': return handleSkip(state, cmd)
    case 'artifacts': return handleArtifacts(state)
  }
}
```

**Note on the rewritten `advance()`'s per-stage condition:** the old code's `if (s.status === 'success') continue` / `if (s.status === 'cancelled') break` are replaced by `if (s.status !== 'pending') continue` — this is equivalent-or-safer: any stage that is already `success`, `cancelled`, `failed`, or `waiting-approval` is left untouched by `advance()` (only genuinely `pending` stages are ever (re-)evaluated), which is a strict superset of the old guard (old code only explicitly skipped `success`/broke on `cancelled`, but never actually revisited an already-`failed`/`waiting-approval` stage either, since those stages were never reached again within the same `advance()` call after the old `break`). Verify this equivalence empirically via the full test run in Step 4, not just by this argument.

- [ ] **Step 4: Run tests, confirm all pass — the pre-existing 12 tests UNMODIFIED, plus every new Wave 2a test**

```bash
pnpm test
```

- [ ] **Step 5: Type-check**

```bash
pnpm check
```

- [ ] **Step 6: Confirm all 8 previously-shipped levels still register and solve unchanged**

```bash
pnpm test -- src/levels/index.test.ts
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: dependency-aware advance(), artifacts, N-of-M approvals, skip verb"
```

---

## Task 5: `levelManager.ts` — artifactExists check, advanced-tier unlock

**Files:**
- Modify: `src/lib/game/levelManager.ts`
- Modify: `src/lib/game/levelManager.test.ts`

- [ ] **Step 1: Add failing tests** — append to `levelManager.test.ts`:

```ts
describe('checkObjective: artifactExists', () => {
  it('is true when the named artifact is present', () => {
    const state: PipelineState = { stages: [], artifacts: { bundle: true } }
    expect(checkObjective({ type: 'artifactExists', artifact: 'bundle' }, state, [])).toBe(true)
  })

  it('is false when the artifact is absent', () => {
    const state: PipelineState = { stages: [], artifacts: {} }
    expect(checkObjective({ type: 'artifactExists', artifact: 'bundle' }, state, [])).toBe(false)
  })

  it('is false when state.artifacts itself is absent', () => {
    expect(checkObjective({ type: 'artifactExists', artifact: 'bundle' }, { stages: [] }, [])).toBe(false)
  })
})

describe('advanced-tier unlocking', () => {
  function levelOf(id: string, category: Level['category']): Level {
    return { id, title: id, description: '', category, initialState: { stages: [] }, objectives: [], hints: [] }
  }

  it('advanced levels are locked until every challenges level is complete', () => {
    const levels = [levelOf('b1', 'basics'), levelOf('c1', 'challenges'), levelOf('a1', 'advanced')]
    expect(isLevelUnlocked(levels[2], levels, {})).toBe(false)

    const progress = { c1: { completed: true, stars: 1, hintsUsed: 0 } }
    expect(isLevelUnlocked(levels[2], levels, progress)).toBe(true)
  })

  it('areAllChallengesComplete is false with no challenges levels at all', () => {
    expect(areAllChallengesComplete([], {})).toBe(false)
  })

  it('areAllChallengesComplete ignores basics/advanced levels', () => {
    const levels = [levelOf('b1', 'basics'), levelOf('c1', 'challenges'), levelOf('a1', 'advanced')]
    const progress = { c1: { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areAllChallengesComplete(levels, progress)).toBe(true)
  })
})
```

Update the import line to add `areAllChallengesComplete`:

```ts
import {
  checkObjective,
  checkAllObjectives,
  registerLevel,
  loadLevel,
  getAllLevels,
  areAllBasicsComplete,
  areAllChallengesComplete,
  isLevelUnlocked,
} from './levelManager'
```

- [ ] **Step 2: Run tests, confirm they fail**

- [ ] **Step 3: Modify `src/lib/game/levelManager.ts`**

```ts
import type { PipelineState, ParsedCommand } from '../engine/resources'
import type { Level, LevelProgress, ObjectiveCheck } from './objectives'
import { assertValidLevel } from './levelValidation'

export function checkObjective(
  check: ObjectiveCheck,
  state: PipelineState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'stageStatus': {
      const stage = state.stages.find((s) => s.name === check.stage)
      return stage?.status === check.status
    }
    case 'pipelineSucceeded':
      return state.stages.length > 0 && state.stages.every((s) => s.status === 'success')
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.stage || cmd.stage === check.stage),
      )
    case 'artifactExists':
      return state.artifacts?.[check.artifact] === true
  }
}

export function checkAllObjectives(
  level: Level,
  state: PipelineState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(level: unknown, sourceLabel = 'level'): void {
  const validated = assertValidLevel(level, sourceLabel)
  LEVEL_REGISTRY[validated.id] = validated
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}

export function areAllBasicsComplete(
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const basics = levels.filter((l) => l.category === 'basics')
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}

export function areAllChallengesComplete(
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const challenges = levels.filter((l) => l.category === 'challenges')
  return challenges.length > 0 && challenges.every((l) => progress[l.id]?.completed === true)
}

export function isLevelUnlocked(
  level: Level,
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (level.category === 'challenges') return areAllBasicsComplete(levels, progress)
  if (level.category === 'advanced') return areAllChallengesComplete(levels, progress)
  return true
}
```

- [ ] **Step 4: Run tests, confirm green; type-check**

- [ ] **Step 5: Commit**

```bash
git add src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: add artifactExists objective check and advanced-tier unlock rule"
```

---

## Task 6: 9 new `advanced` levels + achievements + index wiring

**Files:**
- Create: `src/levels/advanced-01.json` .. `advanced-09.json`
- Modify: `src/levels/index.ts`
- Modify: `src/levels/index.test.ts`
- Modify: `src/lib/gamification/achievements.ts`

Every solution is traced against the real simulator via the test itself (same convention as Task 10 of the Wave 1 plan) — the level JSON content below is the reference design; exact stage log copy is finalized during implementation as long as the structural fields (`dependsOn`/`producesArtifact`/etc.) match.

- [ ] **Step 1: Modify `src/levels/index.test.ts` first (RED)** — extend `SOLUTIONS` and the registered-count assertions to the full 17-level roster:

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives, isLevelUnlocked } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { PipelineState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['pipeline trigger'],
  'basics-02': ['pipeline trigger', 'pipeline logs test', 'pipeline retry test'],
  'basics-03': ['pipeline trigger', 'pipeline approve'],
  'basics-04': ['pipeline cancel'],
  'challenges-01': ['pipeline trigger', 'pipeline logs test', 'pipeline retry test', 'pipeline logs deploy', 'pipeline retry deploy'],
  'challenges-02': ['pipeline trigger', 'pipeline approve', 'pipeline approve'],
  'challenges-03': ['pipeline trigger', 'pipeline logs deploy', 'pipeline cancel'],
  'challenges-04': ['pipeline trigger', 'pipeline logs test', 'pipeline retry test', 'pipeline approve', 'pipeline logs deploy', 'pipeline retry deploy'],
  'advanced-01': ['pipeline trigger'],
  'advanced-02': ['pipeline trigger', 'pipeline logs testUnit', 'pipeline retry testUnit'],
  'advanced-03': ['pipeline trigger', 'pipeline artifacts'],
  'advanced-04': ['pipeline trigger', 'pipeline logs package', 'pipeline retry generate-changelog', 'pipeline retry package'],
  'advanced-05': ['pipeline trigger', 'pipeline skip lint'],
  'advanced-06': ['pipeline trigger', 'pipeline approve', 'pipeline approve'],
  'advanced-07': ['pipeline trigger'],
  'advanced-08': ['pipeline trigger', 'pipeline logs testIntegration', 'pipeline retry testIntegration', 'pipeline approve', 'pipeline approve'],
  'advanced-09': ['pipeline trigger', 'pipeline logs testIntegration', 'pipeline retry testIntegration', 'pipeline skip lint', 'pipeline approve', 'pipeline approve'],
}

describe('level content', () => {
  it('registers exactly 17 levels', () => {
    expect(getAllLevels().length).toBe(17)
  })

  it('registers exactly 4 basics, 4 challenges, and 9 advanced levels', () => {
    const levels = getAllLevels()
    expect(levels.filter((l) => l.category === 'basics')).toHaveLength(4)
    expect(levels.filter((l) => l.category === 'challenges')).toHaveLength(4)
    expect(levels.filter((l) => l.category === 'advanced')).toHaveLength(9)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: PipelineState = level.initialState
      const ranCommands: ParsedCommand[] = []

      for (const input of SOLUTIONS[level.id]) {
        const cmd = parseCommand(input)
        if (!cmd) throw new Error(`unparseable solution command: ${input}`)
        const result = applyCommand(state, cmd)
        state = result.state
        if (!result.error) ranCommands.push(cmd)
      }

      const results = checkAllObjectives(level, state, ranCommands)
      expect(results.every(Boolean)).toBe(true)
    })

    it(`${level.id}'s solution fits within its own maxCommands`, () => {
      if (level.maxCommands === undefined) return
      expect(SOLUTIONS[level.id].length).toBeLessThanOrEqual(level.maxCommands)
    })
  }
})

describe('challenges are locked until every basics level is complete', () => {
  const levels = getAllLevels()
  const anyChallenge = levels.find((l) => l.category === 'challenges')!

  it('is locked with no progress at all', () => {
    expect(isLevelUnlocked(anyChallenge, levels, {})).toBe(false)
  })

  it('unlocks once all 4 basics levels are completed', () => {
    const progress = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-03': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-04': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelUnlocked(anyChallenge, levels, progress)).toBe(true)
  })
})

describe('advanced levels are locked until every challenges level is complete', () => {
  const levels = getAllLevels()
  const anyAdvanced = levels.find((l) => l.category === 'advanced')!

  it('is locked with no progress at all', () => {
    expect(isLevelUnlocked(anyAdvanced, levels, {})).toBe(false)
  })

  it('is locked with only basics complete', () => {
    const progress = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-03': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-04': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelUnlocked(anyAdvanced, levels, progress)).toBe(false)
  })

  it('unlocks once all 4 challenges levels are completed', () => {
    const progress = {
      'challenges-01': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-02': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-03': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-04': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelUnlocked(anyAdvanced, levels, progress)).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests, confirm they fail** (only 8 levels registered so far)

- [ ] **Step 3: Create the 9 `advanced-*.json` files** — exact stage graphs (field values below are load-bearing; log text/hints/titles can be polished during implementation as long as these fields match):

  - **`advanced-01.json`** ("Ramas en paralelo"): `build` → `testUnit` (`dependsOn: ["build"]`) + `testIntegration` (`dependsOn: ["build"]`) → `deploy` (`dependsOn: ["testUnit", "testIntegration"]`). Objective: `pipelineSucceeded`. `maxCommands: 2`.
  - **`advanced-02.json`** ("Una rama a la vez"): `testUnit` (`willFailOnce: true`) + `testIntegration` (independent, no shared build) → `deploy` (`dependsOn: ["testUnit", "testIntegration"]`). Objective: `pipelineSucceeded`. `maxCommands: 5`.
  - **`advanced-03.json`** ("De la build al deploy"): `build` (`producesArtifact: "bundle"`) → `deploy` (`dependsOn: ["build"]`, `requiresArtifacts: ["bundle"]`). Objectives: `pipelineSucceeded` + `artifactExists` (`artifact: "bundle"`). `maxCommands: 3`.
  - **`advanced-04.json`** ("Artefacto faltante"): `build` → `generate-changelog` (`dependsOn: ["build"]`, `willFailOnce: true`, `producesArtifact: "changelog"`) → `package` (`dependsOn: ["build"]`, `requiresArtifacts: ["changelog"]`). First `trigger` fails both `generate-changelog` (willFailOnce) and `package` (missing artifact, since `package`'s only formal dependency `build` is already done). Fix: `retry generate-changelog` then `retry package`. Objective: `pipelineSucceeded`. `maxCommands: 5`.
  - **`advanced-05.json`** ("Paso opcional"): `build` → `lint` (`optional: true`, `willFailOnce: true`) → `test` (`dependsOn: ["build"]`, independent of `lint`) → `deploy` (`dependsOn: ["test"]`). `lint` has no dependents, so its own fate doesn't block `test`/`deploy`, but `pipelineSucceeded` requires every stage `success` — solved via `pipeline skip lint`. Objective: `pipelineSucceeded`. `maxCommands: 3`.
  - **`advanced-06.json`** ("Aprobación de dos personas"): `build` → `deploy` (`requiresApproval: true`, `requiredApprovals: 2`). Objective: `pipelineSucceeded`. `maxCommands: 3`.
  - **`advanced-07.json`** ("Cache caliente"): `build` (`cached: true`) → `test` (`dependsOn: ["build"]`) → `deploy` (`dependsOn: ["test"]`). Single `trigger` resolves everything (build is an instant cache hit). Objective: `pipelineSucceeded`. `maxCommands: 1`.
  - **`advanced-08.json`** ("Pipeline de release") — capstone 1: `build` (`producesArtifact: "bundle"`) → `testUnit` (`dependsOn: ["build"]`) + `testIntegration` (`dependsOn: ["build"]`, `willFailOnce: true`) → `package` (`dependsOn: ["testUnit", "testIntegration"]`, `requiresArtifacts: ["bundle"]`, `producesArtifact: "release-candidate"`) → `deploy` (`dependsOn: ["package"]`, `requiresApproval: true`, `requiredApprovals: 2`). Objective: `pipelineSucceeded`. `maxCommands: 6`.
  - **`advanced-09.json`** ("El pipeline definitivo") — capstone 2, all 5 mechanics: `lint` (`optional: true`, `willFailOnce: true`, `dependsOn: []`) + `build` (`cached: true`, `producesArtifact: "bundle"`, `dependsOn: []`) → `testUnit` (`dependsOn: ["build"]`) + `testIntegration` (`dependsOn: ["build"]`, `willFailOnce: true`) → `package` (`dependsOn: ["testUnit", "testIntegration"]`, `requiresArtifacts: ["bundle"]`, `producesArtifact: "release"`) → `deploy` (`dependsOn: ["package"]`, `requiresApproval: true`, `requiredApprovals: 2`). Objective: `pipelineSucceeded`. `maxCommands: 8`.

- [ ] **Step 4: Modify `src/levels/index.ts`** to import and register all 9 new files (same `[level, sourceLabel]` tuple pattern as today).

- [ ] **Step 5: Modify `src/lib/gamification/achievements.ts`** — extend `GREEN_PIPELINE_LEVEL_IDS` with all 9 `advanced-*` ids (none are cancel-themed):

```ts
const GREEN_PIPELINE_LEVEL_IDS: ReadonlySet<string> = new Set([
  'basics-01', 'basics-02', 'basics-03',
  'challenges-01', 'challenges-02', 'challenges-04',
  'advanced-01', 'advanced-02', 'advanced-03', 'advanced-04', 'advanced-05',
  'advanced-06', 'advanced-07', 'advanced-08', 'advanced-09',
])
```

- [ ] **Step 6: Run tests, confirm all pass; type-check**

```bash
pnpm test
pnpm check
```

- [ ] **Step 7: Commit**

```bash
git add src/levels/advanced-*.json src/levels/index.ts src/levels/index.test.ts src/lib/gamification/achievements.ts
git commit -m "feat: add 9 advanced levels teaching Wave 2a mechanics, gated behind challenges"
```

---

## Task 7: Final verification and docs

**Files:**
- Modify: `README.md` (level count, if it mentions one)

- [ ] **Step 1: Full suite + typecheck + build**

```bash
pnpm test
pnpm check
pnpm build
```

- [ ] **Step 2: Self-review the full diff since the Wave 1 catch-up commits** (`git log`/`git diff`), confirming:
  - No edits to `basics-01..04.json` or `challenges-01..04.json`.
  - No existing test in `simulator.test.ts`/`parser.test.ts`/`levelManager.test.ts`/`levelValidation.test.ts` was modified, only appended to.
  - Every new optional field has a corresponding validator check.

- [ ] **Step 3: Update `README.md`** if it states a level count, to reflect 17 total.

- [ ] **Step 4: Commit (if README changed) and push**

```bash
git add README.md   # only if changed
git commit -m "docs: update level count after Wave 2a"
git push
```
