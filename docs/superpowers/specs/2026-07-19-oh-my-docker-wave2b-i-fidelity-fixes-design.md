# oh-my-docker: Wave 2b-i — Engine Bug Fixes and Cheap Fidelity Wins

## Context

Wave 2a (domain depth: networks, mounted volumes, env vars, exec, ports, compose depth, image lifecycle — 18 levels total) shipped and was audited fresh, file by file, top to bottom: `resources.ts`, `parser.ts`, `simulator.ts` (the entire engine), plus `levelManager.ts`/`objectives.ts`/`scoring.ts` (the game layer). Following the sibling `oh-my-kube` project's precedent, this is **Wave 2b**: a fidelity/realism hardening pass over the engine that already exists, not new mechanics or levels.

The audit found the gap splits into two independently-shippable fronts, not three:

- **2b-i (this doc)** — real bugs and a cheap win: a silent state-corruption gap in flag validation, and a phantom-resource bug where two fully-modeled resource types are unreachable through the engine's one general-purpose lookup verb. Zero risk to the 18 shipped levels.
- **2b-ii (follow-up)** — make `docker ps`'s `STATUS` column show real elapsed uptime instead of a bare static `Up`/`Exited` placeholder, via a single deterministic tick counter (not a wall clock).

**A third front does not apply and is not pursued.** `oh-my-kube`'s Wave 2b-iii replaced a *generic* `get`/`describe` dispatch path (raw camelCase field dumps shared across many resource kinds) with real per-kind formatting. This engine has no such generic dispatch path — `handlePs`, `handleImages`, and `handleInspect` are already hand-written, bespoke formatters for every resource kind they currently reach (confirmed by reading all of `simulator.ts`; there is no `genericResource.ts`-equivalent). The one output-formatting gap that *does* exist (volumes/networks having no `inspect` output at all) is a symptom of the phantom-resource bug below, and its fix (item 2) gives them real bespoke formatting matching the existing container/image style from the start — it does not need or get its own front.

## Scope: two independent fixes

### 1. `docker run -v` with a missing target path silently corrupts `ContainerState.mounts`

`src/lib/engine/simulator.ts:64-72`, inside `handleRun`, for each `-v`/`--volume` value:

```ts
for (const value of mountValues) {
  const [volumeName, path] = value.split(':')
  if (!state.volumes[volumeName]) {
    return { state, output: `docker: Error response from daemon: volume ${volumeName} not found`, error: true }
  }
  mounts.push({ volume: volumeName, path })
}
```

`value.split(':')` on an input with no colon (e.g. `-v mydata` — the user forgot the `:/target/path` half) yields `['mydata']`; destructuring gives `path: undefined`. If `mydata` happens to already exist as a volume, the existence check passes and `mounts.push({ volume: 'mydata', path: undefined })` runs — silently violating `ContainerState.mounts`'s own type (`{ volume: string; path: string }[]`, `path` required to be a `string`) and producing a container whose mount can never satisfy `containerHasMount`'s path string-equality check, with zero feedback to the player about why. This is the same bug shape as `oh-my-kube`'s Wave 2b-i `--replicas=abc` fix: a flag accepted with no validation, corrupting downstream state silently instead of erroring. A trailing-colon value (`-v mydata:`, empty path) or leading-colon value (`-v :/path`, empty volume name) hit the same gap — `path`/`volumeName` is an empty string rather than `undefined`, but equally never a meaningful mount.

