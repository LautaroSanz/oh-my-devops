export type AlertStatus = 'ok' | 'firing' | 'acked'

export interface AlertRule {
  name: string
  metric: string
  threshold: number
  status: AlertStatus
}

export interface LogLine {
  service: string
  message: string
}

export interface MonitoringState {
  metrics: Record<string, number>
  alerts: Record<string, AlertRule>
  logs: LogLine[]
}

export type MonVerb = 'metrics' | 'logs' | 'alertCreate' | 'alertList' | 'ack'

export interface ParsedCommand {
  verb: MonVerb
  name?: string
  metric?: string
  threshold?: number
}

export interface CommandResult {
  state: MonitoringState
  output: string
  error?: boolean
  clear?: boolean
}
