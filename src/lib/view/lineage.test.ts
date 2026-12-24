import { describe, it, expect } from 'vitest'
import { buildLineage, ROW } from './lineage'
import type { HelmState, ReleaseState, Revision } from '../engine/releases'

function state(partial: Partial<HelmState> = {}): HelmState {
  return { releases: {}, availableCharts: {}, time: 0, ...partial }
}

function revision(chart: string, partial: Partial<Revision> = {}): Revision {
  return { number: 1, chart, values: {}, status: 'deployed', ...partial }
}

function release(name: string, chart: string, partial: Partial<ReleaseState> = {}): ReleaseState {
  return { name, status: 'deployed', revisions: [revision(chart)], ...partial }
}

describe('buildLineage — arista chart→release por resolución exacta del ref', () => {
  it('conecta el chart con el release cuando el ref resuelve nombre-version', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: { web: release('web', 'nginx-1.0.0') },
    })

    const edge = buildLineage(s).edges.find((e) => e.to === 'release/web')

    expect(edge).toBeDefined()
    expect(edge!.from).toBe('chart/nginx')
    expect(edge!.relation).toBe('deploys')
    expect(edge!.broken).toBe(false)
  })

  it('NO conecta al chart cuando la versión fijada ya no está publicada', () => {
    // Éste es el estado inicial real de `challenges-02`: el release quedó fijado a
    // redis-6.0.0 y el catálogo pasó a ofrecer sólo 6.2.0 y 7.0.0. Cortar el ref en el
    // último `-` diría "chart redis" y dibujaría la flecha, tapando el problema.
    const s = state({
      availableCharts: { redis: ['6.2.0', '7.0.0'] },
      releases: { cache: release('cache', 'redis-6.0.0') },
    })

    const lineage = buildLineage(s)

    expect(lineage.edges.some((e) => e.from === 'chart/redis')).toBe(false)
    expect(lineage.nodes.find((n) => n.id === 'release/cache')!.broken).toBe(true)
  })

  it('dibuja el ref muerto como su propio nodo en vez de adivinarle un chart', () => {
    const s = state({
      availableCharts: { redis: ['6.2.0'] },
      releases: { cache: release('cache', 'redis-6.0.0') },
    })

    const lineage = buildLineage(s)
    const dangling = lineage.nodes.find((n) => n.kind === 'dangling')!

    expect(dangling.name).toBe('redis-6.0.0')
    expect(dangling.broken).toBe(true)
    expect(dangling.row).toBe(ROW.chart)
    expect(lineage.edges.find((e) => e.from === dangling.id)!.to).toBe('release/cache')
  })

  it('no confunde un chart calificado con repo al resolver el ref', () => {
    const s = state({
      repositories: { bitnami: 'https://charts.bitnami.com' },
      availableCharts: { 'bitnami/nginx': ['1.0.0'] },
      releases: { web: release('web', 'bitnami/nginx-1.0.0') },
    })

    const edge = buildLineage(s).edges.find((e) => e.to === 'release/web')!

    expect(edge.from).toBe('chart/bitnami/nginx')
  })
})

describe('buildLineage — arista repo→chart', () => {
  it('conecta el repo con cada chart que lleva su prefijo', () => {
    const s = state({
      repositories: { bitnami: 'https://charts.bitnami.com' },
      availableCharts: { 'bitnami/nginx': ['1.0.0'], 'bitnami/mysql': ['8.0.0'], local: ['1.0.0'] },
    })

    const edges = buildLineage(s).edges.filter((e) => e.from === 'repo/bitnami')

    expect(edges.map((e) => e.to).sort()).toEqual(['chart/bitnami/mysql', 'chart/bitnami/nginx'])
    expect(edges.every((e) => e.relation === 'publishes')).toBe(true)
  })

  it('no inventa un repo para un chart sin calificar', () => {
    const s = state({ availableCharts: { nginx: ['1.0.0'] } })

    expect(buildLineage(s).nodes.some((n) => n.kind === 'repo')).toBe(false)
  })

  it('marca roto el repo que un chart nombra pero que nadie agregó', () => {
    // `advanced-02`: el chart bitnami/nginx está en el catálogo pero el repo no está
    // agregado, así que el install falla hasta que corra `helm repo add`.
    const s = state({ availableCharts: { 'bitnami/nginx': ['1.0.0'] } })

    const repo = buildLineage(s).nodes.find((n) => n.id === 'repo/bitnami')!

    expect(repo.broken).toBe(true)
    expect(repo.detail).toContain('helm repo add')
  })
})

describe('buildLineage — dependencias entre charts', () => {
  it('conecta el chart con las dependencias que declara', () => {
    const s = state({
      availableCharts: { mysql: ['1.0.0'], wordpress: ['1.0.0'] },
      chartDependencies: { wordpress: ['mysql'] },
    })

    const edge = buildLineage(s).edges.find((e) => e.relation === 'requires')!

    expect(edge.from).toBe('chart/wordpress')
    expect(edge.to).toBe('chart/mysql')
  })

  it('ordena la dependencia a la izquierda de quien la necesita', () => {
    const s = state({
      availableCharts: { mysql: ['1.0.0'], wordpress: ['1.0.0'] },
      chartDependencies: { wordpress: ['mysql'] },
    })

    const nodes = buildLineage(s).nodes
    const mysql = nodes.find((n) => n.id === 'chart/mysql')!
    const wordpress = nodes.find((n) => n.id === 'chart/wordpress')!

    expect(mysql.col).toBeLessThan(wordpress.col)
    expect(mysql.y).toBe(wordpress.y)
  })

  it('no genera arista hacia una dependencia inexistente, y marca roto al que la declara', () => {
    const s = state({
      availableCharts: { wordpress: ['1.0.0'] },
      chartDependencies: { wordpress: ['mysql'] },
    })

    const lineage = buildLineage(s)

    expect(lineage.edges.some((e) => e.relation === 'requires')).toBe(false)
    const wordpress = lineage.nodes.find((n) => n.id === 'chart/wordpress')!
    expect(wordpress.broken).toBe(true)
    expect(wordpress.detail).toContain('mysql')
  })

  it('no entra en loop infinito con una dependencia circular', () => {
    const s = state({
      availableCharts: { a: ['1.0.0'], b: ['1.0.0'] },
      chartDependencies: { a: ['b'], b: ['a'] },
    })

    expect(() => buildLineage(s)).not.toThrow()
    expect(buildLineage(s).edges.filter((e) => e.relation === 'requires')).toHaveLength(2)
  })
})

