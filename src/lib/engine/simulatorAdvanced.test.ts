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

describe('applyCommand — jobs and cronjobs', () => {
  it('creates a job that completes immediately (deterministic engine)', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl create job cleanup-job --image=busybox')
    expect(result.error).toBeFalsy()
    expect(result.output).toBe('job.batch/cleanup-job created')
    const job = result.state.namespaces['default'].jobs['cleanup-job']
    expect(job).toEqual({
      name: 'cleanup-job', namespace: 'default', image: 'busybox',
      command: undefined, status: 'Complete', completions: 1, labels: { job: 'cleanup-job' },
    })
  })

  it('rejects creating a job without --image', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl create job cleanup-job')
    expect(result.error).toBe(true)
  })

  it('rejects creating a job that already exists', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup-job --image=busybox').state
    const result = run(state, 'kubectl create job cleanup-job --image=busybox')
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('creates a cronjob with a schedule', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl create cronjob nightly-backup --image=backup-agent:latest --schedule="0 2 * * *"')
    expect(result.error).toBeFalsy()
    expect(result.output).toBe('cronjob.batch/nightly-backup created')
    const cronjob = result.state.namespaces['default'].cronjobs['nightly-backup']
    expect(cronjob).toEqual({
      name: 'nightly-backup', namespace: 'default', image: 'backup-agent:latest',
      schedule: '0 2 * * *', command: undefined, labels: { 'cron-job': 'nightly-backup' },
    })
  })

  it('rejects creating a cronjob without --schedule', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl create cronjob nightly-backup --image=backup-agent:latest')
    expect(result.error).toBe(true)
  })

  it('a created job is visible via generic get', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup-job --image=busybox').state
    const result = run(state, 'kubectl get jobs')
    expect(result.output).toContain('cleanup-job')
  })
})
