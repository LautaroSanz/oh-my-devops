/**
 * Chart-reference resolution — the one place that knows how a `Revision.chart` string
 * relates back to an entry in `HelmState.availableCharts`.
 *
 * This lives in the engine (and not in the view that consumes it) on purpose: the
 * topology views draw an edge from a chart to a release only when the release's chart
 * reference actually resolves, and that has to be *the same* check the simulator uses
 * to accept an install. If the view re-implemented it — say, by matching a name prefix —
 * it would happily draw an edge for a reference the engine rejects, and teach a wrong
 * mental model. Sharing the function makes that drift impossible.
 */
import type { HelmState, ReleaseState, Revision } from './releases'

/** Separator between a chart name and its version inside a chart reference. */
const REF_SEPARATOR = '-'

/** Separator between a repository name and a chart name in a qualified chart name. */
const REPO_SEPARATOR = '/'

/** Builds the canonical reference for a chart at a version: `nginx` + `1.2.0` → `nginx-1.2.0`. */
export function chartRef(chartName: string, version: string): string {
  return `${chartName}${REF_SEPARATOR}${version}`
}

/**
 * Resolves a chart reference (`nginx-1.2.0`) back to its chart name (`nginx`), by exact
 * membership: some name in `availableCharts` must have a version whose reference is
 * byte-identical to the one asked for.
 *
 * `undefined` means the reference does not correspond to anything installable *right now* —
 * which is a real, reachable state, not a bug. `challenges-02` ships a release pinned to
 * `redis-6.0.0` while the catalogue only offers `redis` `6.2.0`/`7.0.0`: the release exists,
 * but its exact chart is gone. Splitting the string on the last `-` would answer `redis`
 * there and hide precisely the thing the level is about.
 */
export function chartNameOf(
  chartRefValue: string,
  availableCharts: Record<string, string[]>,
): string | undefined {
  for (const [name, versions] of Object.entries(availableCharts)) {
    if (versions.some((v) => chartRef(name, v) === chartRefValue)) return name
  }
  return undefined
}

/**
 * The repository a chart name is qualified with, or `undefined` for an unqualified name.
 * Mirrors the simulator's install-time gate: only a name containing a `/` needs a
 * registered repository, and the repository is the part before the *first* `/`.
 */
export function repoOf(chartName: string): string | undefined {
  const idx = chartName.indexOf(REPO_SEPARATOR)
  return idx === -1 ? undefined : chartName.slice(0, idx)
}

/**
 * The revision a release is currently pinned to — the last one in the array, which is
 * what `simulator.ts` and every objective check treat as current. Deliberately positional
 * rather than "the one whose status is `deployed`", so that a state where those two
 * disagree shows up as an anomaly in the views instead of being silently repaired here.
 */
export function pinnedRevision(release: ReleaseState): Revision | undefined {
  return release.revisions[release.revisions.length - 1]
}

/** Chart names whose currently-pinned release is deployed — the simulator's dependency gate. */
export function deployedChartNames(state: HelmState): Set<string> {
  const names = new Set<string>()
  for (const release of Object.values(state.releases)) {
    if (release.status !== 'deployed') continue
    const revision = pinnedRevision(release)
    if (!revision) continue
    const name = chartNameOf(revision.chart, state.availableCharts)
    if (name !== undefined) names.add(name)
  }
  return names
}
