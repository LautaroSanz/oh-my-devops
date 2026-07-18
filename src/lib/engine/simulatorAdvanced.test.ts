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

  it('describes a job after creating it', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup-job --image=busybox').state
    const result = run(state, 'kubectl describe job cleanup-job')
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('Name:         cleanup-job')
    expect(result.output).toContain('Namespace:    default')
    expect(result.output).toContain('Image:        busybox')
    expect(result.output).toContain('Status:       Complete')
    expect(result.output).toContain('Completions:  1')
  })

  it('returns NotFound for describe on a missing job', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl describe job missing-job')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('shows real AGE for a generic-dispatch kind', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup --image=busybox').state
    state = run(state, 'kubectl create namespace unrelated').state
    const result = run(state, 'kubectl get jobs')
    expect(result.output).toContain('30s')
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
      createdAt: 30,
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
      createdAt: 30,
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

  it('stamps createdAt on a created job', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup --image=busybox').state
    expect(state.namespaces['default'].jobs['cleanup'].createdAt).toBe(30)
  })

  it('stamps createdAt on a created cronjob', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create cronjob nightly --image=backup:latest --schedule="0 2 * * *"').state
    expect(state.namespaces['default'].cronjobs['nightly'].createdAt).toBe(30)
  })
})

describe('applyCommand — delete stays wired for jobs/cronjobs after get/describe graduation', () => {
  it('deletes a job and removes it from state', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup-job --image=busybox').state
    expect(state.namespaces['default'].jobs['cleanup-job']).toBeDefined()

    const result = run(state, 'kubectl delete job cleanup-job')

    expect(result.error).toBeFalsy()
    expect(result.output).toBe('jobs "cleanup-job" deleted')
    expect(result.state.namespaces['default'].jobs['cleanup-job']).toBeUndefined()
  })

  it('deletes a cronjob and removes it from state', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create cronjob nightly-backup --image=backup-agent:latest --schedule="0 2 * * *"').state
    expect(state.namespaces['default'].cronjobs['nightly-backup']).toBeDefined()

    const result = run(state, 'kubectl delete cronjob nightly-backup')

    expect(result.error).toBeFalsy()
    expect(result.output).toBe('cronjobs "nightly-backup" deleted')
    expect(result.state.namespaces['default'].cronjobs['nightly-backup']).toBeUndefined()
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
      createdAt: 60,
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

  it('rejects autoscaling a non-deployment resource', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl autoscale statefulset foo --min=1 --max=3 --cpu-percent=50')
    expect(result.error).toBe(true)
    expect(result.output).toContain('autoscale is not supported for')
  })

  it('rejects autoscaling a deployment that already has an HPA', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment api --image=api:1.0').state
    state = run(state, 'kubectl autoscale deployment api --min=1 --max=3 --cpu-percent=50').state
    const result = run(state, 'kubectl autoscale deployment api --min=2 --max=6 --cpu-percent=75')
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('stamps createdAt on a created hpa', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment api --image=api:1.0').state
    state = run(state, 'kubectl autoscale deployment api --min=1 --max=3 --cpu-percent=50').state
    expect(state.namespaces['default'].hpas['api'].createdAt).toBe(60)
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
          roles: { [roleName]: { name: roleName, namespace: 'default', rules: [{ resources, verbs }], createdAt: 0 } },
          rolebindings: { [`${roleName}-binding`]: { name: `${roleName}-binding`, namespace: 'default', roleName, subject, createdAt: 0 } },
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

describe('applyCommand — apply -f advanced kinds', () => {
  function runApply(manifestFile: string, manifestText: string) {
    const state = createClusterState()
    const parsed = parseCommand(`kubectl apply -f ${manifestFile}`)
    if (!parsed) throw new Error('failed to parse apply command')
    return applyCommand(state, parsed, { [manifestFile]: manifestText })
  }

  it('applies a DaemonSet manifest', () => {
    const result = runApply('daemonset.yaml', [
      'apiVersion: apps/v1',
      'kind: DaemonSet',
      'metadata:',
      '  name: log-agent',
      '  labels:',
      '    app: log-agent',
      'spec:',
      '  selector:',
      '    matchLabels:',
      '      app: log-agent',
      '  template:',
      '    metadata:',
      '      labels:',
      '        app: log-agent',
      '    spec:',
      '      containers:',
      '      - name: log-agent',
      '        image: fluentd:latest',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].daemonsets['log-agent'].image).toBe('fluentd:latest')
  })

  it('stamps createdAt on an applied daemonset', () => {
    const result = runApply('daemonset.yaml', [
      'apiVersion: apps/v1', 'kind: DaemonSet', 'metadata:', '  name: log-agent',
      'spec:', '  template:', '    spec:', '      containers:', '      - name: log-agent', '        image: fluentd:latest', '',
    ].join('\n'))
    expect(result.state.namespaces['default'].daemonsets['log-agent'].createdAt).toBe(30)
  })

  it('applies a StatefulSet manifest', () => {
    const result = runApply('statefulset.yaml', [
      'apiVersion: apps/v1',
      'kind: StatefulSet',
      'metadata:',
      '  name: db',
      'spec:',
      '  serviceName: db',
      '  replicas: 3',
      '  selector:',
      '    matchLabels:',
      '      app: db',
      '  template:',
      '    metadata:',
      '      labels:',
      '        app: db',
      '    spec:',
      '      containers:',
      '      - name: db',
      '        image: postgres:16',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    const sts = result.state.namespaces['default'].statefulsets['db']
    expect(sts.replicas).toBe(3)
    expect(sts.serviceName).toBe('db')
  })

  it('stamps createdAt on an applied statefulset', () => {
    const result = runApply('statefulset.yaml', [
      'apiVersion: apps/v1',
      'kind: StatefulSet',
      'metadata:',
      '  name: db',
      'spec:',
      '  serviceName: db',
      '  replicas: 3',
      '  selector:',
      '    matchLabels:',
      '      app: db',
      '  template:',
      '    metadata:',
      '      labels:',
      '        app: db',
      '    spec:',
      '      containers:',
      '      - name: db',
      '        image: postgres:16',
      '',
    ].join('\n'))
    expect(result.state.namespaces['default'].statefulsets['db'].createdAt).toBe(30)
  })

  it('applies a default-deny NetworkPolicy (no ingress rules)', () => {
    const result = runApply('deny.yaml', [
      'apiVersion: networking.k8s.io/v1',
      'kind: NetworkPolicy',
      'metadata:',
      '  name: default-deny',
      'spec:',
      '  podSelector: {}',
      '  policyTypes:',
      '  - Ingress',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    const np = result.state.namespaces['default'].networkpolicies['default-deny']
    expect(np.policyTypes).toEqual(['Ingress'])
    expect(np.allowFrom).toBeUndefined()
  })

  it('applies a NetworkPolicy that allows a specific selector', () => {
    const result = runApply('allow.yaml', [
      'apiVersion: networking.k8s.io/v1',
      'kind: NetworkPolicy',
      'metadata:',
      '  name: allow-frontend',
      'spec:',
      '  podSelector:',
      '    matchLabels:',
      '      app: backend',
      '  policyTypes:',
      '  - Ingress',
      '  ingress:',
      '  - from:',
      '    - podSelector:',
      '        matchLabels:',
      '          app: frontend',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    const np = result.state.namespaces['default'].networkpolicies['allow-frontend']
    expect(np.allowFrom).toEqual([{ app: 'frontend' }])
  })

  it('stamps createdAt on an applied networkpolicy', () => {
    const result = runApply('deny.yaml', [
      'apiVersion: networking.k8s.io/v1',
      'kind: NetworkPolicy',
      'metadata:',
      '  name: default-deny',
      'spec:',
      '  podSelector: {}',
      '  policyTypes:',
      '  - Ingress',
      '',
    ].join('\n'))
    expect(result.state.namespaces['default'].networkpolicies['default-deny'].createdAt).toBe(30)
  })

  it('applies a Role manifest', () => {
    const result = runApply('role.yaml', [
      'apiVersion: rbac.authorization.k8s.io/v1',
      'kind: Role',
      'metadata:',
      '  name: pod-reader',
      'rules:',
      '- resources: ["pods"]',
      '  verbs: ["get", "list"]',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].roles['pod-reader'].rules).toEqual([{ resources: ['pods'], verbs: ['get', 'list'] }])
  })

  it('stamps createdAt on an applied role', () => {
    const result = runApply('role.yaml', [
      'apiVersion: rbac.authorization.k8s.io/v1',
      'kind: Role',
      'metadata:',
      '  name: pod-reader',
      'rules:',
      '- resources: ["pods"]',
      '  verbs: ["get", "list"]',
      '',
    ].join('\n'))
    expect(result.state.namespaces['default'].roles['pod-reader'].createdAt).toBe(30)
  })

  it('applies a RoleBinding manifest', () => {
    const result = runApply('rolebinding.yaml', [
      'apiVersion: rbac.authorization.k8s.io/v1',
      'kind: RoleBinding',
      'metadata:',
      '  name: read-pods-binding',
      'subjects:',
      '- kind: User',
      '  name: jane',
      'roleRef:',
      '  kind: Role',
      '  name: pod-reader',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].rolebindings['read-pods-binding']).toEqual({
      name: 'read-pods-binding', namespace: 'default', roleName: 'pod-reader', subject: 'jane', createdAt: 30,
    })
  })

  it('stamps createdAt on an applied rolebinding', () => {
    const result = runApply('rolebinding.yaml', [
      'apiVersion: rbac.authorization.k8s.io/v1',
      'kind: RoleBinding',
      'metadata:',
      '  name: read-pods-binding',
      'subjects:',
      '- kind: User',
      '  name: jane',
      'roleRef:',
      '  kind: Role',
      '  name: pod-reader',
      '',
    ].join('\n'))
    expect(result.state.namespaces['default'].rolebindings['read-pods-binding'].createdAt).toBe(30)
  })

  it('applies a Deployment manifest with liveness and readiness probes', () => {
    const result = runApply('webapp.yaml', [
      'apiVersion: apps/v1',
      'kind: Deployment',
      'metadata:',
      '  name: webapp',
      'spec:',
      '  replicas: 2',
      '  template:',
      '    spec:',
      '      containers:',
      '      - name: webapp',
      '        image: webapp:1.0',
      '        livenessProbe:',
      '          httpGet:',
      '            path: /healthz',
      '          initialDelaySeconds: 15',
      '        readinessProbe:',
      '          httpGet:',
      '            path: /ready',
      '          initialDelaySeconds: 5',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    const deploy = result.state.namespaces['default'].deployments['webapp']
    expect(deploy.probes).toEqual({
      liveness: { path: '/healthz', initialDelaySeconds: 15 },
      readiness: { path: '/ready', initialDelaySeconds: 5 },
    })
  })
})

describe('applyCommand — replicasets (joins generic dispatch)', () => {
  it('lists a replicaset created as a side effect of a deployment', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest --replicas=2').state
    const result = run(state, 'kubectl get replicasets')
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('web')
  })

  it('describes a replicaset', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    const result = run(state, 'kubectl describe replicaset web')
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('web')
  })

  it('deletes a replicaset directly', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    const result = run(state, 'kubectl delete rs web')
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].replicasets['web']).toBeUndefined()
  })

  it('returns NotFound for a missing replicaset', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl get replicaset ghost')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })
})

describe('applyCommand — real ReplicaSet get and describe output (real counts, not constants)', () => {
  it('get replicasets shows real DESIRED/CURRENT/READY counts from linked pods', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest --replicas=3').state
    const result = run(state, 'kubectl get replicasets')
    expect(result.output).toContain('3')
  })

  it('describe replicaset shows real field names', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    const result = run(state, 'kubectl describe replicaset web')
    expect(result.output).toContain('Replicas:')
    expect(result.output).not.toContain('"template":')
  })
})

describe('applyCommand — delete stays wired for replicasets after get/describe graduation', () => {
  it('deletes a replicaset and removes it from state', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    expect(state.namespaces['default'].replicasets['web']).toBeDefined()

    const result = run(state, 'kubectl delete replicaset web')

    expect(result.error).toBeFalsy()
    expect(result.output).toBe('replicasets "web" deleted')
    expect(result.state.namespaces['default'].replicasets['web']).toBeUndefined()
  })
})

describe('applyCommand — API-group-suffixed NotFound messages for generic-dispatch kinds', () => {
  it('get job NotFound includes the .batch suffix', () => {
    const result = run(createClusterState(), 'kubectl get job ghost')
    expect(result.output).toContain('jobs.batch "ghost" not found')
  })

  it('delete hpa NotFound includes the real plural + .autoscaling suffix', () => {
    const result = run(createClusterState(), 'kubectl delete hpa ghost')
    expect(result.output).toContain('horizontalpodautoscalers.autoscaling "ghost" not found')
  })

  it('describe role NotFound includes the .rbac.authorization.k8s.io suffix', () => {
    const result = run(createClusterState(), 'kubectl describe role ghost')
    expect(result.output).toContain('roles.rbac.authorization.k8s.io "ghost" not found')
  })

  it('get replicaset NotFound includes the .apps suffix', () => {
    const result = run(createClusterState(), 'kubectl get replicaset ghost')
    expect(result.output).toContain('replicasets.apps "ghost" not found')
  })
})

describe('applyCommand — expose already-exists guard', () => {
  it('rejects exposing a deployment that already has a service of the same name', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    state = run(state, 'kubectl expose deployment web --port=80').state
    const result = run(state, 'kubectl expose deployment web --port=8080')
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('stamps createdAt on an exposed service', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    state = run(state, 'kubectl expose deployment web --port=80').state
    expect(state.namespaces['default'].services['web'].createdAt).toBe(60)
  })
})

describe('applyCommand — real Job/CronJob get and describe output', () => {
  it('get jobs shows COMPLETIONS/DURATION/AGE columns', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup --image=busybox').state
    state = run(state, 'kubectl create namespace unrelated').state
    const result = run(state, 'kubectl get jobs')
    expect(result.output).toContain('COMPLETIONS')
    expect(result.output).toContain('DURATION')
    expect(result.output).toContain('1/1')
    expect(result.output).toContain('30s')
  })

  it('describe job shows real field names, not a raw JSON dump', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup --image=busybox').state
    const result = run(state, 'kubectl describe job cleanup')
    expect(result.output).toContain('Completions:')
    expect(result.output).not.toContain('"labels":')
  })

  it('get cronjobs shows SCHEDULE/SUSPEND/ACTIVE columns', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create cronjob nightly --image=backup:latest --schedule="0 2 * * *"').state
    const result = run(state, 'kubectl get cronjobs')
    expect(result.output).toContain('SCHEDULE')
    expect(result.output).toContain('0 2 * * *')
    expect(result.output).toContain('False')
  })

  it('describe cronjob shows the schedule as a real field', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create cronjob nightly --image=backup:latest --schedule="0 2 * * *"').state
    const result = run(state, 'kubectl describe cronjob nightly')
    expect(result.output).toContain('Schedule:')
    expect(result.output).toContain('0 2 * * *')
  })
})

