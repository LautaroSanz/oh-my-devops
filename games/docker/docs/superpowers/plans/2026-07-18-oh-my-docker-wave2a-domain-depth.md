# oh-my-docker: Wave 2a Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add networks, mounted volumes, env vars, ports, `exec`, `rmi`/`pull`, `inspect`, and compose depth (`down`, `depends_on`) to the engine, plus 8-12 new levels teaching them — closing the gaps identified in the Wave 2a fidelity/content audit.

**Architecture:** One function per verb in `simulator.ts` (existing convention, unchanged), a fixed-size `repeatedFlags` addition to the parser (additive, no breaking change to the existing `flags` dict), new `ObjectiveCheck` variants following the existing hand-written-guard convention in `levelManager.ts`.

**Tech Stack:** TypeScript, Vitest, pnpm.

## Global Constraints

- No semicolons? — **check first**: unlike `oh-my-kube`, confirm this repo's actual style (run `grep -c ';$' src/lib/engine/simulator.ts` before writing any code) and match whatever you find, don't assume the sibling project's convention carries over.
- `run`/`build`/etc. must stay fully synchronous/deterministic — no `Date.now()`/`Math.random()`/timers anywhere in new code.
- `repeatedFlags` is additive to `ParsedCommand` — every existing full-shape `toEqual({...})` assertion in `parser.test.ts` (6 of them) will need `repeatedFlags: {}` added to the expected object once the field exists, since `toEqual` checks exact shape. This is expected, necessary fallout, not a sign something's wrong.
- The existing test `'rejects unknown docker verbs'` in `parser.test.ts` asserts `parseCommand('docker exec web sh')` returns `null` — this test is WRONG once `exec` is added in Task 4 (that's the whole point of Task 4). Update it to a different still-actually-unknown verb (e.g. `docker attach`) rather than deleting the test's intent (verifying unknown verbs are rejected).
- No level JSON changes needed for Tasks 1-6 (only Task 7 touches levels) — confirmed safe since no shipped level's `ObjectiveCheck`/`initialState` uses any of the new fields/verbs yet. Verify this empirically per-task via the existing test suite, not just by this argument.

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-docker/docs/superpowers/specs/2026-07-18-oh-my-docker-wave2a-domain-depth-design.md`

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-docker` first.

---

## Task 1: Data model + parser `repeatedFlags` + `LevelCategory` extension

**Files:**
- Modify: `src/lib/engine/resources.ts`
- Modify: `src/lib/engine/parser.ts`
- Modify: `src/lib/engine/simulator.ts` (`createDockerState`)
- Modify: `src/lib/game/objectives.ts` (`LevelCategory`)
- Modify: `src/lib/game/levelManager.ts` (`collectLevelErrors` — add `networks` to the `initialState` shape check)
- Test: `src/lib/engine/parser.test.ts`, `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Produces: `NetworkState`, extended `ContainerState` (`networks`, `env`, `ports`, `mounts`), extended `DockerState` (`networks`), extended `DockerVerb` (7 new members), extended `ParsedCommand` (`repeatedFlags`) — every later task depends on these.

- [ ] **Step 1: Confirm the actual code style before writing anything**

```bash
grep -c ';$' src/lib/engine/simulator.ts src/lib/engine/parser.ts
grep -c "'" src/lib/engine/parser.ts
```

Match whatever convention you find (semicolons or not, quote style) in every step below — the snippets in this plan follow the convention observed when this plan was written (no semicolons, single quotes), but VERIFY, don't assume.

- [ ] **Step 2: Write the failing tests**

Add to `src/lib/engine/parser.test.ts`:

```ts
  it('accumulates repeated -e flags into repeatedFlags.env', () => {
    const cmd = parseCommand('docker run --name web -e A=1 -e B=2 nginx')
    expect(cmd?.repeatedFlags['env']).toEqual(['A=1', 'B=2'])
  })

  it('accumulates repeated -v flags into repeatedFlags.volume', () => {
    const cmd = parseCommand('docker run --name web -v data:/var/data nginx')
    expect(cmd?.repeatedFlags['volume']).toEqual(['data:/var/data'])
  })

  it('accumulates repeated -p flags into repeatedFlags.publish', () => {
    const cmd = parseCommand('docker run --name web -p 8080:80 -p 8443:443 nginx')
    expect(cmd?.repeatedFlags['publish']).toEqual(['8080:80', '8443:443'])
  })

  it('every existing full-shape assertion now includes an empty repeatedFlags', () => {
    const cmd = parseCommand('docker ps -a')
    expect(cmd?.repeatedFlags).toEqual({})
  })
```

Update all 6 existing `toEqual({...})` assertions in the same file to add `repeatedFlags: {}` to each expected object (find them via `grep -n "toEqual({" src/lib/engine/parser.test.ts`).

- [ ] **Step 3: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts
```

- [ ] **Step 4: Add the new types to `resources.ts`**

```ts
export interface NetworkState {
  name: string
}
```

Change `ContainerState` from:

```ts
export interface ContainerState {
  name: string
  image: string
  status: 'running' | 'exited'
  logs: string[]
}
```

to:

```ts
export interface ContainerState {
  name: string
  image: string
  status: 'running' | 'exited'
  logs: string[]
  networks: string[]
  env: Record<string, string>
  ports: { host: number; container: number }[]
  mounts: { volume: string; path: string }[]
}
```

Change `DockerState` from:

```ts
export interface DockerState {
  images: Record<string, ImageState>
  containers: Record<string, ContainerState>
  volumes: Record<string, VolumeState>
}
```

to:

```ts
export interface DockerState {
  images: Record<string, ImageState>
  containers: Record<string, ContainerState>
  volumes: Record<string, VolumeState>
  networks: Record<string, NetworkState>
}
```

Change `DockerVerb` from:

```ts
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
```

to:

```ts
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
  | 'composeDown'
  | 'networkCreate'
  | 'networkConnect'
  | 'exec'
  | 'rmi'
  | 'pull'
  | 'inspect'
```

Change `ParsedCommand` from:

```ts
export interface ParsedCommand {
  verb: DockerVerb
  name?: string
  image?: string
  flags: Record<string, string | boolean>
  args: string[]
}
```

to:

```ts
export interface ParsedCommand {
  verb: DockerVerb
  name?: string
  image?: string
  flags: Record<string, string | boolean>
  repeatedFlags: Record<string, string[]>
  args: string[]
}
```

Extend `ComposeService`:

```ts
export interface ComposeService {
  name: string
  image: string
  ports?: { host: number; container: number }[]
  env?: Record<string, string>
  dependsOn?: string[]
}
```

- [ ] **Step 5: Wire `repeatedFlags` accumulation into `parser.ts`**

Add near the top, alongside `VALUE_SHORT_FLAGS`:

```ts
const REPEATABLE_FLAGS: Readonly<Record<string, string>> = {
  e: 'env',
  env: 'env',
  v: 'volume',
  volume: 'volume',
  p: 'publish',
  publish: 'publish',
}
```

Add `e` and `v` and `p` to `VALUE_SHORT_FLAGS` (all three take a value, same as `t` does today):

```ts
const VALUE_SHORT_FLAGS: ReadonlySet<string> = new Set(['t', 'e', 'v', 'p'])
```

In `parseCommand`, initialize alongside `flags`/`positional`:

```ts
  const repeatedFlags: Record<string, string[]> = {}
```

At each of the two places a flag value gets assigned (`flags[key] = tokens[++i]` for the `--long=value`/`--long value` branch, and `flags[chars] = tokens[++i]` for the value-short-flag branch), ALSO check `REPEATABLE_FLAGS` and push into `repeatedFlags` instead of just setting `flags`:

For the long-flag branch, change:

```ts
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
```

to:

```ts
      const eqIdx = token.indexOf('=')
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx)
        const value = token.slice(eqIdx + 1)
        const canonical = REPEATABLE_FLAGS[key]
        if (canonical) {
          repeatedFlags[canonical] = [...(repeatedFlags[canonical] ?? []), value]
        } else {
          flags[key] = value
        }
      } else {
        const key = token.slice(2)
        if (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
          const value = tokens[++i]
          const canonical = REPEATABLE_FLAGS[key]
          if (canonical) {
            repeatedFlags[canonical] = [...(repeatedFlags[canonical] ?? []), value]
          } else {
            flags[key] = value
          }
        } else {
          flags[key] = true
        }
      }
```

For the value-short-flag branch, change:

```ts
      if (isValueFlag) {
        flags[chars] = tokens[++i]
      } else {
        for (const ch of chars) flags[ch] = true
      }
```

to:

```ts
      if (isValueFlag) {
        const value = tokens[++i]
        const canonical = REPEATABLE_FLAGS[chars]
        if (canonical) {
          repeatedFlags[canonical] = [...(repeatedFlags[canonical] ?? []), value]
        } else {
          flags[chars] = value
        }
      } else {
        for (const ch of chars) flags[ch] = true
      }
```

Add `repeatedFlags` to the returned `cmd` object:

```ts
  const cmd: ParsedCommand = { verb, flags, repeatedFlags, args: positional }
```

- [ ] **Step 6: Update `createDockerState` in `simulator.ts`**

```ts
export function createDockerState(): DockerState {
  return { images: {}, containers: {}, volumes: {}, networks: {} }
}
```

- [ ] **Step 7: Add `'advanced'` to `LevelCategory` in `objectives.ts`**

```ts
export type LevelCategory = 'basics' | 'challenges' | 'advanced'
```

- [ ] **Step 8: Add `networks` to `levelManager.ts`'s `collectLevelErrors` initialState check**

Change:

```ts
    if (typeof state.volumes !== 'object' || state.volumes === null) {
      errors.push('"initialState.volumes" must be an object')
    }
```

to:

```ts
    if (typeof state.volumes !== 'object' || state.volumes === null) {
      errors.push('"initialState.volumes" must be an object')
    }
    if (typeof state.networks !== 'object' || state.networks === null) {
      errors.push('"initialState.networks" must be an object')
    }
```

Also add `'advanced'` to `VALID_CATEGORIES`:

```ts
const VALID_CATEGORIES: ReadonlySet<LevelCategory> = new Set(['basics', 'challenges', 'advanced'])
```

- [ ] **Step 9: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts
```

Expected: PASS. Existing `ContainerState` object literals across `simulator.ts` and every test file will now fail type-checking (missing the 4 new required fields) — this is expected, intentional RED-at-the-type-level for THIS task, matching the same pattern used in the sibling `oh-my-kube` project's analogous data-model task. Do NOT fix every constructor in this task — that's Tasks 2-5's job (adding networks/env/ports/mounts to `run`/`composeUp`/etc.). Run `pnpm check` (or this repo's equivalent type-check script — check `package.json`) and confirm the errors are all "missing property" errors on `ContainerState`, nothing else.

- [ ] **Step 10: Commit**

```bash
git add src/lib/engine/resources.ts src/lib/engine/parser.ts src/lib/engine/simulator.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/engine/parser.test.ts
git commit -m "feat: add networks/env/ports/mounts to the data model, repeatedFlags to the parser, advanced level category"
```

---

## Task 2: Networks (`docker network create`/`connect`)

**Files:**
- Modify: `src/lib/engine/parser.ts` (`matchVerb` — two-word verb matching for `network create`/`network connect`)
- Modify: `src/lib/engine/simulator.ts` (`handleNetworkCreate`, `handleNetworkConnect`)
- Modify: `src/lib/engine/resources.ts` (`ContainerState`/`DockerState` literals in `createDockerState`/`handleRun`/`handleComposeUp` — add empty `networks: []`/etc. so the type errors from Task 1 clear for these specific constructors)
- Test: `src/lib/engine/parser.test.ts`, `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `parser.test.ts`:

```ts
  it('parses docker network create', () => {
    const cmd = parseCommand('docker network create appnet')
    expect(cmd?.verb).toBe('networkCreate')
    expect(cmd?.name).toBe('appnet')
  })

  it('parses docker network connect', () => {
    const cmd = parseCommand('docker network connect appnet web')
    expect(cmd?.verb).toBe('networkConnect')
    expect(cmd?.args).toEqual(['appnet', 'web'])
  })
```

Add to `simulator.test.ts`:

```ts
  it('creates a network', () => {
    const state = createDockerState()
    const result = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBeFalsy()
    expect(state.networks['appnet']).toBeUndefined()
    expect(result.state.networks['appnet']).toEqual({ name: 'appnet' })
  })

  it('rejects creating a network that already exists', () => {
    let state = createDockerState()
    state = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
    const result = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBe(true)
  })

  it('connects a container to a network', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    const result = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'web'] })
    expect(result.error).toBeFalsy()
    expect(result.state.containers['web'].networks).toEqual(['appnet'])
  })

  it('connecting to the same network twice is idempotent, not an error', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    state = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'web'] }).state
    const result = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'web'] })
    expect(result.error).toBeFalsy()
    expect(result.state.containers['web'].networks).toEqual(['appnet'])
  })

  it('rejects connecting a container to a network that does not exist', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    const result = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['ghost', 'web'] })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add two-word verb matching to `parser.ts`'s `matchVerb`**

Change:

```ts
  if (first === 'volume' && tokens[2] === 'create') return { verb: 'volumeCreate', nextIndex: 3 }
  if (first === 'compose' && tokens[2] === 'up') return { verb: 'composeUp', nextIndex: 3 }
  if (SINGLE_WORD_VERBS.has(first)) return { verb: first as DockerVerb, nextIndex: 2 }
```

to:

```ts
  if (first === 'volume' && tokens[2] === 'create') return { verb: 'volumeCreate', nextIndex: 3 }
  if (first === 'compose' && tokens[2] === 'up') return { verb: 'composeUp', nextIndex: 3 }
  if (first === 'compose' && tokens[2] === 'down') return { verb: 'composeDown', nextIndex: 3 }
  if (first === 'network' && tokens[2] === 'create') return { verb: 'networkCreate', nextIndex: 3 }
  if (first === 'network' && tokens[2] === 'connect') return { verb: 'networkConnect', nextIndex: 3 }
  if (SINGLE_WORD_VERBS.has(first)) return { verb: first as DockerVerb, nextIndex: 2 }
```

(This task only needs `networkCreate`/`networkConnect` wired here — `composeDown` is added to this switch now since it's the same one-line shape, but its handler is Task 5's job; until then it'll fall through to the `applyCommand` switch with no case, which TypeScript's exhaustive switch will flag — add a temporary passthrough in `applyCommand` for now: see Step 5.)

In `parseCommand`, after the existing `else if (verb === 'volumeCreate')` branch, add:

```ts
  } else if (verb === 'networkCreate') {
    cmd.name = positional[0]
  }
