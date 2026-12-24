import { describe, it, expect } from 'vitest'
import { buildHistory, diffValues } from './history'
import type { HelmState, ReleaseState, Revision } from '../engine/releases'
import { applyCommand } from '../engine/simulator'

function state(partial: Partial<HelmState> = {}): HelmState {
  return { releases: {}, availableCharts: {}, time: 0, ...partial }
}

function rev(number: number, chart: string, partial: Partial<Revision> = {}): Revision {
  return { number, chart, values: {}, status: 'superseded', ...partial }
}

function withRevisions(revisions: Revision[], partial: Partial<ReleaseState> = {}): HelmState {
  const release: ReleaseState = { name: 'web', status: 'deployed', revisions, ...partial }
  return state({ releases: { web: release }, availableCharts: { nginx: ['1.0.0'] } })
}

describe('diffValues', () => {
  it('detecta un value modificado con su antes y su después', () => {
    expect(diffValues({ version: '1.0.0' }, { version: '1.2.0' })).toEqual([
      { key: 'version', kind: 'changed', from: '1.0.0', to: '1.2.0' },
    ])
  })

  it('detecta un value agregado', () => {
    expect(diffValues({}, { replicas: '3' })).toEqual([
      { key: 'replicas', kind: 'added', to: '3' },
    ])
  })

  it('detecta un value quitado', () => {
    expect(diffValues({ replicas: '3' }, {})).toEqual([
      { key: 'replicas', kind: 'removed', from: '3' },
    ])
  })

  it('no reporta nada cuando los values son iguales', () => {
    expect(diffValues({ version: '1.0.0' }, { version: '1.0.0' })).toEqual([])
  })

  it('ordena las claves alfabéticamente para que el diff sea determinístico', () => {
    const changes = diffValues({}, { zeta: '1', alpha: '2', mid: '3' })
    expect(changes.map((c) => c.key)).toEqual(['alpha', 'mid', 'zeta'])
  })
})

describe('buildHistory — orden y revisión activa', () => {
  it('apila la última revisión arriba y la primera abajo', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0'),
      rev(2, 'nginx-1.1.0'),
      rev(3, 'nginx-1.2.0', { status: 'deployed' }),
    ])

    const steps = buildHistory(s).releases[0].steps

    expect(steps.map((st) => st.number)).toEqual([3, 2, 1])
    expect(steps[0].y).toBeLessThan(steps[2].y)
  })

  it('marca activa exactamente una revisión', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0'),
      rev(2, 'nginx-1.2.0', { status: 'deployed' }),
    ])

    const steps = buildHistory(s).releases[0].steps

    expect(steps.filter((st) => st.active).map((st) => st.number)).toEqual([2])
  })

  it('no marca ninguna revisión activa en un release uninstalled, aunque el registro diga deployed', () => {
    // El motor deja el status de la revisión intacto al desinstalar: el historial queda,
    // pero nada está corriendo. Decir "revisión 2 activa" ahí sería mentir.
    const s = withRevisions(
      [rev(1, 'nginx-1.0.0'), rev(2, 'nginx-1.2.0', { status: 'deployed' })],
      { status: 'uninstalled' },
    )

    const history = buildHistory(s).releases[0]

    expect(history.status).toBe('uninstalled')
    expect(history.steps.some((st) => st.active)).toBe(false)
    expect(history.steps[0].status).toBe('deployed')
  })
})

describe('buildHistory — qué cambió entre revisiones', () => {
  it('diffea los values contra la revisión inmediatamente anterior', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0', { values: { version: '1.0.0' } }),
      rev(2, 'nginx-1.2.0', { values: { version: '1.2.0', replicas: '3' }, status: 'deployed' }),
    ])

    const step = buildHistory(s).releases[0].steps.find((st) => st.number === 2)!

    expect(step.changes).toEqual([
      { key: 'replicas', kind: 'added', to: '3' },
      { key: 'version', kind: 'changed', from: '1.0.0', to: '1.2.0' },
    ])
  })

  it('deja la primera revisión sin diff pero con sus values de base', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0', { values: { version: '1.0.0' }, status: 'deployed' }),
    ])

    const step = buildHistory(s).releases[0].steps[0]

    expect(step.changes).toEqual([])
    expect(step.values).toEqual([['version', '1.0.0']])
  })
})

