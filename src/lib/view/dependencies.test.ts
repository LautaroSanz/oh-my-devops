import { describe, it, expect } from 'vitest'
import {
  COL,
  buildDependencyGraph,
  formatValue,
  groupLogsByService,
  resolveMetric,
  seriesLabel,
  type GraphEdge,
} from './dependencies'
import { applyCommand, createMonitoringState } from '../engine/simulator'
import type { AlertRule, MonitoringState } from '../engine/monitoring'

function state(partial: Partial<MonitoringState> = {}): MonitoringState {
  return { ...createMonitoringState(), ...partial }
}

function alert(partial: Partial<AlertRule> & { name: string; metric: string }): AlertRule {
  return { threshold: 80, status: 'ok', ...partial }
}

function node(graph: ReturnType<typeof buildDependencyGraph>, id: string) {
  const found = graph.nodes.find((n) => n.id === id)
  if (!found) throw new Error(`node not found: ${id} (have: ${graph.nodes.map((n) => n.id).join(', ')})`)
  return found
}

function edgesInto(graph: ReturnType<typeof buildDependencyGraph>, to: string): GraphEdge[] {
  return graph.edges.filter((e) => e.to === to)
}

describe('resolveMetric', () => {
  const metrics = new Map([['cpu_usage', 90]])
  const series = new Set(['latency_p99_ms'])

  it('resuelve al registro escalar, que es el único que mira el motor', () => {
    expect(resolveMetric(metrics, series, 'cpu_usage')).toBe('scalar')
  })

  it('marca series-only una métrica que sólo existe con labels', () => {
    expect(resolveMetric(metrics, series, 'latency_p99_ms')).toBe('series-only')
  })

  it('marca missing una métrica que no existe en ningún lado', () => {
    expect(resolveMetric(metrics, series, 'fantasma')).toBe('missing')
  })
})

describe('buildDependencyGraph — el mecanismo que genera la arista', () => {
  it('conecta la métrica con la alerta por el nombre que el motor resuelve', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { cpu_usage: 92 },
        alerts: { high_cpu: alert({ name: 'high_cpu', metric: 'cpu_usage', status: 'firing' }) },
      }),
    )

    const edges = edgesInto(graph, 'alert/high_cpu')
    expect(edges).toHaveLength(1)
    expect(edges[0]!.from).toBe('metric/cpu_usage')
    expect(edges[0]!.relation).toBe('watches')
    expect(edges[0]!.holds).toBe(true)
  })

  it('NO dibuja arista cuando la métrica de la alerta no existe: la alerta está muerta', () => {
    // Éste es el fallo silencioso del dominio. Dibujar la flecha enseñaría que la
    // dependencia existe, cuando en realidad la alerta nunca va a disparar.
    const graph = buildDependencyGraph(
      state({
        metrics: { cpu_usage: 92 },
        alerts: { high_cpu: alert({ name: 'high_cpu', metric: 'cpu_usaje', status: 'ok' }) },
      }),
    )

    expect(edgesInto(graph, 'alert/high_cpu')).toHaveLength(0)
    const alertNode = node(graph, 'alert/high_cpu')
    expect(alertNode.broken).toBe(true)
    expect(alertNode.note).toContain('métrica inexistente')
    expect(alertNode.note).toContain('cpu_usaje')
  })

  it('NO dibuja arista hacia una métrica que sólo existe como serie con labels', () => {
    // `conditionHolds` sólo mira `state.metrics`. Una alerta sobre una serie con
    // labels está igual de muerta que una sobre un nombre inexistente.
    const graph = buildDependencyGraph(
      state({
        metrics: {},
        labeledMetrics: [
          { name: 'latency_p99_ms', type: 'gauge', labels: { service: 'payments' }, value: 950 },
        ],
        alerts: { slow: alert({ name: 'slow', metric: 'latency_p99_ms', threshold: 500 }) },
      }),
    )

    expect(edgesInto(graph, 'alert/slow')).toHaveLength(0)
    const alertNode = node(graph, 'alert/slow')
    expect(alertNode.broken).toBe(true)
    expect(alertNode.note).toContain('sólo existe con labels')
  })

  it('no enlaza por parecido de nombre: prefijo compartido no es una dependencia', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { checkout_latency_ms: 1200 },
        alerts: { checkout_alert: alert({ name: 'checkout_alert', metric: 'checkout', threshold: 100 }) },
      }),
    )

    expect(graph.edges).toHaveLength(0)
    expect(node(graph, 'alert/checkout_alert').broken).toBe(true)
  })

  it('conecta el SLO con su métrica y muestra la comparación, no el número suelto', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { success_rate: 99.95 },
        slos: { checkout_slo: { name: 'checkout_slo', metric: 'success_rate', target: 99.9 } },
      }),
    )

    const edges = edgesInto(graph, 'slo/checkout_slo')
    expect(edges).toHaveLength(1)
    expect(edges[0]!.relation).toBe('targets')
    expect(edges[0]!.holds).toBe(true)

    const sloNode = node(graph, 'slo/checkout_slo')
    expect(sloNode.detail).toBe('99.95% vs target 99.9%')
    expect(sloNode.broken).toBe(false)
  })

  it('marca roto y sin arista el SLO cuya métrica no existe', () => {
    const graph = buildDependencyGraph(
      state({ slos: { s: { name: 's', metric: 'fantasma', target: 99.9 } } }),
    )

    expect(graph.edges).toHaveLength(0)
    expect(node(graph, 'slo/s').broken).toBe(true)
    expect(node(graph, 'slo/s').note).toContain('métrica inexistente')
  })

  it('marca roto el SLO que está fuera de target', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { success_rate: 99.4 },
        slos: { checkout_slo: { name: 'checkout_slo', metric: 'success_rate', target: 99.9 } },
      }),
    )

    const sloNode = node(graph, 'slo/checkout_slo')
    expect(sloNode.broken).toBe(true)
    expect(sloNode.note).toContain('fuera del target')
    expect(edgesInto(graph, 'slo/checkout_slo')[0]!.holds).toBe(false)
  })
})

