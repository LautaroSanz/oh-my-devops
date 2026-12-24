import type { Level } from '../game/objectives'

// Maps each level to the HashiCorp Terraform Associate (003) exam objectives it
// exercises, so the game doubles as targeted exam prep.
//
// ponytail: mapped by id prefix (basics / advanced / challenges) instead of
// tagging every level JSON — levels carry no `category` field here.

export interface CertObjective {
  cert: string
  domain: string
  ref: string
}

const CERT = 'Terraform Associate'

type Cat = 'basics' | 'advanced' | 'challenges'

function categoryOf(id: string): Cat {
  if (id.startsWith('advanced')) return 'advanced'
  if (id.startsWith('challenges')) return 'challenges'
  return 'basics'
}

const BY_CATEGORY: Record<Cat, Omit<CertObjective, 'cert'>> = {
  basics: { domain: 'Core workflow & configuration', ref: 'Obj. 3, 6, 8' },
  advanced: { domain: 'State, modules & beyond-core workflow', ref: 'Obj. 4, 5, 7' },
  challenges: { domain: 'Multi-objective review', ref: '—' },
}

export function certObjectiveFor(level: Pick<Level, 'id'>): CertObjective {
  return { cert: CERT, ...BY_CATEGORY[categoryOf(level.id)] }
}
