import { describe, it, expect } from 'vitest'
import { buildTopology, selectorMatches, ROW } from './topology'
import type { NamespaceState, PodStatus } from '../engine/resources'

function emptyNs(): NamespaceState {
  return {
    pods: {}, deployments: {}, replicasets: {}, services: {},
    configmaps: {}, secrets: {}, ingresses: {}, jobs: {}, cronjobs: {},
    daemonsets: {}, statefulsets: {}, hpas: {}, roles: {},
    rolebindings: {}, networkpolicies: {},
  }
}

function pod(name: string, labels: Record<string, string>, status: PodStatus = 'Running') {
  return {
    name, namespace: 'default', image: 'nginx', status,
    labels, restarts: 0, ready: status === 'Running', createdAt: 0,
  }
}

function deployment(name: string, selector: Record<string, string>, replicas = 1) {
  return {
    name, namespace: 'default', image: 'nginx', replicas, selector,
    labels: selector, strategy: 'RollingUpdate' as const, createdAt: 0,
  }
}

function service(name: string, selector: Record<string, string>) {
  return {
    name, namespace: 'default', type: 'ClusterIP' as const,
    port: 80, targetPort: 80, selector, labels: {}, createdAt: 0,
  }
}

describe('selectorMatches', () => {
  it('matches when every selector key/value is present in labels', () => {
    expect(selectorMatches({ app: 'web' }, { app: 'web', tier: 'front' })).toBe(true)
  })

  it('does not match when a value differs', () => {
    expect(selectorMatches({ app: 'web' }, { app: 'api' })).toBe(false)
  })

  it('does not match when a key is missing', () => {
    expect(selectorMatches({ app: 'web', tier: 'front' }, { app: 'web' })).toBe(false)
  })

  it('treats an empty selector as matching nothing', () => {
    // En k8s un selector vacío es un caso especial; para enseñar, "no matchea nada"
    // es la señal honesta — evita la sorpresa de "matchea todo".
    expect(selectorMatches({}, { app: 'web' })).toBe(false)
  })
})

describe('buildTopology — enlace deployment→pod', () => {
  it('conecta por label selector, no por prefijo de nombre', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 1)
    // Nombre sin ninguna relación con el deployment, pero labels que sí matchean.
    ns.pods['un-nombre-cualquiera'] = pod('un-nombre-cualquiera', { app: 'web' })

    const topo = buildTopology(ns)
    const edge = topo.edges.find((e) => e.from === 'deployment/web')

    expect(edge).toBeDefined()
    expect(edge!.to).toBe('pod/un-nombre-cualquiera')
    expect(edge!.relation).toBe('owns')
  })

  it('NO conecta un pod cuyo nombre tiene el prefijo pero cuyas labels no matchean', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 1)
    // Este es el bug que tenía la vista sketch: el prefijo `web-` hacía dibujar
    // la flecha aunque el selector no matcheara.
    ns.pods['web-abc123'] = pod('web-abc123', { app: 'TYPO' })

    const topo = buildTopology(ns)

    expect(topo.edges.filter((e) => e.from === 'deployment/web')).toHaveLength(0)
  })

  it('marca el deployment como roto cuando matchea menos pods que replicas', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 3)
    ns.pods['web-1'] = pod('web-1', { app: 'web' })

    const topo = buildTopology(ns)
    const node = topo.nodes.find((n) => n.id === 'deployment/web')!

    expect(node.detail).toBe('1/3')
    expect(node.broken).toBe(true)
  })

  it('no marca roto un deployment con todas sus replicas presentes y Running', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 2)
    ns.pods['web-1'] = pod('web-1', { app: 'web' })
    ns.pods['web-2'] = pod('web-2', { app: 'web' })

    const topo = buildTopology(ns)
    const node = topo.nodes.find((n) => n.id === 'deployment/web')!

    expect(node.detail).toBe('2/2')
    expect(node.broken).toBe(false)
  })
})

describe('buildTopology — enlace service→pod (endpoints)', () => {
  it('conecta el service a cada pod que matchea su selector', () => {
    const ns = emptyNs()
    ns.services['web'] = service('web', { app: 'web' })
    ns.pods['a'] = pod('a', { app: 'web' })
    ns.pods['b'] = pod('b', { app: 'web' })
    ns.pods['c'] = pod('c', { app: 'otro' })

    const topo = buildTopology(ns)
    const edges = topo.edges.filter((e) => e.from === 'service/web')

    expect(edges.map((e) => e.to).sort()).toEqual(['pod/a', 'pod/b'])
    expect(edges.every((e) => e.relation === 'selects')).toBe(true)
  })

  it('marca el service como roto y sin endpoints cuando el selector no matchea ningún pod', () => {
    const ns = emptyNs()
    ns.services['web'] = service('web', { app: 'typo' })
    ns.pods['a'] = pod('a', { app: 'web' })

    const topo = buildTopology(ns)
    const node = topo.nodes.find((n) => n.id === 'service/web')!

    expect(node.broken).toBe(true)
    expect(node.detail).toContain('sin endpoints')
    expect(topo.edges.filter((e) => e.from === 'service/web')).toHaveLength(0)
  })

  it('nunca apunta a un deployment: los endpoints de un service son pods', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 1)
    ns.services['web'] = service('web', { app: 'web' })
    ns.pods['web-1'] = pod('web-1', { app: 'web' })

    const topo = buildTopology(ns)
    const targets = topo.edges.filter((e) => e.from === 'service/web').map((e) => e.to)

    expect(targets).toEqual(['pod/web-1'])
    expect(targets).not.toContain('deployment/web')
  })
})

