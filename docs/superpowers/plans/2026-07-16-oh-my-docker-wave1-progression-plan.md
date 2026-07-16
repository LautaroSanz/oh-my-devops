# oh-my-docker Wave 1 (Progresión y enganche) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the `oh-my-docker` MVP (4 "basics" levels, no persistence) into a game with real progression: achievements, localStorage save/load, star/score scoring, 4 harder "challenges" levels, a category-based unlock rule, and a one-time onboarding carousel. Also fix the transversal type-safety finding: level JSON is currently force-cast via `as unknown as Level` with zero runtime validation.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-docker-wave1-progression-design.md`
**Reference implementation (pattern source, not shared code — polyrepo):** `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/levels/challenges/*`, `src/screens/Onboarding.svelte`).

## Global Constraints

- **Scope: progression/engagement only.** No visual dashboard, no live config editor, no new domain depth beyond the 3 minimal verbs needed for the stats this ola explicitly asks for (`build`, `volume create`, `compose up` — no Dockerfile parsing, no compose YAML, no networks).
- **Fully deterministic.** No `Math.random`, no `Date.now()`/timers anywhere (including scoring — no time bonus, per the spec's decision 4). Fake IDs use module-level incrementing counters, same pattern as the existing `nextContainerName`.
- **Immutable state.** Every `DockerState`/`PlayerSave` update is a new object (spread), never mutated in place — same discipline as the MVP.
- **No Tauri.** `saveProgress`/`loadProgress` write straight to `localStorage`, synchronously — this repo never had Tauri and this wave doesn't add it.
- **Every step that changes code shows the complete resulting file — no partial diffs, no "similar to Task N".**
- **`pnpm check` (svelte-check) is only asserted "0 ERRORS 0 WARNINGS" at points where every touched file's shape is actually fully aligned** — from Task 4 onward (Tasks 1-3 run `pnpm test` only). Task 4 is the first such checkpoint: `objectives.ts`, `levelManager.ts`, and `levelManager.test.ts` all move to the new `Level` shape together in that one task, and `src/levels/index.ts` still uses the old `as unknown as Level` cast at that point (fixed in Task 8), which bypasses type-checking entirely and so cannot fail the check.

---

## Task 1: Test tooling — jsdom environment

**Files:**
- Modify: `package.json`
- Modify: `vitest.config.ts`

**Why:** Task 7 (`player.ts`) tests read/write `localStorage`, which does not exist as a global in plain Node — it needs a DOM-like test environment. `oh-my-kube` already solved this the same way (`environment: 'jsdom'` + `jsdom` devDependency).

- [ ] **Step 1: Modify `package.json`** (add `jsdom` to `devDependencies`, alphabetically placed)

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
    "jsdom": "^29.1.1",
    "svelte": "^5.56.4",
    "svelte-check": "^4.0.0",
    "typescript": "~5.6.3",
    "vite": "^6.4.3",
    "vitest": "^4.1.9"
  }
}
```

- [ ] **Step 2: Modify `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
})
```

- [ ] **Step 3: Install**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm install
```

Expected: installs cleanly, `jsdom` added to `pnpm-lock.yaml`.

- [ ] **Step 4: Run the full test suite to confirm nothing broke**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — same tests as before (no new ones yet), now running under `jsdom`.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add package.json vitest.config.ts pnpm-lock.yaml
git commit -m "chore: add jsdom test environment for upcoming localStorage-backed tests"
```

---

## Task 2: Engine types + parser — `build`, `volume create`, `compose up`

**Files:**
- Modify: `src/lib/engine/resources.ts`
- Modify: `src/lib/engine/parser.ts`
- Modify: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `VolumeState`, `ComposeService` types; `DockerState.volumes`; `DockerVerb` gains `'build' | 'volumeCreate' | 'composeUp'`; `parseCommand` recognizes the 3 new verb forms.

- [ ] **Step 1: Modify `src/lib/engine/resources.ts`**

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

export interface VolumeState {
  name: string
}

export interface DockerState {
  images: Record<string, ImageState>
  containers: Record<string, ContainerState>
  volumes: Record<string, VolumeState>
}

// A service pre-declared by a level's "compose file" — no real YAML parsing,
// this is baked directly into the level JSON, same idea as `manifests` in
// the sibling oh-my-kube project for `kubectl apply -f`.
export interface ComposeService {
  name: string
  image: string
}

export type DockerVerb =
  | 'run'
  | 'ps'
  | 'stop'
  | 'rm'
  | 'logs'
  | 'images'
  | 'build'
  | 'volumeCreate'
  | 'composeUp'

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

- [ ] **Step 2: Modify `src/lib/engine/parser.test.ts`** (remove the now-stale "build is unknown" assertion, add coverage for the 3 new verb forms)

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

  describe('docker build', () => {
    it('parses build with -t and a context', () => {
      const cmd = parseCommand('docker build -t miapp:1.0 .')
      expect(cmd).toEqual({
        verb: 'build',
        image: 'miapp:1.0',
        flags: { t: 'miapp:1.0' },
        args: ['.'],
      })
    })

    it('parses build with --tag', () => {
      const cmd = parseCommand('docker build --tag miapp .')
      expect(cmd?.verb).toBe('build')
      expect(cmd?.image).toBe('miapp')
    })

    it('has no image when -t/--tag is missing', () => {
      const cmd = parseCommand('docker build .')
      expect(cmd?.verb).toBe('build')
      expect(cmd?.image).toBeUndefined()
    })
  })

  describe('docker volume create', () => {
    it('parses volume create with a name', () => {
      const cmd = parseCommand('docker volume create db-data')
      expect(cmd).toEqual({
        verb: 'volumeCreate',
        name: 'db-data',
        flags: {},
        args: ['db-data'],
      })
    })

    it('rejects unknown volume subcommands', () => {
      expect(parseCommand('docker volume ls')).toBeNull()
    })
  })

  describe('docker compose up', () => {
    it('parses compose up with no arguments', () => {
      const cmd = parseCommand('docker compose up')
      expect(cmd).toEqual({ verb: 'composeUp', flags: {}, args: [] })
    })

    it('rejects unknown compose subcommands', () => {
      expect(parseCommand('docker compose down')).toBeNull()
    })
  })
})
```

- [ ] **Step 3: Run tests to verify the new ones fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — the `build`/`volume create`/`compose up` tests fail because `parser.ts` doesn't recognize those verbs yet (and the two-word forms return `null` instead of a parsed command).

- [ ] **Step 4: Modify `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand, DockerVerb } from './resources'

const SINGLE_WORD_VERBS: ReadonlySet<string> = new Set([
  'run',
  'ps',
  'stop',
  'rm',
  'logs',
  'images',
  'build',
])

// Short flags that take a value (e.g. "-t myapp:1.0"), as opposed to boolean
// short flags like "-d" or "-a" which never consume the next token.
const VALUE_SHORT_FLAGS: ReadonlySet<string> = new Set(['t'])

interface VerbMatch {
  verb: DockerVerb
  nextIndex: number
}

function matchVerb(tokens: string[]): VerbMatch | null {
  const first = tokens[1]

  if (first === 'volume' && tokens[2] === 'create') return { verb: 'volumeCreate', nextIndex: 3 }
  if (first === 'compose' && tokens[2] === 'up') return { verb: 'composeUp', nextIndex: 3 }
  if (SINGLE_WORD_VERBS.has(first)) return { verb: first as DockerVerb, nextIndex: 2 }

  return null
}

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'docker') return null
  if (tokens.length < 2) return null

  const match = matchVerb(tokens)
  if (!match) return null

  const { verb } = match
  const flags: Record<string, string | boolean> = {}
  const positional: string[] = []

  let i = match.nextIndex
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
      const chars = token.slice(1)
      const isValueFlag =
        chars.length === 1 &&
        VALUE_SHORT_FLAGS.has(chars) &&
        i + 1 < tokens.length &&
        !tokens[i + 1].startsWith('-')

      if (isValueFlag) {
        flags[chars] = tokens[++i]
      } else {
        for (const ch of chars) flags[ch] = true
      }
      i++
      continue
    }

    positional.push(token)
    i++
  }

  const cmd: ParsedCommand = { verb, flags, args: positional }

  if (verb === 'run') {
    cmd.image = positional[0]
    if (typeof flags['name'] === 'string') cmd.name = flags['name']
  } else if (verb === 'stop' || verb === 'rm' || verb === 'logs') {
    cmd.name = positional[0]
  } else if (verb === 'build') {
    const tag = flags['t'] ?? flags['tag']
    if (typeof tag === 'string') cmd.image = tag
  } else if (verb === 'volumeCreate') {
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

Expected: PASS — all `parseCommand` tests green, including the 3 new describe blocks.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/engine/resources.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: extend engine types and parser with build/volume create/compose up"
```

---

