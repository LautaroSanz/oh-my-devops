# oh-my-kube — Design Spec

Interactive desktop game to learn Kubernetes commands, inspired by "Oh My Git!".

## Stack

- **Tauri** (Rust backend, minimal — persistence + window)
- **Svelte** (frontend framework)
- **xterm.js** (terminal emulator)
- **TypeScript** (game engine)
- **Vite** (bundler)

No real cluster needed. The game simulates Kubernetes state internally.

## Architecture

```
┌─────────────────────────────────────┐
│            Tauri Shell              │
│  (persistencia, filesystem, OS)     │
├─────────────────────────────────────┤
│          Svelte Frontend            │
│                                     │
│  ┌───────────┐  ┌────────────────┐  │
│  │ Terminal   │  │ Cluster View   │  │
│  │ Emulator   │  │ (visual state) │  │
│  └─────┬─────┘  └───────┬────────┘  │
│        │                │           │
│  ┌─────▼────────────────▼────────┐  │
│  │      Game Engine              │  │
│  │  ┌──────────┐ ┌───────────┐   │  │
│  │  │ Command  │ │   Level   │   │  │
│  │  │ Parser   │ │  Manager  │   │  │
│  │  └────┬─────┘ └─────┬─────┘   │  │
│  │       │              │         │  │
│  │  ┌────▼──────────────▼──────┐  │  │
│  │  │    K8s Simulator         │  │  │
│  │  │  (cluster state store)   │  │  │
│  │  └──────────────────────────┘  │  │
│  └────────────────────────────────┘  │
│                                     │
│  ┌────────────────────────────────┐  │
│  │  Gamification (scores, logros, │  │
│  │  leaderboard, progress)       │  │
│  └────────────────────────────────┘  │
└─────────────────────────────────────┘
```

### Layers

- **Terminal Emulator** — xterm.js. Player types kubectl commands here. Colored output, history (arrow keys), autocomplete.
- **Cluster View** — Real-time visualization of cluster state. Resources animate on change (pod creating pulses, crashing pod blinks red).
- **Command Parser** — Parses kubectl commands into operations on the simulator.
- **Level Manager** — Loads levels, validates objectives, manages progression and unlocks.
- **K8s Simulator** — Immutable store of cluster state. Each command produces a new state (undo/redo for free).
- **Gamification** — Scores, stars, achievements, timers, leaderboard.
- **Tauri Backend** — Persists player progress as JSON in OS app data dir. Minimal Rust.

## K8s Simulator

### Cluster State

```typescript
interface ClusterState {
  namespaces: Map<string, Namespace>
  nodes: Node[]
  time: number
}

interface Namespace {
  pods: Map<string, Pod>
  deployments: Map<string, Deployment>
  services: Map<string, Service>
  configmaps: Map<string, ConfigMap>
  secrets: Map<string, Secret>
  ingresses: Map<string, Ingress>
}
```

### Resources (v1)

| Resource | Operations | Level range |
|----------|-----------|-------------|
| Namespace | create, delete, switch | 1-2 |
| Pod | get, describe, create, delete, logs | 3-5 |
| Deployment | create, scale, rollout, delete | 6-9 |
| Service | create (ClusterIP, NodePort, LoadBalancer) | 10-12 |
| ConfigMap / Secret | create, mount, reference | 13-15 |
| Ingress | create, configure | 16-18 |

### Simulated Behavior

- Pod states: `Pending → ContainerCreating → Running → Terminating`
- Deployments manage ReplicaSets that manage Pods
- Services discover pods by label selectors
- Simulated errors: `CrashLoopBackOff`, `ImagePullBackOff`, `OOMKilled`
- Internal tick advances time for state transitions

### Immutable Update Pattern

```typescript
function applyCommand(state: ClusterState, cmd: ParsedCommand): ClusterState {
  // returns new state, never mutates
}
```

## Command Parser

Parses a subset of kubectl: `kubectl <verb> <resource> [name] [flags]`

### Supported Verbs

| Verb | Example |
|------|---------|
| get | `kubectl get pods -n default` |
| describe | `kubectl describe pod nginx` |
| create | `kubectl create deployment nginx --image=nginx` |
| apply | `kubectl apply -f deployment.yaml` |
| delete | `kubectl delete pod nginx` |
| scale | `kubectl scale deployment nginx --replicas=3` |
| logs | `kubectl logs nginx-pod` |
| exec | `kubectl exec -it nginx -- /bin/sh` (simulated) |
| rollout | `kubectl rollout status deployment/nginx` |
| expose | `kubectl expose deployment nginx --port=80` |
| config | `kubectl config set-context --namespace=prod` |

### Supported Flags

`-n / --namespace`, `-o json/yaml/wide`, `-l / --selector`, `--image`, `--replicas`, `--port`, `-f`

### Output

Formatted identically to real kubectl — aligned table columns for `get`, YAML/JSON for `-o yaml`, descriptive text for `describe`.

### Errors

Invalid commands return kubectl-like error messages:
```
error: the server doesn't have a resource type "podz"
Error from server (NotFound): pods "nginx" not found
```

## Level System

### Level Structure

```typescript
interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  difficulty: 1 | 2 | 3
  initialState: ClusterState
  objectives: Objective[]
  hints: string[]
  timeLimit?: number
  maxCommands?: number
  unlocks: string[]
  concepts: string[]
}

interface Objective {
  description: string
  check: ObjectiveCheck
}
```

### Categories (30 levels)

