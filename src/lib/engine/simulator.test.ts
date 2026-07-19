import { describe, it, expect, beforeEach } from 'vitest'
import { createDockerState, applyCommand, formatUptime } from './simulator'
import { parseCommand } from './parser'
import type { DockerState } from './resources'

function withImage(state: DockerState, key: string, name: string, tag: string, id: string): DockerState {
  return { ...state, images: { ...state.images, [key]: { name, tag, id } } }
}

describe('applyCommand', () => {
  let state: DockerState

  beforeEach(() => {
    state = withImage(createDockerState(), 'nginx:latest', 'nginx', 'latest', 'a1b2c3d4e5f6')
  })

  describe('run', () => {
    it('creates a running container from an existing image', () => {
      const cmd = parseCommand('docker run --name web -d nginx')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBeUndefined()
      expect(result.state.containers['web']).toEqual({
        name: 'web', image: 'nginx:latest', status: 'running', logs: [],
        networks: [], env: {}, ports: [], mounts: [], createdAt: 30,
      })
    })

    it('errors when the image does not exist locally', () => {
      const cmd = parseCommand('docker run --name web -d redis')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBe(true)
      expect(result.output).toContain('Unable to find image')
    })

    it('errors when a container with the same name already exists', () => {
      const cmd = parseCommand('docker run --name web -d nginx')!
      const first = applyCommand(state, cmd)
      const second = applyCommand(first.state, cmd)
      expect(second.error).toBe(true)
      expect(second.output).toContain('already in use')
    })

    it('generates a name automatically when --name is not given', () => {
      const cmd = parseCommand('docker run -d nginx')!
      const result = applyCommand(state, cmd)
      const names = Object.keys(result.state.containers)
      expect(names).toHaveLength(1)
      expect(names[0].length).toBeGreaterThan(0)
    })

    it('run -e sets container env vars', () => {
      let state = createDockerState()
      state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
      const result = applyCommand(state, {
        verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { env: ['A=1', 'B=2'] }, args: ['nginx'],
      })
      expect(result.state.containers['web'].env).toEqual({ A: '1', B: '2' })
    })

    it('run -p maps ports', () => {
      let state = createDockerState()
      state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
      const result = applyCommand(state, {
        verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { publish: ['8080:80'] }, args: ['nginx'],
      })
      expect(result.state.containers['web'].ports).toEqual([{ host: 8080, container: 80 }])
    })

    it('run -v mounts an existing volume', () => {
      let state = createDockerState()
      state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } }, volumes: { data: { name: 'data' } } }
      const result = applyCommand(state, {
        verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['data:/var/data'] }, args: ['nginx'],
      })
      expect(result.error).toBeFalsy()
      expect(result.state.containers['web'].mounts).toEqual([{ volume: 'data', path: '/var/data' }])
    })

    it('run -v rejects a volume that does not exist', () => {
      let state = createDockerState()
      state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
      const result = applyCommand(state, {
        verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['ghost:/data'] }, args: ['nginx'],
      })
      expect(result.error).toBe(true)
    })

    it('run -v rejects a mount value with no target path', () => {
      let state = createDockerState()
      state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } }, volumes: { data: { name: 'data' } } }
      const result = applyCommand(state, {
        verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['data'] }, args: ['nginx'],
      })
      expect(result.error).toBe(true)
      expect(result.output).toContain('invalid volume specification')
      expect(result.state.containers['web']).toBeUndefined()
    })

    it('run -v rejects a mount value with an empty target path', () => {
      let state = createDockerState()
      state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } }, volumes: { data: { name: 'data' } } }
      const result = applyCommand(state, {
        verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['data:'] }, args: ['nginx'],
      })
      expect(result.error).toBe(true)
      expect(result.output).toContain('invalid volume specification')
    })
  })

  describe('ps', () => {
    it('lists only running containers by default', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const stopped = applyCommand(withWeb, parseCommand('docker stop web')!).state
      const result = applyCommand(stopped, parseCommand('docker ps')!)
      expect(result.output).not.toContain('web')
    })

    it('lists all containers with -a', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const stopped = applyCommand(withWeb, parseCommand('docker stop web')!).state
      const result = applyCommand(stopped, parseCommand('docker ps -a')!)
      expect(result.output).toContain('web')
    })

    it('running container STATUS reflects elapsed ticks since creation', () => {
      const created = applyCommand(state, parseCommand('docker run --name web -d nginx')!)
      const later = applyCommand(created.state, parseCommand('docker network create scratch')!)
      const result = applyCommand(later.state, parseCommand('docker ps')!)
      expect(result.output).toContain('Up 30 seconds')
    })

    it('exited container STATUS reflects elapsed ticks since it stopped, not since creation', () => {
      let s = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      s = applyCommand(s, parseCommand('docker network create scratch')!).state // burn one extra tick before stopping
      s = applyCommand(s, parseCommand('docker stop web')!).state
      const result = applyCommand(s, parseCommand('docker ps -a')!)
      expect(result.output).toContain('Exited (0) 0 seconds ago')
    })
  })

  describe('formatUptime', () => {
    it('renders seconds under a minute', () => {
      expect(formatUptime(30)).toBe('30 seconds')
    })

    it('renders "About a minute" at exactly 60 seconds', () => {
      expect(formatUptime(60)).toBe('About a minute')
    })

    it('renders whole minutes', () => {
      expect(formatUptime(150)).toBe('2 minutes')
    })

    it('renders "About an hour" at exactly 3600 seconds', () => {
      expect(formatUptime(3600)).toBe('About an hour')
    })

    it('renders whole hours', () => {
      expect(formatUptime(7200)).toBe('2 hours')
    })

    it('renders whole days', () => {
      expect(formatUptime(86400 * 2)).toBe('2 days')
    })
  })

  describe('stop', () => {
    it('marks a running container as exited', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const result = applyCommand(withWeb, parseCommand('docker stop web')!)
      expect(result.error).toBeUndefined()
      expect(result.state.containers['web'].status).toBe('exited')
    })

    it('errors when the container does not exist', () => {
      const result = applyCommand(state, parseCommand('docker stop web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such container')
    })
  })

  describe('rm', () => {
    it('removes an exited container', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const stopped = applyCommand(withWeb, parseCommand('docker stop web')!).state
      const result = applyCommand(stopped, parseCommand('docker rm web')!)
      expect(result.error).toBeUndefined()
      expect(result.state.containers['web']).toBeUndefined()
    })

    it('errors when trying to remove a running container', () => {
      const withWeb = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const result = applyCommand(withWeb, parseCommand('docker rm web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('cannot remove a running container')
    })

    it('errors when the container does not exist', () => {
      const result = applyCommand(state, parseCommand('docker rm web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such container')
    })
  })

  describe('logs', () => {
    it('returns the container logs joined by newline', () => {
      const stateWithLogs: DockerState = {
        ...state,
        containers: { web: { name: 'web', image: 'nginx:latest', status: 'running', logs: ['line1', 'line2'], networks: [], env: {}, ports: [], mounts: [], createdAt: 0 } },
      }
      const result = applyCommand(stateWithLogs, parseCommand('docker logs web')!)
      expect(result.output).toBe('line1\nline2')
    })

    it('errors when the container does not exist', () => {
      const result = applyCommand(state, parseCommand('docker logs web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such container')
    })
  })

  describe('images', () => {
    it('lists images with name and tag', () => {
      const result = applyCommand(state, parseCommand('docker images')!)
      expect(result.output).toContain('nginx')
      expect(result.output).toContain('latest')
    })
  })

  describe('build', () => {
    it('creates a new image from -t', () => {
      const cmd = parseCommand('docker build -t miapp:1.0 .')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBeUndefined()
      expect(result.state.images['miapp:1.0']).toMatchObject({ name: 'miapp', tag: '1.0' })
      expect(result.state.images['miapp:1.0'].id.length).toBeGreaterThan(0)
    })

    it('defaults to the "latest" tag when none is given', () => {
      const cmd = parseCommand('docker build -t miapp .')!
      const result = applyCommand(state, cmd)
      expect(result.state.images['miapp:latest']).toBeDefined()
    })

    it('errors when -t/--tag is missing', () => {
      const cmd = parseCommand('docker build .')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBe(true)
      expect(result.output).toContain('requires a tag')
    })
  })

  describe('volume create', () => {
    it('creates a new volume', () => {
      const cmd = parseCommand('docker volume create db-data')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBeUndefined()
      expect(result.state.volumes['db-data']).toEqual({ name: 'db-data' })
    })

    it('is idempotent when the volume already exists', () => {
      const cmd = parseCommand('docker volume create db-data')!
      const first = applyCommand(state, cmd)
      const second = applyCommand(first.state, cmd)
      expect(second.error).toBeUndefined()
      expect(Object.keys(second.state.volumes)).toEqual(['db-data'])
    })

    it('errors when no name is given', () => {
      const cmd = parseCommand('docker volume create')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBe(true)
    })
  })

  describe('compose up', () => {
    const services = [
      { name: 'api', image: 'myapi:latest' },
      { name: 'db', image: 'postgres:16' },
    ]

    it('starts every service defined for the level', () => {
      const cmd = parseCommand('docker compose up')!
      const result = applyCommand(state, cmd, services)
      expect(result.error).toBeUndefined()
      expect(result.state.containers['api'].status).toBe('running')
      expect(result.state.containers['db'].status).toBe('running')
    })

    it('errors when no compose services are defined for the level', () => {
      const cmd = parseCommand('docker compose up')!
      const result = applyCommand(state, cmd)
      expect(result.error).toBe(true)
    })

    it('starts a dependent service after its dependency', () => {
      const dependentServices = [
        { name: 'web', image: 'nginx:latest', dependsOn: ['db'] },
        { name: 'db', image: 'postgres:16' },
      ]
      const result = applyCommand(state, { verb: 'composeUp', flags: {}, repeatedFlags: {}, args: [] }, dependentServices)
      const dbIndex = result.output.indexOf('db')
      const webIndex = result.output.indexOf('web')
      expect(dbIndex).toBeLessThan(webIndex)
    })

    it('honors per-service ports and env', () => {
      const portedServices = [{ name: 'web', image: 'nginx:latest', ports: [{ host: 8080, container: 80 }], env: { MODE: 'prod' } }]
      const result = applyCommand(state, { verb: 'composeUp', flags: {}, repeatedFlags: {}, args: [] }, portedServices)
      expect(result.state.containers['web'].ports).toEqual([{ host: 8080, container: 80 }])
      expect(result.state.containers['web'].env).toEqual({ MODE: 'prod' })
    })
  })

  describe('compose down', () => {
    it('removes every container the compose services would have created', () => {
      const services = [
        { name: 'web', image: 'nginx:latest' },
        { name: 'db', image: 'postgres:16' },
      ]
      let downState = createDockerState()
      downState = applyCommand(downState, { verb: 'composeUp', flags: {}, repeatedFlags: {}, args: [] }, services).state
      const result = applyCommand(downState, { verb: 'composeDown', flags: {}, repeatedFlags: {}, args: [] }, services)
      expect(result.error).toBeFalsy()
      expect(result.state.containers['web']).toBeUndefined()
      expect(result.state.containers['db']).toBeUndefined()
    })
  })

  describe('createDockerState', () => {
    it('includes an empty volumes bucket', () => {
      expect(createDockerState().volumes).toEqual({})
    })
  })

  describe('state.time', () => {
    it('starts at 0', () => {
      expect(createDockerState().time).toBe(0)
    })

    it('advances by 30 on a mutating verb', () => {
      const result = applyCommand(state, parseCommand('docker run --name web -d nginx')!)
      expect(result.state.time).toBe(30)
    })

    it('does not advance on a read-only verb', () => {
      const ran = applyCommand(state, parseCommand('docker run --name web -d nginx')!)
      const result = applyCommand(ran.state, parseCommand('docker ps')!)
      expect(result.state.time).toBe(ran.state.time)
    })

    it('does not advance on inspect, logs, images, or exec', () => {
      let s = applyCommand(state, parseCommand('docker run --name web -d nginx')!).state
      const before = s.time
      s = applyCommand(s, parseCommand('docker inspect web')!).state
      s = applyCommand(s, parseCommand('docker logs web')!).state
      s = applyCommand(s, parseCommand('docker images')!).state
      s = applyCommand(s, { verb: 'exec', name: 'web', flags: {}, repeatedFlags: {}, args: ['ls'] }).state
      expect(s.time).toBe(before)
    })
  })

  describe('network create', () => {
    it('creates a network', () => {
      const dockerState = createDockerState()
      const result = applyCommand(dockerState, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] })
      expect(result.error).toBeFalsy()
      expect(dockerState.networks['appnet']).toBeUndefined()
      expect(result.state.networks['appnet']).toEqual({ name: 'appnet' })
    })

    it('rejects creating a network that already exists', () => {
      let dockerState = createDockerState()
      dockerState = applyCommand(dockerState, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
      const result = applyCommand(dockerState, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] })
      expect(result.error).toBe(true)
    })
  })

  describe('network connect', () => {
    it('connects a container to a network', () => {
      let dockerState = createDockerState()
      dockerState = { ...dockerState, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
      dockerState = applyCommand(dockerState, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
      dockerState = applyCommand(dockerState, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
      const result = applyCommand(dockerState, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'web'] })
      expect(result.error).toBeFalsy()
      expect(result.state.containers['web'].networks).toEqual(['appnet'])
    })

    it('connecting to the same network twice is idempotent, not an error', () => {
      let dockerState = createDockerState()
      dockerState = { ...dockerState, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
      dockerState = applyCommand(dockerState, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
      dockerState = applyCommand(dockerState, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
      dockerState = applyCommand(dockerState, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'web'] }).state
      const result = applyCommand(dockerState, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'web'] })
      expect(result.error).toBeFalsy()
      expect(result.state.containers['web'].networks).toEqual(['appnet'])
    })

    it('rejects connecting a container to a network that does not exist', () => {
      let dockerState = createDockerState()
      dockerState = { ...dockerState, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
      dockerState = applyCommand(dockerState, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
      const result = applyCommand(dockerState, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['ghost', 'web'] })
      expect(result.error).toBe(true)
    })
  })

  it('never mutates the input state', () => {
    const before = JSON.parse(JSON.stringify(state))
    applyCommand(state, parseCommand('docker run --name web -d nginx')!)
    expect(state).toEqual(before)
  })

  it('exec requires the container to be running', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    state = applyCommand(state, { verb: 'stop', name: 'web', flags: {}, repeatedFlags: {}, args: [] }).state
    const result = applyCommand(state, { verb: 'exec', name: 'web', flags: {}, repeatedFlags: {}, args: ['ls'] })
    expect(result.error).toBe(true)
  })

  it('exec succeeds against a running container', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    const result = applyCommand(state, { verb: 'exec', name: 'web', flags: {}, repeatedFlags: {}, args: ['ls'] })
    expect(result.error).toBeFalsy()
  })

  it('rmi removes an image with no referencing containers', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    const result = applyCommand(state, { verb: 'rmi', name: 'nginx:latest', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBeFalsy()
    expect(result.state.images['nginx:latest']).toBeUndefined()
  })

  it('rmi rejects removing an image a container still references', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    const result = applyCommand(state, { verb: 'rmi', name: 'nginx:latest', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBe(true)
  })

  it('pull adds an image to state', () => {
    const state = createDockerState()
    const result = applyCommand(state, { verb: 'pull', name: 'redis:7', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBeFalsy()
    expect(result.state.images['redis:7']).toBeDefined()
  })

  it('inspect shows real container fields, not a raw dump', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    const result = applyCommand(state, { verb: 'inspect', name: 'web', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.output).toContain('Name:')
    expect(result.output).toContain('web')
  })

  it('inspect shows a volume by name', () => {
    let state = createDockerState()
    state = { ...state, volumes: { data: { name: 'data' } } }
    const result = applyCommand(state, { verb: 'inspect', name: 'data', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBeUndefined()
    expect(result.output).toContain('Name:')
    expect(result.output).toContain('data')
  })

  it('inspect still reports not found for a genuinely nonexistent name', () => {
    const state = createDockerState()
    const result = applyCommand(state, { verb: 'inspect', name: 'ghost', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBe(true)
    expect(result.output).toContain('No such object')
  })

  it('inspect shows a network by name with no connected containers', () => {
    let state = createDockerState()
    state = { ...state, networks: { appnet: { name: 'appnet' } } }
    const result = applyCommand(state, { verb: 'inspect', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.error).toBeUndefined()
    expect(result.output).toContain('Name:')
    expect(result.output).toContain('Containers:  <none>')
  })

  it("inspect shows a network's real connected containers", () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
    state = applyCommand(state, { verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    state = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'web'] }).state
    const result = applyCommand(state, { verb: 'inspect', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] })
    expect(result.output).toContain('Containers:  web')
  })
})
