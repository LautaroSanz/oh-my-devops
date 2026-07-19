import { describe, it, expect } from 'vitest'
import { createLinuxState, applyCommand, applyCommandLine } from './simulator'
import { parseCommand } from './parser'
import type { LinuxState } from './filesystem'

function stateWith(overrides: Partial<LinuxState> = {}): LinuxState {
  return {
    filesystem: {
      '/': { type: 'dir', permissions: 'rwxr-xr-x' },
      '/home': { type: 'dir', permissions: 'rwxr-xr-x' },
      '/home/user': { type: 'dir', permissions: 'rwxr-xr-x' },
      '/home/user/docs': { type: 'dir', permissions: 'rwxr-xr-x' },
      '/home/user/docs/config.txt': { type: 'file', permissions: 'rw-r--r--', content: 'puerto=8080' },
      '/home/user/secreto.txt': { type: 'file', permissions: '---r--r--', content: 'clave=hunter2' },
    },
    cwd: '/home/user',
    processes: {
      '4821': { name: 'runaway-worker', status: 'running' },
      '512': { name: 'sshd', status: 'running' },
    },
    env: {},
    ...overrides,
  }
}

describe('applyCommand', () => {
  describe('ls', () => {
    it('lists the direct children of cwd, sorted, with permissions', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('ls')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('drwxr-xr-x  00:00:00  docs/\n----r--r--  00:00:00  secreto.txt')
    })

    it('lists only the direct children, not deeper descendants', () => {
      const state = stateWith({ cwd: '/home/user/docs' })
      const result = applyCommand(state, parseCommand('ls')!)
      expect(result.output).toBe('-rw-r--r--  00:00:00  config.txt')
    })

    it('renders a non-default modifiedAt as a real elapsed time, not always 00:00:00', () => {
      const state = stateWith({
        filesystem: {
          ...stateWith().filesystem,
          '/home/user/reciente.txt': { type: 'file', permissions: 'rw-r--r--', content: 'x', modifiedAt: 125 },
        },
      })
      const result = applyCommand(state, parseCommand('ls')!)
      expect(result.output).toContain('00:02:05  reciente.txt')
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('ls')!)
      expect(state.cwd).toBe('/home/user')
    })
  })

  describe('cd', () => {
    it('moves into a relative subdirectory', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd docs')!)
      expect(result.error).toBeUndefined()
      expect(result.state.cwd).toBe('/home/user/docs')
      expect(result.output).toBe('')
    })

    it('moves using an absolute path', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd /home')!)
      expect(result.state.cwd).toBe('/home')
    })

    it('moves up with ..', () => {
      const state = stateWith({ cwd: '/home/user/docs' })
      const result = applyCommand(state, parseCommand('cd ..')!)
      expect(result.state.cwd).toBe('/home/user')
    })

    it('does not go above root', () => {
      const state = stateWith({ cwd: '/' })
      const result = applyCommand(state, parseCommand('cd ..')!)
      expect(result.state.cwd).toBe('/')
    })

    it('errors when the target does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd nope')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such file or directory')
    })

    it('errors when the target is a file', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd secreto.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('Not a directory')
    })

    it('errors when no path is given', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cd')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cd docs')!)
      expect(state.cwd).toBe('/home/user')
    })
  })

  describe('cat', () => {
    it('prints the content of a readable file, resolving a nested relative path', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat docs/config.txt')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('puerto=8080')
    })

    it('errors with Permission denied when the owner lacks the read bit', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat secreto.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('Permission denied')
    })

    it('succeeds once the owner read bit is set via chmod', () => {
      const chmodResult = applyCommand(stateWith(), parseCommand('chmod 644 secreto.txt')!)
      const result = applyCommand(chmodResult.state, parseCommand('cat secreto.txt')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('clave=hunter2')
    })

    it('errors when the file does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat nope.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such file or directory')
    })

    it('errors when the target is a directory', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat docs')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('Is a directory')
    })

    it('errors when no path is given', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cat')!)
      expect(result.error).toBe(true)
    })
  })

  describe('chmod', () => {
    it('updates the permissions of a file', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod 644 secreto.txt')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('')
      expect(result.state.filesystem['/home/user/secreto.txt'].permissions).toBe('rw-r--r--')
    })

    it('errors on an invalid mode', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod abc secreto.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('invalid mode')
    })

    it('errors on a mode with the wrong length', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod 7 secreto.txt')!)
      expect(result.error).toBe(true)
    })

    it('errors when the file does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod 644 nope.txt')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such file or directory')
    })

    it('errors when arguments are missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('chmod 644')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('chmod 644 secreto.txt')!)
      expect(state.filesystem['/home/user/secreto.txt'].permissions).toBe('---r--r--')
    })
  })

  describe('ps', () => {
    it('lists every process with its pid, name and status', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('ps')!)
      expect(result.output).toContain('4821')
      expect(result.output).toContain('runaway-worker')
      expect(result.output).toContain('running')
    })

    it('reports when there are no processes', () => {
      const state = stateWith({ processes: {} })
      const result = applyCommand(state, parseCommand('ps')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('No processes running.')
    })

    it('prints a header row before the process rows', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('ps')!)
      const [header, ...rows] = result.output.split('\n')
      expect(header).toBe(`${'PID'.padEnd(8)}${'NAME'.padEnd(20)}STATUS`)
      expect(rows).toHaveLength(2)
    })
  })

  describe('kill', () => {
    it('marks a running process as killed', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('kill 4821')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('')
      expect(result.state.processes['4821'].status).toBe('killed')
    })

    it('errors when the pid does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('kill 9999')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('No such process')
    })

    it('errors when the process is already killed', () => {
      const state = stateWith({ processes: { '4821': { name: 'runaway-worker', status: 'killed' } } })
      const result = applyCommand(state, parseCommand('kill 4821')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('already terminated')
    })

    it('errors when no pid is given', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('kill')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('kill 4821')!)
      expect(state.processes['4821'].status).toBe('running')
    })
  })

  describe('export', () => {
    it('sets a new environment variable', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('export API_TOKEN=prod-9f1a')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('')
      expect(result.state.env['API_TOKEN']).toBe('prod-9f1a')
    })

    it('overwrites an existing variable', () => {
      const state = stateWith({ env: { API_TOKEN: 'old' } })
      const result = applyCommand(state, parseCommand('export API_TOKEN=new')!)
      expect(result.state.env['API_TOKEN']).toBe('new')
    })

    it('errors when there is no = sign', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('export API_TOKEN')!)
      expect(result.error).toBe(true)
    })

    it('errors when nothing is passed', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('export')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('export API_TOKEN=prod-9f1a')!)
      expect(state.env['API_TOKEN']).toBeUndefined()
    })
  })

  it('createLinuxState returns the root directory only, cwd at root, empty processes and env', () => {
    expect(createLinuxState()).toEqual({
      filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x', modifiedAt: 0 } },
      cwd: '/',
      processes: {},
      env: {},
      time: 0,
    })
  })
})

