# oh-my-helm: Wave 2b-ii — Real `helm list`/`helm history`/`helm repo list` Output

## Context

Second of the two Wave 2b fronts. 2b-i (the category-message bug fix, and the `HelmState.time`/`Revision.deployedAt`/`formatElapsed` machinery) lands first — this spec assumes it's already implemented. This is the "real per-kind output formatting" front named in the task brief, adapted to this domain: Helm doesn't have `oh-my-kube`'s many resource *kinds* each needing bespoke `get`/`describe` columns — it has three tabular commands (`helm list`, `helm history`, `helm repo list`), and today none of them render real Helm column conventions.

Current output, read directly from `src/lib/engine/simulator.ts`:

- `handleList` (line 240): `${name.padEnd(20)}${chart.padEnd(20)}revision ${number}` (or, with `-A`, an inserted namespace column) — **no header row at all**, no `STATUS` column, no `APP VERSION` column, and the revision number is embedded in a literal `"revision N"` string rather than appearing as its own `REVISION` column value. Real Helm's actual header: `NAME NAMESPACE REVISION UPDATED STATUS CHART APP VERSION`.
- `handleHistory` (line 257): `${String(number).padEnd(6)}${chart.padEnd(20)}${status}` — **no header row**, no `UPDATED`, no `APP VERSION`, no `DESCRIPTION`. Real Helm's actual header: `REVISION UPDATED STATUS CHART APP VERSION DESCRIPTION`.
- `handleRepoList` (line 72): `${name.padEnd(20)}${url}` — **no header row**. Real Helm's actual header: `NAME URL`.

All three are exactly the kind of "generic, no real column conventions" gap the task brief describes — this game's tabular output has never had real Helm vocabulary at all, not even a partial version of it.

## Scope

### 1. `helm repo list` — add the `NAME`/`URL` header

