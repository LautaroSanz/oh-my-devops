# oh-my-cloud MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 2-8 modify a shared set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Build a playable walking-skeleton of oh-my-cloud: parse 6 `cloud` CLI commands, simulate a compute-instance / storage-bucket / IAM-grant / autoscale-config lifecycle against immutable state, and let a player clear 4 basic levels through a terminal.

**Architecture:** SvelteKit 2 + Svelte 5 SPA (no server, no Tauri) — same pure-reducer engine pattern as `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`. No single real unified cloud CLI exists (`aws`/`gcloud`/`az` all differ), so — same design move as inventing the game-specific `iac`/`helm` grammars — this MVP invents its own `cloud` CLI. Terminal-only interaction model — no new dashboard component, no billing simulation, no multi-region topology.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest, `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static` (SPA fallback mode), `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-cloud-mvp-design.md`

## Global Constraints

- No Tauri. Web-only SPA via `adapter-static` with `fallback: 'index.html'`.
- Command grammar is exactly 6 verbs across 4 resource nouns: `instance create`, `instance stop`, `instance list`, `storage create`, `iam grant`, `autoscale set`. No `instance delete`/`terminate` in this MVP — once an instance name is used it can never be freed up. No real unified cloud CLI is being mirrored — this is an invented `cloud` CLI, same move as `oh-my-iac`/`oh-my-helm` inventing their own grammars.
- Execution is fully synchronous and deterministic — no timers, no `Math.random`.
- No persistence, no `unlocks`/progression graph. All 4 levels are always selectable.
- No tutorial overlay, no achievements, no sandbox mode, no visual dashboard (terminal only).
- `CloudState` updates are always immutable.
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
  "name": "oh-my-cloud",
  "version": "0.1.0",
  "description": "Aprendé Cloud básico jugando — sexto juego del ecosistema oh-my-devops",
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
    <title>oh-my-cloud</title>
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
<h1>oh-my-cloud</h1>
```

- [ ] **Step 12: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm install
```

- [ ] **Step 13: Verify the scaffold builds**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm build
```

Expected: build succeeds, `build/index.html` created.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add package.json svelte.config.js vite.config.js tsconfig.json vitest.config.ts .gitignore src pnpm-lock.yaml
git commit -m "chore: scaffold SvelteKit project (SPA, no Tauri)"
```

---

## Task 2: Engine types and command parser

**Files:**
- Create: `src/lib/engine/cloud.ts`, `src/lib/engine/parser.ts`
- Test: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `InstanceStatus`, `InstanceState`, `BucketState`, `IamGrant`, `AutoscaleConfig`, `CloudState`, `CloudVerb`, `ParsedCommand`, `CommandResult` (consumed by every later task); `parseCommand(input: string): ParsedCommand | null`.

- [ ] **Step 1: Create `src/lib/engine/cloud.ts`**

