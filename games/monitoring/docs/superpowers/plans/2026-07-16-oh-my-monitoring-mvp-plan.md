# oh-my-monitoring MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 2-8 modify a shared set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Build a playable walking-skeleton of oh-my-monitoring: parse 5 `mon` CLI commands, simulate metric inspection / alert-rule lifecycle (create/ack) / log lookup against immutable state, and let a player clear 4 basic levels through a terminal.

**Architecture:** SvelteKit 2 + Svelte 5 SPA (no server, no Tauri) — same pure-reducer engine pattern as `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`. Monitoring/observability has no single real universal CLI to mirror (every vendor — Prometheus/Grafana, Datadog, New Relic — has its own), so this MVP invents one (`mon`) that combines the domain's essential verbs. Like Helm/IaC, the interaction model stays terminal-only despite not mirroring a real CLI: no new dashboard component, no live metric editing, no alert-rule deletion.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest, `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static` (SPA fallback mode), `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-monitoring-mvp-design.md`

## Global Constraints

- No Tauri. Web-only SPA via `adapter-static` with `fallback: 'index.html'`.
- Command grammar is exactly 5 verbs: `metrics <name>`, `logs <service>`, `alert create <name> <metric> <threshold>`, `alert list`, `ack <name>`. No `alert delete`/`alert update`, no live metric editing in this MVP — metrics and logs are fixed per level, read-only.
- Execution is fully synchronous and deterministic — no timers, no `Math.random`. A metric's value never changes while a level is being played.
- No persistence, no `unlocks`/progression graph. All 4 levels are always selectable.
- No tutorial overlay, no achievements, no sandbox mode, no visual dashboard (terminal only).
- `MonitoringState` updates are always immutable.
- Every step that changes code shows the complete code — no partial diffs, no "similar to Task N".

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `svelte.config.js`, `vite.config.js`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`
- Create: `src/app.html`, `src/app.css`, `src/routes/+layout.ts`, `src/routes/+layout.svelte`, `src/routes/+page.svelte`

**Interfaces:**
- Produces: a working `pnpm build` before any engine code exists. `src/app.css` exposes the Catppuccin Mocha CSS custom properties consumed by every later component.

Identical to the sibling `oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm` scaffolds, only the project name/description/title changed.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "oh-my-monitoring",
  "version": "0.1.0",
  "description": "Aprendé Monitoring / Observability jugando — sexto juego del ecosistema oh-my-devops",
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
// sibling oh-my-kube/oh-my-docker/oh-my-pipeline/oh-my-iac/oh-my-helm projects, minus Tauri.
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
    <title>oh-my-monitoring</title>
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
export const ssr = false
```

- [ ] **Step 10: Create `src/routes/+layout.svelte`** (placeholder — level registration wired in Task 8)

```svelte
<script lang="ts">
  import '../app.css'
  import type { Snippet } from 'svelte'

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
```

- [ ] **Step 11: Create `src/routes/+page.svelte`** (placeholder — real screen switch wired in Task 8)

```svelte
<h1>oh-my-monitoring</h1>
```

- [ ] **Step 12: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm install
```

- [ ] **Step 13: Verify the scaffold builds**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm build
```

Expected: build succeeds, `build/index.html` created.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add package.json svelte.config.js vite.config.js tsconfig.json vitest.config.ts .gitignore src pnpm-lock.yaml
git commit -m "chore: scaffold SvelteKit project (SPA, no Tauri)"
```

---

## Task 2: Engine types and command parser

**Files:**
- Create: `src/lib/engine/monitoring.ts`, `src/lib/engine/parser.ts`
- Test: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `AlertStatus`, `AlertRule`, `LogLine`, `MonitoringState`, `MonVerb`, `ParsedCommand`, `CommandResult` (consumed by every later task); `parseCommand(input: string): ParsedCommand | null`.

- [ ] **Step 1: Create `src/lib/engine/monitoring.ts`**

```ts
export type AlertStatus = 'ok' | 'firing' | 'acked'

export interface AlertRule {
  name: string
  metric: string
  threshold: number
  status: AlertStatus
}

export interface LogLine {
  service: string
  message: string
}

export interface MonitoringState {
  metrics: Record<string, number>
  alerts: Record<string, AlertRule>
  logs: LogLine[]
}