```

(`networkConnect` takes two positional args — network name and container name — read directly from `cmd.args` at the handler, no `cmd.name`/`cmd.image` promotion needed, matching how multi-positional commands are already handled elsewhere via `cmd.args`.)

- [ ] **Step 4: Add `handleNetworkCreate`/`handleNetworkConnect` to `simulator.ts`**

```ts
function handleNetworkCreate(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"docker network create" requires at least 1 argument.', error: true }
  }
  if (state.networks[cmd.name]) {
    return { state, output: `Error response from daemon: network with name ${cmd.name} already exists`, error: true }
  }
  return {
    state: { ...state, networks: { ...state.networks, [cmd.name]: { name: cmd.name } } },
    output: cmd.name,
  }
}

function handleNetworkConnect(state: DockerState, cmd: ParsedCommand): CommandResult {
  const [networkName, containerName] = cmd.args
  if (!networkName || !containerName) {
    return { state, output: '"docker network connect" requires 2 arguments.', error: true }
  }
  if (!state.networks[networkName]) {
    return { state, output: `Error: No such network: ${networkName}`, error: true }
  }
  const container = state.containers[containerName]
  if (!container) {
    return { state, output: `Error: No such container: ${containerName}`, error: true }
  }
  if (container.networks.includes(networkName)) {
    return { state, output: '' }
  }
  return {
    state: {
      ...state,
      containers: {
        ...state.containers,
        [containerName]: { ...container, networks: [...container.networks, networkName] },
      },
    },
    output: '',
  }
}
```

- [ ] **Step 5: Wire into `applyCommand`, and fix `ContainerState` literals to clear Task 1's type errors for `run` and `composeUp` only**

Add cases to the `switch (cmd.verb)` in `applyCommand`:

```ts
    case 'networkCreate': return handleNetworkCreate(state, cmd)
    case 'networkConnect': return handleNetworkConnect(state, cmd)
    case 'composeDown': return { state, output: 'not yet implemented', error: true }
