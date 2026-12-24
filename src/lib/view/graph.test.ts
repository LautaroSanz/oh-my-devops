import { describe, it, expect } from 'vitest'
import { buildGraph, ROW } from './graph'
import type { ContainerState, DockerState } from '../engine/resources'

function emptyState(): DockerState {
  return { images: {}, containers: {}, volumes: {}, networks: {}, time: 0 }
}

function container(name: string, overrides: Partial<ContainerState> = {}): ContainerState {
  return {
    name,
    image: 'nginx:latest',
    status: 'running',
    logs: [],
    networks: [],
    env: {},
    ports: [],
    mounts: [],
    createdAt: 0,
    ...overrides,
  }
}

function withImage(state: DockerState, key: string): DockerState {
  const [name, tag] = key.split(':')
  state.images[key] = { name: name!, tag: tag ?? 'latest', id: 'a1b2c3d4e5f6a1b2' }
  return state
}

const edgesFrom = (state: DockerState, id: string) =>
  buildGraph(state).edges.filter((e) => e.from === id)

const node = (state: DockerState, id: string) =>
  buildGraph(state).nodes.find((n) => n.id === id)

describe('buildGraph — imagen → contenedor', () => {
  it('enlaza por container.image, no por parecido de nombre', () => {
    const state = withImage(emptyState(), 'postgres:16')
    // Nombre del contenedor sin ninguna relación con el de la imagen.
    state.containers['cualquier-cosa'] = container('cualquier-cosa', { image: 'postgres:16' })

    const edges = edgesFrom(state, 'image/postgres:16')

    expect(edges).toHaveLength(1)
    expect(edges[0]!.to).toBe('container/cualquier-cosa')
    expect(edges[0]!.relation).toBe('from')
  })

  it('NO enlaza un contenedor cuyo nombre coincide con la imagen pero que corre otra', () => {
    const state = withImage(withImage(emptyState(), 'nginx:latest'), 'postgres:16')
    // El contenedor se llama "postgres" pero salió de nginx. Un enlace por
    // nombre dibujaría la flecha equivocada y enseñaría un modelo mental falso.
    state.containers['postgres'] = container('postgres', { image: 'nginx:latest' })

    expect(edgesFrom(state, 'image/postgres:16')).toHaveLength(0)
    expect(edgesFrom(state, 'image/nginx:latest').map((e) => e.to)).toEqual(['container/postgres'])
  })

  it('marca roto el contenedor cuya imagen no está local y no dibuja arista', () => {
    const state = emptyState()
    state.containers['cache'] = container('cache', { image: 'redis:latest' })

    const graph = buildGraph(state)

    expect(graph.nodes.find((n) => n.id === 'container/cache')!.broken).toBe(true)
    expect(graph.nodes.find((n) => n.id === 'container/cache')!.detail).toContain('falta imagen redis:latest')
    expect(graph.edges).toHaveLength(0)
  })

  it('marca la imagen sin contenedores como "sin uso" pero no como rota', () => {
    const state = withImage(emptyState(), 'nginx:latest')

    const img = node(state, 'image/nginx:latest')!

    expect(img.detail).toContain('sin uso')
    expect(img.broken).toBe(false)
  })
})

