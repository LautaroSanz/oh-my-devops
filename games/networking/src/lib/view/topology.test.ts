import { describe, it, expect } from 'vitest'
import { buildTopology, OPERATOR_SUBNET, type Topology } from './topology'
import type { HostState, NetState } from '../engine/network'
import { isHostReachable } from '../engine/simulator'

function net(partial: Partial<NetState> = {}): NetState {
  return {
    hosts: {},
    firewall: {},
    subnets: {},
    routes: [],
    scopedFirewall: [],
    ...partial,
  }
}

function host(name: string, extra: Partial<HostState> = {}): HostState {
  return { name, ip: '10.0.0.1', port: 80, protocol: 'HTTP', ...extra }
}

function hostById(topo: Topology, key: string) {
  return topo.hosts.find((h) => h.key === key)!
}

describe('buildTopology — aristas de alias desde el campo cname', () => {
  it('enlaza por el campo cname aunque los nombres no se parezcan en nada', () => {
    const topo = buildTopology(
      net({
        hosts: {
          alfa: host('alfa', { cname: 'omega' }),
          omega: host('omega', { ip: '10.0.0.9' }),
        },
      }),
    )

    expect(topo.aliases.map((a) => [a.from, a.to])).toEqual([['host/alfa', 'host/omega']])
    expect(hostById(topo, 'alfa').alias).toMatchObject({
      target: 'omega',
      status: 'ok',
      resolvesTo: '10.0.0.9',
    })
  })

  it('NO enlaza dos hosts cuyos nombres comparten prefijo pero sin cname', () => {
    // Este es el equivalente exacto del bug de nombre por prefijo: los niveles
    // tienen pares como `portal` / `portal-srv`, así que enlazar por prefijo
    // dibujaría el alias correcto por casualidad y también cuando no existe.
    const topo = buildTopology(
      net({
        hosts: {
          portal: host('portal'),
          'portal-srv': host('portal-srv'),
        },
      }),
    )

    expect(topo.aliases).toEqual([])
  })

  it('un cname con typo no genera arista y marca el host roto', () => {
    // `advanced-06`: escribir `aap` en lugar de `app` es NXDOMAIN, y el diagrama
    // tiene que mostrar el hueco en lugar de inventar la flecha.
    const topo = buildTopology(
      net({ hosts: { app: host('app', { cname: 'aap' }), 'app-lb': host('app-lb') } }),
    )

    expect(topo.aliases).toEqual([])
    expect(hostById(topo, 'app').broken).toBe(true)
    expect(hostById(topo, 'app').alias).toMatchObject({ target: 'aap', status: 'dangling' })
  })

  it('resuelve una cadena de dos saltos hasta la ip final', () => {
    const topo = buildTopology(
      net({
        hosts: {
          app: host('app', { cname: 'app-lb' }),
          'app-lb': host('app-lb', { cname: 'app-origin' }),
          'app-origin': host('app-origin', { ip: '10.0.10.60' }),
        },
      }),
    )

    expect(hostById(topo, 'app').alias).toMatchObject({
      status: 'ok',
      chain: ['app', 'app-lb', 'app-origin'],
      resolvesTo: '10.0.10.60',
    })
    expect(topo.aliases).toHaveLength(2)
    expect(topo.hosts.filter((h) => h.broken)).toEqual([])
  })

  it('marca el ciclo de CNAMEs, que en DNS real es un error', () => {
    const topo = buildTopology(
      net({
        hosts: {
          a: host('a', { cname: 'b' }),
          b: host('b', { cname: 'a' }),
        },
      }),
    )

    expect(hostById(topo, 'a').alias!.status).toBe('cycle')
    expect(hostById(topo, 'b').alias!.status).toBe('cycle')
    expect(topo.aliases.every((e) => e.broken)).toBe(true)
  })

  it('marca en ciclo también al host que sólo apunta hacia un ciclo', () => {
    const topo = buildTopology(
      net({
        hosts: {
          entrada: host('entrada', { cname: 'b' }),
          b: host('b', { cname: 'c' }),
          c: host('c', { cname: 'b' }),
        },
      }),
    )

    expect(hostById(topo, 'entrada').alias!.status).toBe('cycle')
  })

  it('resuelve el cname contra la clave del record, que es lo que resuelve el motor', () => {
    // El motor hace `state.hosts[cname]`: la clave manda, no el campo `name`.
    const topo = buildTopology(
      net({
        hosts: {
          alias: host('etiqueta-cualquiera', { cname: 'real' }),
          real: host('otro-nombre-mas', { ip: '10.0.0.7' }),
        },
      }),
    )

    expect(topo.aliases.map((a) => a.id)).toEqual(['alias/alias->real'])
    expect(hostById(topo, 'alias').alias!.resolvesTo).toBe('10.0.0.7')
  })
})

