import { describe, it, expect } from 'vitest'
import { formatGetTable, formatDescribePod, formatPodAsYaml, formatPodAsJson } from './formatter'
import type { Pod } from './resources'

const testPod: Pod = {
  name: 'nginx',
  namespace: 'default',
  image: 'nginx:latest',
  status: 'Running',
  labels: { app: 'nginx' },
  restarts: 0,
  ready: true,
  createdAt: 0,
}

describe('formatGetTable', () => {
  it('formats a table with aligned columns', () => {
    const rows = [
      { NAME: 'nginx', READY: '1/1', STATUS: 'Running', RESTARTS: '0', AGE: '5m' },
      { NAME: 'web-server-long', READY: '0/1', STATUS: 'CrashLoopBackOff', RESTARTS: '5', AGE: '1h' },
    ]
    const out = formatGetTable(rows, ['NAME', 'READY', 'STATUS', 'RESTARTS', 'AGE'])
    const lines = out.split('\n')
    expect(lines).toHaveLength(3) // header + 2 rows
    expect(lines[0]).toContain('NAME')
    expect(lines[1]).toContain('nginx')
    expect(lines[2]).toContain('CrashLoopBackOff')
  })

  it('returns empty string for empty list', () => {
    const out = formatGetTable([], ['NAME'])
    expect(out).toBe('')
  })

  it('aligns columns so all rows have same column offsets', () => {
    const rows = [
      { NAME: 'a', STATUS: 'Running' },
      { NAME: 'longer-name', STATUS: 'Pending' },
    ]
    const out = formatGetTable(rows, ['NAME', 'STATUS'])
    const lines = out.split('\n')
    // Each line's STATUS value should start at the same column index
    const statusColInHeader = lines[0].indexOf('STATUS')
    const statusColInRow2 = lines[2].indexOf('Pending')
    expect(statusColInRow2).toBe(statusColInHeader)
  })

  it('handles missing column values gracefully', () => {
    const rows = [{ NAME: 'nginx' }]
    const out = formatGetTable(rows, ['NAME', 'READY'])
    expect(out).toContain('NAME')
    expect(out).toContain('nginx')
  })
})

describe('formatDescribePod', () => {
  it('includes pod name, namespace, image, status', () => {
    const out = formatDescribePod(testPod, 300)
    expect(out).toContain('Name:')
    expect(out).toContain('nginx')
    expect(out).toContain('Namespace:')
    expect(out).toContain('default')
    expect(out).toContain('nginx:latest')
    expect(out).toContain('Running')
  })

  it('includes labels section', () => {
    const out = formatDescribePod(testPod, 0)
    expect(out).toContain('Labels:')
    expect(out).toContain('app=nginx')
  })

  it('includes IP address in deterministic format', () => {
    const out1 = formatDescribePod(testPod, 0)
    const out2 = formatDescribePod(testPod, 0)
    // IP should be present
    expect(out1).toMatch(/IP:\s+\d+\.\d+\.\d+\.\d+/)
    // IP should be deterministic (same pod → same IP)
    const ip1 = out1.match(/IP:\s+(\S+)/)?.[1]
    const ip2 = out2.match(/IP:\s+(\S+)/)?.[1]
    expect(ip1).toBe(ip2)
  })

  it('includes container section with image and restart count', () => {
    const out = formatDescribePod(testPod, 0)
    expect(out).toContain('Containers:')
    expect(out).toContain('Restart Count:')
  })

  it('shows correct age from clusterTime - createdAt', () => {
    const pod: Pod = { ...testPod, createdAt: 0 }
    const out = formatDescribePod(pod, 3600)
    expect(out).toContain('Age:')
    expect(out).toContain('1h')
  })
})

describe('formatPodAsYaml', () => {
  it('produces valid YAML-like output', () => {
    const out = formatPodAsYaml(testPod)
    expect(out).toContain('apiVersion: v1')
    expect(out).toContain('kind: Pod')
    expect(out).toContain('name: nginx')
  })

  it('includes metadata section with namespace', () => {
    const out = formatPodAsYaml(testPod)
    expect(out).toContain('metadata:')
    expect(out).toContain('namespace: default')
  })

  it('includes spec section with container image', () => {
    const out = formatPodAsYaml(testPod)
    expect(out).toContain('spec:')
    expect(out).toContain('image: nginx:latest')
  })

  it('includes status phase', () => {
    const out = formatPodAsYaml(testPod)
    expect(out).toContain('status:')
    expect(out).toContain('phase: Running')
  })

  it('includes labels in metadata', () => {
    const out = formatPodAsYaml(testPod)
    expect(out).toContain('labels:')
    expect(out).toContain('app')
  })
})

describe('formatPodAsJson', () => {
  it('produces valid JSON', () => {
    const out = formatPodAsJson(testPod)
    const parsed = JSON.parse(out)
    expect(parsed.kind).toBe('Pod')
    expect(parsed.metadata.name).toBe('nginx')
  })

  it('includes apiVersion field', () => {
    const out = formatPodAsJson(testPod)
    const parsed = JSON.parse(out)
    expect(parsed.apiVersion).toBe('v1')
  })

  it('includes namespace in metadata', () => {
    const out = formatPodAsJson(testPod)
    const parsed = JSON.parse(out)
    expect(parsed.metadata.namespace).toBe('default')
  })

  it('includes labels in metadata', () => {
    const out = formatPodAsJson(testPod)
    const parsed = JSON.parse(out)
    expect(parsed.metadata.labels).toEqual({ app: 'nginx' })
  })

  it('includes containers in spec', () => {
    const out = formatPodAsJson(testPod)
    const parsed = JSON.parse(out)
    expect(parsed.spec.containers).toHaveLength(1)
    expect(parsed.spec.containers[0].image).toBe('nginx:latest')
    expect(parsed.spec.containers[0].name).toBe('nginx')
  })

  it('includes status phase', () => {
    const out = formatPodAsJson(testPod)
    const parsed = JSON.parse(out)
    expect(parsed.status.phase).toBe('Running')
  })

  it('is pretty-printed (indented)', () => {
    const out = formatPodAsJson(testPod)
    expect(out).toContain('\n')
    expect(out).toContain('  ')
  })
})
