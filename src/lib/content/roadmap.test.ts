import { describe, it, expect } from 'vitest'
import { ROADMAP_NODES, getNodeById, getSortedNodes } from './roadmap'

describe('roadmap content', () => {
  it('has exactly 10 nodes', () => {
    expect(ROADMAP_NODES.length).toBe(10)
  })

  it('has unique ids for every node', () => {
    const ids = ROADMAP_NODES.map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('returns nodes sorted by order', () => {
    const sorted = getSortedNodes()
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].order).toBeGreaterThan(sorted[i - 1].order)
    }
  })

  it('finds a node by id', () => {
    const node = getNodeById('kubernetes')
    expect(node?.title).toBe('Kubernetes')
  })

  it('returns undefined for an unknown id', () => {
    expect(getNodeById('nonexistent')).toBeUndefined()
  })

  it('kubernetes has no available game yet (no web deploy exists)', () => {
    const node = getNodeById('kubernetes')
    expect(node?.gameStatus).toBe('coming-soon')
  })
})