describe('buildDependencyGraph — condiciones múltiples (fan-in)', () => {
  const twoConditions = () =>
    state({
      metrics: { memory_usage_pct: 92, connections_pct: 40 },
      alerts: {
        db_saturation: alert({
          name: 'db_saturation',
          metric: 'memory_usage_pct',
          threshold: 85,
          additionalConditions: [{ metric: 'connections_pct', threshold: 70 }],
        }),
      },
    })

  it('una alerta con dos condiciones recibe dos aristas, de dos métricas distintas', () => {
    const edges = edgesInto(buildDependencyGraph(twoConditions()), 'alert/db_saturation')

    expect(edges).toHaveLength(2)
    expect(edges.map((e) => e.from).sort()).toEqual(['metric/connections_pct', 'metric/memory_usage_pct'])
  })

  it('distingue la condición principal (watches) de la adicional (gates)', () => {
    const edges = edgesInto(buildDependencyGraph(twoConditions()), 'alert/db_saturation')
    const byFrom = new Map(edges.map((e) => [e.from, e]))

    expect(byFrom.get('metric/memory_usage_pct')!.relation).toBe('watches')
    expect(byFrom.get('metric/connections_pct')!.relation).toBe('gates')
  })

  it('marca cuál de las condiciones se cumple ahora mismo y cuál falta', () => {
    const graph = buildDependencyGraph(twoConditions())
    const byFrom = new Map(edgesInto(graph, 'alert/db_saturation').map((e) => [e.from, e]))

    // memory (92 > 85) se cumple; connections (40 > 70) no. Por eso no dispara.
    expect(byFrom.get('metric/memory_usage_pct')!.holds).toBe(true)
    expect(byFrom.get('metric/connections_pct')!.holds).toBe(false)
    expect(node(graph, 'alert/db_saturation').detail).toContain('1/2 condiciones')
  })

  it('dibuja la arista de la condición que sí resuelve aunque la otra esté muerta', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { memory_usage_pct: 92 },
        alerts: {
          db_saturation: alert({
            name: 'db_saturation',
            metric: 'memory_usage_pct',
            threshold: 85,
            additionalConditions: [{ metric: 'fantasma', threshold: 70 }],
          }),
        },
      }),
    )

    expect(edgesInto(graph, 'alert/db_saturation')).toHaveLength(1)
    expect(node(graph, 'alert/db_saturation').broken).toBe(true)
    expect(node(graph, 'alert/db_saturation').note).toContain('fantasma')
  })

  it('agrupa las métricas de una misma regla contiguas, para que el fan-in se lea junto', () => {
    const graph = buildDependencyGraph(twoConditions())
    const memory = node(graph, 'metric/memory_usage_pct')
    const connections = node(graph, 'metric/connections_pct')

    // Alfabéticamente connections iría primero; acá manda el orden de la regla.
    expect(memory.row).toBe(0)
    expect(connections.row).toBe(1)
  })
})

