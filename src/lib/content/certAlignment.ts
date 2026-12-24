import type { Level, LevelCategory } from '../game/objectives'

// Maps each level to the real CKA (Certified Kubernetes Administrator) exam
// domain it exercises, so the game doubles as targeted exam prep.
// Domains + weights follow the current CKA curriculum.
//
// ponytail: mapped by category (+ a few per-level overrides for the mixed
// `advanced`/`challenges` levels) instead of tagging all 39 level JSONs.

export interface CertObjective {
  cert: string
  domain: string
  weight: string
}

const CKA = 'CKA'

const BY_CATEGORY: Record<LevelCategory, Omit<CertObjective, 'cert'>> = {
  basics: { domain: 'Cluster Architecture, Installation & Configuration', weight: '25%' },
  workloads: { domain: 'Workloads & Scheduling', weight: '15%' },
  config: { domain: 'Workloads & Scheduling', weight: '15%' },
  debugging: { domain: 'Troubleshooting', weight: '30%' },
  challenges: { domain: 'Troubleshooting', weight: '30%' },
  advanced: { domain: 'Workloads & Scheduling', weight: '15%' },
}

// Overrides where the category default is not the best fit.
const BY_LEVEL_ID: Record<string, Omit<CertObjective, 'cert'>> = {
  'advanced-08': { domain: 'Cluster Architecture, Installation & Configuration', weight: '25%' }, // RBAC
  'advanced-09': { domain: 'Services & Networking', weight: '20%' }, // NetworkPolicy
  'advanced-10': { domain: 'Multi-domain review', weight: '—' }, // capstone
  'challenges-01': { domain: 'Multi-domain review', weight: '—' }, // full-stack deploy
  'challenges-06': { domain: 'Multi-domain review', weight: '—' }, // final
}

export function certObjectiveFor(level: Pick<Level, 'id' | 'category'>): CertObjective {
  const mapped = BY_LEVEL_ID[level.id] ?? BY_CATEGORY[level.category]
  return { cert: CKA, ...mapped }
}