```

(The `composeDown` line is a temporary stub satisfying the exhaustive switch — Task 5 replaces it with a real handler. Every other new verb from Task 1's `DockerVerb` extension — `exec`/`rmi`/`pull`/`inspect` — also needs a temporary stub here for the switch to compile; add all 4:)

```ts
    case 'exec': return { state, output: 'not yet implemented', error: true }
    case 'rmi': return { state, output: 'not yet implemented', error: true }
    case 'pull': return { state, output: 'not yet implemented', error: true }
    case 'inspect': return { state, output: 'not yet implemented', error: true }
```

In `handleRun`'s `container` construction, change:

```ts
  const container: ContainerState = { name, image: key, status: 'running', logs: [] }
```

to:

```ts
  const container: ContainerState = { name, image: key, status: 'running', logs: [], networks: [], env: {}, ports: [], mounts: [] }
```

In `handleComposeUp`'s container construction, change:

```ts
    containers = {
      ...containers,
      [service.name]: { name: service.name, image: service.image, status: 'running', logs: [] },
    }
```

to:

```ts
    containers = {
      ...containers,
      [service.name]: { name: service.name, image: service.image, status: 'running', logs: [], networks: [], env: service.env ?? {}, ports: service.ports ?? [], mounts: [] },
    }
```

- [ ] **Step 6: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/engine/simulator.test.ts
```

