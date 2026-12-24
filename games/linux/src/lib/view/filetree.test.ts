import { describe, it, expect } from 'vitest'
import {
  buildFileTree,
  buildProcessList,
  buildEnvList,
  resolveLink,
  parentOf,
  LAYOUT,
  type TreeNode,
} from './filetree'
import type { FileSystemEntry, LinuxState } from '../engine/filesystem'
import { MAX_SYMLINK_DEPTH } from '../engine/simulator'

function dir(): FileSystemEntry {
  return { type: 'dir', permissions: 'rwxr-xr-x' }
}

function file(content = '', permissions = 'rw-r--r--'): FileSystemEntry {
  return { type: 'file', permissions, content }
}

function link(target: string): FileSystemEntry {
  return { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: target }
}

function state(
  filesystem: Record<string, FileSystemEntry>,
  extra: Partial<LinuxState> = {},
): LinuxState {
  return { filesystem, cwd: '/', processes: {}, env: {}, time: 0, ...extra }
}

function node(tree: ReturnType<typeof buildFileTree>, path: string): TreeNode {
  const found = tree.nodes.find((n) => n.id === path)
  if (!found) throw new Error(`no hay nodo para ${path}: ${tree.nodes.map((n) => n.id).join(', ')}`)
  return found
}

describe('parentOf', () => {
  it('corta por el último segmento', () => {
    expect(parentOf('/var/log/app.log')).toBe('/var/log')
    expect(parentOf('/var')).toBe('/')
  })

  it('la raíz es su propio padre', () => {
    expect(parentOf('/')).toBe('/')
  })
})

describe('buildFileTree — contención por segmento de path', () => {
  it('cuelga cada entrada de su directorio padre real', () => {
    const tree = buildFileTree(
      state({ '/': dir(), '/var': dir(), '/var/log': dir(), '/var/log/app.log': file('hola') }),
    )

    const contains = tree.edges.filter((e) => e.relation === 'contains')
    expect(contains.map((e) => `${e.from}->${e.to}`)).toEqual([
      '/->/var',
      '/var->/var/log',
      '/var/log->/var/log/app.log',
    ])
    expect(node(tree, '/var/log/app.log').depth).toBe(3)
  })

  it('NO usa el prefijo de texto: /var/logs no es hijo de /var/log', () => {
    // La heurística tentadora sería `path.startsWith(dir)`, que haría de
    // /var/logs un hijo de /var/log porque comparten prefijo. En un filesystem
    // real son hermanos, y el árbol tiene que mostrarlos así.
    const tree = buildFileTree(
      state({ '/': dir(), '/var': dir(), '/var/log': dir(), '/var/logs': dir() }),
    )

    const parents = tree.edges
      .filter((e) => e.relation === 'contains' && e.to === '/var/logs')
      .map((e) => e.from)

    expect(parents).toEqual(['/var'])
    expect(node(tree, '/var/logs').depth).toBe(node(tree, '/var/log').depth)
  })

  it('un hijo de un archivo es huérfano: un archivo no contiene nada', () => {
    const tree = buildFileTree(state({ '/': dir(), '/a': file('x'), '/a/b': file('y') }))
    const orphan = node(tree, '/a/b')

    expect(orphan.orphan).toBe(true)
    expect(orphan.broken).toBe(true)
    expect(orphan.detail).toContain('sin directorio padre')
    expect(tree.edges.some((e) => e.to === '/a/b')).toBe(false)
  })

  it('una entrada sin directorio padre queda huérfana en la raíz del layout', () => {
    const tree = buildFileTree(state({ '/': dir(), '/srv/apps/perdido.txt': file('x') }))
    const orphan = node(tree, '/srv/apps/perdido.txt')

    expect(orphan.orphan).toBe(true)
    expect(orphan.depth).toBe(0)
  })

  it('un huérfano arrastra a sus propios hijos, sin repetirlos', () => {
    const tree = buildFileTree(
      state({ '/': dir(), '/srv/apps': dir(), '/srv/apps/run.sh': file('x') }),
    )

    expect(tree.nodes.map((n) => n.id)).toEqual(['/', '/srv/apps', '/srv/apps/run.sh'])
    expect(node(tree, '/srv/apps').orphan).toBe(true)
    expect(node(tree, '/srv/apps/run.sh').orphan).toBe(false)
    expect(node(tree, '/srv/apps/run.sh').depth).toBe(1)
  })

  it('funciona sin raíz: todo queda huérfano y nada se pierde', () => {
    const tree = buildFileTree(state({ '/etc': dir(), '/etc/hosts': file('x') }))

    expect(tree.nodes).toHaveLength(2)
    expect(node(tree, '/etc').orphan).toBe(true)
  })
})

