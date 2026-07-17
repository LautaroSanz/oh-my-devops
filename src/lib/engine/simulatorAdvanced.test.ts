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

describe('applyCommand — autoscale', () => {
  function withDeployment(name: string) {
    let state = createClusterState()
    state = run(state, `kubectl create deployment ${name} --image=api:1.0 --replicas=2`).state
    return state
  }

  it('creates an HPA targeting an existing deployment', () => {
    const state = withDeployment('api')
    const result = run(state, 'kubectl autoscale deployment api --min=2 --max=6 --cpu-percent=75')
    expect(result.error).toBeFalsy()
    const hpa = result.state.namespaces['default'].hpas['api']
    expect(hpa).toEqual({
      name: 'api', namespace: 'default', targetName: 'api',
      minReplicas: 2, maxReplicas: 6, targetCPUPercent: 75,
    })
  })

  it('rejects autoscaling a deployment that does not exist', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl autoscale deployment ghost --min=1 --max=3 --cpu-percent=50')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('rejects a malformed --min/--max/--cpu-percent', () => {
    const state = withDeployment('api')
    const result = run(state, 'kubectl autoscale deployment api --min=oops --max=6 --cpu-percent=75')
    expect(result.error).toBe(true)
  })
})

describe('applyCommand — set resources', () => {
  function withDeployment(name: string) {
    let state = createClusterState()
    state = run(state, `kubectl create deployment ${name} --image=nginx:latest`).state
    return state
  }

  it('sets requests and limits on an existing deployment', () => {
    const state = withDeployment('web')
    const result = run(
      state,
      'kubectl set resources deployment web --requests=cpu=100m,memory=128Mi --limits=cpu=200m,memory=256Mi',
    )
    expect(result.error).toBeFalsy()
    expect(result.output).toBe('deployment.apps/web resource requirements updated')
    expect(result.state.namespaces['default'].deployments['web'].resources).toEqual({
      requests: { cpu: '100m', memory: '128Mi' },
      limits: { cpu: '200m', memory: '256Mi' },
    })
  })

  it('rejects set resources on a deployment that does not exist', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl set resources deployment ghost --requests=cpu=100m,memory=128Mi')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('rejects set resources with neither --requests nor --limits', () => {
    const state = withDeployment('web')
    const result = run(state, 'kubectl set resources deployment web')
    expect(result.error).toBe(true)
  })
})

describe('applyCommand — auth can-i', () => {
  function withRoleAndBinding(roleName: string, subject: string, resources: string[], verbs: string[]) {
    let state = createClusterState()
    state = {
      ...state,
      namespaces: {
        ...state.namespaces,
        default: {
          ...state.namespaces['default'],
          roles: { [roleName]: { name: roleName, namespace: 'default', rules: [{ resources, verbs }] } },
          rolebindings: { [`${roleName}-binding`]: { name: `${roleName}-binding`, namespace: 'default', roleName, subject } },
        },
      },
    }
    return state
  }

  it('says yes when the subject is bound to a role granting the verb+resource', () => {
    const state = withRoleAndBinding('pod-reader', 'jane', ['pods'], ['get', 'list'])
    const result = run(state, 'kubectl auth can-i get pods --as=jane')
    expect(result.error).toBeFalsy()
    expect(result.output).toBe('yes')
  })

  it('says no when the subject has no binding', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl auth can-i get pods --as=jane')
    expect(result.output).toBe('no')
  })

  it('says no when the verb is not granted', () => {
    const state = withRoleAndBinding('pod-reader', 'jane', ['pods'], ['get', 'list'])
    const result = run(state, 'kubectl auth can-i delete pods --as=jane')
    expect(result.output).toBe('no')
  })

  it('errors when --as is missing', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl auth can-i get pods')
    expect(result.error).toBe(true)
  })
})
