import type { ReactNode } from 'react'
import type { ChatbotCell, ChatbotTable } from './contract'
import { formatResultCell } from './resultFormat'

type ResultColumn = ChatbotTable['columns'][number]

export interface AssistantChartPoint {
  category: string
  value: number | null
  /** The original cell, never reconstructed from the plotted Number. */
  raw: ChatbotCell
}

export interface AssistantChartMetric {
  column: ResultColumn
  points: AssistantChartPoint[]
}

export interface AssistantChartModel {
  category: ResultColumn
  metrics: AssistantChartMetric[]
}

/** UI-local render descriptors, not a reply format or a remote app runtime. */
export type AssistantResultComponent =
  | { kind: 'table'; table: ChatbotTable }
  | {
      kind: 'chart'
      metric: AssistantChartMetric
      style: 'bar' | 'line'
    }

export type AssistantResultRenderer = (
  component: AssistantResultComponent,
) => ReactNode

// Compare decimal values, including Number's exponent notation, without rounding.
function decimalIdentity(raw: string): string {
  const [coefficient = '', exponent = '0'] = raw.toLowerCase().split('e')
  const [integer = '', fraction = ''] = coefficient
    .replace(/^[+-]/, '')
    .split('.')
  const digits = (integer + fraction).replace(/^0+/, '')
  const significant = digits.replace(/0+$/, '')
  if (!significant) return '0'
  const scale =
    Number(exponent) - fraction.length + digits.length - significant.length
  return `${raw.startsWith('-') ? '-' : ''}${significant}e${scale}`
}

/** Fixed decimal syntax only; blanks, exponent/hex syntax and lossy values fail. */
export function parseChartNumber(value: ChatbotCell): number | undefined {
  if (value === null) return undefined
  const raw = String(value)
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(raw)) return undefined
  const numeric = Number(raw)
  if (
    !Number.isFinite(numeric) ||
    Math.abs(numeric) > Number.MAX_SAFE_INTEGER ||
    (numeric !== 0 && Math.abs(numeric) < 2 ** -1022) ||
    decimalIdentity(raw) !== decimalIdentity(String(numeric))
  )
    return undefined
  return numeric
}

/** One point per returned row, in server order; no grouping, sorting or totals. */
export function buildAssistantChart(
  table: ChatbotTable,
): AssistantChartModel | null {
  if (table.rows.length === 0 || table.rows.length > 50) return null
  const category = ['date', 'text', 'code', 'status', 'kind']
    .flatMap((type) => table.columns.filter((column) => column.type === type))
    .find((column) =>
      table.rows.every((row) => {
        const value = row[column.key]
        return (
          value !== null && value !== undefined && String(value).trim() !== ''
        )
      }),
    )
  if (!category) return null

  const metrics: AssistantChartMetric[] = []
  for (const column of table.columns) {
    if (!['money', 'quantity', 'integer', 'rate'].includes(column.type))
      continue
    const points: AssistantChartPoint[] = []
    let valid = true
    for (const row of table.rows) {
      const raw = row[column.key] ?? null
      const value = raw === null ? null : parseChartNumber(raw)
      if (value === undefined) {
        valid = false
        break
      }
      points.push({
        category: formatResultCell(category.type, row[category.key] ?? null),
        value,
        raw,
      })
    }
    if (valid && points.some((point) => point.value !== null))
      metrics.push({ column, points })
  }
  return metrics.length ? { category, metrics } : null
}