```bash
pnpm check
```

Expected: 0 errors (the 4 stub cases satisfy the exhaustive switch; the `run`/`composeUp` literals now include the 4 new fields).

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/parser.ts src/lib/engine/simulator.ts src/lib/engine/parser.test.ts src/lib/engine/simulator.test.ts
git commit -m "feat: docker network create/connect, container-to-network attachment"
```

---

## Task 3: `run`'s `-e`/`-p`/`-v` (env, ports, mounts)

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleRun`)
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:** Consumes `cmd.repeatedFlags['env']`/`['publish']`/`['volume']` from Task 1.

- [ ] **Step 1: Write the failing tests**

```ts
  it('run -e sets container env vars', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    const result = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { env: ['A=1', 'B=2'] }, args: ['nginx'],
    })
    expect(result.state.containers['web'].env).toEqual({ A: '1', B: '2' })
  })

  it('run -p maps ports', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    const result = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { publish: ['8080:80'] }, args: ['nginx'],
    })
    expect(result.state.containers['web'].ports).toEqual([{ host: 8080, container: 80 }])
  })

  it('run -v mounts an existing volume', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } }, volumes: { data: { name: 'data' } } }
    const result = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['data:/var/data'] }, args: ['nginx'],
    })
    expect(result.error).toBeFalsy()
    expect(result.state.containers['web'].mounts).toEqual([{ volume: 'data', path: '/var/data' }])
  })

  it('run -v rejects a volume that does not exist', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    const result = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['ghost:/data'] }, args: ['nginx'],
    })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Extend `handleRun`**

Add these helper functions right before `handleRun`:

```ts
function parseEnvFlags(values: string[]): Record<string, string> {
  const env: Record<string, string> = {}
  for (const value of values) {
    const eqIdx = value.indexOf('=')
    if (eqIdx === -1) continue
    env[value.slice(0, eqIdx)] = value.slice(eqIdx + 1)
  }
  return env
}

function parsePortFlags(values: string[]): { host: number; container: number }[] {
  const ports: { host: number; container: number }[] = []
  for (const value of values) {
    const [hostStr, containerStr] = value.split(':')
    const host = parseInt(hostStr, 10)
    const container = parseInt(containerStr, 10)
    if (!isNaN(host) && !isNaN(container)) ports.push({ host, container })
  }
  return ports
}
```

Change `handleRun`'s return statement — from:

```ts
  const container: ContainerState = { name, image: key, status: 'running', logs: [], networks: [], env: {}, ports: [], mounts: [] }

  return {
    state: { ...state, containers: { ...state.containers, [name]: container } },
    output: name,
  }
```

to:

```ts
  const mountValues = cmd.repeatedFlags['volume'] ?? []
  const mounts: { volume: string; path: string }[] = []
  for (const value of mountValues) {
    const [volumeName, path] = value.split(':')
    if (!state.volumes[volumeName]) {
      return { state, output: `docker: Error response from daemon: volume ${volumeName} not found`, error: true }
    }
    mounts.push({ volume: volumeName, path })
  }

  const container: ContainerState = {
    name,
    image: key,
    status: 'running',
    logs: [],
    networks: [],
    env: parseEnvFlags(cmd.repeatedFlags['env'] ?? []),
    ports: parsePortFlags(cmd.repeatedFlags['publish'] ?? []),
    mounts,
  }

  return {
    state: { ...state, containers: { ...state.containers, [name]: container } },
    output: name,
  }
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: docker run -e/-p/-v set container env, ports, and volume mounts"
```

---

## Task 4: `exec`, `rmi`, `pull`, `inspect`

**Files:**
- Modify: `src/lib/engine/parser.ts` (promote positional args for `exec`)
- Modify: `src/lib/engine/simulator.ts` (replace the 4 stub cases from Task 2 with real handlers)
- Modify: `src/lib/engine/parser.test.ts` (fix the now-incorrect `'rejects unknown docker verbs'` test)
- Test: `src/lib/engine/parser.test.ts`, `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Fix the now-incorrect existing test**

