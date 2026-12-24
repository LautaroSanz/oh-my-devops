import { describe, it, expect } from 'vitest'
import { buildPortTable, type PortRow } from './firewall'
import type { NetState } from '../engine/network'
import { OPERATOR_SUBNET, isFirewallAllowed } from '../engine/simulator'

function net(partial: Partial<NetState> = {}): NetState {
  return { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [], ...partial }
}

function row(rows: PortRow[], key: string): PortRow {
  return rows.find((r) => r.key === key)!
}

describe('buildPortTable — precedencia', () => {
  it('la regla de alcance le gana a la plana, aunque la plana permita', () => {
    // `advanced-01`: el jugador abre el 8443 y el tráfico sigue bloqueado.
    const rows = buildPortTable(
      net({
        hosts: { reportes: { name: 'reportes', ip: '10.0.5.5', port: 8443, protocol: 'HTTPS' } },
        firewall: { '8443': 'allow' },
        scopedFirewall: [{ port: 8443, fromSubnet: OPERATOR_SUBNET, action: 'deny' }],
      }),
    )

    const r = row(rows, '8443/HTTPS')
    expect(r.action).toBe('deny')
    expect(r.source).toBe('scoped')
    expect(r.rules.find((x) => x.winner)!.kind).toBe('scoped')
    // La regla plana sigue listada: existe, aplica, y no manda.
    expect(r.rules.find((x) => x.kind === 'flat')).toMatchObject({ applies: true, winner: false })
  })

  it('entre dos reglas de alcance gana la más específica', () => {
    // `advanced-04` y `advanced-10`: deny general + allow para operator/HTTPS.
    const rows = buildPortTable(
      net({
        hosts: { bi: { name: 'bi', ip: '10.0.8.15', port: 8443, protocol: 'HTTPS' } },
        scopedFirewall: [
          { port: 8443, action: 'deny' },
          { port: 8443, fromSubnet: OPERATOR_SUBNET, protocol: 'HTTPS', action: 'allow' },
        ],
      }),
    )

    const r = row(rows, '8443/HTTPS')
    expect(r.action).toBe('allow')
    const winner = r.rules.find((x) => x.winner)!
    expect(winner.specificity).toBe(3)
    expect(r.rules.filter((x) => x.applies)).toHaveLength(3) // dos de alcance + default
  })

  it('una regla de alcance de otra subred no aplica', () => {
    const rows = buildPortTable(
      net({
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
        firewall: { '80': 'allow' },
        scopedFirewall: [{ port: 80, fromSubnet: 'otra', action: 'deny' }],
      }),
    )

    const r = row(rows, '80/HTTP')
    expect(r.rules.find((x) => x.kind === 'scoped')!.applies).toBe(false)
    expect(r.action).toBe('allow')
    expect(r.source).toBe('flat')
  })

  it('una regla de alcance de otro protocolo no aplica', () => {
    const rows = buildPortTable(
      net({
        hosts: { db: { name: 'db', ip: '10.0.0.10', port: 5432, protocol: 'TCP' } },
        scopedFirewall: [{ port: 5432, protocol: 'UDP', action: 'allow' }],
      }),
    )

    const r = row(rows, '5432/TCP')
    expect(r.rules.find((x) => x.kind === 'scoped')!.applies).toBe(false)
    expect(r.source).toBe('default')
    expect(r.action).toBe('deny')
  })

  it('compara protocolos sin distinguir mayúsculas, igual que el motor', () => {
    const rows = buildPortTable(
      net({
        hosts: { api: { name: 'api', ip: '10.0.0.6', port: 443, protocol: 'HTTPS' } },
        scopedFirewall: [{ port: 443, protocol: 'https', action: 'allow' }],
      }),
    )

    expect(row(rows, '443/HTTPS').action).toBe('allow')
  })

  it('ante un empate de especificidad gana la primera declarada', () => {
    const rows = buildPortTable(
      net({
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
        scopedFirewall: [
          { port: 80, fromSubnet: OPERATOR_SUBNET, action: 'allow' },
          { port: 80, fromSubnet: OPERATOR_SUBNET, action: 'deny' },
        ],
      }),
    )

    const r = row(rows, '80/HTTP')
    expect(r.action).toBe('allow')
    expect(r.rules.findIndex((x) => x.winner)).toBe(0)
  })
})

