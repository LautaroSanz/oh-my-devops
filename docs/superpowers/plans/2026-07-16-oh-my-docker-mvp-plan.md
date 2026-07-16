# oh-my-docker MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a playable walking-skeleton of oh-my-docker: parse a handful of `docker` CLI commands, simulate them against an immutable in-memory state, and let a player clear 4 basic levels through a real xterm.js terminal.

**Architecture:** SvelteKit 2 + Svelte 5 SPA (no server, no Tauri), same pure-reducer engine pattern as the sibling project `oh-my-kube`: one immutable `DockerState` tree, a command parser, a dispatcher that turns `(state, command) => CommandResult` with no mutation anywhere. Levels are static JSON with declarative objective checks re-evaluated after every command.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest, `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static` (SPA fallback mode), `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-docker-mvp-design.md`

## Global Constraints

- No Tauri. Web-only SPA via `adapter-static` with `fallback: 'index.html'`.
- Command grammar is exactly 6 verbs: `run`, `ps`, `stop`, `rm`, `logs`, `images`. No `build`, no `docker-compose`, no networks/volumes.
- No persistence — no save/load, no `unlocks`/progression graph. All 4 levels are always selectable.
- No tutorial overlay, no achievements, no sandbox mode, no `ClusterView`-style visualization.
- `DockerState` updates are always immutable (spread copies, never mutate in place) — same discipline as `oh-my-kube`.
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
- Produces: a working `pnpm build` (verifies the scaffold compiles end-to-end before any engine code exists). `src/app.css` exposes the Catppuccin Mocha CSS custom properties (`--bg`, `--bg-surface`, `--bg-overlay`, `--text`, `--text-muted`, `--border`, `--green`, `--red`, `--yellow`, `--blue`, `--orange`, `--purple`) that every later component consumes.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "oh-my-docker",
  "version": "0.1.0",
  "description": "Aprendé Docker jugando — segundo juego del ecosistema oh-my-devops",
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
// sibling oh-my-kube project, minus Tauri.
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
    <title>oh-my-docker</title>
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

- [ ] **Step 11: Create `src/routes/+page.svelte`** (placeholder — real screen switch is wired in Task 8)

```svelte
<h1>oh-my-docker</h1>
```

- [ ] **Step 12: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm install
```

Expected: installs cleanly, creates `pnpm-lock.yaml` and `node_modules/`.

- [ ] **Step 13: Verify the scaffold builds**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm build
```

Expected: build succeeds, `build/index.html` is created containing `<h1>oh-my-docker</h1>`.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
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
- Produces: `DockerState`, `ImageState`, `ContainerState`, `ParsedCommand`, `CommandResult` types (consumed by every later task); `parseCommand(input: string): ParsedCommand | null`.

- [ ] **Step 1: Create `src/lib/engine/resources.ts`**

