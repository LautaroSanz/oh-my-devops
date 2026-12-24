import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-docker commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('kubectl get pods')).toBeNull()
  })

  it('rejects unknown docker verbs', () => {
    expect(parseCommand('docker attach web')).toBeNull()
  })

  it('parses docker run with --name and -d and an image', () => {
    const cmd = parseCommand('docker run --name web -d nginx')
    expect(cmd).toEqual({
      verb: 'run',
      name: 'web',
      image: 'nginx',
      flags: { name: 'web', d: true },
      repeatedFlags: {},
      args: ['nginx'],
    })
  })

  it('parses docker run without --name', () => {
    const cmd = parseCommand('docker run -d nginx')
    expect(cmd?.verb).toBe('run')
    expect(cmd?.image).toBe('nginx')
    expect(cmd?.name).toBeUndefined()
  })

  it('parses an image with an explicit tag', () => {
    const cmd = parseCommand('docker run --name web nginx:1.25')
    expect(cmd?.image).toBe('nginx:1.25')
  })

  it('parses docker ps with -a', () => {
    const cmd = parseCommand('docker ps -a')
    expect(cmd?.verb).toBe('ps')
    expect(cmd?.flags['a']).toBe(true)
  })

  it('parses docker ps without flags', () => {
    const cmd = parseCommand('docker ps')
    expect(cmd?.verb).toBe('ps')
    expect(cmd?.flags['a']).toBeUndefined()
  })

  it('parses docker stop with a container name', () => {
    const cmd = parseCommand('docker stop web')
    expect(cmd).toEqual({ verb: 'stop', name: 'web', flags: {}, repeatedFlags: {}, args: ['web'] })
  })

  it('parses docker rm with a container name', () => {
    const cmd = parseCommand('docker rm web')
    expect(cmd?.verb).toBe('rm')
    expect(cmd?.name).toBe('web')
  })

  it('parses docker logs with a container name', () => {
    const cmd = parseCommand('docker logs web')
    expect(cmd?.verb).toBe('logs')
    expect(cmd?.name).toBe('web')
  })

  it('parses docker images with no arguments', () => {
    const cmd = parseCommand('docker images')
    expect(cmd).toEqual({ verb: 'images', flags: {}, repeatedFlags: {}, args: [] })
  })

  it('handles quoted arguments', () => {
    const cmd = parseCommand('docker run --name "my web" nginx')
    expect(cmd?.name).toBe('my web')
  })

  it('accumulates repeated -e flags into repeatedFlags.env', () => {
    const cmd = parseCommand('docker run --name web -e A=1 -e B=2 nginx')
    expect(cmd?.repeatedFlags['env']).toEqual(['A=1', 'B=2'])
  })

  it('accumulates repeated -v flags into repeatedFlags.volume', () => {
    const cmd = parseCommand('docker run --name web -v data:/var/data nginx')
    expect(cmd?.repeatedFlags['volume']).toEqual(['data:/var/data'])
  })

  it('accumulates repeated -p flags into repeatedFlags.publish', () => {
    const cmd = parseCommand('docker run --name web -p 8080:80 -p 8443:443 nginx')
    expect(cmd?.repeatedFlags['publish']).toEqual(['8080:80', '8443:443'])
  })

  it('every existing full-shape assertion now includes an empty repeatedFlags', () => {
    const cmd = parseCommand('docker ps -a')
    expect(cmd?.repeatedFlags).toEqual({})
  })

  describe('docker build', () => {
    it('parses build with -t and a context', () => {
      const cmd = parseCommand('docker build -t miapp:1.0 .')
      expect(cmd).toEqual({
        verb: 'build',
        image: 'miapp:1.0',
        flags: { t: 'miapp:1.0' },
        repeatedFlags: {},
        args: ['.'],
      })
    })

    it('parses build with --tag', () => {
      const cmd = parseCommand('docker build --tag miapp .')
      expect(cmd?.verb).toBe('build')
      expect(cmd?.image).toBe('miapp')
    })

    it('has no image when -t/--tag is missing', () => {
      const cmd = parseCommand('docker build .')
      expect(cmd?.verb).toBe('build')
      expect(cmd?.image).toBeUndefined()
    })
  })

  describe('docker volume create', () => {
    it('parses volume create with a name', () => {
      const cmd = parseCommand('docker volume create db-data')
      expect(cmd).toEqual({
        verb: 'volumeCreate',
        name: 'db-data',
        flags: {},
        repeatedFlags: {},
        args: ['db-data'],
      })
    })

    it('rejects unknown volume subcommands', () => {
      expect(parseCommand('docker volume ls')).toBeNull()
    })
  })

  describe('docker compose up', () => {
    it('parses compose up with no arguments', () => {
      const cmd = parseCommand('docker compose up')
      expect(cmd).toEqual({ verb: 'composeUp', flags: {}, repeatedFlags: {}, args: [] })
    })

    it('rejects unknown compose subcommands', () => {
      // 'down' is now matched (Task 2 wires composeDown parsing so the exhaustive
      // verb switch compiles; Task 5 adds its real handler) — use a subcommand
      // that's still genuinely unrecognized.
      expect(parseCommand('docker compose ls')).toBeNull()
    })
  })

  describe('docker network', () => {
    it('parses docker network create', () => {
      const cmd = parseCommand('docker network create appnet')
      expect(cmd?.verb).toBe('networkCreate')
      expect(cmd?.name).toBe('appnet')
    })

    it('parses docker network connect', () => {
      const cmd = parseCommand('docker network connect appnet web')
      expect(cmd?.verb).toBe('networkConnect')
      expect(cmd?.args).toEqual(['appnet', 'web'])
    })
  })

  it('parses docker exec with a container name and command', () => {
    const cmd = parseCommand('docker exec web ls /var/data')
    expect(cmd?.verb).toBe('exec')
    expect(cmd?.name).toBe('web')
    expect(cmd?.args).toEqual(['ls', '/var/data'])
  })

  it('parses docker rmi', () => {
    const cmd = parseCommand('docker rmi nginx:latest')
    expect(cmd?.verb).toBe('rmi')
    expect(cmd?.name).toBe('nginx:latest')
  })

  it('parses docker pull', () => {
    const cmd = parseCommand('docker pull redis:7')
    expect(cmd?.verb).toBe('pull')
    expect(cmd?.name).toBe('redis:7')
  })

  it('parses docker inspect', () => {
    const cmd = parseCommand('docker inspect web')
    expect(cmd?.verb).toBe('inspect')
    expect(cmd?.name).toBe('web')
  })
})
