import type { HorizontalPodAutoscaler } from './resources'
import { formatAge } from './formatter'

/**
 * TARGETS is authentically "<unknown>/X%" — this is not a placeholder, it's
 * exactly what real kubectl shows when the metrics pipeline isn't reporting
 * current usage, which is this engine's actual situation (no live metrics
 * simulated).
 */
export function formatHpaRow(hpa: HorizontalPodAutoscaler, targetReplicas: number, clusterTime: number): Record<string, string> {
  return {
    NAME: hpa.name,
    REFERENCE: `Deployment/${hpa.targetName}`,
    TARGETS: `<unknown>/${hpa.targetCPUPercent}%`,
    MINPODS: String(hpa.minReplicas),
    MAXPODS: String(hpa.maxReplicas),
    REPLICAS: String(targetReplicas),
    AGE: formatAge(clusterTime - hpa.createdAt),
  }
}
