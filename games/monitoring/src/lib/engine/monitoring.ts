export type AlertStatus = 'ok' | 'pending' | 'firing' | 'acked' | 'resolved' | 'silenced'

export interface AlertCondition {
  metric: string
  threshold: number
}

export interface AlertRule {
  name: string
  metric: string
  threshold: number
  status: AlertStatus
  additionalConditions?: AlertCondition[]
  forCycles?: number
  pendingSince?: number
  silencedUntil?: number
}

export interface LogLine {
  service: string
  message: string
}

export type MetricType = 'counter' | 'gauge' | 'histogram'

export interface LabeledMetric {
  name: string
  type: MetricType
  labels: Record<string, string>
  value: number
}

export interface SloRule {
  name: string
  metric: string
  target: number
}

export interface MonitoringState {
  metrics: Record<string, number>
  labeledMetrics: LabeledMetric[]
  alerts: Record<string, AlertRule>
  slos: Record<string, SloRule>
  logs: LogLine[]
  tick: number
}

export type MonVerb = 'metrics' | 'metricsSet' | 'logs' | 'alertCreate' | 'alertList' | 'ack' | 'tick' | 'record' | 'sloCreate' | 'sloRead' | 'silence'

export interface ParsedCommand {
  verb: MonVerb
  name?: string
  metric?: string
  threshold?: number
  forCycles?: number
  value?: number
  labels?: Record<string, string>
  metricA?: string
  metricB?: string
  op?: '+' | '-' | '*' | '/'
  cycles?: number
  target?: number
}

export interface CommandResult {
  state: MonitoringState
  output: string
  error?: boolean
  clear?: boolean
}
