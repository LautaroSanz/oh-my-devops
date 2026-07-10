export type NodeStatus = 'available' | 'coming-soon'

export interface RoadmapNode {
  id: string
  title: string
  order: number
  docsStatus: NodeStatus
  docsContent?: string
  gameStatus: NodeStatus
  gameUrl?: string
}

export const ROADMAP_NODES: RoadmapNode[] = [
  { id: 'linux', title: 'Linux & Terminal', order: 1, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'git', title: 'Git & control de versiones', order: 2, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'networking', title: 'Networking básico', order: 3, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'docker', title: 'Docker', order: 4, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'kubernetes', title: 'Kubernetes', order: 5, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'helm', title: 'Helm / empaquetado', order: 6, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'cicd', title: 'CI/CD', order: 7, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'iac', title: 'Infra as Code', order: 8, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'monitoring', title: 'Monitoring / Observability', order: 9, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'cloud', title: 'Cloud básico', order: 10, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
]

export function getNodeById(id: string): RoadmapNode | undefined {
  return ROADMAP_NODES.find((n) => n.id === id)
}

export function getSortedNodes(): RoadmapNode[] {
  return [...ROADMAP_NODES].sort((a, b) => a.order - b.order)
}