describe('applyCommand — real DaemonSet/StatefulSet get and describe output', () => {
  function applyDaemonSetFixture(state: ReturnType<typeof createClusterState>) {
    return run(state, 'kubectl apply -f daemonset.yaml').state
  }

  it('get daemonsets shows DESIRED/CURRENT/READY/NODE SELECTOR columns', () => {
    const parsed = parseCommand('kubectl apply -f daemonset.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    const result = applyCommand(createClusterState(), parsed, {
      'daemonset.yaml': [
        'apiVersion: apps/v1', 'kind: DaemonSet', 'metadata:', '  name: log-agent',
        'spec:', '  template:', '    spec:', '      containers:', '      - name: log-agent', '        image: fluentd:latest', '',
      ].join('\n'),
    })
    const getResult = applyCommand(result.state, { verb: 'get', resource: 'daemonsets', name: undefined, flags: {}, args: [] })
    expect(getResult.output).toContain('DESIRED')
    expect(getResult.output).toContain('NODE SELECTOR')
    expect(getResult.output).toContain('<none>')
  })

  it('describe daemonset shows real field names', () => {
    const parsed = parseCommand('kubectl apply -f daemonset.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    const result = applyCommand(createClusterState(), parsed, {
      'daemonset.yaml': [
        'apiVersion: apps/v1', 'kind: DaemonSet', 'metadata:', '  name: log-agent',
        'spec:', '  template:', '    spec:', '      containers:', '      - name: log-agent', '        image: fluentd:latest', '',
      ].join('\n'),
    })
    const describeResult = applyCommand(result.state, { verb: 'describe', resource: 'daemonset', name: 'log-agent', flags: {}, args: [] })
    expect(describeResult.output).toContain('Image:')
    expect(describeResult.output).not.toContain('"selector":')
  })

  it('get statefulsets shows READY column', () => {
    const parsed = parseCommand('kubectl apply -f sts.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    const result = applyCommand(createClusterState(), parsed, {
      'sts.yaml': [
        'apiVersion: apps/v1', 'kind: StatefulSet', 'metadata:', '  name: db',
        'spec:', '  serviceName: db', '  replicas: 3',
        '  template:', '    spec:', '      containers:', '      - name: db', '        image: postgres:16', '',
      ].join('\n'),
    })
    const getResult = applyCommand(result.state, { verb: 'get', resource: 'statefulsets', name: undefined, flags: {}, args: [] })
    expect(getResult.output).toContain('READY')
    expect(getResult.output).toContain('3/3')
  })
})