In `parser.test.ts`, change:

```ts
  it('rejects unknown docker verbs', () => {
    expect(parseCommand('docker exec web sh')).toBeNull()
  })
```

to:

```ts
  it('rejects unknown docker verbs', () => {
    expect(parseCommand('docker attach web')).toBeNull()
  })
```

- [ ] **Step 2: Write the failing tests**

Add to `parser.test.ts`:

```ts
  it('parses docker exec with a container name and command', () => {
    const cmd = parseCommand('docker exec web ls /var/data')
    expect(cmd?.verb).toBe('exec')
    expect(cmd?.name).toBe('web')
    expect(cmd?.args).toEqual(['ls', '/var/data'])
  })

  it('parses docker rmi', () => {
    const cmd = parseCommand('docker rmi nginx:latest')
    expect(cmd?.verb).toBe('rmi')
    expect(cmd?.name).toBe('nginx:latest')
  })

  it('parses docker pull', () => {
    const cmd = parseCommand('docker pull redis:7')
    expect(cmd?.verb).toBe('pull')
    expect(cmd?.name).toBe('redis:7')
  })

  it('parses docker inspect', () => {
    const cmd = parseCommand('docker inspect web')
    expect(cmd?.verb).toBe('inspect')
    expect(cmd?.name).toBe('web')
  })
```

Add to `simulator.test.ts`:

```ts
  it('exec requires the container to be running', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    state = applyCommand(state, { verb: 'stop', name: 'web', flags: {}, repeatedFlags: {}, args: [] }).state
    const result = applyCommand(state, { verb: 'exec', name: 'web', flags: {}, repeatedFlags: {}, args: ['ls'] })
    expect(result.error).toBe(true)
  })

  it('exec succeeds against a running container', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    const result = applyCommand(state, { verb: 'exec', name: 'web', flags: {}, repeatedFlags: {}, args: ['ls'] })
    expect(result.error).toBeFalsy()
  })

  it('rmi removes an image with no referencing containers', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    const result = applyCommand(state, { verb: 'rmi', name: 'nginx:latest', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBeFalsy()
    expect(result.state.images['nginx:latest']).toBeUndefined()
  })

  it('rmi rejects removing an image a container still references', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    const result = applyCommand(state, { verb: 'rmi', name: 'nginx:latest', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBe(true)
  })

  it('pull adds an image to state', () => {
    const state = createDockerState()
    const result = applyCommand(state, { verb: 'pull', name: 'redis:7', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBeFalsy()
    expect(result.state.images['redis:7']).toBeDefined()
  })

  it('inspect shows real container fields, not a raw dump', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    const result = applyCommand(state, { verb: 'inspect', name: 'web', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.output).toContain('Name:')
    expect(result.output).toContain('web')
  })
```

- [ ] **Step 3: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/engine/simulator.test.ts
```

- [ ] **Step 4: Add name-promotion for `exec` in `parser.ts`**

After the existing `} else if (verb === 'volumeCreate') { cmd.name = positional[0] }` (or wherever it now sits after Task 2's edits), add branches for `exec`/`rmi`/`pull`/`inspect`/`networkCreate` (all take the resource/container name as the first positional):

```ts
  } else if (verb === 'exec' || verb === 'rmi' || verb === 'pull' || verb === 'inspect') {
    cmd.name = positional[0]
  }
```

For `exec` specifically, the remaining positionals after the container name are the command to run — these are already in `cmd.args` via the generic positional-collection loop (no special handling needed, `args` naturally contains `[containerName, ...commandTokens]` — but the test above expects `cmd.args` to be JUST the command tokens, not including the container name. Since `cmd.name` is set to `positional[0]`, and `positional` still has ALL tokens including the name, `args` needs to be `positional.slice(1)` for `exec` specifically):

```ts
  const cmd: ParsedCommand = { verb, flags, repeatedFlags, args: positional }

  if (verb === 'run') {
    ...
  } else if (verb === 'exec' || verb === 'rmi' || verb === 'pull' || verb === 'inspect') {
    cmd.name = positional[0]
    if (verb === 'exec') cmd.args = positional.slice(1)
  }
```

- [ ] **Step 5: Replace the 4 stub cases in `simulator.ts` with real handlers**

```ts
function handleExec(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker exec" requires at least 1 argument.', error: true }
  const container = state.containers[cmd.name]
  if (!container) return { state, output: `Error: No such container: ${cmd.name}`, error: true }
  if (container.status !== 'running') {
    return { state, output: `Error response from daemon: Container ${cmd.name} is not running`, error: true }
  }
  return { state, output: cmd.args.join(' ') }
}

function handleRmi(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker rmi" requires at least 1 argument.', error: true }
  const key = imageKey(cmd.name)
  if (!state.images[key]) return { state, output: `Error: No such image: ${cmd.name}`, error: true }
  const referencing = Object.values(state.containers).some((c) => c.image === key)
  if (referencing) {
    return { state, output: `Error response from daemon: conflict: unable to remove repository reference "${cmd.name}" (must force) - container is using its referenced image`, error: true }
  }
  const { [key]: _removed, ...rest } = state.images
  return { state: { ...state, images: rest }, output: key }
}

