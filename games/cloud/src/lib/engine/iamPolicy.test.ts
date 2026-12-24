import { describe, it, expect } from 'vitest'
import { evaluateIamAccess, ROLE_PERMISSIONS } from './iamPolicy'
import type { CloudState } from './cloud'

function emptyState(overrides: Partial<CloudState> = {}): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null, ...overrides }
}

describe('evaluateIamAccess', () => {
  it('denies access when there are no grants at all', () => {
    const state = emptyState()
    expect(evaluateIamAccess(state, 'maria', 'read')).toBe(false)
  })

  it('allows an action covered by a granted role (effect absent = allow)', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
    expect(evaluateIamAccess(state, 'maria', 'read')).toBe(true)
  })

  it('allows an action covered by a role explicitly granted as allow', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'editor', effect: 'allow' }] })
    expect(evaluateIamAccess(state, 'maria', 'write')).toBe(true)
  })

  it('denies an action not covered by any granted role', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
    expect(evaluateIamAccess(state, 'maria', 'write')).toBe(false)
  })

  it('does not leak permissions granted to a different principal', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'admin' }] })
    expect(evaluateIamAccess(state, 'diego', 'read')).toBe(false)
  })

  it('deny overrides a broader allow for the same principal', () => {
    const state = emptyState({
      iamGrants: [
        { principal: 'temp', role: 'viewer' },
        { principal: 'temp', role: 'editor' },
        { principal: 'temp', role: 'editor', effect: 'deny' },
      ],
    })
    expect(evaluateIamAccess(state, 'temp', 'write')).toBe(false)
    expect(evaluateIamAccess(state, 'temp', 'read')).toBe(true)
  })

  it('a deny on a role that does not cover the action does not block an action allowed elsewhere', () => {
    const state = emptyState({
      iamGrants: [
        { principal: 'temp', role: 'admin' },
        { principal: 'temp', role: 'editor', effect: 'deny' },
      ],
    })
    // 'editor' covers read/write, not 'admin' — its deny must not block the 'admin' action granted via the 'admin' role.
    expect(evaluateIamAccess(state, 'temp', 'admin')).toBe(true)
  })

  it('treats an unknown role as having no permissions', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'superuser' }] })
    expect(evaluateIamAccess(state, 'maria', 'read')).toBe(false)
  })

  it('exposes the role catalog', () => {
    expect(ROLE_PERMISSIONS.viewer).toEqual(['read'])
    expect(ROLE_PERMISSIONS.editor).toEqual(['read', 'write'])
    expect(ROLE_PERMISSIONS.admin).toEqual(['read', 'write', 'admin'])
  })
})