describe('applyCommand — delete stays wired for daemonsets/statefulsets after get/describe graduation', () => {
  it('deletes a daemonset and removes it from state', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create namespace unrelated').state
    const parsed = parseCommand('kubectl apply -f daemonset.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    const applyResult = applyCommand(state, parsed, {
      'daemonset.yaml': [
        'apiVersion: apps/v1', 'kind: DaemonSet', 'metadata:', '  name: log-agent',
        'spec:', '  template:', '    spec:', '      containers:', '      - name: log-agent', '        image: fluentd:latest', '',
      ].join('\n'),
    })
    state = applyResult.state
    expect(state.namespaces['default'].daemonsets['log-agent']).toBeDefined()

    const result = run(state, 'kubectl delete daemonset log-agent')

    expect(result.error).toBeFalsy()
    expect(result.output).toBe('daemonsets "log-agent" deleted')
    expect(result.state.namespaces['default'].daemonsets['log-agent']).toBeUndefined()
  })

  it('deletes a statefulset and removes it from state', () => {
    let state = createClusterState()
    const parsed = parseCommand('kubectl apply -f sts.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    const applyResult = applyCommand(state, parsed, {
      'sts.yaml': [
        'apiVersion: apps/v1', 'kind: StatefulSet', 'metadata:', '  name: db',
        'spec:', '  serviceName: db', '  replicas: 3',
        '  template:', '    spec:', '      containers:', '      - name: db', '        image: postgres:16', '',
      ].join('\n'),
    })
    state = applyResult.state
    expect(state.namespaces['default'].statefulsets['db']).toBeDefined()

    const result = run(state, 'kubectl delete statefulset db')

    expect(result.error).toBeFalsy()
    expect(result.output).toBe('statefulsets "db" deleted')
    expect(result.state.namespaces['default'].statefulsets['db']).toBeUndefined()
  })
})