export type MonVerb = 'metrics' | 'logs' | 'alertCreate' | 'alertList' | 'ack'

export interface ParsedCommand {
  verb: MonVerb
  name?: string
  metric?: string
  threshold?: number
}

export interface CommandResult {
  state: MonitoringState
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

  it('rejects non-mon commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('helm install web nginx')).toBeNull()
  })

  it('rejects unknown mon verbs', () => {
    expect(parseCommand('mon init')).toBeNull()
    expect(parseCommand('mon trace')).toBeNull()
  })

  it('rejects an unknown or missing alert subcommand', () => {
    expect(parseCommand('mon alert delete high_cpu')).toBeNull()
    expect(parseCommand('mon alert')).toBeNull()
  })

  it('parses mon metrics with a metric name', () => {
    expect(parseCommand('mon metrics cpu_usage')).toEqual({ verb: 'metrics', name: 'cpu_usage' })
  })

  it('parses mon metrics with a missing name, leaving it undefined', () => {
    expect(parseCommand('mon metrics')).toEqual({ verb: 'metrics', name: undefined })
  })

  it('parses mon logs with a service name', () => {
    expect(parseCommand('mon logs checkout')).toEqual({ verb: 'logs', name: 'checkout' })
  })

  it('parses mon alert create with a name, a metric and a numeric threshold', () => {
    expect(parseCommand('mon alert create high_cpu cpu_usage 80')).toEqual({
      verb: 'alertCreate',
      name: 'high_cpu',
      metric: 'cpu_usage',
      threshold: 80,
    })
  })

  it('parses mon alert create with a non-numeric threshold as undefined', () => {
    expect(parseCommand('mon alert create high_cpu cpu_usage abc')).toEqual({
      verb: 'alertCreate',
      name: 'high_cpu',
      metric: 'cpu_usage',
      threshold: undefined,
    })
  })

  it('parses mon alert list with no arguments', () => {
    expect(parseCommand('mon alert list')).toEqual({ verb: 'alertList' })
  })

  it('parses mon ack with a rule name', () => {
    expect(parseCommand('mon ack high_cpu')).toEqual({ verb: 'ack', name: 'high_cpu' })
  })

  it('handles quoted names', () => {
    expect(parseCommand('mon logs "checkout service"')).toEqual({ verb: 'logs', name: 'checkout service' })
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `./parser` module does not exist yet.

- [ ] **Step 4: Create `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand } from './monitoring'

const VALID_VERBS: ReadonlySet<string> = new Set(['metrics', 'logs', 'alert', 'ack'])
const VALID_ALERT_SUBCOMMANDS: ReadonlySet<string> = new Set(['create', 'list'])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'mon') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  if (verb === 'alert') {
    const subcommand = tokens[2]
    if (!subcommand || !VALID_ALERT_SUBCOMMANDS.has(subcommand)) return null

    const rest = tokens.slice(3)
    if (subcommand === 'create') {
      const parsedThreshold = rest[2] !== undefined ? Number(rest[2]) : NaN
      return {
        verb: 'alertCreate',
        name: rest[0],
        metric: rest[1],
        threshold: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
      }
    }
    return { verb: 'alertList' }
  }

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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — all `parseCommand` tests green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/engine/monitoring.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add engine types and command parser"
```

---

## Task 3: Simulator (metric/alert/log lifecycle logic)

**Files:**
- Create: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `MonitoringState`, `AlertRule`, `LogLine`, `ParsedCommand`, `CommandResult` from `./monitoring` (Task 2); `parseCommand` from `./parser` (Task 2, tests only).
- Produces: `createMonitoringState(): MonitoringState`, `applyCommand(state: MonitoringState, cmd: ParsedCommand): CommandResult`.

- [ ] **Step 1: Write the failing tests for the simulator**

Create `src/lib/engine/simulator.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createMonitoringState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { MonitoringState, AlertRule } from './monitoring'

function alertRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return { name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'firing', ...overrides }
}

function stateWith(
  metrics: Record<string, number> = { cpu_usage: 92 },
  alerts: Record<string, AlertRule> = {},
  logs: MonitoringState['logs'] = [],
): MonitoringState {
  return { metrics, alerts, logs }
}

describe('applyCommand', () => {
  describe('metrics', () => {
    it('prints the current value of an existing metric', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon metrics cpu_usage')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('92')
    })

    it('errors when the metric does not exist', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon metrics memory_usage')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ cpu_usage: 92 })
      applyCommand(state, parseCommand('mon metrics cpu_usage')!)
      expect(state.metrics.cpu_usage).toBe(92)
    })
  })

  describe('logs', () => {
    it('prints only the log lines for the requested service', () => {
      const state = stateWith({}, {}, [
        { service: 'checkout', message: 'ERROR retry exhausted' },
        { service: 'auth', message: 'INFO token refreshed' },
      ])
      const result = applyCommand(state, parseCommand('mon logs checkout')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('retry exhausted')
      expect(result.output).not.toContain('token refreshed')
    })

    it('reports when there are no logs for the service, without erroring', () => {
      const state = stateWith({}, {}, [{ service: 'auth', message: 'INFO token refreshed' }])
      const result = applyCommand(state, parseCommand('mon logs checkout')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('checkout')
    })
  })

  describe('alert create', () => {
    it('creates a rule as firing when the metric already exceeds the threshold', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon alert create high_cpu cpu_usage 80')!)
      expect(result.error).toBeUndefined()
      expect(result.state.alerts['high_cpu']).toEqual({ name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'firing' })
    })

    it('creates a rule as ok when the metric is under the threshold', () => {
      const state = stateWith({ cpu_usage: 40 })
      const result = applyCommand(state, parseCommand('mon alert create low_cpu cpu_usage 80')!)
      expect(result.state.alerts['low_cpu'].status).toBe('ok')
    })

    it('errors when a rule with the same name already exists', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule() })
      const result = applyCommand(state, parseCommand('mon alert create high_cpu cpu_usage 80')!)
      expect(result.error).toBe(true)
    })

    it('errors when the metric does not exist', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon alert create high_mem memory_usage 80')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ cpu_usage: 92 })
      applyCommand(state, parseCommand('mon alert create high_cpu cpu_usage 80')!)
      expect(state.alerts['high_cpu']).toBeUndefined()
    })
  })

  describe('alert list', () => {
    it('lists every existing rule with its status', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule() })
      const result = applyCommand(state, parseCommand('mon alert list')!)
      expect(result.output).toContain('high_cpu')
      expect(result.output).toContain('cpu_usage')
      expect(result.output).toContain('firing')
    })

    it('reports when there are no rules, without erroring', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('mon alert list')!)
      expect(result.error).toBeUndefined()
    })
  })

  describe('ack', () => {
    it('acknowledges a firing rule', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'firing' }) })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.error).toBeUndefined()
      expect(result.state.alerts['high_cpu'].status).toBe('acked')
    })

    it('does not touch the underlying metric', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'firing' }) })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.state.metrics.cpu_usage).toBe(92)
    })

    it('errors when the rule does not exist', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.error).toBe(true)
    })

    it('errors when the rule is not firing', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'ok' }) })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.error).toBe(true)
    })

    it('errors when the rule was already acked', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'acked' }) })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.error).toBe(true)
    })
  })

  it('createMonitoringState returns empty metrics, alerts and logs', () => {
    expect(createMonitoringState()).toEqual({ metrics: {}, alerts: {}, logs: [] })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `./simulator` module does not exist yet.

- [ ] **Step 3: Create `src/lib/engine/simulator.ts`**

```ts
import type { MonitoringState, AlertRule, ParsedCommand, CommandResult } from './monitoring'

export function createMonitoringState(): MonitoringState {
  return { metrics: {}, alerts: {}, logs: [] }
}

function handleMetrics(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"mon metrics" requires a metric name.', error: true }
  }

  const value = state.metrics[cmd.name]
  if (value === undefined) {
    return { state, output: `Error: metric not found: ${cmd.name}`, error: true }
  }

  return { state, output: `${cmd.name} = ${value}` }
}

function handleLogs(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"mon logs" requires a service name.', error: true }
  }

  const matches = state.logs.filter((line) => line.service === cmd.name)
  if (matches.length === 0) {
    return { state, output: `No hay logs para el servicio "${cmd.name}".` }
  }

  return { state, output: matches.map((line) => `[${line.service}] ${line.message}`).join('\n') }
}

