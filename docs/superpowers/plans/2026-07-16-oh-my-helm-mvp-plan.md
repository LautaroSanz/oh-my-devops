# oh-my-helm MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 2-8 modify a shared set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Build a playable walking-skeleton of oh-my-helm: parse 6 `helm` CLI commands, simulate release/revision lifecycle (install/upgrade/rollback/uninstall) against immutable state, and let a player clear 4 basic levels through a terminal.

**Architecture:** SvelteKit 2 + Svelte 5 SPA (no server, no Tauri) — same pure-reducer engine pattern as `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`. Like IaC, Helm has a real, stable, de-facto-universal CLI to mirror (`install`/`upgrade`/`rollback`/`uninstall`), so this MVP uses a terminal-only interaction model — no new dashboard component, no chart repository management, no live values editing.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest, `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static` (SPA fallback mode), `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-helm-mvp-design.md`

## Global Constraints

- No Tauri. Web-only SPA via `adapter-static` with `fallback: 'index.html'`.
- Command grammar is exactly 6 verbs: `install`, `upgrade`, `rollback`, `uninstall`, `list`, `history`. No `repo add`, no live `values` editor in this MVP — the chart catalog and default values are fixed per level.
- Execution is fully synchronous and deterministic — no timers, no `Math.random`.
- No persistence, no `unlocks`/progression graph. All 4 levels are always selectable.
- No tutorial overlay, no achievements, no sandbox mode, no visual dashboard (terminal only).
- `HelmState` updates are always immutable.
- Every step that changes code shows the complete code — no partial diffs, no "similar to Task N".

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `svelte.config.js`, `vite.config.js`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`
- Create: `src/app.html`, `src/app.css`, `src/routes/+layout.ts`, `src/routes/+layout.svelte`, `src/routes/+page.svelte`

**Interfaces:**
- Produces: a working `pnpm build` before any engine code exists. `src/app.css` exposes the Catppuccin Mocha CSS custom properties consumed by every later component.

Identical to the sibling `oh-my-docker`/`oh-my-pipeline`/`oh-my-iac` scaffolds, only the project name/description/title changed.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "oh-my-helm",
  "version": "0.1.0",
  "description": "Aprendé Helm / empaquetado jugando — quinto juego del ecosistema oh-my-devops",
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
// sibling oh-my-kube/oh-my-docker/oh-my-pipeline/oh-my-iac projects, minus Tauri.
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
    <title>oh-my-helm</title>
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
<h1>oh-my-helm</h1>
```

- [ ] **Step 12: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm install
```

- [ ] **Step 13: Verify the scaffold builds**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm build
```

Expected: build succeeds, `build/index.html` created.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add package.json svelte.config.js vite.config.js tsconfig.json vitest.config.ts .gitignore src pnpm-lock.yaml
git commit -m "chore: scaffold SvelteKit project (SPA, no Tauri)"
```

---

## Task 2: Engine types and command parser

**Files:**
- Create: `src/lib/engine/releases.ts`, `src/lib/engine/parser.ts`
- Test: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `RevisionStatus`, `Revision`, `ReleaseStatus`, `ReleaseState`, `HelmState`, `HelmVerb`, `ParsedCommand`, `CommandResult` (consumed by every later task); `parseCommand(input: string): ParsedCommand | null`.

- [ ] **Step 1: Create `src/lib/engine/releases.ts`**

```ts
export type RevisionStatus = 'deployed' | 'superseded'
export type ReleaseStatus = 'deployed' | 'uninstalled'

export interface Revision {
  number: number
  chart: string
  values: Record<string, string>
  status: RevisionStatus
}

export interface ReleaseState {
  name: string
  status: ReleaseStatus
  revisions: Revision[]
}

export interface HelmState {
  releases: Record<string, ReleaseState>
  availableCharts: Record<string, string[]>
}

export type HelmVerb = 'install' | 'upgrade' | 'rollback' | 'uninstall' | 'list' | 'history'

export interface ParsedCommand {
  verb: HelmVerb
  name?: string
  chart?: string
  revision?: number
}

export interface CommandResult {
  state: HelmState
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