function handlePull(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker pull" requires at least 1 argument.', error: true }
  const key = imageKey(cmd.name)
  const [name, tag] = key.split(':')
  const id = nextImageId()
  return {
    state: { ...state, images: { ...state.images, [key]: { name, tag, id } } },
    output: `${tag}: Pulling from library/${name}\nStatus: Downloaded newer image for ${key}`,
  }
}

function handleInspect(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker inspect" requires at least 1 argument.', error: true }
  const container = state.containers[cmd.name]
  if (container) {
    return {
      state,
      output: [
        `Name:      ${container.name}`,
        `Image:     ${container.image}`,
        `Status:    ${container.status}`,
        `Networks:  ${container.networks.join(', ') || '<none>'}`,
      ].join('\n'),
    }
  }
  const key = imageKey(cmd.name)
  const image = state.images[key]
  if (image) {
    return { state, output: [`Repository: ${image.name}`, `Tag:        ${image.tag}`, `Id:         ${image.id}`].join('\n') }
  }
  return { state, output: `Error: No such object: ${cmd.name}`, error: true }
}
```

Change the 4 stub cases in `applyCommand`'s switch from:

```ts
    case 'exec': return { state, output: 'not yet implemented', error: true }
    case 'rmi': return { state, output: 'not yet implemented', error: true }
    case 'pull': return { state, output: 'not yet implemented', error: true }
    case 'inspect': return { state, output: 'not yet implemented', error: true }
```

to:

```ts
    case 'exec': return handleExec(state, cmd)
    case 'rmi': return handleRmi(state, cmd)
    case 'pull': return handlePull(state, cmd)
    case 'inspect': return handleInspect(state, cmd)
```

- [ ] **Step 6: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/parser.ts src/lib/engine/simulator.ts src/lib/engine/parser.test.ts src/lib/engine/simulator.test.ts
git commit -m "feat: docker exec, rmi, pull, and inspect"
```

---

## Task 5: `compose down` + compose depth (`depends_on`, per-service ports/env)

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleComposeDown`, `handleComposeUp`'s `dependsOn` ordering)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
  it('compose down removes every container the compose services would have created', () => {
    const services = [
      { name: 'web', image: 'nginx:latest' },
      { name: 'db', image: 'postgres:16' },
    ]
    let state = createDockerState()
    state = applyCommand(state, { verb: 'composeUp', flags: {}, repeatedFlags: {}, args: [] }, services).state
    const result = applyCommand(state, { verb: 'composeDown', flags: {}, repeatedFlags: {}, args: [] }, services)
    expect(result.error).toBeFalsy()
    expect(result.state.containers['web']).toBeUndefined()
    expect(result.state.containers['db']).toBeUndefined()
  })

  it('compose up starts a dependent service after its dependency', () => {
    const services = [
      { name: 'web', image: 'nginx:latest', dependsOn: ['db'] },
      { name: 'db', image: 'postgres:16' },
    ]
    const state = createDockerState()
    const result = applyCommand(state, { verb: 'composeUp', flags: {}, repeatedFlags: {}, args: [] }, services)
    const dbIndex = result.output.indexOf('db')
    const webIndex = result.output.indexOf('web')
    expect(dbIndex).toBeLessThan(webIndex)
  })

  it('compose up honors per-service ports and env', () => {
    const services = [{ name: 'web', image: 'nginx:latest', ports: [{ host: 8080, container: 80 }], env: { MODE: 'prod' } }]
    const state = createDockerState()
    const result = applyCommand(state, { verb: 'composeUp', flags: {}, repeatedFlags: {}, args: [] }, services)
    expect(result.state.containers['web'].ports).toEqual([{ host: 8080, container: 80 }])
    expect(result.state.containers['web'].env).toEqual({ MODE: 'prod' })
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add `handleComposeDown` and topologically order `handleComposeUp` by `dependsOn`**

```ts
function orderByDependencies(services: ComposeService[]): ComposeService[] {
  const byName = new Map(services.map((s) => [s.name, s]))
  const ordered: ComposeService[] = []
  const visited = new Set<string>()

  function visit(service: ComposeService): void {
    if (visited.has(service.name)) return
    visited.add(service.name)
    for (const depName of service.dependsOn ?? []) {
      const dep = byName.get(depName)
      if (dep) visit(dep)
    }
    ordered.push(service)
  }

  for (const service of services) visit(service)
  return ordered
}

function handleComposeDown(state: DockerState, composeServices: ComposeService[]): CommandResult {
  if (composeServices.length === 0) {
    return { state, output: 'no configuration file provided: not found', error: true }
  }

  let containers = { ...state.containers }
  const lines: string[] = []
  for (const service of composeServices) {
    if (containers[service.name]) {
      const { [service.name]: _removed, ...rest } = containers
      containers = rest
      lines.push(`Removing ${service.name} ... done`)
    }
  }

  return { state: { ...state, containers }, output: lines.join('\n') }
}
```

Change `handleComposeUp`'s loop from:

```ts
  let containers = { ...state.containers }
  const lines: string[] = []

  for (const service of composeServices) {
    containers = {
      ...containers,
      [service.name]: { name: service.name, image: service.image, status: 'running', logs: [], networks: [], env: service.env ?? {}, ports: service.ports ?? [], mounts: [] },
    }
    lines.push(`Creating ${service.name} ... done`)
  }
