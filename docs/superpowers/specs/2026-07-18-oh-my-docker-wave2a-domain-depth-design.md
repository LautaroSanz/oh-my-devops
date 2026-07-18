# oh-my-docker: Wave 2a — Domain Depth (Networks, Mounted Volumes, Env, Exec, Ports, Compose Depth, Image Lifecycle)

## Context

`oh-my-docker` just finished Wave 1 (progression/engagement: achievements, save/load, star scoring, hints, onboarding) with 8 levels total (4 "basics" + 4 "challenges") covering: single-container lifecycle (`run`/`ps`/`stop`/`rm`/`logs`), `build`, `volume create` (never mounted to anything), and `compose up` (bulk-creating containers from a level-authored service list, no ports/env/networks/`depends_on`).

**Naming note:** this repo's own spec history uses "Wave 1/2/3/4" for a different roadmap than the sibling `oh-my-kube` project's "Wave 1/2a/2b/2c" convention — here, Waves 2/3 are earmarked (in the Wave 1 spec) for a visual dashboard and a live config editor, not new levels, and what this document covers was internally labeled **"Wave 4: profundidad de dominio."** This document is titled "Wave 2a" to stay consistent with the cross-project convention the user is tracking session-to-session; it is the same content this repo's own history calls Wave 4. Whoever picks this up next should treat "Wave 2a" (this doc, cross-project label) and "Wave 4" (this repo's internal label) as the same piece of work.

## Scope

### 1. Data model

`resources.ts` changes:

```ts
export interface NetworkState {
  name: string
}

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

export interface DockerState {
  images: Record<string, ImageState>
  containers: Record<string, ContainerState>
  volumes: Record<string, VolumeState>
  networks: Record<string, NetworkState>
}
```

`Container`'s four new fields all default to empty (`[]`/`{}`) for containers created without the corresponding flag — existing levels' `initialState` fixtures need these fields added (empty), matching how every level JSON already fully enumerates `DockerState`'s top-level keys.

`DockerVerb` gains: `'networkCreate' | 'networkConnect' | 'exec' | 'rmi' | 'pull' | 'inspect' | 'composeDown'`.

### 2. Parser: repeated-flag support without breaking existing flag consumers

Today's flag parsing (`Record<string, string | boolean>`) overwrites on a repeated flag — `docker run -e A=1 -e B=2` keeps only `B=2`. Real `docker run` needs `-e`/`--env`, `-p`/`--publish`, and `-v`/`--volume` to repeat.

**Fix:** add a new field to `ParsedCommand`, not a breaking change to the existing `flags` dict:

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

`repeatedFlags` is populated only for a fixed, known set of repeatable flag keys (`env`/`e`, `publish`/`p`, `volume`/`v`, normalized to `env`/`publish`/`volume` canonical keys respectively) — every occurrence appends to the array under that canonical key. Every other flag keeps using the existing `flags` dict exactly as today; no existing handler or test needs to change.

### 3. New/extended verb behavior

