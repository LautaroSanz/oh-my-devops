import { describe, it, expect } from 'vitest'
import { parseCommand, parseCommandLine } from './parser'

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

describe('new verbs', () => {
  it('parses grep with a pattern and a file', () => {
    expect(parseCommand('grep error log.txt')).toEqual({ verb: 'grep', pattern: 'error', path: 'log.txt' })
  })

  it('parses grep with only a pattern, leaving path undefined (piped usage)', () => {
    expect(parseCommand('grep error')).toEqual({ verb: 'grep', pattern: 'error', path: undefined })
  })

  it('parses find with a path and -name pattern', () => {
    expect(parseCommand('find /srv -name "*.log"')).toEqual({ verb: 'find', path: '/srv', pattern: '*.log' })
  })

  it('parses find with only -name pattern, searching from cwd', () => {
    expect(parseCommand('find -name config.txt')).toEqual({ verb: 'find', path: undefined, pattern: 'config.txt' })
  })

  it('parses ln -s with a target and link name', () => {
    expect(parseCommand('ln -s /var/log/real.log shortcut.log')).toEqual({
      verb: 'ln', linkTarget: '/var/log/real.log', path: 'shortcut.log',
    })
  })

  it('parses ln without -s as an unsupported/empty form', () => {
    expect(parseCommand('ln real.log shortcut.log')).toEqual({ verb: 'ln', linkTarget: undefined, path: undefined })
  })

  it('parses echo joining all remaining tokens with a space', () => {
    expect(parseCommand('echo hello world')).toEqual({ verb: 'echo', text: 'hello world' })
  })

  it('parses echo with a quoted argument as one token', () => {
    expect(parseCommand('echo "hello world"')).toEqual({ verb: 'echo', text: 'hello world' })
  })

  it('parses echo with no arguments as empty text', () => {
    expect(parseCommand('echo')).toEqual({ verb: 'echo', text: '' })
  })
})

describe('parseCommandLine', () => {
  it('parses a single command with no pipe or redirect the same as parseCommand', () => {
    expect(parseCommandLine('ls')).toEqual({ stages: [{ verb: 'ls' }], redirect: undefined })
  })

  it('returns null for empty input', () => {
    expect(parseCommandLine('   ')).toBeNull()
  })

  it('splits two stages on a pipe', () => {
    expect(parseCommandLine('cat log.txt | grep error')).toEqual({
      stages: [
        { verb: 'cat', path: 'log.txt' },
        { verb: 'grep', pattern: 'error', path: undefined },
      ],
      redirect: undefined,
    })
  })

  it('splits three stages on two pipes', () => {
    const result = parseCommandLine('ls | grep foo | grep bar')
    expect(result?.stages).toHaveLength(3)
  })

  it('returns null when a stage is empty (leading/trailing/double pipe)', () => {
    expect(parseCommandLine('ls | | grep x')).toBeNull()
    expect(parseCommandLine('| ls')).toBeNull()
    expect(parseCommandLine('ls |')).toBeNull()
  })

  it('parses an overwrite redirect', () => {
    expect(parseCommandLine('echo hola > out.txt')).toEqual({
      stages: [{ verb: 'echo', text: 'hola' }],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
  })

  it('parses an append redirect', () => {
    expect(parseCommandLine('echo hola >> out.txt')).toEqual({
      stages: [{ verb: 'echo', text: 'hola' }],
      redirect: { mode: 'append', path: 'out.txt' },
    })
  })

  it('combines a pipe with a trailing redirect', () => {
    expect(parseCommandLine('cat log.txt | grep error > errors.txt')).toEqual({
      stages: [
        { verb: 'cat', path: 'log.txt' },
        { verb: 'grep', pattern: 'error', path: undefined },
      ],
      redirect: { mode: 'overwrite', path: 'errors.txt' },
    })
  })

  it('returns null when redirect has no target path', () => {
    expect(parseCommandLine('echo hola >')).toBeNull()
  })

  it('returns null when any stage does not parse', () => {
    expect(parseCommandLine('ls | sudo rm')).toBeNull()
  })

  it('treats a quoted pipe character as a literal grep pattern, not an operator', () => {
    expect(parseCommandLine('grep "|" file.txt')).toEqual({
      stages: [{ verb: 'grep', pattern: '|', path: 'file.txt' }],
      redirect: undefined,
    })
  })

  it('treats a quoted > character as a literal grep pattern, not a redirect', () => {
    expect(parseCommandLine('grep ">" file.txt')).toEqual({
      stages: [{ verb: 'grep', pattern: '>', path: 'file.txt' }],
      redirect: undefined,
    })
  })
})