describe('buildDependencyGraph — los seis estados de una alerta', () => {
  function alertNodeFor(rule: Partial<AlertRule> & { name: string }, tick = 0) {
    const graph = buildDependencyGraph(
      state({
        metrics: { cpu_usage: 95 },
        tick,
        alerts: { [rule.name]: alert({ metric: 'cpu_usage', ...rule }) },
      }),
    )
    return node(graph, `alert/${rule.name}`)
  }

  it('ok no está roto: la condición simplemente no se cumple', () => {
    const n = alertNodeFor({ name: 'a', threshold: 200, status: 'ok' })
    expect(n.broken).toBe(false)
    expect(n.note).toContain('ok')
  })

  it('firing está roto porque nadie la reconoció', () => {
    const n = alertNodeFor({ name: 'a', status: 'firing' })
    expect(n.broken).toBe(true)
    expect(n.note).toContain('nadie la reconoció')
  })

  it('acked no está roto: alguien se está ocupando', () => {
    const n = alertNodeFor({ name: 'a', status: 'acked' })
    expect(n.broken).toBe(false)
    expect(n.note).toContain('acked')
  })

  it('resolved no está roto', () => {
    const n = alertNodeFor({ name: 'a', status: 'resolved' })
    expect(n.broken).toBe(false)
  })

  it('pending muestra el progreso del período de gracia, no sólo el estado', () => {
    const n = alertNodeFor({ name: 'a', status: 'pending', forCycles: 3, pendingSince: 0 }, 2)
    expect(n.note).toContain('2/3 ciclos')
    expect(n.broken).toBe(false)
  })

  it('pending recién creada arranca en 0 de los ciclos que necesita', () => {
    expect(alertNodeFor({ name: 'a', status: 'pending', forCycles: 3, pendingSince: 0 }, 0).note).toContain('0/3')
  })

  it('no deja el progreso pasarse de los ciclos que necesita', () => {
    expect(alertNodeFor({ name: 'a', status: 'pending', forCycles: 2, pendingSince: 0 }, 9).note).toContain('2/2')
  })

  it('silenced muestra cuándo vence el silencio', () => {
    const n = alertNodeFor({ name: 'a', status: 'silenced', silencedUntil: 5 }, 2)
    expect(n.note).toContain('vence en 3')
    expect(n.note).toContain('tick 5')
    expect(n.broken).toBe(false)
  })

  it('un silencio vencido está roto: vuelve a sonar al próximo tick', () => {
    const n = alertNodeFor({ name: 'a', status: 'silenced', silencedUntil: 2 }, 2)
    expect(n.broken).toBe(true)
    expect(n.note).toContain('vencido')
  })

  it('la alerta silenciada sigue mostrando su dependencia: el silencio no la corta', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { cpu_usage: 95 },
        alerts: { a: alert({ name: 'a', metric: 'cpu_usage', status: 'silenced', silencedUntil: 5 }) },
      }),
    )
    expect(edgesInto(graph, 'alert/a')).toHaveLength(1)
  })
})