describe('buildTopology — enlace ingress→service', () => {
  it('conecta el ingress al service nombrado en sus reglas', () => {
    const ns = emptyNs()
    ns.services['web'] = service('web', { app: 'web' })
    ns.pods['a'] = pod('a', { app: 'web' })
    ns.ingresses['front'] = {
      name: 'front', namespace: 'default', createdAt: 0,
      rules: [{ host: 'web.local', paths: [{ path: '/', serviceName: 'web', servicePort: 80 }] }],
    }

    const topo = buildTopology(ns)
    const edge = topo.edges.find((e) => e.from === 'ingress/front')!

    expect(edge.to).toBe('service/web')
    expect(edge.relation).toBe('routes')
    expect(edge.broken).toBe(false)
  })

  it('marca roto el ingress que apunta a un service inexistente', () => {
    const ns = emptyNs()
    ns.ingresses['front'] = {
      name: 'front', namespace: 'default', createdAt: 0,
      rules: [{ host: 'web.local', paths: [{ path: '/', serviceName: 'fantasma', servicePort: 80 }] }],
    }

    const topo = buildTopology(ns)
    const node = topo.nodes.find((n) => n.id === 'ingress/front')!

    expect(node.broken).toBe(true)
    expect(topo.edges.filter((e) => e.from === 'ingress/front')).toHaveLength(0)
  })
})

describe('buildTopology — HPA', () => {
  it('conecta el HPA a su target con relacion scales', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 1)
    ns.pods['web-1'] = pod('web-1', { app: 'web' })
    ns.hpas['web'] = {
      name: 'web', namespace: 'default', targetName: 'web',
      minReplicas: 1, maxReplicas: 5, targetCPUPercent: 80, createdAt: 0,
    }

    const topo = buildTopology(ns)
    const edge = topo.edges.find((e) => e.from === 'hpa/web')!

    expect(edge.to).toBe('deployment/web')
    expect(edge.relation).toBe('scales')
  })

  it('marca roto el HPA cuyo target no existe', () => {
    const ns = emptyNs()
    ns.hpas['web'] = {
      name: 'web', namespace: 'default', targetName: 'fantasma',
      minReplicas: 1, maxReplicas: 5, targetCPUPercent: 80, createdAt: 0,
    }

    const topo = buildTopology(ns)

    expect(topo.nodes.find((n) => n.id === 'hpa/web')!.broken).toBe(true)
  })
})

describe('buildTopology — recursos que la vista sketch no dibujaba', () => {
  it('incluye jobs, cronjobs, daemonsets, statefulsets y networkpolicies', () => {
    const ns = emptyNs()
    ns.jobs['migrar'] = {
      name: 'migrar', namespace: 'default', image: 'busybox',
      status: 'Complete', completions: 1, labels: {}, createdAt: 0,
    }
    ns.cronjobs['backup'] = {
      name: 'backup', namespace: 'default', image: 'busybox',
      schedule: '0 3 * * *', labels: {}, createdAt: 0,
    }
    ns.daemonsets['agente'] = {
      name: 'agente', namespace: 'default', image: 'fluentd',
      selector: { app: 'agente' }, labels: {}, createdAt: 0,
    }
    ns.statefulsets['db'] = {
      name: 'db', namespace: 'default', image: 'postgres', replicas: 1,
      selector: { app: 'db' }, labels: {}, serviceName: 'db', createdAt: 0,
    }
    ns.networkpolicies['deny'] = {
      name: 'deny', namespace: 'default', podSelector: { app: 'web' },
      policyTypes: ['Ingress'], createdAt: 0,
    }

    const kinds = buildTopology(ns).nodes.map((n) => n.kind)

    expect(kinds).toContain('job')
    expect(kinds).toContain('cronjob')
    expect(kinds).toContain('daemonset')
    expect(kinds).toContain('statefulset')
    expect(kinds).toContain('networkpolicy')
  })

  it('el cronjob muestra su schedule y el job su estado', () => {
    const ns = emptyNs()
    ns.cronjobs['backup'] = {
      name: 'backup', namespace: 'default', image: 'busybox',
      schedule: '0 3 * * *', labels: {}, createdAt: 0,
    }
    ns.jobs['migrar'] = {
      name: 'migrar', namespace: 'default', image: 'busybox',
      status: 'Failed', completions: 1, labels: {}, createdAt: 0,
    }

    const topo = buildTopology(ns)

    expect(topo.nodes.find((n) => n.id === 'cronjob/backup')!.detail).toBe('0 3 * * *')
    expect(topo.nodes.find((n) => n.id === 'job/migrar')!.broken).toBe(true)
  })
})

