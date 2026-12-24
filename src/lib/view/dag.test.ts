import { describe, it, expect } from 'vitest'
import { buildPipelineDag } from './dag'
import type { PipelineState, Stage } from '../engine/resources'
import { applyCommand } from '../engine/simulator'
import { parseCommand } from '../engine/parser'
import { registerAllLevels } from '../../levels/index'
import { getAllLevels } from '../game/levelManager'

function stage(name: string, extra: Partial<Stage> = {}): Stage {
  return { name, status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, ...extra }
}

function pipeline(stages: Stage[], extra: Partial<PipelineState> = {}): PipelineState {
  return { stages, time: 0, ...extra }
}

function edgeIds(state: PipelineState, kind?: 'depends' | 'artifact'): string[] {
  return buildPipelineDag(state)
    .edges.filter((e) => kind === undefined || e.kind === kind)
    .map((e) => `${e.from} -> ${e.to}`)
    .sort()
}

function node(state: PipelineState, name: string) {
  const found = buildPipelineDag(state).nodes.find((n) => n.name === name)
  if (!found) throw new Error(`no hay nodo para el stage '${name}'`)
  return found
}

function issueKinds(state: PipelineState, name: string): string[] {
  return node(state, name).issues.map((i) => i.kind)
}

// ─────────────────────────────────────────────────────────────────────────────
// El mecanismo del que salen las aristas
// ─────────────────────────────────────────────────────────────────────────────

