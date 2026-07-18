import type { Job, CronJob } from './resources'
import { formatAge } from './formatter'

export function formatJobRow(job: Job, clusterTime: number): Record<string, string> {
  const completions = job.status === 'Complete' ? job.completions : 0
  return {
    NAME: job.name,
    COMPLETIONS: `${completions}/${job.completions}`,
    DURATION: '0s',
    AGE: formatAge(clusterTime - job.createdAt),
  }
}

export function formatCronJobRow(cronjob: CronJob, clusterTime: number): Record<string, string> {
  return {
    NAME: cronjob.name,
    SCHEDULE: cronjob.schedule,
    SUSPEND: 'False',
    ACTIVE: '0',
    'LAST SCHEDULE': '<none>',
    AGE: formatAge(clusterTime - cronjob.createdAt),
  }
}