## Task 3: Simulator — `handleBuild`, `handleVolumeCreate`, `handleComposeUp`

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Modify: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `ComposeService` from `./resources` (Task 2).
- Produces: `applyCommand(state, cmd, composeServices?)` — the 3rd parameter is new and optional (defaults to `[]`), so every existing 2-arg call site keeps compiling untouched.

- [ ] **Step 1: Modify `src/lib/engine/simulator.test.ts`** (append new describe blocks; existing ones are untouched)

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

  describe('build', () => {
    it('creates a new image from -t', () => {
      const cmd = parseCommand('docker build -t miapp:1.0 .')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBeUndefined()
      expect(result.state.images['miapp:1.0']).toMatchObject({ name: 'miapp', tag: '1.0' })
      expect(result.state.images['miapp:1.0'].id.length).toBeGreaterThan(0)
    })

    it('defaults to the "latest" tag when none is given', () => {
      const cmd = parseCommand('docker build -t miapp .')!
      const result = applyCommand(state, cmd)
      expect(result.state.images['miapp:latest']).toBeDefined()
    })

    it('errors when -t/--tag is missing', () => {
      const cmd = parseCommand('docker build .')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBe(true)
      expect(result.output).toContain('requires a tag')
    })
  })

  describe('volume create', () => {
    it('creates a new volume', () => {
      const cmd = parseCommand('docker volume create db-data')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBeUndefined()
      expect(result.state.volumes['db-data']).toEqual({ name: 'db-data' })
    })

    it('is idempotent when the volume already exists', () => {
      const cmd = parseCommand('docker volume create db-data')!
      const first = applyCommand(state, cmd)
      const second = applyCommand(first.state, cmd)
      expect(second.error).toBeUndefined()
      expect(Object.keys(second.state.volumes)).toEqual(['db-data'])
    })

    it('errors when no name is given', () => {
      const cmd = parseCommand('docker volume create')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBe(true)
    })
  })

  describe('compose up', () => {
    const services = [
      { name: 'api', image: 'myapi:latest' },
      { name: 'db', image: 'postgres:16' },
    ]

    it('starts every service defined for the level', () => {
      const cmd = parseCommand('docker compose up')!
      const result = applyCommand(state, cmd, services)
      expect(result.error).toBeUndefined()
      expect(result.state.containers['api'].status).toBe('running')
      expect(result.state.containers['db'].status).toBe('running')
    })

    it('errors when no compose services are defined for the level', () => {
      const cmd = parseCommand('docker compose up')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBe(true)
    })
  })

  describe('createDockerState', () => {
    it('includes an empty volumes bucket', () => {
      expect(createDockerState().volumes).toEqual({})
    })
  })

  it('never mutates the input state', () => {
    const before = JSON.parse(JSON.stringify(state))
    applyCommand(state, parseCommand('docker run --name web -d nginx')!)
    expect(state).toEqual(before)
  })
})
```

- [ ] **Step 2: Run tests to verify the new ones fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — `build`/`volume create`/`compose up` describe blocks fail (`applyCommand` doesn't handle those verbs yet — `cmd.verb` falls through the switch with no matching case, returning `undefined`).

- [ ] **Step 3: Modify `src/lib/engine/simulator.ts`**

```ts
import type { DockerState, ParsedCommand, CommandResult, ContainerState, ComposeService } from './resources'

export function createDockerState(): DockerState {
  return { images: {}, containers: {}, volumes: {} }
}

let containerCounter = 0
let imageIdCounter = 0

function nextContainerName(): string {
  containerCounter++
  return `container-${containerCounter.toString(36).padStart(5, '0').slice(-5)}`
}

function nextImageId(): string {
  imageIdCounter++
  return imageIdCounter.toString(16).padStart(12, '0')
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

function handleBuild(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.image) {
    return { state, output: '"docker build" requires a tag: use -t <name>:<tag>', error: true }
  }

  const key = imageKey(cmd.image)
  const [name, tag] = key.split(':')
  const id = nextImageId()

  return {
    state: { ...state, images: { ...state.images, [key]: { name, tag, id } } },
    output: `Successfully built ${id}\nSuccessfully tagged ${key}`,
  }
}

function handleVolumeCreate(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"docker volume create" requires at least 1 argument.', error: true }
  }

  return {
    state: { ...state, volumes: { ...state.volumes, [cmd.name]: { name: cmd.name } } },
    output: cmd.name,
  }
}

function handleComposeUp(state: DockerState, composeServices: ComposeService[]): CommandResult {
  if (composeServices.length === 0) {
    return { state, output: 'no configuration file provided: not found', error: true }
  }

  let containers = { ...state.containers }
  const lines: string[] = []

  for (const service of composeServices) {
    containers = {
      ...containers,
      [service.name]: { name: service.name, image: service.image, status: 'running', logs: [] },
    }
    lines.push(`Creating ${service.name} ... done`)
  }

  return { state: { ...state, containers }, output: lines.join('\n') }
}