```ts
export type InstanceStatus = 'running' | 'stopped'

export interface InstanceState {
  name: string
  zone: string
  size: string
  status: InstanceStatus
}

export interface BucketState {
  name: string
  region: string
}

export interface IamGrant {
  principal: string
  role: string
}

export interface AutoscaleConfig {
  min: number
  max: number
}

export interface CloudState {
  instances: Record<string, InstanceState>
  buckets: Record<string, BucketState>
  iamGrants: IamGrant[]
  autoscale: AutoscaleConfig | null
}

export type CloudVerb =
  | 'instance-create'
  | 'instance-stop'
  | 'instance-list'
  | 'storage-create'
  | 'iam-grant'
  | 'autoscale-set'

export interface ParsedCommand {
  verb: CloudVerb
  name?: string
  zone?: string
  region?: string
  principal?: string
  role?: string
  min?: number
  max?: number
}

export interface CommandResult {
  state: CloudState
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

  it('rejects non-cloud commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('helm install web nginx')).toBeNull()
  })

  it('rejects unknown resource nouns', () => {
    expect(parseCommand('cloud network create web')).toBeNull()
    expect(parseCommand('cloud database create web')).toBeNull()
  })

  it('rejects unknown actions for a known noun', () => {
    expect(parseCommand('cloud instance describe web')).toBeNull()
    expect(parseCommand('cloud instance delete web')).toBeNull()
  })

  it('rejects input with too few tokens', () => {
    expect(parseCommand('cloud')).toBeNull()
    expect(parseCommand('cloud instance')).toBeNull()
  })

  it('parses "cloud instance create" with a name and a zone', () => {
    expect(parseCommand('cloud instance create web us-east1')).toEqual({ verb: 'instance-create', name: 'web', zone: 'us-east1' })
  })

  it('parses "cloud instance create" with a missing zone, leaving it undefined', () => {
    expect(parseCommand('cloud instance create web')).toEqual({ verb: 'instance-create', name: 'web', zone: undefined })
  })

  it('parses "cloud instance stop" with a name', () => {
    expect(parseCommand('cloud instance stop web')).toEqual({ verb: 'instance-stop', name: 'web' })
  })

  it('parses "cloud instance list" with no arguments', () => {
    expect(parseCommand('cloud instance list')).toEqual({ verb: 'instance-list' })
  })

  it('parses "cloud storage create" with a name and a region', () => {
    expect(parseCommand('cloud storage create data us-east1')).toEqual({ verb: 'storage-create', name: 'data', region: 'us-east1' })
  })

  it('parses "cloud iam grant" with a principal and a role', () => {
    expect(parseCommand('cloud iam grant maria viewer')).toEqual({ verb: 'iam-grant', principal: 'maria', role: 'viewer' })
  })

  it('parses "cloud autoscale set" with a min and a max', () => {
    expect(parseCommand('cloud autoscale set 2 5')).toEqual({ verb: 'autoscale-set', min: 2, max: 5 })
  })

  it('parses "cloud autoscale set" with a non-numeric max as undefined', () => {
    expect(parseCommand('cloud autoscale set 2 abc')).toEqual({ verb: 'autoscale-set', min: 2, max: undefined })
  })

  it('handles quoted instance names', () => {
    expect(parseCommand('cloud instance stop "web prod"')).toEqual({ verb: 'instance-stop', name: 'web prod' })
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: FAIL — `./parser` module does not exist yet.

- [ ] **Step 4: Create `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand, CloudVerb } from './cloud'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'instance-create', 'instance-stop', 'instance-list',
  'storage-create', 'iam-grant', 'autoscale-set',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'cloud') return null
  if (tokens.length < 3) return null

  const verb = `${tokens[1]}-${tokens[2]}`
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(3)

  switch (verb as CloudVerb) {
    case 'instance-create':
      return { verb: 'instance-create', name: rest[0], zone: rest[1] }
    case 'instance-stop':
      return { verb: 'instance-stop', name: rest[0] }
    case 'instance-list':
      return { verb: 'instance-list' }
    case 'storage-create':
      return { verb: 'storage-create', name: rest[0], region: rest[1] }
    case 'iam-grant':
      return { verb: 'iam-grant', principal: rest[0], role: rest[1] }
    case 'autoscale-set':
      return { verb: 'autoscale-set', min: parseIntOrUndefined(rest[0]), max: parseIntOrUndefined(rest[1]) }
  }
}

function parseIntOrUndefined(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  const parsed = Number(value)
  return Number.isInteger(parsed) ? parsed : undefined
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
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: PASS — all `parseCommand` tests green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/engine/cloud.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add engine types and command parser"
```

---

## Task 3: Simulator (instance/storage/IAM/autoscale lifecycle logic)

**Files:**
- Create: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `CloudState`, `InstanceState`, `IamGrant`, `ParsedCommand`, `CommandResult` from `./cloud` (Task 2); `parseCommand` from `./parser` (Task 2, tests only).
- Produces: `createCloudState(): CloudState`, `applyCommand(state: CloudState, cmd: ParsedCommand): CommandResult`.

- [ ] **Step 1: Write the failing tests for the simulator**

Create `src/lib/engine/simulator.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createCloudState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { CloudState, InstanceState } from './cloud'

function instance(overrides: Partial<InstanceState> = {}): InstanceState {
  return { name: 'web', zone: 'us-east1', size: 'small', status: 'running', ...overrides }
}

function stateWith(overrides: Partial<CloudState> = {}): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null, ...overrides }
}

