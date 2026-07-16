import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects unknown commands', () => {
    expect(parseCommand('helm install web nginx')).toBeNull()
    expect(parseCommand('rm -rf /')).toBeNull()
    expect(parseCommand('sudo ls')).toBeNull()
  })

  it('parses ls with no arguments', () => {
    expect(parseCommand('ls')).toEqual({ verb: 'ls' })
  })

  it('ignores extra arguments passed to ls', () => {
    expect(parseCommand('ls -la')).toEqual({ verb: 'ls' })
  })

  it('parses cd with a relative path', () => {
    expect(parseCommand('cd docs')).toEqual({ verb: 'cd', path: 'docs' })
  })

  it('parses cd with a missing path, leaving it undefined', () => {
    expect(parseCommand('cd')).toEqual({ verb: 'cd', path: undefined })
  })

  it('parses cd with an absolute path', () => {
    expect(parseCommand('cd /home/user/docs')).toEqual({ verb: 'cd', path: '/home/user/docs' })
  })

  it('parses cd with ..', () => {
    expect(parseCommand('cd ..')).toEqual({ verb: 'cd', path: '..' })
  })

  it('parses cat with a file', () => {
    expect(parseCommand('cat config.txt')).toEqual({ verb: 'cat', path: 'config.txt' })
  })

  it('parses cat with a missing file, leaving it undefined', () => {
    expect(parseCommand('cat')).toEqual({ verb: 'cat', path: undefined })
  })

  it('parses chmod with a mode and a file', () => {
    expect(parseCommand('chmod 644 secreto.txt')).toEqual({ verb: 'chmod', mode: '644', path: 'secreto.txt' })
  })

  it('parses chmod with a missing file, leaving it undefined', () => {
    expect(parseCommand('chmod 644')).toEqual({ verb: 'chmod', mode: '644', path: undefined })
  })

  it('parses ps with no arguments', () => {
    expect(parseCommand('ps')).toEqual({ verb: 'ps' })
  })

  it('parses kill with a numeric pid', () => {
    expect(parseCommand('kill 4821')).toEqual({ verb: 'kill', pid: 4821 })
  })

  it('parses kill with a non-numeric pid as undefined', () => {
    expect(parseCommand('kill abc')).toEqual({ verb: 'kill', pid: undefined })
  })

  it('parses kill with a missing pid as undefined', () => {
    expect(parseCommand('kill')).toEqual({ verb: 'kill', pid: undefined })
  })

  it('parses export with VAR=value', () => {
    expect(parseCommand('export API_TOKEN=prod-9f1a')).toEqual({ verb: 'export', varName: 'API_TOKEN', varValue: 'prod-9f1a' })
  })

  it('parses export values containing extra = signs', () => {
    expect(parseCommand('export TOKEN=a=b=c')).toEqual({ verb: 'export', varName: 'TOKEN', varValue: 'a=b=c' })
  })

  it('parses export with a missing = as varValue undefined', () => {
    expect(parseCommand('export API_TOKEN')).toEqual({ verb: 'export', varName: 'API_TOKEN', varValue: undefined })
  })

  it('parses export with no arguments at all', () => {
    expect(parseCommand('export')).toEqual({ verb: 'export', varName: undefined, varValue: undefined })
  })

  it('handles quoted paths with spaces', () => {
    expect(parseCommand('cat "my file.txt"')).toEqual({ verb: 'cat', path: 'my file.txt' })
  })
})