export function applyCommand(
  state: DockerState,
  cmd: ParsedCommand,
  composeServices: ComposeService[] = [],
): CommandResult {
  switch (cmd.verb) {
    case 'run': return handleRun(state, cmd)
    case 'ps': return handlePs(state, cmd)
    case 'stop': return handleStop(state, cmd)
    case 'rm': return handleRm(state, cmd)
    case 'logs': return handleLogs(state, cmd)
    case 'images': return handleImages(state)
    case 'build': return handleBuild(state, cmd)
    case 'volumeCreate': return handleVolumeCreate(state, cmd)
    case 'composeUp': return handleComposeUp(state, composeServices)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — all `applyCommand` tests green, including `build`/`volume create`/`compose up`.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add build/volume create/compose up handlers to the simulator"
```

---

## Task 4: Level/Objective types + runtime validation guard

**Files:**
- Modify: `src/lib/game/objectives.ts`
- Modify: `src/lib/game/levelManager.ts`
- Modify: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `ComposeService` from `../engine/resources` (Task 2).
- Produces: `LevelCategory`, extended `Level` (`category`, `difficulty`, `maxCommands`, `composeServices`), extended `LevelProgress` (`bestCommands`), `volumeExists` objective check, and `validateLevel(data: unknown): Level` — a hand-written runtime type guard consumed by Task 8 (`src/levels/index.ts`, replacing `as unknown as Level`).

This task fixes the transversal type-safety finding from the last review: levels are authored as JSON and currently force-cast with zero runtime validation. `validateLevel` checks every required field/enum value and throws (after `console.error` naming the level id and the invalid field) instead of silently miscasting.

- [ ] **Step 1: Modify `src/lib/game/objectives.ts`**

```ts
import type { DockerState, DockerVerb, ComposeService } from '../engine/resources'

export type LevelCategory = 'basics' | 'challenges'

export type ObjectiveCheck =
  | { type: 'containerRunning'; name: string }
  | { type: 'containerNotExists'; name: string }
  | { type: 'containerCount'; status?: 'running' | 'exited'; count: number }
  | { type: 'imageExists'; name: string }
  | { type: 'commandRan'; verb: DockerVerb; name?: string }
  | { type: 'volumeExists'; name: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  difficulty: 1 | 2 | 3
  initialState: DockerState
  objectives: Objective[]
  hints: string[]
  maxCommands?: number
  composeServices?: ComposeService[]
}

export interface LevelProgress {
  completed: boolean
  stars: number
  bestCommands?: number
  hintsUsed: number
}
```

- [ ] **Step 2: Rewrite `src/lib/game/levelManager.test.ts`** with the new required `Level` fields plus new `checkObjective`/`validateLevel` coverage

```ts
import { describe, it, expect, vi } from 'vitest'
import {
  checkObjective,
  checkAllObjectives,
  registerLevel,
  loadLevel,
  getAllLevels,
  validateLevel,
} from './levelManager'
import type { DockerState, ParsedCommand } from '../engine/resources'
import type { Level } from './objectives'

const emptyState: DockerState = { images: {}, containers: {}, volumes: {} }

describe('checkObjective', () => {
  it('containerRunning is true when the container exists and is running', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'running', logs: [] } },
      volumes: {},
    }
    expect(checkObjective({ type: 'containerRunning', name: 'web' }, state, [])).toBe(true)
  })

  it('containerRunning is false when the container is exited', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'exited', logs: [] } },
      volumes: {},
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
      volumes: {},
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
      volumes: {},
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
      volumes: {},
    }
    expect(checkObjective({ type: 'containerCount', status: 'running', count: 1 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'containerCount', status: 'running', count: 2 }, state, [])).toBe(false)
  })

  it('imageExists checks by image name across any tag', () => {
    const state: DockerState = {
      images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc123' } },
      containers: {},
      volumes: {},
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

  it('volumeExists is true when the volume exists', () => {
    const state: DockerState = { images: {}, containers: {}, volumes: { 'db-data': { name: 'db-data' } } }
    expect(checkObjective({ type: 'volumeExists', name: 'db-data' }, state, [])).toBe(true)
  })

  it('volumeExists is false when the volume does not exist', () => {
    expect(checkObjective({ type: 'volumeExists', name: 'db-data' }, emptyState, [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level',
      title: 'Test',
      description: '',
      category: 'basics',
      difficulty: 1,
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
      category: 'basics',
      difficulty: 1,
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
      category: 'basics',
      difficulty: 1,
      initialState: emptyState,
      objectives: [],
      hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})

describe('validateLevel', () => {
  const validLevel = {
    id: 'valid-01',
    title: 'Valid',
    description: 'desc',
    category: 'basics',
    difficulty: 1,
    initialState: { images: {}, containers: {}, volumes: {} },
    objectives: [{ description: 'x', check: { type: 'containerRunning', name: 'web' } }],
    hints: [],
  }

  it('returns the level unchanged when valid', () => {
    expect(validateLevel(validLevel)).toEqual(validLevel)
  })

  it('throws when "id" is missing', () => {
    const { id: _id, ...rest } = validLevel
    expect(() => validateLevel(rest)).toThrow(/id/)
  })

  it('throws when "category" is not a known value', () => {
    expect(() => validateLevel({ ...validLevel, category: 'bogus' })).toThrow(/category/)
  })

  it('throws when "difficulty" is out of range', () => {
    expect(() => validateLevel({ ...validLevel, difficulty: 7 })).toThrow(/difficulty/)
  })

  it('throws when "initialState.volumes" is missing', () => {
    const bad = { ...validLevel, initialState: { images: {}, containers: {} } }
    expect(() => validateLevel(bad)).toThrow(/volumes/)
  })

  it('throws when objectives is empty', () => {
    expect(() => validateLevel({ ...validLevel, objectives: [] })).toThrow(/objectives/)
  })

  it('throws when an objective check has an unknown type', () => {
    const bad = { ...validLevel, objectives: [{ description: 'x', check: { type: 'bogus' } }] }
    expect(() => validateLevel(bad)).toThrow(/check\.type/)
  })

  it('throws when the input is not an object at all', () => {
    expect(() => validateLevel('not a level')).toThrow()
    expect(() => validateLevel(null)).toThrow()
  })

  it('logs the level id via console.error before throwing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => validateLevel({ ...validLevel, category: 'bogus' })).toThrow()
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('valid-01'))
    spy.mockRestore()
  })
})
```

- [ ] **Step 3: Run tests to verify the new ones fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — `volumeExists` case isn't handled by `checkObjective` yet, and `validateLevel` doesn't exist yet (import error).

- [ ] **Step 4: Modify `src/lib/game/levelManager.ts`**

```ts
import type { DockerState, ParsedCommand } from '../engine/resources'
import type { Level, ObjectiveCheck, LevelCategory } from './objectives'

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
    case 'volumeExists':
      return check.name in state.volumes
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

// --- Runtime validation guard -------------------------------------------
//
// Level content is authored as JSON and loaded with a plain `import`, so
// there is no compile-time guarantee that a given file actually matches the
// `Level` interface. `validateLevel` is a hand-written type guard (no new
// dependency, no schema library) that checks every required field and enum
// value at registration time and throws — after logging the offending level
// id + the list of invalid fields — instead of letting a malformed level
// silently masquerade as valid via `as unknown as Level`.

const VALID_CATEGORIES: ReadonlySet<LevelCategory> = new Set(['basics', 'challenges'])
const VALID_DIFFICULTIES: ReadonlySet<number> = new Set([1, 2, 3])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'containerRunning',
  'containerNotExists',
  'containerCount',
  'imageExists',
  'commandRan',
  'volumeExists',
])

function collectLevelErrors(data: unknown): string[] {
  if (typeof data !== 'object' || data === null) return ['level is not an object']

  const level = data as Record<string, unknown>
  const errors: string[] = []

  if (typeof level.id !== 'string' || level.id.length === 0) {
    errors.push('missing or invalid "id" (must be a non-empty string)')
  }
  if (typeof level.title !== 'string' || level.title.length === 0) {
    errors.push('missing or invalid "title" (must be a non-empty string)')
  }
  if (typeof level.description !== 'string') {
    errors.push('missing or invalid "description" (must be a string)')
  }
  if (typeof level.category !== 'string' || !VALID_CATEGORIES.has(level.category as LevelCategory)) {
    errors.push(`invalid "category" (must be one of: ${[...VALID_CATEGORIES].join(', ')})`)
  }
  if (typeof level.difficulty !== 'number' || !VALID_DIFFICULTIES.has(level.difficulty)) {
    errors.push('invalid "difficulty" (must be 1, 2, or 3)')
  }

  if (typeof level.initialState !== 'object' || level.initialState === null) {
    errors.push('missing or invalid "initialState" (must be an object)')
  } else {
    const state = level.initialState as Record<string, unknown>
    if (typeof state.images !== 'object' || state.images === null) {
      errors.push('"initialState.images" must be an object')
    }
    if (typeof state.containers !== 'object' || state.containers === null) {
      errors.push('"initialState.containers" must be an object')
    }
    if (typeof state.volumes !== 'object' || state.volumes === null) {
      errors.push('"initialState.volumes" must be an object')
    }
  }

  if (!Array.isArray(level.objectives) || level.objectives.length === 0) {
    errors.push('"objectives" must be a non-empty array')
  } else {
    level.objectives.forEach((obj, index) => {
      if (typeof obj !== 'object' || obj === null) {
        errors.push(`"objectives[${index}]" is not an object`)
        return
      }
      const objective = obj as Record<string, unknown>
      if (typeof objective.description !== 'string') {
        errors.push(`"objectives[${index}].description" must be a string`)
      }
      if (typeof objective.check !== 'object' || objective.check === null) {
        errors.push(`"objectives[${index}].check" must be an object`)
      } else {
        const check = objective.check as Record<string, unknown>
        if (typeof check.type !== 'string' || !VALID_CHECK_TYPES.has(check.type)) {
          errors.push(`"objectives[${index}].check.type" is invalid`)
        }
      }
    })
  }

  if (!Array.isArray(level.hints)) {
    errors.push('"hints" must be an array')
  }
  if (level.maxCommands !== undefined && typeof level.maxCommands !== 'number') {
    errors.push('"maxCommands" must be a number when present')
  }
  if (level.composeServices !== undefined && !Array.isArray(level.composeServices)) {
    errors.push('"composeServices" must be an array when present')
  }

  return errors
}

export function validateLevel(data: unknown): Level {
  const errors = collectLevelErrors(data)
  if (errors.length === 0) return data as Level

  const id =
    typeof data === 'object' && data !== null && typeof (data as Record<string, unknown>).id === 'string'
      ? (data as Record<string, unknown>).id
      : '<unknown>'

  const message = `Invalid level "${id}": ${errors.join('; ')}`
  console.error(message)
  throw new Error(message)
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — all `levelManager` tests green, including `validateLevel`.

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`. This is the first checkpoint where every touched file (`objectives.ts`, `levelManager.ts`, `levelManager.test.ts`) is fully aligned with the new `Level` shape — `src/levels/index.ts` still uses the old `as unknown as Level` cast (fixed in Task 8), which bypasses type-checking entirely and so cannot fail this check.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: extend level types and add a runtime level validation guard"
```

---

## Task 5: Scoring

**Files:**
- Create: `src/lib/game/scoring.ts`
- Create: `src/lib/game/scoring.test.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 4).
- Produces: `calculateScore(level, hintsUsed, commandCount): { score: number; stars: number }` — consumed by Task 9 (`stores/game.ts`'s `completeLevel()`).

No time bonus (per spec decision 4 — the brief's own description of this function is exactly "stars 1-3 based on hintsUsed + commandCount vs level.maxCommands", no mention of time, and this keeps the whole game deterministic with zero `Date.now()`/timers anywhere).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/scoring.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

describe('calculateScore', () => {
  const level: Level = {
    id: 'test',
    title: 'Test',
    description: '',
    category: 'basics',
    difficulty: 1,
    initialState: { images: {}, containers: {}, volumes: {} },
    objectives: [{ description: 'do thing', check: { type: 'imageExists', name: 'x' } }],
    hints: ['hint1', 'hint2'],
    maxCommands: 5,
  }

  it('gives 1 star for just completing', () => {
    const { stars, score } = calculateScore(level, 2, 10)
    expect(stars).toBe(1)
    expect(score).toBeGreaterThan(0)
  })

  it('gives 2 stars for no hints', () => {
    const { stars } = calculateScore(level, 0, 10)
    expect(stars).toBe(2)
  })

  it('gives 3 stars for no hints + under maxCommands', () => {
    const { stars } = calculateScore(level, 0, 3)
    expect(stars).toBe(3)
  })

  it('does not give 3 stars when over maxCommands even with no hints', () => {
    const { stars } = calculateScore(level, 0, 10)
    expect(stars).toBe(2)
  })

  it('base score includes a difficulty bonus', () => {
    const easyLevel: Level = { ...level, difficulty: 1 }
    const hardLevel: Level = { ...level, difficulty: 3 }
    const easy = calculateScore(easyLevel, 0, 3)
    const hard = calculateScore(hardLevel, 0, 3)
    expect(hard.score).toBeGreaterThan(easy.score)
  })

  it('no-hints multiplier raises score vs. using hints', () => {
    const withHints = calculateScore(level, 1, 10)
    const noHints = calculateScore(level, 0, 10)
    expect(noHints.score).toBeGreaterThan(withHints.score)
  })

  it('handles a level with no maxCommands (2-star ceiling from hints alone)', () => {
    const noLimitLevel: Level = { ...level, maxCommands: undefined }
    const { stars } = calculateScore(noLimitLevel, 0, 999)
    expect(stars).toBe(2)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — `./scoring` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/scoring.ts`**

```ts
import type { Level } from './objectives'

const BASE_SCORE = 100

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number } {
  let stars = 1
  let multiplier = 1

  if (hintsUsed === 0) {
    stars = 2
    multiplier *= 1.5
  }

  if (level.maxCommands && commandCount <= level.maxCommands) {
    if (hintsUsed === 0) stars = 3
    multiplier *= 1.3
  }

  const difficultyBonus = level.difficulty * 50
  const score = Math.round((BASE_SCORE + difficultyBonus) * multiplier)

  return { score, stars }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — all `calculateScore` tests green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/game/scoring.ts src/lib/game/scoring.test.ts
git commit -m "feat: add deterministic hints/commands-based scoring"
```

---

## Task 6: Achievements

**Files:**
- Create: `src/lib/gamification/achievements.ts`
- Create: `src/lib/gamification/achievements.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 4).
- Produces: `PlayerStats`, `Achievement` types; `checkAchievements(progress, stats, totalLevels?): string[]`; `getAllAchievements(): Achievement[]` — consumed by Task 7 (`PlayerStats` shape in `player.ts`'s default save) and Task 12 (`Achievements.svelte`).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/gamification/achievements.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'

const emptyStats = { imagesBuilt: 0, containersRun: 0, composeUpCount: 0, volumesCreated: 0 }

describe('checkAchievements', () => {
  it('awards "primera-imagen" when at least one image has been built', () => {
    const achievements = checkAchievements({}, { ...emptyStats, imagesBuilt: 1 })
    expect(achievements).toContain('primera-imagen')
  })

  it('awards "capitan-de-contenedores" when 5+ containers have been run', () => {
    const achievements = checkAchievements({}, { ...emptyStats, containersRun: 5 })
    expect(achievements).toContain('capitan-de-contenedores')
  })

  it('does not award "capitan-de-contenedores" below the threshold', () => {
    const achievements = checkAchievements({}, { ...emptyStats, containersRun: 4 })
    expect(achievements).not.toContain('capitan-de-contenedores')
  })

  it('awards "orquestador" when compose up has been run at least once', () => {
    const achievements = checkAchievements({}, { ...emptyStats, composeUpCount: 1 })
    expect(achievements).toContain('orquestador')
  })

  it('awards "guardian-de-volumenes" when 3+ volumes have been created', () => {
    const achievements = checkAchievements({}, { ...emptyStats, volumesCreated: 3 })
    expect(achievements).toContain('guardian-de-volumenes')
  })

  it('awards "docker-master" when all levels completed', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, emptyStats, 8)).toContain('docker-master')
  })

  it('does not award "docker-master" when not all levels completed', () => {
    const progress = { 'level-1': { completed: true, stars: 3, hintsUsed: 0 } }
    expect(checkAchievements(progress, emptyStats, 8)).not.toContain('docker-master')
  })

  it('awards "perfeccionista" when 3 stars on all levels', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, emptyStats, 8)).toContain('perfeccionista')
  })

  it('does not award "perfeccionista" when some levels have fewer than 3 stars', () => {
    const progress = {
      'level-1': { completed: true, stars: 3, hintsUsed: 0 },
      'level-2': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, emptyStats, 8)).not.toContain('perfeccionista')
  })

  it('awards "sin-pistas" when a full category is cleared with zero hints', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 4; i++) {
      progress[`basics-0${i}`] = { completed: true, stars: 2, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, emptyStats)).toContain('sin-pistas')
  })

  it('does not award "sin-pistas" when hints were used in that category', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 4; i++) {
      progress[`basics-0${i}`] = { completed: true, stars: 2, hintsUsed: i === 1 ? 1 : 0 }
    }
    expect(checkAchievements(progress, emptyStats)).not.toContain('sin-pistas')
  })

  it('returns an empty array when no achievements are unlocked', () => {
    expect(checkAchievements({}, emptyStats)).toHaveLength(0)
  })
})

describe('getAllAchievements', () => {
  it('returns exactly 7 achievements', () => {
    expect(getAllAchievements()).toHaveLength(7)
  })

  it('every achievement has id, title, description, and check function', () => {
    for (const a of getAllAchievements()) {
      expect(typeof a.id).toBe('string')
      expect(typeof a.title).toBe('string')
      expect(typeof a.description).toBe('string')
      expect(typeof a.check).toBe('function')
    }
  })

  it('achievement ids are unique', () => {
    const ids = getAllAchievements().map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — `./achievements` module does not exist yet.

- [ ] **Step 3: Create `src/lib/gamification/achievements.ts`**

```ts
import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  imagesBuilt: number
  containersRun: number
  composeUpCount: number
  volumesCreated: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

// "basics" and "challenges" each have exactly 4 levels in this wave (see
// src/levels/index.ts) — the >= 4 threshold below is what makes "clearing
// a whole category" a meaningful bar rather than a single-level fluke.
const CATEGORIES_WITH_LEVEL_COUNT = [
  { prefix: 'basics', count: 4 },
  { prefix: 'challenges', count: 4 },
]

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'primera-imagen',
    title: 'Primera imagen',
    description: 'Construí tu primera imagen con docker build',
    check: (_, stats) => stats.imagesBuilt >= 1,
  },
  {
    id: 'capitan-de-contenedores',
    title: 'Capitán de contenedores',
    description: 'Corré 5 contenedores con docker run',
    check: (_, stats) => stats.containersRun >= 5,
  },
  {
    id: 'orquestador',
    title: 'Orquestador',
    description: 'Levantá un stack con docker compose up',
    check: (_, stats) => stats.composeUpCount >= 1,
  },
  {
    id: 'guardian-de-volumenes',
    title: 'Guardián de volúmenes',
    description: 'Creá 3 volúmenes con docker volume create',
    check: (_, stats) => stats.volumesCreated >= 3,
  },
  {
    id: 'docker-master',
    title: 'Docker Master',
    description: 'Completá todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfeccionista',
    title: 'Perfeccionista',
    description: '3 estrellas en todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.stars === 3).length >= totalLevels,
  },
  {
    id: 'sin-pistas',
    title: 'Sin pistas',
    description: 'Completá una categoría entera sin usar ninguna pista',
    check: (progress) =>
      CATEGORIES_WITH_LEVEL_COUNT.some(({ prefix, count }) => {
        const levels = Object.entries(progress).filter(([id]) => id.startsWith(prefix))
        return levels.length >= count && levels.every(([, p]) => p.completed && p.hintsUsed === 0)
      }),
  },
]

export function checkAchievements(
  progress: Record<string, LevelProgress>,
  stats: PlayerStats,
  totalLevels: number = 8,
): string[] {
  return ACHIEVEMENTS.filter((a) => a.check(progress, stats, totalLevels)).map((a) => a.id)
}

export function getAllAchievements(): Achievement[] {
  return ACHIEVEMENTS
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — all `achievements` tests green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/gamification/achievements.ts src/lib/gamification/achievements.test.ts
git commit -m "feat: add the 7 Docker-flavored achievements"
```

---

## Task 7: Player store — save/load to localStorage

**Files:**
- Create: `src/lib/stores/player.ts`
- Create: `src/lib/stores/player.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 4); `PlayerStats` from `../gamification/achievements` (Task 6).
- Produces: `playerSave` (Svelte writable store), `PlayerSave` type, `updateLevelProgress`, `incrementStat`, `setHasSeenOnboarding`, `saveProgress`, `loadProgress` — consumed by Task 9 (`stores/game.ts`), Task 11 (`LevelSelect.svelte`), Task 12 (`Achievements.svelte`, `Onboarding.svelte`, `+layout.svelte`).

No Tauri — this repo never had it. `saveProgress`/`loadProgress` are synchronous and write straight to `localStorage['oh-my-docker-save']`.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/stores/player.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementStat,
  setHasSeenOnboarding,
  saveProgress,
  loadProgress,
} from './player'

