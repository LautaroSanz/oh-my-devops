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
    expect(parseCommand('docker build .')).toBeNull()
    expect(parseCommand('docker exec web sh')).toBeNull()
  })

  it('parses docker run with --name and -d and an image', () => {
    const cmd = parseCommand('docker run --name web -d nginx')
    expect(cmd).toEqual({
      verb: 'run',
      name: 'web',
      image: 'nginx',
      flags: { name: 'web', d: true },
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
    expect(cmd).toEqual({ verb: 'stop', name: 'web', flags: {}, args: ['web'] })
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
    expect(cmd).toEqual({ verb: 'images', flags: {}, args: [] })
  })

  it('handles quoted arguments', () => {
    const cmd = parseCommand('docker run --name "my web" nginx')
    expect(cmd?.name).toBe('my web')
  })
})
