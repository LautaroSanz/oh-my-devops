/**
 * Deriva la vista de inventario de la nube: recursos agrupados por su ubicación
 * real, con el costo de cada uno y de dónde sale el total.
 *
 * Dos reglas ordenan este módulo:
 *
 * 1. **La agrupación sale del campo real, no del nombre.** Una instancia va al
 *    grupo de `instance.zone` y un bucket al de `bucket.region`. `web` y
 *    `web-replica` comparten prefijo pero si están en zonas distintas caen en
 *    grupos distintos — que es lo que pasa de verdad, y es la mitad del punto de
 *    tener réplicas (`challenges-01`). Agrupar por prefijo de nombre enseñaría
 *    que dos recursos que "se llaman parecido" están juntos, que es falso.
 *
 * 2. **El costo sale del motor, no de una tabla copiada.** Los precios se leen
 *    de `engine/cost.ts` y el total es el que devuelve `estimateHourlyCost()`,
 *    la misma función que evalúa el objetivo `costUnderBudget`. Si la vista
 *    recalculara el costo a mano, podría mostrar $1.90 mientras el nivel exige
 *    $2 y no se cumple — un número mentiroso es peor que ningún número.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { BucketState, CloudState, InstanceState, InstanceStatus, StorageClass } from '../engine/cloud'
import { SIZE_COST_PER_HOUR, STORAGE_CLASS_COST_PER_HOUR, estimateHourlyCost } from '../engine/cost'
import type { Objective } from '../game/objectives'
import type { Finding } from './finding'

// Los precios se indexan por un valor que viene del estado (el `size` de una
// instancia, la clase de un bucket). Un Map en vez del record directo: con
// `SIZE_COST_PER_HOUR['constructor']` el lookup resolvería a un miembro de
// Object.prototype — una función, no un número — y el total se volvería NaN.
const SIZE_COST = new Map(Object.entries(SIZE_COST_PER_HOUR))
const CLASS_COST = new Map<string, number>(Object.entries(STORAGE_CLASS_COST_PER_HOUR))

/** Clase que el motor le cobra a un bucket que nunca la seteó. */
const IMPLICIT_CLASS: StorageClass = 'standard'
/** La clase más barata, para poner en contexto lo que cuesta `standard`. */
const CHEAPEST_CLASS: StorageClass = 'archive'

const CARD_W = 206
const CARD_H = 66
const CARD_GAP_X = 10
const CARD_GAP_Y = 8
/** Dos columnas: el panel es medio ancho de pantalla y las tarjetas son anchas. */
const MAX_COLS = 2
const GROUP_PAD_X = 10
const GROUP_HEADER_H = 24
const GROUP_PAD_BOTTOM = 10
const GROUP_GAP = 14
const PAD = 12

/** Ancho fijo para que todos los grupos se alineen aunque tengan un solo recurso. */
const GROUP_W = GROUP_PAD_X * 2 + MAX_COLS * CARD_W + (MAX_COLS - 1) * CARD_GAP_X

export type ResourceKind = 'instance' | 'bucket'

/** Instancias primero: es el orden en que se lee el desglose del costo. */
const KIND_ORDER: Record<ResourceKind, number> = { instance: 0, bucket: 1 }

export interface Tag {
  key: string
  value: string
}

/** Transición de clase ya programada que todavía no pasó (`expert-03`). */
export interface PendingTransition {
  targetClass: StorageClass
  ticksRemaining: number
  /** Lo que va a costar el bucket cuando la transición se aplique. */
  costPerHour: number
}

export interface ResourceCard {
  /** `instance/web` — único en toda la vista. */
  id: string
  kind: ResourceKind
  name: string
  /** `zone` para instancias, `region` para buckets: el campo que la agrupa. */
  location: string
  /** El tamaño de la instancia o la clase del bucket. */
  variant: string
  /** El bucket nunca seteó su clase: el motor le cobra `standard` igual. */
  variantImplicit: boolean
  status?: InstanceStatus
  /** Lo que el motor le cobra ahora mismo. Cero para una instancia apagada. */
  costPerHour: number
  /** Lo que costaría si estuviera prendida. Cero si no es una instancia apagada. */
  savedByStopping: number
  tags: Tag[]
  untagged: boolean
  pendingTransition?: PendingTransition
  /** El recurso pide una mirada del jugador. */
  attention: boolean
  /** Por qué pide una mirada. Vacío si no la pide. */
  attentionReason: string
  row: number
  col: number
  x: number
  y: number
  w: number
  h: number
}