describe('buildDependencyGraph — métricas y series', () => {
  it('cada serie con labels es un nodo propio: mismas labels distintas, series distintas', () => {
    const graph = buildDependencyGraph(
      state({
        labeledMetrics: [
          { name: 'http_error_rate', type: 'gauge', labels: { region: 'us-east' }, value: 2.3 },
          { name: 'http_error_rate', type: 'gauge', labels: { region: 'eu-west' }, value: 0.4 },
        ],
      }),
    )

    const series = graph.nodes.filter((n) => n.kind === 'series')
    expect(series.map((n) => n.label)).toEqual([
      'http_error_rate{region="eu-west"}',
      'http_error_rate{region="us-east"}',
    ])
  })

  it('la serie muestra su type, que es la semántica que confundirla rompe', () => {
    const graph = buildDependencyGraph(
      state({
        labeledMetrics: [
          { name: 'requests', type: 'counter', labels: {}, value: 10 },
          { name: 'inflight', type: 'gauge', labels: {}, value: 3 },
          { name: 'latency', type: 'histogram', labels: {}, value: 120 },
        ],
      }),
    )

    expect(node(graph, 'series/requests').detail).toBe('counter = 10')
    expect(node(graph, 'series/inflight').detail).toBe('gauge = 3')
    expect(node(graph, 'series/latency').detail).toBe('histogram = 120')
  })

  it('avisa que las series son invisibles para las reglas', () => {
    const graph = buildDependencyGraph(
      state({ labeledMetrics: [{ name: 'x', type: 'gauge', labels: {}, value: 1 }] }),
    )
    expect(node(graph, 'series/x').note).toContain('invisible')
  })

  it('marca la métrica que ninguna regla está mirando', () => {
    const graph = buildDependencyGraph(state({ metrics: { queue_depth: 340 } }))
    expect(node(graph, 'metric/queue_depth').note).toContain('sin vigilancia')
  })

  it('cuenta cuántas reglas miran una misma métrica', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { cpu_usage: 95 },
        alerts: {
          a: alert({ name: 'a', metric: 'cpu_usage' }),
          b: alert({ name: 'b', metric: 'cpu_usage', threshold: 50 }),
        },
      }),
    )
    expect(node(graph, 'metric/cpu_usage').note).toBe('2 reglas')
  })

  it('el registro escalar no declara tipo y el nodo lo dice así', () => {
    const graph = buildDependencyGraph(state({ metrics: { cpu_usage: 95 } }))
    expect(node(graph, 'metric/cpu_usage').detail).toBe('escalar = 95')
  })
})

describe('buildDependencyGraph — layout', () => {
  it('las fuentes van en la columna de fuentes y las reglas en la de reglas', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { cpu_usage: 95 },
        labeledMetrics: [{ name: 'x', type: 'gauge', labels: {}, value: 1 }],
        alerts: { a: alert({ name: 'a', metric: 'cpu_usage' }) },
        slos: { s: { name: 's', metric: 'cpu_usage', target: 90 } },
      }),
    )

    expect(node(graph, 'metric/cpu_usage').col).toBe(COL.source)
    expect(node(graph, 'series/x').col).toBe(COL.source)
    expect(node(graph, 'alert/a').col).toBe(COL.rule)
    expect(node(graph, 'slo/s').col).toBe(COL.rule)
  })

  it('ordena determinísticamente: reglas alfabéticas, alertas antes que SLOs', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { m: 1 },
        alerts: {
          zeta: alert({ name: 'zeta', metric: 'm' }),
          alfa: alert({ name: 'alfa', metric: 'm' }),
        },
        slos: {
          beta: { name: 'beta', metric: 'm', target: 1 },
          omega: { name: 'omega', metric: 'm', target: 1 },
        },
      }),
    )

    expect(graph.nodes.filter((n) => n.col === COL.rule).map((n) => n.id)).toEqual([
      'alert/alfa',
      'alert/zeta',
      'slo/beta',
      'slo/omega',
    ])
  })

  it('ordena alfabéticamente las métricas que ninguna regla referencia', () => {
    const graph = buildDependencyGraph(state({ metrics: { zeta: 1, alfa: 2, mike: 3 } }))

    expect(graph.nodes.filter((n) => n.kind === 'metric').map((n) => n.label)).toEqual([
      'alfa',
      'mike',
      'zeta',
    ])
  })

  it('es estable ante el orden de las claves del estado', () => {
    const a = buildDependencyGraph(
      state({ metrics: { b: 1, a: 2 }, alerts: { y: alert({ name: 'y', metric: 'a' }), x: alert({ name: 'x', metric: 'b' }) } }),
    )
    const b = buildDependencyGraph(
      state({ metrics: { a: 2, b: 1 }, alerts: { x: alert({ name: 'x', metric: 'b' }), y: alert({ name: 'y', metric: 'a' }) } }),
    )

    expect(a.nodes.map((n) => n.id)).toEqual(b.nodes.map((n) => n.id))
    expect(a.edges.map((e) => e.id)).toEqual(b.edges.map((e) => e.id))
  })

  it('las aristas salen del borde derecho de la fuente y entran por el izquierdo de la regla', () => {
    const graph = buildDependencyGraph(
      state({ metrics: { cpu_usage: 95 }, alerts: { a: alert({ name: 'a', metric: 'cpu_usage' }) } }),
    )

    const edge = graph.edges[0]!
    const from = node(graph, edge.from)
    const to = node(graph, edge.to)

    expect(edge.x1).toBe(from.x + from.w)
    expect(edge.y1).toBe(from.y + from.h / 2)
    expect(edge.x2).toBe(to.x)
    expect(edge.y2).toBe(to.y + to.h / 2)
    expect(edge.x2).toBeGreaterThan(edge.x1)
  })

  it('con una sola columna poblada no reserva ancho para la otra', () => {
    const soloFuentes = buildDependencyGraph(state({ metrics: { a: 1 } }))
    const dosColumnas = buildDependencyGraph(
      state({ metrics: { a: 1 }, alerts: { r: alert({ name: 'r', metric: 'a' }) } }),
    )

    expect(soloFuentes.width).toBeLessThan(dosColumnas.width)
  })
})