describe('applyCommand — real HPA get and describe output', () => {
  it('get hpa shows REFERENCE/TARGETS/MINPODS/MAXPODS/REPLICAS columns', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment api --image=api:1.0 --replicas=2').state
    state = run(state, 'kubectl autoscale deployment api --min=2 --max=6 --cpu-percent=75').state
    const result = run(state, 'kubectl get hpa')
    expect(result.output).toContain('Deployment/api')
    expect(result.output).toContain('<unknown>/75%')
    expect(result.output).toContain('REPLICAS')
  })

  it('describe hpa shows real field names, not targetCPUPercent', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment api --image=api:1.0').state
    state = run(state, 'kubectl autoscale deployment api --min=1 --max=3 --cpu-percent=50').state
    const result = run(state, 'kubectl describe hpa api')
    expect(result.output).toContain('Min replicas:')
    expect(result.output).not.toContain('targetCPUPercent')
  })
})

describe('applyCommand — delete stays wired for hpas after get/describe graduation', () => {
  it('deletes an hpa and removes it from state', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment api --image=api:1.0').state
    state = run(state, 'kubectl autoscale deployment api --min=1 --max=3 --cpu-percent=50').state
    expect(state.namespaces['default'].hpas['api']).toBeDefined()

    const result = run(state, 'kubectl delete hpa api')

    expect(result.error).toBeFalsy()
    expect(result.output).toBe('hpas "api" deleted')
    expect(result.state.namespaces['default'].hpas['api']).toBeUndefined()
  })
})

