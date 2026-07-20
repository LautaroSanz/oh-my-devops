import type { HelmState, ReleaseState, Revision, ParsedCommand, CommandResult } from './releases'
import { currentTime, tickIfMutating, formatElapsed } from './time'
import {
  formatRepoListHeader,
  formatListHeader,
  formatListRow,
  formatHistoryHeader,
  formatHistoryRow,
  defaultDescription,
} from './format'

export function createHelmState(): HelmState {
  return { releases: {}, availableCharts: {}, time: 0 }
}

function currentRevision(release: ReleaseState): Revision {
  return release.revisions[release.revisions.length - 1]
}

export function releaseKey(name: string, namespace: string): string {
  return namespace === 'default' ? name : `${namespace}/${name}`
}

function resolveChartRef(
  chartName: string | undefined,
  availableCharts: Record<string, string[]>,
): { ref: string; version: string } | undefined {
  if (!chartName) return undefined
  const versions = availableCharts[chartName]
  if (!versions || versions.length === 0) return undefined
  const version = versions[versions.length - 1]
  return { ref: `${chartName}-${version}`, version }
}

function supersedeCurrent(revisions: Revision[]): Revision[] {
  return revisions.map((r) => (r.status === 'deployed' ? { ...r, status: 'superseded' as const } : r))
}

function requireRepoIfQualified(chartRef: string, repositories: Record<string, string>): string | undefined {
  if (!chartRef.includes('/')) return undefined
  const [repoName] = chartRef.split('/')
  if (!repositories[repoName]) {
    return `Error: repository "${repoName}" not found. Run "helm repo add ${repoName} <url>" first.`
  }
  return undefined
}

function chartNameOf(chartRef: string, availableCharts: Record<string, string[]>): string | undefined {
  for (const [name, versions] of Object.entries(availableCharts)) {
    if (versions.some((v) => `${name}-${v}` === chartRef)) return name
  }
  return undefined
}

function missingDependencies(chartName: string, state: HelmState): string[] {
  const deps = (state.chartDependencies ?? {})[chartName] ?? []
  if (deps.length === 0) return []
  const deployed = new Set(
    Object.values(state.releases)
      .filter((r) => r.status === 'deployed')
      .map((r) => chartNameOf(currentRevision(r).chart, state.availableCharts))
      .filter((n): n is string => n !== undefined),
  )
  return deps.filter((d) => !deployed.has(d))
}

function handleRepoAdd(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.url) {
    return { state, output: '"helm repo add" requires a repository name and a URL.', error: true }
  }
  const repositories = state.repositories ?? {}
  if (repositories[cmd.name]) {
    return { state, output: `Error: repository name "${cmd.name}" already exists.`, error: true }
  }
  return {
    state: { ...state, repositories: { ...repositories, [cmd.name]: cmd.url } },
    output: `"${cmd.name}" has been added to your repositories.`,
  }
}

function handleRepoList(state: HelmState): CommandResult {
  const repositories = state.repositories ?? {}
  const names = Object.keys(repositories)
  if (names.length === 0) return { state, output: 'No repositories to show.' }
  const rows = names.map((name) => `${name.padEnd(20)}${repositories[name]}`)
  return { state, output: [formatRepoListHeader(), ...rows].join('\n') }
}

function handleRepoRemove(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"helm repo remove" requires a repository name.', error: true }
  const repositories = state.repositories ?? {}
  if (!repositories[cmd.name]) return { state, output: `Error: no repo named "${cmd.name}" found.`, error: true }
  const { [cmd.name]: _removed, ...rest } = repositories
  return { state: { ...state, repositories: rest }, output: `"${cmd.name}" has been removed from your repositories.` }
}

function handleInstall(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.chart) {
    return { state, output: '"helm install" requires a release name and a chart.', error: true }
  }

  const namespace = cmd.namespace ?? 'default'
  const key = releaseKey(cmd.name, namespace)
  const existing = state.releases[key]
  if (existing && existing.status === 'deployed') {
    return { state, output: `Error: release "${cmd.name}" already exists.`, error: true }
  }

  const repoError = requireRepoIfQualified(cmd.chart, state.repositories ?? {})
  if (repoError) return { state, output: repoError, error: true }

  const missing = missingDependencies(cmd.chart, state)
  if (missing.length > 0) {
    return { state, output: `Error: chart "${cmd.chart}" requires ${missing.join(', ')} to be installed first.`, error: true }
  }

  const resolved = resolveChartRef(cmd.chart, state.availableCharts)
  if (!resolved) {
    return { state, output: `Error: chart not found: ${cmd.chart}`, error: true }
  }

  const hook = (state.chartHooks ?? {})[cmd.chart]?.preInstall

  const release: ReleaseState = {
    name: cmd.name,
    status: 'deployed',
    revisions: [
      {
        number: 1,
        chart: resolved.ref,
        values: { version: resolved.version, ...(cmd.values ?? {}) },
        status: 'deployed',
        deployedAt: currentTime(state),
        description: 'Install complete',
        ...(hook ? { hooksRun: ['pre-install'] } : {}),
      },
    ],
    ...(namespace !== 'default' ? { namespace } : {}),
  }

  const output = hook
    ? `Release "${cmd.name}" installed (${resolved.ref}, revision 1).\n${hook}`
    : `Release "${cmd.name}" installed (${resolved.ref}, revision 1).`

  return {
    state: { ...state, releases: { ...state.releases, [key]: release } },
    output,
  }
}