describe('symlinks', () => {
  it('cd follows a symlink to its real directory', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs' },
      },
    })
    const result = applyCommand(state, parseCommand('cd atajo')!)
    expect(result.error).toBeUndefined()
    expect(result.state.cwd).toBe('/home/user/docs')
  })

  it('cat follows a symlink to its real file', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/link.txt': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs/config.txt' },
      },
    })
    const result = applyCommand(state, parseCommand('cat link.txt')!)
    expect(result.error).toBeUndefined()
    expect(result.output).toBe('puerto=8080')
  })

  it('follows a 2-hop symlink chain', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/a': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/b' },
        '/home/user/b': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs/config.txt' },
      },
    })
    const result = applyCommand(state, parseCommand('cat a')!)
    expect(result.output).toBe('puerto=8080')
  })

  it('errors with No such file or directory for a dangling symlink', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/roto': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/no/existe' },
      },
    })
    const result = applyCommand(state, parseCommand('cat roto')!)
    expect(result.error).toBe(true)
    expect(result.output).toContain('No such file or directory')
  })

  it('errors on a symlink loop instead of hanging', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/a': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/b' },
        '/home/user/b': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/a' },
      },
    })
    const result = applyCommand(state, parseCommand('cat a')!)
    expect(result.error).toBe(true)
  })

  it('ls shows a symlink with -> target notation', () => {
    const state = stateWith({
      cwd: '/home/user',
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs' },
      },
    })
    const result = applyCommand(state, parseCommand('ls')!)
    expect(result.output).toContain('atajo -> /home/user/docs')
  })

  it('cd on a symlink to a file errors with Not a directory', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/link.txt': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs/config.txt' },
      },
    })
    const result = applyCommand(state, parseCommand('cd link.txt')!)
    expect(result.error).toBe(true)
    expect(result.output).toContain('Not a directory')
  })

  it('chmod dereferences a symlink and updates the real target directory permissions', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs' },
      },
    })
    const result = applyCommand(state, parseCommand('chmod 700 atajo')!)
    expect(result.error).toBeUndefined()
    expect(result.state.filesystem['/home/user/docs'].permissions).toBe('rwx------')
    expect(result.state.filesystem['/home/user/atajo'].permissions).toBe('rwxrwxrwx')
  })

  it('chmod dereferences a symlink and updates the real target file permissions', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/link.txt': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs/config.txt' },
      },
    })
    const result = applyCommand(state, parseCommand('chmod 600 link.txt')!)
    expect(result.error).toBeUndefined()
    expect(result.state.filesystem['/home/user/docs/config.txt'].permissions).toBe('rw-------')
  })

  it('chmod errors with No such file or directory for a dangling symlink', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/roto': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/no/existe' },
      },
    })
    const result = applyCommand(state, parseCommand('chmod 644 roto')!)
    expect(result.error).toBe(true)
    expect(result.output).toContain('No such file or directory')
  })
})