  it('rejects non-helm commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('iac plan')).toBeNull()
  })

  it('rejects unknown helm verbs', () => {
    expect(parseCommand('helm init')).toBeNull()
    expect(parseCommand('helm repo')).toBeNull()
  })

  it('parses helm install with a release name and a chart', () => {
    expect(parseCommand('helm install web nginx')).toEqual({ verb: 'install', name: 'web', chart: 'nginx' })
  })

  it('parses helm install with a missing chart, leaving it undefined', () => {
    expect(parseCommand('helm install web')).toEqual({ verb: 'install', name: 'web', chart: undefined })
  })

  it('parses helm upgrade with a release name and a chart', () => {
    expect(parseCommand('helm upgrade web nginx')).toEqual({ verb: 'upgrade', name: 'web', chart: 'nginx' })
  })

  it('parses helm rollback with a release name and a revision number', () => {
    expect(parseCommand('helm rollback web 1')).toEqual({ verb: 'rollback', name: 'web', revision: 1 })
  })

  it('parses helm rollback with a non-numeric revision as undefined', () => {
    expect(parseCommand('helm rollback web abc')).toEqual({ verb: 'rollback', name: 'web', revision: undefined })
  })

  it('parses helm uninstall with a release name', () => {
    expect(parseCommand('helm uninstall web')).toEqual({ verb: 'uninstall', name: 'web' })
  })

  it('parses helm list with no arguments', () => {
    expect(parseCommand('helm list')).toEqual({ verb: 'list' })
  })

  it('parses helm history with a release name', () => {
    expect(parseCommand('helm history web')).toEqual({ verb: 'history', name: 'web' })
  })

  it('handles quoted release names', () => {
    expect(parseCommand('helm history "web prod"')).toEqual({ verb: 'history', name: 'web prod' })
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `./parser` module does not exist yet.

- [ ] **Step 4: Create `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand, HelmVerb } from './releases'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'install', 'upgrade', 'rollback', 'uninstall', 'list', 'history',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'helm') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(2)

  switch (verb as HelmVerb) {
    case 'install':
      return { verb: 'install', name: rest[0], chart: rest[1] }
    case 'upgrade':
      return { verb: 'upgrade', name: rest[0], chart: rest[1] }
    case 'rollback': {
      const parsed = rest[1] !== undefined ? Number(rest[1]) : NaN
      return { verb: 'rollback', name: rest[0], revision: Number.isInteger(parsed) ? parsed : undefined }
    }
    case 'uninstall':
      return { verb: 'uninstall', name: rest[0] }
    case 'list':
      return { verb: 'list' }
    case 'history':
      return { verb: 'history', name: rest[0] }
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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all `parseCommand` tests green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/lib/engine/releases.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add engine types and command parser"
```

---

## Task 3: Simulator (release/revision lifecycle logic)

**Files:**
- Create: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `HelmState`, `ReleaseState`, `Revision`, `ParsedCommand`, `CommandResult` from `./releases` (Task 2); `parseCommand` from `./parser` (Task 2, tests only).
- Produces: `createHelmState(): HelmState`, `applyCommand(state: HelmState, cmd: ParsedCommand): CommandResult`.

- [ ] **Step 1: Write the failing tests for the simulator**

Create `src/lib/engine/simulator.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createHelmState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { HelmState, ReleaseState } from './releases'

function release(overrides: Partial<ReleaseState> = {}): ReleaseState {
  return {
    name: 'web',
    status: 'deployed',
    revisions: [{ number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }],
    ...overrides,
  }
}

function stateWith(
  releases: Record<string, ReleaseState>,
  availableCharts: Record<string, string[]> = { nginx: ['1.0.0'] },
): HelmState {
  return { releases, availableCharts }
}

describe('applyCommand', () => {
  describe('install', () => {
    it('creates a new release at revision 1', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      const created = result.state.releases['web']
      expect(result.error).toBeUndefined()
      expect(created.status).toBe('deployed')
      expect(created.revisions).toEqual([{ number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }])
    })

    it('resolves to the latest available chart version', () => {
      const state = stateWith({}, { nginx: ['1.0.0', '1.2.0'] })
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.state.releases['web'].revisions[0].chart).toBe('nginx-1.2.0')
    })

    it('errors when the release is already deployed', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.error).toBe(true)
    })

    it('allows reinstalling a release that was uninstalled, resetting its revisions', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.error).toBeUndefined()
      expect(result.state.releases['web'].status).toBe('deployed')
      expect(result.state.releases['web'].revisions).toHaveLength(1)
    })

    it('errors when the chart is not in the catalog', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web redis')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({})
      applyCommand(state, parseCommand('helm install web nginx')!)
      expect(state.releases['web']).toBeUndefined()
    })
  })

  describe('upgrade', () => {
    it('adds a new revision and marks the previous one superseded', () => {
      const state = stateWith({ web: release() }, { nginx: ['1.0.0', '1.2.0'] })
      const result = applyCommand(state, parseCommand('helm upgrade web nginx')!)
      const updated = result.state.releases['web']
      expect(updated.revisions).toHaveLength(2)
      expect(updated.revisions[0].status).toBe('superseded')
      expect(updated.revisions[1]).toEqual({ number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' })
    })

    it('errors when the release is not installed', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm upgrade web nginx')!)
      expect(result.error).toBe(true)
    })

    it('errors when the release is uninstalled', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm upgrade web nginx')!)
      expect(result.error).toBe(true)
    })

    it('errors when the chart is not in the catalog', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm upgrade web redis')!)
      expect(result.error).toBe(true)
    })
  })

  describe('rollback', () => {
    it('creates a new revision copying the target revision chart and values', () => {
      const state = stateWith({
        web: release({
          revisions: [
            { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'superseded' },
            { number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' },
          ],
        }),
      })
      const result = applyCommand(state, parseCommand('helm rollback web 1')!)
      const updated = result.state.releases['web']
      expect(updated.revisions).toHaveLength(3)
      expect(updated.revisions[1].status).toBe('superseded')
      expect(updated.revisions[2]).toEqual({ number: 3, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'deployed' })
    })

    it('errors when the release is not installed', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm rollback web 1')!)
      expect(result.error).toBe(true)
    })

    it('errors when the target revision does not exist', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm rollback web 9')!)
      expect(result.error).toBe(true)
    })
  })

  describe('uninstall', () => {
    it('marks a deployed release as uninstalled, keeping its revision history', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm uninstall web')!)
      const updated = result.state.releases['web']
      expect(updated.status).toBe('uninstalled')
      expect(updated.revisions).toEqual(release().revisions)
    })

    it('errors when the release does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm uninstall web')!)
      expect(result.error).toBe(true)
    })

    it('errors when the release is already uninstalled', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm uninstall web')!)
      expect(result.error).toBe(true)
    })
  })

  describe('list', () => {
    it('lists deployed releases with their current chart and revision', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm list')!)
      expect(result.output).toContain('web')
      expect(result.output).toContain('nginx-1.0.0')
      expect(result.output).toContain('1')
    })

    it('excludes uninstalled releases', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm list')!)
      expect(result.output).not.toContain('web')
    })

    it('reports when there are no deployed releases', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm list')!)
      expect(result.error).toBeUndefined()
    })
  })

  describe('history', () => {
    it('lists every revision with its status', () => {
      const state = stateWith({
        web: release({
          revisions: [
            { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'superseded' },
            { number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' },
          ],
        }),
      })
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.output).toContain('nginx-1.0.0')
      expect(result.output).toContain('superseded')
      expect(result.output).toContain('nginx-1.2.0')
      expect(result.output).toContain('deployed')
    })

    it('errors when the release does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.error).toBe(true)
    })

    it('still shows history for an uninstalled release', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('nginx-1.0.0')
    })
  })

  it('createHelmState returns an empty releases map and catalog', () => {
    expect(createHelmState()).toEqual({ releases: {}, availableCharts: {} })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `./simulator` module does not exist yet.

- [ ] **Step 3: Create `src/lib/engine/simulator.ts`**

```ts
import type { HelmState, ReleaseState, Revision, ParsedCommand, CommandResult } from './releases'

export function createHelmState(): HelmState {
  return { releases: {}, availableCharts: {} }
}

function currentRevision(release: ReleaseState): Revision {
  return release.revisions[release.revisions.length - 1]
}

function resolveChartRef(
  chartName: string | undefined,
  availableCharts: Record<string, string[]>,
): { ref: string; version: string } | undefined {
  if (!chartName) return undefined
  const versions = availableCharts[chartName]
  if (!versions || versions.length === 0) return undefined
  const version = versions[versions.length - 1]
  return { ref: `${chartName}-${version}`, version }
}

function supersedeCurrent(revisions: Revision[]): Revision[] {
  return revisions.map((r) => (r.status === 'deployed' ? { ...r, status: 'superseded' as const } : r))
}

function handleInstall(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.chart) {
    return { state, output: '"helm install" requires a release name and a chart.', error: true }
  }

  const existing = state.releases[cmd.name]
  if (existing && existing.status === 'deployed') {
    return { state, output: `Error: release "${cmd.name}" already exists.`, error: true }
  }

  const resolved = resolveChartRef(cmd.chart, state.availableCharts)
  if (!resolved) {
    return { state, output: `Error: chart not found: ${cmd.chart}`, error: true }
  }

  const release: ReleaseState = {
    name: cmd.name,
    status: 'deployed',
    revisions: [{ number: 1, chart: resolved.ref, values: { version: resolved.version }, status: 'deployed' }],
  }

  return {
    state: { ...state, releases: { ...state.releases, [cmd.name]: release } },
    output: `Release "${cmd.name}" installed (${resolved.ref}, revision 1).`,
  }
}

function handleUpgrade(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.chart) {
    return { state, output: '"helm upgrade" requires a release name and a chart.', error: true }
  }

  const existing = state.releases[cmd.name]
  if (!existing || existing.status !== 'deployed') {
    return { state, output: `Error: release "${cmd.name}" is not installed. Use install first.`, error: true }
  }

  const resolved = resolveChartRef(cmd.chart, state.availableCharts)
  if (!resolved) {
    return { state, output: `Error: chart not found: ${cmd.chart}`, error: true }
  }

  const nextNumber = currentRevision(existing).number + 1
  const revisions: Revision[] = [
    ...supersedeCurrent(existing.revisions),
    { number: nextNumber, chart: resolved.ref, values: { version: resolved.version }, status: 'deployed' },
  ]

  const release: ReleaseState = { ...existing, revisions }

  return {
    state: { ...state, releases: { ...state.releases, [cmd.name]: release } },
    output: `Release "${cmd.name}" upgraded to ${resolved.ref} (revision ${nextNumber}).`,
  }
}