describe('buildPipelineDag — las aristas de dependencia salen del motor, no de dependsOn', () => {
  it('encadena stages sin dependsOn siguiendo el orden del array', () => {
    // Ninguno declara dependsOn, pero el motor los corre estrictamente en
    // secuencia (`effectiveDependencies` cae al stage anterior). Leer
    // `dependsOn` a secas dibujaría tres stages independientes.
    const state = pipeline([stage('build'), stage('test'), stage('deploy')])

    expect(edgeIds(state, 'depends')).toEqual(['stage/build -> stage/test', 'stage/test -> stage/deploy'])
    expect(buildPipelineDag(state).edges.every((e) => e.origin === 'implicit')).toBe(true)
    expect([node(state, 'build').col, node(state, 'test').col, node(state, 'deploy').col]).toEqual([0, 1, 2])
  })

  it('el orden que dibuja coincide con el que ejecuta el motor', () => {
    // Prueba cruzada: si el grafo dice que `deploy` está después de `test`, un
    // `test` que falla tiene que dejar a `deploy` sin correr de verdad.
    const state = pipeline([stage('build'), stage('test', { willFailOnce: true }), stage('deploy')])
    const dag = buildPipelineDag(state)
    expect(node(state, 'deploy').col).toBeGreaterThan(node(state, 'test').col)

    const after = applyCommand(state, parseCommand('pipeline trigger')!).state
    expect(after.stages.find((s) => s.name === 'test')!.status).toBe('failed')
    expect(after.stages.find((s) => s.name === 'deploy')!.status).toBe('pending')
    expect(dag.edges.some((e) => e.from === 'stage/test' && e.to === 'stage/deploy')).toBe(true)
  })

  it('NO encadena cuando el stage declara dependsOn: [] — eso es una raíz paralela', () => {
    // `dependsOn: []` explícito y `dependsOn` ausente son cosas distintas, y es
    // justo la distinción que una heurística sobre el array se comería.
    const state = pipeline([stage('testUnit', { dependsOn: [] }), stage('testIntegration', { dependsOn: [] })])

    expect(edgeIds(state)).toEqual([])
    expect(node(state, 'testUnit').col).toBe(0)
    expect(node(state, 'testIntegration').col).toBe(0)
  })

  it('marca como declared las aristas que vienen de un dependsOn escrito', () => {
    const state = pipeline([stage('build'), stage('deploy', { dependsOn: ['build'] })])
    const edge = buildPipelineDag(state).edges[0]

    expect(edge.kind).toBe('depends')
    expect(edge.origin).toBe('declared')
  })

  it('pone en la misma columna los stages que corren en paralelo (fan-out y fan-in)', () => {
    // La forma de advanced-01: dos ramas de test independientes entre sí.
    const state = pipeline([
      stage('build'),
      stage('testUnit', { dependsOn: ['build'] }),
      stage('testIntegration', { dependsOn: ['build'] }),
      stage('deploy', { dependsOn: ['testUnit', 'testIntegration'] }),
    ])
    const dag = buildPipelineDag(state)

    expect(node(state, 'testUnit').col).toBe(1)
    expect(node(state, 'testIntegration').col).toBe(1)
    expect(node(state, 'testUnit').row).not.toBe(node(state, 'testIntegration').row)
    expect(node(state, 'deploy').col).toBe(2)
    expect(dag.columns.map((c) => c.count)).toEqual([1, 2, 1])
    expect(dag.edges.filter((e) => e.to === 'stage/deploy')).toHaveLength(2)
  })

  it('centra verticalmente cada columna para que el abanico se lea', () => {
    const state = pipeline([
      stage('build'),
      stage('a', { dependsOn: ['build'] }),
      stage('b', { dependsOn: ['build'] }),
    ])
    const build = node(state, 'build')
    const a = node(state, 'a')
    const b = node(state, 'b')

    expect(build.y + build.h / 2).toBeCloseTo((a.y + b.y + b.h) / 2)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Referencias rotas
// ─────────────────────────────────────────────────────────────────────────────

describe('buildPipelineDag — dependencias mal referenciadas', () => {
  it('marca roto el stage que depende de uno inexistente y NO dibuja arista', () => {
    const state = pipeline([stage('build'), stage('deploy', { dependsOn: ['buld'] })])
    const deploy = node(state, 'deploy')

    expect(issueKinds(state, 'deploy')).toEqual(['missing-dependency'])
    expect(deploy.broken).toBe(true)
    expect(deploy.unreachable).toBe(true)
    expect(deploy.issues[0].text).toContain("'buld'")
    expect(edgeIds(state)).toEqual([])
  })

  it('detecta un ciclo formado por un dependsOn explícito y un orden implícito', () => {
    // `b` no declara dependsOn, así que depende de `a`; `a` declara depender de
    // `b`. El ciclo sale de la mezcla de las dos reglas, no de aristas
    // explícitas — el caso que sólo se ve usando el mecanismo real.
    const state = pipeline([stage('a', { dependsOn: ['b'] }), stage('b')])

    expect(issueKinds(state, 'a')).toEqual(['dependency-cycle'])
    expect(issueKinds(state, 'b')).toEqual(['dependency-cycle'])
    expect(node(state, 'a').unreachable).toBe(true)
    expect(buildPipelineDag(state).columns).toEqual([
      { index: 0, label: 'sin orden', x: 16, count: 2, unreachable: true },
    ])
  })

  it('distingue estar en un ciclo de estar bloqueado detrás de uno', () => {
    const state = pipeline([
      stage('a', { dependsOn: ['b'] }),
      stage('b', { dependsOn: ['a'] }),
      stage('c', { dependsOn: ['b'] }),
    ])

    expect(issueKinds(state, 'a')).toEqual(['dependency-cycle'])
    expect(issueKinds(state, 'c')).toEqual(['blocked-upstream'])
    expect(node(state, 'c').issues[0].text).toContain("'b'")
  })

  it('manda los stages sin orden posible a una columna aparte, después de los ordenables', () => {
    const state = pipeline([
      stage('build', { dependsOn: [] }),
      stage('huerfano', { dependsOn: ['no-existe'] }),
    ])
    const dag = buildPipelineDag(state)

    expect(node(state, 'build').col).toBe(0)
    expect(node(state, 'huerfano').col).toBe(1)
    expect(dag.columns.map((c) => c.label)).toEqual(['paso 1', 'sin orden'])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Artefactos: la segunda relación
// ─────────────────────────────────────────────────────────────────────────────

describe('buildPipelineDag — aristas de artefacto', () => {
  it('dibuja la arista de artefacto además de la de dependencia cuando el productor es ancestro', () => {
    // La forma de advanced-03: deploy espera a build y además usa su bundle.
    const state = pipeline([
      stage('build', { producesArtifact: 'bundle' }),
      stage('deploy', { dependsOn: ['build'], requiresArtifacts: ['bundle'] }),
    ])
    const dag = buildPipelineDag(state)
    const artifactEdge = dag.edges.find((e) => e.kind === 'artifact')!

    expect(dag.edges).toHaveLength(2)
    expect(artifactEdge.artifact).toBe('bundle')
    expect(artifactEdge.from).toBe('stage/build')
    expect(artifactEdge.unordered).toBe(false)
    expect(issueKinds(state, 'deploy')).toEqual([])
  })

  it('marca sin orden garantizado el artefacto que viene de un hermano, no de un ancestro', () => {
    // La forma de advanced-04: package depende de build, pero el changelog lo
    // produce generate-changelog, que corre en paralelo. La arista existe; el
    // orden, no.
    const state = pipeline([
      stage('build'),
      stage('generate-changelog', { dependsOn: ['build'], producesArtifact: 'changelog' }),
      stage('package', { dependsOn: ['build'], requiresArtifacts: ['changelog'] }),
    ])
    const artifactEdge = buildPipelineDag(state).edges.find((e) => e.kind === 'artifact')!

    expect(artifactEdge.from).toBe('stage/generate-changelog')
    expect(artifactEdge.to).toBe('stage/package')
    expect(artifactEdge.unordered).toBe(true)
    expect(issueKinds(state, 'package')).toEqual(['artifact-unordered'])
    // No es estructural: un retry lo resuelve, a diferencia de un artefacto que
    // nadie produce.
    expect(node(state, 'package').broken).toBe(false)
  })

  it('el motor confirma el caso sin orden: el stage falla por artefacto faltante', () => {
    const state = pipeline([
      stage('build'),
      stage('generate-changelog', { dependsOn: ['build'], producesArtifact: 'changelog', willFailOnce: true }),
      stage('package', { dependsOn: ['build'], requiresArtifacts: ['changelog'] }),
    ])
    const after = applyCommand(state, parseCommand('pipeline trigger')!).state

    expect(after.stages.find((s) => s.name === 'package')!.status).toBe('failed')
    expect(node(state, 'package').issues[0].kind).toBe('artifact-unordered')
  })

  it('marca roto y NO dibuja arista cuando ningún stage produce el artefacto', () => {
    const state = pipeline([stage('build'), stage('deploy', { dependsOn: ['build'], requiresArtifacts: ['bundle'] })])
    const deploy = node(state, 'deploy')

    expect(issueKinds(state, 'deploy')).toEqual(['artifact-never-produced'])
    expect(deploy.broken).toBe(true)
    expect(deploy.detail).toContain('bloqueado')
    expect(edgeIds(state, 'artifact')).toEqual([])
  })

  it('no considera productor al propio stage que lo requiere', () => {
    const state = pipeline([stage('build', { producesArtifact: 'bundle', requiresArtifacts: ['bundle'] })])

    expect(issueKinds(state, 'build')).toEqual(['artifact-never-produced'])
    expect(edgeIds(state, 'artifact')).toEqual([])
  })

  it('acepta un artefacto que viene dado en el estado inicial', () => {
    const state = pipeline([stage('deploy', { requiresArtifacts: ['bundle'] })], { artifacts: { bundle: true } })

    expect(issueKinds(state, 'deploy')).toEqual([])
    expect(edgeIds(state, 'artifact')).toEqual([])
  })

  it('no toma por satisfecho un artefacto que hereda de Object.prototype', () => {
    // `state.artifacts['constructor']` es truthy sin que nadie lo produzca.
    const state = pipeline([stage('deploy', { requiresArtifacts: ['constructor'] })], { artifacts: {} })

    expect(issueKinds(state, 'deploy')).toEqual(['artifact-never-produced'])
  })

  it('ignora un artefacto marcado como no presente', () => {
    const state = pipeline([stage('deploy', { requiresArtifacts: ['bundle'] })], { artifacts: { bundle: false } })

    expect(issueKinds(state, 'deploy')).toEqual(['artifact-never-produced'])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// El estado del stage en el nodo
// ─────────────────────────────────────────────────────────────────────────────

describe('buildPipelineDag — lo que muestra cada nodo', () => {
  it('muestra aprobaciones otorgadas sobre requeridas', () => {
    const state = pipeline([
      stage('deploy', {
        status: 'waiting-approval',
        requiresApproval: true,
        requiredApprovals: 2,
        approvalsGranted: 1,
      }),
    ])
    const deploy = node(state, 'deploy')

    expect(deploy.approvals).toEqual({ granted: 1, required: 2 })
    expect(deploy.detail).toBe('waiting-approval · 1/2')
    expect(issueKinds(state, 'deploy')).toEqual(['awaiting-approval'])
    expect(deploy.broken).toBe(false)
  })

  it('trata requiredApprovals ausente como 1', () => {
    const state = pipeline([stage('deploy', { status: 'waiting-approval', requiresApproval: true })])

    expect(node(state, 'deploy').approvals).toEqual({ granted: 0, required: 1 })
  })

  it('distingue un stage cacheado de uno que corrió de verdad', () => {
    const state = pipeline([
      stage('build', { status: 'success', cached: true, startedAt: 0, duration: 0 }),
      stage('test', { status: 'success', startedAt: 0, duration: 90 }),
    ])

    expect(node(state, 'build').cached).toBe(true)
    expect(node(state, 'build').detail).toBe('success · cache hit')
    expect(node(state, 'test').cached).toBe(false)
    expect(node(state, 'test').detail).toBe('success')
  })

  it('distingue un stage opcional de uno que falló en serio', () => {
    const state = pipeline([
      stage('lint', { status: 'failed', optional: true, startedAt: 0, duration: 30 }),
      stage('test', { status: 'failed', dependsOn: [], startedAt: 0, duration: 30 }),
    ])

    expect(node(state, 'lint').optional).toBe(true)
    expect(node(state, 'lint').detail).toBe('failed · opcional')
    expect(node(state, 'test').optional).toBe(false)
    expect(node(state, 'test').detail).toBe('failed')
    // Fallar no es estructural: hay retry (y skip, si es opcional).
    expect(node(state, 'lint').broken).toBe(false)
    expect(issueKinds(state, 'test')).toEqual(['failed'])
  })

  it('expone el artefacto que produce el stage', () => {
    const state = pipeline([stage('build', { producesArtifact: 'bundle' })])

    expect(node(state, 'build').producesArtifact).toBe('bundle')
  })

  it('formatea la duración igual que la tabla de pipeline status', () => {
    const state = pipeline(
      [
        stage('sin-arrancar'),
        stage('rapido', { status: 'success', dependsOn: [], startedAt: 0, duration: 30 }),
        stage('largo', { status: 'success', dependsOn: [], startedAt: 0, duration: 90 }),
        stage('redondo', { status: 'success', dependsOn: [], startedAt: 0, duration: 120 }),
      ],
      { time: 120 },
    )

    expect(node(state, 'sin-arrancar').durationLabel).toBe('-')
    expect(node(state, 'rapido').durationLabel).toBe('30s')
    expect(node(state, 'largo').durationLabel).toBe('1m 30s')
    expect(node(state, 'redondo').durationLabel).toBe('2m')
  })

  it('deja crecer la duración de un stage que sigue esperando aprobación', () => {
    const state = pipeline([stage('deploy', { status: 'waiting-approval', requiresApproval: true, startedAt: 30 })], {
      time: 150,
    })

    expect(node(state, 'deploy').durationLabel).toBe('2m')
  })

  it('junta todos los issues en problems, en orden de layout', () => {
    const state = pipeline([
      stage('build', { status: 'failed' }),
      stage('deploy', { dependsOn: ['build'], requiresArtifacts: ['bundle'] }),
    ])
    const dag = buildPipelineDag(state)

    expect(dag.problems.map((p) => [p.stage, p.kind, p.structural])).toEqual([
      ['build', 'failed', false],
      ['deploy', 'artifact-never-produced', true],
    ])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Determinismo y layout
// ─────────────────────────────────────────────────────────────────────────────

describe('buildPipelineDag — determinismo y layout', () => {
  const messy = pipeline([
    stage('build', { producesArtifact: 'bundle' }),
    stage('testUnit', { dependsOn: ['build'] }),
    stage('testIntegration', { dependsOn: ['build'] }),
    stage('package', { dependsOn: ['testUnit', 'testIntegration'], requiresArtifacts: ['bundle'] }),
    stage('deploy', { dependsOn: ['package'], requiresApproval: true, requiredApprovals: 2 }),
  ])

  it('devuelve exactamente lo mismo para la misma entrada', () => {
    expect(buildPipelineDag(messy)).toEqual(buildPipelineDag(messy))
  })

  it('ordena las filas de cada columna por el orden del array, igual que pipeline status', () => {
    const state = pipeline([
      stage('build'),
      stage('zeta', { dependsOn: ['build'] }),
      stage('alfa', { dependsOn: ['build'] }),
    ])
    const dag = buildPipelineDag(state)

    expect(dag.nodes.filter((n) => n.col === 1).map((n) => n.name)).toEqual(['zeta', 'alfa'])
  })

  it('no superpone dos nodos', () => {
    const { nodes } = buildPipelineDag(messy)
    for (const a of nodes) {
      for (const b of nodes) {
        if (a.id === b.id) continue
        const disjoint = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y
        expect(disjoint, `${a.id} se superpone con ${b.id}`).toBe(true)
      }
    }
  })

  it('mantiene todos los nodos dentro del viewBox', () => {
    const dag = buildPipelineDag(messy)

    expect(dag.viewBox).toBe(`0 0 ${dag.width} ${dag.height}`)
    for (const n of dag.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0)
      expect(n.y).toBeGreaterThanOrEqual(0)
      expect(n.x + n.w).toBeLessThanOrEqual(dag.width)
      expect(n.y + n.h).toBeLessThanOrEqual(dag.height)
    }
  })

  it('numera las columnas de forma contigua y sin huecos', () => {
    const dag = buildPipelineDag(messy)

    expect(dag.columns.map((c) => c.index)).toEqual([0, 1, 2, 3])
    expect(dag.columns.map((c) => c.x)).toEqual([16, 258, 500, 742])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Basura y estado vacío
// ─────────────────────────────────────────────────────────────────────────────

describe('buildPipelineDag — no explota con estado vacío ni con basura', () => {
  const empty = { nodes: [], edges: [], columns: [], problems: [], viewBox: '0 0 0 0', width: 0, height: 0 }

  it('devuelve un grafo vacío para undefined', () => {
    expect(buildPipelineDag(undefined)).toEqual(empty)
  })

  it.each([
    ['objeto sin stages', {}],
    ['stages null', { stages: null }],
    ['stages string', { stages: 'build' }],
    ['stages vacío', { stages: [] }],
  ])('devuelve un grafo vacío para %s', (_label, value) => {
    expect(buildPipelineDag(value as unknown as PipelineState)).toEqual(empty)
  })

  it('descarta entradas que no son stages usables', () => {
    const state = {
      stages: [null, 'build', { status: 'success' }, { name: '' }, stage('deploy')],
    } as unknown as PipelineState
    const dag = buildPipelineDag(state)

    expect(dag.nodes.map((n) => n.name)).toEqual(['deploy'])
  })

  it('tolera un dependsOn que no es un array', () => {
    const state = { stages: [stage('build'), { ...stage('deploy'), dependsOn: 'build' }] } as unknown as PipelineState
    const dag = buildPipelineDag(state)

    // `dependsOn` presente pero inservible se lee como lista vacía: raíz suelta.
    expect(dag.nodes).toHaveLength(2)
    expect(dag.edges).toEqual([])
  })

  it('cae a pending cuando el status no es uno de los seis válidos', () => {
    const state = { stages: [{ ...stage('build'), status: 'EXPLOTADO' }] } as unknown as PipelineState

    expect(buildPipelineDag(state).nodes[0].status).toBe('pending')
  })

  it('no confunde un stage llamado como un miembro de Object.prototype', () => {
    const state = pipeline([
      stage('constructor', { dependsOn: [] }),
      stage('toString', { dependsOn: ['constructor'] }),
      stage('__proto__', { dependsOn: ['hasOwnProperty'] }),
    ])
    const dag = buildPipelineDag(state)

    expect(dag.nodes.map((n) => n.name)).toContain('constructor')
    expect(edgeIds(state)).toEqual(['stage/constructor -> stage/toString'])
    expect(issueKinds(state, '__proto__')).toEqual(['missing-dependency'])
  })

  it('mantiene ids únicos si dos stages tienen el mismo nombre', () => {
    const state = pipeline([stage('build', { dependsOn: [] }), stage('build', { dependsOn: [] })])
    const ids = buildPipelineDag(state).nodes.map((n) => n.id)

    expect(new Set(ids).size).toBe(2)
    expect(ids).toEqual(['stage/build', 'stage/build#1'])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Contra los niveles que se publican de verdad
// ─────────────────────────────────────────────────────────────────────────────

describe('buildPipelineDag — contra los niveles reales', () => {
  registerAllLevels()
  const levels = getAllLevels()

  it('hay niveles registrados', () => {
    expect(levels.length).toBeGreaterThan(0)
  })

  it.each(levels.map((l) => [l.id, l] as const))('%s produce un nodo por stage y sin problemas estructurales', (_id, level) => {
    const dag = buildPipelineDag(level.initialState)

    expect(dag.nodes).toHaveLength(level.initialState.stages.length)
    expect(dag.problems.filter((p) => p.structural)).toEqual([])
    expect(dag.nodes.every((n) => n.broken === false)).toBe(true)
  })

  it('basics-01 se dibuja como una cadena implícita de tres pasos', () => {
    const dag = buildPipelineDag(loadLevelState('basics-01'))

    expect(dag.columns.map((c) => c.count)).toEqual([1, 1, 1])
    expect(dag.edges.every((e) => e.origin === 'implicit')).toBe(true)
  })

  it('advanced-01 hace visible el paralelismo con una columna de dos stages', () => {
    const dag = buildPipelineDag(loadLevelState('advanced-01'))

    expect(dag.columns.map((c) => c.count)).toEqual([1, 2, 1])
  })

  it('advanced-04 marca el artefacto que llega sin orden garantizado', () => {
    const dag = buildPipelineDag(loadLevelState('advanced-04'))
    const unordered = dag.problems.filter((p) => p.kind === 'artifact-unordered')

    expect(unordered.map((p) => p.stage)).toEqual(['package'])
    expect(dag.edges.filter((e) => e.kind === 'artifact' && e.unordered)).toHaveLength(1)
  })

  it('advanced-08 encadena artefacto y dependencia sobre el mismo par de stages', () => {
    const dag = buildPipelineDag(loadLevelState('advanced-08'))
    const artifacts = dag.edges.filter((e) => e.kind === 'artifact')

    expect(artifacts.map((e) => e.artifact)).toEqual(['bundle'])
    expect(artifacts[0].unordered).toBe(false)
  })

  function loadLevelState(id: string): PipelineState {
    const level = levels.find((l) => l.id === id)
    if (!level) throw new Error(`no existe el nivel ${id}`)
    return level.initialState
  }
})
