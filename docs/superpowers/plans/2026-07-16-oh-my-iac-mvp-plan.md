# oh-my-iac MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 2-8 modify a shared set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Build a playable walking-skeleton of oh-my-iac: parse 6 `iac` CLI commands, simulate infrastructure resource lifecycle (plan/apply/destroy/import) against immutable state, and let a player clear 4 basic levels through a terminal.

**Architecture:** SvelteKit 2 + Svelte 5 SPA (no server, no Tauri) — same pure-reducer engine pattern as `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`. Unlike `oh-my-pipeline`, IaC has a real, stable, de-facto-universal CLI to mirror (Terraform's `plan`/`apply`/`destroy`), so this MVP returns to a terminal-only interaction model — no new dashboard component.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest, `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static` (SPA fallback mode), `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-iac-mvp-design.md`

## Global Constraints

- No Tauri. Web-only SPA via `adapter-static` with `fallback: 'index.html'`.
- Command grammar is exactly 6 verbs: `plan`, `apply`, `destroy`, `state`, `show`, `import`. No config-file editor in this MVP — desired state is fixed per level.
- Execution is fully synchronous and deterministic — no timers, no `Math.random`.
- No persistence, no `unlocks`/progression graph. All 4 levels are always selectable.
- No tutorial overlay, no achievements, no sandbox mode, no visual dashboard (terminal only, unlike `oh-my-pipeline`).
- `IacState` updates are always immutable.
- Every step that changes code shows the complete code — no partial diffs, no "similar to Task N".

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `svelte.config.js`, `vite.config.js`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`
- Create: `src/app.html`, `src/app.css`, `src/routes/+layout.ts`, `src/routes/+layout.svelte`, `src/routes/+page.svelte`

**Interfaces:**
- Produces: a working `pnpm build` before any engine code exists. `src/app.css` exposes the Catppuccin Mocha CSS custom properties consumed by every later component.

Identical to the sibling `oh-my-docker`/`oh-my-pipeline` scaffolds, only the project name/description/title changed.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "oh-my-iac",
  "version": "0.1.0",
  "description": "Aprendé Infra as Code jugando — cuarto juego del ecosistema oh-my-devops",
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
// sibling oh-my-kube/oh-my-docker/oh-my-pipeline projects, minus Tauri.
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
    <title>oh-my-iac</title>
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

- [ ] **Step 10: Create `src/routes/+layout.svelte`** (placeholder — level registration wired in Task 5)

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
<h1>oh-my-iac</h1>
```

- [ ] **Step 12: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm install
```

- [ ] **Step 13: Verify the scaffold builds**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm build
```

Expected: build succeeds, `build/index.html` created.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add package.json svelte.config.js vite.config.js tsconfig.json vitest.config.ts .gitignore src pnpm-lock.yaml
git commit -m "chore: scaffold SvelteKit project (SPA, no Tauri)"
```

---

## Task 2: Engine types and command parser

**Files:**
- Create: `src/lib/engine/resources.ts`, `src/lib/engine/parser.ts`
- Test: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `ResourceStatus`, `ResourceState`, `IacState`, `IacVerb`, `ParsedCommand`, `CommandResult` (consumed by every later task); `parseCommand(input: string): ParsedCommand | null`.

- [ ] **Step 1: Create `src/lib/engine/resources.ts`**

```ts
export type ResourceStatus = 'planned' | 'applied' | 'drifted' | 'unmanaged'

export interface ResourceState {
  type: string
  name: string
  attributes: Record<string, string>
  status: ResourceStatus
  desiredAttributes: Record<string, string>
}

export interface IacState {
  resources: Record<string, ResourceState>
}

export type IacVerb = 'plan' | 'apply' | 'destroy' | 'state' | 'show' | 'import'

export interface ParsedCommand {
  verb: IacVerb
  name?: string
  flags: Record<string, string | boolean>
  args: string[]
}

export interface CommandResult {
  state: IacState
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

  it('rejects non-iac commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('docker ps')).toBeNull()
  })

  it('rejects unknown iac verbs', () => {
    expect(parseCommand('iac init')).toBeNull()
    expect(parseCommand('iac refresh')).toBeNull()
  })

  it('parses iac plan with no name', () => {
    expect(parseCommand('iac plan')).toEqual({ verb: 'plan', flags: {}, args: [] })
  })

  it('parses iac apply with no name', () => {
    expect(parseCommand('iac apply')).toEqual({ verb: 'apply', flags: {}, args: [] })
  })

  it('parses iac state with no name', () => {
    expect(parseCommand('iac state')).toEqual({ verb: 'state', flags: {}, args: [] })
  })

  it('parses iac destroy with a resource name', () => {
    expect(parseCommand('iac destroy storage.old-logs')).toEqual({
      verb: 'destroy', name: 'storage.old-logs', flags: {}, args: ['storage.old-logs'],
    })
  })

  it('parses iac show with a resource name', () => {
    const cmd = parseCommand('iac show instance.web')
    expect(cmd?.verb).toBe('show')
    expect(cmd?.name).toBe('instance.web')
  })

  it('parses iac import with a resource name', () => {
    const cmd = parseCommand('iac import database.legacy')
    expect(cmd?.verb).toBe('import')
    expect(cmd?.name).toBe('database.legacy')
  })

  it('handles quoted resource names', () => {
    const cmd = parseCommand('iac show "instance.web prod"')
    expect(cmd?.name).toBe('instance.web prod')
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `./parser` module does not exist yet.

- [ ] **Step 4: Create `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand, IacVerb } from './resources'

const VALID_VERBS: ReadonlySet<string> = new Set(['plan', 'apply', 'destroy', 'state', 'show', 'import'])
const VERBS_WITH_NAME_ARG: ReadonlySet<string> = new Set(['destroy', 'show', 'import'])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'iac') return null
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

  const cmd: ParsedCommand = { verb: verb as IacVerb, flags, args: positional }

  if (VERBS_WITH_NAME_ARG.has(verb)) {
    cmd.name = positional[0]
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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all `parseCommand` tests green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/lib/engine/resources.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add engine types and command parser"
```

---

## Task 3: Simulator (resource lifecycle logic)

**Files:**
- Create: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `IacState`, `ResourceState`, `ResourceStatus`, `ParsedCommand`, `CommandResult` from `./resources` (Task 2); `parseCommand` from `./parser` (Task 2, tests only).
- Produces: `createIacState(): IacState`, `applyCommand(state: IacState, cmd: ParsedCommand): CommandResult`.

- [ ] **Step 1: Write the failing tests for the simulator**

Create `src/lib/engine/simulator.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createIacState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { IacState, ResourceState } from './resources'

function resource(overrides: Partial<ResourceState>): ResourceState {
  return {
    type: 'instance',
    name: 'web',
    attributes: {},
    status: 'planned',
    desiredAttributes: { size: 'small' },
    ...overrides,
  }
}

function stateWith(...resources: ResourceState[]): IacState {
  const map: Record<string, ResourceState> = {}
  for (const r of resources) map[`${r.type}.${r.name}`] = r
  return { resources: map }
}

describe('applyCommand', () => {
  describe('plan', () => {
    it('reports resources that would be created', () => {
      const state = stateWith(resource({ status: 'planned' }))
      const result = applyCommand(state, parseCommand('iac plan')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('instance.web')
      expect(result.output).toContain('+')
    })

    it('reports resources that would be updated when drifted', () => {
      const state = stateWith(resource({ status: 'drifted', attributes: { size: 'large' } }))
      const result = applyCommand(state, parseCommand('iac plan')!)
      expect(result.output).toContain('~')
    })

    it('does not mention unmanaged resources', () => {
      const state = stateWith(resource({ status: 'unmanaged' }))
      const result = applyCommand(state, parseCommand('iac plan')!)
      expect(result.output).not.toContain('instance.web')
    })

    it('never mutates state', () => {
      const state = stateWith(resource({ status: 'planned' }))
      applyCommand(state, parseCommand('iac plan')!)
      expect(state.resources['instance.web'].status).toBe('planned')
    })
  })

  describe('apply', () => {
    it('creates planned resources by copying desiredAttributes', () => {
      const state = stateWith(resource({ status: 'planned' }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      const applied = result.state.resources['instance.web']
      expect(applied.status).toBe('applied')
      expect(applied.attributes).toEqual({ size: 'small' })
    })

    it('fixes drifted resources by copying desiredAttributes', () => {
      const state = stateWith(resource({ status: 'drifted', attributes: { size: 'large' } }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      const applied = result.state.resources['instance.web']
      expect(applied.status).toBe('applied')
      expect(applied.attributes).toEqual({ size: 'small' })
    })

    it('leaves unmanaged resources untouched', () => {
      const state = stateWith(resource({ status: 'unmanaged' }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBe(true)
    })

    it('errors when there is nothing to apply', () => {
      const state = stateWith(resource({ status: 'applied', attributes: { size: 'small' } }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBe(true)
    })
  })

  describe('destroy', () => {
    it('removes an applied resource', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac destroy instance.web')!)
      expect(result.error).toBeUndefined()
      expect(result.state.resources['instance.web']).toBeUndefined()
    })

    it('errors when the resource does not exist', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac destroy instance.nope')!)
      expect(result.error).toBe(true)
    })

    it('errors when the resource is unmanaged', () => {
      const state = stateWith(resource({ status: 'unmanaged' }))
      const result = applyCommand(state, parseCommand('iac destroy instance.web')!)
      expect(result.error).toBe(true)
    })
  })

  describe('state', () => {
    it('lists every resource with its status', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac state')!)
      expect(result.output).toContain('instance.web')
      expect(result.output).toContain('applied')
    })
  })

  describe('show', () => {
    it('shows a resource attributes and status', () => {
      const state = stateWith(resource({ status: 'applied', attributes: { size: 'small' } }))
      const result = applyCommand(state, parseCommand('iac show instance.web')!)
      expect(result.output).toContain('applied')
      expect(result.output).toContain('size')
    })

    it('errors when the resource does not exist', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac show instance.nope')!)
      expect(result.error).toBe(true)
    })
  })

  describe('import', () => {
    it('marks a matching unmanaged resource as applied', () => {
      const state = stateWith(resource({ status: 'unmanaged', attributes: { size: 'small' }, desiredAttributes: { size: 'small' } }))
      const result = applyCommand(state, parseCommand('iac import instance.web')!)
      expect(result.state.resources['instance.web'].status).toBe('applied')
    })

    it('marks a non-matching unmanaged resource as drifted', () => {
      const state = stateWith(resource({ status: 'unmanaged', attributes: { size: 'large' }, desiredAttributes: { size: 'small' } }))
      const result = applyCommand(state, parseCommand('iac import instance.web')!)
      expect(result.state.resources['instance.web'].status).toBe('drifted')
    })

    it('errors when the resource is already managed', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac import instance.web')!)
      expect(result.error).toBe(true)
    })

    it('errors when the resource does not exist', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac import instance.nope')!)
      expect(result.error).toBe(true)
    })
  })

  it('createIacState returns an empty resource map', () => {
    expect(createIacState()).toEqual({ resources: {} })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `./simulator` module does not exist yet.

- [ ] **Step 3: Create `src/lib/engine/simulator.ts`**

```ts
import type { IacState, ResourceState, ParsedCommand, CommandResult } from './resources'

export function createIacState(): IacState {
  return { resources: {} }
}

function attributesMatch(a: Record<string, string>, b: Record<string, string>): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function resourceKey(r: ResourceState): string {
  return `${r.type}.${r.name}`
}

function handlePlan(state: IacState): CommandResult {
  const lines: string[] = []
  for (const r of Object.values(state.resources)) {
    if (r.status === 'planned') lines.push(`+ ${resourceKey(r)} will be created`)
    else if (r.status === 'drifted') lines.push(`~ ${resourceKey(r)} will be updated`)
  }
  if (lines.length === 0) return { state, output: 'No changes. Infrastructure is up-to-date.' }
  return { state, output: lines.join('\n') }
}

function handleApply(state: IacState): CommandResult {
  const toApply = Object.values(state.resources).filter((r) => r.status === 'planned' || r.status === 'drifted')
  if (toApply.length === 0) return { state, output: 'Nothing to apply.', error: true }

  const resources = { ...state.resources }
  for (const r of toApply) {
    resources[resourceKey(r)] = { ...r, attributes: { ...r.desiredAttributes }, status: 'applied' }
  }
  return { state: { resources }, output: `Applied ${toApply.length} resource(s).` }
}

function handleDestroy(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac destroy" requires a resource name.', error: true }

  const resource = state.resources[cmd.name]
  if (!resource) return { state, output: `Error: no such resource: ${cmd.name}`, error: true }
  if (resource.status === 'unmanaged') {
    return { state, output: `Error: ${cmd.name} is not managed. Use import first.`, error: true }
  }

  const { [cmd.name]: _removed, ...rest } = state.resources
  return { state: { resources: rest }, output: `Destroyed ${cmd.name}.` }
}

function handleState(state: IacState): CommandResult {
  const entries = Object.values(state.resources)
  if (entries.length === 0) return { state, output: 'No resources.' }
  return { state, output: entries.map((r) => `${resourceKey(r).padEnd(20)}${r.status}`).join('\n') }
}

function handleShow(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac show" requires a resource name.', error: true }

  const resource = state.resources[cmd.name]
  if (!resource) return { state, output: `Error: no such resource: ${cmd.name}`, error: true }

  const attrLines = Object.entries(resource.attributes).map(([k, v]) => `  ${k} = ${v}`).join('\n')
  return { state, output: `${cmd.name} (${resource.status})\n${attrLines}` }
}

function handleImport(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac import" requires a resource name.', error: true }

  const resource = state.resources[cmd.name]
  if (!resource) return { state, output: `Error: no such resource: ${cmd.name}`, error: true }
  if (resource.status !== 'unmanaged') {
    return { state, output: `Error: ${cmd.name} is already managed.`, error: true }
  }

  const newStatus = attributesMatch(resource.attributes, resource.desiredAttributes) ? 'applied' : 'drifted'
  return {
    state: { resources: { ...state.resources, [cmd.name]: { ...resource, status: newStatus } } },
    output: `Imported ${cmd.name} (${newStatus}).`,
  }
}

export function applyCommand(state: IacState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'plan': return handlePlan(state)
    case 'apply': return handleApply(state)
    case 'destroy': return handleDestroy(state, cmd)
    case 'state': return handleState(state)
    case 'show': return handleShow(state, cmd)
    case 'import': return handleImport(state, cmd)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all `applyCommand` tests green, plus Task 2's parser tests still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add resource lifecycle simulator (plan/apply/destroy/state/show/import)"
```

---

## Task 4: Objectives and level registry

**Files:**
- Create: `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `IacState`, `ParsedCommand`, `IacVerb`, `ResourceStatus` from `../engine/resources` (Task 2).
- Produces: `ObjectiveCheck`, `Objective`, `Level` types; `checkObjective`, `checkAllObjectives`, `registerLevel`, `loadLevel`, `getAllLevels` — consumed by Task 5 and Task 6.

- [ ] **Step 1: Create `src/lib/game/objectives.ts`**

```ts
import type { IacState, IacVerb, ResourceStatus } from '../engine/resources'

export type ObjectiveCheck =
  | { type: 'resourceStatus'; name: string; status: ResourceStatus }
  | { type: 'allSynced' }
  | { type: 'resourceNotExists'; name: string }
  | { type: 'commandRan'; verb: IacVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: IacState
  objectives: Objective[]
  hints: string[]
}
```

- [ ] **Step 2: Write the failing tests for `levelManager`**

Create `src/lib/game/levelManager.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { IacState, ParsedCommand, ResourceState } from '../engine/resources'
import type { Level } from './objectives'

function resource(overrides: Partial<ResourceState>): ResourceState {
  return {
    type: 'instance', name: 'web', attributes: {}, status: 'planned', desiredAttributes: {},
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('resourceStatus matches a resource in the expected status', () => {
    const state: IacState = { resources: { 'instance.web': resource({ status: 'applied' }) } }
    expect(checkObjective({ type: 'resourceStatus', name: 'instance.web', status: 'applied' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'resourceStatus', name: 'instance.web', status: 'drifted' }, state, [])).toBe(false)
  })

  it('resourceStatus is false when the resource does not exist', () => {
    expect(checkObjective({ type: 'resourceStatus', name: 'instance.web', status: 'applied' }, { resources: {} }, [])).toBe(false)
  })

  it('allSynced is true when every managed resource is applied', () => {
    const state: IacState = {
      resources: {
        'instance.web': resource({ status: 'applied' }),
        'database.legacy': resource({ name: 'legacy', type: 'database', status: 'unmanaged' }),
      },
    }
    expect(checkObjective({ type: 'allSynced' }, state, [])).toBe(true)
  })

  it('allSynced is false when a resource is planned or drifted', () => {
    const planned: IacState = { resources: { 'instance.web': resource({ status: 'planned' }) } }
    const drifted: IacState = { resources: { 'instance.web': resource({ status: 'drifted' }) } }
    expect(checkObjective({ type: 'allSynced' }, planned, [])).toBe(false)
    expect(checkObjective({ type: 'allSynced' }, drifted, [])).toBe(false)
  })

  it('allSynced is false for an empty state', () => {
    expect(checkObjective({ type: 'allSynced' }, { resources: {} }, [])).toBe(false)
  })

  it('resourceNotExists is true once the resource is gone', () => {
    expect(checkObjective({ type: 'resourceNotExists', name: 'instance.web' }, { resources: {} }, [])).toBe(true)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'import', name: 'database.legacy', flags: {}, args: [] }]
    expect(checkObjective({ type: 'commandRan', verb: 'import' }, { resources: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'import', name: 'database.legacy' }, { resources: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'import', name: 'instance.web' }, { resources: {} }, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'destroy' }, { resources: {} }, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '',
      initialState: { resources: {} },
      objectives: [
        { description: 'a', check: { type: 'allSynced' } },
        { description: 'b', check: { type: 'resourceNotExists', name: 'instance.web' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, { resources: {} }, [])).toEqual([false, true])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', initialState: { resources: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', initialState: { resources: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `./levelManager` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelManager.ts`**

```ts
import type { IacState, ParsedCommand } from '../engine/resources'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: IacState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'resourceStatus': {
      const resource = state.resources[check.name]
      return resource?.status === check.status
    }
    case 'allSynced': {
      const resources = Object.values(state.resources)
      const managed = resources.filter((r) => r.status !== 'unmanaged')
      return managed.length > 0 && managed.every((r) => r.status === 'applied')
    }
    case 'resourceNotExists':
      return !(check.name in state.resources)
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: IacState,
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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all `levelManager` tests green, plus every earlier test still passing.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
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
import type { IacState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['iac plan', 'iac apply'],
  'basics-02': ['iac plan', 'iac apply'],
  'basics-03': ['iac destroy storage.old-logs'],
  'basics-04': ['iac import database.legacy'],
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
      let state: IacState = level.initialState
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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `./index` module does not exist yet.

- [ ] **Step 3: Create `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Tu primera infraestructura",
  "description": "Todavía no creaste nada. Mirá qué falta y aplicalo.",
  "initialState": {
    "resources": {
      "instance.web": {
        "type": "instance",
        "name": "web",
        "attributes": {},
        "status": "planned",
        "desiredAttributes": { "size": "small", "region": "us-east" }
      }
    }
  },
  "objectives": [
    { "description": "Aplicá la configuración declarada", "check": { "type": "allSynced" } }
  ],
  "hints": ["Probá iac plan", "iac apply"]
}
```

- [ ] **Step 4: Create `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Corregir drift",
  "description": "Alguien cambió 'instance.web' a mano. Detectá el drift y corregilo.",
  "initialState": {
    "resources": {
      "instance.web": {
        "type": "instance",
        "name": "web",
        "attributes": { "size": "large", "region": "us-east" },
        "status": "drifted",
        "desiredAttributes": { "size": "small", "region": "us-east" }
      }
    }
  },
  "objectives": [
    { "description": "Corregí el drift", "check": { "type": "allSynced" } }
  ],
  "hints": ["Probá iac plan para ver la diferencia", "iac apply"]
}
```

- [ ] **Step 5: Create `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Destruir un recurso",
  "description": "El bucket 'storage.old-logs' ya no hace falta.",
  "initialState": {
    "resources": {
      "storage.old-logs": {
        "type": "storage",
        "name": "old-logs",
        "attributes": { "region": "us-east" },
        "status": "applied",
        "desiredAttributes": { "region": "us-east" }
      }
    }
  },
  "objectives": [
    { "description": "Destruí storage.old-logs", "check": { "type": "resourceNotExists", "name": "storage.old-logs" } }
  ],
  "hints": ["iac destroy storage.old-logs"]
}
```

- [ ] **Step 6: Create `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Importar un recurso existente",
  "description": "La base de datos 'database.legacy' se creó a mano, fuera de IaC. Traela bajo control.",
  "initialState": {
    "resources": {
      "database.legacy": {
        "type": "database",
        "name": "legacy",
        "attributes": { "size": "medium" },
        "status": "unmanaged",
        "desiredAttributes": { "size": "medium" }
      }
    }
  },
  "objectives": [
    { "description": "Importá database.legacy", "check": { "type": "resourceStatus", "name": "database.legacy", "status": "applied" } }
  ],
  "hints": ["iac import database.legacy"]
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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — `4 levels registered`, one passing test per level id, plus every earlier test still green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/levels
git commit -m "feat: add 4 basics levels with solution-verification tests"
```

---

## Task 6: Stores (game state)

**Files:**
- Create: `src/lib/stores/iac.ts`, `src/lib/stores/game.ts`
- Test: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `IacState`, `CommandResult`, `ParsedCommand` from `../engine/resources` (Task 2); `parseCommand` from `../engine/parser` (Task 2); `applyCommand`, `createIacState` from `../engine/simulator` (Task 3); `checkAllObjectives` from `../game/levelManager` (Task 4); `Level` from `../game/objectives` (Task 4).
- Produces: `iacState`, `gameState`, `isLevelComplete`, `startLevel`, `executeCommand`, `setScreen` — consumed by Task 7 and Task 8.

Unlike the sibling projects, this task DOES include a test file for the store orchestration layer — a whole-branch review of `oh-my-pipeline` flagged this exact layer as an under-tested seam, so this plan closes the gap from the start rather than deferring it.

- [ ] **Step 1: Create `src/lib/stores/iac.ts`**

```ts
import { writable } from 'svelte/store'
import type { IacState } from '../engine/resources'
import { createIacState } from '../engine/simulator'

export const iacState = writable<IacState>(createIacState())

export function resetIacState(initial?: IacState): void {
  iacState.set(initial ?? createIacState())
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
import { iacState, resetIacState } from './iac'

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
  resetIacState(level.initialState)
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
    return { state: get(iacState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(iacState)
  const result = applyCommand(state, cmd)
  iacState.set(result.state)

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

Note: this store deliberately has no `completed` field on `GameState` (unlike `oh-my-pipeline`'s store) — `isLevelComplete` is the single source of truth for completion, avoiding the dead-field duplication a whole-branch review flagged in that sibling project.

- [ ] **Step 3: Write the tests for the store**

Create `src/lib/stores/game.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { iacState } from './iac'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      resources: {
        'instance.web': {
          type: 'instance', name: 'web', attributes: {}, status: 'planned', desiredAttributes: { size: 'small' },
        },
      },
    },
    objectives: [{ description: 'succeed', check: { type: 'allSynced' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets iac state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('iac apply')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        resources: {
          'storage.logs': {
            type: 'storage', name: 'logs', attributes: {}, status: 'planned', desiredAttributes: { region: 'us-east' },
          },
        },
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(iacState).resources['storage.logs'].status).toBe('planned')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('iac apply')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('iac show instance.nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('iac plan')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('plan')
  })

  it('handles the clear builtin without touching iac state', () => {
    const before = get(iacState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(iacState)).toEqual(before)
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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/lib/stores
git commit -m "feat: add iac and game state stores, with orchestration tests"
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

    term.writeln('\x1b[1;36moh-my-iac\x1b[0m — Aprendé Infra as Code de forma interactiva')
    term.writeln('Escribí \x1b[1miac\x1b[0m para planificar y aplicar cambios.')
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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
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

No dedicated test file (leaf UI screens, same convention as sibling projects). No stage dashboard in this game — the terminal (`iac state`/`iac show`) is the only way to inspect state, per the spec's decision to skip a visual dashboard for this MVP.

- [ ] **Step 1: Create `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'

  const levels = getAllLevels()
</script>

<div class="select-screen">
  <h1>oh-my-iac</h1>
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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — same tests as Task 6 (this task adds no `.test.ts` files).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/screens src/routes
git commit -m "feat: add level select and game screens, wire up routing"
```

---

## Task 9: Full verification and README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager (Task 4), level content (Task 5), stores (Task 6).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-iac/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-iac" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Create `README.md`**

```markdown
# oh-my-iac

Cuarto juego del ecosistema [oh-my-devops](https://github.com/) — aprendé Infra as Code jugando, con un CLI simulado tipo Terraform.

## MVP actual

- Motor de comandos: `iac plan`, `apply`, `destroy`, `state`, `show`, `import`.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: primer apply, drift, destroy, import.
- Solo terminal (xterm.js) — sin dashboard visual ni editor de configuración todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-iac-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add README.md
git commit -m "docs: add README for oh-my-iac MVP"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git log --oneline
git status
```

Expected: 11 commits total (spec, plan, and Tasks 1-9's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Config-file editor — desired state is fixed per level.
- Tauri, tutorial overlay, achievements, sandbox mode, save/load, level unlock progression.
- Visual dashboard (unlike `oh-my-pipeline`) — the terminal (`iac state`/`show`) is the only inspection surface.
- `Provider`/`Módulo` as command-level mechanics — thematic color only, in level descriptions.
- Time-based/async execution — everything resolves synchronously in one command.
- Updating `gameUrl`/`gameStatus` for the `iac` node in the `oh-my-devops` hub.