describe('buildHistory — un rollback crea una revisión, no borra historial', () => {
  it('detecta que la revisión nueva es idéntica a una anterior, comparando contenido', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0', { values: { version: '1.0.0' } }),
      rev(2, 'nginx-1.2.0', { values: { version: '1.2.0' } }),
      rev(3, 'nginx-1.0.0', { values: { version: '1.0.0' }, status: 'deployed' }),
    ])

    const steps = buildHistory(s).releases[0].steps

    expect(steps.find((st) => st.number === 3)!.identicalTo).toBe(1)
    // Y la 2 sigue ahí: un rollback no borra nada.
    expect(steps.map((st) => st.number)).toEqual([3, 2, 1])
  })

  it('no marca como copia una revisión que aporta contenido nuevo', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0', { values: { version: '1.0.0' } }),
      rev(2, 'nginx-1.2.0', { values: { version: '1.2.0' }, status: 'deployed' }),
    ])

    const steps = buildHistory(s).releases[0].steps

    expect(steps.every((st) => st.identicalTo === undefined)).toBe(true)
  })

  it('apunta a la copia más vieja cuando hay varias iguales', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0', { values: { version: '1.0.0' } }),
      rev(2, 'nginx-1.2.0', { values: { version: '1.2.0' } }),
      rev(3, 'nginx-1.0.0', { values: { version: '1.0.0' } }),
      rev(4, 'nginx-1.0.0', { values: { version: '1.0.0' }, status: 'deployed' }),
    ])

    const steps = buildHistory(s).releases[0].steps

    expect(steps.find((st) => st.number === 4)!.identicalTo).toBe(1)
  })

  it('no se apoya en el campo description: lo detecta con revisiones que no lo traen', () => {
    // Las revisiones escritas a mano en el JSON de los niveles no tienen `description`.
    const s = withRevisions([
      rev(1, 'nginx-1.0.0', { values: { version: '1.0.0' } }),
      rev(2, 'nginx-1.2.0', { values: { version: '1.2.0' } }),
      rev(3, 'nginx-1.0.0', { values: { version: '1.0.0' }, status: 'deployed' }),
    ])

    const step = buildHistory(s).releases[0].steps.find((st) => st.number === 3)!

    expect(step.description).toBe('Upgrade complete')
    expect(step.identicalTo).toBe(1)
  })

  it('coincide con lo que el simulador produce de verdad al hacer rollback', () => {
    // Recorrido end-to-end: install, upgrade, rollback 1 — sin escribir revisiones a mano.
    let s = state({ availableCharts: { nginx: ['1.0.0'] } })
    s = applyCommand(s, { verb: 'install', name: 'web', chart: 'nginx' }).state
    s = { ...s, availableCharts: { nginx: ['1.0.0', '1.2.0'] } }
    s = applyCommand(s, { verb: 'upgrade', name: 'web', chart: 'nginx' }).state
    s = applyCommand(s, { verb: 'rollback', name: 'web', revision: 1 }).state

    const steps = buildHistory(s).releases[0].steps

    expect(steps.map((st) => st.number)).toEqual([3, 2, 1])
    expect(steps.find((st) => st.number === 3)!.identicalTo).toBe(1)
    expect(steps.find((st) => st.number === 3)!.active).toBe(true)
    expect(steps.find((st) => st.number === 3)!.description).toBe('Rollback to 1')
    expect(steps.find((st) => st.number === 2)!.active).toBe(false)
  })
})