function handleRollback(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || cmd.revision === undefined) {
    return { state, output: '"helm rollback" requires a release name and a revision number.', error: true }
  }

  const existing = state.releases[cmd.name]
  if (!existing || existing.status !== 'deployed') {
    return { state, output: `Error: release "${cmd.name}" is not installed.`, error: true }
  }

  const target = existing.revisions.find((r) => r.number === cmd.revision)
  if (!target) {
    return { state, output: `Error: revision ${cmd.revision} not found for "${cmd.name}".`, error: true }
  }

  const nextNumber = currentRevision(existing).number + 1
  const revisions: Revision[] = [
    ...supersedeCurrent(existing.revisions),
    { number: nextNumber, chart: target.chart, values: target.values, status: 'deployed' },
  ]

  const release: ReleaseState = { ...existing, revisions }

  return {
    state: { ...state, releases: { ...state.releases, [cmd.name]: release } },
    output: `Rolled back "${cmd.name}" to revision ${cmd.revision} (new revision ${nextNumber}).`,
  }
}

function handleUninstall(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"helm uninstall" requires a release name.', error: true }
  }

  const existing = state.releases[cmd.name]
  if (!existing || existing.status !== 'deployed') {
    return { state, output: `Error: release "${cmd.name}" is not installed.`, error: true }
  }

  const release: ReleaseState = { ...existing, status: 'uninstalled' }

  return {
    state: { ...state, releases: { ...state.releases, [cmd.name]: release } },
    output: `Release "${cmd.name}" uninstalled.`,
  }
}