describe('applyCommand', () => {
  describe('instance create', () => {
    it('creates a new running instance with the default size', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance create web us-east1')!)
      expect(result.error).toBeUndefined()
      expect(result.state.instances['web']).toEqual({ name: 'web', zone: 'us-east1', size: 'small', status: 'running' })
    })

    it('errors when the name or zone is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance create web')!)
      expect(result.error).toBe(true)
    })

    it('errors when an instance with that name already exists', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance create web us-west1')!)
      expect(result.error).toBe(true)
    })

    it('errors when an instance with that name already exists, even if stopped', () => {
      const state = stateWith({ instances: { web: instance({ status: 'stopped' }) } })
      const result = applyCommand(state, parseCommand('cloud instance create web us-west1')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud instance create web us-east1')!)
      expect(state.instances['web']).toBeUndefined()
    })
  })

  describe('instance stop', () => {
    it('marks a running instance as stopped', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance stop web')!)
      expect(result.error).toBeUndefined()
      expect(result.state.instances['web'].status).toBe('stopped')
    })

    it('errors when the name is missing', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance stop')!)
      expect(result.error).toBe(true)
    })

    it('errors when the instance does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance stop web')!)
      expect(result.error).toBe(true)
    })

    it('errors when the instance is already stopped', () => {
      const state = stateWith({ instances: { web: instance({ status: 'stopped' }) } })
      const result = applyCommand(state, parseCommand('cloud instance stop web')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ instances: { web: instance() } })
      applyCommand(state, parseCommand('cloud instance stop web')!)
      expect(state.instances['web'].status).toBe('running')
    })
  })

  describe('instance list', () => {
    it('lists every instance with its zone, size and status', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance list')!)
      expect(result.output).toContain('web')
      expect(result.output).toContain('us-east1')
      expect(result.output).toContain('small')
      expect(result.output).toContain('running')
    })

    it('reports when there are no instances', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance list')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('No instances created.')
    })
  })

  describe('storage create', () => {
    it('creates a new bucket', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud storage create data us-east1')!)
      expect(result.error).toBeUndefined()
      expect(result.state.buckets['data']).toEqual({ name: 'data', region: 'us-east1' })
    })

    it('errors when the name or region is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud storage create data')!)
      expect(result.error).toBe(true)
    })

    it('errors when a bucket with that name already exists', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage create data us-west1')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud storage create data us-east1')!)
      expect(state.buckets['data']).toBeUndefined()
    })
  })

  describe('iam grant', () => {
    it('adds a new grant', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam grant maria viewer')!)
      expect(result.error).toBeUndefined()
      expect(result.state.iamGrants).toEqual([{ principal: 'maria', role: 'viewer' }])
    })

    it('errors when the principal or role is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam grant maria')!)
      expect(result.error).toBe(true)
    })

    it('allows granting a different role to the same principal', () => {
      const state = stateWith({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
      const result = applyCommand(state, parseCommand('cloud iam grant maria editor')!)
      expect(result.error).toBeUndefined()
      expect(result.state.iamGrants).toEqual([
        { principal: 'maria', role: 'viewer' },
        { principal: 'maria', role: 'editor' },
      ])
    })

    it('errors when that exact grant already exists', () => {
      const state = stateWith({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
      const result = applyCommand(state, parseCommand('cloud iam grant maria viewer')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud iam grant maria viewer')!)
      expect(state.iamGrants).toEqual([])
    })
  })

  describe('autoscale set', () => {
    it('sets the autoscale config', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud autoscale set 2 5')!)
      expect(result.error).toBeUndefined()
      expect(result.state.autoscale).toEqual({ min: 2, max: 5 })
    })

    it('overwrites a previous autoscale config', () => {
      const state = stateWith({ autoscale: { min: 1, max: 3 } })
      const result = applyCommand(state, parseCommand('cloud autoscale set 2 5')!)
      expect(result.error).toBeUndefined()
      expect(result.state.autoscale).toEqual({ min: 2, max: 5 })
    })

    it('errors when min or max is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud autoscale set 2')!)
      expect(result.error).toBe(true)
    })

    it('errors when min is greater than max', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud autoscale set 5 2')!)
      expect(result.error).toBe(true)
    })

    it('errors when min or max is negative', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud autoscale set -1 5')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud autoscale set 2 5')!)
      expect(state.autoscale).toBeNull()
    })
  })

  it('createCloudState returns an empty state', () => {
    expect(createCloudState()).toEqual({ instances: {}, buckets: {}, iamGrants: [], autoscale: null })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: FAIL — `./simulator` module does not exist yet.

- [ ] **Step 3: Create `src/lib/engine/simulator.ts`**

```ts
import type { CloudState, InstanceState, IamGrant, ParsedCommand, CommandResult } from './cloud'

const DEFAULT_INSTANCE_SIZE = 'small'

export function createCloudState(): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null }
}

function handleInstanceCreate(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.zone) {
    return { state, output: '"cloud instance create" requires a name and a zone.', error: true }
  }

  if (state.instances[cmd.name]) {
    return { state, output: `Error: instance "${cmd.name}" already exists.`, error: true }
  }

  const instance: InstanceState = {
    name: cmd.name,
    zone: cmd.zone,
    size: DEFAULT_INSTANCE_SIZE,
    status: 'running',
  }

  return {
    state: { ...state, instances: { ...state.instances, [cmd.name]: instance } },
    output: `Instance "${cmd.name}" created in ${cmd.zone} (${DEFAULT_INSTANCE_SIZE}, running).`,
  }
}

function handleInstanceStop(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"cloud instance stop" requires a name.', error: true }
  }

  const existing = state.instances[cmd.name]
  if (!existing) {
    return { state, output: `Error: instance "${cmd.name}" not found.`, error: true }
  }
  if (existing.status === 'stopped') {
    return { state, output: `Error: instance "${cmd.name}" is already stopped.`, error: true }
  }

  const instance: InstanceState = { ...existing, status: 'stopped' }

  return {
    state: { ...state, instances: { ...state.instances, [cmd.name]: instance } },
    output: `Instance "${cmd.name}" stopped.`,
  }
}

function handleInstanceList(state: CloudState): CommandResult {
  const instances = Object.values(state.instances)
  if (instances.length === 0) return { state, output: 'No instances created.' }

  const lines = instances.map(
    (i) => `${i.name.padEnd(20)}${i.zone.padEnd(14)}${i.size.padEnd(8)}${i.status}`,
  )
  return { state, output: lines.join('\n') }
}

function handleStorageCreate(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.region) {
    return { state, output: '"cloud storage create" requires a name and a region.', error: true }
  }

  if (state.buckets[cmd.name]) {
    return { state, output: `Error: bucket "${cmd.name}" already exists.`, error: true }
  }

  return {
    state: { ...state, buckets: { ...state.buckets, [cmd.name]: { name: cmd.name, region: cmd.region } } },
    output: `Bucket "${cmd.name}" created in ${cmd.region}.`,
  }
}

function handleIamGrant(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.principal || !cmd.role) {
    return { state, output: '"cloud iam grant" requires a principal and a role.', error: true }
  }

  const alreadyGranted = state.iamGrants.some((g) => g.principal === cmd.principal && g.role === cmd.role)
  if (alreadyGranted) {
    return { state, output: `Error: "${cmd.principal}" already has role "${cmd.role}".`, error: true }
  }

  const grant: IamGrant = { principal: cmd.principal, role: cmd.role }

  return {
    state: { ...state, iamGrants: [...state.iamGrants, grant] },
    output: `Granted "${cmd.role}" to "${cmd.principal}".`,
  }
}

function handleAutoscaleSet(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (cmd.min === undefined || cmd.max === undefined) {
    return { state, output: '"cloud autoscale set" requires a min and a max.', error: true }
  }
  if (cmd.min < 0 || cmd.max < 0) {
    return { state, output: 'Error: min and max must not be negative.', error: true }
  }
  if (cmd.min > cmd.max) {
    return { state, output: `Error: min (${cmd.min}) cannot be greater than max (${cmd.max}).`, error: true }
  }

  return {
    state: { ...state, autoscale: { min: cmd.min, max: cmd.max } },
    output: `Autoscale set to min=${cmd.min}, max=${cmd.max}.`,
  }
}

export function applyCommand(state: CloudState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'instance-create': return handleInstanceCreate(state, cmd)
    case 'instance-stop': return handleInstanceStop(state, cmd)
    case 'instance-list': return handleInstanceList(state)
    case 'storage-create': return handleStorageCreate(state, cmd)
    case 'iam-grant': return handleIamGrant(state, cmd)
    case 'autoscale-set': return handleAutoscaleSet(state, cmd)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: PASS — all `applyCommand` tests green, plus Task 2's parser tests still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add instance/storage/IAM/autoscale simulator"
```

---

## Task 4: Objectives and level registry

**Files:**
- Create: `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `CloudState`, `ParsedCommand`, `CloudVerb`, `InstanceStatus` from `../engine/cloud` (Task 2).
- Produces: `ObjectiveCheck`, `Objective`, `Level` types; `checkObjective`, `checkAllObjectives`, `registerLevel`, `loadLevel`, `getAllLevels` — consumed by Task 5 and Task 6.

- [ ] **Step 1: Create `src/lib/game/objectives.ts`**

```ts
import type { CloudState, CloudVerb, InstanceStatus } from '../engine/cloud'

export type ObjectiveCheck =
  | { type: 'instanceStatus'; name: string; status: InstanceStatus }
  | { type: 'iamGrantExists'; principal: string; role: string }
  | { type: 'autoscaleConfig'; min: number; max: number }
  | { type: 'commandRan'; verb: CloudVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: CloudState
  objectives: Objective[]
  hints: string[]
}
```

- [ ] **Step 2: Write the failing tests for `levelManager`**

Create `src/lib/game/levelManager.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { CloudState, ParsedCommand, InstanceState } from '../engine/cloud'
import type { Level } from './objectives'

function instance(overrides: Partial<InstanceState> = {}): InstanceState {
  return { name: 'web', zone: 'us-east1', size: 'small', status: 'running', ...overrides }
}

function emptyState(overrides: Partial<CloudState> = {}): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null, ...overrides }
}