describe('buildTopology — rutas dirigidas entre subredes', () => {
  it('una ruta de un solo sentido dibuja una arista no bidireccional', () => {
    // `advanced-03`: existe datos -> operator, y eso no alcanza para llegar vos.
    const topo = buildTopology(
      net({
        hosts: { backup: host('backup', { subnet: 'datos', port: 22, protocol: 'TCP' }) },
        firewall: { '22': 'allow' },
        subnets: { datos: { name: 'datos' } },
        routes: [{ from: 'datos', to: OPERATOR_SUBNET }],
      }),
    )

    expect(topo.routes).toHaveLength(1)
    expect(topo.routes[0]).toMatchObject({
      from: 'zone/datos',
      to: 'zone/operator',
      bidirectional: false,
    })
    expect(hostById(topo, 'backup').reach).toBe('no-route')
    expect(hostById(topo, 'backup').reachable).toBe(false)
  })

  it('colapsa ida y vuelta en una sola arista bidireccional', () => {
    const topo = buildTopology(
      net({
        subnets: { datos: { name: 'datos' } },
        routes: [
          { from: 'datos', to: OPERATOR_SUBNET },
          { from: OPERATOR_SUBNET, to: 'datos' },
        ],
      }),
    )

    expect(topo.routes).toHaveLength(1)
    expect(topo.routes[0]!.bidirectional).toBe(true)
    expect(topo.routes[0]!.id).toContain('<->')
  })

  it('deduplica rutas repetidas y descarta las de una subred a sí misma', () => {
    // `net route add` no valida ni deduplica: el estado puede traer las dos cosas.
    const topo = buildTopology(
      net({
        subnets: { dmz: { name: 'dmz' } },
        routes: [
          { from: OPERATOR_SUBNET, to: 'dmz' },
          { from: OPERATOR_SUBNET, to: 'dmz' },
          { from: 'dmz', to: 'dmz' },
        ],
      }),
    )

    expect(topo.routes).toHaveLength(1)
  })

  it('la arista de ruta sale de routes y no de que la subred esté declarada', () => {
    const topo = buildTopology(
      net({ subnets: { sucursal: { name: 'sucursal' } }, routes: [] }),
    )

    expect(topo.routes).toEqual([])
    expect(topo.zones.map((z) => z.name).sort()).toEqual(['operator', 'sucursal'])
  })

  it('ubica las subredes por saltos desde el operador y las sin ruta al final', () => {
    // `advanced-07`: operator -> dmz -> core -> datacenter.
    const topo = buildTopology(
      net({
        subnets: {
          dmz: { name: 'dmz' },
          core: { name: 'core' },
          datacenter: { name: 'datacenter' },
          aislada: { name: 'aislada' },
        },
        routes: [
          { from: OPERATOR_SUBNET, to: 'dmz' },
          { from: 'dmz', to: 'core' },
          { from: 'core', to: 'datacenter' },
        ],
      }),
    )

    const rowOf = (name: string) => topo.zones.find((z) => z.name === name)!.row
    expect(rowOf('operator')).toBe(0)
    expect(rowOf('dmz')).toBe(1)
    expect(rowOf('core')).toBe(2)
    expect(rowOf('datacenter')).toBe(3)
    expect(rowOf('aislada')).toBe(4)
    expect(topo.zones.find((z) => z.name === 'aislada')!.hop).toBeUndefined()
  })
})

