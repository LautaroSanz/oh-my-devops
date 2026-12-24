/**
 * Hallazgo derivado del estado: algo que el jugador debería mirar.
 *
 * Vive en su propio módulo porque las dos vistas (inventario e IAM) producen
 * hallazgos y los renderiza el mismo componente.
 */
export type FindingSeverity = 'warn' | 'info'

export interface Finding {
  id: string
  severity: FindingSeverity
  text: string
}
