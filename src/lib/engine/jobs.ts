import type { ClusterState, ParsedCommand, CommandResult, Job, CronJob } from './resources'
import { updateNamespace } from './stateHelpers'

export function handleCreateJob(state: ClusterState, ns: string, cmd: ParsedCommand): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const image = cmd.flags['image']
  if (!image) return { state, output: 'error: --image is required', error: true }

  if (state.namespaces[ns].jobs[name]) {
    return { state, output: `Error from server (AlreadyExists): jobs.batch "${name}" already exists`, error: true }
  }

  const job: Job = {
    name,
    namespace: ns,
    image,
    command: cmd.args.length > 0 ? cmd.args : undefined,
    status: 'Complete',
    completions: 1,
    labels: { job: name },
    createdAt: state.time,
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    jobs: { ...nsState.jobs, [name]: job },
  }))

  return { state: newState, output: `job.batch/${name} created` }
}

export function handleCreateCronJob(state: ClusterState, ns: string, cmd: ParsedCommand): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const image = cmd.flags['image']
  if (!image) return { state, output: 'error: --image is required', error: true }

  const schedule = cmd.flags['schedule']
  if (!schedule) return { state, output: 'error: --schedule is required', error: true }

  if (state.namespaces[ns].cronjobs[name]) {
    return { state, output: `Error from server (AlreadyExists): cronjobs.batch "${name}" already exists`, error: true }
  }

  const cronjob: CronJob = {
    name,
    namespace: ns,
    image,
    schedule,
    command: cmd.args.length > 0 ? cmd.args : undefined,
    labels: { 'cron-job': name },
    createdAt: state.time,
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    cronjobs: { ...nsState.cronjobs, [name]: cronjob },
  }))

  return { state: newState, output: `cronjob.batch/${name} created` }
}