**Fix:** validate that splitting on `:` yields both a non-empty `volumeName` and a non-empty `path` *before* the existence check runs (matching real Docker's actual validation order — syntax before lookup). On failure, return `` `docker: Error response from daemon: invalid volume specification: '${value}'` `` — this is real Docker's own verbatim error string for a malformed mount spec, not an invented message. A three-part value (`-v mydata:/path:ro`) keeps working exactly as today (the `:ro`/`:rw` suffix is silently ignored, an existing, deliberate Wave 2a simplification per that spec's "no bind-mount modeling" scope note — untouched by this fix).

### 2. `volumes` and `networks` are phantom resources under `docker inspect`

`VolumeState` and `NetworkState` (`resources.ts`) are full first-class state slices with their own dedicated create verbs (`volumeCreate`, `networkCreate`). But `docker inspect` — this engine's one general-purpose "look up any resource by name" verb — only ever checks two of the four resource collections:

```ts
function handleInspect(state: DockerState, cmd: ParsedCommand): CommandResult {
  ...
  const container = state.containers[cmd.name]
  if (container) { ... }
  const key = imageKey(cmd.name)
  const image = state.images[key]
  if (image) { ... }
  return { state, output: `Error: No such object: ${cmd.name}`, error: true }
}
```

(`src/lib/engine/simulator.ts:310-330`.) A volume or network created moments earlier in the very same session — demonstrably real, live state — is reported identically to a genuinely nonexistent name: `Error: No such object: NAME`. This is the exact "resource fully modeled internally but a lookup verb never routes to it" bug shape as `oh-my-kube`'s Wave 2b-i `replicasets` fix (fully modeled, unreachable via `get`/`describe`/`delete`).

**Fix:** extend `handleInspect`'s existing container → image fallback chain with two more branches, in the same bespoke-real-field style already used (not a raw dump):

- **Volume:** `Name:        ${volume.name}` (the only field this engine's `VolumeState` models — no `Driver`/`Mountpoint`/`Labels` data exists to honestly report, and inventing plausible-looking values for fields the engine never tracks would be fabrication, not fidelity; matches the sibling project's "honest placeholder or omit, never invent" principle).
- **Network:** `Name:        ${network.name}` plus `Containers:  ${...}` — a real, non-fabricated field: `NetworkState` itself has no reverse-index of members, but `ContainerState.networks: string[]` already stores the forward reference, so `Containers:` is computed by scanning `state.containers` for any container whose `networks` array includes this network's name (the same kind of live cross-reference `oh-my-kube`'s HPA/ReplicaSet Wave 2b-iii fixes used, reading directly from state rather than inventing a new field). Renders `<none>` when no container is connected, joined-by-comma names otherwise.

Fallback order becomes container → image → volume → network → `No such object`. This ordering matters only in the degenerate case where two different resource kinds share the exact same name — not exercised by any shipped level (verified below).

## Explicitly out of scope

- **No new verbs.** `docker volume ls` / `docker network ls` do not exist and are not added — that's new command surface, not hardening an existing one. `inspect` is the one verb already capable of reaching arbitrary resources by name; this fix only completes its existing fallback chain.
- **No change to `docker network connect`'s idempotent-reconnect behavior.** The audit specifically checked whether repeating a `network connect` should error (real Docker does). It doesn't here, but this is an existing, deliberately tested Wave 2a decision (`simulator.test.ts`: *"connecting to the same network twice is idempotent, not an error"*), not an unvalidated gap — changing it would alter already-decided, already-tested behavior, which is out of scope for a hardening pass.
- **No `-e KEY` (no `=`) validation.** Unlike the `-v` bug, a malformed `-e` value is silently and *cleanly* skipped (`parseEnvFlags` only writes an entry when `=` is present) — no corrupted entry is ever added to `ContainerState.env`. Same for malformed `-p` values (`parsePortFlags` only pushes fully-numeric pairs). Only `-v`'s bug leaves a structurally invalid entry in state; the other two flags already degrade gracefully.
- **No richer `Driver`/`Mountpoint`/`Labels`/`Scope` fields on volume or network inspect output.** Nothing in this engine's data model tracks them; inventing values would be fabrication, not the "honest, real-shaped" output this fix is going for.

## Risk check

Both fixes were checked against the real `ObjectiveCheck` type (`src/lib/game/objectives.ts`) and every one of the 18 shipped levels (`src/levels/*.json`):

- `containerHasMount` reads `state.containers[name].mounts` (structured `{volume, path}` data), never inspect output text. Every `-v` invocation across every level's hints/scripted solutions was grepped (`grep -n '\-v ' src/levels/*.json`) — the only two occurrences (`advanced-04.json`) use a fully-formed `volume:path` value. No shipped level's solution ever passes a malformed `-v`, so making it a hard error changes nothing about level solvability; it only replaces silent corruption with a clear error for input no level relies on.
- No `ObjectiveCheck` variant reads `docker inspect`'s output text at all (`commandRan` only checks that a verb+optional-name pair was issued, never what it printed). Only one level (`advanced-09`) even uses `inspect` in its solution, and it targets a container (`docker inspect app`), a path already reachable before this fix — completely unaffected by the new volume/network branches.
- No shipped level's initial state or objectives reference a volume and a network sharing the same name, so the new container→image→volume→network fallback order is never actually exercised in an ambiguous case.

Confirmed safe to implement without touching any level JSON.

## Testing

Each fix gets a RED→GREEN test in `simulator.test.ts` (the file that already covers `handleRun`'s other validation branches and `handleInspect`), following the same one-area-at-a-time TDD pattern Wave 2a used. No new test files needed.
