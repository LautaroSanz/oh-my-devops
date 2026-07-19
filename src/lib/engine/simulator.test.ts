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
    it('lists every instance with its zone, size and upper-cased status', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance list')!)
      expect(result.output).toContain('web')
      expect(result.output).toContain('us-east1')
      expect(result.output).toContain('small')
      expect(result.output).toContain('RUNNING')
    })

    it('renders a header row above the instance rows', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance list')!)
      const [header, ...rows] = result.output.split('\n')
      expect(header).toContain('NAME')
      expect(header).toContain('ZONE')
      expect(header).toContain('SIZE')
      expect(header).toContain('STATUS')
      expect(rows).toHaveLength(1)
    })

    it('does not change the underlying stored status, only the rendered column', () => {
      const state = stateWith({ instances: { web: instance({ status: 'stopped' }) } })
      const result = applyCommand(state, parseCommand('cloud instance list')!)
      expect(result.output).toContain('STOPPED')
      expect(result.state.instances['web'].status).toBe('stopped')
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

    it('succeeds when only a deny grant exists for that exact principal/role (re-granting after a deny)', () => {
      const state = stateWith({ iamGrants: [{ principal: 'maria', role: 'admin', effect: 'deny' }] })
      const result = applyCommand(state, parseCommand('cloud iam grant maria admin')!)
      expect(result.error).toBeUndefined()
      expect(result.state.iamGrants).toEqual([
        { principal: 'maria', role: 'admin', effect: 'deny' },
        { principal: 'maria', role: 'admin' },
      ])
    })

    it('errors when the role is not a known role', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam grant maria superadmin')!)
      expect(result.error).toBe(true)
      expect(result.state.iamGrants).toEqual([])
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

  describe('storage set-class', () => {
    it('sets the storage class on an existing bucket', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage set-class data archive')!)
      expect(result.error).toBeUndefined()
      expect(result.state.buckets['data'].storageClass).toBe('archive')
    })

    it('errors when the name or class is missing', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage set-class data')!)
      expect(result.error).toBe(true)
    })

    it('errors when the bucket does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud storage set-class data archive')!)
      expect(result.error).toBe(true)
    })

    it('errors when the class is not a known storage class', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage set-class data glacier')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      applyCommand(state, parseCommand('cloud storage set-class data archive')!)
      expect(state.buckets['data'].storageClass).toBeUndefined()
    })
  })

  describe('storage lifecycle', () => {
    it('schedules a lifecycle rule on an existing bucket', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage lifecycle data 2 coldline')!)
      expect(result.error).toBeUndefined()
      expect(result.state.buckets['data'].lifecycleRule).toEqual({ targetClass: 'coldline', ticksRemaining: 2 })
    })

    it('errors when the name, ticks or class is missing', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage lifecycle data 2')!)
      expect(result.error).toBe(true)
    })

    it('errors when the bucket does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud storage lifecycle data 2 coldline')!)
      expect(result.error).toBe(true)
    })

    it('errors when ticks is not positive', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage lifecycle data 0 coldline')!)
      expect(result.error).toBe(true)
    })

    it('errors when the target class is not a known storage class', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage lifecycle data 2 glacier')!)
      expect(result.error).toBe(true)
    })

    it('overwrites a previously scheduled rule', () => {
      const state = stateWith({
        buckets: { data: { name: 'data', region: 'us-east1', lifecycleRule: { targetClass: 'nearline', ticksRemaining: 5 } } },
      })
      const result = applyCommand(state, parseCommand('cloud storage lifecycle data 1 archive')!)
      expect(result.state.buckets['data'].lifecycleRule).toEqual({ targetClass: 'archive', ticksRemaining: 1 })
    })
  })

  describe('clock tick', () => {
    it('decrements ticksRemaining without transitioning yet', () => {
      const state = stateWith({
        buckets: { data: { name: 'data', region: 'us-east1', lifecycleRule: { targetClass: 'archive', ticksRemaining: 2 } } },
      })
      const result = applyCommand(state, parseCommand('cloud clock tick')!)
      expect(result.error).toBeUndefined()
      expect(result.state.buckets['data'].lifecycleRule).toEqual({ targetClass: 'archive', ticksRemaining: 1 })
      expect(result.state.buckets['data'].storageClass).toBeUndefined()
    })

    it('applies the transition and clears the rule once ticksRemaining reaches zero', () => {
      const state = stateWith({
        buckets: { data: { name: 'data', region: 'us-east1', lifecycleRule: { targetClass: 'archive', ticksRemaining: 1 } } },
      })
      const result = applyCommand(state, parseCommand('cloud clock tick')!)
      expect(result.state.buckets['data'].storageClass).toBe('archive')
      expect(result.state.buckets['data'].lifecycleRule).toBeUndefined()
    })

    it('does not reapply a rule once it has already fired', () => {
      let state = stateWith({
        buckets: { data: { name: 'data', region: 'us-east1', lifecycleRule: { targetClass: 'archive', ticksRemaining: 1 } } },
      })
      state = applyCommand(state, parseCommand('cloud clock tick')!).state
      const result = applyCommand(state, parseCommand('cloud clock tick')!)
      expect(result.state.buckets['data'].storageClass).toBe('archive')
      expect(result.state.buckets['data'].lifecycleRule).toBeUndefined()
    })

    it('leaves buckets without a lifecycle rule untouched', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud clock tick')!)
      expect(result.state.buckets['data']).toEqual({ name: 'data', region: 'us-east1' })
    })

    it('never mutates state', () => {
      const state = stateWith({
        buckets: { data: { name: 'data', region: 'us-east1', lifecycleRule: { targetClass: 'archive', ticksRemaining: 1 } } },
      })
      applyCommand(state, parseCommand('cloud clock tick')!)
      expect(state.buckets['data'].lifecycleRule).toEqual({ targetClass: 'archive', ticksRemaining: 1 })
    })
  })

  describe('instance resize', () => {
    it('resizes an existing instance', () => {
      const state = stateWith({ instances: { web: instance({ size: 'small' }) } })
      const result = applyCommand(state, parseCommand('cloud instance resize web medium')!)
      expect(result.error).toBeUndefined()
      expect(result.state.instances['web'].size).toBe('medium')
    })

    it('errors when the name or size is missing', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance resize web')!)
      expect(result.error).toBe(true)
    })

    it('errors when the instance does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance resize web medium')!)
      expect(result.error).toBe(true)
    })

    it('errors when the size is not a known size', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance resize web huge')!)
      expect(result.error).toBe(true)
    })

    it('preserves the rest of the instance unchanged', () => {
      const state = stateWith({ instances: { web: instance({ zone: 'us-west1', status: 'stopped' }) } })
      const result = applyCommand(state, parseCommand('cloud instance resize web large')!)
      expect(result.state.instances['web']).toEqual({ name: 'web', zone: 'us-west1', size: 'large', status: 'stopped' })
    })

    it('never mutates state', () => {
      const state = stateWith({ instances: { web: instance({ size: 'small' }) } })
      applyCommand(state, parseCommand('cloud instance resize web medium')!)
      expect(state.instances['web'].size).toBe('small')
    })
  })

  describe('cost estimate', () => {
    it('reports the estimated hourly cost', () => {
      const state = stateWith({ instances: { web: instance({ size: 'small', status: 'running' }) } })
      const result = applyCommand(state, parseCommand('cloud cost estimate')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('1.00')
    })

    it('is a read-only command', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud cost estimate')!)
      expect(result.state).toEqual(state)
    })
  })

  describe('load set', () => {
    it('sets the synthetic load', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud load set 60')!)
      expect(result.error).toBeUndefined()
      expect(result.state.load).toBe(60)
    })

    it('errors when the value is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud load set')!)
      expect(result.error).toBe(true)
    })

    it('errors when the value is out of range', () => {
      const state = stateWith()
      expect(applyCommand(state, parseCommand('cloud load set -1')!).error).toBe(true)
      expect(applyCommand(state, parseCommand('cloud load set 101')!).error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud load set 60')!)
      expect(state.load).toBeUndefined()
    })
  })

  describe('clock tick (autoscale recommendation)', () => {
    it('recommends min instances at 0% load', () => {
      const state = stateWith({ autoscale: { min: 2, max: 10 }, load: 0 })
      const result = applyCommand(state, parseCommand('cloud clock tick')!)
      expect(result.state.autoscale?.currentInstances).toBe(2)
    })

    it('recommends max instances at 100% load', () => {
      const state = stateWith({ autoscale: { min: 2, max: 10 }, load: 100 })
      const result = applyCommand(state, parseCommand('cloud clock tick')!)
      expect(result.state.autoscale?.currentInstances).toBe(10)
    })

    it('recommends a rounded midpoint at 50% load', () => {
      const state = stateWith({ autoscale: { min: 2, max: 10 }, load: 50 })
      const result = applyCommand(state, parseCommand('cloud clock tick')!)
      expect(result.state.autoscale?.currentInstances).toBe(6)
    })

    it('does not compute a recommendation when load is unset', () => {
      const state = stateWith({ autoscale: { min: 2, max: 10 } })
      const result = applyCommand(state, parseCommand('cloud clock tick')!)
      expect(result.state.autoscale?.currentInstances).toBeUndefined()
    })

    it('does nothing when autoscale is not configured', () => {
      const state = stateWith({ load: 50 })
      const result = applyCommand(state, parseCommand('cloud clock tick')!)
      expect(result.state.autoscale).toBeNull()
    })

    it('recomputes fresh (not cumulatively) across repeated ticks with unchanged load', () => {
      let state = stateWith({ autoscale: { min: 2, max: 10 }, load: 50 })
      state = applyCommand(state, parseCommand('cloud clock tick')!).state
      state = applyCommand(state, parseCommand('cloud clock tick')!).state
      expect(state.autoscale?.currentInstances).toBe(6)
    })
  })

  describe('iam deny', () => {
    it('adds a new deny grant', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam deny maria admin')!)
      expect(result.error).toBeUndefined()
      expect(result.state.iamGrants).toEqual([{ principal: 'maria', role: 'admin', effect: 'deny' }])
    })

    it('errors when the principal or role is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam deny maria')!)
      expect(result.error).toBe(true)
    })

    it('errors when that exact deny grant already exists', () => {
      const state = stateWith({ iamGrants: [{ principal: 'maria', role: 'admin', effect: 'deny' }] })
      const result = applyCommand(state, parseCommand('cloud iam deny maria admin')!)
      expect(result.error).toBe(true)
    })

    it('does not conflict with an existing allow grant for the same principal/role', () => {
      const state = stateWith({ iamGrants: [{ principal: 'maria', role: 'admin' }] })
      const result = applyCommand(state, parseCommand('cloud iam deny maria admin')!)
      expect(result.error).toBeUndefined()
      expect(result.state.iamGrants).toEqual([
        { principal: 'maria', role: 'admin' },
        { principal: 'maria', role: 'admin', effect: 'deny' },
      ])
    })

    it('errors when the role is not a known role', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam deny maria superadmin')!)
      expect(result.error).toBe(true)
      expect(result.state.iamGrants).toEqual([])
    })

    it('never mutates state', () => {
      const state = stateWith()
      applyCommand(state, parseCommand('cloud iam deny maria admin')!)
      expect(state.iamGrants).toEqual([])
    })
  })

  describe('iam check', () => {
    it('reports CAN when the principal has access', () => {
      const state = stateWith({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
      const result = applyCommand(state, parseCommand('cloud iam check maria read')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('CAN')
    })

    it('reports CANNOT when the principal lacks access', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam check maria read')!)
      expect(result.output).toContain('CANNOT')
    })

    it('is a read-only command', () => {
      const state = stateWith({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
      const result = applyCommand(state, parseCommand('cloud iam check maria read')!)
      expect(result.state).toEqual(state)
    })

    it('errors when the principal or action is missing', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud iam check maria')!)
      expect(result.error).toBe(true)
    })
  })

  describe('instance tag', () => {
    it('tags an existing instance', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance tag web team payments')!)
      expect(result.error).toBeUndefined()
      expect(result.state.instances['web'].tags).toEqual({ team: 'payments' })
    })

    it('adds a second tag alongside an existing one', () => {
      const state = stateWith({ instances: { web: { ...instance(), tags: { team: 'payments' } } } })
      const result = applyCommand(state, parseCommand('cloud instance tag web env prod')!)
      expect(result.state.instances['web'].tags).toEqual({ team: 'payments', env: 'prod' })
    })

    it('overwrites an existing tag with the same key', () => {
      const state = stateWith({ instances: { web: { ...instance(), tags: { team: 'payments' } } } })
      const result = applyCommand(state, parseCommand('cloud instance tag web team billing')!)
      expect(result.state.instances['web'].tags).toEqual({ team: 'billing' })
    })

    it('errors when the instance does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud instance tag web team payments')!)
      expect(result.error).toBe(true)
    })

    it('errors when the key or value is missing', () => {
      const state = stateWith({ instances: { web: instance() } })
      const result = applyCommand(state, parseCommand('cloud instance tag web team')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ instances: { web: instance() } })
      applyCommand(state, parseCommand('cloud instance tag web team payments')!)
      expect(state.instances['web'].tags).toBeUndefined()
    })
  })

  describe('storage tag', () => {
    it('tags an existing bucket', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage tag data team payments')!)
      expect(result.error).toBeUndefined()
      expect(result.state.buckets['data'].tags).toEqual({ team: 'payments' })
    })

    it('errors when the bucket does not exist', () => {
      const state = stateWith()
      const result = applyCommand(state, parseCommand('cloud storage tag data team payments')!)
      expect(result.error).toBe(true)
    })

    it('errors when the key or value is missing', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      const result = applyCommand(state, parseCommand('cloud storage tag data team')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ buckets: { data: { name: 'data', region: 'us-east1' } } })
      applyCommand(state, parseCommand('cloud storage tag data team payments')!)
      expect(state.buckets['data'].tags).toBeUndefined()
    })
  })

  it('createCloudState returns an empty state', () => {
    expect(createCloudState()).toEqual({ instances: {}, buckets: {}, iamGrants: [], autoscale: null })
  })
})
