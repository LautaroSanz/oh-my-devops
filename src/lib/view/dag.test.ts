import { describe, it, expect } from 'vitest'
import { buildDag } from './dag'
import type { Commit, GitState } from '../engine/repo'

function state(partial: Partial<GitState>): GitState {
  return {
    files: {},
    commits: {},
    branches: {},
    currentBranch: 'main',
    ...partial,
  }
}

function commit(id: string, message: string, parent: string | null, replayedFrom?: string): Commit {
  return replayedFrom === undefined
    ? { id, message, parent }
    : { id, message, parent, replayedFrom }
}

function commitsOf(...list: Commit[]): Record<string, Commit> {
  return Object.fromEntries(list.map((c) => [c.id, c]))
}

/** c1 ← c2 ← c3, todo en main. */
function linear(): GitState {
  return state({
    commits: commitsOf(
      commit('c1', 'Primer commit', null),
      commit('c2', 'Segundo', 'c1'),
      commit('c3', 'Tercero', 'c2'),
    ),
    branches: { main: 'c3' },
    currentBranch: 'main',
  })
}

/** c1 ← c2 (main) y c1 ← c3 (feature): historia divergente. */
function diverged(): GitState {
  return state({
    commits: commitsOf(
      commit('c1', 'Primer commit', null),
      commit('c2', 'En main', 'c1'),
      commit('c3', 'En feature', 'c1'),
    ),
    branches: { main: 'c2', feature: 'c3' },
    currentBranch: 'main',
  })
}

describe('buildDag — las aristas salen del puntero parent, no de nombres', () => {
  it('encadena los commits por parent', () => {
    const dag = buildDag(linear())
    const parents = dag.edges
      .filter((e) => e.relation === 'parent')
      .map((e) => `${e.from}->${e.to}`)
      .sort()

    expect(parents).toEqual(['c2->c1', 'c3->c2'])
  })

  it('la flecha apunta del hijo al padre: es la dirección real del puntero', () => {
    const dag = buildDag(linear())
    const edge = dag.edges.find((e) => e.id === 'parent:c2->c1')!

    expect(edge.from).toBe('c2')
    expect(edge.to).toBe('c1')
  })

  it('NO inventa una arista entre dos commits con el mismo mensaje y sin parent', () => {
    // El equivalente al bug de nombres: dos commits que "parecen" relacionados
    // (mismo mensaje, ids consecutivos) pero que no lo están.
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Arreglar login', null), commit('c2', 'Arreglar login', null)),
        branches: { main: 'c2', otra: 'c1' },
      }),
    )

    expect(dag.edges).toEqual([])
  })

  it('NO inventa una arista porque una rama se llame igual que un commit', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'c2', null), commit('c2', 'c1', null)),
        branches: { c1: 'c1', c2: 'c2' },
      }),
    )

    expect(dag.edges).toEqual([])
  })

  it('un commit cuyo padre no existe queda roto y no genera arista', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c9', 'Huérfano', 'c8')),
        branches: { main: 'c9' },
      }),
    )

    expect(dag.nodes.find((n) => n.id === 'c9')!.broken).toBe(true)
    expect(dag.edges).toEqual([])
  })

  it('las aristas llevan coordenadas resueltas de nodo a nodo', () => {
    const dag = buildDag(linear())
    const edge = dag.edges.find((e) => e.id === 'parent:c2->c1')!
    const child = dag.nodes.find((n) => n.id === 'c2')!
    const parent = dag.nodes.find((n) => n.id === 'c1')!

    expect(edge.x1).toBe(child.x + child.w / 2)
    expect(edge.y1).toBe(child.y)
    expect(edge.x2).toBe(parent.x + parent.w / 2)
    expect(edge.y2).toBe(parent.y + parent.h)
  })
})

