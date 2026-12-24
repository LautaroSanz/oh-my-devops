import { describe, it, expect } from 'vitest'
import {
  buildDependencyGraph,
  formatDriftLine,
  ABSENT_REAL,
  ABSENT_DESIRED,
  MAX_DRIFT_LINES,
} from './dag'
import type { IacState, ResourceState, ResourceStatus } from '../engine/resources'

function resource(
  type: string,
  name: string,
  overrides: Partial<ResourceState> = {},
): ResourceState {
  return {
    type,
    name,
    attributes: {},
    desiredAttributes: {},
    status: 'planned' as ResourceStatus,
    ...overrides,
  }
}

/** Estado con los recursos indexados como lo hace el motor: `type.name`. */
function stateWith(resources: Record<string, ResourceState>, extra: Partial<IacState> = {}): IacState {
  return { resources, ...extra }
}

describe('buildDependencyGraph — el mecanismo que genera las aristas', () => {
  it('conecta por dependsOn declarado, no por nombres parecidos', () => {
    // `instance.web-2` tiene el nombre pegado a `instance.web` pero no lo declara:
    // no puede haber arista. `database.otra`, sin ningún parecido, sí la declara.
    const state = stateWith({
      'instance.web': resource('instance', 'web'),
      'instance.web-2': resource('instance', 'web-2'),
      'database.otra': resource('database', 'otra', { dependsOn: ['instance.web'] }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.edges).toHaveLength(1)
    expect(graph.edges[0]).toMatchObject({
      dependency: 'instance.web',
      dependent: 'database.otra',
      state: 'ok',
    })
  })

  it('no dibuja arista hacia una dependencia inexistente y marca el nodo roto', () => {
    const state = stateWith({
      'instance.web': resource('instance', 'web', { dependsOn: ['network.no-existe'] }),
    })

    const graph = buildDependencyGraph(state)
    const node = graph.nodes.find((n) => n.id === 'instance.web')!

    expect(graph.edges).toHaveLength(0)
    expect(node.missingDeps).toEqual(['network.no-existe'])
    expect(node.problems).toContain('missing-dep')
    expect(node.broken).toBe(true)
    expect(node.detail).toContain('network.no-existe')
  })

  it('marca la arista como bloqueante cuando la dependencia está unmanaged', () => {
    // Es exactamente lo que hace fallar a `iac apply` en advanced-02.
    const state = stateWith({
      'network.vpc': resource('network', 'vpc', { status: 'unmanaged' }),
      'instance.web': resource('instance', 'web', { dependsOn: ['network.vpc'] }),
    })

    const graph = buildDependencyGraph(state)
    const node = graph.nodes.find((n) => n.id === 'instance.web')!

    expect(graph.edges[0]!.state).toBe('blocking')
    expect(node.blockedBy).toEqual(['network.vpc'])
    expect(node.detail).toContain('bloqueado por network.vpc')
    // Estar bloqueado no es un error de configuración: el grafo está bien.
    expect(node.broken).toBe(false)
  })

  it('ignora dependsOn duplicados', () => {
    const state = stateWith({
      'network.vpc': resource('network', 'vpc', { status: 'applied' }),
      'instance.web': resource('instance', 'web', {
        dependsOn: ['network.vpc', 'network.vpc'],
      }),
    })

    expect(buildDependencyGraph(state).edges).toHaveLength(1)
  })
})

describe('buildDependencyGraph — profundidad topológica = orden de apply', () => {
  it('pone en depth 0 lo que no depende de nada y encadena el resto', () => {
    const state = stateWith({
      'network.vpc': resource('network', 'vpc'),
      'instance.web': resource('instance', 'web', { dependsOn: ['network.vpc'] }),
      'database.app': resource('database', 'app', { dependsOn: ['instance.web'] }),
    })

    const graph = buildDependencyGraph(state)
    const depthOf = new Map(graph.nodes.map((n) => [n.id, n.depth]))

    expect(depthOf.get('network.vpc')).toBe(0)
    expect(depthOf.get('instance.web')).toBe(1)
    expect(depthOf.get('database.app')).toBe(2)
    expect(graph.maxDepth).toBe(2)
  })

  it('usa el camino más largo cuando un recurso tiene varias dependencias', () => {
    // web depende de vpc (0) y de subnet (1) → tiene que quedar en 2, no en 1.
    const state = stateWith({
      'network.vpc': resource('network', 'vpc'),
      'network.subnet': resource('network', 'subnet', { dependsOn: ['network.vpc'] }),
      'instance.web': resource('instance', 'web', {
        dependsOn: ['network.vpc', 'network.subnet'],
      }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.nodes.find((n) => n.id === 'instance.web')!.depth).toBe(2)
  })

  it('coloca cada nodo por debajo de todas sus dependencias', () => {
    const state = stateWith({
      'network.vpc': resource('network', 'vpc'),
      'instance.web': resource('instance', 'web', { dependsOn: ['network.vpc'] }),
    })

    const graph = buildDependencyGraph(state)
    const vpc = graph.nodes.find((n) => n.id === 'network.vpc')!
    const web = graph.nodes.find((n) => n.id === 'instance.web')!

    expect(vpc.y + vpc.h).toBeLessThanOrEqual(web.y)
  })

  it('emite la arista desde la dependencia (arriba) hacia el dependiente (abajo)', () => {
    const state = stateWith({
      'network.vpc': resource('network', 'vpc'),
      'instance.web': resource('instance', 'web', { dependsOn: ['network.vpc'] }),
    })

    const edge = buildDependencyGraph(state).edges[0]!

    expect(edge.y1).toBeLessThan(edge.y2)
    expect(edge.selfLoop).toBe(false)
  })
})

describe('buildDependencyGraph — ciclos', () => {
  it('detecta un ciclo de dos y marca los dos nodos', () => {
    const state = stateWith({
      'instance.a': resource('instance', 'a', { dependsOn: ['instance.b'] }),
      'instance.b': resource('instance', 'b', { dependsOn: ['instance.a'] }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.hasCycle).toBe(true)
    expect(graph.nodes.every((n) => n.inCycle)).toBe(true)
    expect(graph.nodes.every((n) => n.broken)).toBe(true)
    expect(graph.nodes.every((n) => n.detail === 'ciclo de dependencias')).toBe(true)
    expect(graph.edges.every((e) => e.state === 'cycle')).toBe(true)
  })

  it('detecta una auto-dependencia', () => {
    const state = stateWith({
      'instance.a': resource('instance', 'a', { dependsOn: ['instance.a'] }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.hasCycle).toBe(true)
    expect(graph.edges[0]!.selfLoop).toBe(true)
    expect(graph.edges[0]!.state).toBe('cycle')
  })

  it('no marca en ciclo a un nodo que sólo cuelga de uno', () => {
    const state = stateWith({
      'instance.a': resource('instance', 'a', { dependsOn: ['instance.b'] }),
      'instance.b': resource('instance', 'b', { dependsOn: ['instance.a'] }),
      'instance.c': resource('instance', 'c', { dependsOn: ['instance.a'] }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.nodes.find((n) => n.id === 'instance.c')!.inCycle).toBe(false)
    // La arista c←a no es de ciclo aunque su origen sí lo esté.
    expect(graph.edges.find((e) => e.dependent === 'instance.c')!.state).toBe('ok')
  })

  it('no explota con un ciclo: sigue devolviendo coordenadas finitas', () => {
    const state = stateWith({
      'instance.a': resource('instance', 'a', { dependsOn: ['instance.b'] }),
      'instance.b': resource('instance', 'b', { dependsOn: ['instance.c'] }),
      'instance.c': resource('instance', 'c', { dependsOn: ['instance.a'] }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.nodes).toHaveLength(3)
    expect(graph.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true)
    expect(graph.edges.every((e) => Number.isFinite(e.x1) && Number.isFinite(e.y2))).toBe(true)
  })
})

describe('buildDependencyGraph — drift: real contra declarado', () => {
  it('muestra qué atributo difiere, con los dos valores', () => {
    const state = stateWith({
      'instance.web': resource('instance', 'web', {
        status: 'drifted',
        attributes: { size: 'large', region: 'us-east' },
        desiredAttributes: { size: 'small', region: 'us-east' },
      }),
    })

    const node = buildDependencyGraph(state).nodes[0]!

    expect(node.drift).toEqual([{ key: 'size', real: 'large', desired: 'small' }])
    expect(formatDriftLine(node.drift[0]!)).toBe('size: large → small')
    expect(node.detail).toBe('1 atributo fuera de sync')
  })

  it('marca un atributo declarado que no existe en la realidad', () => {
    const state = stateWith({
      'instance.web': resource('instance', 'web', {
        status: 'drifted',
        attributes: {},
        desiredAttributes: { size: 'small' },
      }),
    })

    const node = buildDependencyGraph(state).nodes[0]!

    expect(node.drift).toEqual([{ key: 'size', real: ABSENT_REAL, desired: 'small' }])
  })

  it('marca un atributo real que la configuración no declara', () => {
    const state = stateWith({
      'instance.web': resource('instance', 'web', {
        status: 'drifted',
        attributes: { tag: 'a-mano' },
        desiredAttributes: {},
      }),
    })

    const node = buildDependencyGraph(state).nodes[0]!

    expect(node.drift).toEqual([{ key: 'tag', real: 'a-mano', desired: ABSENT_DESIRED }])
  })

  it('interpola ${var.X} antes de comparar, para no reportar un drift falso', () => {
    const state = stateWith(
      {
        'instance.web': resource('instance', 'web', {
          status: 'drifted',
          attributes: { size: 'small' },
          desiredAttributes: { size: '${var.size}' },
        }),
      },
      { variables: { size: { value: 'small' } } },
    )

    expect(buildDependencyGraph(state).nodes[0]!.drift).toEqual([])
  })

  it('deja el token crudo cuando la variable no está declarada', () => {
    const state = stateWith({
      'instance.web': resource('instance', 'web', {
        status: 'drifted',
        attributes: { size: 'small' },
        desiredAttributes: { size: '${var.size}' },
      }),
    })

    expect(buildDependencyGraph(state).nodes[0]!.drift).toEqual([
      { key: 'size', real: 'small', desired: '${var.size}' },
    ])
  })

  it('calcula el diff de un unmanaged: es lo que va a pasar al importarlo', () => {
    const state = stateWith({
      'network.legacy': resource('network', 'legacy', {
        status: 'unmanaged',
        attributes: { cidr: '10.0.0.0/16' },
        desiredAttributes: { cidr: '10.1.0.0/16' },
      }),
    })

    const node = buildDependencyGraph(state).nodes[0]!

    expect(node.drift).toHaveLength(1)
    expect(node.detail).toBe('fuera del estado, con cambios')
  })

  it('no calcula diff para applied ni planned: el status ya lo dice todo', () => {
    const state = stateWith({
      'instance.ok': resource('instance', 'ok', {
        status: 'applied',
        attributes: { size: 'small' },
        desiredAttributes: { size: 'small' },
      }),
      'instance.nuevo': resource('instance', 'nuevo', {
        status: 'planned',
        attributes: {},
        desiredAttributes: { size: 'small' },
      }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.nodes.every((n) => n.drift.length === 0)).toBe(true)
    expect(graph.nodes.find((n) => n.id === 'instance.ok')!.detail).toBe('en sync')
    expect(graph.nodes.find((n) => n.id === 'instance.nuevo')!.detail).toBe('se va a crear')
  })

  it('crece el alto del nodo con las líneas de drift, hasta el tope', () => {
    const many: Record<string, string> = {}
    const desired: Record<string, string> = {}
    for (let i = 0; i < MAX_DRIFT_LINES + 4; i++) {
      many[`k${i}`] = 'real'
      desired[`k${i}`] = 'declarado'
    }

    const state = stateWith({
      'instance.uno': resource('instance', 'uno', { status: 'applied' }),
      'instance.dos': resource('instance', 'dos', {
        status: 'drifted',
        attributes: many,
        desiredAttributes: desired,
      }),
    })

    const graph = buildDependencyGraph(state)
    const plain = graph.nodes.find((n) => n.id === 'instance.uno')!
    const drifted = graph.nodes.find((n) => n.id === 'instance.dos')!

    expect(drifted.drift).toHaveLength(MAX_DRIFT_LINES + 4)
    expect(drifted.h).toBeGreaterThan(plain.h)
    // El tope evita que un nodo con 20 diferencias reviente el canvas.
    expect(drifted.h).toBeLessThan(plain.h + (MAX_DRIFT_LINES + 4) * 12)
  })
})

describe('buildDependencyGraph — módulos', () => {
  it('crea un contenedor por módulo con la cantidad de recursos', () => {
    const state = stateWith({
      'instance.web': resource('instance', 'web', { module: 'frontend' }),
      'database.legacy': resource('database', 'legacy', { module: 'backend' }),
      'storage.extra': resource('storage', 'extra', { module: 'backend' }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.modules.map((m) => m.module)).toEqual(['backend', 'frontend'])
    expect(graph.modules.find((m) => m.module === 'backend')!.count).toBe(2)
  })

  it('no crea contenedores cuando ningún recurso declara módulo', () => {
    const state = stateWith({ 'instance.web': resource('instance', 'web') })

    expect(buildDependencyGraph(state).modules).toEqual([])
  })

  it('agrupa cada módulo en una franja de columnas propia, sin solaparse', () => {
    const state = stateWith({
      'instance.web': resource('instance', 'web', { module: 'frontend' }),
      'database.legacy': resource('database', 'legacy', { module: 'backend' }),
    })

    const graph = buildDependencyGraph(state)
    const [backend, frontend] = graph.modules

    expect(backend!.x + backend!.w).toBeLessThanOrEqual(frontend!.x)
  })

  it('encierra en la caja de un módulo sólo a sus propios recursos', () => {
    const state = stateWith({
      'instance.web': resource('instance', 'web', { module: 'frontend' }),
      'database.legacy': resource('database', 'legacy', { module: 'backend' }),
      'storage.suelto': resource('storage', 'suelto'),
    })

    const graph = buildDependencyGraph(state)

    for (const box of graph.modules) {
      const inside = graph.nodes.filter((n) => n.x >= box.x && n.x + n.w <= box.x + box.w)
      expect(inside.map((n) => n.module)).toEqual(inside.map(() => box.module))
    }
  })

  it('mantiene la profundidad global aunque los recursos estén en módulos distintos', () => {
    const state = stateWith({
      'network.vpc': resource('network', 'vpc', { module: 'infra' }),
      'instance.web': resource('instance', 'web', {
        module: 'app',
        dependsOn: ['network.vpc'],
      }),
    })

    const graph = buildDependencyGraph(state)
    const vpc = graph.nodes.find((n) => n.id === 'network.vpc')!
    const web = graph.nodes.find((n) => n.id === 'instance.web')!

    expect(web.depth).toBe(1)
    expect(vpc.y).toBeLessThan(web.y)
    expect(graph.edges).toHaveLength(1)
  })
})

describe('buildDependencyGraph — variables', () => {
  it('reporta el valor actual y si es válido según allowedValues', () => {
    const state = stateWith(
      {},
      {
        variables: {
          size: { value: 'small', allowedValues: ['small', 'large'] },
          region: { value: 'us-east' },
        },
      },
    )

    const graph = buildDependencyGraph(state)

    expect(graph.variables).toEqual([
      { name: 'region', value: 'us-east', valid: true, usedBy: [] },
      { name: 'size', value: 'small', allowedValues: ['small', 'large'], valid: true, usedBy: [] },
    ])
  })

  it('marca inválido un valor que no está en allowedValues', () => {
    const state = stateWith({}, { variables: { size: { value: 'gigante', allowedValues: ['small'] } } })

    expect(buildDependencyGraph(state).variables[0]!.valid).toBe(false)
  })

  it('lista qué recursos interpolan la variable', () => {
    const state = stateWith(
      {
        'instance.web': resource('instance', 'web', {
          desiredAttributes: { size: '${var.size}' },
        }),
        'instance.otra': resource('instance', 'otra', {
          desiredAttributes: { size: 'small' },
        }),
      },
      { variables: { size: { value: 'small' } } },
    )

    expect(buildDependencyGraph(state).variables[0]!.usedBy).toEqual(['instance.web'])
  })
})

describe('buildDependencyGraph — workspace y lock', () => {
  it('reporta el workspace actual y el default cuando no hay ninguno', () => {
    expect(buildDependencyGraph(stateWith({})).workspace).toBe('default')
    expect(buildDependencyGraph(stateWith({}, { currentWorkspace: 'prod' })).workspace).toBe('prod')
  })

  it('reporta quién tiene el lock del workspace actual', () => {
    const state = stateWith({}, { lock: { holder: 'ci-pipeline' } })

    expect(buildDependencyGraph(state).lockedBy).toBe('ci-pipeline')
  })

  it('no reporta lock cuando es null', () => {
    expect(buildDependencyGraph(stateWith({}, { lock: null })).lockedBy).toBeUndefined()
  })

  it('lista los workspaces archivados con su cantidad de recursos y su lock', () => {
    const state = stateWith(
      { 'instance.aca': resource('instance', 'aca') },
      {
        currentWorkspace: 'default',
        workspaces: { prod: { 'instance.web': resource('instance', 'web') } },
        workspaceLocks: { prod: { holder: 'otra-persona' } },
      },
    )

    const graph = buildDependencyGraph(state)

    expect(graph.workspaces).toEqual([
      { name: 'default', current: true, resourceCount: 1 },
      { name: 'prod', current: false, resourceCount: 1, lockedBy: 'otra-persona' },
    ])
  })
})

describe('buildDependencyGraph — orden determinístico', () => {
  it('devuelve los mismos nodos y aristas sin importar el orden de inserción', () => {
    const a = stateWith({
      'network.vpc': resource('network', 'vpc'),
      'instance.web': resource('instance', 'web', { dependsOn: ['network.vpc'] }),
      'database.app': resource('database', 'app', { dependsOn: ['network.vpc'] }),
    })
    const b = stateWith({
      'database.app': resource('database', 'app', { dependsOn: ['network.vpc'] }),
      'instance.web': resource('instance', 'web', { dependsOn: ['network.vpc'] }),
      'network.vpc': resource('network', 'vpc'),
    })

    expect(buildDependencyGraph(a)).toEqual(buildDependencyGraph(b))
  })

  it('ordena los nodos de una misma fila por id', () => {
    const state = stateWith({
      'storage.z': resource('storage', 'z'),
      'instance.a': resource('instance', 'a'),
      'database.m': resource('database', 'm'),
    })

    const graph = buildDependencyGraph(state)
    const sameRow = graph.nodes.filter((n) => n.row === 0).sort((p, q) => p.col - q.col)

    expect(sameRow.map((n) => n.id)).toEqual(['database.m', 'instance.a', 'storage.z'])
  })
})

describe('buildDependencyGraph — estado vacío o basura', () => {
  it('devuelve un grafo vacío sin recursos', () => {
    const graph = buildDependencyGraph(stateWith({}))

    expect(graph.nodes).toEqual([])
    expect(graph.edges).toEqual([])
    expect(graph.width).toBe(0)
    expect(graph.viewBox).toBe('0 0 0 0')
  })

  it('no explota con undefined ni null', () => {
    expect(buildDependencyGraph(undefined).nodes).toEqual([])
    expect(buildDependencyGraph(null).nodes).toEqual([])
  })

  it('no explota con un estado sin el campo resources', () => {
    expect(buildDependencyGraph({} as IacState).nodes).toEqual([])
  })

  it('no confunde miembros heredados de Object.prototype con recursos', () => {
    // `state.resources['constructor']` devolvería una función: truthy y sin status.
    const state = stateWith({
      'instance.web': resource('instance', 'web', { dependsOn: ['constructor', 'toString'] }),
    })

    const graph = buildDependencyGraph(state)
    const node = graph.nodes[0]!

    expect(graph.edges).toEqual([])
    expect(node.missingDeps).toEqual(['constructor', 'toString'])
  })

  it('acepta un recurso llamado como una clave de Object.prototype', () => {
    const state = stateWith({
      constructor: resource('instance', 'constructor', { status: 'applied' }),
      'instance.web': resource('instance', 'web', { dependsOn: ['constructor'] }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.nodes.map((n) => n.id)).toEqual(['constructor', 'instance.web'])
    expect(graph.edges).toHaveLength(1)
    expect(graph.nodes.find((n) => n.id === 'instance.web')!.missingDeps).toEqual([])
  })

  it('descarta entradas que no son recursos en vez de romper', () => {
    const state = {
      resources: {
        'instance.ok': resource('instance', 'ok'),
        'basura.null': null,
        'basura.numero': 42,
        'basura.sin-status': { type: 'instance', name: 'x' },
      },
    } as unknown as IacState

    const graph = buildDependencyGraph(state)

    expect(graph.nodes.map((n) => n.id)).toEqual(['instance.ok'])
  })

  it('tolera atributos y dependsOn con tipos equivocados', () => {
    const state = {
      resources: {
        'instance.web': {
          type: 'instance',
          name: 'web',
          status: 'drifted',
          attributes: { size: 'large', bad: 7 },
          desiredAttributes: { size: 'small' },
          dependsOn: 'no-es-un-array',
        },
      },
    } as unknown as IacState

    const graph = buildDependencyGraph(state)
    const node = graph.nodes[0]!

    expect(node.missingDeps).toEqual([])
    expect(node.drift.map((d) => d.key)).toEqual(['size'])
  })

  it('tolera variables y workspaces con formas equivocadas', () => {
    const state = {
      resources: {},
      variables: { ok: { value: 'v' }, roto: null, raro: { value: 3, allowedValues: 'no-array' } },
      workspaces: { prod: 'no-es-un-objeto' },
    } as unknown as IacState

    const graph = buildDependencyGraph(state)

    expect(graph.variables.map((v) => v.name)).toEqual(['ok', 'raro'])
    expect(graph.variables.find((v) => v.name === 'raro')!.value).toBe('')
    expect(graph.workspaces.find((w) => w.name === 'prod')!.resourceCount).toBe(0)
  })
})

describe('buildDependencyGraph — canvas', () => {
  it('el viewBox contiene todos los nodos y todas las cajas de módulo', () => {
    const state = stateWith({
      'network.vpc': resource('network', 'vpc', { module: 'infra' }),
      'instance.web': resource('instance', 'web', {
        module: 'app',
        dependsOn: ['network.vpc'],
      }),
    })

    const graph = buildDependencyGraph(state)

    expect(graph.viewBox).toBe(`0 0 ${graph.width} ${graph.height}`)
    for (const n of graph.nodes) {
      expect(n.x + n.w).toBeLessThanOrEqual(graph.width)
      expect(n.y + n.h).toBeLessThanOrEqual(graph.height)
    }
    for (const m of graph.modules) {
      expect(m.x + m.w).toBeLessThanOrEqual(graph.width)
      expect(m.y + m.h).toBeLessThanOrEqual(graph.height)
    }
  })
})