```ts
export interface ImageState {
  name: string
  tag: string
  id: string
}

export interface ContainerState {
  name: string
  image: string
  status: 'running' | 'exited'
  logs: string[]
}

export interface DockerState {
  images: Record<string, ImageState>
  containers: Record<string, ContainerState>
}

export type DockerVerb = 'run' | 'ps' | 'stop' | 'rm' | 'logs' | 'images'

export interface ParsedCommand {
  verb: DockerVerb
  name?: string
  image?: string
  flags: Record<string, string | boolean>
  args: string[]
}

export interface CommandResult {
  state: DockerState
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

  it('rejects non-docker commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('kubectl get pods')).toBeNull()
  })

  it('rejects unknown docker verbs', () => {
    expect(parseCommand('docker build .')).toBeNull()
    expect(parseCommand('docker exec web sh')).toBeNull()
  })

  it('parses docker run with --name and -d and an image', () => {
    const cmd = parseCommand('docker run --name web -d nginx')
    expect(cmd).toEqual({
      verb: 'run',
      name: 'web',
      image: 'nginx',
      flags: { name: 'web', d: true },
      args: ['nginx'],
    })
  })

  it('parses docker run without --name', () => {
    const cmd = parseCommand('docker run -d nginx')
    expect(cmd?.verb).toBe('run')
    expect(cmd?.image).toBe('nginx')
    expect(cmd?.name).toBeUndefined()
  })

  it('parses an image with an explicit tag', () => {
    const cmd = parseCommand('docker run --name web nginx:1.25')
    expect(cmd?.image).toBe('nginx:1.25')
  })

  it('parses docker ps with -a', () => {
    const cmd = parseCommand('docker ps -a')
    expect(cmd?.verb).toBe('ps')
    expect(cmd?.flags['a']).toBe(true)
  })

  it('parses docker ps without flags', () => {
    const cmd = parseCommand('docker ps')
    expect(cmd?.verb).toBe('ps')
    expect(cmd?.flags['a']).toBeUndefined()
  })

  it('parses docker stop with a container name', () => {
    const cmd = parseCommand('docker stop web')
    expect(cmd).toEqual({ verb: 'stop', name: 'web', flags: {}, args: ['web'] })
  })

  it('parses docker rm with a container name', () => {
    const cmd = parseCommand('docker rm web')
    expect(cmd?.verb).toBe('rm')
    expect(cmd?.name).toBe('web')
  })

  it('parses docker logs with a container name', () => {
    const cmd = parseCommand('docker logs web')
    expect(cmd?.verb).toBe('logs')
    expect(cmd?.name).toBe('web')
  })

  it('parses docker images with no arguments', () => {
    const cmd = parseCommand('docker images')
    expect(cmd).toEqual({ verb: 'images', flags: {}, args: [] })
  })

  it('handles quoted arguments', () => {
    const cmd = parseCommand('docker run --name "my web" nginx')
    expect(cmd?.name).toBe('my web')
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — `./parser` module does not exist yet.

- [ ] **Step 4: Create `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand, DockerVerb } from './resources'

