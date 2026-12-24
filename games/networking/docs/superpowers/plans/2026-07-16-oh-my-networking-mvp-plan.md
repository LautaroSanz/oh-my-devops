# oh-my-networking MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 2-8 modify a shared set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Build a playable walking-skeleton of oh-my-networking: parse 5 `net` CLI commands, simulate DNS resolution / ping / firewall-rule management against immutable state, and let a player clear 4 basic levels through a terminal.

**Architecture:** SvelteKit 2 + Svelte 5 SPA (no server, no Tauri) — same pure-reducer engine pattern as `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`. Networking has no single unified real-world CLI, but `dig`/`ping` plus a `ufw`-style `allow`/`deny`/`list` firewall vocabulary are stable, well-known tools, so this MVP groups them under one simulated `net` namespace and keeps the terminal-only interaction model — no new dashboard component, no editable network topology.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest, `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static` (SPA fallback mode), `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-networking-mvp-design.md`

## Global Constraints

- No Tauri. Web-only SPA via `adapter-static` with `fallback: 'index.html'`.
- Command grammar is exactly 5 verbs: `dig <host>`, `ping <host>`, `fw allow <port>`, `fw deny <port>`, `fw list`. No host-discovery command, no editable topology — the host catalog and firewall starting state are fixed per level.
- The firewall is default-deny: a port with no explicit entry in `NetState.firewall` is treated as `'deny'`. Rules are only ever added or overwritten, never deleted.
- Execution is fully synchronous and deterministic — no timers, no `Math.random`.
- No persistence, no `unlocks`/progression graph. All 4 levels are always selectable.
- No tutorial overlay, no achievements, no sandbox mode, no visual dashboard (terminal only).
- `NetState` updates are always immutable.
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
  "name": "oh-my-networking",
  "version": "0.1.0",
  "description": "Aprendé Networking / redes jugando — sexto juego del ecosistema oh-my-devops",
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
    <title>oh-my-networking</title>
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
<h1>oh-my-networking</h1>
```

- [ ] **Step 12: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm install
```

- [ ] **Step 13: Verify the scaffold builds**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm build
```

Expected: build succeeds, `build/index.html` created.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add package.json svelte.config.js vite.config.js tsconfig.json vitest.config.ts .gitignore src pnpm-lock.yaml
git commit -m "chore: scaffold SvelteKit project (SPA, no Tauri)"
```

---

## Task 2: Engine types and command parser

**Files:**
- Create: `src/lib/engine/network.ts`, `src/lib/engine/parser.ts`
- Test: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `FirewallAction`, `HostState`, `NetState`, `NetVerb`, `ParsedCommand`, `CommandResult` (consumed by every later task); `parseCommand(input: string): ParsedCommand | null`.

- [ ] **Step 1: Create `src/lib/engine/network.ts`**

```ts
export type FirewallAction = 'allow' | 'deny'

export interface HostState {
  name: string
  ip: string
  port: number
  protocol: string
}

export interface NetState {
  hosts: Record<string, HostState>
  firewall: Record<string, FirewallAction>
}

export type NetVerb = 'dig' | 'ping' | 'fwAllow' | 'fwDeny' | 'fwList'

export interface ParsedCommand {
  verb: NetVerb
  host?: string
  port?: number
}

export interface CommandResult {
  state: NetState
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

  it('rejects non-net commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('iac plan')).toBeNull()
  })

  it('rejects unknown net verbs', () => {
    expect(parseCommand('net traceroute web')).toBeNull()
    expect(parseCommand('net whoami')).toBeNull()
  })

  it('parses net dig with a host', () => {
    expect(parseCommand('net dig web')).toEqual({ verb: 'dig', host: 'web' })
  })

  it('parses net dig with a missing host, leaving it undefined', () => {
    expect(parseCommand('net dig')).toEqual({ verb: 'dig', host: undefined })
  })

  it('parses net ping with a host', () => {
    expect(parseCommand('net ping web')).toEqual({ verb: 'ping', host: 'web' })
  })

  it('parses net fw allow with a port', () => {
    expect(parseCommand('net fw allow 80')).toEqual({ verb: 'fwAllow', port: 80 })
  })

  it('parses net fw allow with a missing port, leaving it undefined', () => {
    expect(parseCommand('net fw allow')).toEqual({ verb: 'fwAllow', port: undefined })
  })

  it('parses net fw allow with a non-numeric port as undefined', () => {
    expect(parseCommand('net fw allow abc')).toEqual({ verb: 'fwAllow', port: undefined })
  })

  it('parses net fw deny with a port', () => {
    expect(parseCommand('net fw deny 8080')).toEqual({ verb: 'fwDeny', port: 8080 })
  })

  it('parses net fw list with no arguments', () => {
    expect(parseCommand('net fw list')).toEqual({ verb: 'fwList' })
  })

  it('rejects an unknown fw subcommand', () => {
    expect(parseCommand('net fw frobnicate 80')).toBeNull()
    expect(parseCommand('net fw')).toBeNull()
  })

  it('handles quoted host names', () => {
    expect(parseCommand('net ping "web prod"')).toEqual({ verb: 'ping', host: 'web prod' })
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: FAIL — `./parser` module does not exist yet.

- [ ] **Step 4: Create `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand, NetVerb } from './network'