function handleAlertCreate(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.metric || cmd.threshold === undefined) {
    return { state, output: '"mon alert create" requires a name, a metric and a threshold.', error: true }
  }

  if (state.alerts[cmd.name]) {
    return { state, output: `Error: alert rule "${cmd.name}" already exists.`, error: true }
  }

  const value = state.metrics[cmd.metric]
  if (value === undefined) {
    return { state, output: `Error: metric not found: ${cmd.metric}`, error: true }
  }

  const rule: AlertRule = {
    name: cmd.name,
    metric: cmd.metric,
    threshold: cmd.threshold,
    status: value > cmd.threshold ? 'firing' : 'ok',
  }

  return {
    state: { ...state, alerts: { ...state.alerts, [cmd.name]: rule } },
    output: `Alert rule "${cmd.name}" created on ${cmd.metric} (threshold ${cmd.threshold}) — status: ${rule.status}.`,
  }
}

function handleAlertList(state: MonitoringState): CommandResult {
  const rules = Object.values(state.alerts)
  if (rules.length === 0) return { state, output: 'No hay reglas de alerta creadas.' }

  const lines = rules.map(
    (r) => `${r.name.padEnd(20)}${r.metric.padEnd(20)}threshold ${String(r.threshold).padEnd(10)}${r.status}`,
  )
  return { state, output: lines.join('\n') }
}