describe('buildDag — las refs son etiquetas, no nodos', () => {
  it('ninguna rama, tag ni remoto aparece como nodo del grafo', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null)),
        branches: { main: 'c1', feature: 'c1' },
        tags: { 'v1.0': { name: 'v1.0', commitId: 'c1' } },
        remotes: { origin: { main: 'c1' } },
      }),
    )

    expect(dag.nodes.map((n) => n.id)).toEqual(['c1'])
    expect(dag.refs.map((r) => r.name).sort()).toEqual(['feature', 'main', 'origin/main', 'v1.0'])
  })

  it('tres ramas sobre el mismo commit son tres etiquetas sobre un solo nodo', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null)),
        branches: { main: 'c1', staging: 'c1', hotfix: 'c1' },
        currentBranch: 'staging',
      }),
    )

    expect(dag.nodes).toHaveLength(1)
    expect(dag.refs).toHaveLength(3)
    expect(dag.refs.every((r) => r.commitId === 'c1')).toBe(true)
  })

  it('las etiquetas se anclan a la derecha del commit al que apuntan', () => {
    const dag = buildDag(linear())
    const node = dag.nodes.find((n) => n.id === 'c3')!
    const ref = dag.refs.find((r) => r.name === 'main')!

    expect(ref.x).toBeGreaterThanOrEqual(node.x + node.w)
    expect(ref.y).toBeGreaterThanOrEqual(node.y)
    expect(ref.y + ref.h).toBeLessThanOrEqual(node.y + node.h + 20)
  })

  it('reserva ancho para las etiquetas: no pisan el commit del carril de al lado', () => {
    const dag = buildDag(diverged())
    const main = dag.refs.find((r) => r.name === 'main')!
    const lane1 = dag.nodes.find((n) => n.lane === 1)!

    expect(main.x + main.w).toBeLessThanOrEqual(lane1.x)
  })
})

describe('buildDag — HEAD', () => {
  it('marca HEAD sobre la rama actual y sobre el commit al que resuelve', () => {
    const dag = buildDag(diverged())

    expect(dag.headBranch).toBe('main')
    expect(dag.headCommitId).toBe('c2')
    expect(dag.nodes.find((n) => n.id === 'c2')!.head).toBe(true)
    expect(dag.nodes.find((n) => n.id === 'c3')!.head).toBe(false)

    const main = dag.refs.find((r) => r.name === 'main')!
    const feature = dag.refs.find((r) => r.name === 'feature')!
    expect(main.head).toBe(true)
    expect(main.label).toContain('HEAD →')
    expect(feature.head).toBe(false)
    expect(feature.label).not.toContain('HEAD')
  })

  it('un repo sin commits deja HEAD sin nacer, sin marcarlo roto', () => {
    const dag = buildDag(state({ branches: {}, currentBranch: 'main' }))

    expect(dag.nodes).toEqual([])
    expect(dag.headBranch).toBe('main')
    expect(dag.headCommitId).toBeNull()
    expect(dag.dangling).toEqual([])
  })

  it('marca colgado el HEAD que apunta a una rama inexistente', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null)),
        branches: { main: 'c1' },
        currentBranch: 'fantasma',
      }),
    )

    expect(dag.headCommitId).toBeNull()
    expect(dag.dangling).toEqual([
      { kind: 'head', name: 'HEAD', target: 'fantasma', reason: 'HEAD apunta a una rama que no existe' },
    ])
  })
})

describe('buildDag — refs colgadas', () => {
  it('una rama que apunta a un commit inexistente se marca colgada y no genera etiqueta', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null)),
        branches: { main: 'c1', rota: 'c99' },
      }),
    )

    expect(dag.refs.map((r) => r.name)).toEqual(['main'])
    expect(dag.dangling).toEqual([
      { kind: 'branch', name: 'rota', target: 'c99', reason: 'la rama apunta a un commit que no existe' },
    ])
  })

  it('un tag colgado se reporta y no se dibuja', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null)),
        branches: { main: 'c1' },
        tags: { 'v1.0': { name: 'v1.0', commitId: 'c1' }, 'v9.9': { name: 'v9.9', commitId: 'c77' } },
      }),
    )

    expect(dag.refs.filter((r) => r.kind === 'tag').map((r) => r.name)).toEqual(['v1.0'])
    expect(dag.dangling).toEqual([
      { kind: 'tag', name: 'v9.9', target: 'c77', reason: 'el tag apunta a un commit que no existe' },
    ])
  })

  it('distingue un tag anotado de uno liviano en el detalle', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null)),
        branches: { main: 'c1' },
        tags: {
          liviano: { name: 'liviano', commitId: 'c1' },
          anotado: { name: 'anotado', commitId: 'c1', message: 'Release 1.0' },
        },
      }),
    )

    expect(dag.refs.find((r) => r.name === 'anotado')!.detail).toContain('Release 1.0')
    expect(dag.refs.find((r) => r.name === 'liviano')!.detail).toContain('liviano')
  })
})