describe('buildLineage — releases desinstalados y sin revisiones', () => {
  it('conserva el release uninstalled y lo marca retirado, no roto', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: { web: release('web', 'nginx-1.0.0', { status: 'uninstalled' }) },
    })

    const node = buildLineage(s).nodes.find((n) => n.id === 'release/web')!

    expect(node.retired).toBe(true)
    expect(node.broken).toBe(false)
    expect(node.detail).toContain('uninstalled')
  })

  it('marca roto un release deployed sin ninguna revisión deployed', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: {
        web: {
          name: 'web',
          status: 'deployed',
          revisions: [revision('nginx-1.0.0', { status: 'superseded' })],
        },
      },
    })

    const node = buildLineage(s).nodes.find((n) => n.id === 'release/web')!

    expect(node.broken).toBe(true)
    expect(node.detail).toContain('ninguna revisión deployed')
  })

  it('marca roto un release sin revisiones y no le cuelga arista', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: { web: { name: 'web', status: 'deployed', revisions: [] } },
    })

    const lineage = buildLineage(s)

    expect(lineage.nodes.find((n) => n.id === 'release/web')!.broken).toBe(true)
    expect(lineage.edges.some((e) => e.to === 'release/web')).toBe(false)
  })
})

describe('buildLineage — namespaces', () => {
  it('agrupa los releases por namespace cuando hay más de uno', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: {
        'staging/web': release('web', 'nginx-1.0.0', { namespace: 'staging' }),
        'production/web': release('web', 'nginx-1.0.0', { namespace: 'production' }),
      },
    })

    const lineage = buildLineage(s)

    expect(lineage.groups.map((g) => g.namespace)).toEqual(['production', 'staging'])
    expect(lineage.groups.every((g) => g.w > 0 && g.h > 0)).toBe(true)
  })

  it('no dibuja cajas cuando todo vive en un solo namespace', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: { web: release('web', 'nginx-1.0.0') },
    })

    expect(buildLineage(s).groups).toEqual([])
  })

  it('mantiene separados dos releases homónimos de namespaces distintos', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: {
        'staging/web': release('web', 'nginx-1.0.0', { namespace: 'staging' }),
        'production/web': release('web', 'nginx-1.0.0', { namespace: 'production' }),
      },
    })

    const releases = buildLineage(s).nodes.filter((n) => n.kind === 'release')

    expect(releases).toHaveLength(2)
    expect(releases.map((n) => n.namespace).sort()).toEqual(['production', 'staging'])
  })
})

describe('buildLineage — determinismo y robustez', () => {
  it('produce exactamente el mismo grafo en dos corridas', () => {
    const s = state({
      repositories: { bitnami: 'https://charts.bitnami.com' },
      availableCharts: { 'bitnami/wordpress': ['1.0.0'], 'bitnami/mysql': ['1.0.0'] },
      chartDependencies: { 'bitnami/wordpress': ['bitnami/mysql'] },
      releases: {
        'a/one': release('one', 'bitnami/mysql-1.0.0', { namespace: 'a' }),
        'b/two': release('two', 'bitnami/wordpress-1.0.0', { namespace: 'b' }),
      },
    })

    expect(buildLineage(s)).toEqual(buildLineage(s))
  })

  it('devuelve un grafo vacío para estado vacío', () => {
    const lineage = buildLineage(state())

    expect(lineage.nodes).toEqual([])
    expect(lineage.edges).toEqual([])
    expect(lineage.viewBox).toBe('0 0 0 0')
  })

  it('devuelve un grafo vacío para undefined o basura', () => {
    expect(buildLineage(undefined).nodes).toEqual([])
    expect(buildLineage({} as HelmState).nodes).toEqual([])
    expect(buildLineage('nope' as unknown as HelmState).nodes).toEqual([])
    expect(buildLineage(null as unknown as HelmState).nodes).toEqual([])
  })

  it('no confunde una clave heredada de Object.prototype con un repo o un chart', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: { web: release('web', 'nginx-1.0.0') },
    })

    const lineage = buildLineage(s)

    expect(lineage.nodes.some((n) => n.name === 'constructor')).toBe(false)
    expect(lineage.nodes.some((n) => n.name === 'toString')).toBe(false)
  })

  it('no explota con un release cuyo nombre es una clave de Object.prototype', () => {
    const s = state({
      availableCharts: { nginx: ['1.0.0'] },
      releases: { constructor: release('constructor', 'nginx-1.0.0') },
    })

    const lineage = buildLineage(s)

    expect(lineage.nodes.find((n) => n.id === 'release/constructor')).toBeDefined()
    expect(lineage.edges).toHaveLength(1)
  })
})