describe('buildGraph — contenedor → red', () => {
  it('enlaza por container.networks y cuenta los miembros de la red', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.networks['red-datos'] = { name: 'red-datos' }
    state.containers['web'] = container('web', { networks: ['red-datos'] })
    state.containers['db'] = container('db', { networks: ['red-datos'] })

    const graph = buildGraph(state)
    const toRed = graph.edges.filter((e) => e.to === 'network/red-datos')

    expect(toRed.map((e) => e.from).sort()).toEqual(['container/db', 'container/web'])
    expect(toRed.every((e) => e.relation === 'attached')).toBe(true)
    expect(graph.nodes.find((n) => n.id === 'network/red-datos')!.detail).toBe('2 contenedores')
  })

  it('dos contenedores sin red compartida quedan marcados como aislados', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.networks['a'] = { name: 'a' }
    state.networks['b'] = { name: 'b' }
    state.containers['web'] = container('web', { networks: ['a'] })
    state.containers['db'] = container('db', { networks: ['b'] })

    const graph = buildGraph(state)

    // Están en una red cada uno, pero no en la misma: no se conocen.
    expect(graph.nodes.find((n) => n.id === 'container/web')!.isolated).toBe(true)
    expect(graph.nodes.find((n) => n.id === 'container/db')!.isolated).toBe(true)
  })

  it('deja de marcar aislados cuando comparten una red', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.networks['a'] = { name: 'a' }
    state.containers['web'] = container('web', { networks: ['a'] })
    state.containers['db'] = container('db', { networks: ['a'] })

    const graph = buildGraph(state)

    expect(graph.nodes.filter((n) => n.isolated)).toHaveLength(0)
  })

  it('no marca aislado a un contenedor solo: no hay nadie con quien hablar', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['web'] = container('web')

    expect(node(state, 'container/web')!.isolated).toBe(false)
  })

  it('estar en una red inexistente no conecta con nadie y marca el contenedor roto', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.networks['real'] = { name: 'real' }
    state.containers['web'] = container('web', { networks: ['fantasma'] })
    state.containers['db'] = container('db', { networks: ['fantasma'] })

    const graph = buildGraph(state)
    const web = graph.nodes.find((n) => n.id === 'container/web')!

    expect(web.broken).toBe(true)
    expect(web.detail).toContain("red 'fantasma' no existe")
    expect(graph.edges.filter((e) => e.relation === 'attached')).toHaveLength(0)
  })
})

describe('buildGraph — contenedor → volumen', () => {
  it('enlaza por mounts[].volume y lleva la ruta de montaje en la arista', () => {
    const state = withImage(emptyState(), 'postgres:16')
    state.volumes['db-data'] = { name: 'db-data' }
    state.containers['db'] = container('db', {
      image: 'postgres:16',
      mounts: [{ volume: 'db-data', path: '/var/lib/postgresql/data' }],
    })

    const edge = buildGraph(state).edges.find((e) => e.relation === 'mount')!

    expect(edge.from).toBe('container/db')
    expect(edge.to).toBe('volume/db-data')
    expect(edge.label).toBe('/var/lib/postgresql/data')
  })

  it('montar un volumen inexistente marca el contenedor roto y no dibuja arista', () => {
    const state = withImage(emptyState(), 'postgres:16')
    state.containers['db'] = container('db', {
      image: 'postgres:16',
      mounts: [{ volume: 'fantasma', path: '/data' }],
    })

    const graph = buildGraph(state)

    expect(graph.nodes.find((n) => n.id === 'container/db')!.broken).toBe(true)
    expect(graph.edges.filter((e) => e.relation === 'mount')).toHaveLength(0)
  })

  it('un volumen sin contenedor sobrevive en el grafo y lo dice', () => {
    const state = emptyState()
    state.volumes['db-data'] = { name: 'db-data' }

    const vol = node(state, 'volume/db-data')!

    expect(vol.detail).toBe('datos sin contenedor')
    expect(vol.broken).toBe(false)
  })
})