describe('buildDag — remotos: adelanto y atraso', () => {
  it('muestra la rama local adelantada respecto del remoto (falta pushear)', () => {
    // El estado de advanced-08 después de commitear y antes del segundo push.
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null), commit('c2', 'Nueva funcionalidad', 'c1')),
        branches: { main: 'c2' },
        remotes: { origin: { main: 'c1' } },
      }),
    )

    const main = dag.refs.find((r) => r.name === 'main')!
    expect(main.label).toContain('↑1')
    expect(main.detail).toContain('adelantada')
    expect(main.attention).toBe(false)

    const remote = dag.refs.find((r) => r.name === 'origin/main')!
    expect(remote.kind).toBe('remote')
    expect(remote.commitId).toBe('c1')
  })

  it('muestra la rama local atrasada y la marca como algo que requiere pull', () => {
    // El estado inicial de advanced-09.
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null), commit('c2', 'Cambio del companero', 'c1')),
        branches: { main: 'c1' },
        remotes: { origin: { main: 'c2' } },
      }),
    )

    const main = dag.refs.find((r) => r.name === 'main')!
    expect(main.label).toContain('↓1')
    expect(main.attention).toBe(true)
    expect(main.detail).toContain('pull')
  })

  it('marca divergencia cuando cada lado tiene commits propios', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(
          commit('c1', 'Primer commit', null),
          commit('c2', 'Local', 'c1'),
          commit('c3', 'Remoto', 'c1'),
        ),
        branches: { main: 'c2' },
        remotes: { origin: { main: 'c3' } },
      }),
    )

    const main = dag.refs.find((r) => r.name === 'main')!
    expect(main.label).toContain('↑1')
    expect(main.label).toContain('↓1')
    expect(main.attention).toBe(true)
  })

  it('no pone badge cuando local y remoto coinciden', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null)),
        branches: { main: 'c1' },
        remotes: { origin: { main: 'c1' } },
      }),
    )

    const main = dag.refs.find((r) => r.name === 'main')!
    expect(main.label).toBe('HEAD → main')
    expect(main.detail).toContain('al día')
    expect(main.attention).toBe(false)
  })

  it('oculta la ref de tracking cuando coincide con el remoto y la muestra cuando quedó vieja', () => {
    // `git fetch` deja `origin/main` en branches. Mientras coincida con el remoto
    // es información duplicada; cuando el remoto avanza, deja de serlo.
    const commits = commitsOf(
      commit('c1', 'Primer commit', null),
      commit('c2', 'Del remoto', 'c1'),
    )
    const sincronizado = buildDag(
      state({ commits, branches: { main: 'c1', 'origin/main': 'c2' }, remotes: { origin: { main: 'c2' } } }),
    )
    const desactualizado = buildDag(
      state({ commits, branches: { main: 'c1', 'origin/main': 'c1' }, remotes: { origin: { main: 'c2' } } }),
    )

    expect(sincronizado.refs.filter((r) => r.kind === 'tracking')).toEqual([])
    const stale = desactualizado.refs.find((r) => r.kind === 'tracking')!
    expect(stale.name).toBe('origin/main')
    expect(stale.attention).toBe(true)
    expect(stale.detail).toContain('fetch')
  })

  it('una rama local con barra no se confunde con una ref de tracking', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Primer commit', null)),
        branches: { 'feature/login': 'c1' },
        currentBranch: 'feature/login',
        remotes: { origin: {} },
      }),
    )

    expect(dag.refs.find((r) => r.name === 'feature/login')!.kind).toBe('branch')
  })
})

