# oh-my-pipeline MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 2-9 modify a shared set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Build a playable walking-skeleton of oh-my-pipeline: parse 6 `pipeline` CLI commands, simulate a CI/CD pipeline's stages against immutable state, and let a player clear 4 basic levels through a terminal plus a visual stage dashboard.

**Architecture:** SvelteKit 2 + Svelte 5 SPA (no server, no Tauri) — same pure-reducer engine pattern as the sibling projects `oh-my-kube` and `oh-my-docker`: one immutable `PipelineState` tree, a command parser, a dispatcher `(state, command) => CommandResult` with no mutation anywhere. Unlike Docker/Kubernetes, there is no real imperative CLI to mirror, so the loop is "trigger → observe stages advance synchronously → react to a failure or approval gate," visualized both in the terminal and in a new stage-dashboard component (ported from `oh-my-kube`'s `ClusterPanel`/`ClusterView` pattern).

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest, `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static` (SPA fallback mode), `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-pipeline-mvp-design.md`

## Global Constraints

- No Tauri. Web-only SPA via `adapter-static` with `fallback: 'index.html'`.
- Command grammar is exactly 6 verbs: `trigger`, `status`, `logs`, `retry`, `approve`, `cancel`. No pipeline-authoring/YAML editor in this MVP.
- Pipeline execution is fully synchronous and deterministic — no timers, no `Math.random`, no async ticks. `trigger`/`retry`/`approve` resolve as many stages as possible in one call, stopping only at a failure or a pending approval gate.
- No persistence — no save/load, no `unlocks`/progression graph. All 4 levels are always selectable.
- No tutorial overlay, no achievements, no sandbox mode.
- `PipelineState` updates are always immutable (spread copies, never mutate in place).
- Every step that changes code shows the complete code — no partial diffs, no "similar to Task N".

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`
- Create: `svelte.config.js`
- Create: `vite.config.js`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `.gitignore`
- Create: `src/app.html`
- Create: `src/app.css`
- Create: `src/routes/+layout.ts`
- Create: `src/routes/+layout.svelte`
- Create: `src/routes/+page.svelte`

**Interfaces:**
- Produces: a working `pnpm build` before any engine code exists. `src/app.css` exposes the Catppuccin Mocha CSS custom properties (`--bg`, `--bg-surface`, `--bg-overlay`, `--text`, `--text-muted`, `--border`, `--green`, `--red`, `--yellow`, `--blue`, `--orange`, `--purple`) that every later component consumes.

This scaffold is identical to the sibling `oh-my-docker` project's scaffold, with only the project name/description/title changed.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "oh-my-pipeline",
  "version": "0.1.0",
  "description": "Aprendé CI/CD jugando — tercer juego del ecosistema oh-my-devops",
  "type": "module",
  "private": true,
  "scripts": {
    "prepare": "svelte-kit sync",
    "dev": "vite dev",
    "build": "vite build",
    "preview": "vite preview",
    "check": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json",
    "check:watch": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json --watch",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "license": "UNLICENSED",
  "dependencies": {
    "@xterm/addon-fit": "^0.11.0",
    "@xterm/xterm": "^6.0.0"
  },
  "devDependencies": {
    "@sveltejs/adapter-static": "^3.0.10",
    "@sveltejs/kit": "^2.68.0",
    "@sveltejs/vite-plugin-svelte": "^5.0.0",
    "svelte": "^5.56.4",
    "svelte-check": "^4.0.0",
    "typescript": "~5.6.3",
    "vite": "^6.4.3",
    "vitest": "^4.1.9"
  }
}
```

- [ ] **Step 2: Create `svelte.config.js`**

```js
// SPA mode: the whole game runs client-side with an internal screen
// state-machine (no server, no per-route pages) — same pattern as the
// sibling oh-my-kube/oh-my-docker projects, minus Tauri.
import adapter from '@sveltejs/adapter-static'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({
      fallback: 'index.html',
    }),
  },
}

export default config
```

- [ ] **Step 3: Create `vite.config.js`**

```js
import { defineConfig } from 'vite'
import { sveltekit } from '@sveltejs/kit/vite'

export default defineConfig({
  plugins: [sveltekit()],
})
```

- [ ] **Step 4: Create `tsconfig.json`**

```json
{
  "extends": "./.svelte-kit/tsconfig.json",
  "compilerOptions": {
    "allowJs": true,
    "checkJs": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "sourceMap": true,
    "strict": true,
    "moduleResolution": "bundler"
  }
}
```

- [ ] **Step 5: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
})
```

- [ ] **Step 6: Create `.gitignore`**

```
node_modules
.svelte-kit
build
.env
.env.*
!.env.example
```

- [ ] **Step 7: Create `src/app.html`**

```html
<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>oh-my-pipeline</title>
    %sveltekit.head%
  </head>
  <body data-sveltekit-preload-data="hover">
    <div style="display: contents">%sveltekit.body%</div>
  </body>