const STORAGE_KEY = 'oh-my-docker-save'

describe('player store defaults', () => {
  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })

  it('stats default to zero', () => {
    expect(get(playerSave).stats).toEqual({
      imagesBuilt: 0,
      containersRun: 0,
      composeUpCount: 0,
      volumesCreated: 0,
    })
  })

  it('levels default to an empty object', () => {
    expect(get(playerSave).levels).toEqual({})
  })
})

describe('updateLevelProgress', () => {
  it('stores a new level completion', () => {
    updateLevelProgress('test-level-1', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).levels['test-level-1']).toEqual({ completed: true, stars: 2, hintsUsed: 1 })
  })

  it('keeps the best stars and fewest hints across repeated completions', () => {
    updateLevelProgress('test-level-2', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('test-level-2', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).levels['test-level-2']).toMatchObject({ stars: 3, hintsUsed: 0 })
  })

  it('keeps the best (lowest) bestCommands across repeated completions', () => {
    updateLevelProgress('test-level-3', { completed: true, stars: 2, hintsUsed: 0, bestCommands: 5 })
    updateLevelProgress('test-level-3', { completed: true, stars: 2, hintsUsed: 0, bestCommands: 3 })
    expect(get(playerSave).levels['test-level-3'].bestCommands).toBe(3)
  })

  it('recomputes totalScore from stars across all levels', () => {
    playerSave.update((p) => ({ ...p, levels: {} }))
    updateLevelProgress('a', { completed: true, stars: 2, hintsUsed: 0 })
    updateLevelProgress('b', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).totalScore).toBe(500)
  })
})