describe('buildDag — commits replicados (rebase / cherry-pick)', () => {
  /** El estado final de advanced-07: feature rebaseada sobre main. */
  function rebased(): GitState {
    return state({
      commits: commitsOf(
        commit('c1', 'Primer commit', null),
        commit('c2', 'Trabajo en feature', 'c1'),
        commit('c3', 'Actualizacion en main', 'c1'),
        commit('c4', 'Trabajo en feature', 'c3', 'c2'),
      ),
      branches: { main: 'c3', feature: 'c4' },
      currentBranch: 'feature',
    })
  }

  it('ata el commit replicado a su original con una arista distinta de la de historia', () => {
    const dag = buildDag(rebased())
    const replay = dag.edges.filter((e) => e.relation === 'replay')

    expect(replay).toHaveLength(1)
    expect(replay[0]!.from).toBe('c4')
    expect(replay[0]!.to).toBe('c2')
    // La historia de c4 pasa por c3, no por c2: son commits distintos.
    expect(dag.nodes.find((n) => n.id === 'c4')!.parent).toBe('c3')
  })

  it('el original queda sin refs que lo alcancen: es basura, y se distingue', () => {
    const dag = buildDag(rebased())

    expect(dag.nodes.find((n) => n.id === 'c2')!.reachable).toBe(false)
    expect(dag.nodes.find((n) => n.id === 'c4')!.reachable).toBe(true)
    expect(dag.edges.find((e) => e.relation === 'replay')!.dim).toBe(true)
  })

  it('expone replayedFrom en el nodo replicado y en ningún otro', () => {
    const dag = buildDag(rebased())

    expect(dag.nodes.find((n) => n.id === 'c4')!.replayedFrom).toBe('c2')
    expect(dag.nodes.filter((n) => n.replayedFrom !== undefined)).toHaveLength(1)
  })

  it('no dibuja la arista de réplica si el original ya no existe', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Base', null), commit('c2', 'Copia', 'c1', 'cX')),
        branches: { main: 'c2' },
      }),
    )

    expect(dag.edges.filter((e) => e.relation === 'replay')).toEqual([])
  })

  it('un commit alcanzado por un tag no es basura, aunque ninguna rama lo alcance', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Base', null), commit('c2', 'Viejo', 'c1')),
        branches: { main: 'c1' },
        tags: { rescate: { name: 'rescate', commitId: 'c2' } },
      }),
    )

    expect(dag.nodes.find((n) => n.id === 'c2')!.reachable).toBe(true)
  })
})