describe('buildFileTree — aristas de symlink desde el target real', () => {
  it('dibuja la arista al target buscado en el filesystem', () => {
    const tree = buildFileTree(
      state({
        '/': dir(),
        '/home': dir(),
        '/home/atajo': link('/var/log/checkout'),
        '/var': dir(),
        '/var/log': dir(),
        '/var/log/checkout': dir(),
      }),
    )

    const arcs = tree.edges.filter((e) => e.relation === 'symlink')
    expect(arcs).toHaveLength(1)
    expect(arcs[0].from).toBe('/home/atajo')
    expect(arcs[0].to).toBe('/var/log/checkout')
    expect(arcs[0].broken).toBe(false)
    expect(node(tree, '/home/atajo').linkState).toBe('ok')
    expect(node(tree, '/home/atajo').resolvedPath).toBe('/var/log/checkout')
  })

  it('NO enlaza por parecido de nombre cuando el target no existe', () => {
    // El nombre del link y el del archivo coinciden casi exactamente, pero el
    // target apunta a un path que no está en el filesystem: no hay arista.
    const tree = buildFileTree(
      state({
        '/': dir(),
        '/var': dir(),
        '/var/runbook.txt': file('el de verdad'),
        '/var/runbook': link('/var/runbok.txt'),
      }),
    )

    expect(tree.edges.filter((e) => e.relation === 'symlink')).toHaveLength(0)
    const broken = node(tree, '/var/runbook')
    expect(broken.linkState).toBe('dangling')
    expect(broken.broken).toBe(true)
    expect(broken.detail).toContain('target inexistente')
  })

  it('sigue una cadena de symlinks y la marca rota cuando el último eslabón no existe', () => {
    const tree = buildFileTree(
      state({ '/': dir(), '/a': link('/b'), '/b': link('/c') }),
    )

    // La arista /a->/b existe: /b está ahí. La lección es que existir no alcanza.
    const arcs = tree.edges.filter((e) => e.relation === 'symlink')
    expect(arcs.map((e) => `${e.from}->${e.to}`)).toEqual(['/a->/b'])
    expect(arcs[0].broken).toBe(true)
    expect(node(tree, '/a').linkState).toBe('chain-broken')
    expect(node(tree, '/b').linkState).toBe('dangling')
  })

  it('una cadena que llega a un archivo resuelve al archivo final, no al eslabón', () => {
    const tree = buildFileTree(
      state({ '/': dir(), '/a': link('/b'), '/b': link('/c.txt'), '/c.txt': file('fin') }),
    )

    expect(node(tree, '/a').linkState).toBe('ok')
    expect(node(tree, '/a').resolvedPath).toBe('/c.txt')
    expect(tree.edges.filter((e) => e.relation === 'symlink').map((e) => e.id)).toEqual([
      'symlink:/a->/b',
      'symlink:/b->/c.txt',
    ])
  })

  it('detecta un ciclo de symlinks y marca los dos extremos', () => {
    const tree = buildFileTree(state({ '/': dir(), '/a': link('/b'), '/b': link('/a') }))

    expect(node(tree, '/a').linkState).toBe('cycle')
    expect(node(tree, '/b').linkState).toBe('cycle')
    // Las dos aristas se dibujan — el ciclo se ve — pero en rojo.
    expect(tree.edges.filter((e) => e.relation === 'symlink' && e.broken)).toHaveLength(2)
  })

  it('detecta un symlink que apunta a sí mismo', () => {
    const tree = buildFileTree(state({ '/': dir(), '/a': link('/a') }))
    expect(node(tree, '/a').linkState).toBe('cycle')
  })

  it('un symlink sin target queda colgado y sin arista', () => {
    const tree = buildFileTree(
      state({ '/': dir(), '/a': { type: 'symlink', permissions: 'rwxrwxrwx' } }),
    )

    expect(node(tree, '/a').linkState).toBe('dangling')
    expect(tree.edges.filter((e) => e.relation === 'symlink')).toHaveLength(0)
  })

  it('un symlink puede apuntar a un directorio y el arco se dibuja igual', () => {
    const tree = buildFileTree(
      state({ '/': dir(), '/etc': dir(), '/alias': link('/etc') }),
    )
    expect(tree.edges.filter((e) => e.relation === 'symlink')).toHaveLength(1)
  })

  it('reparte los arcos en carriles distintos cuando se solapan verticalmente', () => {
    const tree = buildFileTree(
      state({
        '/': dir(),
        '/a': link('/z.txt'),
        '/b': link('/y.txt'),
        '/y.txt': file('y'),
        '/z.txt': file('z'),
      }),
    )

    const lanes = tree.edges
      .filter((e) => e.relation === 'symlink')
      .map((e) => e.gutterX)
    expect(new Set(lanes).size).toBe(2)
  })
})