```

to:

```ts
  let containers = { ...state.containers }
  const lines: string[] = []

  for (const service of orderByDependencies(composeServices)) {
    containers = {
      ...containers,
      [service.name]: { name: service.name, image: service.image, status: 'running', logs: [], networks: [], env: service.env ?? {}, ports: service.ports ?? [], mounts: [] },
    }
    lines.push(`Creating ${service.name} ... done`)
  }
```

Change the `applyCommand` switch's `composeDown` case from the Task 2 stub to:

```ts
    case 'composeDown': return handleComposeDown(state, composeServices)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: docker compose down, dependsOn-ordered compose up, per-service ports/env"
```

---

## Task 6: New `ObjectiveCheck` variants

**Files:**
- Modify: `src/lib/game/objectives.ts`
- Modify: `src/lib/game/levelManager.ts` (`checkObjective`, `VALID_CHECK_TYPES`)
- Test: `src/lib/game/levelManager.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `levelManager.test.ts` (following its existing pattern — check its current imports/helpers first):

```ts
  it('checks containersConnected objective', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
    state = applyCommand(state, { verb: 'run', name: 'a', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    state = applyCommand(state, { verb: 'run', name: 'b', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    state = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'a'] }).state
    state = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'b'] }).state

    const check: ObjectiveCheck = { type: 'containersConnected', network: 'appnet', containerA: 'a', containerB: 'b' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks containerHasEnv objective', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { env: ['MODE=prod'] }, args: ['nginx'],
    }).state

    const check: ObjectiveCheck = { type: 'containerHasEnv', name: 'web', key: 'MODE', value: 'prod' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks containerHasMount objective', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } }, volumes: { data: { name: 'data' } } }
    state = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['data:/var/data'] }, args: ['nginx'],
    }).state

    const check: ObjectiveCheck = { type: 'containerHasMount', name: 'web', volume: 'data', path: '/var/data' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks containerHasPort objective', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { publish: ['8080:80'] }, args: ['nginx'],
    }).state

    const check: ObjectiveCheck = { type: 'containerHasPort', name: 'web', host: 8080, container: 80 }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks imageNotExists objective', () => {
    const state = createDockerState()
    const check: ObjectiveCheck = { type: 'imageNotExists', name: 'nginx' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks networkExists objective', () => {
    let state = createDockerState()
    state = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
    const check: ObjectiveCheck = { type: 'networkExists', name: 'appnet' }
    expect(checkObjective(check, state, [])).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/game/levelManager.test.ts
```

- [ ] **Step 3: Add the 6 new variants to `ObjectiveCheck` in `objectives.ts`**

Change:

```ts
export type ObjectiveCheck =
  | { type: 'containerRunning'; name: string }
  | { type: 'containerNotExists'; name: string }
  | { type: 'containerCount'; status?: 'running' | 'exited'; count: number }
  | { type: 'imageExists'; name: string }
  | { type: 'commandRan'; verb: DockerVerb; name?: string }
  | { type: 'volumeExists'; name: string }
```

to:

```ts
export type ObjectiveCheck =
  | { type: 'containerRunning'; name: string }
  | { type: 'containerNotExists'; name: string }
  | { type: 'containerCount'; status?: 'running' | 'exited'; count: number }
  | { type: 'imageExists'; name: string }
  | { type: 'commandRan'; verb: DockerVerb; name?: string }
  | { type: 'volumeExists'; name: string }
  | { type: 'containersConnected'; network: string; containerA: string; containerB: string }
  | { type: 'containerHasEnv'; name: string; key: string; value: string }
  | { type: 'containerHasMount'; name: string; volume: string; path: string }
  | { type: 'containerHasPort'; name: string; host: number; container: number }
  | { type: 'imageNotExists'; name: string }
  | { type: 'networkExists'; name: string }
```

- [ ] **Step 4: Add the 6 new cases to `checkObjective` in `levelManager.ts`, and the 6 new type names to `VALID_CHECK_TYPES`**

Add these cases right after the existing `case 'volumeExists':`:

```ts
    case 'containersConnected': {
      const a = state.containers[check.containerA]
      const b = state.containers[check.containerB]
      return !!a && !!b && a.networks.includes(check.network) && b.networks.includes(check.network)
    }
    case 'containerHasEnv':
      return state.containers[check.name]?.env[check.key] === check.value
    case 'containerHasMount':
      return !!state.containers[check.name]?.mounts.some((m) => m.volume === check.volume && m.path === check.path)
    case 'containerHasPort':
      return !!state.containers[check.name]?.ports.some((p) => p.host === check.host && p.container === check.container)
    case 'imageNotExists':
      return !Object.values(state.images).some((img) => img.name === check.name)
    case 'networkExists':
      return check.name in state.networks
```

Change:

```ts
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'containerRunning',
  'containerNotExists',
  'containerCount',
  'imageExists',
  'commandRan',
  'volumeExists',
])
```

to:

```ts
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'containerRunning',
  'containerNotExists',
  'containerCount',
  'imageExists',
  'commandRan',
  'volumeExists',
  'containersConnected',
  'containerHasEnv',
  'containerHasMount',
  'containerHasPort',
  'imageNotExists',
  'networkExists',
])
```