describe('buildHistory — hooks y antigüedad', () => {
  it('muestra los hooks que corrieron en la revisión donde corrieron', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0', { hooksRun: ['pre-install'] }),
      rev(2, 'nginx-1.2.0', { hooksRun: ['post-upgrade'], status: 'deployed' }),
    ])

    const steps = buildHistory(s).releases[0].steps

    expect(steps.find((st) => st.number === 1)!.hooks).toEqual(['pre-install'])
    expect(steps.find((st) => st.number === 2)!.hooks).toEqual(['post-upgrade'])
  })

  it('calcula la antigüedad contra el reloj simulado', () => {
    const s = state({
      time: 180,
      availableCharts: { nginx: ['1.0.0'] },
      releases: {
        web: {
          name: 'web',
          status: 'deployed',
          revisions: [
            rev(1, 'nginx-1.0.0', { deployedAt: 0 }),
            rev(2, 'nginx-1.0.0', { deployedAt: 120, status: 'deployed' }),
          ],
        },
      },
    })

    const steps = buildHistory(s).releases[0].steps

    expect(steps.find((st) => st.number === 1)!.age).toBe('3m')
    expect(steps.find((st) => st.number === 2)!.age).toBe('1m')
  })

  it('omite la antigüedad cuando la revisión no tiene deployedAt, en vez de inventar 0s', () => {
    const s = withRevisions([rev(1, 'nginx-1.0.0', { status: 'deployed' })])

    expect(buildHistory(s).releases[0].steps[0].age).toBeUndefined()
  })
})

describe('buildHistory — anomalías', () => {
  it('marca roto un release deployed donde ninguna revisión está deployed', () => {
    const s = withRevisions([rev(1, 'nginx-1.0.0'), rev(2, 'nginx-1.2.0')])

    const history = buildHistory(s).releases[0]

    expect(history.broken).toBe(true)
    expect(history.issue).toBe('ninguna revisión está deployed')
  })

  it('marca roto un release con dos revisiones deployed a la vez', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0', { status: 'deployed' }),
      rev(2, 'nginx-1.2.0', { status: 'deployed' }),
    ])

    expect(buildHistory(s).releases[0].issue).toBe('2 revisiones deployed a la vez')
  })

  it('marca roto un release sin ninguna revisión', () => {
    const s = withRevisions([])

    const history = buildHistory(s).releases[0]

    expect(history.broken).toBe(true)
    expect(history.issue).toBe('sin ninguna revisión')
    expect(history.steps).toEqual([])
  })

  it('no considera anómalo un release uninstalled', () => {
    const s = withRevisions([rev(1, 'nginx-1.0.0', { status: 'deployed' })], {
      status: 'uninstalled',
    })

    expect(buildHistory(s).releases[0].broken).toBe(false)
  })
})

describe('buildHistory — varios releases, determinismo y robustez', () => {
  it('pone cada release en su propia columna, ordenadas por namespace y nombre', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: {
        'staging/web': {
          name: 'web', status: 'deployed', namespace: 'staging',
          revisions: [rev(1, 'nginx-1.0.0', { status: 'deployed' })],
        },
        'production/web': {
          name: 'web', status: 'deployed', namespace: 'production',
          revisions: [rev(1, 'nginx-1.0.0', { status: 'deployed' })],
        },
      },
    })

    const releases = buildHistory(s).releases

    expect(releases.map((r) => r.namespace)).toEqual(['production', 'staging'])
    expect(releases[0].x).toBeLessThan(releases[1].x)
  })

  it('produce exactamente lo mismo en dos corridas', () => {
    const s = withRevisions([
      rev(1, 'nginx-1.0.0', { values: { version: '1.0.0' } }),
      rev(2, 'nginx-1.2.0', { values: { version: '1.2.0' }, status: 'deployed' }),
    ])

    expect(buildHistory(s)).toEqual(buildHistory(s))
  })

  it('devuelve vacío para estado vacío, undefined o basura', () => {
    expect(buildHistory(state()).releases).toEqual([])
    expect(buildHistory(undefined).releases).toEqual([])
    expect(buildHistory({} as HelmState).releases).toEqual([])
    expect(buildHistory(null as unknown as HelmState).releases).toEqual([])
    expect(buildHistory('nope' as unknown as HelmState).releases).toEqual([])
  })

  it('ignora una entrada de release sin array de revisiones en vez de explotar', () => {
    const s = state({
      releases: { roto: { name: 'roto', status: 'deployed' } as unknown as ReleaseState },
    })

    expect(buildHistory(s).releases).toEqual([])
  })
})
