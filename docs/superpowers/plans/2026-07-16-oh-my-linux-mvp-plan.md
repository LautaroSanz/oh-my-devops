# oh-my-linux MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 2-8 modify a shared set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Build a playable walking-skeleton of oh-my-linux: parse 7 real shell command names (`ls`, `cd`, `cat`, `chmod`, `ps`, `kill`, `export` — no shared verb prefix), simulate filesystem navigation, permissions, process control and environment variables against immutable state, and let a player clear 4 basic levels through a terminal.

**Architecture:** SvelteKit 2 + Svelte 5 SPA (no server, no Tauri) — same pure-reducer engine pattern as `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`. Unlike every sibling game, there is no CLI root verb to filter on (`kubectl`, `docker`, `helm`, `iac`, `pipeline`) — the shell prompt accepts the real command names directly, mirroring an actual Linux terminal. This MVP uses a terminal-only interaction model — no new dashboard component, no file editor, no user/group model.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest, `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static` (SPA fallback mode), `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-linux-mvp-design.md`

## Global Constraints

- No Tauri. Web-only SPA via `adapter-static` with `fallback: 'index.html'`.
- Command grammar is exactly 7 verbs, **with no shared root prefix**: `ls`, `cd`, `cat`, `chmod`, `ps`, `kill`, `export`. The first token of the input *is* the verb — there is no `helm`/`iac`/`docker`-style wrapper to strip first. Any first token outside that set of 7 is unrecognized (`command not found`, same as a real shell).
- Verbs that mutate state without "reading" being their purpose (`cd`, `chmod`, `kill`, `export`) print nothing on success — same as real bash/coreutils. Only `ls`, `cat`, and `ps` produce visible output, because that is their function. Error strings imitate real coreutils/bash wording (`No such file or directory`, `Permission denied`, `Not a directory`, `invalid mode`, `No such process`, `missing operand`).
- No user/group model. Read-permission checks in `cat` only look at the owner's read bit — the first character of the 9-character `permissions` string.
- The filesystem and process table are fixed per level — no verb creates new files, directories, or processes. Only navigation, reading, permission changes, and killing existing processes are possible.
- Execution is fully synchronous and deterministic — no timers, no `Math.random`.
- No persistence, no `unlocks`/progression graph. All 4 levels are always selectable.
- No tutorial overlay, no achievements, no sandbox mode, no visual dashboard (terminal only).
- `LinuxState` updates are always immutable.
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
  "name": "oh-my-linux",
  "version": "0.1.0",
  "description": "Aprendé Linux y la terminal jugando — sexto juego del ecosistema oh-my-devops",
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
    <title>oh-my-linux</title>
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
<h1>oh-my-linux</h1>
```

- [ ] **Step 12: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm install
```

- [ ] **Step 13: Verify the scaffold builds**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm build
```

Expected: build succeeds, `build/index.html` created.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add package.json svelte.config.js vite.config.js tsconfig.json vitest.config.ts .gitignore src pnpm-lock.yaml
git commit -m "chore: scaffold SvelteKit project (SPA, no Tauri)"
```

---

## Task 2: Engine types and command parser

**Files:**
- Create: `src/lib/engine/filesystem.ts`, `src/lib/engine/parser.ts`
- Test: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `EntryType`, `FileSystemEntry`, `ProcessStatus`, `ProcessEntry`, `LinuxState`, `LinuxVerb`, `ParsedCommand`, `CommandResult` (consumed by every later task); `parseCommand(input: string): ParsedCommand | null`.

- [ ] **Step 1: Create `src/lib/engine/filesystem.ts`**

