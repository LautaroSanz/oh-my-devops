import { describe, it, expect } from 'vitest'
import {
  buildInventory,
  optionsFromObjectives,
  round2,
  type ResourceCard,
} from './inventory'
import type { BucketState, CloudState, InstanceState, InstanceStatus, StorageClass } from '../engine/cloud'
import { estimateHourlyCost } from '../engine/cost'
import type { Objective } from '../game/objectives'

function emptyState(): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null }
}

function instance(
  name: string,
  zone: string,
  size = 'small',
  status: InstanceStatus = 'running',
  tags?: Record<string, string>,
): InstanceState {
  return { name, zone, size, status, ...(tags ? { tags } : {}) }
}

function bucket(
  name: string,
  region: string,
  storageClass?: StorageClass,
  tags?: Record<string, string>,
): BucketState {
  return { name, region, ...(storageClass ? { storageClass } : {}), ...(tags ? { tags } : {}) }
}

function withInstances(...list: InstanceState[]): CloudState {
  return { ...emptyState(), instances: Object.fromEntries(list.map((i) => [i.name, i])) }
}

function withBuckets(...list: BucketState[]): CloudState {
  return { ...emptyState(), buckets: Object.fromEntries(list.map((b) => [b.name, b])) }
}

function cardsOf(state: CloudState, options = {}): ResourceCard[] {
  return buildInventory(state, options).locations.flatMap((g) => g.cards)
}

function cardById(state: CloudState, id: string, options = {}): ResourceCard {
  const card = cardsOf(state, options).find((c) => c.id === id)
  if (!card) throw new Error(`no card ${id}`)
  return card
}

describe('buildInventory — la agrupación sale del campo real, no del nombre', () => {
  it('agrupa por el valor de zone, no por prefijo de nombre compartido', () => {
    // `web` y `web-replica` comparten prefijo pero viven en zonas distintas: la
    // redundancia entre zonas de `challenges-01` sólo se ve si NO se agrupan juntas.
    const state = withInstances(instance('web', 'us-east1'), instance('web-replica', 'us-west1'))

    const inv = buildInventory(state)

    expect(inv.locations.map((g) => g.name)).toEqual(['us-east1', 'us-west1'])
    expect(inv.locations[0].cards.map((c) => c.name)).toEqual(['web'])
    expect(inv.locations[1].cards.map((c) => c.name)).toEqual(['web-replica'])
  })

  it('agrupa juntos recursos con nombres sin ninguna relación pero misma ubicación', () => {
    const state: CloudState = {
      ...withInstances(instance('cualquier-cosa', 'us-east1')),
      buckets: { otra: bucket('otra', 'us-east1') },
    }

    const inv = buildInventory(state)

    expect(inv.locations).toHaveLength(1)
    expect(inv.locations[0].name).toBe('us-east1')
    expect(inv.locations[0].instanceCount).toBe(1)
    expect(inv.locations[0].bucketCount).toBe(1)
  })

  it('mete la instancia en su zone y el bucket en su region', () => {
    const state: CloudState = {
      ...withInstances(instance('web', 'europe-west1')),
      buckets: { data: bucket('data', 'us-central1') },
    }

    const inv = buildInventory(state)

    expect(inv.locations.map((g) => g.name)).toEqual(['europe-west1', 'us-central1'])
    expect(cardById(state, 'instance/web').location).toBe('europe-west1')
    expect(cardById(state, 'bucket/data').location).toBe('us-central1')
  })
})

