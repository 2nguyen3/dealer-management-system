// Pure dashboard helpers: month arithmetic, slicer state, report queries and
// the agency matrix projection. Exact server strings are kept for display;
// numbers are derived only for chart geometry and comparisons.
import { percentChange, toNumber } from '../../lib/chart'
import {
  reports,
  appendReportFilters,
  month as validMonth,
  type ReportKind,
  type ReportPage,
  type ReportQuery,
  type ReportRow,
} from '../reports/contracts'
import type { Dashboard } from './contracts'
import { t } from '@/lib/i18n/core'

export const MONTH_CHOICES = 24

/** 'YYYY-MM' → 'MM/YYYY' (pure string handling, no time zone involved). */
export function monthLabel(value: string): string {
  const [year, mm] = value.split('-')
  return `${mm}/${year}`
}

/** 'YYYY-MM' → 'MM/YY' for compact chart axis labels. */
export function shortMonthLabel(value: string): string {
  const [year = '', mm] = value.split('-')
  return `${mm}/${year.slice(-2)}`
}

function monthIndex(value: string): number {
  const [year = 0, mm = 1] = value.split('-').map(Number)
  return year * 12 + (mm - 1)
}

function fromIndex(index: number): string {
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** Calendar month `offset` months after `value`. */
export function shiftMonth(value: string, offset: number): string {
  return fromIndex(monthIndex(value) + offset)
}

/** The latest `MONTH_CHOICES` months ending at `current`, newest first. */
export function monthChoices(current: string) {
  return Array.from({ length: MONTH_CHOICES }, (_, offset) => {
    const value = shiftMonth(current, -offset)
    return {
      value,
      label: t('Tháng {monthLabel}', { monthLabel: monthLabel(value) }),
    }
  })
}

/** Exclusive business-date interval `[first day, first day of next month)`. */
export function monthPeriod(value: string): {
  fromDate: string
  toDate: string
} {
  return { fromDate: `${value}-01`, toDate: `${shiftMonth(value, 1)}-01` }
}

// ---------------------------------------------------------------- slicers

export type FilterKey = 'agencyId' | 'typeId' | 'wardId' | 'productId'
export type Filters = Record<FilterKey, string[]>

export const emptyFilters: Filters = {
  agencyId: [],
  typeId: [],
  wardId: [],
  productId: [],
}

export const filterNames: Record<FilterKey, string> = {
  agencyId: t('Đại lý'),
  typeId: t('Loại đại lý'),
  wardId: t('Phường/xã'),
  productId: t('Mặt hàng'),
}

export function reportSelection(values: string[]): string | string[] {
  return values.length > 1 ? values : (values[0] ?? '')
}

/** Each visual sends every dimension its authoritative report can apply. */
export const reportPlan: Record<
  ReportKind,
  { sort: string; limit: string; server: FilterKey[] }
> = {
  sales: {
    sort: '-salesAmount',
    limit: '100',
    server: ['agencyId', 'typeId', 'wardId', 'productId'],
  },
  debt: {
    sort: '-closingDebt',
    limit: '100',
    server: ['agencyId', 'typeId', 'wardId'],
  },
  'product-sales': {
    sort: '-salesAmount',
    limit: '10',
    server: ['agencyId', 'typeId', 'wardId', 'productId'],
  },
  collections: {
    sort: 'businessDate',
    limit: '100',
    server: ['agencyId', 'typeId', 'wardId'],
  },
  inventory: { sort: 'closingStock', limit: '8', server: ['productId'] },
}

/** Scope notes reflect server-side filtering, not client-only highlighting. */
export function visualFilters(kind: ReportKind): FilterKey[] {
  return reportPlan[kind].server
}

export function buildSnapshotPath(
  selectedMonth: string,
  filters: Filters,
): string {
  if (!validMonth(selectedMonth)) throw new Error(t('Chọn tháng hợp lệ.'))
  const params = new URLSearchParams({ month: selectedMonth })
  appendReportFilters(params, filters, Object.keys(filterNames))
  return `/dashboard?${params}`
}

export function buildReportQuery(
  kind: ReportKind,
  selectedMonth: string,
  filters: Filters,
  overrides: Partial<Record<FilterKey, string | string[]>> = {},
  limit = reportPlan[kind].limit,
): ReportQuery {
  const query: Record<string, string | string[]> = {}
  for (const key of reportPlan[kind].server) {
    const value = reportSelection(filters[key])
    if (value) query[key] = value
  }
  for (const [key, value] of Object.entries(overrides))
    if (value && reports[kind].filters.includes(key)) query[key] = value
  return {
    kind,
    ...monthPeriod(selectedMonth),
    filters: query,
    sort: reportPlan[kind].sort,
    limit,
  }
}

// ---------------------------------------------------------------- KPIs

export type TrendPoint = NonNullable<Dashboard['sales']>['monthlyTrend'][number]

/**
 * Month-over-month change of `field` for the selected month, using the
 * server trend. `null` when either month is missing or the base is zero.
 */
export function trendDelta(
  points: TrendPoint[],
  selectedMonth: string,
  field: 'salesAmount' | 'issueCount',
): number | null {
  const current = points.find((point) => point.month === selectedMonth)
  const previous = points.find(
    (point) => point.month === shiftMonth(selectedMonth, -1),
  )
  if (!current || !previous) return null
  return percentChange(toNumber(current[field]), toNumber(previous[field]))
}

// ---------------------------------------------------------------- matrix

export interface MatrixRow {
  agencyId: string
  agencyCode: string
  agencyName: string
  values: Partial<Record<MatrixColumn, string>>
}

export type MatrixColumn =
  | 'salesAmount'
  | 'numberOfIssues'
  | 'debtIncrease'
  | 'paidAmount'
  | 'closingDebt'

export const matrixColumns: {
  key: MatrixColumn
  label: string
  source: 'sales' | 'debt'
  kind: 'money' | 'count'
}[] = [
  {
    key: 'salesAmount',
    label: t('Doanh số'),
    source: 'sales',
    kind: 'money',
  },
  {
    key: 'numberOfIssues',
    label: t('Số phiếu xuất'),
    source: 'sales',
    kind: 'count',
  },
  {
    key: 'debtIncrease',
    label: t('Phát sinh nợ'),
    source: 'debt',
    kind: 'money',
  },
  { key: 'paidAmount', label: t('Đã thu'), source: 'debt', kind: 'money' },
  { key: 'closingDebt', label: t('Nợ cuối kỳ'), source: 'debt', kind: 'money' },
]

/** Merges the sales and debt report rows into one agency × metric matrix. */
export function buildMatrix(
  sales: ReportPage | null,
  debt: ReportPage | null,
): MatrixRow[] {
  const rows = new Map<string, MatrixRow>()
  const add = (source: 'sales' | 'debt', items: ReportRow[]) => {
    for (const item of items) {
      const agencyId = String(item.agencyId)
      const row = rows.get(agencyId) ?? {
        agencyId,
        agencyCode: String(item.agencyCode),
        agencyName: String(item.agencyName),
        values: {},
      }
      for (const column of matrixColumns)
        if (column.source === source && item[column.key] !== undefined)
          row.values[column.key] = String(item[column.key])
      rows.set(agencyId, row)
    }
  }
  if (sales) add('sales', sales.items)
  if (debt) add('debt', debt.items)
  return [...rows.values()]
}

/** Ratio of |value| to the column maximum, for data bars (0…1). */
export function columnScale(
  rows: MatrixRow[],
  column: MatrixColumn,
): (value: string | undefined) => number {
  const max = Math.max(
    0,
    ...rows.map((row) => Math.abs(toNumber(row.values[column]))),
  )
  return (value) => (max ? Math.abs(toNumber(value)) / max : 0)
}

export function sortMatrix(
  rows: MatrixRow[],
  column: MatrixColumn,
  descending: boolean,
): MatrixRow[] {
  const sign = descending ? -1 : 1
  return [...rows].sort((a, b) => {
    const diff = toNumber(a.values[column]) - toNumber(b.values[column])
    return diff ? sign * diff : a.agencyCode.localeCompare(b.agencyCode, 'vi')
  })
}

type Row = { readonly [key: string]: unknown }

export function agencyLabel(row: Row): string {
  return `${String(row.agencyCode)} — ${String(row.agencyName)}`
}

export function productLabel(row: Row): string {
  return `${String(row.productCode)} — ${String(row.productName)}`
}
