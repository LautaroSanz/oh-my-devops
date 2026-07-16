import { describe, it, expect } from 'vitest'
import { createLinuxState, applyCommand } from './simulator'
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
      expect(result.output).toBe('rwxr-xr-x  docs/\n---r--r--  secreto.txt')
    })

    it('lists only the direct children, not deeper descendants', () => {
      const state = stateWith({ cwd: '/home/user/docs' })
      const result = applyCommand(state, parseCommand('ls')!)
      expect(result.output).toBe('rw-r--r--  config.txt')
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
      filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
      cwd: '/',
      processes: {},
      env: {},
    })
  })
})