describe('buildInventory — el costo sale del motor', () => {
  it('el total es exactamente el que devuelve estimateHourlyCost', () => {
    const state: CloudState = {
      ...withInstances(instance('a', 'z', 'large'), instance('b', 'z', 'medium')),
      buckets: { logs: bucket('logs', 'z', 'nearline'), cold: bucket('cold', 'z', 'archive') },
    }

    expect(buildInventory(state).cost.total).toBe(estimateHourlyCost(state))
  })

  it('la suma de las tarjetas coincide con el total', () => {
    const state: CloudState = {
      ...withInstances(instance('a', 'z', 'large'), instance('b', 'w', 'small', 'stopped')),
      buckets: { logs: bucket('logs', 'z'), cold: bucket('cold', 'w', 'coldline') },
    }

    const inv = buildInventory(state)
    const sum = round2(inv.locations.flatMap((g) => g.cards).reduce((acc, c) => acc + c.costPerHour, 0))

    expect(sum).toBe(inv.cost.total)
    expect(round2(inv.cost.instances + inv.cost.storage)).toBe(inv.cost.total)
  })

  it('una instancia apagada cuesta cero y muestra lo que se ahorra', () => {
    const state = withInstances(instance('batch', 'us-east1', 'large', 'stopped'))

    const card = cardById(state, 'instance/batch')

    expect(card.costPerHour).toBe(0)
    expect(card.savedByStopping).toBe(8)
    expect(buildInventory(state).cost.total).toBe(0)
    expect(buildInventory(state).cost.saved).toBe(8)
  })

  it('la misma instancia prendida cuesta su precio de lista y no ahorra nada', () => {
    const card = cardById(withInstances(instance('batch', 'us-east1', 'large')), 'instance/batch')

    expect(card.costPerHour).toBe(8)
    expect(card.savedByStopping).toBe(0)
  })

  it('un bucket sin clase seteada cuesta standard, no cero', () => {
    const state = withBuckets(bucket('nuevo', 'us-east1'))

    const card = cardById(state, 'bucket/nuevo')

    expect(card.variant).toBe('standard')
    expect(card.variantImplicit).toBe(true)
    expect(card.costPerHour).toBe(0.5)
  })

  it('archive cuesta la décima parte de standard', () => {
    const state = withBuckets(bucket('a', 'z'), bucket('b', 'z', 'archive'))

    expect(cardById(state, 'bucket/a').costPerHour).toBe(0.5)
    expect(cardById(state, 'bucket/b').costPerHour).toBe(0.05)
  })

  it('marca la instancia con un tamaño que el motor no conoce y avisa que la cobra $0', () => {
    const state = withInstances(instance('raro', 'z', 'xlarge'))

    const inv = buildInventory(state)
    const card = cardById(state, 'instance/raro')

    expect(card.costPerHour).toBe(0)
    expect(card.attention).toBe(true)
    expect(card.attentionReason).toContain('desconocido')
    expect(inv.findings.some((f) => f.id === 'unknown-size/raro')).toBe(true)
  })

  it('suma el costo por ubicación', () => {
    const state = withInstances(
      instance('a', 'us-east1', 'large'),
      instance('b', 'us-east1', 'medium'),
      instance('c', 'us-west1', 'small'),
    )

    const inv = buildInventory(state)

    expect(inv.locations.find((g) => g.name === 'us-east1')!.costPerHour).toBe(11)
    expect(inv.locations.find((g) => g.name === 'us-west1')!.costPerHour).toBe(1)
  })
})

describe('buildInventory — transición de ciclo de vida programada', () => {
  it('expone la clase destino, los ticks que faltan y lo que va a costar', () => {
    const state: CloudState = {
      ...emptyState(),
      buckets: {
        logs: { name: 'logs', region: 'us-east1', lifecycleRule: { targetClass: 'coldline', ticksRemaining: 2 } },
      },
    }

    const card = cardById(state, 'bucket/logs')

    expect(card.pendingTransition).toEqual({ targetClass: 'coldline', ticksRemaining: 2, costPerHour: 0.1 })
    // La transición todavía no pasó: el costo de ahora sigue siendo el de standard.
    expect(card.costPerHour).toBe(0.5)
  })

  it('no inventa una transición cuando no hay regla', () => {
    expect(cardById(withBuckets(bucket('logs', 'z')), 'bucket/logs').pendingTransition).toBeUndefined()
  })
})