describe('resolveLink — mismo tope de saltos que el simulador', () => {
  function chain(hops: number): Map<string, FileSystemEntry> {
    const fs = new Map<string, FileSystemEntry>()
    for (let i = 0; i < hops; i++) fs.set(`/l${i}`, link(`/l${i + 1}`))
    fs.set(`/l${hops}`, file('fin'))
    return fs
  }

  it(`resuelve una cadena de ${MAX_SYMLINK_DEPTH - 1} links`, () => {
    expect(resolveLink(chain(MAX_SYMLINK_DEPTH - 1), '/l0')).toEqual({
      state: 'ok',
      finalPath: `/l${MAX_SYMLINK_DEPTH - 1}`,
    })
  })

  it(`corta con demasiados saltos a partir de ${MAX_SYMLINK_DEPTH} links`, () => {
    expect(resolveLink(chain(MAX_SYMLINK_DEPTH), '/l0').state).toBe('too-deep')
  })
})

describe('buildFileTree — permisos como información de primera clase', () => {
  it('marca un archivo sin bit de lectura del dueño: cat va a rebotar', () => {
    const tree = buildFileTree(
      state({ '/': dir(), '/secreto.txt': file('clave=hunter2', '---r--r--') }),
    )
    const n = node(tree, '/secreto.txt')

    expect(n.denied).toBe(true)
    expect(n.permissions).toBe('---r--r--')
    expect(n.typeChar).toBe('-')
    expect(n.detail).toContain('sin lectura')
  })

  it('no marca denegado un archivo legible por el dueño', () => {
    const tree = buildFileTree(state({ '/': dir(), '/ok.txt': file('x', 'rw-r--r--') }))
    expect(node(tree, '/ok.txt').denied).toBe(false)
  })

  it('expone el bit de ejecución faltante de un script', () => {
    const tree = buildFileTree(
      state({
        '/': dir(),
        '/rollback.sh': file('rollback', 'rw-r--r--'),
        '/deploy.sh': file('deploy', 'rwxr-xr-x'),
      }),
    )

    expect(node(tree, '/rollback.sh').executable).toBe(false)
    expect(node(tree, '/deploy.sh').executable).toBe(true)
  })

  it('un directorio nunca se marca denegado: el simulador no chequea permisos en cd', () => {
    const tree = buildFileTree(state({ '/': dir(), '/cerrado': { type: 'dir', permissions: '---------' } }))
    expect(node(tree, '/cerrado').denied).toBe(false)
  })

  it('los caracteres de tipo calcan la primera columna de ls', () => {
    const tree = buildFileTree(
      state({ '/': dir(), '/d': dir(), '/f': file('x'), '/l': link('/f') }),
    )

    expect(node(tree, '/d').typeChar).toBe('d')
    expect(node(tree, '/f').typeChar).toBe('-')
    expect(node(tree, '/l').typeChar).toBe('l')
  })
})

describe('buildFileTree — cwd', () => {
  it('resalta el cwd y el camino de ancestros hasta la raíz', () => {
    const tree = buildFileTree(
      state(
        { '/': dir(), '/var': dir(), '/var/incidents': dir(), '/tmp': dir() },
        { cwd: '/var/incidents' },
      ),
    )

    expect(node(tree, '/var/incidents').isCwd).toBe(true)
    expect(node(tree, '/var/incidents').onCwdPath).toBe(false)
    expect(node(tree, '/var').onCwdPath).toBe(true)
    expect(node(tree, '/').onCwdPath).toBe(true)
    expect(node(tree, '/tmp').onCwdPath).toBe(false)
  })

  it('avisa cuando el cwd no existe en el filesystem', () => {
    const tree = buildFileTree(state({ '/': dir() }, { cwd: '/no-existe' }))
    expect(tree.cwdExists).toBe(false)
    expect(tree.cwd).toBe('/no-existe')
  })
})