describe('checkObjective', () => {
  it('instanceStatus matches an instance in the expected status', () => {
    const state = emptyState({ instances: { web: instance({ status: 'running' }) } })
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'running' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'stopped' }, state, [])).toBe(false)
  })

  it('instanceStatus is false when the instance does not exist', () => {
    const state = emptyState()
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'running' }, state, [])).toBe(false)
  })

  it('iamGrantExists matches an existing principal/role pair', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
    expect(checkObjective({ type: 'iamGrantExists', principal: 'maria', role: 'viewer' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'iamGrantExists', principal: 'maria', role: 'editor' }, state, [])).toBe(false)
    expect(checkObjective({ type: 'iamGrantExists', principal: 'ana', role: 'viewer' }, state, [])).toBe(false)
  })

  it('autoscaleConfig matches only when both min and max equal the target', () => {
    const state = emptyState({ autoscale: { min: 2, max: 5 } })
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 5 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'autoscaleConfig', min: 1, max: 5 }, state, [])).toBe(false)
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 6 }, state, [])).toBe(false)
  })

  it('autoscaleConfig is false when autoscale has not been set', () => {
    const state = emptyState()
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 5 }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'instance-stop', name: 'web' }]
    const state = emptyState()
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop', name: 'web' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop', name: 'cache' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-create' }, state, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '',
      initialState: emptyState(),
      objectives: [
        { description: 'a', check: { type: 'instanceStatus', name: 'web', status: 'running' } },
        { description: 'b', check: { type: 'instanceStatus', name: 'web', status: 'stopped' } },
      ],
      hints: [],
    }
    const state = emptyState({ instances: { web: instance({ status: 'running' }) } })
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', initialState: emptyState(), objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', initialState: emptyState(), objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: FAIL — `./levelManager` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelManager.ts`**

```ts
import type { CloudState, ParsedCommand } from '../engine/cloud'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: CloudState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'instanceStatus': {
      const instance = state.instances[check.name]
      return instance?.status === check.status
    }
    case 'iamGrantExists':
      return state.iamGrants.some((g) => g.principal === check.principal && g.role === check.role)
    case 'autoscaleConfig':
      return state.autoscale !== null && state.autoscale.min === check.min && state.autoscale.max === check.max
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: CloudState,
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
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: PASS — all `levelManager` tests green, plus every earlier test still passing.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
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
import type { CloudState, ParsedCommand } from '../lib/engine/cloud'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['cloud instance create web us-east1'],
  'basics-02': ['cloud instance stop web'],
  'basics-03': ['cloud iam grant maria viewer'],
  'basics-04': ['cloud autoscale set 2 5'],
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
      let state: CloudState = level.initialState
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
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: FAIL — `./index` module does not exist yet.

