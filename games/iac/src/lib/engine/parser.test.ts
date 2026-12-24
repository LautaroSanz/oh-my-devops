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

  it('parses iac var set with name and value', () => {
    expect(parseCommand('iac var set size large')).toEqual({
      verb: 'varSet', name: 'size', value: 'large', flags: {}, args: ['size', 'large'],
    })
  })

  it('parses iac var list', () => {
    expect(parseCommand('iac var list')).toEqual({ verb: 'varList', flags: {}, args: [] })
  })

  it('parses iac workspace new with a name', () => {
    const cmd = parseCommand('iac workspace new prod')
    expect(cmd?.verb).toBe('workspaceNew')
    expect(cmd?.name).toBe('prod')
  })

  it('parses iac workspace select with a name', () => {
    const cmd = parseCommand('iac workspace select prod')
    expect(cmd?.verb).toBe('workspaceSelect')
    expect(cmd?.name).toBe('prod')
  })

  it('parses iac workspace list', () => {
    expect(parseCommand('iac workspace list')).toEqual({ verb: 'workspaceList', flags: {}, args: [] })
  })

  it('parses iac state lock', () => {
    expect(parseCommand('iac state lock')).toEqual({ verb: 'stateLock', flags: {}, args: [] })
  })

  it('parses iac state unlock with --force', () => {
    const cmd = parseCommand('iac state unlock --force')
    expect(cmd?.verb).toBe('stateUnlock')
    expect(cmd?.flags['force']).toBe(true)
  })

  it('plain iac state (no subcommand) still parses as the state verb', () => {
    expect(parseCommand('iac state')).toEqual({ verb: 'state', flags: {}, args: [] })
  })

  it('rejects "iac var" and "iac workspace" with no subcommand', () => {
    expect(parseCommand('iac var')).toBeNull()
    expect(parseCommand('iac workspace')).toBeNull()
  })
})