describe('ln', () => {
  it('creates a symlink entry', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('ln -s docs/config.txt atajo.txt')!)
    expect(result.error).toBeUndefined()
    expect(result.state.filesystem['/home/user/atajo.txt']).toEqual({
      type: 'symlink',
      permissions: 'rwxrwxrwx',
      linkTarget: '/home/user/docs/config.txt',
    })
  })

  it('allows a dangling target', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('ln -s /no/existe fantasma')!)
    expect(result.error).toBeUndefined()
  })

  it('errors when the link path already exists', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('ln -s docs/config.txt docs')!)
    expect(result.error).toBe(true)
    expect(result.output).toContain('File exists')
  })

  it('errors on missing operands (no -s)', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('ln docs/config.txt atajo.txt')!)
    expect(result.error).toBe(true)
  })

  it('errors instead of creating an orphaned entry when the link parent directory does not exist', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('ln -s docs/config.txt /nope/atajo.txt')!)
    expect(result.error).toBe(true)
    expect(result.state.filesystem['/nope/atajo.txt']).toBeUndefined()
  })

  it('never mutates state', () => {
    const state = stateWith()
    applyCommand(state, parseCommand('ln -s docs/config.txt atajo.txt')!)
    expect(state.filesystem['/home/user/atajo.txt']).toBeUndefined()
  })
})

describe('echo', () => {
  it('prints its text verbatim', () => {
    const result = applyCommand(stateWith(), parseCommand('echo hola mundo')!)
    expect(result.error).toBeUndefined()
    expect(result.output).toBe('hola mundo')
  })

  it('prints an empty line with no arguments', () => {
    const result = applyCommand(stateWith(), parseCommand('echo')!)
    expect(result.output).toBe('')
    expect(result.error).toBeUndefined()
  })
})