describe('applyCommand — real Role/RoleBinding/NetworkPolicy get and describe output', () => {
  function applyRoleFixture(state: ReturnType<typeof createClusterState>) {
    const parsed = parseCommand('kubectl apply -f role.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    return applyCommand(state, parsed, {
      'role.yaml': 'apiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata:\n  name: pod-reader\nrules:\n- resources: ["pods"]\n  verbs: ["get", "list"]\n',
    })
  }

  it('get roles shows CREATED AT instead of AGE', () => {
    const result = applyRoleFixture(createClusterState())
    const getResult = applyCommand(result.state, { verb: 'get', resource: 'roles', name: undefined, flags: {}, args: [] })
    expect(getResult.output).toContain('CREATED AT')
    expect(getResult.output).not.toContain('AGE')
  })

  it('describe role shows real rule fields, not raw JSON', () => {
    const result = applyRoleFixture(createClusterState())
    const describeResult = applyCommand(result.state, { verb: 'describe', resource: 'role', name: 'pod-reader', flags: {}, args: [] })
    expect(describeResult.output).toContain('Resources')
    expect(describeResult.output).toContain('Verbs')
    expect(describeResult.output).not.toContain('"resources":')
  })

  it('get networkpolicies shows POD-SELECTOR column', () => {
    const parsed = parseCommand('kubectl apply -f np.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    const result = applyCommand(createClusterState(), parsed, {
      'np.yaml': 'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: deny-all\nspec:\n  podSelector: {}\n  policyTypes:\n  - Ingress\n',
    })
    const getResult = applyCommand(result.state, { verb: 'get', resource: 'networkpolicies', name: undefined, flags: {}, args: [] })
    expect(getResult.output).toContain('POD-SELECTOR')
    expect(getResult.output).toContain('<none>')
  })
})

