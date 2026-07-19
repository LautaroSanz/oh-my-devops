# oh-my-docker: Wave 2b Implementation Plan (Fidelity Fixes + Real Uptime)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden the existing engine (bug fixes, phantom-resource fix, real uptime) with zero new verbs, zero new resource types, zero level content changes, and zero behavior change to any `ObjectiveCheck`.

**Reference specs:**
- `/home/lautaro/Documentos/GitHub/oh-my-docker/docs/superpowers/specs/2026-07-19-oh-my-docker-wave2b-i-fidelity-fixes-design.md`
- `/home/lautaro/Documentos/GitHub/oh-my-docker/docs/superpowers/specs/2026-07-19-oh-my-docker-wave2b-ii-real-uptime-design.md`

**Tech Stack:** TypeScript, Vitest, pnpm, Svelte 5 (svelte-check for typecheck).

## Global Constraints

- No semicolons, single quotes — confirmed existing convention (`grep -c ';$' src/lib/engine/simulator.ts` → 0).
- After **every** task: run `pnpm test` (full suite) and `pnpm run check` (svelte-check/tsc) and confirm 0 failures / 0 errors, AND confirm `src/levels/index.test.ts` (the file that registers all 18 levels and replays each one's scripted solution against the real engine) still passes unchanged — this is the load-bearing safety check for this entire wave. Never skip it, never treat a red level-solvability test as "fix the test" — if a level test goes red, the implementation broke something real and must be fixed, not the test.
- Zero edits to any file under `src/levels/*.json`. If a task seems to need one, stop and re-read the spec's risk check — it was verified empirically that none are needed.
- No `Date.now()`, no `setTimeout`/`setInterval`, no `Math.random()` anywhere in new code (Task 4 in particular).

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-docker` first.

---

## Task 1: `docker run -v` rejects a mount value with no colon-separated target path

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleRun`'s mount-parsing loop)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: RED** — add to the `describe('run', ...)` block in `simulator.test.ts`:

```ts
it('run -v rejects a mount value with no target path', () => {
  let state = createDockerState()
  state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } }, volumes: { data: { name: 'data' } } }
  const result = applyCommand(state, {
    verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['data'] }, args: ['nginx'],
  })
  expect(result.error).toBe(true)
  expect(result.output).toContain('invalid volume specification')
  expect(result.state.containers['web']).toBeUndefined()
})

it('run -v rejects a mount value with an empty target path', () => {
  let state = createDockerState()
  state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } }, volumes: { data: { name: 'data' } } }
  const result = applyCommand(state, {
    verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['data:'] }, args: ['nginx'],
  })
  expect(result.error).toBe(true)
  expect(result.output).toContain('invalid volume specification')
})
```

Run `pnpm exec vitest run src/lib/engine/simulator.test.ts` — confirm both fail (the current code silently pushes a corrupted mount and succeeds).

- [ ] **Step 2: GREEN** — in `handleRun`'s mount loop (`simulator.ts:64-72`), before the existence check, validate both parts are non-empty:

```ts
for (const value of mountValues) {
  const [volumeName, path] = value.split(':')
  if (!volumeName || !path) {
    return { state, output: `docker: Error response from daemon: invalid volume specification: '${value}'`, error: true }
  }
  if (!state.volumes[volumeName]) {
    return { state, output: `docker: Error response from daemon: volume ${volumeName} not found`, error: true }
  }
  mounts.push({ volume: volumeName, path })
}
```

Run the test file again — confirm green.

- [ ] **Step 3: Full verification** — `pnpm test` (0 failures) and `pnpm run check` (0 errors). Confirm `src/levels/index.test.ts` still passes (it's part of the full suite run).

- [ ] **Step 4: Commit** — `fix: reject docker run -v mount values with no target path`

---

## Task 2: `docker inspect` reaches volumes

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleInspect`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: RED**

```ts
it('inspect shows a volume by name', () => {
  let state = createDockerState()
  state = { ...state, volumes: { data: { name: 'data' } } }
  const result = applyCommand(state, { verb: 'inspect', name: 'data', flags: {}, repeatedFlags: {}, args: [] })
  expect(result.error).toBeUndefined()
  expect(result.output).toContain('Name:')
  expect(result.output).toContain('data')
})
```

Run `pnpm exec vitest run src/lib/engine/simulator.test.ts` — confirm it fails (`Error: No such object: data` today).

- [ ] **Step 2: GREEN** — add a volume branch to `handleInspect` between the image branch and the final not-found return:

```ts
const volume = state.volumes[cmd.name]
if (volume) {
  return { state, output: `Name:        ${volume.name}` }
}
```

Run again — confirm green.

- [ ] **Step 3: Full verification** — `pnpm test`, `pnpm run check`, confirm level-solvability suite still green.

- [ ] **Step 4: Commit** — `feat: docker inspect reaches volumes`

---

## Task 3: `docker inspect` reaches networks, with a real `Containers:` cross-reference

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleInspect`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: RED**

```ts
it('inspect shows a network by name with no connected containers', () => {
  let state = createDockerState()
  state = { ...state, networks: { appnet: { name: 'appnet' } } }
  const result = applyCommand(state, { verb: 'inspect', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] })
  expect(result.error).toBeUndefined()
  expect(result.output).toContain('Name:')
  expect(result.output).toContain('Containers:  <none>')
})

it('inspect shows a network\'s real connected containers', () => {
  let state = createDockerState()
  state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
  state = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
  state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
  state = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'web'] }).state
  const result = applyCommand(state, { verb: 'inspect', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] })
  expect(result.output).toContain('Containers:  web')
})
```

Run and confirm both fail.

- [ ] **Step 2: GREEN** — add a network branch to `handleInspect`, after the volume branch:

```ts
const network = state.networks[cmd.name]
if (network) {
  const connected = Object.values(state.containers).filter((c) => c.networks.includes(network.name))
  const containerList = connected.length > 0 ? connected.map((c) => c.name).join(', ') : '<none>'
  return {
    state,
    output: [`Name:        ${network.name}`, `Containers:  ${containerList}`].join('\n'),
  }
}
```

Run again — confirm green.

- [ ] **Step 3: Full verification** — `pnpm test`, `pnpm run check`, level-solvability suite.

- [ ] **Step 4: Commit** — `feat: docker inspect reaches networks with a real connected-container cross-reference`

---

## Task 4: `DockerState.time` + the single mutating-verb tick point

**Files:**
- Modify: `src/lib/engine/resources.ts` (`DockerState.time`)
- Modify: `src/lib/engine/simulator.ts` (`createDockerState`, `applyCommand`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: RED**

```ts
describe('state.time', () => {
  it('starts at 0', () => {
    expect(createDockerState().time).toBe(0)
  })

  it('advances by 30 on a mutating verb', () => {
    const result = applyCommand(state, parseCommand('docker run --name web -d nginx')!)
    expect(result.state.time).toBe(30)
  })

  it('does not advance on a read-only verb', () => {
    const ran = applyCommand(state, parseCommand('docker run --name web -d nginx')!)
    const result = applyCommand(ran.state, parseCommand('docker ps')!)
    expect(result.state.time).toBe(ran.state.time)
  })

  it('does not advance on inspect, logs, images, or exec', () => {
    let s = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
    const before = s.time
    s = applyCommand(s, parseCommand('docker inspect web')!).state
    s = applyCommand(s, parseCommand('docker logs web')!).state
    s = applyCommand(s, parseCommand('docker images')!).state
    s = applyCommand(s, { verb: 'exec', name: 'web', flags: {}, repeatedFlags: {}, args: ['ls'] }).state
    expect(s.time).toBe(before)
  })
})
```

Add this inside the existing top-level `describe('applyCommand', ...)` block so it shares the `beforeEach` (`state` already has the `nginx:latest` image seeded). Run `pnpm exec vitest run src/lib/engine/simulator.test.ts` — confirm all four fail (`state.time` doesn't exist yet).

- [ ] **Step 2: GREEN**

`resources.ts`: add `time: number` to `DockerState`.

`simulator.ts`:
```ts
export function createDockerState(): DockerState {
  return { images: {}, containers: {}, volumes: {}, networks: {}, time: 0 }
}

const MUTATING_VERBS: ReadonlySet<DockerVerb> = new Set([
  'run', 'stop', 'rm', 'build', 'volumeCreate', 'composeUp', 'composeDown',
  'networkCreate', 'networkConnect', 'rmi', 'pull',
])
const TICK_SECONDS = 30

export function applyCommand(
  state: DockerState,
  cmd: ParsedCommand,
  composeServices: ComposeService[] = [],
): CommandResult {
  const tickedState = MUTATING_VERBS.has(cmd.verb) ? { ...state, time: state.time + TICK_SECONDS } : state

  switch (cmd.verb) {
    case 'run': return handleRun(tickedState, cmd)
    // ...every other case uses tickedState instead of state...
  }
}
```

Update every case in the switch to pass `tickedState` instead of `state`. Also update the handful of `simulator.test.ts`/`levelManager.test.ts` inline `DockerState` object literals (the ones constructed directly, e.g. `{ images: {}, containers: {...}, volumes: {}, networks: {} }`) to include `time: 0` — find them via `grep -n "networks: {}" src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts` and add `time: 0` to each (mechanical, same kind of fixture update Wave 2a's own `a5088d0` commit did when `networks` was added).

Run again — confirm green.

- [ ] **Step 3: Full verification** — `pnpm test`, `pnpm run check`, level-solvability suite. Pay special attention here: this task touches the most files of the whole plan (every `DockerState` literal in two test files) — a stray missed literal will show up as a type error from `svelte-check`, not a test failure, so don't skip the typecheck step.

- [ ] **Step 4: Commit** — `feat: add a single deterministic time tick, gated to mutating verbs`

---

## Task 5: `ContainerState.createdAt`/`finishedAt` + `formatUptime` + real `STATUS` column

**Files:**
- Modify: `src/lib/engine/resources.ts` (`ContainerState.createdAt`, `ContainerState.finishedAt?`)
- Modify: `src/lib/engine/simulator.ts` (`handleRun`, `handleComposeUp`, `handleStop`, `handlePs`, new `formatUptime`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: RED**

```ts
describe('formatUptime', () => {
  // exported alongside applyCommand/createDockerState for direct unit testing
  it('renders seconds under a minute', () => {
    expect(formatUptime(30)).toBe('30 seconds')
  })
  it('renders "About a minute" at exactly 60s', () => {
    expect(formatUptime(60)).toBe('About a minute')
  })
  it('renders whole minutes', () => {
    expect(formatUptime(150)).toBe('2 minutes')
  })
})

describe('ps shows real uptime', () => {
  it('running container STATUS reflects elapsed ticks since creation', () => {
    const created = applyCommand(state, parseCommand('docker run --name web -d nginx')!)
    const later = applyCommand(created.state, parseCommand('docker network create scratch')!)
    const result = applyCommand(later.state, parseCommand('docker ps')!)
    expect(result.output).toContain('Up 30 seconds')
  })

  it('exited container STATUS reflects elapsed ticks since it stopped, not since creation', () => {
    let s = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
    s = applyCommand(s, parseCommand('docker network create scratch')!).state // burn one extra tick before stopping
    s = applyCommand(s, parseCommand('docker stop web')!).state
    const result = applyCommand(s, parseCommand('docker ps -a')!)
    expect(result.output).toContain('Exited (0) 0 seconds ago')
  })
})
```

Run `pnpm exec vitest run src/lib/engine/simulator.test.ts` — confirm these fail (`formatUptime` doesn't exist, `STATUS` still renders bare `Up`/`Exited`).

- [ ] **Step 2: GREEN**

`resources.ts`: add `createdAt: number` and `finishedAt?: number` to `ContainerState`.

`simulator.ts`:
```ts
export function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`
  const minutes = Math.floor(seconds / 3600 < 1 ? seconds / 60 : 0) // see full ladder below
  ...
}
```

(Write the real ladder per the spec: seconds under 60; `About a minute` at exactly 1 minute else `${m} minutes` under an hour; `About an hour` at exactly 1 hour else `${h} hours` under a day; `${d} days` beyond that.)

Stamp `createdAt: tickedState.time` in `handleRun`'s container object and in `handleComposeUp`'s per-service container object. Stamp `finishedAt: state.time` in `handleStop`'s updated container (the `state` parameter `handleStop` receives is already the post-tick `tickedState` from `applyCommand`).

`handlePs`:
```ts
const rows = containers.map((c) => {
  const status = c.status === 'running'
    ? `Up ${formatUptime(state.time - (c.createdAt ?? 0))}`
    : `Exited (0) ${formatUptime(state.time - (c.finishedAt ?? c.createdAt ?? 0))} ago`
  return `${c.name.slice(0, 12).padEnd(15)}${c.image.padEnd(16)}${status.padEnd(10)}${c.name}`
})
```

Update every `ContainerState` literal in `simulator.test.ts`/`levelManager.test.ts` that doesn't go through `applyCommand` (constructed directly as object literals) to add `createdAt: 0` — same mechanical sweep as Task 4, find via the same grep plus checking each literal's shape.

Run again — confirm green.

- [ ] **Step 3: Full verification** — `pnpm test`, `pnpm run check`, level-solvability suite (all 18 levels' `docker ps`/`docker ps -a` steps, if any hint/solution uses them, must still parse and their objective checks — which never read `STATUS` text — must still pass).

- [ ] **Step 4: Commit** — `feat: docker ps STATUS shows real elapsed uptime instead of a bare placeholder`

---

## Final pass

- [ ] Re-read both specs' "Explicitly out of scope" sections and confirm nothing in the diff crept past them (no new verbs, no new resource types, no level JSON edits, no `Date.now()`/timers/`Math.random`).
- [ ] `pnpm test` and `pnpm run check` one more time, clean.
- [ ] Self-review the full diff (`git diff master` against the pre-Wave-2b commit, or review each commit) — or dispatch a code-reviewer subagent — before pushing.
- [ ] Push directly to `origin/master` (per explicit repo-owner authorization for this task).