describe('buildTopology — layout', () => {
  it('ubica cada kind en su fila: hpa, controllers, pods, services, ingress', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 1)
    ns.pods['web-1'] = pod('web-1', { app: 'web' })
    ns.services['web'] = service('web', { app: 'web' })
    ns.ingresses['front'] = {
      name: 'front', namespace: 'default', createdAt: 0,
      rules: [{ host: 'web.local', paths: [{ path: '/', serviceName: 'web', servicePort: 80 }] }],
    }
    ns.hpas['web'] = {
      name: 'web', namespace: 'default', targetName: 'web',
      minReplicas: 1, maxReplicas: 5, targetCPUPercent: 80, createdAt: 0,
    }

    const byId = new Map(buildTopology(ns).nodes.map((n) => [n.id, n]))

    expect(byId.get('hpa/web')!.row).toBe(ROW.hpa)
    expect(byId.get('deployment/web')!.row).toBe(ROW.controller)
    expect(byId.get('pod/web-1')!.row).toBe(ROW.pod)
    expect(byId.get('service/web')!.row).toBe(ROW.service)
    expect(byId.get('ingress/front')!.row).toBe(ROW.ingress)
  })

  it('ordena determinísticamente por nombre dentro de una fila', () => {
    const ns = emptyNs()
    ns.pods['zeta'] = pod('zeta', { app: 'x' })
    ns.pods['alfa'] = pod('alfa', { app: 'x' })
    ns.pods['mike'] = pod('mike', { app: 'x' })

    const cols = buildTopology(ns)
      .nodes.filter((n) => n.kind === 'pod')
      .map((n) => [n.name, n.col] as const)

    expect(cols).toEqual([['alfa', 0], ['mike', 1], ['zeta', 2]])
  })

  it('no deja huecos: una fila vacía no ocupa espacio vertical', () => {
    const ns = emptyNs()
    ns.pods['solo'] = pod('solo', { app: 'x' })

    const topo = buildTopology(ns)

    // Con una sola fila poblada, el alto debe ser el de una fila, no el de seis.
    expect(topo.nodes[0]!.y).toBeLessThan(topo.height)
    expect(topo.height).toBeLessThan(200)
  })

  it('devuelve una topología vacía sin explotar para un namespace inexistente', () => {
    const topo = buildTopology(undefined)

    expect(topo.nodes).toEqual([])
    expect(topo.edges).toEqual([])
    expect(topo.viewBox).toMatch(/^0 0 \d+ \d+$/)
  })

  it('las aristas llevan coordenadas resueltas de nodo a nodo', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 1)
    ns.pods['web-1'] = pod('web-1', { app: 'web' })

    const topo = buildTopology(ns)
    const edge = topo.edges[0]!
    const from = topo.nodes.find((n) => n.id === edge.from)!
    const to = topo.nodes.find((n) => n.id === edge.to)!

    expect(edge.y1).toBe(from.y + from.h)
    expect(edge.y2).toBe(to.y)
    expect(edge.x1).toBe(from.x + from.w / 2)
    expect(edge.x2).toBe(to.x + to.w / 2)
  })
})

describe('buildTopology — semántica de arista rota', () => {
  it('no marca rota la arista de un deployment incompleto hacia un pod sano', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 3)
    ns.pods['web-1'] = pod('web-1', { app: 'web' })

    const topo = buildTopology(ns)

    // El deployment está roto (1/3), pero la relación con el pod que sí tiene
    // funciona: pintar esa arista de rojo sería ruido, no información.
    expect(topo.nodes.find((n) => n.id === 'deployment/web')!.broken).toBe(true)
    expect(topo.edges[0]!.broken).toBe(false)
  })

  it('marca rota la arista que apunta a un pod caído', () => {
    const ns = emptyNs()
    ns.deployments['web'] = deployment('web', { app: 'web' }, 1)
    ns.pods['web-1'] = pod('web-1', { app: 'web' }, 'CrashLoopBackOff')

    const topo = buildTopology(ns)

    expect(topo.edges[0]!.broken).toBe(true)
  })

  it('distingue "cubre" (NetworkPolicy) de "rutea" (Service)', () => {
    const ns = emptyNs()
    ns.pods['a'] = pod('a', { app: 'web' })
    ns.services['web'] = service('web', { app: 'web' })
    ns.networkpolicies['deny'] = {
      name: 'deny', namespace: 'default', podSelector: { app: 'web' },
      policyTypes: ['Ingress'], createdAt: 0,
    }

    const topo = buildTopology(ns)

    expect(topo.edges.find((e) => e.from === 'networkpolicy/deny')!.relation).toBe('covers')
    expect(topo.edges.find((e) => e.from === 'service/web')!.relation).toBe('selects')
  })

  it('no explota si el namespace resuelve a un miembro de Object.prototype', () => {
    // `namespaces['constructor']` devuelve una función, que es truthy.
    const basura = ({} as Record<string, unknown>)['constructor'] as never

    expect(() => buildTopology(basura)).not.toThrow()
    expect(buildTopology(basura).nodes).toEqual([])
  })
})