describe('incrementStat', () => {
  it('increments the given stat by 1', () => {
    playerSave.update((p) => ({ ...p, stats: { ...p.stats, containersRun: 0 } }))
    incrementStat('containersRun')
    incrementStat('containersRun')
    expect(get(playerSave).stats.containersRun).toBe(2)
  })

  it('does not affect other stats', () => {
    playerSave.update((p) => ({
      ...p,
      stats: { imagesBuilt: 0, containersRun: 0, composeUpCount: 0, volumesCreated: 0 },
    }))
    incrementStat('imagesBuilt')
    expect(get(playerSave).stats.containersRun).toBe(0)
  })
})

describe('setHasSeenOnboarding', () => {
  it('sets the flag to true', () => {
    setHasSeenOnboarding(true)
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
  })

  it('sets the flag to false', () => {
    setHasSeenOnboarding(true)
    setHasSeenOnboarding(false)
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })
})

describe('saveProgress / loadProgress', () => {
  afterEach(() => {
    localStorage.removeItem(STORAGE_KEY)
  })

  it('round-trips the current state through localStorage', () => {
    playerSave.update((p) => ({ ...p, hasSeenOnboarding: true, stats: { ...p.stats, containersRun: 4 } }))
    saveProgress()

    playerSave.set({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { imagesBuilt: 0, containersRun: 0, composeUpCount: 0, volumesCreated: 0 },
      hasSeenOnboarding: false,
    })

    loadProgress()

    expect(get(playerSave).hasSeenOnboarding).toBe(true)
    expect(get(playerSave).stats.containersRun).toBe(4)
  })

  it('fills in fields missing from a save written before they existed', () => {
    const legacy = { levels: {}, achievements: [], totalScore: 0, stats: { containersRun: 5 } }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy))

    loadProgress()

    const p = get(playerSave)
    expect(p.hasSeenOnboarding).toBe(false)
    expect(p.stats.containersRun).toBe(5)
    expect(p.stats.imagesBuilt).toBe(0)
  })

  it('keeps the current state when localStorage is empty', () => {
    setHasSeenOnboarding(true)
    loadProgress()
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
  })

  it('keeps the current state when the stored JSON is corrupted', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json')
    playerSave.update((p) => ({ ...p, hasSeenOnboarding: true }))
    loadProgress()
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — `./player` module does not exist yet.

- [ ] **Step 3: Create `src/lib/stores/player.ts`**

```ts
import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

const STORAGE_KEY = 'oh-my-docker-save'

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: {
    imagesBuilt: 0,
    containersRun: 0,
    composeUpCount: 0,
    volumesCreated: 0,
  },
  hasSeenOnboarding: false,
}

export const playerSave = writable<PlayerSave>(defaultSave)

export function updateLevelProgress(levelId: string, progress: LevelProgress): void {
  playerSave.update(($p) => {
    const existing = $p.levels[levelId]
    const merged: LevelProgress = existing
      ? {
          completed: progress.completed || existing.completed,
          stars: Math.max(progress.stars, existing.stars),
          bestCommands:
            progress.bestCommands !== undefined
              ? existing.bestCommands !== undefined
                ? Math.min(progress.bestCommands, existing.bestCommands)
                : progress.bestCommands
              : existing.bestCommands,
          hintsUsed: Math.min(progress.hintsUsed, existing.hintsUsed),
        }
      : progress

    const updatedLevels = { ...$p.levels, [levelId]: merged }
    const totalScore = Object.values(updatedLevels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return { ...$p, levels: updatedLevels, totalScore }
  })
}

export function incrementStat(key: keyof PlayerStats): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, [key]: $p.stats[key] + 1 },
  }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveProgress()
}

export function saveProgress(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
  }
}

export function loadProgress(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return

  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted localStorage data — keep whatever is currently in the store
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — all `player` store tests green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add player progress store with localStorage save/load"
```

---

## Task 8: Migrate the 4 "basics" levels, add 4 "challenges" levels, wire up `validateLevel`

**Files:**
- Modify: `src/levels/basics-01.json`
- Modify: `src/levels/basics-02.json`
- Modify: `src/levels/basics-03.json`
- Modify: `src/levels/basics-04.json`
- Create: `src/levels/challenges-01.json`
- Create: `src/levels/challenges-02.json`
- Create: `src/levels/challenges-03.json`
- Create: `src/levels/challenges-04.json`
- Modify: `src/levels/index.ts`
- Modify: `src/levels/index.test.ts`

**Interfaces:**
- Consumes: `validateLevel` from `../lib/game/levelManager` (Task 4).
- Produces: `registerAllLevels()` now validates every level at registration time instead of force-casting — consumed by Task 9 (`+layout.svelte` still just calls it once at app start, unchanged call site).

The 4 existing "basics" levels need `category`, `difficulty`, `maxCommands`, and `initialState.volumes: {}` added — without the last one they'd fail the new `validateLevel` guard from Task 4. The 4 new "challenges" levels are harder (tighter `maxCommands`, `difficulty` 2-3) and exercise the 3 new verbs: `challenges-01` combines `build`+`run`, `challenges-02` is a multi-container `compose up`, `challenges-03` is a cleanup-ordering scenario (`stop` before `rm`, without touching an unrelated container), `challenges-04` combines all 3 new verbs (`build`+`volume create`+`run`).

- [ ] **Step 1: Modify `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Tu primer contenedor",
  "description": "Corré un contenedor a partir de la imagen nginx que ya está disponible.",
  "category": "basics",
  "difficulty": 1,
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": {},
    "volumes": {}
  },
  "objectives": [
    { "description": "Corré un contenedor llamado 'web' con la imagen nginx", "check": { "type": "containerRunning", "name": "web" } }
  ],
  "hints": [
    "Probá docker run",
    "Usá --name para ponerle nombre",
    "docker run --name web -d nginx"
  ],
  "maxCommands": 2
}
```

- [ ] **Step 2: Modify `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Listar contenedores",
  "description": "Ya tenés un contenedor de cache corriendo. Corré uno más y confirmá con docker ps que hay 2 corriendo.",
  "category": "basics",
  "difficulty": 1,
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": { "cache": { "name": "cache", "image": "redis:latest", "status": "running", "logs": [] } },
    "volumes": {}
  },
  "objectives": [
    { "description": "Tené 2 contenedores corriendo", "check": { "type": "containerCount", "status": "running", "count": 2 } }
  ],
  "hints": [
    "Ya hay un contenedor corriendo (cache) — confirmalo con docker ps",
    "docker run --name web -d nginx",
    "Confirmá con docker ps que ahora hay 2"
  ],
  "maxCommands": 2
}
```

- [ ] **Step 3: Modify `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Parar y borrar",
  "description": "El contenedor 'web' ya no hace falta. Parálo y borralo.",
  "category": "basics",
  "difficulty": 1,
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": { "web": { "name": "web", "image": "nginx:latest", "status": "running", "logs": [] } },
    "volumes": {}
  },
  "objectives": [
    { "description": "Pará y borrá el contenedor 'web'", "check": { "type": "containerNotExists", "name": "web" } }
  ],
  "hints": [
    "Un contenedor corriendo no se puede borrar directamente",
    "docker stop web",
    "docker rm web"
  ],
  "maxCommands": 3
}
```

- [ ] **Step 4: Modify `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Ver logs",
  "description": "Algo anda raro con 'web'. Revisá sus logs.",
  "category": "basics",
  "difficulty": 1,
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": {
      "web": {
        "name": "web",
        "image": "nginx:latest",
        "status": "running",
        "logs": ["Starting nginx...", "nginx started on port 80", "Ready to accept connections"]
      }
    },
    "volumes": {}
  },
  "objectives": [
    { "description": "Mirá los logs del contenedor 'web'", "check": { "type": "commandRan", "verb": "logs", "name": "web" } }
  ],
  "hints": [
    "Probá docker logs",
    "docker logs web"
  ],
  "maxCommands": 2
}
```

- [ ] **Step 5: Create `src/levels/challenges-01.json`**

```json
{
  "id": "challenges-01",
  "title": "Imagen propia",
  "description": "Construí tu propia imagen a partir del contexto actual y corré un contenedor con ella.",
  "category": "challenges",
  "difficulty": 2,
  "initialState": {
    "images": {},
    "containers": {},
    "volumes": {}
  },
  "objectives": [
    { "description": "Construí una imagen llamada 'miapp' con docker build", "check": { "type": "imageExists", "name": "miapp" } },
    { "description": "Corré un contenedor llamado 'app' con esa imagen", "check": { "type": "containerRunning", "name": "app" } }
  ],
  "hints": [
    "docker build -t miapp:1.0 .",
    "docker run --name app -d miapp:1.0"
  ],
  "maxCommands": 2
}
```

- [ ] **Step 6: Create `src/levels/challenges-02.json`**

```json
{
  "id": "challenges-02",
  "title": "Stack de dos servicios",
  "description": "Tenés un docker-compose.yml con dos servicios ('api' y 'db'). Levantá todo el stack de una sola vez.",
  "category": "challenges",
  "difficulty": 2,
  "initialState": {
    "images": {},
    "containers": {},
    "volumes": {}
  },
  "objectives": [
    { "description": "Tené 2 contenedores corriendo ('api' y 'db')", "check": { "type": "containerCount", "status": "running", "count": 2 } },
    { "description": "El servicio 'db' está corriendo", "check": { "type": "containerRunning", "name": "db" } }
  ],
  "hints": [
    "docker compose up levanta todos los servicios definidos en un solo comando",
    "docker compose up"
  ],
  "maxCommands": 1,
  "composeServices": [
    { "name": "api", "image": "myapi:latest" },
    { "name": "db", "image": "postgres:16" }
  ]
}
```

- [ ] **Step 7: Create `src/levels/challenges-03.json`**

```json
{
  "id": "challenges-03",
  "title": "Orden de baja",
  "description": "Dos contenedores están corriendo: 'web' y 'cache'. Dado de baja: sacá 'web' del sistema por completo, pero dejá 'cache' funcionando.",
  "category": "challenges",
  "difficulty": 2,
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": {
      "web": { "name": "web", "image": "nginx:latest", "status": "running", "logs": [] },
      "cache": { "name": "cache", "image": "redis:latest", "status": "running", "logs": [] }
    },
    "volumes": {}
  },
  "objectives": [
    { "description": "El contenedor 'web' ya no existe", "check": { "type": "containerNotExists", "name": "web" } },
    { "description": "El contenedor 'cache' sigue corriendo", "check": { "type": "containerRunning", "name": "cache" } }
  ],
  "hints": [
    "Un contenedor corriendo no se puede borrar directamente",
    "docker stop web",
    "docker rm web — no toques 'cache'"
  ],
  "maxCommands": 2
}
```

- [ ] **Step 8: Create `src/levels/challenges-04.json`**

```json
{
  "id": "challenges-04",
  "title": "Stack persistente",
  "description": "Armá una base de datos con almacenamiento propio: construí la imagen, creá un volumen para sus datos, y corré el contenedor.",
  "category": "challenges",
  "difficulty": 3,
  "initialState": {
    "images": {},
    "containers": {},
    "volumes": {}
  },
  "objectives": [
    { "description": "Construí la imagen 'db-custom'", "check": { "type": "imageExists", "name": "db-custom" } },
    { "description": "Creá el volumen 'db-data'", "check": { "type": "volumeExists", "name": "db-data" } },
    { "description": "Corré el contenedor 'db' con esa imagen", "check": { "type": "containerRunning", "name": "db" } }
  ],
  "hints": [
    "docker build -t db-custom:1.0 .",
    "docker volume create db-data",
    "docker run --name db -d db-custom:1.0"
  ],
  "maxCommands": 3
}
```

- [ ] **Step 9: Rewrite `src/levels/index.test.ts` first** (fails until Steps 10-11 land the new content and wiring)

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
  'challenges-01': ['docker build -t miapp:1.0 .', 'docker run --name app -d miapp:1.0'],
  'challenges-02': ['docker compose up'],
  'challenges-03': ['docker stop web', 'docker rm web'],
  'challenges-04': [
    'docker build -t db-custom:1.0 .',
    'docker volume create db-data',
    'docker run --name db -d db-custom:1.0',
  ],
}