describe('buildGraph — puertos publicados', () => {
  it('crea un nodo del host por puerto y apunta hacia el contenedor', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['web'] = container('web', { ports: [{ host: 8080, container: 80 }] })

    const graph = buildGraph(state)
    const host = graph.nodes.find((n) => n.id === 'host/8080')!
    const edge = graph.edges.find((e) => e.relation === 'publish')!

    expect(host.name).toBe('host:8080')
    expect(host.detail).toBe('→ :80')
    expect(host.broken).toBe(false)
    // La dirección va del host al contenedor: el tráfico entra.
    expect(edge.from).toBe('host/8080')
    expect(edge.to).toBe('container/web')
  })

  it('marca colisión cuando dos contenedores publican el mismo puerto del host', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['web'] = container('web', { ports: [{ host: 8080, container: 80 }] })
    state.containers['otro'] = container('otro', { ports: [{ host: 8080, container: 3000 }] })

    const graph = buildGraph(state)
    const host = graph.nodes.find((n) => n.id === 'host/8080')!

    expect(host.broken).toBe(true)
    expect(host.detail).toBe('colisión: 2 contenedores')
    expect(graph.edges.filter((e) => e.relation === 'publish').every((e) => e.broken)).toBe(true)
  })

  it('dos puertos distintos del host no colisionan', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['web'] = container('web', { ports: [{ host: 8080, container: 80 }] })
    state.containers['api'] = container('api', { ports: [{ host: 3000, container: 3000 }] })

    expect(buildGraph(state).nodes.filter((n) => n.kind === 'host' && n.broken)).toHaveLength(0)
  })
})

describe('buildGraph — dependsOn de compose', () => {
  it('dibuja la dependencia sólo cuando los dos contenedores existen', () => {
    const state = withImage(withImage(emptyState(), 'postgres:16'), 'myapi:latest')
    state.containers['db'] = container('db', { image: 'postgres:16' })
    state.containers['api'] = container('api', { image: 'myapi:latest' })

    const edge = buildGraph(state, [
      { name: 'db', image: 'postgres:16' },
      { name: 'api', image: 'myapi:latest', dependsOn: ['db'] },
    ]).edges.find((e) => e.relation === 'depends')!

    expect(edge.from).toBe('container/api')
    expect(edge.to).toBe('container/db')
  })

  it('no dibuja la dependencia si el servicio del que depende no está levantado', () => {
    const state = withImage(emptyState(), 'myapi:latest')
    state.containers['api'] = container('api', { image: 'myapi:latest' })

    const edges = buildGraph(state, [
      { name: 'api', image: 'myapi:latest', dependsOn: ['db'] },
    ]).edges.filter((e) => e.relation === 'depends')

    expect(edges).toHaveLength(0)
  })
})

describe('buildGraph — estado del contenedor', () => {
  it('un contenedor corriendo muestra su uptime contra el reloj simulado', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.time = 120
    state.containers['web'] = container('web', { createdAt: 0 })

    const web = node(state, 'container/web')!

    expect(web.status).toBe('running')
    expect(web.detail).toBe('Up 2 minutes')
  })

  it('un contenedor exited muestra cuánto hace que murió, desde finishedAt', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.time = 300
    state.containers['web'] = container('web', { status: 'exited', createdAt: 0, finishedAt: 240 })

    const web = node(state, 'container/web')!

    expect(web.status).toBe('exited')
    expect(web.detail).toBe('salió hace About a minute')
  })

  it('las aristas de un contenedor muerto quedan tenues, no rojas', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['web'] = container('web', { status: 'exited', finishedAt: 0 })

    const edge = buildGraph(state).edges[0]!

    expect(edge.dim).toBe(true)
    expect(edge.broken).toBe(false)
  })
})