function handleList(state: HelmState): CommandResult {
  const deployed = Object.values(state.releases).filter((r) => r.status === 'deployed')
  if (deployed.length === 0) return { state, output: 'No releases deployed.' }

  const lines = deployed.map((r) => {
    const current = currentRevision(r)
    return `${r.name.padEnd(20)}${current.chart.padEnd(20)}revision ${current.number}`
  })
  return { state, output: lines.join('\n') }
}

function handleHistory(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"helm history" requires a release name.', error: true }
  }

  const existing = state.releases[cmd.name]
  if (!existing) {
    return { state, output: `Error: release "${cmd.name}" not found.`, error: true }
  }

  const lines = existing.revisions.map((r) => `${String(r.number).padEnd(6)}${r.chart.padEnd(20)}${r.status}`)
  return { state, output: lines.join('\n') }
}

export function applyCommand(state: HelmState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'install': return handleInstall(state, cmd)
    case 'upgrade': return handleUpgrade(state, cmd)
    case 'rollback': return handleRollback(state, cmd)
    case 'uninstall': return handleUninstall(state, cmd)
    case 'list': return handleList(state)
    case 'history': return handleHistory(state, cmd)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all `applyCommand` tests green, plus Task 2's parser tests still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add release/revision lifecycle simulator (install/upgrade/rollback/uninstall/list/history)"
```

---

## Task 4: Objectives and level registry

**Files:**
- Create: `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `HelmState`, `ParsedCommand`, `HelmVerb`, `ReleaseStatus` from `../engine/releases` (Task 2).
- Produces: `ObjectiveCheck`, `Objective`, `Level` types; `checkObjective`, `checkAllObjectives`, `registerLevel`, `loadLevel`, `getAllLevels` — consumed by Task 5 and Task 6.

- [ ] **Step 1: Create `src/lib/game/objectives.ts`**

```ts
import type { HelmState, HelmVerb, ReleaseStatus } from '../engine/releases'

export type ObjectiveCheck =
  | { type: 'releaseStatus'; name: string; status: ReleaseStatus }
  | { type: 'releaseRevision'; name: string; revision: number }
  | { type: 'commandRan'; verb: HelmVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: HelmState
  objectives: Objective[]
  hints: string[]
}
```

- [ ] **Step 2: Write the failing tests for `levelManager`**

Create `src/lib/game/levelManager.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { HelmState, ParsedCommand, ReleaseState } from '../engine/releases'
import type { Level } from './objectives'

function release(overrides: Partial<ReleaseState> = {}): ReleaseState {
  return {
    name: 'web',
    status: 'deployed',
    revisions: [{ number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }],
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('releaseStatus matches a release in the expected status', () => {
    const state: HelmState = { releases: { web: release({ status: 'deployed' }) }, availableCharts: {} }
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'uninstalled' }, state, [])).toBe(false)
  })

  it('releaseStatus is false when the release does not exist', () => {
    const state: HelmState = { releases: {}, availableCharts: {} }
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed' }, state, [])).toBe(false)
  })

  it('releaseRevision matches the current revision number of a deployed release', () => {
    const state: HelmState = {
      releases: {
        web: release({
          revisions: [
            { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'superseded' },
            { number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' },
          ],
        }),
      },
      availableCharts: {},
    }
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 2 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 1 }, state, [])).toBe(false)
  })

  it('releaseRevision is false when the release is uninstalled or missing', () => {
    const uninstalled: HelmState = { releases: { web: release({ status: 'uninstalled' }) }, availableCharts: {} }
    const missing: HelmState = { releases: {}, availableCharts: {} }
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 1 }, uninstalled, [])).toBe(false)
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 1 }, missing, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'uninstall', name: 'web' }]
    expect(checkObjective({ type: 'commandRan', verb: 'uninstall' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'uninstall', name: 'web' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'uninstall', name: 'cache' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'install' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '',
      initialState: { releases: {}, availableCharts: {} },
      objectives: [
        { description: 'a', check: { type: 'releaseStatus', name: 'web', status: 'deployed' } },
        { description: 'b', check: { type: 'releaseStatus', name: 'web', status: 'uninstalled' } },
      ],
      hints: [],
    }
    const state: HelmState = { releases: { web: release({ status: 'deployed' }) }, availableCharts: {} }
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', initialState: { releases: {}, availableCharts: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', initialState: { releases: {}, availableCharts: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `./levelManager` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelManager.ts`**

```ts
import type { HelmState, ParsedCommand } from '../engine/releases'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: HelmState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'releaseStatus': {
      const release = state.releases[check.name]
      return release?.status === check.status
    }
    case 'releaseRevision': {
      const release = state.releases[check.name]
      if (!release || release.status !== 'deployed') return false
      const current = release.revisions[release.revisions.length - 1]
      return current.number === check.revision
    }
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: HelmState,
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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all `levelManager` tests green, plus every earlier test still passing.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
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
import type { HelmState, ParsedCommand } from '../lib/engine/releases'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['helm install web nginx'],
  'basics-02': ['helm upgrade web nginx'],
  'basics-03': ['helm rollback web 1'],
  'basics-04': ['helm uninstall web'],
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
      let state: HelmState = level.initialState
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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `./index` module does not exist yet.

- [ ] **Step 3: Create `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Tu primer release",
  "description": "Todavía no instalaste nada. Instalá el chart disponible.",
  "initialState": {
    "releases": {},
    "availableCharts": { "nginx": ["1.0.0"] }
  },
  "objectives": [
    { "description": "Instalá nginx como el release 'web'", "check": { "type": "releaseStatus", "name": "web", "status": "deployed" } },
    { "description": "Debe quedar en la revisión 1", "check": { "type": "releaseRevision", "name": "web", "revision": 1 } }
  ],
  "hints": ["Probá helm install web nginx"]
}
```

- [ ] **Step 4: Create `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Actualizar un release",
  "description": "Salió una nueva versión de nginx. Actualizá el release 'web'.",
  "initialState": {
    "releases": {
      "web": {
        "name": "web",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "nginx-1.0.0", "values": { "version": "1.0.0" }, "status": "deployed" }
        ]
      }
    },
    "availableCharts": { "nginx": ["1.0.0", "1.2.0"] }
  },
  "objectives": [
    { "description": "Actualizá 'web' a la nueva versión", "check": { "type": "releaseRevision", "name": "web", "revision": 2 } }
  ],
  "hints": ["Probá helm upgrade web nginx"]
}
```

- [ ] **Step 5: Create `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Volver atrás",
  "description": "La última actualización de 'web' rompió todo. Volvé a la revisión anterior.",
  "initialState": {
    "releases": {
      "web": {
        "name": "web",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "nginx-1.0.0", "values": { "version": "1.0.0" }, "status": "superseded" },
          { "number": 2, "chart": "nginx-1.2.0", "values": { "version": "1.2.0" }, "status": "deployed" }
        ]
      }
    },
    "availableCharts": { "nginx": ["1.0.0", "1.2.0"] }
  },
  "objectives": [
    { "description": "Volvé 'web' a la configuración de la revisión 1", "check": { "type": "releaseRevision", "name": "web", "revision": 3 } }
  ],
  "hints": ["Probá helm rollback web 1"]
}
```

- [ ] **Step 6: Create `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Desinstalar un release",
  "description": "El release 'web' ya no hace falta.",
  "initialState": {
    "releases": {
      "web": {
        "name": "web",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "nginx-1.0.0", "values": { "version": "1.0.0" }, "status": "deployed" }
        ]
      }
    },
    "availableCharts": { "nginx": ["1.0.0"] }
  },
  "objectives": [
    { "description": "Desinstalá 'web'", "check": { "type": "releaseStatus", "name": "web", "status": "uninstalled" } }
  ],
  "hints": ["helm uninstall web"]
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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — `4 levels registered`, one passing test per level id, plus every earlier test still green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/levels
git commit -m "feat: add 4 basics levels with solution-verification tests"
```

---

## Task 6: Stores (game state)

**Files:**
- Create: `src/lib/stores/helm.ts`, `src/lib/stores/game.ts`
- Test: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `HelmState`, `CommandResult`, `ParsedCommand` from `../engine/releases` (Task 2); `parseCommand` from `../engine/parser` (Task 2); `applyCommand`, `createHelmState` from `../engine/simulator` (Task 3); `checkAllObjectives` from `../game/levelManager` (Task 4); `Level` from `../game/objectives` (Task 4).
- Produces: `helmState`, `gameState`, `isLevelComplete`, `startLevel`, `executeCommand`, `setScreen` — consumed by Task 7 and Task 8.

Same store-testing convention as `oh-my-iac`: the orchestration layer (`game.ts`) gets its own test file since a whole-branch review of `oh-my-pipeline` flagged this exact layer as an under-tested seam in the first game that skipped it.

- [ ] **Step 1: Create `src/lib/stores/helm.ts`**

```ts
import { writable } from 'svelte/store'
import type { HelmState } from '../engine/releases'
import { createHelmState } from '../engine/simulator'