describe('level content', () => {
  it('registers exactly 8 levels', () => {
    expect(getAllLevels().length).toBe(8)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  it('has 4 basics and 4 challenges', () => {
    const levels = getAllLevels()
    expect(levels.filter((l) => l.category === 'basics')).toHaveLength(4)
    expect(levels.filter((l) => l.category === 'challenges')).toHaveLength(4)
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: DockerState = level.initialState
      const ranCommands: ParsedCommand[] = []

      for (const input of SOLUTIONS[level.id]) {
        const cmd = parseCommand(input)
        if (!cmd) throw new Error(`unparseable solution command: ${input}`)
        const result = applyCommand(state, cmd, level.composeServices ?? [])
        state = result.state
        if (!result.error) ranCommands.push(cmd)
      }

      const results = checkAllObjectives(level, state, ranCommands)
      expect(results.every(Boolean)).toBe(true)
    })
  }
})
```

- [ ] **Step 10: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: FAIL — only 4 levels registered so far (the 4 new challenge JSON files exist as data but aren't imported/registered yet), and `basics-02`'s solution needs 1 command but the level's `initialState.containers.cache` already needs the JSON above (already true) — the failures at this point are specifically "registers exactly 8 levels" and every `solving challenges-0X` test (module not yet wired).

- [ ] **Step 11: Rewrite `src/levels/index.ts`**

```ts
import { registerLevel, validateLevel } from '../lib/game/levelManager'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'
import challenges01 from './challenges-01.json'
import challenges02 from './challenges-02.json'
import challenges03 from './challenges-03.json'
import challenges04 from './challenges-04.json'

const RAW_LEVELS: unknown[] = [
  basics01,
  basics02,
  basics03,
  basics04,
  challenges01,
  challenges02,
  challenges03,
  challenges04,
]

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    registerLevel(validateLevel(raw))
  }
}
```

This is the fix for the transversal type-safety finding: every level now goes through `validateLevel` (Task 4) instead of `basicsNN as unknown as Level`. A malformed level here would `console.error` the level id + invalid fields and throw, failing loudly at startup instead of silently miscasting.

- [ ] **Step 12: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — `registers exactly 8 levels`, `has 4 basics and 4 challenges`, and one passing `solving <id> satisfies all its objectives` test per level (8 total), plus every earlier test suite still green.

- [ ] **Step 13: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/levels
git commit -m "feat: migrate basics levels and add 4 challenges levels with validated registration"
```

---

## Task 9: Wire progression into `stores/game.ts`

**Files:**
- Modify: `src/lib/stores/game.ts`

**Interfaces:**
- Consumes: `calculateScore` from `../game/scoring` (Task 5); `updateLevelProgress`, `incrementStat`, `saveProgress` from `./player` (Task 7); level `composeServices` (Task 8).
- Produces: `GameScreen` gains `'onboarding' | 'achievements'`; `GameState` gains `commandCount`, `hintsUsed`, `hintsRevealed`; new `revealHint()` and `completeLevel()` — consumed by Task 10 (`Game.svelte`) and Task 11/12 (screen navigation).

No dedicated test file for this task, matching the same choice made for this file in the MVP plan: it's thin orchestration glue over already-tested pure functions (`parser`/`simulator`/`levelManager`/`scoring`/`player`), and the sibling `oh-my-kube` project's equivalent `stores/game.ts` has no direct unit test either.