describe('buildPortTable — default-deny', () => {
  it('siempre lista el default-deny, incluso cuando no decide', () => {
    const rows = buildPortTable(
      net({
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
        firewall: { '80': 'allow' },
      }),
    )

    const r = row(rows, '80/HTTP')
    expect(r.rules.at(-1)).toMatchObject({ kind: 'default', action: 'deny', winner: false })
  })

  it('sin ninguna regla, el default-deny es el que decide', () => {
    const rows = buildPortTable(
      net({ hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } } }),
    )

    expect(row(rows, '80/HTTP')).toMatchObject({ action: 'deny', source: 'default' })
  })
})

describe('buildPortTable — cobertura de puertos', () => {
  it('muestra el puerto abierto que ningún host usa', () => {
    // `basics-03` y `challenges-02`: la regla vieja que hay que cerrar.
    const rows = buildPortTable(
      net({
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
        firewall: { '80': 'allow', '8080': 'allow' },
      }),
    )

    const huerfano = row(rows, '8080/*')
    expect(huerfano.hostKeys).toEqual([])
    expect(huerfano.action).toBe('allow')
    expect(huerfano.protocol).toBeUndefined()
  })

  it('agrupa los hosts que comparten puerto y protocolo', () => {
    const rows = buildPortTable(
      net({
        hosts: {
          web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' },
          otro: { name: 'otro', ip: '10.0.0.6', port: 80, protocol: 'HTTP' },
        },
      }),
    )

    expect(row(rows, '80/HTTP').hostKeys).toEqual(['otro', 'web'])
  })

  it('separa el mismo puerto con protocolos distintos', () => {
    const rows = buildPortTable(
      net({
        hosts: {
          a: { name: 'a', ip: '10.0.0.5', port: 53, protocol: 'TCP' },
          b: { name: 'b', ip: '10.0.0.6', port: 53, protocol: 'UDP' },
        },
        scopedFirewall: [{ port: 53, protocol: 'UDP', action: 'allow' }],
      }),
    )

    expect(row(rows, '53/TCP').action).toBe('deny')
    expect(row(rows, '53/UDP').action).toBe('allow')
  })

  it('marca ambiguo el puerto con reglas por protocolo y ningún host', () => {
    const rows = buildPortTable(
      net({ scopedFirewall: [{ port: 9000, protocol: 'HTTPS', action: 'allow' }] }),
    )

    const r = row(rows, '9000/*')
    expect(r.ambiguous).toBe(true)
    expect(r.rules.find((x) => x.kind === 'scoped')!.applies).toBe(false)
    expect(r.action).toBe('deny')
  })

  it('ordena por puerto y devuelve lo mismo en dos corridas', () => {
    const state = net({
      hosts: {
        db: { name: 'db', ip: '10.0.0.10', port: 5432, protocol: 'TCP' },
        web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' },
        api: { name: 'api', ip: '10.0.0.6', port: 443, protocol: 'HTTPS' },
      },
    })

    expect(buildPortTable(state).map((r) => r.port)).toEqual([80, 443, 5432])
    expect(JSON.stringify(buildPortTable(state))).toBe(JSON.stringify(buildPortTable(state)))
  })
})

describe('buildPortTable — no contradice al motor', () => {
  it('el veredicto de cada host coincide con isFirewallAllowed', () => {
    const state = net({
      hosts: {
        web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' },
        api: { name: 'api', ip: '10.0.0.6', port: 443, protocol: 'HTTPS' },
        db: { name: 'db', ip: '10.0.0.10', port: 5432, protocol: 'TCP' },
        bi: { name: 'bi', ip: '10.0.0.15', port: 8443, protocol: 'HTTPS' },
      },
      firewall: { '80': 'allow', '5432': 'deny', '8443': 'allow' },
      scopedFirewall: [
        { port: 443, fromSubnet: OPERATOR_SUBNET, protocol: 'HTTPS', action: 'allow' },
        { port: 8443, fromSubnet: OPERATOR_SUBNET, action: 'deny' },
      ],
    })

    const rows = buildPortTable(state)
    for (const [key, host] of Object.entries(state.hosts)) {
      const r = row(rows, `${host.port}/${host.protocol}`)
      expect(r.hostKeys).toContain(key)
      expect(r.action === 'allow').toBe(isFirewallAllowed(state, host))
    }
  })

  it('no explota con estado indefinido ni con campos del tipo equivocado', () => {
    expect(buildPortTable(undefined)).toEqual([])
    expect(
      buildPortTable({ hosts: 3, firewall: 'x', scopedFirewall: null } as unknown as NetState),
    ).toEqual([])
  })

  it('no explota si el estado resuelve a un miembro de Object.prototype', () => {
    const basura = ({} as Record<string, unknown>)['constructor'] as never
    expect(() => buildPortTable(basura)).not.toThrow()
  })
})