describe('buildDependencyGraph — estado vacío o basura', () => {
  it('devuelve un grafo vacío para el estado inicial', () => {
    const graph = buildDependencyGraph(createMonitoringState())
    expect(graph.nodes).toEqual([])
    expect(graph.edges).toEqual([])
    expect(graph.viewBox).toBe('0 0 0 0')
  })

  it('no explota con undefined', () => {
    expect(() => buildDependencyGraph(undefined)).not.toThrow()
    expect(buildDependencyGraph(undefined).nodes).toEqual([])
  })

  it('no explota si el estado resuelve a un miembro de Object.prototype', () => {
    // `algo['constructor']` devuelve una función, que es truthy.
    const basura = ({} as Record<string, unknown>)['constructor'] as never
    expect(() => buildDependencyGraph(basura)).not.toThrow()
    expect(buildDependencyGraph(basura).nodes).toEqual([])
  })

  it('descarta entradas basura sin tirar el resto del grafo', () => {
    const graph = buildDependencyGraph({
      metrics: { cpu_usage: 95, roto: 'no es un número' },
      labeledMetrics: [null, { name: 'ok', type: 'gauge', labels: {}, value: 1 }],
      alerts: { bien: alert({ name: 'bien', metric: 'cpu_usage' }), mal: null },
      slos: { mal: 42 },
      logs: [null, { service: 's', message: 'm' }],
      tick: 'no es un número',
    } as unknown as MonitoringState)

    expect(graph.nodes.map((n) => n.id)).toEqual(['metric/cpu_usage', 'series/ok', 'alert/bien'])
    expect(groupLogsByService({ logs: [null, { service: 's', message: 'm' }] } as unknown as MonitoringState)).toEqual([
      { service: 's', entries: [{ level: 'plain', message: 'm' }] },
    ])
  })

  it('sobrevive a un nombre de métrica que colisiona con Object.prototype', () => {
    const graph = buildDependencyGraph(
      state({
        metrics: { constructor: 1 },
        alerts: { toString: alert({ name: 'toString', metric: 'hasOwnProperty' }) },
      }),
    )

    expect(node(graph, 'metric/constructor').detail).toBe('escalar = 1')
    expect(node(graph, 'alert/toString').broken).toBe(true)
    expect(graph.edges).toHaveLength(0)
  })
})