- **`docker run` gains `-e KEY=VALUE` (repeated), `-p HOST:CONTAINER` (repeated), `-v VOLUME:PATH` (repeated).** Each parses its `repeatedFlags` entries into the new `Container.env`/`ports`/`mounts` fields. `-v` referencing a volume that doesn't exist is an error (matches real `docker run`'s behavior of auto-creating an anonymous volume only for unnamed mounts — out of scope; this engine only supports named volumes that must pre-exist, matching how `volumeCreate` already works).
- **`docker network create NAME`** — creates a `NetworkState`, rejects a duplicate name (matching `volumeCreate`'s existing AlreadyExists convention).
- **`docker network connect NETWORK CONTAINER`** — appends `NETWORK` to the container's `networks` array (idempotent — connecting twice is a no-op, not an error, matching real Docker). Rejects if either the network or the container doesn't exist.
- **`docker exec CONTAINER COMMAND...`** — requires the container to be `running` (real Docker's actual constraint); produces canned/deterministic output the same way `logs` already does (no real command execution model — this engine has never executed real Dockerfiles or Compose YAML either, consistent with existing scope).
- **`docker rmi IMAGE`** — removes an image, rejecting if any container (running or exited) still references it (matches real Docker's dependency-guard behavior, and mirrors this engine's own existing `rm`-while-running guard).
- **`docker pull IMAGE`** — adds an image to state as if freshly downloaded (today every level pre-seeds images in `initialState`, so no level currently exercises a pull step; this closes that gap for future level design, not existing levels).
- **`docker inspect NAME`** — read-only, dumps a container or image's fields in a simple real-Docker-shaped text format (not a raw JSON dump — same "real field names, not internal representation" principle used for output fidelity elsewhere in the sibling `oh-my-kube` project's Wave 2b, applied here from the start rather than retrofitted later).
- **`docker compose down`** — the inverse of `compose up`: removes every container that the level's `composeServices` list would have created (matches `compose up`'s existing level-authored-service-list mechanism, no real Compose YAML parsing, consistent with today's `compose up`).
- **Compose depth (`depends_on`, per-service ports/env, multiple services beyond today's flat list)**: extend `ComposeService` with optional `ports`/`env`/`dependsOn` fields; `composeUp`'s existing bulk-create logic honors `dependsOn` only as an ORDERING guarantee (start dependency-having services after their dependencies in the same synchronous batch — no real health-check-gated startup, since real startup-order enforcement would need the timers/async model this engine deliberately doesn't have).

### 4. New `ObjectiveCheck` variants

Following the existing hand-written-guard convention in `levelManager.ts` (the audit flagged this as manual/repetitive but explicitly not something to refactor now — YAGNI, matches existing pattern):

```ts
| { type: 'containersConnected'; network: string; containerA: string; containerB: string }
| { type: 'containerHasEnv'; name: string; key: string; value: string }
| { type: 'containerHasMount'; name: string; volume: string; path: string }
| { type: 'containerHasPort'; name: string; host: number; container: number }
| { type: 'imageNotExists'; name: string }
| { type: 'networkExists'; name: string }
```

### 5. Level content

Roughly 8-12 new levels (comparable in scope to `oh-my-kube`'s Wave 2a 10-level "advanced" tier), teaching (one concept-cluster per level, building toward a capstone): network create + connect + container-to-container reachability; a mounted volume actually persisting something across a container's lifecycle; env vars configuring container behavior; `exec` for inspecting a running container; port mapping; `rmi`/`pull` closing the image lifecycle; `inspect` for finding container metadata; `compose down` and a multi-service compose stack with `depends_on`; a capstone combining several of the above (e.g. stand up two networked services with env config and a mounted volume, tear it down cleanly).

Exact level JSON authoring (which concepts per level, exact hint sequences, exact objective combinations) is plan-work, not spec-work — deferred to the implementation plan.

## Explicitly out of scope

- **Restart policies, healthchecks, resource limits (`--memory`/`--cpus`)** — real teaching value, but each implies real elapsed time or interval-based checking, conflicting with this engine's "fully synchronous, deterministic, no timers, no `Math.random`" architecture constraint (established in Wave 1, unchanged here). Revisit only with an explicit reframing as scripted/deterministic level state, not simulated real time — not decided here.
- **Real Dockerfile parsing, multi-stage builds, layer caching, `.dockerignore`** — already explicitly deferred in the Wave 1 spec to a later wave; `build` stays a fake-id-generator as today.
- **Real `docker-compose.yml` YAML parsing** — `compose up`/`down` stay level-authored-service-list mechanisms, same as today, just with richer per-service fields.
- **Anonymous/auto-created volumes** — `-v` only supports named, pre-existing volumes (matching `volumeCreate`'s existing convention); no bind-mount-from-host-path modeling (there is no real filesystem in this browser game).
- **`docker tag`/`docker push`/real registries** — no real registry exists or is planned; `pull` in this engine is a scripted state addition, not a real network operation.

## Risk check

No shipped level's `ObjectiveCheck` reads any of the new fields/verbs (they don't exist yet), so adding them is additive and safe to the 8 shipped levels. The `repeatedFlags` parser addition is a new field, not a change to the existing `flags` dict, so every existing parser test continues to pass unchanged — verify this empirically during implementation, not just by this argument.
