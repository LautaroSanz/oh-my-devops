import { describe, it, expect } from 'vitest'
import { createIacState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { IacState, ResourceState } from './resources'

function resource(overrides: Partial<ResourceState>): ResourceState {
  return {
    type: 'instance',
    name: 'web',
    attributes: {},
    status: 'planned',
    desiredAttributes: { size: 'small' },
    ...overrides,
  }
}

function stateWith(...resources: ResourceState[]): IacState {
  const map: Record<string, ResourceState> = {}
  for (const r of resources) map[`${r.type}.${r.name}`] = r
  return { resources: map }
}

describe('applyCommand', () => {
  describe('plan', () => {
    it('reports resources that would be created', () => {
      const state = stateWith(resource({ status: 'planned' }))
      const result = applyCommand(state, parseCommand('iac plan')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('instance.web')
      expect(result.output).toContain('+')
    })

    it('reports resources that would be updated when drifted', () => {
      const state = stateWith(resource({ status: 'drifted', attributes: { size: 'large' } }))
      const result = applyCommand(state, parseCommand('iac plan')!)
      expect(result.output).toContain('~')
    })

    it('does not mention unmanaged resources', () => {
      const state = stateWith(resource({ status: 'unmanaged' }))
      const result = applyCommand(state, parseCommand('iac plan')!)
      expect(result.output).not.toContain('instance.web')
    })

    it('never mutates state', () => {
      const state = stateWith(resource({ status: 'planned' }))
      applyCommand(state, parseCommand('iac plan')!)
      expect(state.resources['instance.web'].status).toBe('planned')
    })
  })

  describe('apply', () => {
    it('creates planned resources by copying desiredAttributes', () => {
      const state = stateWith(resource({ status: 'planned' }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      const applied = result.state.resources['instance.web']
      expect(applied.status).toBe('applied')
      expect(applied.attributes).toEqual({ size: 'small' })
    })

    it('fixes drifted resources by copying desiredAttributes', () => {
      const state = stateWith(resource({ status: 'drifted', attributes: { size: 'large' } }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      const applied = result.state.resources['instance.web']
      expect(applied.status).toBe('applied')
      expect(applied.attributes).toEqual({ size: 'small' })
    })

    it('leaves unmanaged resources untouched', () => {
      const state = stateWith(resource({ status: 'unmanaged' }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBe(true)
    })

    it('errors when there is nothing to apply', () => {
      const state = stateWith(resource({ status: 'applied', attributes: { size: 'small' } }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBe(true)
    })

    it('blocks apply when a dependency is unmanaged', () => {
      const state = stateWith(
        resource({ type: 'network', name: 'vpc', status: 'unmanaged', attributes: { cidr: '10.0.0.0/16' }, desiredAttributes: { cidr: '10.0.0.0/16' } }),
        resource({ type: 'instance', name: 'web', status: 'planned', dependsOn: ['network.vpc'] }),
      )
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('instance.web')
    })

    it('applies a resource once its dependency is already applied', () => {
      const state = stateWith(
        resource({ type: 'network', name: 'vpc', status: 'applied' }),
        resource({ type: 'instance', name: 'web', status: 'planned', dependsOn: ['network.vpc'] }),
      )
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBeUndefined()
      expect(result.state.resources['instance.web'].status).toBe('applied')
    })
  })

  describe('destroy', () => {
    it('removes an applied resource', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac destroy instance.web')!)
      expect(result.error).toBeUndefined()
      expect(result.state.resources['instance.web']).toBeUndefined()
    })

    it('errors when the resource does not exist', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac destroy instance.nope')!)
      expect(result.error).toBe(true)
    })

    it('errors when the resource is unmanaged', () => {
      const state = stateWith(resource({ status: 'unmanaged' }))
      const result = applyCommand(state, parseCommand('iac destroy instance.web')!)
      expect(result.error).toBe(true)
    })

    it('blocks destroying a resource that another still depends on', () => {
      const state = stateWith(
        resource({ type: 'network', name: 'vpc', status: 'applied' }),
        resource({ type: 'instance', name: 'web', status: 'applied', dependsOn: ['network.vpc'] }),
      )
      const result = applyCommand(state, parseCommand('iac destroy network.vpc')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('instance.web')
    })

    it('allows destroying a resource once its dependent is gone', () => {
      const state = stateWith(resource({ type: 'network', name: 'vpc', status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac destroy network.vpc')!)
      expect(result.error).toBeUndefined()
    })
  })

  describe('state', () => {
    it('lists every resource with its status', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac state')!)
      expect(result.output).toContain('instance.web')
      expect(result.output).toContain('applied')
    })
  })

  describe('show', () => {
    it('shows a resource attributes and status', () => {
      const state = stateWith(resource({ status: 'applied', attributes: { size: 'small' } }))
      const result = applyCommand(state, parseCommand('iac show instance.web')!)
      expect(result.output).toContain('applied')
      expect(result.output).toContain('size')
    })

    it('errors when the resource does not exist', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac show instance.nope')!)
      expect(result.error).toBe(true)
    })
  })

  describe('import', () => {
    it('marks a matching unmanaged resource as applied', () => {
      const state = stateWith(resource({ status: 'unmanaged', attributes: { size: 'small' }, desiredAttributes: { size: 'small' } }))
      const result = applyCommand(state, parseCommand('iac import instance.web')!)
      expect(result.state.resources['instance.web'].status).toBe('applied')
    })

    it('marks a non-matching unmanaged resource as drifted', () => {
      const state = stateWith(resource({ status: 'unmanaged', attributes: { size: 'large' }, desiredAttributes: { size: 'small' } }))
      const result = applyCommand(state, parseCommand('iac import instance.web')!)
      expect(result.state.resources['instance.web'].status).toBe('drifted')
    })

    it('errors when the resource is already managed', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac import instance.web')!)
      expect(result.error).toBe(true)
    })

    it('errors when the resource does not exist', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac import instance.nope')!)
      expect(result.error).toBe(true)
    })
  })

  it('createIacState returns an empty resource map', () => {
    expect(createIacState()).toEqual({ resources: {} })
  })
})
