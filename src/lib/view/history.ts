/**
 * Deriva la escalera de revisiones de cada release: el eje temporal de Helm.
 *
 * Un release no es una cosa, es una *pila de versiones de sí mismo*. `helm history` ya
 * muestra las filas; lo que no muestra es la forma. Esta vista existe para tres cosas que
 * una tabla no dice:
 *
 *  1. **Cuál está corriendo ahora.** Exactamente una revisión está `deployed` y todas las
 *     anteriores `superseded`. En un release `uninstalled` no hay ninguna corriendo, aunque
 *     el registro de la última siga diciendo `deployed`: el historial queda, el release no.
 *
 *  2. **Qué cambió entre una revisión y la anterior.** El diff se calcula comparando los
 *     `values` de revisiones consecutivas — que es literalmente lo que un `upgrade --set`
 *     produjo. No hay heurística: si dos revisiones tienen los mismos values, el diff es
 *     vacío, y eso también es información.
 *
 *  3. **Qué hace de verdad un rollback.** Es el malentendido central del dominio: un
 *     rollback no borra nada ni "vuelve" a una revisión anterior. Crea una revisión *nueva*
 *     cuyo chart y values son copia de una vieja. Se detecta estructuralmente —
 *     comparando contenido con las revisiones previas — y no leyendo el campo
 *     `description`, que es texto y podría no estar (las revisiones escritas a mano en el
 *     JSON de los niveles no lo traen). Si el jugador ve que la revisión 4 es idéntica a
 *     la 2 y que la 3 sigue ahí, entendió Helm.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { HelmState, ReleaseState, ReleaseStatus, Revision, RevisionStatus } from '../engine/releases'
import { currentTime, formatElapsed } from '../engine/time'
import { defaultDescription } from '../engine/format'

const STEP_W = 244
const STEP_H = 76
const STEP_GAP = 16
const COLUMN_GAP = 24
const HEADER_H = 34
const PAD = 16

export type ChangeKind = 'added' | 'removed' | 'changed'

export interface ValueChange {
  key: string
  kind: ChangeKind
  from?: string
  to?: string
}

export interface RevisionStep {
  id: string
  number: number
  chart: string
  /** El estado que el motor guardó en la revisión. */
  status: RevisionStatus
  /** Está corriendo *ahora*: la revisión está `deployed` y el release no fue desinstalado. */
  active: boolean
  /**
   * Número de la revisión anterior más vieja con exactamente el mismo chart y values.
   * `undefined` si esta revisión aporta contenido nuevo. Es la huella de un rollback.
   */
  identicalTo?: number
  /** Diff de values contra la revisión inmediatamente anterior. Vacío en la primera. */
  changes: ValueChange[]
  /** Values completos de esta revisión, para poder mostrar la línea de base. */
  values: [string, string][]
  /** Hooks que corrieron en esta revisión. */
  hooks: string[]
  description: string
  /** Antigüedad relativa. `undefined` cuando la revisión no tiene `deployedAt`. */
  age?: string
  x: number
  y: number
  w: number
  h: number
}

export interface ReleaseHistory {
  key: string
  name: string
  namespace: string
  status: ReleaseStatus
  /** Revisiones de la más nueva a la más vieja: la escalera crece hacia arriba. */
  steps: RevisionStep[]
  broken: boolean
  /** Qué anomalía tiene, si tiene alguna. */
  issue?: string
  x: number
  y: number
  w: number
  h: number
}

export interface HistoryView {
  releases: ReleaseHistory[]
  viewBox: string
  width: number
  height: number
}

const EMPTY: HistoryView = { releases: [], viewBox: '0 0 0 0', width: 0, height: 0 }

function sameValues(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  return keysA.every((k) => Object.prototype.hasOwnProperty.call(b, k) && a[k] === b[k])
}

/** Chart y values idénticos: el contenido desplegado es el mismo, aunque el número no. */
function sameContent(a: Revision, b: Revision): boolean {
  return a.chart === b.chart && sameValues(a.values ?? {}, b.values ?? {})
}

