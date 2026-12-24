import { describe, it, expect } from 'vitest'
import { countFiles, groupFiles } from './staging'

describe('groupFiles', () => {
  it('agrupa cada archivo en su zona', () => {
    const groups = groupFiles({
      'a.txt': 'untracked',
      'b.txt': 'staged',
      'c.txt': 'committed',
      'd.txt': 'modified',
    })
    const byStatus = new Map(groups.map((g) => [g.status, g.paths]))

    expect(byStatus.get('untracked')).toEqual(['a.txt'])
    expect(byStatus.get('modified')).toEqual(['d.txt'])
    expect(byStatus.get('staged')).toEqual(['b.txt'])
    expect(byStatus.get('committed')).toEqual(['c.txt'])
  })

  it('devuelve las cuatro zonas siempre, en el orden del camino al commit', () => {
    expect(groupFiles({}).map((g) => g.status)).toEqual([
      'untracked',
      'modified',
      'staged',
      'committed',
    ])
  })

  it('ordena los paths alfabéticamente para que la vista no baile', () => {
    const groups = groupFiles({ 'z.txt': 'staged', 'a.txt': 'staged', 'm.txt': 'staged' })

    expect(groups.find((g) => g.status === 'staged')!.paths).toEqual(['a.txt', 'm.txt', 'z.txt'])
  })

  it('ignora estados desconocidos en vez de inventar una zona', () => {
    const groups = groupFiles({ 'a.txt': 'untracked', 'b.txt': 'quien-sabe', 'c.txt': 3 })

    expect(countFiles(groups)).toBe(1)
  })

  it('no explota con entradas nulas o de tipos equivocados', () => {
    expect(() => groupFiles(undefined)).not.toThrow()
    expect(() => groupFiles(null)).not.toThrow()
    expect(() => groupFiles('archivos')).not.toThrow()
    expect(countFiles(groupFiles(null))).toBe(0)
  })

  it('no explota si el record resuelve a un miembro de Object.prototype', () => {
    const basura = ({} as Record<string, unknown>)['constructor']

    expect(countFiles(groupFiles(basura))).toBe(0)
  })
})

describe('countFiles', () => {
  it('suma los archivos de todas las zonas', () => {
    expect(countFiles(groupFiles({ a: 'staged', b: 'staged', c: 'committed' }))).toBe(3)
  })
})
