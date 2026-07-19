import type { HelmState, HelmVerb } from './releases'

/** Simulated seconds advanced per mutating command. One flat constant, gated to the four
 * verbs that actually create or change release state — never on read-only commands. */
export const TICK_SECONDS = 60

const MUTATING_VERBS: ReadonlySet<HelmVerb> = new Set(['install', 'upgrade', 'rollback', 'uninstall'])

export function currentTime(state: HelmState): number {
  return state.time ?? 0
}

/**
 * Single explicit synchronous tick-advance point. Advances `state.time` by `TICK_SECONDS`
 * for install/upgrade/rollback/uninstall — the verbs that mutate release/revision state.
 * `list`/`history` (read-only) and `repoAdd`/`repoList`/`repoRemove` (local Helm-client
 * repository config, not a cluster-visible release mutation) never tick.
 *
 * No `Date.now()`, no wall clock — purely a deterministic counter driven by which verb ran.
 */
export function tickIfMutating(state: HelmState, verb: HelmVerb): HelmState {
  if (!MUTATING_VERBS.has(verb)) return state
  return { ...state, time: currentTime(state) + TICK_SECONDS }
}

const SECONDS_PER_MINUTE = 60
const MINUTES_PER_HOUR = 60

/**
 * Renders a relative elapsed value (`0s`, `45s`, `3m`, `2h`) from a number of simulated
 * seconds — analogous to kubectl's AGE column, not real Helm's literal absolute-timestamp
 * `UPDATED` convention. The engine has no wall-clock epoch to anchor an absolute calendar
 * date against, so a relative value built from the real, ticking `state.time` is the honest
 * choice: it reflects exactly what the engine tracks, rather than inventing a fake date.
 */
export function formatElapsed(seconds: number): string {
  if (seconds <= 0) return '0s'
  if (seconds < SECONDS_PER_MINUTE) return `${seconds}s`
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE)
  if (minutes < MINUTES_PER_HOUR) return `${minutes}m`
  const hours = Math.floor(minutes / MINUTES_PER_HOUR)
  return `${hours}h`
}
