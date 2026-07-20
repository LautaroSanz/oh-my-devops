/**
 * Column header/row formatting for the engine's tabular commands (`helm repo list`,
 * `helm list`, `helm history`). Keeps `simulator.ts`'s handlers thin: they call into these
 * functions rather than building padded strings inline, matching this repo's convention of
 * many small, focused files over one large one.
 */

const NAME_WIDTH = 20

export function formatRepoListHeader(): string {
  return `${'NAME'.padEnd(NAME_WIDTH)}URL`
}