describe('applyCommand — delete stays wired for roles/rolebindings/networkpolicies after get/describe graduation', () => {
  it('deletes a role and removes it from state', () => {
    let state = createClusterState()
    const parsed = parseCommand('kubectl apply -f role.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    const applyResult = applyCommand(state, parsed, {
      'role.yaml': 'apiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata:\n  name: pod-reader\nrules:\n- resources: ["pods"]\n  verbs: ["get", "list"]\n',
    })
    state = applyResult.state
    expect(state.namespaces['default'].roles['pod-reader']).toBeDefined()

    const result = run(state, 'kubectl delete role pod-reader')

    expect(result.error).toBeFalsy()
    expect(result.output).toBe('roles "pod-reader" deleted')
    expect(result.state.namespaces['default'].roles['pod-reader']).toBeUndefined()
  })

  it('deletes a rolebinding and removes it from state', () => {
    let state = createClusterState()
    const parsed = parseCommand('kubectl apply -f rolebinding.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    const applyResult = applyCommand(state, parsed, {
      'rolebinding.yaml': 'apiVersion: rbac.authorization.k8s.io/v1\nkind: RoleBinding\nmetadata:\n  name: read-pods-binding\nsubjects:\n- kind: User\n  name: jane\nroleRef:\n  kind: Role\n  name: pod-reader\n',
    })
    state = applyResult.state
    expect(state.namespaces['default'].rolebindings['read-pods-binding']).toBeDefined()

    const result = run(state, 'kubectl delete rolebinding read-pods-binding')

    expect(result.error).toBeFalsy()
    expect(result.output).toBe('rolebindings "read-pods-binding" deleted')
    expect(result.state.namespaces['default'].rolebindings['read-pods-binding']).toBeUndefined()
  })

  it('deletes a networkpolicy and removes it from state', () => {
    let state = createClusterState()
    const parsed = parseCommand('kubectl apply -f np.yaml')
    if (!parsed) throw new Error('failed to parse apply command')
    const applyResult = applyCommand(state, parsed, {
      'np.yaml': 'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: deny-all\nspec:\n  podSelector: {}\n  policyTypes:\n  - Ingress\n',
    })
    state = applyResult.state
    expect(state.namespaces['default'].networkpolicies['deny-all']).toBeDefined()

    const result = run(state, 'kubectl delete networkpolicy deny-all')

    expect(result.error).toBeFalsy()
    expect(result.output).toBe('networkpolicies "deny-all" deleted')
    expect(result.state.namespaces['default'].networkpolicies['deny-all']).toBeUndefined()
  })
})