const HOST_VERBS: ReadonlySet<string> = new Set(['dig', 'ping'])
const FW_SUBCOMMANDS: ReadonlySet<string> = new Set(['allow', 'deny', 'list'])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'net') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]

  if (HOST_VERBS.has(verb)) {
    return { verb: verb as NetVerb, host: tokens[2] }
  }

  if (verb === 'fw') {
    const sub = tokens[2]
    if (!FW_SUBCOMMANDS.has(sub)) return null

    if (sub === 'list') return { verb: 'fwList' }

    const parsed = tokens[3] !== undefined ? Number(tokens[3]) : NaN
    const port = Number.isInteger(parsed) ? parsed : undefined
    return { verb: sub === 'allow' ? 'fwAllow' : 'fwDeny', port }
  }

  return null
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all `parseCommand` tests green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/lib/engine/network.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add engine types and command parser"
```

---

## Task 3: Simulator (DNS resolution / ping / firewall logic)

**Files:**
- Create: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `NetState`, `HostState`, `ParsedCommand`, `CommandResult`, `FirewallAction` from `./network` (Task 2); `parseCommand` from `./parser` (Task 2, tests only).
- Produces: `createNetState(): NetState`, `applyCommand(state: NetState, cmd: ParsedCommand): CommandResult`.

- [ ] **Step 1: Write the failing tests for the simulator**

Create `src/lib/engine/simulator.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createNetState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { NetState, HostState } from './network'