describe('buildInventory — tags y atribución del gasto', () => {
  it('marca el recurso sin tags cuando el nivel pide etiquetar', () => {
    const state = withInstances(instance('web', 'z'))

    const inv = buildInventory(state, { requiresTags: true })
    const card = inv.locations[0].cards[0]

    expect(card.untagged).toBe(true)
    expect(card.attention).toBe(true)
    expect(card.attentionReason).toBe('sin tag de atribución')
    expect(inv.findings.some((f) => f.id === 'untagged' && f.severity === 'warn')).toBe(true)
  })

  it('no lo marca en un nivel que no pide tags: sería ruido en basics', () => {
    const inv = buildInventory(withInstances(instance('web', 'z')))

    expect(inv.locations[0].cards[0].untagged).toBe(true)
    expect(inv.locations[0].cards[0].attention).toBe(false)
    expect(inv.findings.some((f) => f.id === 'untagged')).toBe(false)
  })

  it('cuenta siempre cuánto gasto queda sin atribuir', () => {
    const state = withInstances(
      instance('con-tag', 'z', 'large', 'running', { team: 'payments' }),
      instance('sin-tag', 'z', 'medium'),
    )

    const inv = buildInventory(state)

    expect(inv.cost.total).toBe(11)
    expect(inv.cost.untagged).toBe(3)
  })

  it('ordena los tags por clave', () => {
    const state = withInstances(instance('web', 'z', 'small', 'running', { team: 'pay', audited: 'yes' }))

    expect(cardById(state, 'instance/web').tags).toEqual([
      { key: 'audited', value: 'yes' },
      { key: 'team', value: 'pay' },
    ])
  })
})

describe('buildInventory — presupuesto del nivel', () => {
  it('marca el exceso y lo reporta como hallazgo', () => {
    const state = withInstances(instance('batch', 'z', 'large'))

    const inv = buildInventory(state, { budget: 2 })

    expect(inv.cost.budget).toBe(2)
    expect(inv.cost.overBudget).toBe(true)
    expect(inv.findings.some((f) => f.id === 'over-budget' && f.severity === 'warn')).toBe(true)
  })

  it('no marca exceso cuando el gasto entra justo en el presupuesto', () => {
    const inv = buildInventory(withInstances(instance('batch', 'z', 'medium')), { budget: 3 })

    expect(inv.cost.overBudget).toBe(false)
    expect(inv.findings.some((f) => f.id === 'over-budget')).toBe(false)
  })

  it('sin presupuesto no hay exceso posible', () => {
    const inv = buildInventory(withInstances(instance('batch', 'z', 'large')))

    expect(inv.cost.budget).toBeUndefined()
    expect(inv.cost.overBudget).toBe(false)
  })
})

describe('buildInventory — autoescalado', () => {
  it('devuelve null cuando no está configurado', () => {
    expect(buildInventory(emptyState()).autoscale).toBeNull()
  })

  it('avisa que no hay carga medida', () => {
    const state: CloudState = { ...emptyState(), autoscale: { min: 2, max: 10 } }

    expect(buildInventory(state).autoscale).toMatchObject({ min: 2, max: 10, stale: false })
    expect(buildInventory(state).autoscale!.detail).toContain('sin carga medida')
  })

  it('marca la recomendación como pendiente cuando hay carga pero falta el tick', () => {
    const state: CloudState = { ...emptyState(), autoscale: { min: 2, max: 10 }, load: 50 }

    const inv = buildInventory(state)

    expect(inv.autoscale!.stale).toBe(true)
    expect(inv.findings.some((f) => f.id === 'autoscale-stale')).toBe(true)
  })

  it('muestra la recomendación ya calculada', () => {
    const state: CloudState = {
      ...emptyState(),
      autoscale: { min: 2, max: 10, currentInstances: 6 },
      load: 50,
    }

    const inv = buildInventory(state)

    expect(inv.autoscale).toMatchObject({ load: 50, currentInstances: 6, stale: false })
    expect(inv.autoscale!.detail).toContain('recomienda 6')
    expect(inv.findings.some((f) => f.id === 'autoscale-stale')).toBe(false)
  })
})

