import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-pipeline commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('docker ps')).toBeNull()
  })

  it('rejects unknown pipeline verbs', () => {
    expect(parseCommand('pipeline build')).toBeNull()
    expect(parseCommand('pipeline deploy')).toBeNull()
  })

  it('parses pipeline trigger with no stage', () => {
    const cmd = parseCommand('pipeline trigger')
    expect(cmd).toEqual({ verb: 'trigger', flags: {}, args: [] })
  })

  it('parses pipeline status with no stage', () => {
    const cmd = parseCommand('pipeline status')
    expect(cmd).toEqual({ verb: 'status', flags: {}, args: [] })
  })

  it('parses pipeline logs with a stage name', () => {
    const cmd = parseCommand('pipeline logs test')
    expect(cmd).toEqual({ verb: 'logs', stage: 'test', flags: {}, args: ['test'] })
  })

  it('parses pipeline retry with a stage name', () => {
    const cmd = parseCommand('pipeline retry test')
    expect(cmd?.verb).toBe('retry')
    expect(cmd?.stage).toBe('test')
  })

  it('parses pipeline approve with no stage', () => {
    const cmd = parseCommand('pipeline approve')
    expect(cmd).toEqual({ verb: 'approve', flags: {}, args: [] })
  })

  it('parses pipeline cancel with no stage', () => {
    const cmd = parseCommand('pipeline cancel')
    expect(cmd).toEqual({ verb: 'cancel', flags: {}, args: [] })
  })

  it('handles quoted stage names', () => {
    const cmd = parseCommand('pipeline logs "integration test"')
    expect(cmd?.stage).toBe('integration test')
  })

  it('parses flags on trigger without affecting the verb', () => {
    const cmd = parseCommand('pipeline trigger --force')
    expect(cmd?.verb).toBe('trigger')
    expect(cmd?.flags['force']).toBe(true)
  })

  it('parses pipeline skip with a stage name', () => {
    const cmd = parseCommand('pipeline skip lint')
    expect(cmd).toEqual({ verb: 'skip', stage: 'lint', flags: {}, args: ['lint'] })
  })

  it('parses pipeline artifacts with no stage', () => {
    const cmd = parseCommand('pipeline artifacts')
    expect(cmd).toEqual({ verb: 'artifacts', flags: {}, args: [] })
  })
})