export interface LocationGroup {
  /** El valor de `zone`/`region` — el mismo string que muestra la terminal. */
  name: string
  cards: ResourceCard[]
  instanceCount: number
  bucketCount: number
  /** Suma de lo que cuesta todo lo que vive acá. */
  costPerHour: number
  x: number
  y: number
  w: number
  h: number
}

export interface CostSummary {
  /** El número del motor: el mismo que evalúa `costUnderBudget`. */
  total: number
  instances: number
  storage: number
  /** Gasto que no se puede atribuir a ningún cost center porque no tiene tags. */
  untagged: number
  /** Lo que se está ahorrando por tener instancias apagadas. */
  saved: number
  budget?: number
  overBudget: boolean
}

export interface AutoscaleView {
  min: number
  max: number
  load?: number
  currentInstances?: number
  /** Hay carga medida pero el motor todavía no recalculó la recomendación. */
  stale: boolean
  detail: string
}

export interface CloudInventory {
  locations: LocationGroup[]
  cost: CostSummary
  autoscale: AutoscaleView | null
  findings: Finding[]
  width: number
  height: number
  viewBox: string
}

export interface InventoryOptions {
  /** Techo de gasto que el nivel exige (objetivo `costUnderBudget`). */
  budget?: number
  /** El nivel pide etiquetar recursos: un recurso sin tags es un hallazgo. */
  requiresTags?: boolean
}