- [ ] **Step 3: Create `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Tu primera instancia",
  "description": "Todavía no hay nada corriendo en la nube. Creá tu primera instancia de cómputo.",
  "initialState": {
    "instances": {},
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Creá la instancia 'web' en la zona 'us-east1'", "check": { "type": "instanceStatus", "name": "web", "status": "running" } }
  ],
  "hints": ["Probá cloud instance create web us-east1"]
}
```

- [ ] **Step 4: Create `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Apagar para ahorrar costos",
  "description": "La instancia 'web' quedó corriendo fuera de horario y está generando costo de más. Apagala.",
  "initialState": {
    "instances": {
      "web": { "name": "web", "zone": "us-east1", "size": "small", "status": "running" }
    },
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Apagá la instancia 'web'", "check": { "type": "instanceStatus", "name": "web", "status": "stopped" } }
  ],
  "hints": ["Probá cloud instance stop web"]
}
```

- [ ] **Step 5: Create `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Dar acceso",
  "description": "María se suma al equipo y necesita poder ver los recursos de la cuenta. Otorgale el rol correspondiente.",
  "initialState": {
    "instances": {
      "web": { "name": "web", "zone": "us-east1", "size": "small", "status": "running" }
    },
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Otorgale el rol 'viewer' a 'maria'", "check": { "type": "iamGrantExists", "principal": "maria", "role": "viewer" } }
  ],
  "hints": ["Probá cloud iam grant maria viewer"]
}
```

