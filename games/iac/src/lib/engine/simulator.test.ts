import { describe, it, expect } from 'vitest'
import { createIacState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { IacState, ResourceState } from './resources'

function resource(overrides: Partial<ResourceState> = {}): ResourceState {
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

    it('ends with a Terraform-style summary line counting adds and changes', () => {
      const state = stateWith(
        resource({ type: 'instance', name: 'web', status: 'planned' }),
        resource({ type: 'network', name: 'vpc', status: 'drifted', attributes: { cidr: '10.0.0.0/8' }, desiredAttributes: { cidr: '10.0.0.0/16' } }),
      )
      const result = applyCommand(state, parseCommand('iac plan')!)
      expect(result.output).toContain('Plan: 1 to add, 1 to change, 0 to destroy.')
    })

    it('does not append a summary line when there is nothing to plan', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac plan')!)
      expect(result.output).toBe('No changes. Infrastructure is up-to-date.')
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

    it('reports a Terraform-style completion message for a newly-created resource', () => {
      const state = stateWith(resource({ status: 'planned' }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.output).toBe('Apply complete! Resources: 1 added, 0 changed, 0 destroyed.')
    })

    it('fixes drifted resources by copying desiredAttributes', () => {
      const state = stateWith(resource({ status: 'drifted', attributes: { size: 'large' } }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      const applied = result.state.resources['instance.web']
      expect(applied.status).toBe('applied')
      expect(applied.attributes).toEqual({ size: 'small' })
    })

    it('reports a Terraform-style completion message for a fixed drift', () => {
      const state = stateWith(resource({ status: 'drifted', attributes: { size: 'large' } }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.output).toBe('Apply complete! Resources: 0 added, 1 changed, 0 destroyed.')
    })

    it('reports mixed added/changed counts across multiple resources', () => {
      const state = stateWith(
        resource({ type: 'instance', name: 'web', status: 'planned' }),
        resource({ type: 'network', name: 'vpc', status: 'drifted', attributes: { cidr: '10.0.0.0/8' }, desiredAttributes: { cidr: '10.0.0.0/16' } }),
      )
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.output).toBe('Apply complete! Resources: 1 added, 1 changed, 0 destroyed.')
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

    it('reports a Terraform-style completion message', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac destroy instance.web')!)
      expect(result.output).toBe(
        'instance.web: Destruction complete after 0s\n\nDestroy complete! Resources: 1 destroyed.',
      )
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

    it('filters by --module when given', () => {
      const state = stateWith(
        resource({ type: 'instance', name: 'web', status: 'applied', module: 'frontend' }),
        resource({ type: 'database', name: 'main', status: 'applied', module: 'backend' }),
      )
      const result = applyCommand(state, parseCommand('iac state --module frontend')!)
      expect(result.output).toContain('instance.web')
      expect(result.output).not.toContain('database.main')
    })

    it('reports no resources for an empty module filter', () => {
      const state = stateWith(resource({ status: 'applied', module: 'frontend' }))
      const result = applyCommand(state, parseCommand('iac state --module backend')!)
      expect(result.output).toContain('No resources in module')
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

  describe('variables', () => {
    function stateWithVar(
      variables: Record<string, { value: string; allowedValues?: string[] }>,
      ...resources: ResourceState[]
    ): IacState {
      return { ...stateWith(...resources), variables }
    }

    it("var set overwrites a declared variable's value", () => {
      const state = stateWithVar({ size: { value: 'small' } })
      const result = applyCommand(state, parseCommand('iac var set size large')!)
      expect(result.error).toBeUndefined()
      expect(result.state.variables?.size.value).toBe('large')
    })

    it('var set rejects an undeclared variable', () => {
      const state = stateWithVar({})
      const result = applyCommand(state, parseCommand('iac var set size large')!)
      expect(result.error).toBe(true)
    })

    it('var set rejects a value outside allowedValues', () => {
      const state = stateWithVar({ size: { value: 'small', allowedValues: ['small', 'large'] } })
      const result = applyCommand(state, parseCommand('iac var set size huge')!)
      expect(result.error).toBe(true)
    })

    it('var list prints every declared variable', () => {
      const state = stateWithVar({ size: { value: 'small' } })
      const result = applyCommand(state, parseCommand('iac var list')!)
      expect(result.output).toContain('size = small')
    })

    it('var list reports when no variables are declared', () => {
      const state = stateWithVar({})
      const result = applyCommand(state, parseCommand('iac var list')!)
      expect(result.output).toContain('No variables declared.')
    })

    it('apply resolves a ${var.NAME} token in desiredAttributes', () => {
      const state = stateWithVar(
        { size: { value: 'large' } },
        resource({ status: 'planned', desiredAttributes: { size: '${var.size}' } }),
      )
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBeUndefined()
      expect(result.state.resources['instance.web'].attributes.size).toBe('large')
    })

    it('apply errors when a referenced variable is not declared', () => {
      const state = stateWithVar({}, resource({ status: 'planned', desiredAttributes: { size: '${var.size}' } }))
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBe(true)
    })

    it('import resolves variables before comparing desired vs actual attributes', () => {
      const state = stateWithVar(
        { size: { value: 'small' } },
        resource({ status: 'unmanaged', attributes: { size: 'small' }, desiredAttributes: { size: '${var.size}' } }),
      )
      const result = applyCommand(state, parseCommand('iac import instance.web')!)
      expect(result.state.resources['instance.web'].status).toBe('applied')
    })

    it('import errors when a referenced variable is not declared', () => {
      const state = stateWithVar(
        {},
        resource({ status: 'unmanaged', attributes: { size: 'small' }, desiredAttributes: { size: '${var.size}' } }),
      )
      const result = applyCommand(state, parseCommand('iac import instance.web')!)
      expect(result.error).toBe(true)
    })
  })

  describe('workspaces', () => {
    it('workspace new archives the current resources and switches to an empty one', () => {
      const state = stateWith(resource({ status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac workspace new prod')!)
      expect(result.error).toBeUndefined()
      expect(result.state.currentWorkspace).toBe('prod')
      expect(result.state.resources).toEqual({})
      expect(result.state.workspaces?.default['instance.web'].status).toBe('applied')
    })

    it('workspace new rejects a name that already exists', () => {
      const state: IacState = { resources: {}, workspaces: { prod: {} } }
      const result = applyCommand(state, parseCommand('iac workspace new prod')!)
      expect(result.error).toBe(true)
    })

    it('workspace new rejects the current workspace name', () => {
      const state = stateWith(resource())
      const result = applyCommand(state, parseCommand('iac workspace new default')!)
      expect(result.error).toBe(true)
    })

    it('workspace select swaps active and archived resource maps', () => {
      const state: IacState = {
        resources: {},
        currentWorkspace: 'default',
        workspaces: { prod: { 'instance.web': resource({ status: 'applied' }) } },
      }
      const result = applyCommand(state, parseCommand('iac workspace select prod')!)
      expect(result.error).toBeUndefined()
      expect(result.state.currentWorkspace).toBe('prod')
      expect(result.state.resources['instance.web'].status).toBe('applied')
      expect(result.state.workspaces?.default).toEqual({})
      expect(result.state.workspaces?.prod).toBeUndefined()
    })

    it('workspace select errors for an unknown workspace', () => {
      const state = stateWith(resource())
      const result = applyCommand(state, parseCommand('iac workspace select nope')!)
      expect(result.error).toBe(true)
    })

    it('workspace select errors when already in that workspace', () => {
      const state = stateWith(resource())
      const result = applyCommand(state, parseCommand('iac workspace select default')!)
      expect(result.error).toBe(true)
    })

    it('workspace list marks the current workspace and always includes default', () => {
      const state = stateWith(resource())
      const result = applyCommand(state, parseCommand('iac workspace list')!)
      expect(result.output).toContain('* default')
    })

    it('workspace list includes every archived workspace', () => {
      const state: IacState = { resources: {}, currentWorkspace: 'default', workspaces: { prod: {}, staging: {} } }
      const result = applyCommand(state, parseCommand('iac workspace list')!)
      expect(result.output).toContain('* default')
      expect(result.output).toContain('prod')
      expect(result.output).toContain('staging')
    })
  })

  describe('workspace-scoped locking', () => {
    it('a lock does not leak into a brand-new workspace', () => {
      const state: IacState = { ...stateWith(resource()), lock: { holder: 'you' } }
      const result = applyCommand(state, parseCommand('iac workspace new sandbox')!)
      expect(result.error).toBeUndefined()
      expect(result.state.lock).toBeNull()
    })

    it('switching away and back restores that workspace\'s own lock', () => {
      const state: IacState = { ...stateWith(resource()), lock: { holder: 'you' } }
      const afterNew = applyCommand(state, parseCommand('iac workspace new sandbox')!).state
      expect(afterNew.lock).toBeNull()

      const afterBack = applyCommand(afterNew, parseCommand('iac workspace select default')!).state
      expect(afterBack.lock).toEqual({ holder: 'you' })
    })

    it('workspace select archives the outgoing lock before restoring the target\'s', () => {
      let state: IacState = stateWith(resource())
      state = applyCommand(state, parseCommand('iac workspace new prod')!).state
      expect(state.lock).toBeNull()

      state = applyCommand(state, parseCommand('iac state lock')!).state
      expect(state.lock).toEqual({ holder: 'you' })

      state = applyCommand(state, parseCommand('iac workspace select default')!).state
      expect(state.lock).toBeNull()

      state = applyCommand(state, parseCommand('iac workspace select prod')!).state
      expect(state.lock).toEqual({ holder: 'you' })
    })
  })

  describe('state locking', () => {
    it('state lock locks unlocked state as "you"', () => {
      const state = stateWith(resource())
      const result = applyCommand(state, parseCommand('iac state lock')!)
      expect(result.error).toBeUndefined()
      expect(result.state.lock).toEqual({ holder: 'you' })
    })

    it('state lock errors when already locked', () => {
      const state: IacState = { ...stateWith(resource()), lock: { holder: 'you' } }
      const result = applyCommand(state, parseCommand('iac state lock')!)
      expect(result.error).toBe(true)
    })

    it('state unlock releases your own lock without --force', () => {
      const state: IacState = { ...stateWith(resource()), lock: { holder: 'you' } }
      const result = applyCommand(state, parseCommand('iac state unlock')!)
      expect(result.error).toBeUndefined()
      expect(result.state.lock).toBeNull()
    })

    it('state unlock errors when not locked', () => {
      const state = stateWith(resource())
      const result = applyCommand(state, parseCommand('iac state unlock')!)
      expect(result.error).toBe(true)
    })

    it("state unlock requires --force for someone else's lock", () => {
      const state: IacState = { ...stateWith(resource()), lock: { holder: 'ci-pipeline' } }
      const blocked = applyCommand(state, parseCommand('iac state unlock')!)
      expect(blocked.error).toBe(true)

      const forced = applyCommand(state, parseCommand('iac state unlock --force')!)
      expect(forced.error).toBeUndefined()
      expect(forced.state.lock).toBeNull()
    })

    it('apply/destroy/import are blocked while state is locked', () => {
      const locked: IacState = { ...stateWith(resource({ status: 'planned' })), lock: { holder: 'ci-pipeline' } }
      expect(applyCommand(locked, parseCommand('iac apply')!).error).toBe(true)
      expect(applyCommand(locked, parseCommand('iac destroy instance.web')!).error).toBe(true)
      expect(applyCommand(locked, parseCommand('iac import instance.web')!).error).toBe(true)
    })

    it('plan and state stay usable while locked', () => {
      const locked: IacState = { ...stateWith(resource({ status: 'planned' })), lock: { holder: 'ci-pipeline' } }
      expect(applyCommand(locked, parseCommand('iac plan')!).error).toBeUndefined()
      expect(applyCommand(locked, parseCommand('iac state')!).error).toBeUndefined()
    })
  })
})
