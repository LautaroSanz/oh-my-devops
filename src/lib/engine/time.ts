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