```ts
export type EntryType = 'file' | 'dir'

export interface FileSystemEntry {
  type: EntryType
  permissions: string
  content?: string
}

export type ProcessStatus = 'running' | 'killed'

export interface ProcessEntry {
  name: string
  status: ProcessStatus
}

export interface LinuxState {
  filesystem: Record<string, FileSystemEntry>
  cwd: string
  processes: Record<string, ProcessEntry>
  env: Record<string, string>
}

export type LinuxVerb = 'ls' | 'cd' | 'cat' | 'chmod' | 'ps' | 'kill' | 'export'

export interface ParsedCommand {
  verb: LinuxVerb
  path?: string
  mode?: string
  pid?: number
  varName?: string
  varValue?: string
}

export interface CommandResult {
  state: LinuxState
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

  it('rejects unknown commands', () => {
    expect(parseCommand('helm install web nginx')).toBeNull()
    expect(parseCommand('rm -rf /')).toBeNull()
    expect(parseCommand('sudo ls')).toBeNull()
  })

  it('parses ls with no arguments', () => {
    expect(parseCommand('ls')).toEqual({ verb: 'ls' })
  })

  it('ignores extra arguments passed to ls', () => {
    expect(parseCommand('ls -la')).toEqual({ verb: 'ls' })
  })

  it('parses cd with a relative path', () => {
    expect(parseCommand('cd docs')).toEqual({ verb: 'cd', path: 'docs' })
  })

  it('parses cd with a missing path, leaving it undefined', () => {
    expect(parseCommand('cd')).toEqual({ verb: 'cd', path: undefined })
  })

  it('parses cd with an absolute path', () => {
    expect(parseCommand('cd /home/user/docs')).toEqual({ verb: 'cd', path: '/home/user/docs' })
  })

  it('parses cd with ..', () => {
    expect(parseCommand('cd ..')).toEqual({ verb: 'cd', path: '..' })
  })

  it('parses cat with a file', () => {
    expect(parseCommand('cat config.txt')).toEqual({ verb: 'cat', path: 'config.txt' })
  })

  it('parses cat with a missing file, leaving it undefined', () => {
    expect(parseCommand('cat')).toEqual({ verb: 'cat', path: undefined })
  })

  it('parses chmod with a mode and a file', () => {
    expect(parseCommand('chmod 644 secreto.txt')).toEqual({ verb: 'chmod', mode: '644', path: 'secreto.txt' })
  })

  it('parses chmod with a missing file, leaving it undefined', () => {
    expect(parseCommand('chmod 644')).toEqual({ verb: 'chmod', mode: '644', path: undefined })
  })

  it('parses ps with no arguments', () => {
    expect(parseCommand('ps')).toEqual({ verb: 'ps' })
  })

  it('parses kill with a numeric pid', () => {
    expect(parseCommand('kill 4821')).toEqual({ verb: 'kill', pid: 4821 })
  })

  it('parses kill with a non-numeric pid as undefined', () => {
    expect(parseCommand('kill abc')).toEqual({ verb: 'kill', pid: undefined })
  })

  it('parses kill with a missing pid as undefined', () => {
    expect(parseCommand('kill')).toEqual({ verb: 'kill', pid: undefined })
  })

  it('parses export with VAR=value', () => {
    expect(parseCommand('export API_TOKEN=prod-9f1a')).toEqual({ verb: 'export', varName: 'API_TOKEN', varValue: 'prod-9f1a' })
  })

  it('parses export values containing extra = signs', () => {
    expect(parseCommand('export TOKEN=a=b=c')).toEqual({ verb: 'export', varName: 'TOKEN', varValue: 'a=b=c' })
  })

  it('parses export with a missing = as varValue undefined', () => {
    expect(parseCommand('export API_TOKEN')).toEqual({ verb: 'export', varName: 'API_TOKEN', varValue: undefined })
  })

  it('parses export with no arguments at all', () => {
    expect(parseCommand('export')).toEqual({ verb: 'export', varName: undefined, varValue: undefined })
  })

  it('handles quoted paths with spaces', () => {
    expect(parseCommand('cat "my file.txt"')).toEqual({ verb: 'cat', path: 'my file.txt' })
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `./parser` module does not exist yet.

- [ ] **Step 4: Create `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand, LinuxVerb } from './filesystem'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'ls', 'cd', 'cat', 'chmod', 'ps', 'kill', 'export',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  const verb = tokens[0]
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(1)

  switch (verb as LinuxVerb) {
    case 'ls':
      return { verb: 'ls' }
    case 'cd':
      return { verb: 'cd', path: rest[0] }
    case 'cat':
      return { verb: 'cat', path: rest[0] }
    case 'chmod':
      return { verb: 'chmod', mode: rest[0], path: rest[1] }
    case 'ps':
      return { verb: 'ps' }
    case 'kill': {
      const parsed = rest[0] !== undefined ? Number(rest[0]) : NaN
      return { verb: 'kill', pid: Number.isInteger(parsed) ? parsed : undefined }
    }
    case 'export': {
      const token = rest[0]
      if (token === undefined) return { verb: 'export', varName: undefined, varValue: undefined }
      const eq = token.indexOf('=')
      if (eq === -1) return { verb: 'export', varName: token, varValue: undefined }
      return { verb: 'export', varName: token.slice(0, eq), varValue: token.slice(eq + 1) }
    }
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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — all `parseCommand` tests green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/engine/filesystem.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add engine types and command parser"
```

---

## Task 3: Simulator (filesystem/process/env lifecycle logic)

**Files:**
- Create: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `LinuxState`, `FileSystemEntry`, `ProcessEntry`, `ParsedCommand`, `CommandResult` from `./filesystem` (Task 2); `parseCommand` from `./parser` (Task 2, tests only).
- Produces: `createLinuxState(): LinuxState`, `applyCommand(state: LinuxState, cmd: ParsedCommand): CommandResult`.

- [ ] **Step 1: Write the failing tests for the simulator**

Create `src/lib/engine/simulator.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createLinuxState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { LinuxState } from './filesystem'

function stateWith(overrides: Partial<LinuxState> = {}): LinuxState {
  return {
    filesystem: {
      '/': { type: 'dir', permissions: 'rwxr-xr-x' },
      '/home': { type: 'dir', permissions: 'rwxr-xr-x' },
      '/home/user': { type: 'dir', permissions: 'rwxr-xr-x' },
      '/home/user/docs': { type: 'dir', permissions: 'rwxr-xr-x' },
      '/home/user/docs/config.txt': { type: 'file', permissions: 'rw-r--r--', content: 'puerto=8080' },
      '/home/user/secreto.txt': { type: 'file', permissions: '---r--r--', content: 'clave=hunter2' },
    },
    cwd: '/home/user',
    processes: {
      '4821': { name: 'runaway-worker', status: 'running' },
      '512': { name: 'sshd', status: 'running' },
    },
    env: {},
    ...overrides,
  }
}

describe('applyCommand', () => {
  describe('ls', () => {
    it('lists the direct children of cwd, sorted, with permissions', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('ls')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('rwxr-xr-x  docs/\nrw-r--r--  secreto.txt')
    })

    it('lists only the direct children, not deeper descendants', () => {
      const state = stateWith({ cwd: '/home/user/docs' })
      const result = applyCommand(state, parseCommand('ls')!)
      expect(result.output).toBe('rw-r--r--  config.txt')
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('ls')!)
      expect(state.cwd).toBe('/home/user')
    })
  })

  describe('cd', () => {
    it('moves into a relative subdirectory', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd docs')!)
      expect(result.error).toBeUndefined()
      expect(result.state.cwd).toBe('/home/user/docs')
      expect(result.output).toBe('')
    })

    it('moves using an absolute path', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd /home')!)
      expect(result.state.cwd).toBe('/home')
    })

    it('moves up with ..', () => {
      const state = stateWith({ cwd: '/home/user/docs' })
      const result = applyCommand(state, parseCommand('cd ..')!)
      expect(result.state.cwd).toBe('/home/user')
    })

    it('does not go above root', () => {
      const state = stateWith({ cwd: '/' })
      const result = applyCommand(state, parseCommand('cd ..')!)
      expect(result.state.cwd).toBe('/')
    })

    it('errors when the target does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd nope')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such file or directory')
    })

    it('errors when the target is a file', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd secreto.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('Not a directory')
    })

    it('errors when no path is given', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cd docs')!)
      expect(state.cwd).toBe('/home/user')
    })
  })

  describe('cat', () => {
    it('prints the content of a readable file, resolving a nested relative path', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat docs/config.txt')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('puerto=8080')
    })

    it('errors with Permission denied when the owner lacks the read bit', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat secreto.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('Permission denied')
    })

    it('succeeds once the owner read bit is set via chmod', () => {
      const chmodResult = applyCommand(stateWith(), parseCommand('chmod 644 secreto.txt')!)
      const result = applyCommand(chmodResult.state, parseCommand('cat secreto.txt')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('clave=hunter2')
    })

    it('errors when the file does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat nope.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such file or directory')
    })

    it('errors when the target is a directory', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat docs')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('Is a directory')
    })

    it('errors when no path is given', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat')!)
      expect(result.error).toBe(true)
    })
  })

  describe('chmod', () => {
    it('updates the permissions of a file', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod 644 secreto.txt')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('')
      expect(result.state.filesystem['/home/user/secreto.txt'].permissions).toBe('rw-r--r--')
    })

    it('errors on an invalid mode', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod abc secreto.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('invalid mode')
    })

    it('errors on a mode with the wrong length', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod 7 secreto.txt')!)
      expect(result.error).toBe(true)
    })

    it('errors when the file does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod 644 nope.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such file or directory')
    })

    it('errors when arguments are missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod 644')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('chmod 644 secreto.txt')!)
      expect(state.filesystem['/home/user/secreto.txt'].permissions).toBe('---r--r--')
    })
  })

  describe('ps', () => {
    it('lists every process with its pid, name and status', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('ps')!)
      expect(result.output).toContain('4821')
      expect(result.output).toContain('runaway-worker')
      expect(result.output).toContain('running')
    })

    it('reports when there are no processes', () => {
      const state = stateWith({ processes: {} })
      const result = applyCommand(state, parseCommand('ps')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('No processes running.')
    })
  })

  describe('kill', () => {
    it('marks a running process as killed', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('kill 4821')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('')
      expect(result.state.processes['4821'].status).toBe('killed')
    })

    it('errors when the pid does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('kill 9999')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such process')
    })

    it('errors when the process is already killed', () => {
      const state = stateWith({ processes: { '4821': { name: 'runaway-worker', status: 'killed' } } })
      const result = applyCommand(state, parseCommand('kill 4821')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('already terminated')
    })

    it('errors when no pid is given', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('kill')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('kill 4821')!)
      expect(state.processes['4821'].status).toBe('running')
    })
  })

  describe('export', () => {
    it('sets a new environment variable', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('export API_TOKEN=prod-9f1a')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('')
      expect(result.state.env['API_TOKEN']).toBe('prod-9f1a')
    })

    it('overwrites an existing variable', () => {
      const state = stateWith({ env: { API_TOKEN: 'old' } })
      const result = applyCommand(state, parseCommand('export API_TOKEN=new')!)
      expect(result.state.env['API_TOKEN']).toBe('new')
    })

    it('errors when there is no = sign', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('export API_TOKEN')!)
      expect(result.error).toBe(true)
    })

    it('errors when nothing is passed', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('export')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('export API_TOKEN=prod-9f1a')!)
      expect(state.env['API_TOKEN']).toBeUndefined()
    })
  })

  it('createLinuxState returns the root directory only, cwd at root, empty processes and env', () => {
    expect(createLinuxState()).toEqual({
      filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
      cwd: '/',
      processes: {},
      env: {},
    })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `./simulator` module does not exist yet.

- [ ] **Step 3: Create `src/lib/engine/simulator.ts`**

```ts
import type { LinuxState, FileSystemEntry, ProcessEntry, ParsedCommand, CommandResult } from './filesystem'

export function createLinuxState(): LinuxState {
  return {
    filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
    cwd: '/',
    processes: {},
    env: {},
  }
}

function parentOf(path: string): string {
  if (path === '/') return '/'
  const idx = path.lastIndexOf('/')
  return idx <= 0 ? '/' : path.slice(0, idx)
}

function resolvePath(cwd: string, target: string): string {
  const stack = target.startsWith('/') ? [] : cwd.split('/').filter(Boolean)

  for (const segment of target.split('/').filter(Boolean)) {
    if (segment === '.') continue
    if (segment === '..') {
      stack.pop()
      continue
    }
    stack.push(segment)
  }

  return stack.length === 0 ? '/' : `/${stack.join('/')}`
}

const MODE_DIGIT_TO_RWX: Record<string, string> = {
  '0': '---', '1': '--x', '2': '-w-', '3': '-wx',
  '4': 'r--', '5': 'r-x', '6': 'rw-', '7': 'rwx',
}

function modeToPermissions(mode: string): string | undefined {
  if (!/^[0-7]{3}$/.test(mode)) return undefined
  return mode.split('').map((digit) => MODE_DIGIT_TO_RWX[digit]).join('')
}

function handleLs(state: LinuxState): CommandResult {
  const children = Object.keys(state.filesystem)
    .filter((path) => path !== state.cwd && parentOf(path) === state.cwd)
    .sort()

  const lines = children.map((path) => {
    const entry = state.filesystem[path]
    const name = path.slice(path.lastIndexOf('/') + 1)
    const label = entry.type === 'dir' ? `${name}/` : name
    return `${entry.permissions}  ${label}`
  })

  return { state, output: lines.join('\n') }
}

function handleCd(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.path) {
    return { state, output: 'cd: missing operand', error: true }
  }

  const target = resolvePath(state.cwd, cmd.path)
  const entry = state.filesystem[target]

  if (!entry) {
    return { state, output: `cd: ${cmd.path}: No such file or directory`, error: true }
  }
  if (entry.type !== 'dir') {
    return { state, output: `cd: ${cmd.path}: Not a directory`, error: true }
  }

  return { state: { ...state, cwd: target }, output: '' }
}

function handleCat(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.path) {
    return { state, output: 'cat: missing operand', error: true }
  }

  const target = resolvePath(state.cwd, cmd.path)
  const entry = state.filesystem[target]

  if (!entry) {
    return { state, output: `cat: ${cmd.path}: No such file or directory`, error: true }
  }
  if (entry.type !== 'file') {
    return { state, output: `cat: ${cmd.path}: Is a directory`, error: true }
  }
  if (entry.permissions[0] !== 'r') {
    return { state, output: `cat: ${cmd.path}: Permission denied`, error: true }
  }

  return { state, output: entry.content ?? '' }
}

function handleChmod(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.mode || !cmd.path) {
    return { state, output: 'chmod: missing operand', error: true }
  }

  const permissions = modeToPermissions(cmd.mode)
  if (!permissions) {
    return { state, output: `chmod: invalid mode: '${cmd.mode}'`, error: true }
  }

  const target = resolvePath(state.cwd, cmd.path)
  const entry = state.filesystem[target]
  if (!entry) {
    return { state, output: `chmod: ${cmd.path}: No such file or directory`, error: true }
  }

  const updated: FileSystemEntry = { ...entry, permissions }

  return {
    state: { ...state, filesystem: { ...state.filesystem, [target]: updated } },
    output: '',
  }
}

function handlePs(state: LinuxState): CommandResult {
  const entries = Object.entries(state.processes)
  if (entries.length === 0) return { state, output: 'No processes running.' }

  const lines = entries.map(([pid, proc]) => `${pid.padEnd(8)}${proc.name.padEnd(20)}${proc.status}`)
  return { state, output: lines.join('\n') }
}

function handleKill(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (cmd.pid === undefined) {
    return { state, output: 'kill: missing pid operand', error: true }
  }

  const key = String(cmd.pid)
  const proc = state.processes[key]
  if (!proc) {
    return { state, output: `kill: (${cmd.pid}) - No such process`, error: true }
  }
  if (proc.status === 'killed') {
    return { state, output: `kill: (${cmd.pid}) - already terminated`, error: true }
  }

  const updated: ProcessEntry = { ...proc, status: 'killed' }

  return {
    state: { ...state, processes: { ...state.processes, [key]: updated } },
    output: '',
  }
}

function handleExport(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.varName || cmd.varValue === undefined) {
    return { state, output: 'export: usage: export VAR=value', error: true }
  }

  return {
    state: { ...state, env: { ...state.env, [cmd.varName]: cmd.varValue } },
    output: '',
  }
}

export function applyCommand(state: LinuxState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'ls': return handleLs(state)
    case 'cd': return handleCd(state, cmd)
    case 'cat': return handleCat(state, cmd)
    case 'chmod': return handleChmod(state, cmd)
    case 'ps': return handlePs(state)
    case 'kill': return handleKill(state, cmd)
    case 'export': return handleExport(state, cmd)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — all `applyCommand` tests green, plus Task 2's parser tests still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add filesystem/process/env simulator (ls/cd/cat/chmod/ps/kill/export)"
```

---

## Task 4: Objectives and level registry

**Files:**
- Create: `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `LinuxState`, `LinuxVerb`, `ProcessStatus` from `../engine/filesystem` (Task 2).
- Produces: `ObjectiveCheck`, `Objective`, `Level` types; `checkObjective`, `checkAllObjectives`, `registerLevel`, `loadLevel`, `getAllLevels` — consumed by Task 5 and Task 6.

- [ ] **Step 1: Create `src/lib/game/objectives.ts`**

```ts
import type { LinuxState, LinuxVerb, ProcessStatus } from '../engine/filesystem'

export type ObjectiveCheck =
  | { type: 'cwdEquals'; path: string }
  | { type: 'commandRan'; verb: LinuxVerb }
  | { type: 'processStatus'; pid: number; status: ProcessStatus }
  | { type: 'envVar'; name: string; value: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: LinuxState
  objectives: Objective[]
  hints: string[]
}
```

- [ ] **Step 2: Write the failing tests for `levelManager`**

Create `src/lib/game/levelManager.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { LinuxState, ParsedCommand } from '../engine/filesystem'
import type { Level } from './objectives'

function baseState(overrides: Partial<LinuxState> = {}): LinuxState {
  return {
    filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
    cwd: '/',
    processes: {},
    env: {},
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('cwdEquals matches the current working directory', () => {
    const state = baseState({ cwd: '/home/user/docs' })
    expect(checkObjective({ type: 'cwdEquals', path: '/home/user/docs' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'cwdEquals', path: '/home/user' }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'ls' }]
    expect(checkObjective({ type: 'commandRan', verb: 'ls' }, baseState(), ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'cd' }, baseState(), ranCommands)).toBe(false)
  })

  it('processStatus matches the status of the given pid', () => {
    const state = baseState({ processes: { '4821': { name: 'runaway-worker', status: 'killed' } } })
    expect(checkObjective({ type: 'processStatus', pid: 4821, status: 'killed' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'processStatus', pid: 4821, status: 'running' }, state, [])).toBe(false)
  })

  it('processStatus is false when the pid does not exist', () => {
    expect(checkObjective({ type: 'processStatus', pid: 9999, status: 'killed' }, baseState(), [])).toBe(false)
  })

  it('envVar matches the name/value pair in the env map', () => {
    const state = baseState({ env: { API_TOKEN: 'prod-9f1a' } })
    expect(checkObjective({ type: 'envVar', name: 'API_TOKEN', value: 'prod-9f1a' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'envVar', name: 'API_TOKEN', value: 'wrong' }, state, [])).toBe(false)
  })

  it('envVar is false when the variable is not set', () => {
    expect(checkObjective({ type: 'envVar', name: 'API_TOKEN', value: 'prod-9f1a' }, baseState(), [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '',
      initialState: baseState(),
      objectives: [
        { description: 'a', check: { type: 'cwdEquals', path: '/' } },
        { description: 'b', check: { type: 'cwdEquals', path: '/nope' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, baseState(), [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', initialState: baseState(), objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', initialState: baseState(), objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `./levelManager` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelManager.ts`**

```ts
import type { LinuxState, ParsedCommand } from '../engine/filesystem'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: LinuxState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'cwdEquals':
      return state.cwd === check.path
    case 'commandRan':
      return ranCommands.some((cmd) => cmd.verb === check.verb)
    case 'processStatus': {
      const proc = state.processes[String(check.pid)]
      return proc?.status === check.status
    }
    case 'envVar':
      return state.env[check.name] === check.value
  }
}

export function checkAllObjectives(
  level: Level,
  state: LinuxState,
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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — all `levelManager` tests green, plus every earlier test still passing.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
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
import type { LinuxState, ParsedCommand } from '../lib/engine/filesystem'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['cd docs', 'ls'],
  'basics-02': ['chmod 644 secreto.txt', 'cat secreto.txt'],
  'basics-03': ['ps', 'kill 4821'],
  'basics-04': ['export API_TOKEN=prod-9f1a'],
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
      let state: LinuxState = level.initialState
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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `./index` module does not exist yet.

- [ ] **Step 3: Create `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "El archivo perdido",
  "description": "Alguien dejó un archivo de configuración en algún lado de tu home. Navegá con cd y listá el contenido con ls hasta encontrar la carpeta que lo tiene.",
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/fotos": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/docs": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/docs/config.txt": { "type": "file", "permissions": "rw-r--r--", "content": "puerto=8080" }
    },
    "cwd": "/home/user",
    "processes": {},
    "env": {}
  },
  "objectives": [
    { "description": "Llegá a la carpeta que tiene el archivo", "check": { "type": "cwdEquals", "path": "/home/user/docs" } },
    { "description": "Listá el contenido de esa carpeta", "check": { "type": "commandRan", "verb": "ls" } }
  ],
  "hints": ["Probá ls para ver qué hay en tu carpeta actual", "cd docs", "ls"]
}
```

- [ ] **Step 4: Create `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Permiso denegado",
  "description": "Necesitás leer secreto.txt, pero no tenés permiso de lectura. Arreglalo con chmod y después leelo con cat.",
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/secreto.txt": { "type": "file", "permissions": "---r--r--", "content": "clave=hunter2" }
    },
    "cwd": "/home/user",
    "processes": {},
    "env": {}
  },
  "objectives": [
    { "description": "Leé secreto.txt sin que te rebote el permiso", "check": { "type": "commandRan", "verb": "cat" } }
  ],
  "hints": ["cat te va a decir Permission denied", "chmod 644 secreto.txt", "cat secreto.txt"]
}
```

- [ ] **Step 5: Create `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Proceso fuera de control",
  "description": "Un proceso está consumiendo todos los recursos del sistema. Encontralo con ps y matalo con kill.",
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" }
    },
    "cwd": "/",
    "processes": {
      "512": { "name": "sshd", "status": "running" },
      "4821": { "name": "runaway-worker", "status": "running" }
    },
    "env": {}
  },
  "objectives": [
    { "description": "Terminá el proceso runaway-worker", "check": { "type": "processStatus", "pid": 4821, "status": "killed" } }
  ],
  "hints": ["Probá ps para ver los procesos activos", "kill 4821"]
}
```

- [ ] **Step 6: Create `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Variable de entorno faltante",
  "description": "La aplicación necesita la variable API_TOKEN con el valor 'prod-9f1a' para arrancar. Configurala.",
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" }
    },
    "cwd": "/",
    "processes": {},
    "env": {}
  },
  "objectives": [
    { "description": "Definí API_TOKEN con el valor prod-9f1a", "check": { "type": "envVar", "name": "API_TOKEN", "value": "prod-9f1a" } }
  ],
  "hints": ["export API_TOKEN=prod-9f1a"]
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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — `4 levels registered`, one passing test per level id, plus every earlier test still green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/levels
git commit -m "feat: add 4 basics levels with solution-verification tests"
```

---

## Task 6: Stores (game state)

**Files:**
- Create: `src/lib/stores/linux.ts`, `src/lib/stores/game.ts`
- Test: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `LinuxState`, `CommandResult`, `ParsedCommand` from `../engine/filesystem` (Task 2); `parseCommand` from `../engine/parser` (Task 2); `applyCommand`, `createLinuxState` from `../engine/simulator` (Task 3); `checkAllObjectives` from `../game/levelManager` (Task 4); `Level` from `../game/objectives` (Task 4).
- Produces: `linuxState`, `gameState`, `isLevelComplete`, `startLevel`, `executeCommand`, `setScreen` — consumed by Task 7 and Task 8.

Same store-testing convention as `oh-my-iac`/`oh-my-helm`: the orchestration layer (`game.ts`) gets its own test file since a whole-branch review of `oh-my-pipeline` flagged this exact layer as an under-tested seam in the first game that skipped it. The `clear` builtin (screen clear) is handled here, before parsing — it is a terminal convenience, not one of the 7 graded verbs, same convention as every sibling project.

- [ ] **Step 1: Create `src/lib/stores/linux.ts`**

```ts
import { writable } from 'svelte/store'
import type { LinuxState } from '../engine/filesystem'
import { createLinuxState } from '../engine/simulator'

export const linuxState = writable<LinuxState>(createLinuxState())

export function resetLinuxState(initial?: LinuxState): void {
  linuxState.set(initial ?? createLinuxState())
}
```

- [ ] **Step 2: Create `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/filesystem'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { linuxState, resetLinuxState } from './linux'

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
  resetLinuxState(level.initialState)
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
    return { state: get(linuxState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(linuxState)
  const result = applyCommand(state, cmd)
  linuxState.set(result.state)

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
import { linuxState } from './linux'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      filesystem: {
        '/': { type: 'dir', permissions: 'rwxr-xr-x' },
        '/home': { type: 'dir', permissions: 'rwxr-xr-x' },
      },
      cwd: '/',
      processes: {},
      env: {},
    },
    objectives: [{ description: 'succeed', check: { type: 'cwdEquals', path: '/home' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets linux state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('cd home')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        filesystem: {
          '/': { type: 'dir', permissions: 'rwxr-xr-x' },
          '/etc': { type: 'dir', permissions: 'rwxr-xr-x' },
        },
        cwd: '/etc',
        processes: {},
        env: {},
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(linuxState).cwd).toBe('/etc')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('cd home')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('cd nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('ls')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('ls')
  })

  it('handles the clear builtin without touching linux state', () => {
    const before = get(linuxState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(linuxState)).toEqual(before)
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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — all store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/stores
git commit -m "feat: add linux and game state stores, with orchestration tests"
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

    term.writeln('\x1b[1;36moh-my-linux\x1b[0m — Aprendé Linux y la terminal de forma interactiva')
    term.writeln('Escribí comandos reales: \x1b[1mls\x1b[0m, \x1b[1mcd\x1b[0m, \x1b[1mcat\x1b[0m, \x1b[1mchmod\x1b[0m, \x1b[1mps\x1b[0m, \x1b[1mkill\x1b[0m, \x1b[1mexport\x1b[0m.')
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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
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

No dedicated test file (leaf UI screens, same convention as sibling projects). No dashboard in this game — the terminal (`ls`/`cat`/`ps`) is the only way to inspect state, per the spec's decision to skip a visual dashboard for this MVP.

- [ ] **Step 1: Create `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'

  const levels = getAllLevels()
</script>

<div class="select-screen">
  <h1>oh-my-linux</h1>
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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — same tests as Task 6 (this task adds no `.test.ts` files).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/screens src/routes
git commit -m "feat: add level select and game screens, wire up routing"
```

---

## Task 9: Full verification and README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager (Task 4), level content (Task 5), stores (Task 6).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-linux/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-linux" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Create `README.md`**

```markdown
# oh-my-linux

Sexto juego del ecosistema oh-my-devops — aprendé Linux y la terminal jugando, con una shell simulada que acepta comandos reales.

## MVP actual

- Motor de comandos: `ls`, `cd`, `cat`, `chmod`, `ps`, `kill`, `export` — sin verbo raíz compartido, como una terminal real.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: navegación de archivos, permisos, procesos, variables de entorno.
- Solo terminal (xterm.js) — sin dashboard visual, sin editor de archivos, sin modelo de usuarios/grupos todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-linux-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add README.md
git commit -m "docs: add README for oh-my-linux MVP"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git log --oneline
git status
```

Expected: 11 commits total (spec, plan, and Tasks 1-9's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Pipes (`|`) and redirection (`>`, `>>`) — theming color in level descriptions only, not parsed syntax.
- Package management (`apt`/`yum`/etc.) — not a playable verb in this MVP.
- User/group model, `sudo` — permission checks only look at the owner bit; there is no concept of a current user.
- Creating new files/directories/processes (`touch`, `mkdir`, `rm`, `mv`, spawning processes) — the filesystem tree and process table are fixed per level; only navigation, reading, permission changes, and killing existing processes are possible.
- Editing file content — `content` is fixed, only readable via `cat`.
- Tauri, tutorial overlay, achievements, sandbox mode, save/load, level unlock progression.
- Visual dashboard — the terminal (`ls`/`cat`/`ps`) is the only inspection surface.
- Time-based/async execution — everything resolves synchronously in one command.
- Updating `gameUrl`/`gameStatus` for the `linux` node in the `oh-my-devops` hub.