function handleAck(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"mon ack" requires an alert rule name.', error: true }
  }

  const existing = state.alerts[cmd.name]
  if (!existing) {
    return { state, output: `Error: alert rule "${cmd.name}" not found.`, error: true }
  }

  if (existing.status !== 'firing') {
    return { state, output: `Error: alert rule "${cmd.name}" is not firing (status: ${existing.status}).`, error: true }
  }

  const rule: AlertRule = { ...existing, status: 'acked' }

  return {
    state: { ...state, alerts: { ...state.alerts, [cmd.name]: rule } },
    output: `Alert rule "${cmd.name}" acknowledged.`,
  }
}

export function applyCommand(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'metrics': return handleMetrics(state, cmd)
    case 'logs': return handleLogs(state, cmd)
    case 'alertCreate': return handleAlertCreate(state, cmd)
    case 'alertList': return handleAlertList(state)
    case 'ack': return handleAck(state, cmd)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — all `applyCommand` tests green, plus Task 2's parser tests still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add metric/alert/log simulator (metrics/logs/alert create/alert list/ack)"
```

---

## Task 4: Objectives and level registry

**Files:**
- Create: `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `MonitoringState`, `ParsedCommand`, `MonVerb`, `AlertStatus` from `../engine/monitoring` (Task 2).
- Produces: `ObjectiveCheck`, `Objective`, `Level` types; `checkObjective`, `checkAllObjectives`, `registerLevel`, `loadLevel`, `getAllLevels` — consumed by Task 5 and Task 6.

- [ ] **Step 1: Create `src/lib/game/objectives.ts`**

```ts
import type { MonitoringState, MonVerb, AlertStatus } from '../engine/monitoring'

export type ObjectiveCheck =
  | { type: 'commandRan'; verb: MonVerb; name?: string }
  | { type: 'alertStatus'; name: string; status: AlertStatus }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: MonitoringState
  objectives: Objective[]
  hints: string[]
}
```

- [ ] **Step 2: Write the failing tests for `levelManager`**

Create `src/lib/game/levelManager.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { MonitoringState, ParsedCommand, AlertRule } from '../engine/monitoring'
import type { Level } from './objectives'

function alertRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return { name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'firing', ...overrides }
}

describe('checkObjective', () => {
  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'logs', name: 'checkout' }]
    const state: MonitoringState = { metrics: {}, alerts: {}, logs: [] }
    expect(checkObjective({ type: 'commandRan', verb: 'logs' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'checkout' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'auth' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'ack' }, state, ranCommands)).toBe(false)
  })

  it('alertStatus matches a rule in the expected status', () => {
    const state: MonitoringState = { metrics: {}, alerts: { high_cpu: alertRule({ status: 'firing' }) }, logs: [] }
    expect(checkObjective({ type: 'alertStatus', name: 'high_cpu', status: 'firing' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'alertStatus', name: 'high_cpu', status: 'acked' }, state, [])).toBe(false)
  })

  it('alertStatus is false when the rule does not exist', () => {
    const state: MonitoringState = { metrics: {}, alerts: {}, logs: [] }
    expect(checkObjective({ type: 'alertStatus', name: 'high_cpu', status: 'firing' }, state, [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '',
      initialState: { metrics: {}, alerts: { high_cpu: alertRule({ status: 'firing' }) }, logs: [] },
      objectives: [
        { description: 'a', check: { type: 'alertStatus', name: 'high_cpu', status: 'firing' } },
        { description: 'b', check: { type: 'alertStatus', name: 'high_cpu', status: 'acked' } },
      ],
      hints: [],
    }
    const state = level.initialState
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', initialState: { metrics: {}, alerts: {}, logs: [] }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', initialState: { metrics: {}, alerts: {}, logs: [] }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `./levelManager` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelManager.ts`**

```ts
import type { MonitoringState, ParsedCommand } from '../engine/monitoring'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: MonitoringState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
    case 'alertStatus': {
      const rule = state.alerts[check.name]
      return rule?.status === check.status
    }
  }
}

export function checkAllObjectives(
  level: Level,
  state: MonitoringState,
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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — all `levelManager` tests green, plus every earlier test still passing.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: add objective checks and level registry"
```

---

## Task 5: Level content (4 basics levels)

**Files:**
- Create: `src/levels/basics-01.json`, `src/levels/basics-02.json`, `src/levels/basics-03.json`, `src/levels/basics-04.json`, `src/levels/index.ts`
- Test: `src/levels/index.test.ts`

**Interfaces:**
- Consumes: `Level` from `../lib/game/objectives` (Task 4); `registerLevel`, `getAllLevels`, `checkAllObjectives` from `../lib/game/levelManager` (Task 4); `parseCommand` from `../lib/engine/parser` (Task 2); `applyCommand` from `../lib/engine/simulator` (Task 3).
- Produces: `registerAllLevels(): void` — consumed by Task 7 and Task 8.

- [ ] **Step 1: Write the failing integration test**

Create `src/levels/index.test.ts` first:

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { MonitoringState, ParsedCommand } from '../lib/engine/monitoring'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['mon metrics cpu_usage'],
  'basics-02': ['mon alert create high_cpu cpu_usage 80'],
  'basics-03': ['mon ack high_cpu'],
  'basics-04': ['mon logs checkout'],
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
      let state: MonitoringState = level.initialState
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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `./index` module does not exist yet.

- [ ] **Step 3: Create `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Tu primera métrica",
  "description": "Un servicio nuevo ya está exponiendo métricas. Fijate cuánto está usando de CPU.",
  "initialState": {
    "metrics": { "cpu_usage": 87 },
    "alerts": {},
    "logs": []
  },
  "objectives": [
    { "description": "Consultá el valor de cpu_usage", "check": { "type": "commandRan", "verb": "metrics", "name": "cpu_usage" } }
  ],
  "hints": ["Probá mon metrics cpu_usage"]
}
```

- [ ] **Step 4: Create `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Una alerta que dispara",
  "description": "cpu_usage sigue arriba de lo normal. Creá una alerta con un umbral razonable y mirá qué pasa.",
  "initialState": {
    "metrics": { "cpu_usage": 92 },
    "alerts": {},
    "logs": []
  },
  "objectives": [
    { "description": "Creá la alerta 'high_cpu' sobre cpu_usage con umbral 80", "check": { "type": "alertStatus", "name": "high_cpu", "status": "firing" } }
  ],
  "hints": ["Probá mon alert create high_cpu cpu_usage 80"]
}
```

- [ ] **Step 5: Create `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Reconocer la alerta",
  "description": "La alerta 'high_cpu' sigue en 'firing' desde hace rato. El equipo ya la vio — reconocela.",
  "initialState": {
    "metrics": { "cpu_usage": 92 },
    "alerts": {
      "high_cpu": { "name": "high_cpu", "metric": "cpu_usage", "threshold": 80, "status": "firing" }
    },
    "logs": []
  },
  "objectives": [
    { "description": "Reconocé la alerta 'high_cpu'", "check": { "type": "alertStatus", "name": "high_cpu", "status": "acked" } }
  ],
  "hints": ["Probá mon ack high_cpu"]
}
```

- [ ] **Step 6: Create `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Encontrar el servicio",
  "description": "La alerta 'high_latency' está en 'firing'. El equipo sospecha que el servicio de checkout es el responsable — revisá sus logs.",
  "initialState": {
    "metrics": { "checkout_latency_ms": 1450 },
    "alerts": {
      "high_latency": { "name": "high_latency", "metric": "checkout_latency_ms", "threshold": 800, "status": "firing" }
    },
    "logs": [
      { "service": "checkout", "message": "WARN timeout connecting to payments-db after 1400ms" },
      { "service": "checkout", "message": "ERROR retry exhausted, falling back to cache" },
      { "service": "auth", "message": "INFO token refreshed for user 4821" }
    ]
  },
  "objectives": [
    { "description": "Revisá los logs del servicio 'checkout'", "check": { "type": "commandRan", "verb": "logs", "name": "checkout" } }
  ],
  "hints": ["Probá mon logs checkout"]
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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — `4 levels registered`, one passing test per level id, plus every earlier test still green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/levels
git commit -m "feat: add 4 basics levels with solution-verification tests"
```

---

## Task 6: Stores (game state)

**Files:**
- Create: `src/lib/stores/monitoring.ts`, `src/lib/stores/game.ts`
- Test: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `MonitoringState`, `CommandResult`, `ParsedCommand` from `../engine/monitoring` (Task 2); `parseCommand` from `../engine/parser` (Task 2); `applyCommand`, `createMonitoringState` from `../engine/simulator` (Task 3); `checkAllObjectives` from `../game/levelManager` (Task 4); `Level` from `../game/objectives` (Task 4).
- Produces: `monitoringState`, `gameState`, `isLevelComplete`, `startLevel`, `executeCommand`, `setScreen` — consumed by Task 7 and Task 8.

Same store-testing convention as `oh-my-iac`/`oh-my-helm`: the orchestration layer (`game.ts`) gets its own test file since a whole-branch review of `oh-my-pipeline` flagged this exact layer as an under-tested seam in the first game that skipped it.

- [ ] **Step 1: Create `src/lib/stores/monitoring.ts`**

```ts
import { writable } from 'svelte/store'
import type { MonitoringState } from '../engine/monitoring'
import { createMonitoringState } from '../engine/simulator'

export const monitoringState = writable<MonitoringState>(createMonitoringState())

export function resetMonitoringState(initial?: MonitoringState): void {
  monitoringState.set(initial ?? createMonitoringState())
}
```

- [ ] **Step 2: Create `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/monitoring'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { monitoringState, resetMonitoringState } from './monitoring'

export type GameScreen = 'select' | 'game'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetMonitoringState(level.initialState)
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
    return { state: get(monitoringState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(monitoringState)
  const result = applyCommand(state, cmd)
  monitoringState.set(result.state)

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return { ...g, ranCommands, objectiveResults }
  })

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 3: Write the tests for the store**

Create `src/lib/stores/game.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { monitoringState } from './monitoring'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      metrics: { cpu_usage: 92 },
      alerts: {},
      logs: [],
    },
    objectives: [{ description: 'succeed', check: { type: 'alertStatus', name: 'high_cpu', status: 'firing' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets monitoring state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('mon alert create high_cpu cpu_usage 80')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        metrics: { checkout_latency_ms: 1450 },
        alerts: {},
        logs: [{ service: 'checkout', message: 'ERROR retry exhausted' }],
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(monitoringState).metrics.checkout_latency_ms).toBe(1450)
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('mon ack does_not_exist')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('mon alert list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('alertList')
  })

  it('handles the clear builtin without touching monitoring state', () => {
    const before = get(monitoringState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(monitoringState)).toEqual(before)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })
})