function handleUpgrade(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.chart) {
    return { state, output: '"helm upgrade" requires a release name and a chart.', error: true }
  }

  const namespace = cmd.namespace ?? 'default'
  const key = releaseKey(cmd.name, namespace)
  const existing = state.releases[key]
  if (!existing || existing.status !== 'deployed') {
    return { state, output: `Error: release "${cmd.name}" is not installed. Use install first.`, error: true }
  }

  const repoError = requireRepoIfQualified(cmd.chart, state.repositories ?? {})
  if (repoError) return { state, output: repoError, error: true }

  const missing = missingDependencies(cmd.chart, state)
  if (missing.length > 0) {
    return { state, output: `Error: chart "${cmd.chart}" requires ${missing.join(', ')} to be installed first.`, error: true }
  }

  const resolved = resolveChartRef(cmd.chart, state.availableCharts)
  if (!resolved) {
    return { state, output: `Error: chart not found: ${cmd.chart}`, error: true }
  }

  const nextNumber = currentRevision(existing).number + 1
  const hook = (state.chartHooks ?? {})[cmd.chart]?.postUpgrade
  const revisions: Revision[] = [
    ...supersedeCurrent(existing.revisions),
    {
      number: nextNumber,
      chart: resolved.ref,
      values: { version: resolved.version, ...(cmd.values ?? {}) },
      status: 'deployed',
      deployedAt: currentTime(state),
      description: 'Upgrade complete',
      ...(hook ? { hooksRun: ['post-upgrade'] } : {}),
    },
  ]

  const release: ReleaseState = { ...existing, revisions }

  const output = hook
    ? `Release "${cmd.name}" upgraded to ${resolved.ref} (revision ${nextNumber}).\n${hook}`
    : `Release "${cmd.name}" upgraded to ${resolved.ref} (revision ${nextNumber}).`

  return {
    state: { ...state, releases: { ...state.releases, [key]: release } },
    output,
  }
}

function handleRollback(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || cmd.revision === undefined) {
    return { state, output: '"helm rollback" requires a release name and a revision number.', error: true }
  }

  const namespace = cmd.namespace ?? 'default'
  const key = releaseKey(cmd.name, namespace)
  const existing = state.releases[key]
  if (!existing || existing.status !== 'deployed') {
    return { state, output: `Error: release "${cmd.name}" is not installed.`, error: true }
  }

  const target = existing.revisions.find((r) => r.number === cmd.revision)
  if (!target) {
    return { state, output: `Error: revision ${cmd.revision} not found for "${cmd.name}".`, error: true }
  }

  const nextNumber = currentRevision(existing).number + 1
  const revisions: Revision[] = [
    ...supersedeCurrent(existing.revisions),
    {
      number: nextNumber,
      chart: target.chart,
      values: target.values,
      status: 'deployed',
      deployedAt: currentTime(state),
      description: `Rollback to ${target.number}`,
    },
  ]

  const release: ReleaseState = { ...existing, revisions }

  return {
    state: { ...state, releases: { ...state.releases, [key]: release } },
    output: `Rolled back "${cmd.name}" to revision ${cmd.revision} (new revision ${nextNumber}).`,
  }
}

function handleUninstall(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"helm uninstall" requires a release name.', error: true }
  }

  const namespace = cmd.namespace ?? 'default'
  const key = releaseKey(cmd.name, namespace)
  const existing = state.releases[key]
  if (!existing || existing.status !== 'deployed') {
    return { state, output: `Error: release "${cmd.name}" is not installed.`, error: true }
  }

  const release: ReleaseState = { ...existing, status: 'uninstalled' }

  return {
    state: { ...state, releases: { ...state.releases, [key]: release } },
    output: `Release "${cmd.name}" uninstalled.`,
  }
}

function handleList(state: HelmState, cmd: ParsedCommand): CommandResult {
  const namespace = cmd.namespace ?? 'default'
  const deployed = Object.values(state.releases).filter(
    (r) => r.status === 'deployed' && (cmd.allNamespaces || (r.namespace ?? 'default') === namespace),
  )
  if (deployed.length === 0) return { state, output: 'No releases deployed.' }

  const rows = deployed.map((r) => {
    const current = currentRevision(r)
    return formatListRow({
      name: r.name,
      namespace: r.namespace ?? 'default',
      revision: current.number,
      updated: formatElapsed(currentTime(state) - (current.deployedAt ?? 0)),
      status: r.status,
      chart: current.chart,
      appVersion: current.values['version'] ?? '',
    })
  })
  return { state, output: [formatListHeader(), ...rows].join('\n') }
}

function handleHistory(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"helm history" requires a release name.', error: true }
  }

  const namespace = cmd.namespace ?? 'default'
  const key = releaseKey(cmd.name, namespace)
  const existing = state.releases[key]
  if (!existing) {
    return { state, output: `Error: release "${cmd.name}" not found.`, error: true }
  }

  const rows = existing.revisions.map((r) =>
    formatHistoryRow({
      revision: r.number,
      updated: formatElapsed(currentTime(state) - (r.deployedAt ?? 0)),
      status: r.status,
      chart: r.chart,
      appVersion: r.values['version'] ?? '',
      description: r.description ?? defaultDescription(r.number),
    }),
  )
  return { state, output: [formatHistoryHeader(), ...rows].join('\n') }
}

export function applyCommand(state: HelmState, cmd: ParsedCommand): CommandResult {
  const tickedState = tickIfMutating(state, cmd.verb)
  switch (cmd.verb) {
    case 'install': return handleInstall(tickedState, cmd)
    case 'upgrade': return handleUpgrade(tickedState, cmd)
    case 'rollback': return handleRollback(tickedState, cmd)
    case 'uninstall': return handleUninstall(tickedState, cmd)
    case 'list': return handleList(tickedState, cmd)
    case 'history': return handleHistory(tickedState, cmd)
    case 'repoAdd': return handleRepoAdd(tickedState, cmd)
    case 'repoList': return handleRepoList(tickedState)
    case 'repoRemove': return handleRepoRemove(tickedState, cmd)
  }
}