- [ ] **Step 5: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/game/levelManager.test.ts && pnpm check && pnpm exec vitest run
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: add containersConnected, containerHasEnv/Mount/Port, imageNotExists, networkExists objective checks"
```

---

## Task 7: The `advanced` levels + registry wiring

**Files:**
- Create: `src/levels/advanced-01.json` through `advanced-10.json` (10 levels — adjust count during authoring if natural groupings suggest 8-12; write real, complete JSON for however many you land on, no placeholders)
- Modify: `src/levels/index.ts`
- Test: `src/levels/index.test.ts`

**Interfaces:** Consumes every `ObjectiveCheck`/verb/resource from Tasks 1-6. Level topics (one concept-cluster per level, chaining via increasing `difficulty`, unlocked sequentially the same way `challenges` levels are locked behind `basics` today — check `src/lib/stores/*.ts` or wherever unlock logic lives for the exact mechanism before authoring, don't assume it matches `oh-my-kube`'s `unlocks: string[]` field, this repo may gate differently):

1. **advanced-01**: `docker network create` + verify with `networkExists`.
2. **advanced-02**: `docker network connect` two pre-existing containers, verify with `containersConnected`.
3. **advanced-03**: `docker run -e` setting an env var, verify with `containerHasEnv`.
4. **advanced-04**: `docker run -v` mounting a pre-existing volume, verify with `containerHasMount`.
5. **advanced-05**: `docker run -p` mapping a port, verify with `containerHasPort`.
6. **advanced-06**: `docker exec` against a pre-seeded running container, verify with `commandRan` (verb `exec`).
7. **advanced-07**: `docker rmi` after removing the referencing container, verify with `imageNotExists`.
8. **advanced-08**: `docker pull` then `docker run` from the pulled image, verify with `containerRunning`.
9. **advanced-09**: `docker inspect`, verify with `commandRan` (verb `inspect`) — inspect is read-only so this is the only meaningful check available.
10. **advanced-10 (capstone)**: combine network create/connect + env + a multi-service `composeUp` with `dependsOn`, then `compose down` — multiple objectives spanning `networkExists`/`containersConnected`/`containerCount`.

- [ ] **Step 1: Check the actual unlock/progression mechanism before authoring any level JSON**

```bash
grep -rn "unlocks\|LevelCategory\|category ===" src/lib/stores/*.ts src/screens/*.svelte 2>/dev/null | head -20
```

Confirm how `challenges` levels are gated behind `basics` completion today, and replicate the SAME mechanism for gating `advanced` levels behind `challenges` completion (or whatever the actual current gating unit is) — don't invent a new field-based mechanism if this repo already has a working one.

- [ ] **Step 2: Write the 10 level JSON files**

Each level's `initialState` must include all 4 `DockerState` top-level keys (`images`, `containers`, `volumes`, `networks`) fully enumerated, matching the existing convention in every shipped level (see `basics-01.json` for the pattern — it explicitly writes `"containers": {}, "volumes": {}` even when empty). Write complete, real JSON for each of the 10 — no placeholders. Follow the exact schema in `objectives.ts`'s `Level` interface and the concept/objective/hint mapping in the numbered list above.

- [ ] **Step 3: Wire into `src/levels/index.ts`**

Add the 10 imports and 10 entries to `RAW_LEVELS`, following the exact pattern already there for `basics01`..`challenges04`.

- [ ] **Step 4: Run the full suite**

```bash
pnpm exec vitest run
```

Expected: all levels register without a `validateLevel` throw (this is itself a meaningful test — a malformed level fails loudly, per `levelManager.ts`'s own design), `src/levels/index.test.ts`'s registration count assertion updated to the new total (check its current hardcoded count first), and — if this repo has an equivalent to `oh-my-kube`'s `levelSolvability.test.ts` (a hint-replay-through-the-real-engine harness) — that suite green too. If no such harness exists in this repo, note this gap in your report; it may be worth flagging as a follow-up (this repo's Wave 1 didn't build one, per the audit — not this plan's job to add one unless it's trivial).

- [ ] **Step 5: Commit**

```bash
git add src/levels/advanced-*.json src/levels/index.ts src/levels/index.test.ts
git commit -m "feat: add advanced tier — 10 new levels (networks, mounted volumes, env, ports, exec, image lifecycle, compose depth)"
```

---

## Task 8: Full regression check + push

**Files:** none (verification + repository operation only)

- [ ] **Step 1: Full verification**

```bash
pnpm check && pnpm exec vitest run
```

- [ ] **Step 2: Push**

```bash
git log origin/master..HEAD --oneline
git push
```

---

## Self-Review Notes (writing-plans skill requirement)

**Spec coverage:** all 5 spec items (data model, parser fix, new/extended verbs, new objective checks, level content) covered across 8 tasks. Explicit non-goals (restart policies/healthchecks, real Dockerfile parsing, real Compose YAML, anonymous volumes, real registries) are respected — no task touches `build`'s fake-id logic, no task adds a real filesystem/YAML parser.

**Placeholder scan:** every step has real, complete code reflecting the actual current state of each file (verified live before writing this plan) — Task 7's 10 level JSONs are the one place this plan describes content by topic rather than literal JSON (matching how the sibling `oh-my-kube` Wave 2a plan handled its own 10-level task), since exact wording/hint phrasing is legitimately an authoring judgment call, not a design decision.

**Type consistency check:** `repeatedFlags` keys (`env`/`publish`/`volume`) are spelled identically across the parser (Task 1), `handleRun` (Task 3), and every test that constructs a `ParsedCommand` literal directly (Tasks 2-6). `ContainerState`'s 4 new fields (`networks`/`env`/`ports`/`mounts`) are populated with the same shapes everywhere they're constructed (`handleRun`, `handleComposeUp`, and implicitly via `networkConnect`'s spread-update) — cross-checked field-by-field across Tasks 1-5.
