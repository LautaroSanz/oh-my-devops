import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-net commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('iac plan')).toBeNull()
  })

  it('rejects unknown net verbs', () => {
    expect(parseCommand('net frobnicate web')).toBeNull()
    expect(parseCommand('net whoami')).toBeNull()
  })

  it('parses net dig with a host', () => {
    expect(parseCommand('net dig web')).toEqual({ verb: 'dig', host: 'web' })
  })

  it('parses net dig with a missing host, leaving it undefined', () => {
    expect(parseCommand('net dig')).toEqual({ verb: 'dig', host: undefined })
  })

  it('parses net ping with a host', () => {
    expect(parseCommand('net ping web')).toEqual({ verb: 'ping', host: 'web' })
  })

  it('parses net fw allow with a port', () => {
    expect(parseCommand('net fw allow 80')).toEqual({ verb: 'fwAllow', port: 80 })
  })

  it('parses net fw allow with a missing port, leaving it undefined', () => {
    expect(parseCommand('net fw allow')).toEqual({ verb: 'fwAllow', port: undefined })
  })

  it('parses net fw allow with a non-numeric port as undefined', () => {
    expect(parseCommand('net fw allow abc')).toEqual({ verb: 'fwAllow', port: undefined })
  })

  it('parses net fw deny with a port', () => {
    expect(parseCommand('net fw deny 8080')).toEqual({ verb: 'fwDeny', port: 8080 })
  })

  it('parses net fw list with no arguments', () => {
    expect(parseCommand('net fw list')).toEqual({ verb: 'fwList' })
  })

  it('rejects an unknown fw subcommand', () => {
    expect(parseCommand('net fw frobnicate 80')).toBeNull()
    expect(parseCommand('net fw')).toBeNull()
  })

  it('handles quoted host names', () => {
    expect(parseCommand('net ping "web prod"')).toEqual({ verb: 'ping', host: 'web prod' })
  })

  it('parses route add', () => {
    expect(parseCommand('net route add operator dmz')).toEqual({ verb: 'routeAdd', from: 'operator', to: 'dmz' })
  })

  it('parses traceroute', () => {
    expect(parseCommand('net traceroute web')).toEqual({ verb: 'traceroute', host: 'web' })
  })

  it('route add without both subnets is null', () => {
    expect(parseCommand('net route add operator')).toBeNull()
  })
})
