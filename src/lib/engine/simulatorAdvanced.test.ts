import { describe, it, expect } from 'vitest'
import { createClusterState, applyCommand } from './simulator'
import { parseCommand } from './parser'

function run(state: ReturnType<typeof createClusterState>, command: string) {
  const parsed = parseCommand(command)
  if (!parsed) throw new Error(`failed to parse: ${command}`)
  return applyCommand(state, parsed)
}

describe('applyCommand — generic dispatch for advanced resource kinds', () => {
  it('returns "No resources found" for get on an empty jobs collection', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl get jobs')
    expect(result.output).toBe('No resources found in default namespace.')
    expect(result.error).toBeFalsy()
  })

  it('returns NotFound for get on a missing named hpa', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl get hpa missing-one')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('returns NotFound for delete on a missing networkpolicy', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl delete networkpolicy missing-one')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('rejects an unrecognized resource type the same way as before', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl get bogus-kind')
    expect(result.error).toBe(true)
    expect(result.output).toContain("doesn't have a resource type")
  })
})