- [ ] **Step 1: Rewrite `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/resources'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { dockerState, resetDockerState } from './docker'
import { updateLevelProgress, incrementStat, saveProgress } from './player'
import type { PlayerStats } from '../gamification/achievements'

export type GameScreen = 'select' | 'game' | 'onboarding' | 'achievements'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  commandCount: number
  hintsUsed: number
  hintsRevealed: number
  objectiveResults: boolean[]
  completed: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  commandCount: 0,
  hintsUsed: 0,
  hintsRevealed: 0,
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

// Maps a successful command's verb to the PlayerStats field it feeds —
// mirrors oh-my-kube's `incrementApplyUsed()` call for successful `apply`,
// generalized to 4 stats instead of 1.
const STAT_BY_VERB: Partial<Record<ParsedCommand['verb'], keyof PlayerStats>> = {
  run: 'containersRun',
  build: 'imagesBuilt',
  composeUp: 'composeUpCount',
  volumeCreate: 'volumesCreated',
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(dockerState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const $g = get(gameState)
  const state = get(dockerState)
  const result = applyCommand(state, cmd, $g.currentLevel?.composeServices ?? [])
  dockerState.set(result.state)

  if (!result.error) {
    const statKey = STAT_BY_VERB[cmd.verb]
    if (statKey) incrementStat(statKey)
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return {
      ...g,
      ranCommands,
      commandCount: g.commandCount + 1,
      objectiveResults,
      completed: objectiveResults.every(Boolean),
    }
  })

  return result
}

export function revealHint(): string | null {
  const $g = get(gameState)
  if (!$g.currentLevel) return null
  if ($g.hintsRevealed >= $g.currentLevel.hints.length) return null

  const hint = $g.currentLevel.hints[$g.hintsRevealed]
  gameState.update((g) => ({
    ...g,
    hintsRevealed: g.hintsRevealed + 1,
    hintsUsed: g.hintsUsed + 1,
  }))

  return hint
}

export function completeLevel(): { score: number; stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel || !$g.completed) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  saveProgress()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 2: Run the full test suite to confirm nothing broke**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — same tests as after Task 8 (this task adds no new `.test.ts` files).

- [ ] **Step 3: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/lib/stores/game.ts
git commit -m "feat: wire scoring, stats, and hint tracking into the game store"
```

---

## Task 10: `Game.svelte` — reveal-one-hint-at-a-time + completion/score display

**Files:**
- Modify: `src/screens/Game.svelte`

**Interfaces:**
- Consumes: `revealHint`, `completeLevel` from `../lib/stores/game` (Task 9).
- Produces: the in-level UI that actually drives `hintsUsed` and triggers `completeLevel()` — consumed by nothing further (leaf UI), verified in Task 13.

The MVP's `<details>` element showed every hint for free, uncounted — that would make `hintsUsed` always 0 and the "sin-pistas" achievement meaningless. This task replaces it with a "Ver pista" button that reveals hints one at a time, matching the pattern in `oh-my-kube`'s `LevelInfo.svelte` ($effect guarded by a local `result` variable so `completeLevel()` fires exactly once per level).

No dedicated test file: this is a leaf UI screen with no logic of its own beyond calling already-tested store functions — same no-component-tests convention as the rest of this repo (see Task 7/8 of the MVP plan) and `oh-my-kube`'s equivalent `Game.svelte`/`LevelInfo.svelte`.

- [ ] **Step 1: Rewrite `src/screens/Game.svelte`**

```svelte
<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import { gameState, isLevelComplete, revealHint, completeLevel, setScreen } from '../lib/stores/game'

  let revealedHints: string[] = $state([])
  let result: { score: number; stars: number } | null = $state(null)

  $effect(() => {
    if ($isLevelComplete && !result) {
      result = completeLevel()
    }
  })

  function onRevealHint() {
    const hint = revealHint()
    if (hint) revealedHints = [...revealedHints, hint]
  }

  function stars(count: number): string {
    return '★'.repeat(count) + '☆'.repeat(3 - count)
  }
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

    {#if result}
      <div class="complete">
        <p class="complete-title">¡Nivel completo! {stars(result.stars)}</p>
        <p class="score">Puntaje: {result.score}</p>
      </div>
    {/if}

    <div class="hints">
      {#if $gameState.currentLevel && revealedHints.length < $gameState.currentLevel.hints.length}
        <button class="hint-btn" onclick={onRevealHint}>
          💡 Ver pista ({revealedHints.length}/{$gameState.currentLevel.hints.length})
        </button>
      {/if}
      <ul>
        {#each revealedHints as hint}
          <li>{hint}</li>
        {/each}
      </ul>
    </div>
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

  .complete {
    margin-top: 16px;
    padding: 12px 16px;
    border: 1px solid var(--green);
    border-radius: 8px;
  }

  .complete-title { color: var(--green); font-weight: bold; }

  .score { color: var(--text-muted); font-size: 14px; margin-top: 4px; }

  .hints { margin-top: 16px; }

  .hint-btn {
    padding: 8px 14px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--bg-overlay);
    color: var(--text);
    cursor: pointer;
    font-size: 13px;
  }

  .hint-btn:hover { border-color: var(--yellow); }

  .hints ul {
    list-style: none;
    margin-top: 8px;
    color: var(--text-muted);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 2: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — same tests as after Task 9 (no new `.test.ts` files).

- [ ] **Step 3: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/screens/Game.svelte
git commit -m "feat: reveal hints one at a time and show score/stars on completion"
```

---

## Task 11: `LevelSelect.svelte` — unlock rule + stars + achievements link

**Files:**
- Modify: `src/screens/LevelSelect.svelte`

**Interfaces:**
- Consumes: `playerSave` from `../lib/stores/player` (Task 7); `setScreen` from `../lib/stores/game` (Task 9).
- Produces: the level picker with the "challenges locked until all basics complete" rule — no further tasks consume this directly (leaf UI, verified in Task 13).

No `unlocks: string[]` graph — the rule is a single category check, per spec decision 3: any `category === 'challenges'` level is locked (🔒, not clickable) until every `category === 'basics'` level has `completed: true`.

- [ ] **Step 1: Rewrite `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel, setScreen } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import type { Level } from '../lib/game/objectives'

  const levels = getAllLevels()
  const basicsLevels = levels.filter((l) => l.category === 'basics')

  const basicsComplete = $derived(
    basicsLevels.length > 0 &&
      basicsLevels.every((l) => $playerSave.levels[l.id]?.completed === true),
  )

  function isLocked(level: Level): boolean {
    return level.category === 'challenges' && !basicsComplete
  }

  function starsFor(levelId: string): number {
    return $playerSave.levels[levelId]?.stars ?? 0
  }

  function onSelect(level: Level) {
    if (isLocked(level)) return
    startLevel(level)
  }
</script>

<div class="select-screen">
  <header>
    <h1>oh-my-docker</h1>
    <button class="achievements-link" onclick={() => setScreen('achievements')}>🏆 Logros</button>
  </header>
  <p>Elegí un nivel para empezar</p>
  <ul>
    {#each levels as level (level.id)}
      {@const locked = isLocked(level)}
      {@const earnedStars = starsFor(level.id)}
      <li>
        <button class:locked onclick={() => onSelect(level)} disabled={locked}>
          <span class="title">
            {#if locked}🔒{/if}
            {level.title}
          </span>
          <span class="desc">{level.description}</span>
          {#if locked}
            <span class="lock-hint">Completá todos los niveles básicos para desbloquear</span>
          {:else}
            <span class="stars">{'★'.repeat(earnedStars)}{'☆'.repeat(3 - earnedStars)}</span>
          {/if}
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
    padding: 32px 16px;
    gap: 8px;
    overflow-y: auto;
  }

  header {
    width: 100%;
    max-width: 480px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h1 { font-size: 28px; }

  .achievements-link {
    background: var(--bg-overlay);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 8px 14px;
    color: var(--text);
    cursor: pointer;
    font-size: 14px;
  }

  .achievements-link:hover { border-color: var(--yellow); }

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

  button:hover:not(:disabled) { border-color: var(--blue); }

  button.locked {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .title { font-weight: bold; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { color: var(--yellow); font-size: 14px; }

  .lock-hint { font-size: 12px; color: var(--text-muted); font-style: italic; }
</style>
```

- [ ] **Step 2: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — same tests as after Task 10.

- [ ] **Step 3: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/screens/LevelSelect.svelte
git commit -m "feat: lock challenges levels until all basics are complete, show stars"
```

---

## Task 12: Achievements screen + onboarding carousel + wiring

**Files:**
- Create: `src/screens/Achievements.svelte`
- Create: `src/screens/Onboarding.svelte`
- Modify: `src/routes/+layout.svelte`
- Modify: `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `getAllAchievements`, `checkAchievements` from `../lib/gamification/achievements` (Task 6); `getAllLevels` from `../lib/game/levelManager` (Task 4/8); `playerSave`, `loadProgress`, `setHasSeenOnboarding` from `../lib/stores/player` (Task 7); `setScreen`, `gameState` from `../lib/stores/game` (Task 9).
- Produces: the complete playable app with progression — no further tasks consume this task's output directly (Task 13 only verifies it).

No dedicated test file for either screen: same no-component-tests convention as the rest of this repo and `oh-my-kube`'s equivalent `Achievements.svelte`/`Onboarding.svelte`.

- [ ] **Step 1: Create `src/screens/Achievements.svelte`**

