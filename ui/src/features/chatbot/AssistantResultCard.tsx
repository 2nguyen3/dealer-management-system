import { ArrowUpRight, BarChart3, ChartLine, Table2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ToggleGroup, ToggleGroupItem } from '@/components/shadcn/toggle-group'
import { Select } from '@/components/ui/Select'
import { formatDateTime } from '@/lib/formatters'
import { t } from '@/lib/i18n/core'
import type { FunctionCode } from '@/lib/types'
import { cn } from '@/lib/utils'
import { allowsNavigation, routePermissions } from '../../app/navigation'
import { SOURCE_ROUTES, type ChatbotTable } from './contract'
import { formatResultCell, resultColumnLabel } from './resultFormat'
import {
  buildAssistantChart,
  type AssistantChartMetric,
  type AssistantChartPoint,
  type AssistantResultRenderer,
} from './resultModel'

export interface AssistantResultCardProps {
  table: ChatbotTable
  hasPermission: (code: FunctionCode) => boolean
  state?: AssistantResultState
  onStateChange?: (state: AssistantResultState) => void
}

export interface AssistantResultState {
  view: 'table' | 'chart'
  metricKey: string
  chartStyle: 'bar' | 'line'
}

function ResultTable({ table }: { table: ChatbotTable }) {
  return (
    <div
      role="region"
      aria-label={t('Bảng dữ liệu')}
      tabIndex={0}
      className="max-h-64 max-w-full overflow-auto focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <table className="w-full text-xs tabular-nums">
        <thead className="sticky top-0 bg-background">
          <tr>
            {table.columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'px-2.5 py-1.5 font-medium whitespace-nowrap text-muted-foreground',
                  column.type === 'code' || column.type === 'text'
                    ? 'text-start'
                    : 'text-end',
                )}
              >
                {resultColumnLabel(column.key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.length === 0 ? (
            <tr>
              <td
                colSpan={table.columns.length}
                className="px-2.5 py-3 text-center text-muted-foreground"
              >
                {t('Không có dữ liệu phù hợp.')}
              </td>
            </tr>
          ) : (
            table.rows.map((row, index) => (
              <tr key={index} className="border-t">
                {table.columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      'px-2.5 py-1.5',
                      column.type === 'code' || column.type === 'text'
                        ? 'text-start'
                        : 'text-end whitespace-nowrap',
                      column.type === 'code' && 'font-mono text-[11px]',
                    )}
                  >
                    {formatResultCell(column.type, row[column.key] ?? null)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}

function ResultChart({
  metric,
  style,
}: {
  metric: AssistantChartMetric
  style: 'bar' | 'line'
}) {
  const Chart = style === 'bar' ? BarChart : LineChart
  const label = resultColumnLabel(metric.column.key)
  return (
    <div
      role="img"
      aria-label={label}
      className="h-60 min-w-0 w-full px-1 pt-3"
      style={{ height: 240 }}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <Chart
          data={metric.points}
          margin={{ top: 8, right: 12, bottom: 4, left: 12 }}
        >
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="category"
            tick={{ fontSize: 10, fill: 'var(--chart-axis)' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value: string) =>
              value.length > 12 ? `${value.slice(0, 11)}…` : value
            }
            minTickGap={16}
            interval="preserveStartEnd"
          />
          <YAxis hide domain={[0, 'auto']} />
          <Tooltip
            cursor={{ stroke: 'var(--border)', fill: 'var(--muted)' }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as
                AssistantChartPoint | undefined
              if (!active || !point) return null
              return (
                <div className="max-w-60 rounded-xl border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                  <p className="break-words font-medium">{point.category}</p>
                  <p className="mt-1 break-words tabular-nums">
                    {label}: {formatResultCell(metric.column.type, point.raw)}
                  </p>
                </div>
              )
            }}
          />
          {style === 'bar' ? (
            <Bar
              dataKey="value"
              name={label}
              fill="var(--chart-1)"
              radius={[4, 4, 0, 0]}
              maxBarSize={32}
              isAnimationActive={false}
            />
          ) : (
            <Line
              dataKey="value"
              name={label}
              type="linear"
              stroke="var(--chart-1)"
              strokeWidth={2}
              dot={{ r: 3, fill: 'var(--chart-1)' }}
              connectNulls={false}
              isAnimationActive={false}
            />
          )}
        </Chart>
      </ResponsiveContainer>
    </div>
  )
}

/** Only locally authored renderers are executable; reply cells remain React text. */
const renderResult: AssistantResultRenderer = (component) => {
  switch (component.kind) {
    case 'table':
      return <ResultTable table={component.table} />
    case 'chart':
      return <ResultChart metric={component.metric} style={component.style} />
  }
}

export function AssistantResultCard({
  table,
  hasPermission,
  state: controlledState,
  onStateChange,
}: AssistantResultCardProps) {
  const id = useId()
  const [localState, setLocalState] = useState<AssistantResultState>({
    view: 'table',
    metricKey: '',
    chartStyle: 'bar',
  })
  const state = controlledState ?? localState
  const { view, chartStyle, metricKey } = state
  const updateState = (patch: Partial<AssistantResultState>) => {
    const next = { ...state, ...patch }
    if (controlledState === undefined) setLocalState(next)
    onStateChange?.(next)
  }
  const chart = buildAssistantChart(table)
  const metric =
    chart?.metrics.find((item) => item.column.key === metricKey) ??
    chart?.metrics[0]
  // Only constant, own-property routes may become links, never URLs from a reply.
  const route = Object.hasOwn(SOURCE_ROUTES, table.tool)
    ? SOURCE_ROUTES[table.tool]
    : undefined
  const canOpen =
    route !== undefined &&
    allowsNavigation(hasPermission, routePermissions[route])
  const showChart = view === 'chart' && metric !== undefined

  return (
    <figure
      aria-labelledby={`${id}-title`}
      className="mt-2 min-w-0 max-w-full shrink-0 overflow-hidden rounded-[18px] border bg-card text-card-foreground"
    >
      <figcaption
        id={`${id}-title`}
        className="border-b px-3 py-2 text-xs font-medium break-words"
      >
        {table.title}
      </figcaption>
      {metric && (
        <div className="grid min-w-0 gap-2 border-b p-2">
          <ToggleGroup
            type="single"
            size="sm"
            value={showChart ? 'chart' : 'table'}
            onValueChange={(next) => {
              if (next === 'table' || next === 'chart')
                updateState({ view: next })
            }}
            aria-label={t('Kiểu hiển thị {title}', { title: table.title })}
          >
            <ToggleGroupItem value="table" className="gap-1.5 px-2 text-xs">
              <Table2 className="size-3.5" aria-hidden="true" />
              {t('Bảng dữ liệu')}
            </ToggleGroupItem>
            <ToggleGroupItem value="chart" className="gap-1.5 px-2 text-xs">
              <BarChart3 className="size-3.5" aria-hidden="true" />
              {t('Biểu đồ')}
            </ToggleGroupItem>
          </ToggleGroup>
          {showChart && (
            <>
              <Select
                label={t('Chỉ số')}
                value={metric.column.key}
                options={(chart?.metrics ?? []).map((item) => ({
                  value: item.column.key,
                  label: resultColumnLabel(item.column.key),
                }))}
                onChange={(event) =>
                  updateState({ metricKey: event.currentTarget.value })
                }
                className="h-8 min-w-0 text-xs"
                contentClassName="z-[80]"
              />
              <ToggleGroup
                type="single"
                size="sm"
                value={chartStyle}
                onValueChange={(next) => {
                  if (next === 'bar' || next === 'line')
                    updateState({ chartStyle: next })
                }}
                aria-label={t('Biểu đồ')}
              >
                <ToggleGroupItem value="bar" className="gap-1.5 px-2 text-xs">
                  <BarChart3 className="size-3.5" aria-hidden="true" />
                  {t('Dạng cột')}
                </ToggleGroupItem>
                <ToggleGroupItem value="line" className="gap-1.5 px-2 text-xs">
                  <ChartLine className="size-3.5" aria-hidden="true" />
                  {t('Dạng đường')}
                </ToggleGroupItem>
              </ToggleGroup>
            </>
          )}
        </div>
      )}
      {renderResult(
        showChart
          ? { kind: 'chart', metric, style: chartStyle }
          : { kind: 'table', table },
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="min-w-0 break-words">
          {t('{shown}/{total} dòng · cập nhật {time}', {
            shown: table.rows.length,
            total: table.totalRows,
            time: formatDateTime(table.asOf),
          })}
        </span>
        {canOpen && route && (
          <Link
            to={route}
            className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
          >
            {t('Mở dữ liệu nguồn')}
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </Link>
        )}
      </div>
    </figure>
  )
}