describe('buildTopology — alcanzabilidad tomada del motor', () => {
  it('un host sin subred es local y no necesita ruta', () => {
    const topo = buildTopology(
      net({ hosts: { web: host('web') }, firewall: { '80': 'allow' } }),
    )

    const web = hostById(topo, 'web')
    expect(web.zoneId).toBe('zone/operator')
    expect(web.reach).toBe('local')
    expect(web.reachable).toBe(true)
  })

  it('distingue ruta directa de camino indirecto, como ping y traceroute', () => {
    // El motor exige ruta *directa* para ping, pero traceroute recorre el grafo:
    // el diagrama tiene que decir las dos cosas y no elegir una.
    const state = net({
      hosts: { db: host('db', { subnet: 'datacenter', port: 5432, protocol: 'TCP' }) },
      firewall: { '5432': 'allow' },
      subnets: { dmz: { name: 'dmz' }, datacenter: { name: 'datacenter' } },
      routes: [
        { from: OPERATOR_SUBNET, to: 'dmz' },
        { from: 'dmz', to: 'datacenter' },
      ],
    })
    const db = hostById(buildTopology(state), 'db')

    expect(db.reach).toBe('indirect')
    expect(db.path).toEqual(['operator', 'dmz', 'datacenter'])
    expect(db.reachable).toBe(false)
    expect(db.reachable).toBe(isHostReachable(state, state.hosts['db']!))
  })

  it('resalta el camino con los ids de las aristas de ruta que lo forman', () => {
    const topo = buildTopology(
      net({
        hosts: { db: host('db', { subnet: 'datacenter' }) },
        subnets: { dmz: { name: 'dmz' }, datacenter: { name: 'datacenter' } },
        routes: [
          { from: OPERATOR_SUBNET, to: 'dmz' },
          { from: 'dmz', to: 'datacenter' },
        ],
      }),
    )

    const ids = new Set(topo.routes.map((r) => r.id))
    const path = hostById(topo, 'db').pathEdgeIds
    expect(path).toHaveLength(2)
    expect(path.every((id) => ids.has(id))).toBe(true)
  })

  it('el veredicto de alcance nunca contradice al motor', () => {
    const state = net({
      hosts: {
        abierto: host('abierto', { port: 443, protocol: 'HTTPS' }),
        cerrado: host('cerrado', { port: 22, protocol: 'TCP' }),
        lejano: host('lejano', { subnet: 'campo', port: 161, protocol: 'UDP' }),
      },
      firewall: { '443': 'allow' },
      subnets: { campo: { name: 'campo' } },
      routes: [{ from: OPERATOR_SUBNET, to: 'campo' }],
      scopedFirewall: [{ port: 161, fromSubnet: OPERATOR_SUBNET, action: 'allow' }],
    })

    for (const view of buildTopology(state).hosts) {
      expect(view.reachable).toBe(isHostReachable(state, state.hosts[view.key]!))
    }
  })

  it('marca el default-deny como el motivo de que el host no responda', () => {
    const topo = buildTopology(net({ hosts: { web: host('web') } }))

    expect(hostById(topo, 'web').firewall).toMatchObject({ action: 'deny', source: 'default' })
    expect(hostById(topo, 'web').detail).toContain('default-deny')
  })

  it('atribuye el veredicto a la regla de alcance cuando ésa es la que manda', () => {
    // `advanced-01`: el puerto está abierto en el firewall plano y sigue cerrado.
    const topo = buildTopology(
      net({
        hosts: { reportes: host('reportes', { port: 8443, protocol: 'HTTPS' }) },
        firewall: { '8443': 'allow' },
        scopedFirewall: [{ port: 8443, fromSubnet: OPERATOR_SUBNET, action: 'deny' }],
      }),
    )

    const reportes = hostById(topo, 'reportes')
    expect(reportes.firewall).toMatchObject({ action: 'deny', source: 'scoped' })
    expect(reportes.reachable).toBe(false)
  })
})

describe('buildTopology — subredes y contenedores', () => {
  it('mete a los hosts sin subred en el contenedor del operador', () => {
    const topo = buildTopology(net({ hosts: { web: host('web'), api: host('api') } }))

    const operator = topo.zones.find((z) => z.kind === 'operator')!
    expect(operator.hostIds.sort()).toEqual(['host/api', 'host/web'])
  })

  it('marca roto al host cuya subred no está declarada', () => {
    const topo = buildTopology(
      net({ hosts: { fantasma: host('fantasma', { subnet: 'inventada' }) }, subnets: {} }),
    )

    const zone = topo.zones.find((z) => z.name === 'inventada')!
    expect(zone.kind).toBe('undeclared')
    expect(zone.declared).toBe(false)
    expect(hostById(topo, 'fantasma').broken).toBe(true)
  })

  it('trata una subred declarada como el operador cuando el host la nombra así', () => {
    const topo = buildTopology(
      net({ hosts: { local: host('local', { subnet: OPERATOR_SUBNET }) } }),
    )

    expect(hostById(topo, 'local').reach).toBe('local')
    expect(hostById(topo, 'local').zoneId).toBe('zone/operator')
  })

  it('mantiene visibles las subredes de tránsito sin hosts', () => {
    const topo = buildTopology(
      net({
        subnets: { dmz: { name: 'dmz' } },
        routes: [{ from: OPERATOR_SUBNET, to: 'dmz' }],
      }),
    )

    const dmz = topo.zones.find((z) => z.name === 'dmz')!
    expect(dmz.hostIds).toEqual([])
    expect(dmz.h).toBeGreaterThan(0)
  })
})