describe('buildFileTree — orden determinístico y layout', () => {
  it('ordena los hermanos igual que ls (codepoint), sin agrupar por tipo', () => {
    const tree = buildFileTree(
      state({ '/': dir(), '/zeta': dir(), '/alfa.txt': file('a'), '/Beta': dir() })
    )

    expect(tree.nodes.map((n) => n.id)).toEqual(['/', '/Beta', '/alfa.txt', '/zeta'])
  })

  it('da el mismo resultado con las claves del estado insertadas en otro orden', () => {
    const a = buildFileTree(
      state({ '/': dir(), '/a': dir(), '/a/x': file('x'), '/b': link('/a/x') }),
    )
    const b = buildFileTree(
      state({ '/b': link('/a/x'), '/a/x': file('x'), '/a': dir(), '/': dir() }),
    )

    expect(b.nodes.map((n) => n.id)).toEqual(a.nodes.map((n) => n.id))
    expect(b.edges.map((e) => e.id)).toEqual(a.edges.map((e) => e.id))
  })

  it('las filas van sin huecos y con el paso vertical del layout', () => {
    const tree = buildFileTree(state({ '/': dir(), '/a': dir(), '/a/b': file('x') }))

    expect(tree.nodes.map((n) => n.row)).toEqual([0, 1, 2])
    expect(tree.nodes[1].y - tree.nodes[0].y).toBe(LAYOUT.ROW_PITCH)
    expect(tree.nodes[2].x - tree.nodes[1].x).toBe(LAYOUT.INDENT)
    expect(tree.height).toBeGreaterThan(0)
    expect(tree.viewBox).toBe(`0 0 ${tree.width} ${tree.height}`)
  })
})

describe('buildFileTree — estado vacío o basura', () => {
  it('devuelve un árbol vacío sin filesystem', () => {
    const tree = buildFileTree(state({}))
    expect(tree.nodes).toEqual([])
    expect(tree.edges).toEqual([])
    expect(tree.viewBox).toBe('0 0 0 0')
  })

  it('no explota con undefined', () => {
    expect(buildFileTree(undefined).nodes).toEqual([])
  })

  it('no explota con un estado sin las claves esperadas', () => {
    expect(buildFileTree({} as unknown as LinuxState).nodes).toEqual([])
    expect(buildFileTree({ filesystem: null } as unknown as LinuxState).nodes).toEqual([])
  })

  it('no confunde miembros heredados de Object.prototype con entradas', () => {
    // Un nivel mal formado con una clave como "constructor" indexaría a
    // Object.prototype si el módulo usara `filesystem[path]` directo.
    const tree = buildFileTree(
      state({ '/': dir(), '/constructor': file('x'), '/toString': link('/constructor') }),
    )

    expect(tree.nodes.map((n) => n.id).sort()).toEqual(['/', '/constructor', '/toString'])
    expect(node(tree, '/toString').linkState).toBe('ok')
  })

  it('tolera un cwd que no es string', () => {
    const tree = buildFileTree({ filesystem: { '/': dir() } } as unknown as LinuxState)
    expect(tree.cwd).toBe('/')
  })
})

describe('buildProcessList', () => {
  it('ordena por PID numérico y distingue vivos de muertos', () => {
    const rows = buildProcessList(
      state(
        { '/': dir() },
        {
          processes: {
            '7102': { name: 'stale-cache-sync', status: 'killed' },
            '412': { name: 'nginx', status: 'running' },
          },
        },
      ),
    )

    expect(rows.map((r) => r.pid)).toEqual(['412', '7102'])
    expect(rows[0].alive).toBe(true)
    expect(rows[1].alive).toBe(false)
  })

  it('devuelve vacío sin procesos y no explota con basura', () => {
    expect(buildProcessList(state({ '/': dir() }))).toEqual([])
    expect(buildProcessList(undefined)).toEqual([])
    expect(buildProcessList({ processes: null } as unknown as LinuxState)).toEqual([])
  })
})

describe('buildEnvList', () => {
  it('ordena por nombre', () => {
    const rows = buildEnvList(
      state({ '/': dir() }, { env: { PATH: '/usr/bin', CACHE_MODE: 'bypass' } }),
    )
    expect(rows).toEqual([
      { name: 'CACHE_MODE', value: 'bypass' },
      { name: 'PATH', value: '/usr/bin' },
    ])
  })

  it('devuelve vacío sin variables', () => {
    expect(buildEnvList(state({ '/': dir() }))).toEqual([])
    expect(buildEnvList(undefined)).toEqual([])
  })
})
