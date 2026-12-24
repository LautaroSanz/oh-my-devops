/**
 * Column header/row formatting for the engine's tabular commands (`helm repo list`,
 * `helm list`, `helm history`). Keeps `simulator.ts`'s handlers thin: they call into these
 * functions rather than building padded strings inline, matching this repo's convention of
 * many small, focused files over one large one.
 */

const NAME_WIDTH = 20
const NAMESPACE_WIDTH = 15
const REVISION_WIDTH = 10
const UPDATED_WIDTH = 10
const STATUS_WIDTH = 12
const CHART_WIDTH = 20
const APP_VERSION_WIDTH = 14

export function formatRepoListHeader(): string {
  return `${'NAME'.padEnd(NAME_WIDTH)}URL`
}

export interface ListRow {
  name: string
  namespace: string
  revision: number
  updated: string
  status: string
  chart: string
  appVersion: string
}

export function formatListHeader(): string {
  return [
    'NAME'.padEnd(NAME_WIDTH),
    'NAMESPACE'.padEnd(NAMESPACE_WIDTH),
    'REVISION'.padEnd(REVISION_WIDTH),
    'UPDATED'.padEnd(UPDATED_WIDTH),
    'STATUS'.padEnd(STATUS_WIDTH),
    'CHART'.padEnd(CHART_WIDTH),
    'APP VERSION',
  ].join('')
}

export function formatListRow(row: ListRow): string {
  return [
    row.name.padEnd(NAME_WIDTH),
    row.namespace.padEnd(NAMESPACE_WIDTH),
    String(row.revision).padEnd(REVISION_WIDTH),
    row.updated.padEnd(UPDATED_WIDTH),
    row.status.padEnd(STATUS_WIDTH),
    row.chart.padEnd(CHART_WIDTH),
    row.appVersion,
  ].join('')
}

const FIRST_REVISION = 1

/**
 * Infers a DESCRIPTION for revisions that predate the `description` field (every revision
 * defined directly in a level JSON's `initialState`). Only two cases can occur in hand-authored
 * static level data: revision 1 is always an install; any later number is always a plain
 * upgrade — no shipped level's static `initialState` encodes a rollback (a rollback's whole
 * premise is copying an *earlier* revision's chart/values forward as a *new*, higher-numbered
 * revision, which no static level history does).
 */
export function defaultDescription(revisionNumber: number): string {
  return revisionNumber === FIRST_REVISION ? 'Install complete' : 'Upgrade complete'
}

export interface HistoryRow {
  revision: number
  updated: string
  status: string
  chart: string
  appVersion: string
  description: string
}

export function formatHistoryHeader(): string {
  return [
    'REVISION'.padEnd(REVISION_WIDTH),
    'UPDATED'.padEnd(UPDATED_WIDTH),
    'STATUS'.padEnd(STATUS_WIDTH),
    'CHART'.padEnd(CHART_WIDTH),
    'APP VERSION'.padEnd(APP_VERSION_WIDTH),
    'DESCRIPTION',
  ].join('')
}

export function formatHistoryRow(row: HistoryRow): string {
  return [
    String(row.revision).padEnd(REVISION_WIDTH),
    row.updated.padEnd(UPDATED_WIDTH),
    row.status.padEnd(STATUS_WIDTH),
    row.chart.padEnd(CHART_WIDTH),
    row.appVersion.padEnd(APP_VERSION_WIDTH),
    row.description,
  ].join('')
}