export const helmState = writable<HelmState>(createHelmState())

export function resetHelmState(initial?: HelmState): void {
  helmState.set(initial ?? createHelmState())
}
```

- [ ] **Step 2: Create `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/releases'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { helmState, resetHelmState } from './helm'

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
  resetHelmState(level.initialState)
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
    return { state: get(helmState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(helmState)
  const result = applyCommand(state, cmd)
  helmState.set(result.state)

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
import { helmState } from './helm'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      releases: {},
      availableCharts: { nginx: ['1.0.0'] },
    },
    objectives: [{ description: 'succeed', check: { type: 'releaseStatus', name: 'web', status: 'deployed' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets helm state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('helm install web nginx')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        releases: {
          cache: {
            name: 'cache',
            status: 'deployed',
            revisions: [{ number: 1, chart: 'redis-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }],
          },
        },
        availableCharts: { redis: ['1.0.0'] },
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(helmState).releases['cache'].status).toBe('deployed')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('helm install web nginx')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('helm uninstall nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('helm list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('list')
  })

  it('handles the clear builtin without touching helm state', () => {
    const before = get(helmState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(helmState)).toEqual(before)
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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/lib/stores
git commit -m "feat: add helm and game state stores, with orchestration tests"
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

    term.writeln('\x1b[1;36moh-my-helm\x1b[0m — Aprendé Helm de forma interactiva')
    term.writeln('Escribí \x1b[1mhelm\x1b[0m para instalar, actualizar y hacer rollback de releases.')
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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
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

No dedicated test file (leaf UI screens, same convention as sibling projects). No dashboard in this game — the terminal (`helm list`/`history`) is the only way to inspect state, per the spec's decision to skip a visual dashboard for this MVP.

- [ ] **Step 1: Create `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'

  const levels = getAllLevels()
</script>

<div class="select-screen">
  <h1>oh-my-helm</h1>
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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — same tests as Task 6 (this task adds no `.test.ts` files).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/screens src/routes
git commit -m "feat: add level select and game screens, wire up routing"
```

---

## Task 9: Full verification and README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager (Task 4), level content (Task 5), stores (Task 6).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-helm/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-helm" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Create `README.md`**

```markdown
# oh-my-helm

Quinto juego del ecosistema oh-my-devops — aprendé Helm / empaquetado jugando, con un CLI simulado tipo `helm`.

## MVP actual

- Motor de comandos: `helm install`, `upgrade`, `rollback`, `uninstall`, `list`, `history`.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: primera instalación, upgrade, rollback, uninstall.
- Solo terminal (xterm.js) — sin dashboard visual, sin gestión de repositorios, sin editor de values todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-helm-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add README.md
git commit -m "docs: add README for oh-my-helm MVP"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git log --oneline
git status
```

Expected: 11 commits total (spec, plan, and Tasks 1-9's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- `repo add` as a playable command — the chart catalog is fixed per level.
- Rendering templates (`helm template`) — `values` are shown as flat data, no YAML rendering.
- Live `values` editing — fixed per revision, defined in the level.
- Tauri, tutorial overlay, achievements, sandbox mode, save/load, level unlock progression.
- Visual dashboard — the terminal (`helm list`/`history`) is the only inspection surface.
- Time-based/async execution — everything resolves synchronously in one command.
- Updating `gameUrl`/`gameStatus` for the `helm` node in the `oh-my-devops` hub.