const VALID_VERBS: ReadonlySet<string> = new Set(['run', 'ps', 'stop', 'rm', 'logs', 'images'])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'docker') return null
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

  const cmd: ParsedCommand = { verb: verb as DockerVerb, flags, args: positional }

  if (verb === 'run') {
    cmd.image = positional[0]
    if (typeof flags['name'] === 'string') cmd.name = flags['name']
  } else if (verb === 'stop' || verb === 'rm' || verb === 'logs') {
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
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — all `parseCommand` tests green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/engine/resources.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add engine types and command parser"
```

---

## Task 3: Simulator (command dispatcher)

**Files:**
- Create: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `DockerState`, `ParsedCommand`, `CommandResult` from `./resources` (Task 2); `parseCommand` from `./parser` (Task 2, used only in tests to build commands).
- Produces: `createDockerState(): DockerState`, `applyCommand(state: DockerState, cmd: ParsedCommand): CommandResult`.

- [ ] **Step 1: Write the failing tests for the simulator**

Create `src/lib/engine/simulator.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDockerState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { DockerState } from './resources'

function withImage(state: DockerState, key: string, name: string, tag: string, id: string): DockerState {
  return { ...state, images: { ...state.images, [key]: { name, tag, id } } }
}

describe('applyCommand', () => {
  let state: DockerState

  beforeEach(() => {
    state = withImage(createDockerState(), 'nginx:latest', 'nginx', 'latest', 'a1b2c3d4e5f6')
  })

  describe('run', () => {
    it('creates a running container from an existing image', () => {
      const cmd = parseCommand('docker run --name web -d nginx')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBeUndefined()
      expect(result.state.containers['web']).toEqual({
        name: 'web', image: 'nginx:latest', status: 'running', logs: [],
      })
    })

    it('errors when the image does not exist locally', () => {
      const cmd = parseCommand('docker run --name web -d redis')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBe(true)
      expect(result.output).toContain('Unable to find image')
    })

    it('errors when a container with the same name already exists', () => {
      const cmd = parseCommand('docker run --name web -d nginx')!
      const first = applyCommand(state, cmd)
      const second = applyCommand(first.state, cmd)
      expect(second.error).toBe(true)
      expect(second.output).toContain('already in use')
    })

    it('generates a name automatically when --name is not given', () => {
      const cmd = parseCommand('docker run -d nginx')!
      const result = applyCommand(state, cmd)
      const names = Object.keys(result.state.containers)
      expect(names).toHaveLength(1)
      expect(names[0].length).toBeGreaterThan(0)
    })
  })

  describe('ps', () => {
    it('lists only running containers by default', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const stopped = applyCommand(withWeb, parseCommand('docker stop web')!).state
      const result = applyCommand(stopped, parseCommand('docker ps')!)
      expect(result.output).not.toContain('web')
    })

    it('lists all containers with -a', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const stopped = applyCommand(withWeb, parseCommand('docker stop web')!).state
      const result = applyCommand(stopped, parseCommand('docker ps -a')!)
      expect(result.output).toContain('web')
    })
  })

  describe('stop', () => {
    it('marks a running container as exited', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const result = applyCommand(withWeb, parseCommand('docker stop web')!)
      expect(result.error).toBeUndefined()
      expect(result.state.containers['web'].status).toBe('exited')
    })

    it('errors when the container does not exist', () => {
      const result = applyCommand(state, parseCommand('docker stop web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such container')
    })
  })

  describe('rm', () => {
    it('removes an exited container', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const stopped = applyCommand(withWeb, parseCommand('docker stop web')!).state
      const result = applyCommand(stopped, parseCommand('docker rm web')!)
      expect(result.error).toBeUndefined()
      expect(result.state.containers['web']).toBeUndefined()
    })

    it('errors when trying to remove a running container', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const result = applyCommand(withWeb, parseCommand('docker rm web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('cannot remove a running container')
    })

    it('errors when the container does not exist', () => {
      const result = applyCommand(state, parseCommand('docker rm web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such container')
    })
  })

  describe('logs', () => {
    it('returns the container logs joined by newline', () => {
      const stateWithLogs: DockerState = {
        ...state,
        containers: { web: { name: 'web', image: 'nginx:latest', status: 'running', logs: ['line1', 'line2'] } },
      }
      const result = applyCommand(stateWithLogs, parseCommand('docker logs web')!)
      expect(result.output).toBe('line1\nline2')
    })

    it('errors when the container does not exist', () => {
      const result = applyCommand(state, parseCommand('docker logs web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such container')
    })
  })

  describe('images', () => {
    it('lists images with name and tag', () => {
      const result = applyCommand(state, parseCommand('docker images')!)
      expect(result.output).toContain('nginx')
      expect(result.output).toContain('latest')
    })
  })

  it('never mutates the input state', () => {
    const before = JSON.parse(JSON.stringify(state))
    applyCommand(state, parseCommand('docker run --name web -d nginx')!)
    expect(state).toEqual(before)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — `./simulator` module does not exist yet.

- [ ] **Step 3: Create `src/lib/engine/simulator.ts`**

```ts
import type { DockerState, ParsedCommand, CommandResult, ContainerState } from './resources'

export function createDockerState(): DockerState {
  return { images: {}, containers: {} }
}

let suffixCounter = 0

function nextContainerName(): string {
  suffixCounter++
  return `container-${suffixCounter.toString(36).padStart(5, '0').slice(-5)}`
}

function imageKey(image: string): string {
  return image.includes(':') ? image : `${image}:latest`
}

function handleRun(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.image) {
    return { state, output: '"docker run" requires at least 1 argument.', error: true }
  }

  const key = imageKey(cmd.image)
  if (!state.images[key]) {
    return { state, output: `Unable to find image '${cmd.image}' locally`, error: true }
  }

  const name = cmd.name ?? nextContainerName()
  if (state.containers[name]) {
    return {
      state,
      output: `docker: Error response from daemon: Conflict. The container name "/${name}" is already in use.`,
      error: true,
    }
  }

  const container: ContainerState = { name, image: key, status: 'running', logs: [] }

  return {
    state: { ...state, containers: { ...state.containers, [name]: container } },
    output: name,
  }
}

function handlePs(state: DockerState, cmd: ParsedCommand): CommandResult {
  const showAll = cmd.flags['a'] === true
  const containers = Object.values(state.containers).filter((c) => showAll || c.status === 'running')

  const header = 'CONTAINER ID   IMAGE           STATUS    NAMES'
  if (containers.length === 0) return { state, output: header }

  const rows = containers.map(
    (c) => `${c.name.slice(0, 12).padEnd(15)}${c.image.padEnd(16)}${(c.status === 'running' ? 'Up' : 'Exited').padEnd(10)}${c.name}`,
  )
  return { state, output: [header, ...rows].join('\n') }
}

function handleStop(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker stop" requires at least 1 argument.', error: true }

  const container = state.containers[cmd.name]
  if (!container) return { state, output: `Error: No such container: ${cmd.name}`, error: true }

  return {
    state: {
      ...state,
      containers: { ...state.containers, [cmd.name]: { ...container, status: 'exited' } },
    },
    output: cmd.name,
  }
}

function handleRm(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker rm" requires at least 1 argument.', error: true }

  const container = state.containers[cmd.name]
  if (!container) return { state, output: `Error: No such container: ${cmd.name}`, error: true }

  if (container.status === 'running') {
    return {
      state,
      output: `Error response from daemon: You cannot remove a running container ${cmd.name}. Stop the container before attempting removal or force remove`,
      error: true,
    }
  }

  const { [cmd.name]: _removed, ...rest } = state.containers
  return { state: { ...state, containers: rest }, output: cmd.name }
}

function handleLogs(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker logs" requires at least 1 argument.', error: true }

  const container = state.containers[cmd.name]
  if (!container) return { state, output: `Error: No such container: ${cmd.name}`, error: true }

  return { state, output: container.logs.join('\n') }
}

function handleImages(state: DockerState): CommandResult {
  const images = Object.values(state.images)
  const header = 'REPOSITORY   TAG      IMAGE ID'
  if (images.length === 0) return { state, output: header }

  const rows = images.map((img) => `${img.name.padEnd(13)}${img.tag.padEnd(9)}${img.id.slice(0, 12)}`)
  return { state, output: [header, ...rows].join('\n') }
}

export function applyCommand(state: DockerState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'run': return handleRun(state, cmd)
    case 'ps': return handlePs(state, cmd)
    case 'stop': return handleStop(state, cmd)
    case 'rm': return handleRm(state, cmd)
    case 'logs': return handleLogs(state, cmd)
    case 'images': return handleImages(state)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — all `applyCommand` tests green, plus the Task 2 parser tests still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add command simulator (run/ps/stop/rm/logs/images)"
```

---

## Task 4: Objectives and level registry

**Files:**
- Create: `src/lib/game/objectives.ts`
- Create: `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `DockerState`, `ParsedCommand` from `../engine/resources` (Task 2).
- Produces: `ObjectiveCheck`, `Objective`, `Level` types; `checkObjective(check, state, ranCommands): boolean`, `checkAllObjectives(level, state, ranCommands): boolean[]`, `registerLevel(level)`, `loadLevel(id)`, `getAllLevels()` — all consumed by Task 5 (level content) and Task 6 (stores).

- [ ] **Step 1: Create `src/lib/game/objectives.ts`**

```ts
import type { DockerState, DockerVerb } from '../engine/resources'

export type ObjectiveCheck =
  | { type: 'containerRunning'; name: string }
  | { type: 'containerNotExists'; name: string }
  | { type: 'containerCount'; status?: 'running' | 'exited'; count: number }
  | { type: 'imageExists'; name: string }
  | { type: 'commandRan'; verb: DockerVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: DockerState
  objectives: Objective[]
  hints: string[]
}
```

- [ ] **Step 2: Write the failing tests for `levelManager`**

Create `src/lib/game/levelManager.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { DockerState, ParsedCommand } from '../engine/resources'
import type { Level } from './objectives'

const emptyState: DockerState = { images: {}, containers: {} }

describe('checkObjective', () => {
  it('containerRunning is true when the container exists and is running', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'running', logs: [] } },
    }
    expect(checkObjective({ type: 'containerRunning', name: 'web' }, state, [])).toBe(true)
  })

  it('containerRunning is false when the container is exited', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'exited', logs: [] } },
    }
    expect(checkObjective({ type: 'containerRunning', name: 'web' }, state, [])).toBe(false)
  })

  it('containerRunning is false when the container does not exist', () => {
    expect(checkObjective({ type: 'containerRunning', name: 'web' }, emptyState, [])).toBe(false)
  })

  it('containerNotExists is true when the container was removed', () => {
    expect(checkObjective({ type: 'containerNotExists', name: 'web' }, emptyState, [])).toBe(true)
  })

  it('containerNotExists is false when the container still exists', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'running', logs: [] } },
    }
    expect(checkObjective({ type: 'containerNotExists', name: 'web' }, state, [])).toBe(false)
  })

  it('containerCount matches total containers when no status filter is given', () => {
    const state: DockerState = {
      images: {},
      containers: {
        a: { name: 'a', image: 'nginx:latest', status: 'running', logs: [] },
        b: { name: 'b', image: 'nginx:latest', status: 'exited', logs: [] },
      },
    }
    expect(checkObjective({ type: 'containerCount', count: 2 }, state, [])).toBe(true)
  })

  it('containerCount filters by status when given', () => {
    const state: DockerState = {
      images: {},
      containers: {
        a: { name: 'a', image: 'nginx:latest', status: 'running', logs: [] },
        b: { name: 'b', image: 'nginx:latest', status: 'exited', logs: [] },
      },
    }
    expect(checkObjective({ type: 'containerCount', status: 'running', count: 1 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'containerCount', status: 'running', count: 2 }, state, [])).toBe(false)
  })

  it('imageExists checks by image name across any tag', () => {
    const state: DockerState = {
      images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc123' } },
      containers: {},
    }
    expect(checkObjective({ type: 'imageExists', name: 'nginx' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'imageExists', name: 'redis' }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'logs', name: 'web', flags: {}, args: [] }]
    expect(checkObjective({ type: 'commandRan', verb: 'logs' }, emptyState, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'web' }, emptyState, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'cache' }, emptyState, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'ps' }, emptyState, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level',
      title: 'Test',
      description: '',
      initialState: emptyState,
      objectives: [
        { description: 'a', check: { type: 'containerNotExists', name: 'web' } },
        { description: 'b', check: { type: 'containerRunning', name: 'web' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, emptyState, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test',
      title: 'Registry Test',
      description: '',
      initialState: emptyState,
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
      initialState: emptyState,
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
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — `./levelManager` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelManager.ts`**

```ts
import type { DockerState, ParsedCommand } from '../engine/resources'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: DockerState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'containerRunning':
      return state.containers[check.name]?.status === 'running'
    case 'containerNotExists':
      return !(check.name in state.containers)
    case 'containerCount': {
      const containers = Object.values(state.containers).filter(
        (c) => !check.status || c.status === check.status,
      )
      return containers.length === check.count
    }
    case 'imageExists':
      return Object.values(state.images).some((img) => img.name === check.name)
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: DockerState,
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
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — all `levelManager` tests green, plus every earlier test still passing.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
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
- Produces: `registerAllLevels(): void` — consumed by Task 6 (`+layout.svelte` calls it once at app start) and Task 8 (`LevelSelect.svelte` calls `getAllLevels()` after registration).

- [ ] **Step 1: Write the failing integration test**

Create `src/levels/index.test.ts` first. This is the regression guard that the level content (written in later steps) actually satisfies its own objectives when solved with the listed hints:

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { DockerState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['docker run --name web -d nginx'],
  'basics-02': ['docker run --name web -d nginx'],
  'basics-03': ['docker stop web', 'docker rm web'],
  'basics-04': ['docker logs web'],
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
      let state: DockerState = level.initialState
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
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — `./index` module (in `src/levels/`) does not exist yet, so `src/levels/index.test.ts` cannot even import it.

- [ ] **Step 3: Create `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Tu primer contenedor",
  "description": "Corré un contenedor a partir de la imagen nginx que ya está disponible.",
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": {}
  },
  "objectives": [
    { "description": "Corré un contenedor llamado 'web' con la imagen nginx", "check": { "type": "containerRunning", "name": "web" } }
  ],
  "hints": [
    "Probá docker run",
    "Usá --name para ponerle nombre",
    "docker run --name web -d nginx"
  ]
}
```

- [ ] **Step 4: Create `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Listar contenedores",
  "description": "Ya tenés un contenedor de cache corriendo. Corré uno más y confirmá con docker ps que hay 2 corriendo.",
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": { "cache": { "name": "cache", "image": "redis:latest", "status": "running", "logs": [] } }
  },
  "objectives": [
    { "description": "Tené 2 contenedores corriendo", "check": { "type": "containerCount", "status": "running", "count": 2 } }
  ],
  "hints": [
    "Ya hay un contenedor corriendo (cache) — correlo con docker ps para verlo",
    "docker run --name web -d nginx",
    "Confirmá con docker ps que ahora hay 2"
  ]
}
```

- [ ] **Step 5: Create `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Parar y borrar",
  "description": "El contenedor 'web' ya no hace falta. Parálo y borralo.",
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": { "web": { "name": "web", "image": "nginx:latest", "status": "running", "logs": [] } }
  },
  "objectives": [
    { "description": "Parná y borrá el contenedor 'web'", "check": { "type": "containerNotExists", "name": "web" } }
  ],
  "hints": [
    "Un contenedor corriendo no se puede borrar directamente",
    "docker stop web",
    "docker rm web"
  ]
}
```

- [ ] **Step 6: Create `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Ver logs",
  "description": "Algo anda raro con 'web'. Revisá sus logs.",
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": {
      "web": {
        "name": "web",
        "image": "nginx:latest",
        "status": "running",
        "logs": ["Starting nginx...", "nginx started on port 80", "Ready to accept connections"]
      }
    }
  },
  "objectives": [
    { "description": "Mirá los logs del contenedor 'web'", "check": { "type": "commandRan", "verb": "logs", "name": "web" } }
  ],
  "hints": [
    "Probá docker logs",
    "docker logs web"
  ]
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
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — `4 levels registered`, and one passing test per level id (`solving basics-01 satisfies all its objectives`, etc.), plus every earlier test still green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/levels
git commit -m "feat: add 4 basics levels with solution-verification tests"
```

---

## Task 6: Stores (game state)

**Files:**
- Create: `src/lib/stores/docker.ts`
- Create: `src/lib/stores/game.ts`

**Interfaces:**
- Consumes: `DockerState`, `CommandResult`, `ParsedCommand` from `../engine/resources` (Task 2); `parseCommand` from `../engine/parser` (Task 2); `applyCommand`, `createDockerState` from `../engine/simulator` (Task 3); `checkAllObjectives` from `../game/levelManager` (Task 4); `Level` from `../game/objectives` (Task 4).
- Produces: `dockerState` (Svelte store), `gameState` (Svelte store), `isLevelComplete` (derived store), `startLevel(level: Level): void`, `executeCommand(input: string): CommandResult | null`, `setScreen(screen: GameScreen): void` — all consumed by Task 7 (Terminal) and Task 8 (screens).

No dedicated test file for this task: it is thin orchestration glue over already-tested pure functions (parser/simulator/levelManager), matching the same choice made in the sibling `oh-my-kube` project (its equivalent `stores/game.ts` has no direct unit test either — the logic it wires together is what's tested).

- [ ] **Step 1: Create `src/lib/stores/docker.ts`**

```ts
import { writable } from 'svelte/store'
import type { DockerState } from '../engine/resources'
import { createDockerState } from '../engine/simulator'

export const dockerState = writable<DockerState>(createDockerState())

export function resetDockerState(initial?: DockerState): void {
  dockerState.set(initial ?? createDockerState())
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
import { dockerState, resetDockerState } from './docker'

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
  resetDockerState(level.initialState)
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
    return { state: get(dockerState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(dockerState)
  const result = applyCommand(state, cmd)
  dockerState.set(result.state)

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
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — same test count as after Task 5 (this task adds no new `.test.ts` files).

- [ ] **Step 4: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/stores
git commit -m "feat: add docker and game state stores"
```

---

## Task 7: Terminal component

**Files:**
- Create: `src/components/Terminal.svelte`

**Interfaces:**
- Consumes: `executeCommand` from `../lib/stores/game` (Task 6).
- Produces: a `<Terminal />` component exposing `typeCommand(command: string): void` via `bind:this` — consumed by Task 8 (`Game.svelte`, even though the MVP doesn't call it from anywhere yet; kept for parity with `oh-my-kube` and future tutorial work per the spec's "Fuera de alcance").

No dedicated test file: xterm.js requires a real DOM/canvas surface, and the sibling `oh-my-kube` project does not unit-test its equivalent `Terminal.svelte` either — it is exercised manually (Task 9's build/dev verification) and through the `executeCommand` unit tests already covering everything it calls into.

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

    term.writeln('\x1b[1;36moh-my-docker\x1b[0m — Aprendé Docker de forma interactiva')
    term.writeln('Escribí \x1b[1mdocker\x1b[0m para interactuar con los contenedores.')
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
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/components/Terminal.svelte
git commit -m "feat: add xterm.js terminal component"
```

---

## Task 8: Screens and routing

**Files:**
- Create: `src/screens/LevelSelect.svelte`
- Create: `src/screens/Game.svelte`
- Modify: `src/routes/+layout.svelte`
- Modify: `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `getAllLevels` from `../lib/game/levelManager` (Task 4); `registerAllLevels` from `../levels` (Task 5); `gameState`, `isLevelComplete`, `startLevel`, `setScreen` from `../lib/stores/game` (Task 6); `Terminal` component (Task 7).
- Produces: the complete playable app — no further tasks consume this task's output directly (Task 9 only verifies it).

No dedicated test file: these are the leaf UI screens, matching the same no-component-tests convention already established in `oh-my-kube` (see Task 6/7 notes) and confirmed in the approved spec's testing section.

- [ ] **Step 1: Create `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'

  const levels = getAllLevels()
</script>

<div class="select-screen">
  <h1>oh-my-docker</h1>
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
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — same tests as Task 6 (this task adds no `.test.ts` files, only UI).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/screens src/routes
git commit -m "feat: add level select and game screens, wire up routing"
```

---

## Task 9: Full verification and README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager (Task 4), level content solutions (Task 5).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm build
```

Expected: build succeeds. Verify the built SPA entry point exists and references the app bundle:

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-docker/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-docker" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Create `README.md`**

```markdown
# oh-my-docker

Segundo juego del ecosistema [oh-my-devops](https://github.com/) — aprendé Docker jugando, en una terminal simulada.

## MVP actual

- Motor de comandos: `docker run`, `ps`, `stop`, `rm`, `logs`, `images`.
- 4 niveles básicos con objetivos declarativos, sin guardado de progreso.
- Sin Tauri por ahora — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-docker-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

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
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add README.md
git commit -m "docs: add README for oh-my-docker MVP"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git log --oneline
git status
```

Expected: 10 commits total (spec, plan, and Tasks 1-9's `chore`/`feat`/`docs` commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Tauri packaging.
- Tutorial overlay, achievements, sandbox mode, save/load, level unlock progression.
- `docker build`/Dockerfile parsing, `docker-compose`, networks, volumes.
- Any visualization beyond the objectives checklist (no `ClusterView`-style diagram).
- Updating `gameUrl`/`gameStatus` for the `docker` node in the `oh-my-devops` hub (depends on a deploy decision, tracked separately in that repo's `docs/Roadmap.md`).