</html>
```

- [ ] **Step 8: Create `src/app.css`**

```css
:root {
  --bg: #1e1e2e;
  --bg-surface: #181825;
  --bg-overlay: #313244;
  --text: #cdd6f4;
  --text-muted: #a6adc8;
  --border: #45475a;
  --green: #a6e3a1;
  --red: #f38ba8;
  --yellow: #f9e2af;
  --blue: #89b4fa;
  --orange: #fab387;
  --purple: #cba6f7;

  color-scheme: dark;
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--text);
  overflow: hidden;
}
```

- [ ] **Step 9: Create `src/routes/+layout.ts`**

```ts
// No SSR — this is a client-only SPA (see svelte.config.js).
export const ssr = false
```

- [ ] **Step 10: Create `src/routes/+layout.svelte`** (placeholder — level registration is wired in Task 5)

```svelte
<script lang="ts">
  import '../app.css'
  import type { Snippet } from 'svelte'

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
```

- [ ] **Step 11: Create `src/routes/+page.svelte`** (placeholder — real screen switch is wired in Task 9)

```svelte
<h1>oh-my-pipeline</h1>
```

- [ ] **Step 12: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm install
```

Expected: installs cleanly, creates `pnpm-lock.yaml` and `node_modules/`.

- [ ] **Step 13: Verify the scaffold builds**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm build
```

Expected: build succeeds, `build/index.html` is created.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add package.json svelte.config.js vite.config.js tsconfig.json vitest.config.ts .gitignore src pnpm-lock.yaml
git commit -m "chore: scaffold SvelteKit project (SPA, no Tauri)"
```

---

## Task 2: Engine types and command parser

**Files:**
- Create: `src/lib/engine/resources.ts`
- Create: `src/lib/engine/parser.ts`
- Test: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `StageStatus`, `Stage`, `PipelineState`, `PipelineVerb`, `ParsedCommand`, `CommandResult` types (consumed by every later task); `parseCommand(input: string): ParsedCommand | null`.

- [ ] **Step 1: Create `src/lib/engine/resources.ts`**