describe('buildDependencyGraph — acuerdo con el motor', () => {
  // El módulo evalúa las condiciones una por una para poder decir *cuál* falta,
  // así que replica la regla de `conditionHolds`. Este test cruza las dos: si el
  // motor cambia la semántica, acá se rompe.
  const cases: { name: string; metrics: Record<string, number>; rule: AlertRule }[] = [
    {
      name: 'una condición que se cumple',
      metrics: { cpu_usage: 95 },
      rule: alert({ name: 'a', metric: 'cpu_usage', threshold: 80 }),
    },
    {
      name: 'una condición justo en el umbral (no se cumple: es estricto)',
      metrics: { cpu_usage: 80 },
      rule: alert({ name: 'a', metric: 'cpu_usage', threshold: 80 }),
    },
    {
      name: 'dos condiciones, sólo la principal se cumple',
      metrics: { memory_usage_pct: 92, connections_pct: 40 },
      rule: alert({
        name: 'a',
        metric: 'memory_usage_pct',
        threshold: 85,
        additionalConditions: [{ metric: 'connections_pct', threshold: 70 }],
      }),
    },
    {
      name: 'dos condiciones, las dos se cumplen',
      metrics: { memory_usage_pct: 92, connections_pct: 80 },
      rule: alert({
        name: 'a',
        metric: 'memory_usage_pct',
        threshold: 85,
        additionalConditions: [{ metric: 'connections_pct', threshold: 70 }],
      }),
    },
    {
      name: 'la métrica no existe',
      metrics: { otra: 1 },
      rule: alert({ name: 'a', metric: 'fantasma', threshold: 1 }),
    },
  ]

  for (const c of cases) {
    it(`${c.name}: holds en todas las aristas ⇔ el motor la pone en firing`, () => {
      const initial = state({ metrics: c.metrics, alerts: { a: c.rule } })
      const graph = buildDependencyGraph(initial)
      const edges = edgesInto(graph, 'alert/a')

      const total = 1 + (c.rule.additionalConditions?.length ?? 0)
      const viewSaysFires = edges.length === total && edges.every((e) => e.holds)

      // El motor: un tick re-evalúa la regla desde 'ok'.
      const engineStatus = applyCommand(initial, { verb: 'tick' }).state.alerts['a']!.status

      expect(viewSaysFires).toBe(engineStatus === 'firing')
    })
  }
})

describe('groupLogsByService', () => {
  const logs = [
    { service: 'checkout', message: 'ERROR timeout' },
    { service: 'auth', message: 'INFO token refreshed' },
    { service: 'checkout', message: 'WARN retry exhausted' },
  ]

  it('agrupa por servicio en orden alfabético', () => {
    expect(groupLogsByService(state({ logs })).map((g) => g.service)).toEqual(['auth', 'checkout'])
  })

  it('preserva el orden original dentro de cada servicio', () => {
    const checkout = groupLogsByService(state({ logs })).find((g) => g.service === 'checkout')!
    expect(checkout.entries.map((e) => e.message)).toEqual(['ERROR timeout', 'WARN retry exhausted'])
  })

  it('clasifica por el prefijo que la línea trae, sin inferir nada', () => {
    const all = groupLogsByService(
      state({
        logs: [
          { service: 's', message: 'ERROR x' },
          { service: 's', message: 'WARN x' },
          { service: 's', message: 'INFO x' },
          { service: 's', message: 'algo sin prefijo' },
        ],
      }),
    )
    expect(all[0]!.entries.map((e) => e.level)).toEqual(['error', 'warn', 'info', 'plain'])
  })

  it('devuelve una lista vacía sin logs y sin explotar con undefined', () => {
    expect(groupLogsByService(createMonitoringState())).toEqual([])
    expect(groupLogsByService(undefined)).toEqual([])
  })
})

describe('helpers de formato', () => {
  it('recorta la cola de flotante de mon record', () => {
    expect(formatValue(50 / 1000)).toBe('0.05')
    expect(formatValue(1 / 3)).toBe('0.3333')
    expect(formatValue(95)).toBe('95')
  })

  it('no esconde un NaN: mon record con divisor 0 lo produce de verdad', () => {
    expect(formatValue(NaN)).toBe('NaN')
  })

  it('ordena las labels para que la serie se lea igual en cualquier orden de claves', () => {
    expect(seriesLabel('m', { z: '1', a: '2' })).toBe('m{a="2",z="1"}')
    expect(seriesLabel('m', {})).toBe('m')
  })
})