const EMPTY: CloudInventory = {
  locations: [],
  cost: { total: 0, instances: 0, storage: 0, untagged: 0, saved: 0, overBudget: false },
  autoscale: null,
  findings: [],
  width: 0,
  height: 0,
  viewBox: '0 0 0 0',
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function formatMoney(n: number): string {
  return `$${n.toFixed(2)}`
}

/**
 * Deduce las opciones de la vista de los objetivos del nivel. El presupuesto y
 * la exigencia de tags son parte del enunciado, no del estado de la nube, así
 * que entran por acá en vez de inventarse dentro del módulo.
 */
export function optionsFromObjectives(objectives: readonly Objective[] | undefined): InventoryOptions {
  if (!Array.isArray(objectives)) return {}

  const budgets: number[] = []
  let requiresTags = false

  for (const objective of objectives) {
    const check = objective?.check
    if (!check) continue
    if (check.type === 'costUnderBudget') budgets.push(check.maxHourlyCost)
    if (check.type === 'resourceTagged') requiresTags = true
  }

  // Con varios techos, el que manda es el más ajustado.
  return {
    ...(budgets.length > 0 ? { budget: Math.min(...budgets) } : {}),
    ...(requiresTags ? { requiresTags: true } : {}),
  }
}

function tagsOf(record: Record<string, string> | undefined): Tag[] {
  if (!record || typeof record !== 'object') return []
  return Object.entries(record)
    .map(([key, value]) => ({ key, value }))
    .sort((a, b) => a.key.localeCompare(b.key))
}

interface Draft extends Omit<ResourceCard, 'row' | 'col' | 'x' | 'y' | 'w' | 'h'> {}

function instanceDraft(instance: InstanceState, options: InventoryOptions): Draft {
  const listPrice = SIZE_COST.get(instance.size)
  const running = instance.status === 'running'
  const tags = tagsOf(instance.tags)
  const untagged = tags.length === 0

  // Un tamaño que el motor no conoce se cobra $0: la instancia parece gratis.
  // Los niveles JSON validan que `size` sea un string, no que sea un tamaño real.
  const unknownSize = listPrice === undefined
  const attentionReason = unknownSize
    ? `tamaño "${instance.size}" desconocido: el motor no le cobra nada`
    : untagged && options.requiresTags
      ? 'sin tag de atribución'
      : ''

  return {
    id: `instance/${instance.name}`,
    kind: 'instance',
    name: instance.name,
    location: instance.zone,
    variant: instance.size,
    variantImplicit: false,
    status: instance.status,
    costPerHour: running ? (listPrice ?? 0) : 0,
    savedByStopping: running ? 0 : (listPrice ?? 0),
    tags,
    untagged,
    attention: attentionReason !== '',
    attentionReason,
  }
}

function bucketDraft(bucket: BucketState, options: InventoryOptions): Draft {
  const storageClass = bucket.storageClass ?? IMPLICIT_CLASS
  const tags = tagsOf(bucket.tags)
  const untagged = tags.length === 0
  const rule = bucket.lifecycleRule
  const attentionReason = untagged && options.requiresTags ? 'sin tag de atribución' : ''

  return {
    id: `bucket/${bucket.name}`,
    kind: 'bucket',
    name: bucket.name,
    location: bucket.region,
    variant: storageClass,
    variantImplicit: bucket.storageClass === undefined,
    costPerHour: CLASS_COST.get(storageClass) ?? 0,
    savedByStopping: 0,
    tags,
    untagged,
    ...(rule
      ? {
          pendingTransition: {
            targetClass: rule.targetClass,
            ticksRemaining: rule.ticksRemaining,
            costPerHour: CLASS_COST.get(rule.targetClass) ?? 0,
          },
        }
      : {}),
    attention: attentionReason !== '',
    attentionReason,
  }
}

function autoscaleView(state: CloudState): AutoscaleView | null {
  const config = state.autoscale
  if (!config || typeof config !== 'object') return null

  const range = `${config.min}–${config.max} instancias`
  const load = state.load
  const current = config.currentInstances

  if (load === undefined) {
    return { min: config.min, max: config.max, currentInstances: current, stale: false, detail: `${range} · sin carga medida` }
  }
  if (current === undefined) {
    // `clock tick` es lo único que recalcula la recomendación (`expert-04`).
    return { min: config.min, max: config.max, load, stale: true, detail: `${range} · carga ${load}% · recomendación sin calcular` }
  }
  return {
    min: config.min,
    max: config.max,
    load,
    currentInstances: current,
    stale: false,
    detail: `${range} · carga ${load}% · recomienda ${current}`,
  }
}

function collectFindings(
  drafts: Draft[],
  cost: CostSummary,
  autoscale: AutoscaleView | null,
  options: InventoryOptions,
): Finding[] {
  const findings: Finding[] = []

  if (cost.overBudget && cost.budget !== undefined) {
    findings.push({
      id: 'over-budget',
      severity: 'warn',
      text: `${formatMoney(cost.total)}/h supera el presupuesto de ${formatMoney(cost.budget)}/h del nivel.`,
    })
  }

  const unknownSize = drafts.filter((d) => d.kind === 'instance' && d.attentionReason.startsWith('tamaño'))
  for (const draft of unknownSize) {
    findings.push({ id: `unknown-size/${draft.name}`, severity: 'warn', text: `${draft.name}: ${draft.attentionReason}.` })
  }

  if (options.requiresTags) {
    const untagged = drafts.filter((d) => d.untagged)
    if (untagged.length > 0) {
      findings.push({
        id: 'untagged',
        severity: 'warn',
        text: `${untagged.length} recurso(s) sin tags: ${untagged.map((d) => d.name).join(', ')}. ${formatMoney(cost.untagged)}/h sin atribuir a ningún cost center.`,
      })
    }
  }

  const onStandard = drafts.filter((d) => d.kind === 'bucket' && d.variant === IMPLICIT_CLASS)
  if (onStandard.length > 0) {
    const standardPrice = CLASS_COST.get(IMPLICIT_CLASS) ?? 0
    const cheapestPrice = CLASS_COST.get(CHEAPEST_CLASS) ?? 0
    findings.push({
      id: 'standard-class',
      severity: 'info',
      text: `${onStandard.length} bucket(s) en "${IMPLICIT_CLASS}" a ${formatMoney(standardPrice)}/h cada uno. "${CHEAPEST_CLASS}" cuesta ${formatMoney(cheapestPrice)}/h.`,
    })
  }

  if (autoscale?.stale) {
    findings.push({
      id: 'autoscale-stale',
      severity: 'warn',
      text: `Hay carga medida (${autoscale.load}%) pero la recomendación todavía no se calculó: falta un "cloud clock tick".`,
    })
  }

  return findings
}

export function buildInventory(
  state: CloudState | undefined,
  options: InventoryOptions = {},
): CloudInventory {
  // No basta con `!state`: un valor heredado de Object.prototype es truthy y no
  // tiene `.instances`. Y `estimateHourlyCost()` explota con records ausentes.
  if (
    !state ||
    typeof state !== 'object' ||
    typeof state.instances !== 'object' ||
    state.instances === null ||
    typeof state.buckets !== 'object' ||
    state.buckets === null
  ) {
    return EMPTY
  }

  const drafts = [
    ...Object.values(state.instances).map((instance) => instanceDraft(instance, options)),
    ...Object.values(state.buckets).map((bucket) => bucketDraft(bucket, options)),
  ]

  const cost = summarizeCost(state, drafts, options.budget)
  const locations = layout(drafts)
  const autoscale = autoscaleView(state)

  const rows = locations.length
  const height = rows === 0 ? 0 : PAD * 2 + locations.reduce((sum, g) => sum + g.h, 0) + (rows - 1) * GROUP_GAP
  const width = rows === 0 ? 0 : PAD * 2 + GROUP_W

  return {
    locations,
    cost,
    autoscale,
    findings: collectFindings(drafts, cost, autoscale, options),
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
  }
}

function summarizeCost(state: CloudState, drafts: Draft[], budget: number | undefined): CostSummary {
  const sumOf = (predicate: (d: Draft) => boolean): number =>
    round2(drafts.filter(predicate).reduce((sum, d) => sum + d.costPerHour, 0))

  // El total es el del motor, no la suma de las tarjetas: es el número contra el
  // que se evalúa `costUnderBudget`, y tiene que ser el mismo que ve el jugador.
  const total = estimateHourlyCost(state)

  return {
    total,
    instances: sumOf((d) => d.kind === 'instance'),
    storage: sumOf((d) => d.kind === 'bucket'),
    untagged: sumOf((d) => d.untagged),
    saved: round2(drafts.reduce((sum, d) => sum + d.savedByStopping, 0)),
    ...(budget !== undefined ? { budget } : {}),
    overBudget: budget !== undefined && total > budget,
  }
}

/** Agrupa por ubicación real y resuelve coordenadas. Orden determinístico. */
function layout(drafts: Draft[]): LocationGroup[] {
  const byLocation = new Map<string, Draft[]>()
  for (const draft of drafts) {
    const bucket = byLocation.get(draft.location)
    if (bucket) bucket.push(draft)
    else byLocation.set(draft.location, [draft])
  }

  const groups: LocationGroup[] = []
  let y = PAD

  for (const name of [...byLocation.keys()].sort((a, b) => a.localeCompare(b))) {
    const inGroup = [...byLocation.get(name)!].sort(
      (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name),
    )
    const rows = Math.ceil(inGroup.length / MAX_COLS)
    const groupH = GROUP_HEADER_H + rows * CARD_H + (rows - 1) * CARD_GAP_Y + GROUP_PAD_BOTTOM

    const cards: ResourceCard[] = inGroup.map((draft, index) => {
      const row = Math.floor(index / MAX_COLS)
      const col = index % MAX_COLS
      return {
        ...draft,
        row,
        col,
        x: PAD + GROUP_PAD_X + col * (CARD_W + CARD_GAP_X),
        y: y + GROUP_HEADER_H + row * (CARD_H + CARD_GAP_Y),
        w: CARD_W,
        h: CARD_H,
      }
    })

    groups.push({
      name,
      cards,
      instanceCount: cards.filter((c) => c.kind === 'instance').length,
      bucketCount: cards.filter((c) => c.kind === 'bucket').length,
      costPerHour: round2(cards.reduce((sum, c) => sum + c.costPerHour, 0)),
      x: PAD,
      y,
      w: GROUP_W,
      h: groupH,
    })

    y += groupH + GROUP_GAP
  }

  return groups
}
