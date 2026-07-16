import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-iac commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('docker ps')).toBeNull()
  })

  it('rejects unknown iac verbs', () => {
    expect(parseCommand('iac init')).toBeNull()
    expect(parseCommand('iac refresh')).toBeNull()
  })

  it('parses iac plan with no name', () => {
    expect(parseCommand('iac plan')).toEqual({ verb: 'plan', flags: {}, args: [] })
  })

  it('parses iac apply with no name', () => {
    expect(parseCommand('iac apply')).toEqual({ verb: 'apply', flags: {}, args: [] })
  })

  it('parses iac state with no name', () => {
    expect(parseCommand('iac state')).toEqual({ verb: 'state', flags: {}, args: [] })
  })

  it('parses iac destroy with a resource name', () => {
    expect(parseCommand('iac destroy storage.old-logs')).toEqual({
      verb: 'destroy', name: 'storage.old-logs', flags: {}, args: ['storage.old-logs'],
    })
  })

  it('parses iac show with a resource name', () => {
    const cmd = parseCommand('iac show instance.web')
    expect(cmd?.verb).toBe('show')
    expect(cmd?.name).toBe('instance.web')
  })

  it('parses iac import with a resource name', () => {
    const cmd = parseCommand('iac import database.legacy')
    expect(cmd?.verb).toBe('import')
    expect(cmd?.name).toBe('database.legacy')
  })

  it('handles quoted resource names', () => {
    const cmd = parseCommand('iac show "instance.web prod"')
    expect(cmd?.name).toBe('instance.web prod')
  })
})