describe('setScreen', () => {
  it('updates the screen without touching other fields', () => {
    startLevel(testLevel())
    setScreen('select')

    expect(get(gameState).screen).toBe('select')
    expect(get(gameState).currentLevel?.id).toBe('test-level')
  })
})
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — all store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/stores
git commit -m "feat: add monitoring and game state stores, with orchestration tests"
```

---

## Task 7: Terminal component

**Files:**
- Create: `src/components/Terminal.svelte`

**Interfaces:**
- Consumes: `executeCommand` from `../lib/stores/game` (Task 6).
- Produces: a `<Terminal />` component exposing `typeCommand(command: string): void` — consumed by Task 8.

No dedicated test file (xterm.js needs a real DOM surface; matches sibling-project convention).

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

    term.writeln('\x1b[1;36moh-my-monitoring\x1b[0m — Aprendé Monitoring / Observability de forma interactiva')
    term.writeln('Escribí \x1b[1mmon\x1b[0m para consultar métricas, crear alertas y revisar logs.')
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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/components/Terminal.svelte
git commit -m "feat: add xterm.js terminal component"
```

---

## Task 8: Screens and routing

**Files:**
- Create: `src/screens/LevelSelect.svelte`, `src/screens/Game.svelte`
- Modify: `src/routes/+layout.svelte`, `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `getAllLevels` from `../lib/game/levelManager` (Task 4); `registerAllLevels` from `../levels` (Task 5); `gameState`, `isLevelComplete`, `startLevel`, `setScreen` from `../lib/stores/game` (Task 6); `Terminal` component (Task 7).
- Produces: the complete playable app — Task 9 only verifies it.

No dedicated test file (leaf UI screens, same convention as sibling projects). No dashboard in this game — the terminal (`mon metrics`/`alert list`/`logs`) is the only way to inspect state, per the spec's decision to skip a visual dashboard for this MVP.

- [ ] **Step 1: Create `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'

  const levels = getAllLevels()
