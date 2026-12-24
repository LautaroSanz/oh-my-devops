import { existsSync } from 'node:fs'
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

  it('has order values that are exactly 1..N with no gaps or duplicates', () => {
    const orders = ROADMAP_NODES.map((n) => n.order).sort((a, b) => a - b)
    expect(orders).toEqual(Array.from({ length: ROADMAP_NODES.length }, (_, i) => i + 1))
  })

  it('does not mutate the original array when sorting', () => {
    const before = ROADMAP_NODES.map((n) => n.id)
    getSortedNodes()
    expect(ROADMAP_NODES.map((n) => n.id)).toEqual(before)
  })

  it('finds a node by id', () => {
    const node = getNodeById('kubernetes')
    expect(node?.title).toBe('Kubernetes')
  })

  it('returns undefined for an unknown id', () => {
    expect(getNodeById('nonexistent')).toBeUndefined()
  })

  it('every node has an available game with a real gameUrl', () => {
    for (const node of ROADMAP_NODES) {
      expect(node.gameStatus).toBe('available')
      expect(node.gameUrl).toMatch(/^\/[a-z]+$/)
    }
  })

  it('every node has at least 2 non-empty demonstrates bullets', () => {
    for (const node of ROADMAP_NODES) {
      expect(node.demonstrates.length).toBeGreaterThanOrEqual(2)
      for (const bullet of node.demonstrates) {
        expect(bullet.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it('every game is served from the monorepo and links to its folder', () => {
    for (const node of ROADMAP_NODES) {
      const game = node.gameUrl!.slice(1)
      expect(existsSync(`games/${game}/package.json`)).toBe(true)
      expect(node.repoUrl).toBe(`https://github.com/LautaroSanz/oh-my-devops/tree/master/games/${game}`)
    }
  })

  it('kubernetes has docs available with non-empty content', () => {
    const node = getNodeById('kubernetes')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })

  it('docker has docs available with non-empty content', () => {
    const node = getNodeById('docker')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })

  it('linux has docs available with non-empty content', () => {
    const node = getNodeById('linux')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })

  it('git has docs available with non-empty content', () => {
    const node = getNodeById('git')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })

  it('networking has docs available with non-empty content', () => {
    const node = getNodeById('networking')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })

  it('helm has docs available with non-empty content', () => {
    const node = getNodeById('helm')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })

  it('cicd has docs available with non-empty content', () => {
    const node = getNodeById('cicd')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })

  it('iac has docs available with non-empty content', () => {
    const node = getNodeById('iac')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })

  it('monitoring has docs available with non-empty content', () => {
    const node = getNodeById('monitoring')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })

  it('cloud has docs available with non-empty content', () => {
    const node = getNodeById('cloud')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })
})