describe('buildTopology — determinismo y estado basura', () => {
  it('ordena los hosts por nombre dentro de un contenedor', () => {
    const topo = buildTopology(
      net({ hosts: { zeta: host('zeta'), alfa: host('alfa'), mike: host('mike') } }),
    )

    expect(topo.zones[0]!.hostIds).toEqual(['host/alfa', 'host/mike', 'host/zeta'])
    expect(topo.hosts.map((h) => h.key)).toEqual(['alfa', 'mike', 'zeta'])
  })

  it('devuelve exactamente lo mismo en dos corridas seguidas', () => {
    const state = net({
      hosts: {
        portal: host('portal', { cname: 'portal-srv' }),
        'portal-srv': host('portal-srv', { subnet: 'secure' }),
      },
      subnets: { secure: { name: 'secure' } },
      routes: [{ from: OPERATOR_SUBNET, to: 'secure' }],
    })

    expect(JSON.stringify(buildTopology(state))).toBe(JSON.stringify(buildTopology(state)))
  })

  it('no explota con estado indefinido', () => {
    const topo = buildTopology(undefined)

    expect(topo.zones).toEqual([])
    expect(topo.hosts).toEqual([])
    expect(topo.viewBox).toMatch(/^0 0 \d+ \d+$/)
  })

  it('no explota si el estado resuelve a un miembro de Object.prototype', () => {
    const basura = ({} as Record<string, unknown>)['constructor'] as never

    expect(() => buildTopology(basura)).not.toThrow()
    expect(buildTopology(basura).hosts).toEqual([])
  })

  it('no explota con campos del tipo equivocado', () => {
    const basura = {
      hosts: { web: host('web') },
      firewall: 'no soy un objeto',
      subnets: 42,
      routes: 'tampoco soy un array',
      scopedFirewall: null,
    } as unknown as NetState

    const topo = buildTopology(basura)
    expect(topo.hosts).toHaveLength(1)
    expect(topo.routes).toEqual([])
  })

  it('descarta entradas de host a medio escribir en lugar de dibujarlas', () => {
    const topo = buildTopology(
      net({
        hosts: {
          web: host('web'),
          roto: { name: 'roto' } as unknown as HostState,
        },
      }),
    )

    expect(topo.hosts.map((h) => h.key)).toEqual(['web'])
  })

  it('sobrevive a un host llamado como una propiedad de Object.prototype', () => {
    const topo = buildTopology(
      net({
        hosts: {
          constructor: host('constructor', { cname: 'toString' }),
          toString: host('toString', { ip: '10.0.0.2' }),
        },
      }),
    )

    expect(topo.hosts.map((h) => h.key).sort()).toEqual(['constructor', 'toString'])
    expect(topo.aliases.map((a) => a.to)).toEqual(['host/toString'])
  })

  it('las aristas llevan coordenadas resueltas de caja a caja', () => {
    const topo = buildTopology(
      net({
        hosts: { db: host('db', { subnet: 'datos' }) },
        subnets: { datos: { name: 'datos' } },
        routes: [{ from: OPERATOR_SUBNET, to: 'datos' }],
      }),
    )

    const edge = topo.routes[0]!
    const from = topo.zones.find((z) => z.id === edge.from)!
    const to = topo.zones.find((z) => z.id === edge.to)!

    expect(edge.y1).toBe(from.y + from.h)
    expect(edge.y2).toBe(to.y)
    expect(edge.x1).toBeGreaterThan(from.x)
    expect(edge.x1).toBeLessThan(from.x + from.w)
  })

  it('los hosts caen dentro de la caja de su subred', () => {
    const topo = buildTopology(
      net({
        hosts: { a: host('a', { subnet: 'datos' }), b: host('b', { subnet: 'datos' }) },
        subnets: { datos: { name: 'datos' } },
      }),
    )

    const zone = topo.zones.find((z) => z.name === 'datos')!
    for (const h of topo.hosts) {
      expect(h.x).toBeGreaterThanOrEqual(zone.x)
      expect(h.x + h.w).toBeLessThanOrEqual(zone.x + zone.w)
      expect(h.y).toBeGreaterThanOrEqual(zone.y)
      expect(h.y + h.h).toBeLessThanOrEqual(zone.y + zone.h)
    }
  })
})