```svelte
<script lang="ts">
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'
  import { getAllLevels } from '../lib/game/levelManager'
  import { playerSave } from '../lib/stores/player'
  import { setScreen } from '../lib/stores/game'

  const allAchievements = getAllAchievements()
  const totalLevels = getAllLevels().length

  const earned = $derived(checkAchievements($playerSave.levels, $playerSave.stats, totalLevels))
</script>

<div class="achievements-screen">
  <header>
    <button class="back" onclick={() => setScreen('select')}>← Niveles</button>
    <span class="title">Logros</span>
    <span class="count">{earned.length}/{allAchievements.length}</span>
  </header>

  <div class="grid">
    {#each allAchievements as achievement}
      {@const unlocked = earned.includes(achievement.id)}
      <div class="achievement" class:locked={!unlocked}>
        <span class="icon">{unlocked ? '🏆' : '🔒'}</span>
        <div class="info">
          <span class="name">{achievement.title}</span>
          <span class="desc">{achievement.description}</span>
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .achievements-screen {
    height: 100vh;
    display: flex;
    flex-direction: column;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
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

  .title { font-weight: bold; font-size: 18px; }

  .count {
    margin-left: auto;
    color: var(--text-muted);
    font-size: 14px;
    font-family: monospace;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 12px;
    padding: 24px;
    overflow-y: auto;
  }

  .achievement {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-surface);
    transition: border-color 0.15s;
  }

  .achievement:not(.locked):hover {
    border-color: var(--yellow);
  }

  .achievement.locked {
    opacity: 0.4;
  }

  .icon {
    font-size: 28px;
    flex-shrink: 0;
  }

  .info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .name {
    font-weight: 600;
    font-size: 14px;
  }

  .desc {
    font-size: 13px;
    color: var(--text-muted);
  }
</style>
```

- [ ] **Step 2: Create `src/screens/Onboarding.svelte`**

```svelte
<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es un contenedor?',
      body: 'Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración) en una unidad aislada y liviana. A diferencia de una máquina virtual, comparte el kernel del sistema operativo, así que arranca en segundos.',
      icon: '📦',
    },
    {
      title: 'Imágenes vs. contenedores',
      body: 'Una imagen es una plantilla de solo lectura (por ejemplo "nginx"). Un contenedor es una instancia en ejecución de esa imagen. De una misma imagen podés correr muchos contenedores distintos, cada uno con su propio estado.',
      icon: '🖼️',
    },
    {
      title: '¿Cómo se juega?',
      body: 'Cada nivel tiene objetivos que se cumplen escribiendo comandos en la terminal de abajo. Todos empiezan con "docker". Escribí el comando, presioná Enter, y mirá cómo cambia el estado de tus contenedores.',
      icon: '⌨️',
      tips: [
        'Usá las pistas (💡) si te trabás — pero suman en contra del puntaje si las usás',
        'Los niveles "challenges" se desbloquean al completar todos los "basics"',
        'No hay penalización por probar — ¡experimentá!',
      ],
    },
  ]

  let index = $state(0)

  function next() {
    if (index < SCREENS.length - 1) {
      index += 1
    } else {
      setHasSeenOnboarding(true)
      setScreen('select')
    }
  }
</script>

<div class="onboarding">
  <div class="card">
    <div class="icon">{SCREENS[index].icon}</div>
    <h2>{SCREENS[index].title}</h2>
    <p>{SCREENS[index].body}</p>
    {#if SCREENS[index].tips}
      <ul class="tips">
        {#each SCREENS[index].tips as tip}
          <li>{tip}</li>
        {/each}
      </ul>
    {/if}
    <div class="nav">
      <span class="dots">
        {#each SCREENS as _, i}
          <span class="dot" class:active={i === index}></span>
        {/each}
      </span>
      <button onclick={next}>
        {index < SCREENS.length - 1 ? 'Siguiente →' : '¡Empezar! →'}
      </button>
    </div>
  </div>
</div>

<style>
  .onboarding {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100vh;
    background: var(--bg);
  }

  .card {
    max-width: 500px;
    padding: 36px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    text-align: center;
  }

  .icon {
    font-size: 48px;
    margin-bottom: 12px;
  }

  h2 {
    color: var(--blue);
    margin: 0 0 16px;
  }

  p {
    color: var(--text);
    line-height: 1.6;
    margin: 0 0 20px;
    text-align: left;
  }

  .tips {
    list-style: none;
    padding: 0;
    margin: 0 0 20px;
    text-align: left;
  }

  .tips li {
    padding: 6px 0;
    color: var(--text-muted);
    font-size: 14px;
    line-height: 1.5;
  }

  .tips li::before {
    content: '→ ';
    color: var(--green);
  }

  .nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .dots {
    display: flex;
    gap: 6px;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--border);
    transition: background 0.2s;
  }

  .dot.active {
    background: var(--blue);
  }

  button {
    padding: 10px 24px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-overlay);
    color: var(--text);
    cursor: pointer;
    font-size: 14px;
  }

  button:hover {
    background: var(--border);
  }
</style>
```

- [ ] **Step 3: Rewrite `src/routes/+layout.svelte`**

```svelte
<script lang="ts">
  import '../app.css'
  import { onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { registerAllLevels } from '../levels'
  import { loadProgress, playerSave } from '../lib/stores/player'
  import { setScreen } from '../lib/stores/game'
  import type { Snippet } from 'svelte'

  registerAllLevels()

  let { children }: { children: Snippet } = $props()

  onMount(() => {
    loadProgress()
    if (!get(playerSave).hasSeenOnboarding) {
      setScreen('onboarding')
    }
  })
</script>

{@render children()}
```

- [ ] **Step 4: Rewrite `src/routes/+page.svelte`**

```svelte
<script lang="ts">
  import { gameState } from '../lib/stores/game'
  import LevelSelect from '../screens/LevelSelect.svelte'
  import Game from '../screens/Game.svelte'
  import Onboarding from '../screens/Onboarding.svelte'
  import Achievements from '../screens/Achievements.svelte'
</script>

{#if $gameState.screen === 'game'}
  <Game />
{:else if $gameState.screen === 'onboarding'}
  <Onboarding />
{:else if $gameState.screen === 'achievements'}
  <Achievements />
{:else}
  <LevelSelect />
{/if}
```

- [ ] **Step 5: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: PASS — same tests as after Task 11 (no new `.test.ts` files).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git add src/screens/Achievements.svelte src/screens/Onboarding.svelte src/routes/+layout.svelte src/routes/+page.svelte
git commit -m "feat: add achievements screen and one-time onboarding carousel"
```

---

## Task 13: Final verification and README update

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager incl. `validateLevel` (Task 4), scoring (Task 5), achievements (Task 6), player store (Task 7), and the 8-level content solutions (Task 8).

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

Expected: build succeeds. Verify the built SPA entry point exists:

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

- [ ] **Step 5: Rewrite `README.md`**

```markdown
# oh-my-docker

Segundo juego del ecosistema [oh-my-devops](https://github.com/) — aprendé Docker jugando, en una terminal simulada.

## Estado actual (Wave 1: progresión y enganche)

- Motor de comandos: `docker run`, `ps`, `stop`, `rm`, `logs`, `images`, `build`, `volume create`, `compose up`.
- 8 niveles: 4 "basics" + 4 "challenges" (más difíciles, combinan comandos, escenarios multi-contenedor y orden de limpieza). Los "challenges" se desbloquean al completar todos los "basics".
- Puntaje y estrellas (1-3) por nivel, según pistas usadas y cantidad de comandos vs. el límite del nivel.
- 7 logros, guardado de progreso en `localStorage` (sin Tauri — este repo nunca lo tuvo).
- Onboarding de bienvenida (carrusel de 3 pantallas), mostrado una sola vez.
- Los niveles JSON se validan en runtime al registrarse (`validateLevel`) — un nivel malformado falla fuerte con el id y los campos inválidos, en vez de castearse silenciosamente.

Ver `docs/superpowers/specs/2026-07-16-oh-my-docker-mvp-design.md` (MVP) y `docs/superpowers/specs/2026-07-16-oh-my-docker-wave1-progression-design.md` (esta ola) para el diseño completo y qué queda fuera de cada iteración.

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
git commit -m "docs: update README for oh-my-docker Wave 1 (progresión y enganche)"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-docker
git log --oneline
git status
```

Expected: 13 new commits since the MVP's `docs: add README for oh-my-docker MVP` (Task 1 through Task 13 of this plan, plus the 2 docs commits for this wave's spec/plan), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Visual dashboard, live config editor, further domain depth — Waves 2, 3, and 4 respectively.
- Real Dockerfile parsing, real `docker-compose.yml` YAML, networks, named volumes mounted on containers, `docker exec`, healthchecks, resource limits.
- Per-level tutorial overlay, "seen concepts" tracking, sandbox mode, `settings` (theme/locale).
- Tauri packaging — this repo never had it and this wave doesn't reopen that decision.
- Updating `gameUrl`/`gameStatus` for the `docker` node in the `oh-my-devops` hub — depends on a deploy decision tracked separately in that repo's `docs/Roadmap.md`.