describe('buildInventory — layout determinístico', () => {
  it('ordena las ubicaciones por nombre', () => {
    const state = withInstances(
      instance('a', 'us-west1'),
      instance('b', 'europe-west1'),
      instance('c', 'us-central1'),
    )

    expect(buildInventory(state).locations.map((g) => g.name)).toEqual([
      'europe-west1',
      'us-central1',
      'us-west1',
    ])
  })

  it('dentro de una ubicación pone las instancias antes que los buckets, y ordena por nombre', () => {
    const state: CloudState = {
      ...withInstances(instance('zeta', 'z'), instance('alfa', 'z')),
      buckets: { beta: bucket('beta', 'z'), omega: bucket('omega', 'z') },
    }

    expect(buildInventory(state).locations[0].cards.map((c) => c.id)).toEqual([
      'instance/alfa',
      'instance/zeta',
      'bucket/beta',
      'bucket/omega',
    ])
  })

  it('acomoda las tarjetas en dos columnas y arranca fila nueva en la tercera', () => {
    const state = withInstances(instance('a', 'z'), instance('b', 'z'), instance('c', 'z'))

    const cards = buildInventory(state).locations[0].cards

    expect(cards.map((c) => [c.row, c.col])).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
    ])
    expect(cards[0].x).toBeLessThan(cards[1].x)
    expect(cards[2].y).toBeGreaterThan(cards[0].y)
  })

  it('las tarjetas caen dentro del rectángulo de su grupo', () => {
    const state: CloudState = {
      ...withInstances(instance('a', 'us-east1'), instance('b', 'us-west1')),
      buckets: { c: bucket('c', 'us-west1') },
    }

    for (const group of buildInventory(state).locations) {
      for (const card of group.cards) {
        expect(card.x).toBeGreaterThanOrEqual(group.x)
        expect(card.x + card.w).toBeLessThanOrEqual(group.x + group.w)
        expect(card.y).toBeGreaterThanOrEqual(group.y)
        expect(card.y + card.h).toBeLessThanOrEqual(group.y + group.h)
      }
    }
  })

  it('los grupos no se solapan y caben en el alto declarado', () => {
    const state = withInstances(instance('a', 'z1'), instance('b', 'z2'), instance('c', 'z3'))

    const inv = buildInventory(state)

    for (let i = 1; i < inv.locations.length; i++) {
      expect(inv.locations[i].y).toBeGreaterThanOrEqual(inv.locations[i - 1].y + inv.locations[i - 1].h)
    }
    const last = inv.locations[inv.locations.length - 1]
    expect(last.y + last.h).toBeLessThanOrEqual(inv.height)
  })
})

describe('buildInventory — estado vacío o basura', () => {
  it('devuelve un inventario vacío sin explotar para undefined', () => {
    const inv = buildInventory(undefined)

    expect(inv.locations).toEqual([])
    expect(inv.cost.total).toBe(0)
    expect(inv.viewBox).toMatch(/^0 0 \d+ \d+$/)
  })

  it('devuelve un inventario vacío para un estado sin recursos', () => {
    const inv = buildInventory(emptyState())

    expect(inv.locations).toEqual([])
    expect(inv.findings).toEqual([])
    expect(inv.height).toBe(0)
  })

  it('no explota si el estado resuelve a un miembro de Object.prototype', () => {
    const basura = ({} as Record<string, unknown>)['constructor'] as never

    expect(() => buildInventory(basura)).not.toThrow()
    expect(buildInventory(basura).locations).toEqual([])
  })

  it('no explota si faltan los records de recursos', () => {
    const roto = { iamGrants: [], autoscale: null } as unknown as CloudState

    expect(() => buildInventory(roto)).not.toThrow()
    expect(buildInventory(roto).locations).toEqual([])
  })
})

describe('optionsFromObjectives', () => {
  const budgetObjective = (max: number): Objective => ({
    description: 'x',
    check: { type: 'costUnderBudget', maxHourlyCost: max },
  })

  it('toma el presupuesto del objetivo costUnderBudget', () => {
    expect(optionsFromObjectives([budgetObjective(5)])).toEqual({ budget: 5 })
  })

  it('con varios presupuestos se queda con el más ajustado', () => {
    expect(optionsFromObjectives([budgetObjective(5), budgetObjective(2)])).toEqual({ budget: 2 })
  })

  it('detecta que el nivel pide tags', () => {
    const objectives: Objective[] = [
      { description: 'x', check: { type: 'resourceTagged', kind: 'instance', name: 'web', key: 'team', value: 'pay' } },
    ]

    expect(optionsFromObjectives(objectives)).toEqual({ requiresTags: true })
  })

  it('no inventa opciones para objetivos que no las implican', () => {
    const objectives: Objective[] = [
      { description: 'x', check: { type: 'instanceStatus', name: 'web', status: 'running' } },
    ]

    expect(optionsFromObjectives(objectives)).toEqual({})
  })

  it('tolera undefined', () => {
    expect(optionsFromObjectives(undefined)).toEqual({})
  })
})