describe('buildDag — layout', () => {
  it('la fila sale de la generación: cada arista une filas consecutivas', () => {
    const dag = buildDag(linear())
    const depths = new Map(dag.nodes.map((n) => [n.id, n.depth]))

    expect([...depths.entries()].sort()).toEqual([['c1', 0], ['c2', 1], ['c3', 2]])
    for (const edge of dag.edges.filter((e) => e.relation === 'parent')) {
      expect(depths.get(edge.from)! - depths.get(edge.to)!).toBe(1)
    }
  })

  it('una cadena lineal se queda en un solo carril', () => {
    const dag = buildDag(linear())

    expect(dag.nodes.every((n) => n.lane === 0)).toBe(true)
  })

  it('dos ramas divergentes abren carriles distintos y no se pisan', () => {
    const dag = buildDag(diverged())
    const byId = new Map(dag.nodes.map((n) => [n.id, n]))

    expect(byId.get('c2')!.lane).toBe(0)
    expect(byId.get('c3')!.lane).toBe(1)
    expect(byId.get('c2')!.y).toBe(byId.get('c3')!.y)
    expect(byId.get('c2')!.x).not.toBe(byId.get('c3')!.x)
  })

  it('la rama que sigue creciendo se mantiene en su carril', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(
          commit('c1', 'Base', null),
          commit('c2', 'main A', 'c1'),
          commit('c3', 'feature A', 'c1'),
          commit('c4', 'feature B', 'c3'),
          commit('c5', 'main B', 'c2'),
        ),
        branches: { main: 'c5', feature: 'c4' },
      }),
    )
    const lane = new Map(dag.nodes.map((n) => [n.id, n.lane]))

    expect(lane.get('c2')).toBe(lane.get('c5'))
    expect(lane.get('c3')).toBe(lane.get('c4'))
    expect(lane.get('c2')).not.toBe(lane.get('c3'))
  })

  it('dos raíces sin padre ocupan carriles distintos en la misma fila', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'Raíz A', null), commit('c2', 'Raíz B', null)),
        branches: { a: 'c1', b: 'c2' },
        currentBranch: 'a',
      }),
    )

    expect(dag.nodes.map((n) => n.lane).sort()).toEqual([0, 1])
    expect(new Set(dag.nodes.map((n) => n.y)).size).toBe(1)
  })

  it('es determinístico: el mismo estado produce exactamente el mismo grafo', () => {
    const input = diverged()

    expect(buildDag(input)).toEqual(buildDag(input))
  })

  it('no depende del orden de las claves del record de commits', () => {
    const forward = buildDag(
      state({
        commits: commitsOf(commit('c1', 'A', null), commit('c2', 'B', 'c1'), commit('c3', 'C', 'c1')),
        branches: { main: 'c2', feature: 'c3' },
      }),
    )
    const reversed = buildDag(
      state({
        commits: commitsOf(commit('c3', 'C', 'c1'), commit('c2', 'B', 'c1'), commit('c1', 'A', null)),
        branches: { main: 'c2', feature: 'c3' },
      }),
    )

    expect(reversed.nodes).toEqual(forward.nodes)
    expect(reversed.edges).toEqual(forward.edges)
  })

  it('el viewBox cubre nodos y etiquetas', () => {
    const dag = buildDag(diverged())

    expect(dag.viewBox).toBe(`0 0 ${dag.width} ${dag.height}`)
    for (const node of dag.nodes) {
      expect(node.x + node.w).toBeLessThanOrEqual(dag.width)
      expect(node.y + node.h).toBeLessThanOrEqual(dag.height)
    }
    for (const ref of dag.refs) {
      expect(ref.x + ref.w).toBeLessThanOrEqual(dag.width)
      expect(ref.y + ref.h).toBeLessThanOrEqual(dag.height)
    }
  })
})

describe('buildDag — estados basura', () => {
  it('devuelve un grafo vacío sin explotar para undefined', () => {
    const dag = buildDag(undefined)

    expect(dag.nodes).toEqual([])
    expect(dag.edges).toEqual([])
    expect(dag.viewBox).toMatch(/^0 0 \d+ \d+$/)
  })

  it('no explota si el estado resuelve a un miembro de Object.prototype', () => {
    const basura = ({} as Record<string, unknown>)['constructor'] as never

    expect(() => buildDag(basura)).not.toThrow()
    expect(buildDag(basura).nodes).toEqual([])
  })

  it('no explota con records nulos o de tipos equivocados', () => {
    const roto = {
      files: null,
      commits: 'no soy un record',
      branches: 7,
      currentBranch: undefined,
      tags: [],
      remotes: null,
    } as unknown as GitState

    expect(() => buildDag(roto)).not.toThrow()
    expect(buildDag(roto).nodes).toEqual([])
  })

  it('descarta entradas de commit que no son objetos', () => {
    const dag = buildDag(
      state({
        commits: { c1: commit('c1', 'Válido', null), c2: null as never, c3: 42 as never },
        branches: { main: 'c1' },
      }),
    )

    expect(dag.nodes.map((n) => n.id)).toEqual(['c1'])
  })

  it('un ciclo en la cadena de padres no cuelga la vista y se marca roto', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'A', 'c2'), commit('c2', 'B', 'c1')),
        branches: { main: 'c1' },
      }),
    )

    expect(dag.nodes).toHaveLength(2)
    expect(dag.nodes.some((n) => n.broken)).toBe(true)
  })

  it('un tag sin commitId se reporta colgado en vez de explotar', () => {
    const dag = buildDag(
      state({
        commits: commitsOf(commit('c1', 'A', null)),
        branches: { main: 'c1' },
        tags: { raro: { name: 'raro' } as never },
      }),
    )

    expect(dag.dangling[0]!.kind).toBe('tag')
    expect(dag.dangling[0]!.target).toBe('(sin commit)')
  })
})