export function diffValues(
  previous: Record<string, string>,
  next: Record<string, string>,
): ValueChange[] {
  const changes: ValueChange[] = []
  const keys = [...new Set([...Object.keys(previous), ...Object.keys(next)])].sort()

  for (const key of keys) {
    const before = Object.prototype.hasOwnProperty.call(previous, key) ? previous[key] : undefined
    const after = Object.prototype.hasOwnProperty.call(next, key) ? next[key] : undefined
    if (before === after) continue
    if (before === undefined) changes.push({ key, kind: 'added', to: after })
    else if (after === undefined) changes.push({ key, kind: 'removed', from: before })
    else changes.push({ key, kind: 'changed', from: before, to: after })
  }

  return changes
}

function issueOf(release: ReleaseState): string | undefined {
  if (release.revisions.length === 0) return 'sin ninguna revisión'
  if (release.status === 'uninstalled') return undefined
  const deployedCount = release.revisions.filter((r) => r.status === 'deployed').length
  if (deployedCount === 0) return 'ninguna revisión está deployed'
  if (deployedCount > 1) return `${deployedCount} revisiones deployed a la vez`
  return undefined
}

function buildSteps(release: ReleaseState, key: string, now: number): RevisionStep[] {
  const retired = release.status === 'uninstalled'

  // Se recorre en orden cronológico para poder mirar hacia atrás, y se invierte al final:
  // la vista dibuja la revisión 1 abajo y la última arriba.
  const chronological = release.revisions.map((revision, index) => {
    const previous = index > 0 ? release.revisions[index - 1] : undefined
    const earlierTwin = release.revisions
      .slice(0, index)
      .find((candidate) => sameContent(candidate, revision))
    const values = revision.values ?? {}

    return {
      id: `${key}#${revision.number}`,
      number: revision.number,
      chart: revision.chart,
      status: revision.status,
      active: !retired && revision.status === 'deployed',
      ...(earlierTwin ? { identicalTo: earlierTwin.number } : {}),
      changes: previous ? diffValues(previous.values ?? {}, values) : [],
      values: Object.entries(values),
      hooks: revision.hooksRun ?? [],
      description: revision.description ?? defaultDescription(revision.number),
      ...(revision.deployedAt !== undefined
        ? { age: formatElapsed(now - revision.deployedAt) }
        : {}),
      x: 0,
      y: 0,
      w: STEP_W,
      h: STEP_H,
    }
  })

  return chronological.reverse()
}

export function buildHistory(state: HelmState | undefined): HistoryView {
  if (!state || typeof state !== 'object' || typeof state.releases !== 'object' || state.releases === null) {
    return EMPTY
  }

  const now = currentTime(state)

  const entries = Object.entries(state.releases)
    .filter(([, release]) => release && typeof release === 'object' && Array.isArray(release.revisions))
    .sort(([, a], [, b]) => {
      const nsA = a.namespace ?? 'default'
      const nsB = b.namespace ?? 'default'
      return nsA.localeCompare(nsB) || a.name.localeCompare(b.name)
    })

  if (entries.length === 0) return EMPTY

  const releases: ReleaseHistory[] = []
  let x = PAD
  let maxColumnH = 0

  for (const [key, release] of entries) {
    const steps = buildSteps(release, key, now)
    const issue = issueOf(release)

    // La escalera se apila desde arriba: index 0 es la revisión más nueva.
    steps.forEach((step, index) => {
      step.x = x
      step.y = PAD + HEADER_H + index * (STEP_H + STEP_GAP)
    })

    const columnH =
      HEADER_H + (steps.length === 0 ? STEP_H : steps.length * STEP_H + (steps.length - 1) * STEP_GAP)

    releases.push({
      key,
      name: release.name,
      namespace: release.namespace ?? 'default',
      status: release.status,
      steps,
      broken: issue !== undefined,
      ...(issue ? { issue } : {}),
      x,
      y: PAD,
      w: STEP_W,
      h: columnH,
    })

    maxColumnH = Math.max(maxColumnH, columnH)
    x += STEP_W + COLUMN_GAP
  }

  const width = x - COLUMN_GAP + PAD
  const height = PAD * 2 + maxColumnH

  return { releases, viewBox: `0 0 ${width} ${height}`, width, height }
}