Smallest fix: prepend a `NAME`.padEnd(20) + `URL`` header line to `handleRepoList`'s output when there's at least one repository (the existing "no repositories to show" empty-state message is unchanged).

### 2. `helm list` — real columns: `NAME NAMESPACE REVISION UPDATED STATUS CHART APP VERSION`

- `NAME` — `release.name` (unchanged data, now a named, headed column).
- `NAMESPACE` — `release.namespace ?? 'default'`, shown on **every** row regardless of `-A`, matching real Helm (which always includes this column; `-A` only changes *which* namespaces are included, not whether the column exists — the "namespace column only with `-A`" special-casing in the current code is removed as part of this fidelity fix).
- `REVISION` — `current.number`, now a bare value in its own column instead of embedded in `"revision N"` text.
- `UPDATED` — `formatElapsed(currentTime(state) - (current.deployedAt ?? 0))`, using 2b-i's clock.
- `STATUS` — `release.status`. Since `handleList` already only shows releases where `status === 'deployed'` (an existing, unchanged Wave-1 filtering decision — this game doesn't model `helm list --uninstalled`/`--all`), every row's `STATUS` column reads `deployed`. This is trivially uniform but authentic: real Helm's default `helm list` has exactly the same property for the same reason.
- `CHART` — `current.chart` (unchanged data, e.g. `nginx-1.2.0`).
- `APP VERSION` — `current.values['version']`. Real Helm's `APP VERSION` reflects a chart's own `Chart.yaml appVersion`, a concept distinct from chart version — this engine has never modeled a separate app-version concept (only one `version` value exists per resolved chart, already reused as both the chart-ref suffix and the `values.version` entry). Reusing that same, already-known value for this column is an honest reflection of what the engine actually tracks, not fabricated data — the same principle `oh-my-kube`'s 2b-iii spec used for HPA's `TARGETS` column (showing real stored fields in real Helm's column shape, not inventing new simulated data).

### 3. `helm history` — real columns: `REVISION UPDATED STATUS CHART APP VERSION DESCRIPTION`

Same `REVISION`/`UPDATED`/`CHART`/`APP VERSION` treatment as `helm list`, applied per-revision instead of per-release. `STATUS` here is the *revision's* status (`deployed`/`superseded`, already modeled, unchanged).

`DESCRIPTION` is new: real Helm's `helm history` always shows a short description of what that revision was (`Install complete`, `Upgrade complete`, `Rollback to 1`). `Revision` gains an optional `description?: string`, stamped at creation time:
- `handleInstall` → `'Install complete'`
- `handleUpgrade` → `'Upgrade complete'`
- `handleRollback` → `` `Rollback to ${target.number}` `` (matching real Helm's exact wording for rollback descriptions)

For revisions that predate this field (every revision defined directly in a level JSON's `initialState` — e.g. `basics-03.json`'s two static revisions), there is no way to know *how* that revision was really created from data alone. A `defaultDescription(revisionNumber)` helper infers the only two cases that can occur in hand-authored static level data: revision `1` → `'Install complete'`, any later number → `'Upgrade complete'` (this can't be a rollback, since a rollback's whole premise is copying an *earlier* revision's chart/values forward as a *new*, higher-numbered revision — no shipped level's static `initialState` does this; every multi-revision static history in the 18 levels is a plain linear install-then-upgrade(s) sequence, confirmed by reading every level JSON in full during the 2b-i audit). This mirrors `oh-my-kube`'s stance on columns where full reconstruction from data isn't possible: render a documented, honest default rather than blank or invented specifics.

## Architecture

`src/lib/engine/format.ts` (new file) holds the header constants and per-row formatting functions (`formatListHeader`/`formatListRow`, `formatHistoryHeader`/`formatHistoryRow`, `formatRepoListHeader`), keeping `simulator.ts`'s handlers thin (they call into `format.ts` rather than building padded strings inline) — following the existing repo convention of many small, focused files over one large one. `handleList`/`handleHistory`/`handleRepoList` (all in `simulator.ts`) are updated to use these instead of their current ad hoc string-building.

## Explicitly out of scope

- `helm list --uninstalled`/`--all`, `helm history --max` — new flags, not a formatting fix to existing output.
- A `helm status` verb (real Helm's other tabular-ish command) — not implemented in this engine at all (Wave 1 never built it); adding it now is a new mechanic, out of scope for a fidelity pass.
- Any change to the single-line success/error messages for `install`/`upgrade`/`rollback`/`uninstall`/`repoAdd`/`repoRemove` (e.g. `Release "web" installed (nginx-1.0.0, revision 1).`) — these aren't tabular, aren't missing headers, and every one is already covered by an existing `toContain` test in `simulator.test.ts` asserting its exact wording; none is in scope here.
- Sorting/column-width tuning beyond simple fixed `padEnd` widths matching the existing style already used in this file.

## Risk check

Same conclusion as 2b-i: no `ObjectiveCheck` reads `list`/`history`/`repoList` *output text* — confirmed again here since this spec is the one that actually changes that text. Every one of the 18 shipped levels' objectives (re-verified against the real, current `objectives.ts` `ObjectiveCheck` union and every level JSON's `objectives` array) keys off structured `HelmState` (`release.status`, a revision's `.number`/`.values[key]`/`.hooksRun`) or `commandRan` (verb + optional name from `ParsedCommand`, never command *output*). `src/levels/index.test.ts`'s scripted-solution replay (`SOLUTIONS` map, all 18 levels) exercises `list`/`history` directly in two solutions (`challenges-04`, `advanced-01`) and will be re-run after implementation as the actual empirical verification, not assumed safe. The three exact-object-equality assertions on newly created `Revision` objects in `simulator.test.ts` (install/upgrade/rollback) will need deliberate updates to include the new `deployedAt`/`description` fields — a necessary, expected consequence of this and 2b-i's scope, not a level-content change (level JSON is untouched; only this engine's own unit tests, which assert on internal `Revision` shape, are updated).