| Category | Levels | Concepts |
|----------|--------|----------|
| 🟢 Basics | 1-5 | namespaces, pods, get/describe/delete |
| 🔵 Workloads | 6-12 | deployments, scaling, rollouts, services |
| 🟡 Config | 13-18 | configmaps, secrets, ingress |
| 🔴 Debugging | 19-24 | CrashLoopBackOff, logs, exec, troubleshooting |
| ⭐ Challenges | 25-30 | complex scenarios combining all concepts |

### Sandbox Mode

Empty cluster, no objectives, free experimentation. Unlocks after completing Basics category.

## Gamification

### Scoring

- ⭐ Complete the level (always awarded)
- ⭐ Complete without using hints
- ⭐ Complete within `maxCommands` limit
- Time bonus on levels with `timeLimit`
- Numeric score: `base × multipliers` (no hints ×1.5, under maxCommands ×1.3, under timeLimit ×1.2)

### Achievements

| Achievement | Condition |
|-------------|-----------|
| First Pod | Create your first pod |
| Namespace Navigator | Use 3 distinct namespaces |
| Scale Master | Scale a deployment to 10 replicas |
| Debugger | Solve 5 debugging levels |
| Speed Runner | Complete 10 levels under time limit |
| No Hints Needed | Complete an entire category without hints |
| Cluster Admin | Complete all levels |
| Perfectionist | 3 stars on all levels |
| Sandbox Explorer | Create 20 resources in sandbox |
| YAML Warrior | Use `kubectl apply -f` in 10 levels |

### Leaderboard

Local by default (personal rankings, best times per level). Data structure supports future online leaderboard.

## UI / UX

### Main Layout

```
┌──────────────────────────────────────────────────┐
│  oh-my-kube          [⭐ 45/90]  [🏆 7/10]  [⚙]  │
├────────────────────────┬─────────────────────────┤
│                        │                         │
│    Cluster View        │    Level Info            │
│                        │                         │
│  ┌─ns: default──────┐ │  📋 Pod Rescue           │
│  │                   │ │  "Investigá por qué el   │
│  │  [pod: nginx] ●   │ │   pod está crasheando"  │
│  │  [pod: web] ✗     │ │                         │
│  │                   │ │  Objectives:            │
│  │  [deploy: api]    │ │  ☐ Pod running          │
│  │    └─ 3/3 ready   │ │  ☐ Imagen correcta     │
│  │                   │ │                         │
│  │  [svc: frontend]  │ │  [💡 Hint 1/3]          │
│  │    └─ :80 → :8080 │ │                         │
│  └───────────────────┘ │  ⏱ 02:34   Cmds: 3/5   │
│                        │                         │
├────────────────────────┴─────────────────────────┤
│  $ kubectl get pods                              │
│  NAME     READY   STATUS             RESTARTS    │
│  nginx    1/1     Running            0           │
│  web      0/1     CrashLoopBackOff   5           │
│  $ █                                             │
└──────────────────────────────────────────────────┘
```

### Zones

- **Cluster View** (left) — Live reactive visualization. Resources animate on state change.
- **Level Info** (right) — Objectives with real-time checkboxes, progressive hints, timer, command counter.
- **Terminal** (bottom) — xterm.js with kubectl autocomplete, command history, colored output.

### Screens

- **Level Map** — Interactive node tree grouped by category with colors
- **Sandbox** — Same layout, resource browser replaces Level Info panel
- **Achievements** — Grid with locked/unlocked icons and progress
- **Settings** — Theme (dark/light), terminal font size, progress reset

### Interaction

Player interacts only via terminal. Cluster View and Level Info are read-only — they reflect state. This reinforces that Kubernetes is operated via CLI.

## Persistence

### Player Save

```typescript
interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  sandboxState?: ClusterState
  settings: PlayerSettings
}

interface LevelProgress {
  completed: boolean
  stars: number
  bestTime?: number
  bestCommands?: number
  hintsUsed: number
}

interface PlayerSettings {
  theme: 'dark' | 'light'
  fontSize: number
  locale: 'en' | 'es'
}
```

### Storage

- Single `save.json` file in Tauri's `app_data_dir()`
- Auto-save on level completion and sandbox exit
- No database needed for this data volume

### Levels as Content

Static JSON files in `src/levels/`. Enables adding levels without code changes and future community-created levels.

## Project Structure

```
oh-my-kube/
├── src-tauri/
│   ├── src/
│   │   └── main.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
├── src/
│   ├── lib/
│   │   ├── engine/
│   │   │   ├── simulator.ts
│   │   │   ├── parser.ts
│   │   │   ├── resources.ts
│   │   │   └── formatter.ts
│   │   ├── game/
│   │   │   ├── levelManager.ts
│   │   │   ├── objectives.ts
│   │   │   └── scoring.ts
│   │   ├── gamification/
│   │   │   ├── achievements.ts
│   │   │   └── leaderboard.ts
│   │   └── stores/
│   │       ├── cluster.ts
│   │       ├── game.ts
│   │       └── player.ts
│   ├── components/
│   │   ├── Terminal.svelte
│   │   ├── ClusterView.svelte
│   │   ├── LevelInfo.svelte
│   │   ├── LevelMap.svelte
│   │   └── Achievements.svelte
│   ├── screens/
│   │   ├── Game.svelte
│   │   ├── Menu.svelte
│   │   └── Sandbox.svelte
│   ├── levels/
│   │   ├── basics/
│   │   ├── workloads/
│   │   ├── config/
│   │   ├── debugging/
│   │   └── challenges/
│   ├── App.svelte
│   └── main.ts
├── tests/
├── package.json
└── vite.config.ts
```

## Dependencies

- `@tauri-apps/api` — Tauri bridge
- `xterm.js` — Terminal emulator
- `svelte` + `vite` — Framework + bundler
- Everything else is custom code (simulator, parser, gamification)