- [ ] **Step 6: Create `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Autoescalado",
  "description": "El tráfico de 'web' varía mucho durante el día. Configurá el autoescalado para no pagar de más ni quedarte corto de capacidad.",
  "initialState": {
    "instances": {
      "web": { "name": "web", "zone": "us-east1", "size": "small", "status": "running" }
    },
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Configurá el autoescalado entre 2 y 5 instancias", "check": { "type": "autoscaleConfig", "min": 2, "max": 5 } }
  ],
  "hints": ["Probá cloud autoscale set 2 5"]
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
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: PASS — `4 levels registered`, one passing test per level id, plus every earlier test still green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/levels
git commit -m "feat: add 4 basics levels with solution-verification tests"
```

---

## Task 6: Stores (game state)

**Files:**
- Create: `src/lib/stores/cloud.ts`, `src/lib/stores/game.ts`
- Test: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `CloudState`, `CommandResult`, `ParsedCommand` from `../engine/cloud` (Task 2); `parseCommand` from `../engine/parser` (Task 2); `applyCommand`, `createCloudState` from `../engine/simulator` (Task 3); `checkAllObjectives` from `../game/levelManager` (Task 4); `Level` from `../game/objectives` (Task 4).
- Produces: `cloudState`, `gameState`, `isLevelComplete`, `startLevel`, `executeCommand`, `setScreen` — consumed by Task 7 and Task 8.

Same store-testing convention as `oh-my-iac`/`oh-my-helm`: the orchestration layer (`game.ts`) gets its own test file since a whole-branch review of `oh-my-pipeline` flagged this exact layer as an under-tested seam in the first game that skipped it.

- [ ] **Step 1: Create `src/lib/stores/cloud.ts`**

