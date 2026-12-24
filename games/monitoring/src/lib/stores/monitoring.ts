import { writable } from 'svelte/store'
import type { MonitoringState } from '../engine/monitoring'
import { createMonitoringState } from '../engine/simulator'

export const monitoringState = writable<MonitoringState>(createMonitoringState())

export function resetMonitoringState(initial?: MonitoringState): void {
  monitoringState.set(initial ?? createMonitoringState())
}
