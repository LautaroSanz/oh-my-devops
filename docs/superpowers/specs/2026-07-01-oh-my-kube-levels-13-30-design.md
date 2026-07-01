# oh-my-kube: Levels 13-30 (Config, Debugging, Challenges) + Simulator Extensions

## Context

Tasks 1-15 of the original plan are complete: engine (parser/formatter/simulator for pods, deployments, services, configmaps, secrets, namespaces), level system, scoring/achievements, all UI screens, and levels 1-12 (Basics 1-5, Workloads 6-12). The master design (`2026-06-30-oh-my-kube-design.md`) specifies 30 levels total across 5 categories; this doc covers the remaining 3 categories (18 levels) and the simulator work they require.

## Simulator Extensions (prerequisite, Task 16)

Current gaps block Config and Debugging content:

1. **`kubectl describe <resource> <name>`** — new verb. Formats pod/deployment/service/configmap/secret/ingress detail, including an `Events:` section for pods (derived from status: `CrashLoopBackOff`, `ImagePullBackOff`, `OOMKilled`, `Error` each map to a canned reason/message row).
2. **`kubectl logs <pod>`** — currently parsed but not executed. Returns the pod's `logs?: string[]` field (new optional field on `Pod`, pre-seeded via `initialState`), joined by newlines. Missing field → `""` (matches real kubectl on a quiet container, not an error).
3. **`ingress` resource** — add to `RESOURCE_ALIASES` (`ingress`/`ing` already declared as a data shape per prior recon; verbs missing). Support `create ingress <name> --rule=<host>/<path>=<service>:<port>`, `get`, `delete`, `describe`.
4. **`kubectl apply -f <file>`** — new verb, real declarative upsert (create-if-missing, update-in-place-if-exists — unlike `create`, which errors on duplicates). Requires:
   - New dependency: `js-yaml` (add to `package.json`; no existing YAML parser in the repo, and hand-rolling a parser for arbitrary nested YAML is exactly the kind of thing to avoid reinventing).
   - A per-level virtual filesystem: `Level.manifests?: Record<string, string>` (filename → YAML text), loaded into a `manifests` map in the game store when a level starts. `kubectl apply -f <filename>` looks up the text there — no real filesystem access, no `-f -`/stdin.
   - Manifests are shown to the player in the **Level Info** panel (new "Files" section, read-only, same pattern as objectives/hints) since the terminal only accepts `kubectl ...` input (confirmed in `parser.ts` — no shell builtins like `cat`) and this is a read-only reflect-state panel by design, not a new interaction surface.
   - Supported `kind`s: `Pod`, `Deployment`, `Service`, `ConfigMap`, `Secret`, `Ingress`. Unsupported/malformed manifests return a kubectl-style error, not a crash.
   - Output mirrors real kubectl: `<kind>/<name> created` or `<kind>/<name> configured`.

**Explicitly out of scope:** `kubectl exec` (interactive shell). No planned objective needs it — `describe` + `logs` are sufficient to teach root-cause diagnosis, and a fake exec would either be a no-op or need its own canned-response schema for no pedagogical gain. `kubectl rollout` — not called for by any level below; Workloads already taught scaling without it. If a future category needs either, add then (YAGNI).

**Achievement note:** "YAML Warrior" (apply -f in 10 levels) was previously unreachable since apply -f didn't exist. Now real, so config/challenge levels that use it count toward it naturally — no special-casing needed in `achievements.ts` beyond what already tracks command usage per level.

## Level ID Convention

Per-category numbering, matching the existing pattern (`basics-01`..`basics-05`, `workloads-01`..`workloads-07`, and `workloads-07`'s `unlocks: ["config-01"]` forward reference already in the codebase):

- `config-01` .. `config-06`
- `debugging-01` .. `debugging-06`
- `challenges-01` .. `challenges-06`

`LevelCategory` already includes all 5 values (`objectives.ts:3`) — no type change needed.

## Level Catalog

### Config (Task 17) — configmaps, secrets, ingress, apply -f

| ID | Title | Teaches | New mechanic used |
|---|---|---|---|
| config-01 | ConfigMap Basics | `create configmap --from-literal`, `get`, `describe` | describe |
| config-02 | Secret Basics | `create secret generic --from-literal`, `get`/`describe` (never reveal decoded values — `describe` shows key names + byte length only, matching real kubectl) | describe |
| config-03 | Ship It With YAML | `apply -f` to create a Pod from a provided manifest | apply -f |
| config-04 | Front Door | `create ingress` routing to an existing service; `describe ingress` to verify rules | ingress, describe |
| config-05 | Full Stack | `apply -f` a multi-file set (Deployment + Service + Ingress) to stand up one app | apply -f, ingress |
| config-06 | Tidy Up | Update a misconfigured ConfigMap via `apply -f` (upsert semantics) then delete an orphaned Secret | apply -f, delete |

### Debugging (Task 18) — CrashLoopBackOff, logs, describe, root-cause fixes

Every level pre-seeds a broken pod/deployment in `initialState`; the fix is always achievable with existing verbs (`delete`+`run`, `set` via recreate, `scale`) once the player has diagnosed it via `describe`/`logs`.

| ID | Title | Broken state | Diagnosis | Fix |
|---|---|---|---|---|
| debugging-01 | Crash Course | Pod in `CrashLoopBackOff` | `describe` shows Events reason | delete + recreate with correct command/image |
| debugging-02 | Image Not Found | Pod in `ImagePullBackOff` | `describe` shows pull error | delete + recreate with valid image tag |
| debugging-03 | Out of Memory | Pod in `OOMKilled` | `logs` shows OOM message | delete + recreate (narrative: smaller workload) |
| debugging-04 | Missing Replicas | Deployment wants 3, has 1 healthy | `get`/`describe` shows mismatch | `scale` to correct count |
| debugging-05 | Silent Failure | Pod `Running` but app misconfigured (logs show "config not found") | `logs` reveals missing env source | `apply -f` a corrected Pod manifest referencing the right ConfigMap |
| debugging-06 | Full Triage | Namespace with 2-3 simultaneous issues (mixed of the above) | describe + logs across resources | combination of the above fixes |

### Challenges (Task 19) — combined, higher difficulty (3), tighter `maxCommands`/`timeLimit`

6 levels, each a broken or partially-built cluster combining Workloads + Config + Debugging concepts (e.g., "stand up a Deployment+Service+Ingress from manifests, then fix a crashing sidecar pod in the same namespace"). No new simulator mechanics — pure composition, per YAGNI. Concrete objectives drafted during implementation of Task 19, following the same objective-check vocabulary already in `levelManager.ts` (no new check types anticipated; will add one only if a scenario genuinely can't be expressed with the existing 8).

## Objective Checks

All 8 existing `ObjectiveCheck` variants (`podStatus`, `resourceCount`, `namespaceExists`, `serviceExists`, `deploymentReplicas`, `resourceExists`, `resourceNotExists`, `currentNamespace`) are expected to cover levels 13-30. If a specific level design during implementation genuinely needs a 9th (e.g. checking ingress rules), add it minimally at that point rather than pre-designing it now.

## Testing

Simulator extensions (describe/logs/ingress/apply-f) get unit tests following the existing pattern in the engine test suite (one file per verb area, mirrors Tasks 2-5's TDD approach). Each new level gets no dedicated test file — levels are data, validated by the existing level-loading/registration tests plus manual playthrough per category.

## Rollout Order

1. Task 16 — simulator extensions (sequential, foundational; everything else depends on it).
2. Tasks 17-19 — level content for Config, Debugging, Challenges (independent of each other once Task 16 lands; can run in parallel).