```ts
import { writable } from 'svelte/store'
import type { CloudState } from '../engine/cloud'
import { createCloudState } from '../engine/simulator'

export const cloudState = writable<CloudState>(createCloudState())

export function resetCloudState(initial?: CloudState): void {
  cloudState.set(initial ?? createCloudState())
}
```

- [ ] **Step 2: Create `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/cloud'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { cloudState, resetCloudState } from './cloud'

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
  resetCloudState(level.initialState)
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
    return { state: get(cloudState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(cloudState)
  const result = applyCommand(state, cmd)
  cloudState.set(result.state)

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
import { cloudState } from './cloud'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      instances: {},
      buckets: {},
      iamGrants: [],
      autoscale: null,
    },
    objectives: [{ description: 'succeed', check: { type: 'instanceStatus', name: 'web', status: 'running' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets cloud state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('cloud instance create web us-east1')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        instances: {
          cache: { name: 'cache', zone: 'us-west1', size: 'small', status: 'running' },
        },
        buckets: {},
        iamGrants: [],
        autoscale: null,
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(cloudState).instances['cache'].status).toBe('running')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('cloud instance create web us-east1')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('cloud instance stop nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('cloud instance list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('instance-list')
  })

  it('handles the clear builtin without touching cloud state', () => {
    const before = get(cloudState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(cloudState)).toEqual(before)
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
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: PASS — all store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/stores
git commit -m "feat: add cloud and game state stores, with orchestration tests"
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

    term.writeln('\x1b[1;36moh-my-cloud\x1b[0m — Aprendé Cloud básico de forma interactiva')
    term.writeln('Escribí \x1b[1mcloud\x1b[0m para crear instancias, otorgar accesos y configurar autoescalado.')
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
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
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

No dedicated test file (leaf UI screens, same convention as sibling projects). No dashboard in this game — the terminal (`cloud instance list`) is the only way to inspect state, per the spec's decision to skip a visual dashboard for this MVP.

- [ ] **Step 1: Create `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'

  const levels = getAllLevels()
</script>

<div class="select-screen">
  <h1>oh-my-cloud</h1>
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
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: PASS — same tests as Task 6 (this task adds no `.test.ts` files).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/screens src/routes
git commit -m "feat: add level select and game screens, wire up routing"
```

---

## Task 9: Full verification and README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager (Task 4), level content (Task 5), stores (Task 6).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-cloud/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-cloud" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Create `README.md`**

```markdown
# oh-my-cloud

Sexto juego del ecosistema oh-my-devops — aprendé Cloud básico jugando, con un CLI simulado propio (`cloud`).

## MVP actual

- Motor de comandos: `cloud instance create/stop/list`, `cloud storage create`, `cloud iam grant`, `cloud autoscale set`.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: primera instancia, apagar una instancia (ahorro de costos), otorgar un rol IAM, configurar autoescalado.
- Solo terminal (xterm.js) — sin dashboard visual, sin billing simulado, sin verbo para borrar instancias todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-cloud-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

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
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add README.md
git commit -m "docs: add README for oh-my-cloud MVP"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git log --oneline
git status
```

Expected: 11 commits total (spec, plan, and Tasks 1-9's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Instance `size` as a playable argument — fixed at `'small'` in this MVP.
- An `instance delete`/`terminate` verb — once an instance name is used, it stays reserved for the rest of the session.
- A dedicated level for `storage create` — the command exists and is tested at the engine level, but no level objective requires it yet.
- Cross-validation between `zone` and `region` (that a zone belongs to a given region) — independent fields for simplicity.
- Revoking an IAM grant, or a command to list/show grants — the grant list only grows in this MVP.
- History/revisions for the autoscale config — `autoscale set` always overwrites the current value.
- `Servicio gestionado` as a command mechanic — stays as thematic color in level descriptions.
- Tauri, tutorial overlay, achievements, sandbox mode, save/load, level unlock progression.
- Visual dashboard — the terminal (`cloud instance list`) is the only inspection surface.
- Time-based/async execution — everything resolves synchronously in one command.
- Updating `gameUrl`/`gameStatus` for the `cloud` node in the `oh-my-devops` hub.