```ts
export type StageStatus = 'pending' | 'running' | 'success' | 'failed' | 'waiting-approval' | 'cancelled'

export interface Stage {
  name: string
  status: StageStatus
  logs: string[]
  requiresApproval: boolean
  willFailOnce: boolean
}

export interface PipelineState {
  stages: Stage[]
}

export type PipelineVerb = 'trigger' | 'status' | 'logs' | 'retry' | 'approve' | 'cancel'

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

- [ ] **Step 2: Write the failing tests for the parser**

Create `src/lib/engine/parser.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-pipeline commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('docker ps')).toBeNull()
  })

  it('rejects unknown pipeline verbs', () => {
    expect(parseCommand('pipeline build')).toBeNull()
    expect(parseCommand('pipeline deploy')).toBeNull()
  })

  it('parses pipeline trigger with no stage', () => {
    const cmd = parseCommand('pipeline trigger')
    expect(cmd).toEqual({ verb: 'trigger', flags: {}, args: [] })
  })

  it('parses pipeline status with no stage', () => {
    const cmd = parseCommand('pipeline status')
    expect(cmd).toEqual({ verb: 'status', flags: {}, args: [] })
  })

  it('parses pipeline logs with a stage name', () => {
    const cmd = parseCommand('pipeline logs test')
    expect(cmd).toEqual({ verb: 'logs', stage: 'test', flags: {}, args: ['test'] })
  })

  it('parses pipeline retry with a stage name', () => {
    const cmd = parseCommand('pipeline retry test')
    expect(cmd?.verb).toBe('retry')
    expect(cmd?.stage).toBe('test')
  })

  it('parses pipeline approve with no stage', () => {
    const cmd = parseCommand('pipeline approve')
    expect(cmd).toEqual({ verb: 'approve', flags: {}, args: [] })
  })

  it('parses pipeline cancel with no stage', () => {
    const cmd = parseCommand('pipeline cancel')
    expect(cmd).toEqual({ verb: 'cancel', flags: {}, args: [] })
  })

  it('handles quoted stage names', () => {
    const cmd = parseCommand('pipeline logs "integration test"')
    expect(cmd?.stage).toBe('integration test')
  })

  it('parses flags on trigger without affecting the verb', () => {
    const cmd = parseCommand('pipeline trigger --force')
    expect(cmd?.verb).toBe('trigger')
    expect(cmd?.flags['force']).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `./parser` module does not exist yet.

- [ ] **Step 4: Create `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand, PipelineVerb } from './resources'

const VALID_VERBS: ReadonlySet<string> = new Set(['trigger', 'status', 'logs', 'retry', 'approve', 'cancel'])
const VERBS_WITH_STAGE_ARG: ReadonlySet<string> = new Set(['logs', 'retry'])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'pipeline') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  const flags: Record<string, string | boolean> = {}
  const positional: string[] = []

  let i = 2
  while (i < tokens.length) {
    const token = tokens[i]

    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=')
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1)
      } else {
        const key = token.slice(2)
        if (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
          flags[key] = tokens[++i]
        } else {
          flags[key] = true
        }
      }
      i++
      continue
    }

    if (token.startsWith('-') && token.length > 1) {
      for (const ch of token.slice(1)) flags[ch] = true
      i++
      continue
    }

    positional.push(token)
    i++
  }

  const cmd: ParsedCommand = { verb: verb as PipelineVerb, flags, args: positional }

  if (VERBS_WITH_STAGE_ARG.has(verb)) {
    cmd.stage = positional[0]
  }

  return cmd
}

function tokenize(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let inQuote: string | null = null

  for (const ch of input) {
    if (inQuote) {
      if (ch === inQuote) {
        inQuote = null
      } else {
        current += ch
      }
    } else if (ch === '"' || ch === "'") {
      inQuote = ch
    } else if (ch === ' ' || ch === '\t') {
      if (current) {
        tokens.push(current)
        current = ''
      }
    } else {
      current += ch
    }
  }

  if (current) tokens.push(current)
  return tokens
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `parseCommand` tests green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/engine/resources.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add engine types and command parser"
```

---

## Task 3: Simulator (pipeline execution logic)

**Files:**
- Create: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `PipelineState`, `Stage`, `StageStatus`, `ParsedCommand`, `CommandResult` from `./resources` (Task 2); `parseCommand` from `./parser` (Task 2, used only in tests).
- Produces: `createPipelineState(): PipelineState`, `applyCommand(state: PipelineState, cmd: ParsedCommand): CommandResult`.

- [ ] **Step 1: Write the failing tests for the simulator**

Create `src/lib/engine/simulator.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createPipelineState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { PipelineState, Stage } from './resources'

function stage(overrides: Partial<Stage>): Stage {
  return {
    name: 'build',
    status: 'pending',
    logs: [],
    requiresApproval: false,
    willFailOnce: false,
    ...overrides,
  }
}

function threeStagePipeline(): PipelineState {
  return {
    stages: [
      stage({ name: 'build', logs: ['building...', 'build ok'] }),
      stage({ name: 'test', logs: ['testing...', 'tests ok'] }),
      stage({ name: 'deploy', logs: ['deploying...', 'deploy ok'] }),
    ],
  }
}

describe('applyCommand', () => {
  describe('trigger', () => {
    it('resolves all stages to success when nothing fails or needs approval', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline trigger')!)
      expect(result.error).toBeUndefined()
      expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
    })

    it('stops at the first stage with willFailOnce', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build' }),
          stage({ name: 'test', willFailOnce: true }),
          stage({ name: 'deploy' }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      const [build, test, deploy] = result.state.stages
      expect(build.status).toBe('success')
      expect(test.status).toBe('failed')
      expect(deploy.status).toBe('pending')
    })

    it('stops at the first stage requiring approval', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build' }),
          stage({ name: 'deploy', requiresApproval: true }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      const [build, deploy] = result.state.stages
      expect(build.status).toBe('success')
      expect(deploy.status).toBe('waiting-approval')
    })

    it('errors when a stage is already failed', () => {
      const state: PipelineState = { stages: [stage({ status: 'failed' })] }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      expect(result.error).toBe(true)
    })

    it('errors when the pipeline already fully succeeded', () => {
      const state: PipelineState = { stages: [stage({ status: 'success' })] }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      expect(result.error).toBe(true)
    })
  })

  describe('status', () => {
    it('lists every stage with its current status, without changing state', () => {
      const initial = threeStagePipeline()
      const result = applyCommand(initial, parseCommand('pipeline status')!)
      expect(result.output).toContain('build')
      expect(result.output).toContain('pending')
      expect(result.state).toEqual(initial)
    })
  })

  describe('logs', () => {
    it('returns the stage logs joined by newline', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline logs build')!)
      expect(result.output).toBe('building...\nbuild ok')
    })

    it('errors when the stage does not exist', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline logs nope')!)
      expect(result.error).toBe(true)
    })
  })

  describe('retry', () => {
    it('resets a failed stage, consumes willFailOnce, and resumes execution', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build', status: 'success' }),
          stage({ name: 'test', status: 'failed', willFailOnce: true }),
          stage({ name: 'deploy' }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline retry test')!)
      expect(result.error).toBeUndefined()
      expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
    })

    it('errors when the stage is not currently failed', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline retry build')!)
      expect(result.error).toBe(true)
    })

    it('errors when the stage does not exist', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline retry nope')!)
      expect(result.error).toBe(true)
    })
  })

  describe('approve', () => {
    it('clears the waiting-approval stage, consumes requiresApproval, and resumes execution', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build', status: 'success' }),
          stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline approve')!)
      expect(result.error).toBeUndefined()
      expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
    })

    it('errors when no stage is waiting for approval', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline approve')!)
      expect(result.error).toBe(true)
    })
  })

  describe('cancel', () => {
    it('marks pending and waiting-approval stages as cancelled', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build', status: 'success' }),
          stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline cancel')!)
      const [build, deploy] = result.state.stages
      expect(build.status).toBe('success')
      expect(deploy.status).toBe('cancelled')
    })

    it('errors when there is nothing active to cancel', () => {
      const state: PipelineState = { stages: [stage({ status: 'success' })] }
      const result = applyCommand(state, parseCommand('pipeline cancel')!)
      expect(result.error).toBe(true)
    })
  })

  it('never mutates the input state', () => {
    const state = threeStagePipeline()
    const before = JSON.parse(JSON.stringify(state))
    applyCommand(state, parseCommand('pipeline trigger')!)
    expect(state).toEqual(before)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `./simulator` module does not exist yet.

- [ ] **Step 3: Create `src/lib/engine/simulator.ts`**

```ts
import type { PipelineState, Stage, StageStatus, ParsedCommand, CommandResult } from './resources'

export function createPipelineState(): PipelineState {
  return { stages: [] }
}

const CANCELLABLE: ReadonlySet<StageStatus> = new Set(['pending', 'running', 'waiting-approval'])

function findStage(state: PipelineState, name: string): Stage | undefined {
  return state.stages.find((s) => s.name === name)
}

function replaceStage(state: PipelineState, name: string, updater: (s: Stage) => Stage): PipelineState {
  return { stages: state.stages.map((s) => (s.name === name ? updater(s) : s)) }
}

function formatStatus(state: PipelineState): string {
  if (state.stages.length === 0) return 'No stages defined.'
  return state.stages.map((s) => `${s.name.padEnd(12)}${s.status}`).join('\n')
}

// Advances stages in order starting from the first non-'success' stage.
// Stops at the first stage that fails, needs approval, or was already
// cancelled. Every resolution is immediate and deterministic.
function advance(state: PipelineState): PipelineState {
  const stages = state.stages.map((s) => ({ ...s }))

  for (let i = 0; i < stages.length; i++) {
    const s = stages[i]
    if (s.status === 'success') continue
    if (s.status === 'cancelled') break

    if (s.willFailOnce) {
      stages[i] = { ...s, status: 'failed' }
      break
    }

    if (s.requiresApproval) {
      stages[i] = { ...s, status: 'waiting-approval' }
      break
    }

    stages[i] = { ...s, status: 'success' }
  }

  return { stages }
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

  const approvedState = replaceStage(state, pending.name, (s) => ({ ...s, status: 'pending', requiresApproval: false }))
  const nextState = advance(approvedState)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleCancel(state: PipelineState): CommandResult {
  const hasActive = state.stages.some((s) => CANCELLABLE.has(s.status))
  if (!hasActive) return { state, output: 'Error: nothing to cancel.', error: true }

  const stages = state.stages.map((s) => (CANCELLABLE.has(s.status) ? { ...s, status: 'cancelled' as StageStatus } : s))
  return { state: { stages }, output: 'Pipeline cancelled.' }
}

export function applyCommand(state: PipelineState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'trigger': return handleTrigger(state)
    case 'status': return handleStatus(state)
    case 'logs': return handleLogs(state, cmd)
    case 'retry': return handleRetry(state, cmd)
    case 'approve': return handleApprove(state)
    case 'cancel': return handleCancel(state)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `applyCommand` tests green, plus the Task 2 parser tests still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add pipeline simulator (trigger/status/logs/retry/approve/cancel)"
```

---

## Task 4: Objectives and level registry

**Files:**
- Create: `src/lib/game/objectives.ts`
- Create: `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `PipelineState`, `ParsedCommand`, `PipelineVerb`, `StageStatus` from `../engine/resources` (Task 2).
- Produces: `ObjectiveCheck`, `Objective`, `Level` types; `checkObjective(check, state, ranCommands): boolean`, `checkAllObjectives(level, state, ranCommands): boolean[]`, `registerLevel(level)`, `loadLevel(id)`, `getAllLevels()` — consumed by Task 5 (levels) and Task 6 (stores).

- [ ] **Step 1: Create `src/lib/game/objectives.ts`**

```ts
import type { PipelineState, PipelineVerb, StageStatus } from '../engine/resources'

export type ObjectiveCheck =
  | { type: 'stageStatus'; stage: string; status: StageStatus }
  | { type: 'pipelineSucceeded' }
  | { type: 'commandRan'; verb: PipelineVerb; stage?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: PipelineState
  objectives: Objective[]
  hints: string[]
}
```

- [ ] **Step 2: Write the failing tests for `levelManager`**

Create `src/lib/game/levelManager.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { PipelineState, ParsedCommand, Stage } from '../engine/resources'
import type { Level } from './objectives'

function stage(overrides: Partial<Stage>): Stage {
  return {
    name: 'build',
    status: 'pending',
    logs: [],
    requiresApproval: false,
    willFailOnce: false,
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('stageStatus matches a stage in the expected status', () => {
    const state: PipelineState = { stages: [stage({ name: 'deploy', status: 'cancelled' })] }
    expect(checkObjective({ type: 'stageStatus', stage: 'deploy', status: 'cancelled' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'stageStatus', stage: 'deploy', status: 'success' }, state, [])).toBe(false)
  })

  it('stageStatus is false when the stage does not exist', () => {
    const state: PipelineState = { stages: [] }
    expect(checkObjective({ type: 'stageStatus', stage: 'deploy', status: 'success' }, state, [])).toBe(false)
  })

  it('pipelineSucceeded is true only when every stage is success', () => {
    const allSuccess: PipelineState = { stages: [stage({ status: 'success' }), stage({ name: 'test', status: 'success' })] }
    const oneFailed: PipelineState = { stages: [stage({ status: 'success' }), stage({ name: 'test', status: 'failed' })] }
    expect(checkObjective({ type: 'pipelineSucceeded' }, allSuccess, [])).toBe(true)
    expect(checkObjective({ type: 'pipelineSucceeded' }, oneFailed, [])).toBe(false)
  })

  it('pipelineSucceeded is false for an empty pipeline', () => {
    expect(checkObjective({ type: 'pipelineSucceeded' }, { stages: [] }, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by stage', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'retry', stage: 'test', flags: {}, args: ['test'] }]
    expect(checkObjective({ type: 'commandRan', verb: 'retry' }, { stages: [] }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'retry', stage: 'test' }, { stages: [] }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'retry', stage: 'build' }, { stages: [] }, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'cancel' }, { stages: [] }, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level',
      title: 'Test',
      description: '',
      initialState: { stages: [] },
      objectives: [
        { description: 'a', check: { type: 'pipelineSucceeded' } },
        { description: 'b', check: { type: 'stageStatus', stage: 'deploy', status: 'success' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, { stages: [] }, [])).toEqual([false, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test',
      title: 'Registry Test',
      description: '',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = {
      id: 'registry-test-2',
      title: 'Registry Test 2',
      description: '',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `./levelManager` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelManager.ts`**

```ts
import type { PipelineState, ParsedCommand } from '../engine/resources'
import type { Level, ObjectiveCheck } from './objectives'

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

export function registerLevel(level: Level): void {
  LEVEL_REGISTRY[level.id] = level
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `levelManager` tests green, plus every earlier test still passing.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: add objective checks and level registry"
```

---

## Task 5: Level content (4 basics levels)

**Files:**
- Create: `src/levels/basics-01.json`
- Create: `src/levels/basics-02.json`
- Create: `src/levels/basics-03.json`
- Create: `src/levels/basics-04.json`
- Create: `src/levels/index.ts`
- Test: `src/levels/index.test.ts`

**Interfaces:**
- Consumes: `Level` type from `../lib/game/objectives` (Task 4); `registerLevel`, `getAllLevels`, `checkAllObjectives` from `../lib/game/levelManager` (Task 4); `parseCommand` from `../lib/engine/parser` (Task 2); `applyCommand` from `../lib/engine/simulator` (Task 3).
- Produces: `registerAllLevels(): void` — consumed by Task 7 (`+layout.svelte`) and Task 9 (`LevelSelect.svelte`).

- [ ] **Step 1: Write the failing integration test**

Create `src/levels/index.test.ts` first — the regression guard that each level's own hints actually solve it:

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { PipelineState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['pipeline trigger'],
  'basics-02': ['pipeline trigger', 'pipeline logs test', 'pipeline retry test'],
  'basics-03': ['pipeline trigger', 'pipeline approve'],
  'basics-04': ['pipeline cancel'],
}

describe('level content', () => {
  it('registers exactly 4 levels', () => {
    expect(getAllLevels().length).toBe(4)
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
  }
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `./index` module (in `src/levels/`) does not exist yet.

- [ ] **Step 3: Create `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Tu primer pipeline",
  "description": "Dispará el pipeline y mirá cómo corre.",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "42 tests passed"], "requiresApproval": false, "willFailOnce": false },
      { "name": "deploy", "status": "pending", "logs": ["Deploying to production...", "Deploy succeeded"], "requiresApproval": false, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": ["Probá pipeline trigger", "pipeline status para ver el progreso"]
}
```

- [ ] **Step 4: Create `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Fallo y reintento",
  "description": "El stage de test está fallando. Revisá los logs y reintentalo.",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "FAILED: 1 flaky test timed out"], "requiresApproval": false, "willFailOnce": true },
      { "name": "deploy", "status": "pending", "logs": ["Deploying to production...", "Deploy succeeded"], "requiresApproval": false, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": ["Probá pipeline trigger", "Cuando falle, mirá pipeline logs test", "pipeline retry test"]
}
```

- [ ] **Step 5: Create `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Aprobación manual",
  "description": "El deploy a producción necesita tu aprobación antes de correr.",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "42 tests passed"], "requiresApproval": false, "willFailOnce": false },
      { "name": "deploy", "status": "pending", "logs": ["Waiting for approval...", "Deploy succeeded"], "requiresApproval": true, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": ["Probá pipeline trigger", "Cuando quede esperando, probá pipeline approve"]
}
```

- [ ] **Step 6: Create `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Cancelar una ejecución",
  "description": "Este pipeline quedó esperando aprobación de una sesión anterior. Esta vez, cancelalo.",
  "initialState": {
    "stages": [
      { "name": "build", "status": "success", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "success", "logs": ["Running test suite...", "42 tests passed"], "requiresApproval": false, "willFailOnce": false },
      { "name": "deploy", "status": "waiting-approval", "logs": ["Waiting for approval..."], "requiresApproval": true, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Cancelá el deploy pendiente", "check": { "type": "stageStatus", "stage": "deploy", "status": "cancelled" } }
  ],
  "hints": ["No hace falta trigger esta vez", "pipeline cancel"]
}
```

- [ ] **Step 7: Create `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'
import type { Level } from '../lib/game/objectives'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const ALL_LEVELS: Level[] = [
  basics01 as unknown as Level,
  basics02 as unknown as Level,
  basics03 as unknown as Level,
  basics04 as unknown as Level,
]

export function registerAllLevels(): void {
  for (const level of ALL_LEVELS) {
    registerLevel(level)
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — `4 levels registered`, and one passing test per level id, plus every earlier test still green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/levels
git commit -m "feat: add 4 basics levels with solution-verification tests"
```

---

## Task 6: Stores (game state)

**Files:**
- Create: `src/lib/stores/pipeline.ts`
- Create: `src/lib/stores/game.ts`

**Interfaces:**
- Consumes: `PipelineState`, `CommandResult`, `ParsedCommand` from `../engine/resources` (Task 2); `parseCommand` from `../engine/parser` (Task 2); `applyCommand`, `createPipelineState` from `../engine/simulator` (Task 3); `checkAllObjectives` from `../game/levelManager` (Task 4); `Level` from `../game/objectives` (Task 4).
- Produces: `pipelineState` (Svelte store), `gameState` (Svelte store), `isLevelComplete` (derived store), `startLevel(level: Level): void`, `executeCommand(input: string): CommandResult | null`, `setScreen(screen: GameScreen): void` — consumed by Task 7 (Terminal), Task 8 (dashboard), Task 9 (screens).

No dedicated test file for this task: thin orchestration glue over already-tested pure functions, matching the same choice made in `oh-my-docker`.

- [ ] **Step 1: Create `src/lib/stores/pipeline.ts`**

```ts
import { writable } from 'svelte/store'
import type { PipelineState } from '../engine/resources'
import { createPipelineState } from '../engine/simulator'

export const pipelineState = writable<PipelineState>(createPipelineState())

export function resetPipelineState(initial?: PipelineState): void {
  pipelineState.set(initial ?? createPipelineState())
}
```

- [ ] **Step 2: Create `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/resources'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { pipelineState, resetPipelineState } from './pipeline'

export type GameScreen = 'select' | 'game'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
  completed: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
  completed: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetPipelineState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(pipelineState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(pipelineState)
  const result = applyCommand(state, cmd)
  pipelineState.set(result.state)

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return {
      ...g,
      ranCommands,
      objectiveResults,
      completed: objectiveResults.every(Boolean),
    }
  })

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 3: Run the full test suite to confirm nothing broke**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — same test count as after Task 5.

- [ ] **Step 4: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/stores
git commit -m "feat: add pipeline and game state stores"
```

---

## Task 7: Terminal component

**Files:**
- Create: `src/components/Terminal.svelte`

**Interfaces:**
- Consumes: `executeCommand` from `../lib/stores/game` (Task 6).
- Produces: a `<Terminal />` component exposing `typeCommand(command: string): void` — consumed by Task 9.

No dedicated test file (xterm.js needs a real DOM surface; matches `oh-my-kube`/`oh-my-docker` convention).

- [ ] **Step 1: Create `src/components/Terminal.svelte`**

```svelte
<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { Terminal } from '@xterm/xterm'
  import { FitAddon } from '@xterm/addon-fit'
  import '@xterm/xterm/css/xterm.css'
  import { executeCommand } from '../lib/stores/game'

  let terminalEl: HTMLDivElement
  let term: Terminal
  let fitAddon: FitAddon
  let currentLine = ''
  let history: string[] = []
  let historyIndex = -1

  const PROMPT = '$ '

  export function typeCommand(command: string): void {
    if (!term) return
    clearLine()
    currentLine = command
    term.write(command)
  }

  function clearLine() {
    for (let i = 0; i < currentLine.length; i++) {
      term.write('\b \b')
    }
  }

  onMount(() => {
    term = new Terminal({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
      theme: {
        background: '#1e1e2e',
        foreground: '#cdd6f4',
        cursor: '#f5e0dc',
        selectionBackground: '#585b70',
      },
      convertEol: true,
    })

    fitAddon = new FitAddon()
    term.loadAddon(fitAddon)
    term.open(terminalEl)
    fitAddon.fit()

    term.writeln('\x1b[1;36moh-my-pipeline\x1b[0m — Aprendé CI/CD de forma interactiva')
    term.writeln('Escribí \x1b[1mpipeline\x1b[0m para disparar y observar la ejecución.')
    term.write(PROMPT)

    term.onKey(({ key, domEvent }) => {
      const ev = domEvent

      if (ev.key === 'Enter') {
        term.writeln('')
        if (currentLine.trim()) {
          history = [...history, currentLine]
          historyIndex = history.length
          const result = executeCommand(currentLine)
          if (result) {
            if (result.clear) {
              term.clear()
            } else if (result.error) {
              term.writeln(`\x1b[31m${result.output}\x1b[0m`)
            } else {
              term.writeln(result.output)
            }
          } else {
            term.writeln(`\x1b[31mbash: ${currentLine.split(' ')[0]}: command not found\x1b[0m`)
          }
        }
        currentLine = ''
        term.write(PROMPT)
        return
      }

      if (ev.key === 'Backspace') {
        if (currentLine.length > 0) {
          currentLine = currentLine.slice(0, -1)
          term.write('\b \b')
        }
        return
      }

      if (ev.key === 'ArrowUp') {
        if (historyIndex > 0) {
          clearLine()
          historyIndex--
          currentLine = history[historyIndex]
          term.write(currentLine)
        }
        return
      }

      if (ev.key === 'ArrowDown') {
        clearLine()
        if (historyIndex < history.length - 1) {
          historyIndex++
          currentLine = history[historyIndex]
          term.write(currentLine)
        } else {
          historyIndex = history.length
          currentLine = ''
        }
        return
      }

      if (ev.ctrlKey || ev.altKey || ev.metaKey) return

      if (key.length === 1 && key.charCodeAt(0) >= 32) {
        currentLine += key
        term.write(key)
      }
    })

    const resizeObserver = new ResizeObserver(() => fitAddon.fit())
    resizeObserver.observe(terminalEl)

    return () => resizeObserver.disconnect()
  })

  onDestroy(() => {
    term?.dispose()
  })
</script>

<div class="terminal-container" bind:this={terminalEl}></div>

<style>
  .terminal-container {
    width: 100%;
    height: 100%;
    background: #1e1e2e;
    padding: 4px;
    box-sizing: border-box;
  }

  .terminal-container :global(.xterm) {
    height: 100%;
  }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/components/Terminal.svelte
git commit -m "feat: add xterm.js terminal component"
```

---

## Task 8: Stage dashboard component

**Files:**
- Create: `src/components/StagePanel.svelte`

**Interfaces:**
- Consumes: `pipelineState` from `../lib/stores/pipeline` (Task 6); `StageStatus` type from `../lib/engine/resources` (Task 2).
- Produces: a `<StagePanel />` component with no props (reads the store directly) — consumed by Task 9 (`Game.svelte`).

New component — this did not exist in `oh-my-docker`. Ported conceptually from `oh-my-kube/src/components/ClusterView.svelte`'s status-color/icon pattern, simplified to a single row of stage boxes (no dual formal/sketch view toggle — out of scope for this MVP). No dedicated test file: this is a leaf UI component with no logic beyond reading a store, matching the no-component-tests convention already established.

- [ ] **Step 1: Create `src/components/StagePanel.svelte`**

```svelte
<script lang="ts">
  import { pipelineState } from '../lib/stores/pipeline'
  import type { StageStatus } from '../lib/engine/resources'

  function statusColor(status: StageStatus): string {
    switch (status) {
      case 'success': return 'var(--green)'
      case 'failed': return 'var(--red)'
      case 'waiting-approval': return 'var(--yellow)'
      case 'running': return 'var(--blue)'
      case 'cancelled': return 'var(--text-muted)'
      default: return 'var(--text-muted)'
    }
  }

  function statusIcon(status: StageStatus): string {
    switch (status) {
      case 'success': return '✓'
      case 'failed': return '✗'
      case 'waiting-approval': return '⏸'
      case 'running': return '◐'
      case 'cancelled': return '⊘'
      default: return '○'
    }
  }
</script>

<div class="stage-panel">
  {#each $pipelineState.stages as stage (stage.name)}
    <div class="stage" style="border-color: {statusColor(stage.status)}">
      <span class="icon" style="color: {statusColor(stage.status)}">{statusIcon(stage.status)}</span>
      <span class="name">{stage.name}</span>
      <span class="status" style="color: {statusColor(stage.status)}">{stage.status}</span>
    </div>
  {/each}
</div>

<style>
  .stage-panel {
    display: flex;
    gap: 12px;
    padding: 16px;
    flex-wrap: wrap;
  }

  .stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 12px 16px;
    border: 2px solid var(--border);
    border-radius: 8px;
    background: var(--bg-surface);
    min-width: 100px;
  }

  .icon {
    font-size: 20px;
  }

  .name {
    font-weight: bold;
  }

  .status {
    font-size: 12px;
  }
</style>
```

- [ ] **Step 2: Run the full test suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
pnpm check
```

Expected: `pnpm test` shows the same count as Task 6 (no new tests). `pnpm check` shows `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/components/StagePanel.svelte
git commit -m "feat: add stage dashboard component"
```

---

## Task 9: Screens and routing

**Files:**
- Create: `src/screens/LevelSelect.svelte`
- Create: `src/screens/Game.svelte`
- Modify: `src/routes/+layout.svelte`
- Modify: `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `getAllLevels` from `../lib/game/levelManager` (Task 4); `registerAllLevels` from `../levels` (Task 5); `gameState`, `isLevelComplete`, `startLevel`, `setScreen` from `../lib/stores/game` (Task 6); `Terminal` component (Task 7); `StagePanel` component (Task 8).
- Produces: the complete playable app — Task 10 only verifies it.

No dedicated test file (leaf UI screens, same convention as `oh-my-docker`).

- [ ] **Step 1: Create `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'

  const levels = getAllLevels()
</script>

<div class="select-screen">
  <h1>oh-my-pipeline</h1>
  <p>Elegí un nivel para empezar</p>
  <ul>
    {#each levels as level (level.id)}
      <li>
        <button onclick={() => startLevel(level)}>
          <span class="title">{level.title}</span>
          <span class="desc">{level.description}</span>
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .select-screen {
    display: flex;
    flex-direction: column;
    align-items: center;
    height: 100vh;
    padding: 48px 16px;
    gap: 8px;
    overflow-y: auto;
  }

  h1 { font-size: 28px; }

  p { color: var(--text-muted); margin-bottom: 24px; }

  ul {
    list-style: none;
    width: 100%;
    max-width: 480px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  button {
    width: 100%;
    text-align: left;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 12px 16px;
    color: var(--text);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  button:hover { border-color: var(--blue); }

  .title { font-weight: bold; }

  .desc { font-size: 13px; color: var(--text-muted); }
</style>
```

- [ ] **Step 2: Create `src/screens/Game.svelte`**

```svelte
<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import StagePanel from '../components/StagePanel.svelte'
  import { gameState, isLevelComplete, setScreen } from '../lib/stores/game'
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('select')}>← Niveles</button>
    <span class="title">{$gameState.currentLevel?.title ?? ''}</span>
  </header>

  <div class="main-area">
    <p class="description">{$gameState.currentLevel?.description ?? ''}</p>
    <StagePanel />
    <ul class="objectives">
      {#each $gameState.currentLevel?.objectives ?? [] as objective, i}
        <li class:done={$gameState.objectiveResults[i]}>
          <span class="check">{$gameState.objectiveResults[i] ? '✓' : '○'}</span>
          {objective.description}
        </li>
      {/each}
    </ul>
    {#if $isLevelComplete}
      <p class="complete">¡Nivel completo!</p>
    {/if}
    <details class="hints">
      <summary>Ver pistas</summary>
      <ul>
        {#each $gameState.currentLevel?.hints ?? [] as hint}
          <li>{hint}</li>
        {/each}
      </ul>
    </details>
  </div>

  <div class="terminal-area">
    <Terminal />
  </div>
</div>

<style>
  .game-layout {
    display: flex;
    flex-direction: column;
    height: 100vh;
    width: 100vw;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
    height: 40px;
    flex-shrink: 0;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
  }

  .back {
    background: none;
    border: none;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 14px;
  }

  .back:hover { color: var(--text); }

  .title { font-weight: bold; font-size: 16px; }

  .main-area {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    min-height: 0;
  }

  .description { color: var(--text-muted); margin-bottom: 16px; }

  .objectives { list-style: none; display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }

  .objectives li { display: flex; align-items: center; gap: 8px; }

  .objectives li.done { color: var(--green); }

  .check { font-family: monospace; }

  .complete { color: var(--green); font-weight: bold; margin-top: 16px; }

  .hints { margin-top: 16px; color: var(--text-muted); }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 3: Replace `src/routes/+layout.svelte`**

```svelte
<script lang="ts">
  import '../app.css'
  import { registerAllLevels } from '../levels'
  import type { Snippet } from 'svelte'

  registerAllLevels()

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
```

- [ ] **Step 4: Replace `src/routes/+page.svelte`**

```svelte
<script lang="ts">
  import { gameState } from '../lib/stores/game'
  import LevelSelect from '../screens/LevelSelect.svelte'
  import Game from '../screens/Game.svelte'
</script>

{#if $gameState.screen === 'game'}
  <Game />
{:else}
  <LevelSelect />
{/if}
```

- [ ] **Step 5: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — same tests as Task 8 (this task adds no `.test.ts` files, only UI).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/screens src/routes
git commit -m "feat: add level select and game screens, wire up routing"
```

---

## Task 10: Full verification and README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager (Task 4), level content solutions (Task 5).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-pipeline/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-pipeline" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Create `README.md`**

```markdown
# oh-my-pipeline

Tercer juego del ecosistema [oh-my-devops](https://github.com/) — aprendé CI/CD jugando, disparando y observando la ejecución de un pipeline.

## MVP actual

- Motor de comandos: `pipeline trigger`, `status`, `logs`, `retry`, `approve`, `cancel`.
- Ejecución 100% síncrona y determinística — sin timers, sin `Math.random`.
- 4 niveles básicos con objetivos declarativos, sin guardado de progreso.
- Terminal (xterm.js) + panel visual de stages, sin editor de pipelines todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-pipeline-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

\`\`\`bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
\`\`\`
```

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add README.md
git commit -m "docs: add README for oh-my-pipeline MVP"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git log --oneline
git status
```

Expected: 12 commits total (spec, plan, and Tasks 1-10's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Pipeline-authoring YAML editor — future iteration with its own brainstorm/spec/plan.
- Tauri packaging, tutorial overlay, achievements, sandbox mode, save/load, level unlock progression.
- Time-based/async pipeline execution — everything resolves synchronously in one command.
- Multiple simultaneous pipelines or automatic triggers by events (push, PR) — trigger is always manual via command.
- Updating `gameUrl`/`gameStatus` for the `cicd` node in the `oh-my-devops` hub (depends on a deploy decision, tracked separately in that repo's `docs/Roadmap.md`).
