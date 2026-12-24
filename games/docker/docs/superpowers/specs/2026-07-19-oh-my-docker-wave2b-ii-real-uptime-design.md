# oh-my-docker: Wave 2b-ii — Real Container Uptime (`docker ps`'s `STATUS` stops being a bare placeholder)

## Context

Second of the two Wave 2b fronts (per the Wave 2b-i spec's own context section, which found the total gap splits into two independently-shippable pieces, not three — no generic-output-formatting front applies to this engine).

`docker ps`'s `STATUS` column (`src/lib/engine/simulator.ts:91-102`, `handlePs`) already exists as a display concept meant to represent uptime — real Docker's actual `docker ps` shows `Up 5 minutes` or `Exited (0) 2 minutes ago`. This engine's current implementation renders only the bare word:

```ts
const rows = containers.map(
  (c) => `${c.name.slice(0, 12).padEnd(15)}${c.image.padEnd(16)}${(c.status === 'running' ? 'Up' : 'Exited').padEnd(10)}${c.name}`,
)
```

`Up` or `Exited`, full stop — every container looks identically, permanently brand-new, whether it was created in the level's very first command or its last. This is exactly the "fake/static time-like concept" pattern the sibling `oh-my-kube` project's Wave 2b-ii fixed for `AGE` (a real display concept, degenerated to a placeholder): the column already exists and already claims to be about elapsed time, it just never had any elapsed time to compute from. Root-cause investigation found the same underlying gap kube had: **no resource type in this engine has a creation timestamp field at all**, and `DockerState` has no clock.

This does **not** conflict with this repo's own established "fully synchronous, deterministic, no timers, no `Math.random`" architecture constraint (stated explicitly in the Wave 1 progression spec, which deliberately rejected a *wall-clock* time bonus in scoring). The mechanism below is a plain incrementing counter advanced synchronously inside `applyCommand` — no `Date.now()`, no `setTimeout`, no randomness — the exact same category of thing `nextContainerName()`/`nextImageId()` (`simulator.ts:7-18`) already are. It changes *what a fixed placeholder column displays*, not *when or how often the engine runs*.

## Scope

### 1. `DockerState` gains a tick counter: `time: number`

`resources.ts`: `DockerState.time: number`. `createDockerState()` initializes it to `0`.

### 2. A single, explicit tick point, gated to mutating verbs only

```ts
const MUTATING_VERBS: ReadonlySet<DockerVerb> = new Set([
  'run', 'stop', 'rm', 'build', 'volumeCreate', 'composeUp', 'composeDown',
  'networkCreate', 'networkConnect', 'rmi', 'pull',
])
const TICK_SECONDS = 30
```

At the very top of `applyCommand`, before the verb switch: if `cmd.verb` is in `MUTATING_VERBS`, advance `state = { ...state, time: state.time + TICK_SECONDS }` before dispatching. This is the *only* place `state.time` ever changes.

The five verbs that do **not** tick — `ps`, `images`, `logs`, `exec`, `inspect` — are exactly the verbs whose own handlers never construct a new state object; they only read and reformat what's already there. This isn't an arbitrary editorial split: `exec`'s own introducing spec (Wave 2a) explicitly describes it as producing "canned/deterministic output the same way `logs` already does" — grouping it with the read-only verbs by its own original design intent, not a new judgment call made here. `docker ps`/`docker images`/`docker inspect` are conventional read/list/describe operations in real Docker too; looking at the cluster shouldn't itself age it, matching the same principle kube's Wave 2b-ii used for `get`/`describe`/`logs`.

30 seconds per mutating command (not 1s, not a "realistic" round-trip latency) is deliberate: shipped levels run 1-6 commands total (see every level's `maxCommands`), so a smaller increment would leave `STATUS` showing single-digit seconds throughout an entire level — barely distinguishable from the `Up`/`Exited` bare-word bug this fixes. 30s/command means a several-action level visibly shows `Up 1 minute`–`Up 3 minutes` by the end, reading as genuine elapsed time. Matches the sibling project's own reasoning and constant for the same tradeoff.

### 3. `ContainerState` gains `createdAt: number` and `finishedAt?: number`

`handleRun` and `handleComposeUp` (the only two places that construct a new `ContainerState`) stamp `createdAt: state.time` — automatically the post-tick value, since the tick happens before dispatch. `handleStop` stamps `finishedAt: state.time` when it flips a container from `running` to `exited`. `finishedAt` stays `undefined` for a container that has never been stopped; there is nothing dishonest to place there before that happens, so it is optional rather than defaulted.

Existing level JSON files that pre-populate already-running containers in `initialState` (9 of the 18 levels) are **not** modified to add `createdAt`. `RAW_LEVELS` is loaded and registered as `unknown[]` (`src/levels/index.ts`) and cast via the existing hand-written `validateLevel` guard, which never deep-validates per-container field completeness — the same "the type is a contract at the boundary, not a deep runtime guarantee" looseness this codebase already has for every level JSON. At render time (`formatUptime(state.time - (c.createdAt ?? 0))`), a missing `createdAt` defaults to `0` — the honest interpretation for a container that was already there before the player's first action: it's aged exactly as much as the player has done so far, which is precisely correct for something that pre-existed the session.

### 4. `formatUptime(seconds: number): string` + wiring into `STATUS`

A small, real-Docker-shaped humanized-duration ladder (co-located in `simulator.ts` near the other formatting helpers):

- `< 60s` → `${s} seconds` (`1 second` singular; unreachable in practice at a 30s tick granularity, implemented anyway for correctness rather than leaving a hidden edge case)
- `< 3600s` → `About a minute` at exactly 1 minute, else `${m} minutes`
- `< 86400s` → `About an hour` at exactly 1 hour, else `${h} hours`
- `>= 86400s` → `${d} days`

`handlePs`'s `STATUS` column becomes:
- running: `Up ${formatUptime(state.time - (c.createdAt ?? 0))}`
- exited: `Exited (0) ${formatUptime(state.time - (c.finishedAt ?? c.createdAt ?? 0))} ago`

The hardcoded `(0)` exit code matches real Docker's exact `Exited (N)` shape without inventing exit-code semantics this engine has never modeled — every stop in this game is a clean `docker stop`, so `0` (success) is the one honest constant to use, not an arbitrary placeholder.

## Explicitly out of scope

- **No `CREATED` column on `docker images`.** Unlike `ps`'s `STATUS`, `docker images`'s header (`REPOSITORY   TAG      IMAGE ID`) has no time-related placeholder today, not even a degenerate one — adding one now would be introducing a new display concept, not hardening an existing one. Per this wave's own scoping discipline (forcing a time concept where the domain doesn't already gesture at it is explicitly out), this is left alone. `ImageState`/`VolumeState`/`NetworkState` gain no timestamp fields in this pass.
- **No `Created:` line added to `docker inspect` output** for containers, images, volumes, or networks (including the two new branches Wave 2b-i just added for volumes/networks) — same reasoning: no existing placeholder to hardestn there today.
- **No change to scoring, hints, or `maxCommands` semantics.** `state.time` is purely a rendering input for `STATUS`; `scoring.ts` and `levelValidation` never read it.
- **30s is a flat constant**, not configurable or varied per verb — a `run` and a `rmi` cost the same simulated 30s. Revisit only if a future level design genuinely needs finer-grained timing.

## Risk check

Verified against the real `ObjectiveCheck` type (`src/lib/game/objectives.ts`) and all 18 shipped levels: no check variant reads `STATUS` text, `state.time`, `createdAt`, or `finishedAt` — every check keys off structured fields (`status` enum, name/existence, env/mount/port values, network membership) that this spec never touches. `containerCount`'s optional `status` filter reads the same `'running' | 'exited'` enum as before, untouched by this spec. No level's `maxCommands` budget is affected since this spec adds no command a level's hints issue and removes none. Confirmed safe to implement without touching any level JSON.

## Testing

RED→GREEN tests land in `simulator.test.ts`: the tick only firing on mutating verbs (a `ps`/`logs`/`images`/`exec`/`inspect` call leaves `state.time` unchanged; a `run`/`stop`/etc. call advances it by exactly 30), `createdAt`/`finishedAt` stamping on `run`/`composeUp`/`stop`, and `formatUptime`'s ladder directly. `handlePs`'s existing `describe('ps', ...)` tests get new assertions for the real `STATUS` text instead of the bare word. Same one-area-at-a-time TDD pattern as Wave 2a and 2b-i.
