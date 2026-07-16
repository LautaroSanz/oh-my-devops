import { describe, it, expect } from 'vitest'
import { createCloudState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { CloudState, InstanceState } from './cloud'

function instance(overrides: Partial<InstanceState> = {}): InstanceState {
  return { name: 'web', zone: 'us-east1', size: 'small', status: 'running', ...overrides }
}

function stateWith(overrides: Partial<CloudState> = {}): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null, ...overrides }
}

describe('applyCommand', () => {
  describe('instance create', () => {
    it('creates a new running instance with the default size', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance create web us-east1')!)
      expect(result.error).toBeUndefined()
      expect(result.state.instances['web']).toEqual({ name: 'web', zone: 'us-east1', size: 'small', status: 'running' })
    })

    it('errors when the name or zone is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance create web')!)
      expect(result.error).toBe(true)
    })

    it('errors when an instance with that name already exists', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance create web us-west1')!)
      expect(result.error).toBe(true)
    })

    it('errors when an instance with that name already exists, even if stopped', () => {
      const state = stateWith({ instances: { web: instance({ status: 'stopped' }) } })
      const result = applyCommand(state, parseCommand('cloud instance create web us-west1')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud instance create web us-east1')!)
      expect(state.instances['web']).toBeUndefined()
    })
  })

  describe('instance stop', () => {
    it('marks a running instance as stopped', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance stop web')!)
      expect(result.error).toBeUndefined()
      expect(result.state.instances['web'].status).toBe('stopped')
    })

    it('errors when the name is missing', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance stop')!)
      expect(result.error).toBe(true)
    })

    it('errors when the instance does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance stop web')!)
      expect(result.error).toBe(true)
    })

    it('errors when the instance is already stopped', () => {
      const state = stateWith({ instances: { web: instance({ status: 'stopped' }) } })
      const result = applyCommand(state, parseCommand('cloud instance stop web')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ instances: { web: instance() } })
      applyCommand(state, parseCommand('cloud instance stop web')!)
      expect(state.instances['web'].status).toBe('running')
    })
  })

  describe('instance list', () => {
    it('lists every instance with its zone, size and status', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance list')!)
      expect(result.output).toContain('web')
      expect(result.output).toContain('us-east1')
      expect(result.output).toContain('small')
      expect(result.output).toContain('running')
    })

    it('reports when there are no instances', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance list')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('No instances created.')
    })
  })

  describe('storage create', () => {
    it('creates a new bucket', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud storage create data us-east1')!)
      expect(result.error).toBeUndefined()
      expect(result.state.buckets['data']).toEqual({ name: 'data', region: 'us-east1' })
    })

    it('errors when the name or region is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud storage create data')!)
      expect(result.error).toBe(true)
    })

    it('errors when a bucket with that name already exists', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage create data us-west1')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud storage create data us-east1')!)
      expect(state.buckets['data']).toBeUndefined()
    })
  })

  describe('iam grant', () => {
    it('adds a new grant', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam grant maria viewer')!)
      expect(result.error).toBeUndefined()
      expect(result.state.iamGrants).toEqual([{ principal: 'maria', role: 'viewer' }])
    })

    it('errors when the principal or role is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam grant maria')!)
      expect(result.error).toBe(true)
    })

    it('allows granting a different role to the same principal', () => {
      const state = stateWith({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
      const result = applyCommand(state, parseCommand('cloud iam grant maria editor')!)
      expect(result.error).toBeUndefined()
      expect(result.state.iamGrants).toEqual([
        { principal: 'maria', role: 'viewer' },
        { principal: 'maria', role: 'editor' },
      ])
    })

    it('errors when that exact grant already exists', () => {
      const state = stateWith({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
      const result = applyCommand(state, parseCommand('cloud iam grant maria viewer')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud iam grant maria viewer')!)
      expect(state.iamGrants).toEqual([])
    })
  })

  describe('autoscale set', () => {
    it('sets the autoscale config', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud autoscale set 2 5')!)
      expect(result.error).toBeUndefined()
      expect(result.state.autoscale).toEqual({ min: 2, max: 5 })
    })

    it('overwrites a previous autoscale config', () => {
      const state = stateWith({ autoscale: { min: 1, max: 3 } })
      const result = applyCommand(state, parseCommand('cloud autoscale set 2 5')!)
      expect(result.error).toBeUndefined()
      expect(result.state.autoscale).toEqual({ min: 2, max: 5 })
    })

    it('errors when min or max is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud autoscale set 2')!)
      expect(result.error).toBe(true)
    })

    it('errors when min is greater than max', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud autoscale set 5 2')!)
      expect(result.error).toBe(true)
    })

    it('errors when min or max is negative', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud autoscale set -1 5')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud autoscale set 2 5')!)
      expect(state.autoscale).toBeNull()
    })
  })

  it('createCloudState returns an empty state', () => {
    expect(createCloudState()).toEqual({ instances: {}, buckets: {}, iamGrants: [], autoscale: null })
  })
})