describe('grep', () => {
  it('filters lines of a file by substring', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/log.txt': { type: 'file', permissions: 'rw-r--r--', content: 'ok\nerror: disk full\nok\nerror: timeout' },
      },
    })
    const result = applyCommand(state, parseCommand('grep error log.txt')!)
    expect(result.error).toBeUndefined()
    expect(result.output).toBe('error: disk full\nerror: timeout')
  })

  it('filters stdin when no path is given', () => {
    const result = applyCommand(stateWith(), { verb: 'grep', pattern: 'error' }, 'ok\nerror: x\nok')
    expect(result.output).toBe('error: x')
  })

  it('errors when neither path nor stdin is available', () => {
    const result = applyCommand(stateWith(), { verb: 'grep', pattern: 'error' })
    expect(result.error).toBe(true)
  })

  it('errors when the pattern is missing', () => {
    const result = applyCommand(stateWith(), { verb: 'grep' })
    expect(result.error).toBe(true)
  })

  it('respects permission checks like cat', () => {
    const result = applyCommand(stateWith(), parseCommand('grep clave secreto.txt')!)
    expect(result.error).toBe(true)
    expect(result.output).toContain('Permission denied')
  })

  it('errors when the target is a directory', () => {
    const result = applyCommand(stateWith(), parseCommand('grep x docs')!)
    expect(result.error).toBe(true)
    expect(result.output).toContain('Is a directory')
  })
})

describe('find', () => {
  it('finds a file by exact name under a path', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('find /home -name config.txt')!)
    expect(result.error).toBeUndefined()
    expect(result.output).toBe('/home/user/docs/config.txt')
  })

  it('finds by glob pattern', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('find /home -name "*.txt"')!)
    expect(result.output.split('\n').sort()).toEqual(
      ['/home/user/docs/config.txt', '/home/user/secreto.txt'].sort(),
    )
  })

  it('searches from cwd when no path is given', () => {
    const state = stateWith({ cwd: '/home/user/docs' })
    const result = applyCommand(state, parseCommand('find -name config.txt')!)
    expect(result.output).toBe('/home/user/docs/config.txt')
  })

  it('returns empty output when nothing matches', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('find /home -name nope.txt')!)
    expect(result.error).toBeUndefined()
    expect(result.output).toBe('')
  })

  it('errors when the base path does not exist', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('find /nope -name x')!)
    expect(result.error).toBe(true)
  })
})

describe('env var expansion', () => {
  it('expands $VAR in a cd path', () => {
    const state = stateWith({ env: { HOME: '/home/user/docs' } })
    const result = applyCommand(state, parseCommand('cd $HOME')!)
    expect(result.state.cwd).toBe('/home/user/docs')
  })

  it('expands ${VAR} form', () => {
    const state = stateWith({ env: { HOME: '/home/user/docs' } })
    const result = applyCommand(state, parseCommand('cd ${HOME}')!)
    expect(result.state.cwd).toBe('/home/user/docs')
  })

  it('expands an undefined variable to an empty string', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('echo $NOPE')!)
    expect(result.output).toBe('')
  })

  it('expands a variable inside echo text', () => {
    const state = stateWith({ env: { NAME: 'mundo' } })
    const result = applyCommand(state, parseCommand('echo hola $NAME')!)
    expect(result.output).toBe('hola mundo')
  })

  it('never mutates the original ParsedCommand object', () => {
    const state = stateWith({ env: { HOME: '/home/user/docs' } })
    const cmd = parseCommand('cd $HOME')!
    applyCommand(state, cmd)
    expect(cmd.path).toBe('$HOME')
  })
})

