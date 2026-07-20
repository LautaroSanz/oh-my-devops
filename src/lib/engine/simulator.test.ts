import { describe, it, expect } from 'vitest'
import { createHelmState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { HelmState, ReleaseState } from './releases'

function release(overrides: Partial<ReleaseState> = {}): ReleaseState {
  return {
    name: 'web',
    status: 'deployed',
    revisions: [{ number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }],
    ...overrides,
  }
}

function stateWith(
  releases: Record<string, ReleaseState>,
  availableCharts: Record<string, string[]> = { nginx: ['1.0.0'] },
): HelmState {
  return { releases, availableCharts }
}

describe('applyCommand', () => {
  describe('install', () => {
    it('creates a new release at revision 1', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      const created = result.state.releases['web']
      expect(result.error).toBeUndefined()
      expect(created.status).toBe('deployed')
      expect(created.revisions).toEqual([
        { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'deployed', deployedAt: 60, description: 'Install complete' },
      ])
    })

    it('stamps the new revision with deployedAt at the post-tick time', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.state.releases['web'].revisions[0].deployedAt).toBe(60)
    })

    it('resolves to the latest available chart version', () => {
      const state = stateWith({}, { nginx: ['1.0.0', '1.2.0'] })
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.state.releases['web'].revisions[0].chart).toBe('nginx-1.2.0')
    })

    it('errors when the release is already deployed', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.error).toBe(true)
    })

    it('allows reinstalling a release that was uninstalled, resetting its revisions', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.error).toBeUndefined()
      expect(result.state.releases['web'].status).toBe('deployed')
      expect(result.state.releases['web'].revisions).toHaveLength(1)
    })

    it('errors when the chart is not in the catalog', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web redis')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({})
      applyCommand(state, parseCommand('helm install web nginx')!)
      expect(state.releases['web']).toBeUndefined()
    })
  })

  describe('upgrade', () => {
    it('adds a new revision and marks the previous one superseded', () => {
      const state = stateWith({ web: release() }, { nginx: ['1.0.0', '1.2.0'] })
      const result = applyCommand(state, parseCommand('helm upgrade web nginx')!)
      const updated = result.state.releases['web']
      expect(updated.revisions).toHaveLength(2)
      expect(updated.revisions[0].status).toBe('superseded')
      expect(updated.revisions[1]).toEqual({
        number: 2,
        chart: 'nginx-1.2.0',
        values: { version: '1.2.0' },
        status: 'deployed',
        deployedAt: 60,
        description: 'Upgrade complete',
      })
    })

    it('stamps the new revision with deployedAt at the post-tick time', () => {
      const state = stateWith({ web: release() }, { nginx: ['1.0.0', '1.2.0'] })
      const result = applyCommand(state, parseCommand('helm upgrade web nginx')!)
      expect(result.state.releases['web'].revisions[1].deployedAt).toBe(60)
    })

    it('errors when the release is not installed', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm upgrade web nginx')!)
      expect(result.error).toBe(true)
    })

    it('errors when the release is uninstalled', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm upgrade web nginx')!)
      expect(result.error).toBe(true)
    })

    it('errors when the chart is not in the catalog', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm upgrade web redis')!)
      expect(result.error).toBe(true)
    })
  })

  describe('rollback', () => {
    it('creates a new revision copying the target revision chart and values', () => {
      const state = stateWith({
        web: release({
          revisions: [
            { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'superseded' },
            { number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' },
          ],
        }),
      })
      const result = applyCommand(state, parseCommand('helm rollback web 1')!)
      const updated = result.state.releases['web']
      expect(updated.revisions).toHaveLength(3)
      expect(updated.revisions[1].status).toBe('superseded')
      expect(updated.revisions[2]).toEqual({
        number: 3,
        chart: 'nginx-1.0.0',
        values: { version: '1.0.0' },
        status: 'deployed',
        deployedAt: 60,
        description: 'Rollback to 1',
      })
    })

    it('stamps the new revision with deployedAt at the post-tick time', () => {
      const state = stateWith({
        web: release({
          revisions: [
            { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'superseded' },
            { number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' },
          ],
        }),
      })
      const result = applyCommand(state, parseCommand('helm rollback web 1')!)
      expect(result.state.releases['web'].revisions[2].deployedAt).toBe(60)
    })

    it('errors when the release is not installed', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm rollback web 1')!)
      expect(result.error).toBe(true)
    })

    it('errors when the target revision does not exist', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm rollback web 9')!)
      expect(result.error).toBe(true)
    })
  })

  describe('uninstall', () => {
    it('marks a deployed release as uninstalled, keeping its revision history', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm uninstall web')!)
      const updated = result.state.releases['web']
      expect(updated.status).toBe('uninstalled')
      expect(updated.revisions).toEqual(release().revisions)
    })

    it('errors when the release does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm uninstall web')!)
      expect(result.error).toBe(true)
    })

    it('errors when the release is already uninstalled', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm uninstall web')!)
      expect(result.error).toBe(true)
    })
  })

  describe('list', () => {
    it('lists deployed releases with their current chart and revision', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm list')!)
      expect(result.output).toContain('web')
      expect(result.output).toContain('nginx-1.0.0')
      expect(result.output).toContain('1')
    })

    it('excludes uninstalled releases', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm list')!)
      expect(result.output).not.toContain('web')
    })

    it('reports when there are no deployed releases', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm list')!)
      expect(result.error).toBeUndefined()
    })

    it('shows a real column header', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm list')!)
      const [header] = result.output.split('\n')
      expect(header).toContain('NAME')
      expect(header).toContain('NAMESPACE')
      expect(header).toContain('REVISION')
      expect(header).toContain('UPDATED')
      expect(header).toContain('STATUS')
      expect(header).toContain('CHART')
      expect(header).toContain('APP VERSION')
    })

    it('always includes the namespace column, even without -A', () => {
      const state = applyCommand(stateWith({}), parseCommand('helm install web nginx -n staging')!).state
      const result = applyCommand(state, parseCommand('helm list -n staging')!)
      expect(result.output).toContain('staging')
    })

    it('renders UPDATED via formatElapsed, reflecting time elapsed since the revision was deployed', () => {
      let state = applyCommand(stateWith({}), parseCommand('helm install web nginx')!).state
      state = applyCommand(state, parseCommand('helm install cache nginx')!).state
      const result = applyCommand(state, parseCommand('helm list')!)
      expect(result.output).toContain('1m')
    })

    it('shows APP VERSION as the resolved chart version', () => {
      const state = applyCommand(stateWith({}, { nginx: ['1.0.0', '1.2.0'] }), parseCommand('helm install web nginx')!).state
      const result = applyCommand(state, parseCommand('helm list')!)
      expect(result.output).toContain('1.2.0')
    })
  })

  describe('history', () => {
    it('lists every revision with its status', () => {
      const state = stateWith({
        web: release({
          revisions: [
            { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'superseded' },
            { number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' },
          ],
        }),
      })
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.output).toContain('nginx-1.0.0')
      expect(result.output).toContain('superseded')
      expect(result.output).toContain('nginx-1.2.0')
      expect(result.output).toContain('deployed')
    })

    it('errors when the release does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.error).toBe(true)
    })

    it('still shows history for an uninstalled release', () => {
      const state = stateWith({ web: release({ status: 'uninstalled' }) })
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('nginx-1.0.0')
    })

    it('shows a real column header', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm history web')!)
      const [header] = result.output.split('\n')
      expect(header).toContain('REVISION')
      expect(header).toContain('UPDATED')
      expect(header).toContain('STATUS')
      expect(header).toContain('CHART')
      expect(header).toContain('APP VERSION')
      expect(header).toContain('DESCRIPTION')
    })

    it('an install-created revision reads "Install complete"', () => {
      const state = applyCommand(stateWith({}), parseCommand('helm install web nginx')!).state
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.output).toContain('Install complete')
    })

    it('an upgrade-created revision reads "Upgrade complete"', () => {
      let state = applyCommand(stateWith({}, { nginx: ['1.0.0', '1.2.0'] }), parseCommand('helm install web nginx')!).state
      state = applyCommand(state, parseCommand('helm upgrade web nginx')!).state
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.output).toContain('Upgrade complete')
    })

    it('a rollback-created revision reads "Rollback to <target>"', () => {
      let state = applyCommand(stateWith({}, { nginx: ['1.0.0', '1.2.0'] }), parseCommand('helm install web nginx')!).state
      state = applyCommand(state, parseCommand('helm upgrade web nginx')!).state
      state = applyCommand(state, parseCommand('helm rollback web 1')!).state
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.output).toContain('Rollback to 1')
    })

    it('falls back to a default description for static revisions with no stamped description', () => {
      const state = stateWith({
        web: release({
          revisions: [
            { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'superseded' },
            { number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' },
          ],
        }),
      })
      const result = applyCommand(state, parseCommand('helm history web')!)
      const [, row1, row2] = result.output.split('\n')
      expect(row1).toContain('Install complete')
      expect(row2).toContain('Upgrade complete')
    })
  })

  it('createHelmState returns an empty releases map and catalog, with the clock at 0', () => {
    expect(createHelmState()).toEqual({ releases: {}, availableCharts: {}, time: 0 })
  })

  describe('time', () => {
    it('a mutating verb (install) advances state.time by one tick', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.state.time).toBe(60)
    })

    it('a read-only verb (list) does not advance state.time', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm list')!)
      expect(result.state.time).toBe(state.time)
    })

    it('a read-only verb (history) does not advance state.time', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm history web')!)
      expect(result.state.time).toBe(state.time)
    })

    it('repo add/list/remove do not advance state.time (local client config, not a release mutation)', () => {
      let state: HelmState = { ...stateWith({}), time: 0 }
      state = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!).state
      expect(state.time).toBe(0)
      state = applyCommand(state, parseCommand('helm repo list')!).state
      expect(state.time).toBe(0)
      state = applyCommand(state, parseCommand('helm repo remove bitnami')!).state
      expect(state.time).toBe(0)
    })

    it('each mutating command in sequence advances the clock further', () => {
      let state = stateWith({}, { nginx: ['1.0.0', '1.2.0'] })
      state = applyCommand(state, parseCommand('helm install web nginx')!).state
      expect(state.time).toBe(60)
      state = applyCommand(state, parseCommand('helm upgrade web nginx')!).state
      expect(state.time).toBe(120)
    })

    it('ticks even when the mutating command ultimately errors', () => {
      const state = stateWith({ web: release() })
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.error).toBe(true)
      expect(result.state.time).toBe(60)
    })
  })

  describe('namespaces', () => {
    it('installs the same release name into two different namespaces independently', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm install web nginx -n staging')!).state
      state = applyCommand(state, parseCommand('helm install web nginx -n production')!).state

      expect(state.releases['staging/web'].status).toBe('deployed')
      expect(state.releases['production/web'].status).toBe('deployed')
    })

    it('uninstalling a release in one namespace does not affect the same name in another', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm install web nginx -n staging')!).state
      state = applyCommand(state, parseCommand('helm install web nginx -n production')!).state
      state = applyCommand(state, parseCommand('helm uninstall web -n staging')!).state

      expect(state.releases['staging/web'].status).toBe('uninstalled')
      expect(state.releases['production/web'].status).toBe('deployed')
    })

    it('a release installed without -n uses the plain name as its key, unchanged from today', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.state.releases['web']).toBeDefined()
      expect(result.state.releases['web'].namespace).toBeUndefined()
    })

    it('helm list only shows the current namespace by default', () => {
      const state = applyCommand(stateWith({}), parseCommand('helm install web nginx -n staging')!).state
      const result = applyCommand(state, parseCommand('helm list -n staging')!)
      expect(result.output).toContain('web')
      const productionResult = applyCommand(state, parseCommand('helm list -n production')!)
      expect(productionResult.output).not.toContain('web')
    })

    it('helm list --all-namespaces shows releases across every namespace', () => {
      const state = applyCommand(stateWith({}), parseCommand('helm install web nginx -n staging')!).state
      const result = applyCommand(state, parseCommand('helm list --all-namespaces')!)
      expect(result.output).toContain('web')
    })
  })

  describe('repositories', () => {
    it('adds a repository', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!)
      expect(result.error).toBeUndefined()
      expect(result.state.repositories?.['bitnami']).toBe('https://charts.bitnami.com/bitnami')
    })

    it('rejects adding a repository name that already exists', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm repo add bitnami https://a.example')!).state
      const result = applyCommand(state, parseCommand('helm repo add bitnami https://b.example')!)
      expect(result.error).toBe(true)
    })

    it('lists added repositories', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!).state
      const result = applyCommand(state, parseCommand('helm repo list')!)
      expect(result.output).toContain('bitnami')
    })

    it('shows a NAME/URL header row as the first line', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!).state
      const result = applyCommand(state, parseCommand('helm repo list')!)
      const [header] = result.output.split('\n')
      expect(header).toBe(`${'NAME'.padEnd(20)}URL`)
    })

    it('removes a repository', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!).state
      const result = applyCommand(state, parseCommand('helm repo remove bitnami')!)
      expect(result.error).toBeUndefined()
      expect(result.state.repositories?.['bitnami']).toBeUndefined()
    })

    it('rejects removing a repository that does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm repo remove ghost')!)
      expect(result.error).toBe(true)
    })

    it('rejects installing from a repo/chart reference when the repo was never added', () => {
      const state = stateWith({}, { 'bitnami/nginx': ['1.0.0'] })
      const result = applyCommand(state, parseCommand('helm install web bitnami/nginx')!)
      expect(result.error).toBe(true)
    })

    it('installs from a repo/chart reference once the repo has been added', () => {
      let state = stateWith({}, { 'bitnami/nginx': ['1.0.0'] })
      state = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!).state
      const result = applyCommand(state, parseCommand('helm install web bitnami/nginx')!)
      expect(result.error).toBeUndefined()
      expect(result.state.releases['web'].revisions[0].chart).toBe('bitnami/nginx-1.0.0')
    })
  })

  describe('--set values', () => {
    it('install --set merges into the revision values, alongside the auto-populated version', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx --set replicas=3')!)
      expect(result.state.releases['web'].revisions[0].values).toEqual({ version: '1.0.0', replicas: '3' })
    })

    it('upgrade --set merges into the new revision values', () => {
      const state = stateWith({ web: release() }, { nginx: ['1.0.0', '1.2.0'] })
      const result = applyCommand(state, parseCommand('helm upgrade web nginx --set replicas=5')!)
      expect(result.state.releases['web'].revisions[1].values).toEqual({ version: '1.2.0', replicas: '5' })
    })
  })

  describe('chart dependencies', () => {
    it('rejects installing a chart whose dependency is not yet deployed', () => {
      const state: HelmState = {
        releases: {},
        availableCharts: { mysql: ['1.0.0'], wordpress: ['1.0.0'] },
        chartDependencies: { wordpress: ['mysql'] },
      }
      const result = applyCommand(state, parseCommand('helm install site wordpress')!)
      expect(result.error).toBe(true)
    })

    it('allows installing a chart once its dependency is deployed', () => {
      let state: HelmState = {
        releases: {},
        availableCharts: { mysql: ['1.0.0'], wordpress: ['1.0.0'] },
        chartDependencies: { wordpress: ['mysql'] },
      }
      state = applyCommand(state, parseCommand('helm install db mysql')!).state
      const result = applyCommand(state, parseCommand('helm install site wordpress')!)
      expect(result.error).toBeUndefined()
    })

    it('charts with no declared dependency are unaffected', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.error).toBeUndefined()
    })
  })

  describe('lifecycle hooks', () => {
    it('a preInstall hook fires on install and is recorded on the revision', () => {
      const state: HelmState = {
        releases: {},
        availableCharts: { redis: ['1.0.0'] },
        chartHooks: { redis: { preInstall: 'Ejecutando backup previo...' } },
      }
      const result = applyCommand(state, parseCommand('helm install cache redis')!)
      expect(result.output).toContain('Ejecutando backup previo...')
      expect(result.state.releases['cache'].revisions[0].hooksRun).toEqual(['pre-install'])
    })

    it('a postUpgrade hook fires on upgrade and is recorded on the new revision', () => {
      let state: HelmState = {
        releases: {},
        availableCharts: { nginx: ['1.0.0', '1.2.0'] },
        chartHooks: { nginx: { postUpgrade: 'Recargando configuración...' } },
      }
      state = applyCommand(state, parseCommand('helm install web nginx')!).state
      const result = applyCommand(state, parseCommand('helm upgrade web nginx')!)
      expect(result.output).toContain('Recargando configuración...')
      expect(result.state.releases['web'].revisions[1].hooksRun).toEqual(['post-upgrade'])
    })

    it('a chart with no declared hook never gets a hooksRun key', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.state.releases['web'].revisions[0].hooksRun).toBeUndefined()
    })
  })
})