</script>

<div class="select-screen">
  <h1>oh-my-monitoring</h1>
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
  import { gameState, isLevelComplete, setScreen } from '../lib/stores/game'
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('select')}>← Niveles</button>
    <span class="title">{$gameState.currentLevel?.title ?? ''}</span>
  </header>

  <div class="main-area">
    <p class="description">{$gameState.currentLevel?.description ?? ''}</p>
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

  .objectives { list-style: none; display: flex; flex-direction: column; gap: 8px; }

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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — same tests as Task 6 (this task adds no `.test.ts` files).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/screens src/routes
git commit -m "feat: add level select and game screens, wire up routing"
```

---

## Task 9: Full verification and README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager (Task 4), level content (Task 5), stores (Task 6).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-monitoring/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-monitoring" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Create `README.md`**

```markdown
# oh-my-monitoring

Sexto juego del ecosistema oh-my-devops — aprendé Monitoring / Observability jugando, con un CLI simulado propio (`mon`).

## MVP actual

- Motor de comandos: `mon metrics`, `logs`, `alert create`, `alert list`, `ack`.
- Ejecución 100% síncrona y determinística — las métricas son fijas por nivel.
- 4 niveles básicos: inspección de métrica, alerta que dispara, ack, diagnóstico con logs.
- Solo terminal (xterm.js) — sin dashboard visual, sin edición de métricas ni reglas en vivo.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-monitoring-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add README.md
git commit -m "docs: add README for oh-my-monitoring MVP"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git log --oneline
git status
```

Expected: 11 commits total (spec, plan, and Tasks 1-9's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- `Trace` (distributed tracing) — stays as thematic flavor in level prose, no command or data model of its own.
- Visual `Dashboard` — the terminal (`mon metrics`/`alert list`/`logs`) is the only inspection surface for this scope; the word only appears in narrative flavor.
- `SLA`/`SLO` — thematic flavor, no real calculation or dedicated command.
- Live editing or recomputation of metrics — fixed per level, read-only; no time-series simulation.
- Deleting or updating alert rules (`alert delete`/`alert update`) — those verbs do not exist in this MVP, only `create`, `list` and `ack`.
- Tauri, tutorial overlay, achievements, sandbox mode, save/load, level unlock progression.
- Time-based/async execution — everything resolves synchronously in one command, no `Math.random`.
- Updating `gameUrl`/`gameStatus` for the `monitoring` node in the `oh-my-devops` hub.