describe('buildGraph — layout', () => {
  it('ubica cada kind en su banda: entrada, contenedores, enganches', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.networks['red'] = { name: 'red' }
    state.volumes['vol'] = { name: 'vol' }
    state.containers['web'] = container('web', {
      networks: ['red'],
      mounts: [{ volume: 'vol', path: '/data' }],
      ports: [{ host: 8080, container: 80 }],
    })

    const byId = new Map(buildGraph(state).nodes.map((n) => [n.id, n]))

    expect(byId.get('host/8080')!.row).toBe(ROW.inbound)
    expect(byId.get('image/nginx:latest')!.row).toBe(ROW.inbound)
    expect(byId.get('container/web')!.row).toBe(ROW.container)
    expect(byId.get('network/red')!.row).toBe(ROW.attached)
    expect(byId.get('volume/vol')!.row).toBe(ROW.attached)
  })

  it('ordena determinísticamente por nombre dentro de una banda', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['zeta'] = container('zeta')
    state.containers['alfa'] = container('alfa')
    state.containers['mike'] = container('mike')

    const cols = buildGraph(state)
      .nodes.filter((n) => n.kind === 'container')
      .map((n) => [n.name, n.col] as const)

    expect(cols).toEqual([['alfa', 0], ['mike', 1], ['zeta', 2]])
  })

  it('produce el mismo grafo con el mismo estado, sin importar el orden de inserción', () => {
    const a = withImage(emptyState(), 'nginx:latest')
    a.containers['web'] = container('web')
    a.containers['db'] = container('db')

    const b = withImage(emptyState(), 'nginx:latest')
    b.containers['db'] = container('db')
    b.containers['web'] = container('web')

    expect(buildGraph(a)).toEqual(buildGraph(b))
  })

  it('no deja huecos: una banda vacía no ocupa espacio vertical', () => {
    const state = emptyState()
    state.volumes['solo'] = { name: 'solo' }

    const graph = buildGraph(state)

    expect(graph.nodes).toHaveLength(1)
    expect(graph.height).toBeLessThan(100)
  })

  it('las aristas llevan coordenadas resueltas de nodo a nodo', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['web'] = container('web')

    const graph = buildGraph(state)
    const edge = graph.edges[0]!
    const from = graph.nodes.find((n) => n.id === edge.from)!
    const to = graph.nodes.find((n) => n.id === edge.to)!

    expect(edge.x1).toBe(from.x + from.w / 2)
    expect(edge.y1).toBe(from.y + from.h)
    expect(edge.x2).toBe(to.x + to.w / 2)
    expect(edge.y2).toBe(to.y)
  })

  it('una arista dentro de la misma banda sale y entra por arriba', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['api'] = container('api')
    state.containers['db'] = container('db')

    const edge = buildGraph(state, [
      { name: 'db', image: 'nginx:latest' },
      { name: 'api', image: 'nginx:latest', dependsOn: ['db'] },
    ]).edges.find((e) => e.relation === 'depends')!

    expect(edge.y1).toBe(edge.y2)
  })
})

describe('buildGraph — estado vacío o basura', () => {
  it('devuelve un grafo vacío sin explotar para un estado inexistente', () => {
    const graph = buildGraph(undefined)

    expect(graph.nodes).toEqual([])
    expect(graph.edges).toEqual([])
    expect(graph.viewBox).toMatch(/^0 0 \d+ \d+$/)
  })

  it('no explota con un estado vacío', () => {
    const graph = buildGraph(emptyState())

    expect(graph.nodes).toEqual([])
    expect(graph.width).toBe(0)
  })

  it('no explota si el estado resuelve a un miembro de Object.prototype', () => {
    // `algo['constructor']` devuelve una función: truthy, y sin `.containers`.
    const basura = ({} as Record<string, unknown>)['constructor'] as never

    expect(() => buildGraph(basura)).not.toThrow()
    expect(buildGraph(basura).nodes).toEqual([])
  })

  it('tolera contenedores de nivel a los que les faltan los arrays del modelo', () => {
    // Varios niveles JSON traen contenedores sin networks/ports/mounts: el
    // JSON se valida de forma superficial, así que llegan `undefined`.
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['web'] = { name: 'web', image: 'nginx:latest', status: 'running', logs: [] } as never

    const graph = buildGraph(state)

    expect(() => buildGraph(state)).not.toThrow()
    expect(graph.nodes.find((n) => n.id === 'container/web')!.broken).toBe(false)
  })

  it('no explota con un contenedor llamado "constructor"', () => {
    const state = withImage(emptyState(), 'nginx:latest')
    state.containers['constructor'] = container('constructor')

    expect(buildGraph(state).nodes.map((n) => n.id)).toContain('container/constructor')
  })
})