function host(overrides: Partial<HostState> = {}): HostState {
  return { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP', ...overrides }
}

function stateWith(
  hosts: Record<string, HostState> = {},
  firewall: Record<string, 'allow' | 'deny'> = {},
): NetState {
  return { hosts, firewall }
}

describe('applyCommand', () => {
  describe('dig', () => {
    it('resolves a known host to its IP', () => {
      const state = stateWith({ web: host() })
      const result = applyCommand(state, parseCommand('net dig web')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('10.0.0.5')
    })

    it('errors with "unknown host" when the host does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('net dig ghost')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('unknown host')
    })

    it('never mutates state', () => {
      const state = stateWith({ web: host() })
      applyCommand(state, parseCommand('net dig web')!)
      expect(state.hosts['web']).toEqual(host())
    })
  })

  describe('ping', () => {
    it('succeeds when the firewall explicitly allows the service port', () => {
      const state = stateWith({ web: host() }, { '80': 'allow' })
      const result = applyCommand(state, parseCommand('net ping web')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('10.0.0.5')
      expect(result.output).toContain('HTTP')
    })

    it('errors with "unknown host" when the host does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('net ping ghost')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('unknown host')
    })

    it('errors with "blocked by firewall" when there is no explicit allow rule (default deny)', () => {
      const state = stateWith({ web: host() }, {})
      const result = applyCommand(state, parseCommand('net ping web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('blocked by firewall')
    })

    it('errors with "blocked by firewall" when the port is explicitly denied', () => {
      const state = stateWith({ web: host() }, { '80': 'deny' })
      const result = applyCommand(state, parseCommand('net ping web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('blocked by firewall')
    })

    it('never mutates state', () => {
      const state = stateWith({ web: host() }, { '80': 'allow' })
      applyCommand(state, parseCommand('net ping web')!)
      expect(state.firewall).toEqual({ '80': 'allow' })
    })
  })

  describe('fw allow', () => {
    it('adds an allow rule for the given port', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw allow 80')!)
      expect(result.state.firewall['80']).toBe('allow')
    })

    it('overwrites an existing deny rule for the same port', () => {
      const state = stateWith({}, { '80': 'deny' })
      const result = applyCommand(state, parseCommand('net fw allow 80')!)
      expect(result.state.firewall['80']).toBe('allow')
    })

    it('errors when the port is missing', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw allow')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({}, {})
      applyCommand(state, parseCommand('net fw allow 80')!)
      expect(state.firewall['80']).toBeUndefined()
    })
  })

  describe('fw deny', () => {
    it('adds a deny rule for the given port', () => {
      const state = stateWith({}, { '80': 'allow' })
      const result = applyCommand(state, parseCommand('net fw deny 80')!)
      expect(result.state.firewall['80']).toBe('deny')
    })

    it('adds a deny rule even when no rule existed before (redundant with the default)', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw deny 8080')!)
      expect(result.state.firewall['8080']).toBe('deny')
    })

    it('errors when the port is missing', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw deny')!)
      expect(result.error).toBe(true)
    })
  })

  describe('fw list', () => {
    it('lists every explicit rule with its action', () => {
      const state = stateWith({}, { '80': 'allow', '8080': 'deny' })
      const result = applyCommand(state, parseCommand('net fw list')!)
      expect(result.output).toContain('80')
      expect(result.output).toContain('allow')
      expect(result.output).toContain('8080')
      expect(result.output).toContain('deny')
    })

    it('reports there are no explicit rules when the firewall is empty', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw list')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('deny')
    })
  })

  it('createNetState returns empty hosts and firewall maps', () => {
    expect(createNetState()).toEqual({ hosts: {}, firewall: {} })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: FAIL — `./simulator` module does not exist yet.

- [ ] **Step 3: Create `src/lib/engine/simulator.ts`**

```ts
import type { NetState, HostState, ParsedCommand, CommandResult, FirewallAction } from './network'

export function createNetState(): NetState {
  return { hosts: {}, firewall: {} }
}

function resolveHost(state: NetState, name: string | undefined): HostState | undefined {
  if (!name) return undefined
  return state.hosts[name]
}

function firewallAction(state: NetState, port: number): FirewallAction {
  return state.firewall[String(port)] ?? 'deny'
}

function handleDig(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net dig" requiere un host.', error: true }
  }

  const host = resolveHost(state, cmd.host)
  if (!host) {
    return { state, output: `Error: no se pudo resolver "${cmd.host}" (unknown host)`, error: true }
  }

  return { state, output: `${host.name} resuelve a ${host.ip}` }
}

function handlePing(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net ping" requiere un host.', error: true }
  }

  const host = resolveHost(state, cmd.host)
  if (!host) {
    return { state, output: `Error: no se pudo resolver "${cmd.host}" (unknown host)`, error: true }
  }

  const action = firewallAction(state, host.port)
  if (action !== 'allow') {
    return {
      state,
      output: `Error: ${host.name} (${host.ip}) puerto ${host.port} bloqueado por el firewall (blocked by firewall)`,
      error: true,
    }
  }

  return { state, output: `${host.name} (${host.ip}) - ${host.protocol} tcp/${host.port}: respuesta OK` }
}

function handleFwAllow(state: NetState, cmd: ParsedCommand): CommandResult {
  if (cmd.port === undefined) {
    return { state, output: '"net fw allow" requiere un puerto.', error: true }
  }

  return {
    state: { ...state, firewall: { ...state.firewall, [String(cmd.port)]: 'allow' } },
    output: `Regla agregada: puerto ${cmd.port} -> allow`,
  }
}

function handleFwDeny(state: NetState, cmd: ParsedCommand): CommandResult {
  if (cmd.port === undefined) {
    return { state, output: '"net fw deny" requiere un puerto.', error: true }
  }

  return {
    state: { ...state, firewall: { ...state.firewall, [String(cmd.port)]: 'deny' } },
    output: `Regla agregada: puerto ${cmd.port} -> deny`,
  }
}

function handleFwList(state: NetState): CommandResult {
  const entries = Object.entries(state.firewall)
  if (entries.length === 0) {
    return { state, output: 'No hay reglas explícitas. Default: deny.' }
  }

  const lines = entries.map(([port, action]) => `${port.padEnd(6)}${action}`)
  return { state, output: lines.join('\n') }
}

export function applyCommand(state: NetState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'dig': return handleDig(state, cmd)
    case 'ping': return handlePing(state, cmd)
    case 'fwAllow': return handleFwAllow(state, cmd)
    case 'fwDeny': return handleFwDeny(state, cmd)
    case 'fwList': return handleFwList(state)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all `applyCommand` tests green, plus Task 2's parser tests still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add DNS/ping/firewall simulator (dig/ping/fw allow/fw deny/fw list)"
```

---

## Task 4: Objectives and level registry

**Files:**
- Create: `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `NetState`, `ParsedCommand`, `NetVerb`, `FirewallAction` from `../engine/network` (Task 2).
- Produces: `ObjectiveCheck`, `Objective`, `Level` types; `checkObjective`, `checkAllObjectives`, `registerLevel`, `loadLevel`, `getAllLevels` — consumed by Task 5 and Task 6.

- [ ] **Step 1: Create `src/lib/game/objectives.ts`**

```ts
import type { NetState, NetVerb, FirewallAction } from '../engine/network'

export type ObjectiveCheck =
  | { type: 'firewallRule'; port: number; action: FirewallAction }
  | { type: 'firewallExact'; rules: Record<string, FirewallAction> }
  | { type: 'commandRan'; verb: NetVerb; host?: string; port?: number }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: NetState
  objectives: Objective[]
  hints: string[]
}
```

- [ ] **Step 2: Write the failing tests for `levelManager`**

Create `src/lib/game/levelManager.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { NetState, ParsedCommand } from '../engine/network'
import type { Level } from './objectives'

describe('checkObjective', () => {
  it('firewallRule matches an explicit rule for the given port', () => {
    const state: NetState = { hosts: {}, firewall: { '80': 'allow' } }
    expect(checkObjective({ type: 'firewallRule', port: 80, action: 'allow' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'firewallRule', port: 80, action: 'deny' }, state, [])).toBe(false)
  })

  it('firewallRule is false when there is no explicit rule for the port', () => {
    const state: NetState = { hosts: {}, firewall: {} }
    expect(checkObjective({ type: 'firewallRule', port: 80, action: 'deny' }, state, [])).toBe(false)
  })

  it('firewallExact matches only when the ruleset has exactly the expected entries', () => {
    const state: NetState = { hosts: {}, firewall: { '80': 'allow', '5432': 'deny' } }
    expect(checkObjective({ type: 'firewallExact', rules: { '80': 'allow', '5432': 'deny' } }, state, [])).toBe(true)
    expect(checkObjective({ type: 'firewallExact', rules: { '80': 'allow' } }, state, [])).toBe(false)
    expect(checkObjective({ type: 'firewallExact', rules: { '80': 'allow', '5432': 'allow' } }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by host or port', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'ping', host: 'web' }]
    const state: NetState = { hosts: {}, firewall: {} }
    expect(checkObjective({ type: 'commandRan', verb: 'ping' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'ping', host: 'web' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'ping', host: 'db' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'dig' }, state, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '',
      initialState: { hosts: {}, firewall: {} },
      objectives: [
        { description: 'a', check: { type: 'firewallRule', port: 80, action: 'allow' } },
        { description: 'b', check: { type: 'firewallRule', port: 80, action: 'deny' } },
      ],
      hints: [],
    }
    const state: NetState = { hosts: {}, firewall: { '80': 'allow' } }
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', initialState: { hosts: {}, firewall: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', initialState: { hosts: {}, firewall: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: FAIL — `./levelManager` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelManager.ts`**

```ts
import type { NetState, ParsedCommand } from '../engine/network'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: NetState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'firewallRule':
      return state.firewall[String(check.port)] === check.action
    case 'firewallExact': {
      const actualKeys = Object.keys(state.firewall)
      const expectedKeys = Object.keys(check.rules)
      if (actualKeys.length !== expectedKeys.length) return false
      return expectedKeys.every((port) => state.firewall[port] === check.rules[port])
    }
    case 'commandRan':
      return ranCommands.some(
        (cmd) =>
          cmd.verb === check.verb &&
          (check.host === undefined || cmd.host === check.host) &&
          (check.port === undefined || cmd.port === check.port),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: NetState,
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all `levelManager` tests green, plus every earlier test still passing.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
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
import type { NetState, ParsedCommand } from '../lib/engine/network'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['net dig web'],
  'basics-02': ['net ping web', 'net fw allow 80', 'net ping web'],
  'basics-03': ['net fw deny 8080'],
  'basics-04': ['net fw allow 80', 'net fw deny 5432'],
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
      let state: NetState = level.initialState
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: FAIL — `./index` module does not exist yet.

- [ ] **Step 3: Create `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Primera resolución DNS",
  "description": "Necesitás llegar al servidor 'web', pero todavía no sabés su dirección IP. Resolvelo por nombre.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.0.5", "port": 80, "protocol": "HTTP" }
    },
    "firewall": {}
  },
  "objectives": [
    { "description": "Resolvé el host 'web' con dig", "check": { "type": "commandRan", "verb": "dig", "host": "web" } }
  ],
  "hints": ["Probá net dig web"]
}
```

- [ ] **Step 4: Create `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Bloqueado por el firewall",
  "description": "El servidor 'web' existe y tiene IP, pero el firewall deniega todo por default. Abrí su puerto de servicio y confirmá que responde.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.0.5", "port": 80, "protocol": "HTTP" }
    },
    "firewall": {}
  },
  "objectives": [
    { "description": "Lográ un ping exitoso a 'web'", "check": { "type": "commandRan", "verb": "ping", "host": "web" } }
  ],
  "hints": ["Probá net ping web (te va a bloquear el firewall)", "Abrí el puerto con net fw allow 80", "Reintentá net ping web"]
}
```

- [ ] **Step 5: Create `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Cerrar una puerta vieja",
  "description": "Quedó abierta una regla del viejo panel de administración (puerto 8080) que ya nadie usa. Es un riesgo de seguridad: cerrala.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.0.5", "port": 80, "protocol": "HTTP" }
    },
    "firewall": { "80": "allow", "8080": "allow" }
  },
  "objectives": [
    { "description": "Denegá el puerto 8080", "check": { "type": "firewallRule", "port": 8080, "action": "deny" } }
  ],
  "hints": ["Mirá las reglas actuales con net fw list", "Cerrá el puerto viejo con net fw deny 8080"]
}
```

- [ ] **Step 6: Create `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Principio de mínimo privilegio",
  "description": "Hay dos servidores: 'web' (debe quedar accesible) y 'db' (nunca debería estar expuesta directamente). El firewall actual tiene la configuración invertida: arreglalo para que 'net fw list' refleje exactamente lo que corresponde.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.0.5", "port": 80, "protocol": "HTTP" },
      "db": { "name": "db", "ip": "10.0.0.10", "port": 5432, "protocol": "TCP" }
    },
    "firewall": { "5432": "allow" }
  },
  "objectives": [
    { "description": "'net fw list' debe mostrar exactamente: 80 allow, 5432 deny", "check": { "type": "firewallExact", "rules": { "80": "allow", "5432": "deny" } } }
  ],
  "hints": ["Revisá net fw list", "Abrí el puerto de 'web': net fw allow 80", "Cerrá el puerto de 'db': net fw deny 5432"]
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — `4 levels registered`, one passing test per level id, plus every earlier test still green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/levels
git commit -m "feat: add 4 basics levels with solution-verification tests"
```

---

## Task 6: Stores (game state)

**Files:**
- Create: `src/lib/stores/network.ts`, `src/lib/stores/game.ts`
- Test: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `NetState`, `CommandResult`, `ParsedCommand` from `../engine/network` (Task 2); `parseCommand` from `../engine/parser` (Task 2); `applyCommand`, `createNetState` from `../engine/simulator` (Task 3); `checkAllObjectives` from `../game/levelManager` (Task 4); `Level` from `../game/objectives` (Task 4).
- Produces: `netState`, `gameState`, `isLevelComplete`, `startLevel`, `executeCommand`, `setScreen` — consumed by Task 7 and Task 8.

Same store-testing convention as `oh-my-iac`/`oh-my-helm`: the orchestration layer (`game.ts`) gets its own test file since a whole-branch review of `oh-my-pipeline` flagged this exact layer as an under-tested seam in the first game that skipped it.

- [ ] **Step 1: Create `src/lib/stores/network.ts`**

```ts
import { writable } from 'svelte/store'
import type { NetState } from '../engine/network'
import { createNetState } from '../engine/simulator'

export const netState = writable<NetState>(createNetState())

export function resetNetState(initial?: NetState): void {
  netState.set(initial ?? createNetState())
}
```

- [ ] **Step 2: Create `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/network'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { netState, resetNetState } from './network'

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
  resetNetState(level.initialState)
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
    return { state: get(netState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(netState)
  const result = applyCommand(state, cmd)
  netState.set(result.state)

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
import { netState } from './network'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: { '80': 'allow' },
    },
    objectives: [{ description: 'succeed', check: { type: 'commandRan', verb: 'ping', host: 'web' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets net state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('net ping web')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        hosts: { db: { name: 'db', ip: '10.0.0.10', port: 5432, protocol: 'TCP' } },
        firewall: { '5432': 'deny' },
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(netState).hosts['db'].ip).toBe('10.0.0.10')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('net ping web')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('net ping ghost')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('net fw list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('fwList')
  })

  it('handles the clear builtin without touching net state', () => {
    const before = get(netState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(netState)).toEqual(before)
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/lib/stores
git commit -m "feat: add net and game state stores, with orchestration tests"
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

    term.writeln('\x1b[1;36moh-my-networking\x1b[0m — Aprendé redes de forma interactiva')
    term.writeln('Escribí \x1b[1mnet\x1b[0m para resolver hosts, hacer ping y administrar el firewall.')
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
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

No dedicated test file (leaf UI screens, same convention as sibling projects). No dashboard in this game — the terminal (`net fw list`) is the only way to inspect state, per the spec's decision to skip a visual dashboard for this MVP.

- [ ] **Step 1: Create `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'

  const levels = getAllLevels()
</script>

<div class="select-screen">
  <h1>oh-my-networking</h1>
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — same tests as Task 6 (this task adds no `.test.ts` files).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/screens src/routes
git commit -m "feat: add level select and game screens, wire up routing"
```

---

## Task 9: Full verification and README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager (Task 4), level content (Task 5), stores (Task 6).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-networking/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-networking" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Create `README.md`**

```markdown
# oh-my-networking

Sexto juego del ecosistema oh-my-devops — aprendé Networking / redes jugando, con un CLI simulado tipo `net`.

## MVP actual

- Motor de comandos: `net dig`, `net ping`, `net fw allow`, `net fw deny`, `net fw list`.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: primer dig, ping bloqueado por firewall default-deny, revocar una regla vieja, combo de mínimo privilegio.
- Solo terminal (xterm.js) — sin dashboard visual, sin topología de red editable.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-networking-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add README.md
git commit -m "docs: add README for oh-my-networking MVP"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git log --oneline
git status
```

Expected: 11 commits total (spec, plan, and Tasks 1-9's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Editable network topology or host discovery — the host catalog is fixed per level in `initialState`.
- `traceroute`, recursive DNS resolution, or any other diagnostic command — only the 5 verbs listed.
- `Load Balancer` as a playable command mechanic — stays thematic color in level descriptions, never a verb (same treatment `oh-my-iac` gave `Provider`/`Módulo` and `oh-my-helm` gave `Repository`/`Template`).
- Deletable firewall rules — rules are only ever added or overwritten (`allow`/`deny`); state never returns to "no explicit rule".
- Tauri, tutorial overlay, achievements, sandbox mode, save/load, level unlock progression.
- Visual dashboard — the terminal (`net fw list`) is the only inspection surface.
- Time-based/async execution — everything resolves synchronously in one command.
- Updating `gameUrl`/`gameStatus` for the `networking` node in the `oh-my-devops` hub.