describe('applyCommandLine', () => {
  it('behaves like applyCommand for a single non-piped, non-redirected stage', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('ls')!] })
    expect(result.output).toBe(applyCommand(state, parseCommand('ls')!).output)
  })

  it('pipes the output of the first stage into the second as stdin', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/log.txt': { type: 'file', permissions: 'rw-r--r--', content: 'ok\nerror: x' },
      },
    })
    const result = applyCommandLine(state, {
      stages: [parseCommand('cat log.txt')!, parseCommand('grep error')!],
    })
    expect(result.error).toBeUndefined()
    expect(result.output).toBe('error: x')
  })

  it('stops the pipeline at the first error', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('cat nope.txt')!, parseCommand('grep x')!],
    })
    expect(result.error).toBe(true)
  })

  it('writes a redirect to a new file on success', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo hola')!],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
    expect(result.error).toBeUndefined()
    expect(result.output).toBe('')
    expect(result.state.filesystem['/home/user/out.txt'].content).toBe('hola')
  })

  it('appends with a newline separator when the file already has content', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/out.txt': { type: 'file', permissions: 'rw-r--r--', content: 'linea1' },
      },
    })
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo linea2')!],
      redirect: { mode: 'append', path: 'out.txt' },
    })
    expect(result.state.filesystem['/home/user/out.txt'].content).toBe('linea1\nlinea2')
  })

  it('overwrite mode replaces existing content entirely', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/out.txt': { type: 'file', permissions: 'rw-r--r--', content: 'viejo' },
      },
    })
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo nuevo')!],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
    expect(result.state.filesystem['/home/user/out.txt'].content).toBe('nuevo')
  })

  it('errors when redirecting to an existing directory', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo x')!],
      redirect: { mode: 'overwrite', path: 'docs' },
    })
    expect(result.error).toBe(true)
  })

  it('does not write the redirect when the pipeline errored', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('cat nope.txt')!],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
    expect(result.error).toBe(true)
    expect(result.state.filesystem['/home/user/out.txt']).toBeUndefined()
  })

  it('errors instead of creating an orphaned file when the redirect target parent does not exist', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo x')!],
      redirect: { mode: 'overwrite', path: '/nope/out.txt' },
    })
    expect(result.error).toBe(true)
    expect(result.state.filesystem['/nope/out.txt']).toBeUndefined()
  })

  it('expands $VAR in the redirect target path', () => {
    const state = stateWith({ env: { REPORT_DIR: '/home/user/docs' } })
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo hola')!],
      redirect: { mode: 'overwrite', path: '$REPORT_DIR/out.txt' },
    })
    expect(result.error).toBeUndefined()
    expect(result.state.filesystem['/home/user/docs/out.txt'].content).toBe('hola')
  })
})

describe('simulated clock', () => {
  it('does not advance time for a read-only command line', () => {
    const state = stateWith({ time: 5 })
    const result = applyCommandLine(state, { stages: [parseCommand('ls')!] })
    expect(result.state.time).toBe(5)
  })

  it('does not advance time for cd', () => {
    const state = stateWith({ time: 5 })
    const result = applyCommandLine(state, { stages: [parseCommand('cd docs')!] })
    expect(result.state.time).toBe(5)
  })

  it('advances time by one tick for chmod', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('chmod 644 secreto.txt')!] })
    expect(result.state.time).toBe(60)
  })

  it('advances time by one tick for kill', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('kill 4821')!] })
    expect(result.state.time).toBe(60)
  })

  it('advances time by one tick for export', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('export FOO=bar')!] })
    expect(result.state.time).toBe(60)
  })

  it('advances time by one tick for ln', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('ln -s docs/config.txt atajo.txt')!] })
    expect(result.state.time).toBe(60)
  })

  it('advances time for a redirect even though the piped verbs are read-only', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo hola')!],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
    expect(result.state.time).toBe(60)
  })

  it('accumulates ticks across sequential mutating command lines', () => {
    const first = applyCommandLine(stateWith(), { stages: [parseCommand('kill 4821')!] })
    const second = applyCommandLine(first.state, { stages: [parseCommand('export FOO=bar')!] })
    expect(second.state.time).toBe(120)
  })

  it('still advances time when the mutating command line ultimately errors', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('kill 9999')!] }) // no such pid
    expect(result.error).toBe(true)
    expect(result.state.time).toBe(60)
  })

  it('stamps modifiedAt on a new symlink created via ln', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('ln -s docs/config.txt atajo.txt')!] })
    expect(result.state.filesystem['/home/user/atajo.txt'].modifiedAt).toBe(60)
  })

  it('stamps modifiedAt on a file written via redirect', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo hola')!],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
    expect(result.state.filesystem['/home/user/out.txt'].modifiedAt).toBe(60)
  })

  it('does not change an existing modifiedAt when chmod changes only permissions', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/secreto.txt': { type: 'file', permissions: '---r--r--', content: 'clave=hunter2', modifiedAt: 30 },
      },
    })
    const result = applyCommandLine(state, { stages: [parseCommand('chmod 644 secreto.txt')!] })
    expect(result.state.time).toBe(60) // clock still advances...
    expect(result.state.filesystem['/home/user/secreto.txt'].modifiedAt).toBe(30) // ...but mtime is untouched, matching real chmod
  })
})
