import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Boxes,
  CircleOff,
  CreditCard,
  FileText,
  Globe,
  HandCoins,
  PackageCheck,
  PieChart,
  Scale,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { ChartCard } from '../../components/blocks/ChartCard'
import { KpiCard } from '../../components/blocks/KpiCard'
import {
  DonutChart,
  LegendList,
  RadialRings,
} from '../../components/charts/MebiusCharts'
import { Stagger, StaggerItem } from '../../components/motion/Motion'
import {
  formatCompactVND,
  formatPercent,
  formatPlain,
  toNumber,
} from '../../lib/chart'
import { formatVND } from '../../lib/formatters'
import { cn } from '../../lib/utils'
import type { ReportKind, ReportPage, ReportRow } from './contracts'
import {
  ChartDataTable,
  FlowChart,
  GroupedBarChart,
  RankedBarChart,
  type ChartSeries,
} from './charts'
import { columnLabels } from './display'
import {
  allZero,
  compositionOf,
  debtFlow,
  flowData,
  inventoryCounts,
  rankRows,
  salesShare,
  timelineRows,
  type ChartDatum,
  type Composition,
} from './insights'
import { t } from '@/lib/i18n/core'

const FILTERED = t('Tổng đã lọc')
const THIS_PAGE = t('Trang này')

interface Kpi {
  label: string
  value: ReactNode
  exactValue?: string
  hint?: string
  icon: ReactNode
}

function moneyKpi(
  label: string,
  totals: ReportRow | undefined,
  key: string,
  icon: ReactNode,
  hint = FILTERED,
): Kpi {
  const raw = totals?.[key] ?? '0'
  return {
    label,
    value: formatCompactVND(toNumber(raw)),
    exactValue: formatVND(raw),
    hint,
    icon,
  }
}

function countKpi(
  label: string,
  value: number | string,
  icon: ReactNode,
  hint: string,
): Kpi {
  return {
    label,
    value: formatPlain(toNumber(value)),
    hint,
    icon,
  }
}

function kpisOf(kind: ReportKind, page: ReportPage): Kpi[] {
  const totals = page.totals
  switch (kind) {
    case 'sales': {
      const share = salesShare(totals)
      return [
        moneyKpi(t('Doanh số'), totals, 'salesAmount', <TrendingUp />),
        moneyKpi(
          t('Doanh số toàn công ty'),
          totals,
          'companySalesAmount',
          <Banknote />,
          t('Cùng kỳ, mọi đại lý'),
        ),
        {
          label: t('Tỷ trọng'),
          value: share === null ? '—' : formatPercent(share),
          hint: t('Doanh số đã lọc / toàn công ty'),
          icon: <PieChart />,
        },
        countKpi(
          t('Số phiếu xuất'),
          totals?.numberOfIssues ?? 0,
          <FileText />,
          FILTERED,
        ),
      ]
    }
    case 'debt':
      return [
        moneyKpi(t('Nợ đầu kỳ'), totals, 'openingDebt', <Scale />),
        moneyKpi(t('Phát sinh nợ'), totals, 'debtIncrease', <ArrowUpRight />),
        moneyKpi(t('Đã thu'), totals, 'paidAmount', <ArrowDownLeft />),
        moneyKpi(t('Nợ cuối kỳ'), totals, 'closingDebt', <Wallet />, FILTERED),
      ]
    case 'inventory': {
      const counts = inventoryCounts(page.items)
      const hint = THIS_PAGE
      return [
        countKpi(t('Mặt hàng'), counts.products, <Boxes />, hint),
        countKpi(t('Có nhập/xuất'), counts.moving, <PackageCheck />, hint),
        countKpi(t('Có xuất bán'), counts.issued, <TrendingUp />, hint),
        countKpi(t('Hết tồn cuối kỳ'), counts.outOfStock, <CircleOff />, hint),
      ]
    }
    case 'product-sales': {
      const allProducts = toNumber(totals?.allProductsSalesAmount)
      const share =
        allProducts > 0 ? toNumber(totals?.salesAmount) / allProducts : null
      return [
        moneyKpi(t('Doanh số'), totals, 'salesAmount', <TrendingUp />),
        moneyKpi(
          t('Tổng doanh số'),
          totals,
          'allProductsSalesAmount',
          <Banknote />,
        ),
        {
          label: t('Tỷ trọng'),
          value: share === null ? '—' : formatPercent(share),
          hint: `${t('Mặt hàng')} / ${t('Tổng doanh số')}`,
          icon: <PieChart />,
        },
        countKpi(
          t('Mặt hàng có giao dịch'),
          page.items.length,
          <Boxes />,
          THIS_PAGE,
        ),
        countKpi(
          t('Lượt xuất'),
          page.items.reduce(
            (sum, row) => sum + toNumber(row.numberOfIssues),
            0,
          ),
          <FileText />,
          t('Cộng số phiếu theo mặt hàng · trang này'),
        ),
      ]
    }
    case 'collections':
      return [
        moneyKpi(
          t('Tổng thu'),
          totals,
          'totalAmount',
          <HandCoins />,
          t('{count} phiếu thu', {
            count: formatPlain(toNumber(totals?.receiptCount ?? 0)),
          }),
        ),
        moneyKpi(t('Tiền mặt'), totals, 'cashAmount', <Banknote />),
        moneyKpi(
          t('Chuyển khoản'),
          totals,
          'bankTransferAmount',
          <CreditCard />,
        ),
        moneyKpi(t('Trực tuyến'), totals, 'onlineAmount', <Globe />),
      ]
  }
}

function series(key: string, color: string, label?: string): ChartSeries {
  return { key, color, label: label ?? columnLabels[key] ?? key }
}

interface ChartSpec {
  title: string
  description: string
  data: ChartDatum[]
  keys: string[]
  nameHeader: string
  chart: ReactNode
}

function ranked(
  kind: ReportKind,
  items: ReportRow[],
  title: string,
  measure: ChartSeries,
  nameHeader: string,
): ChartSpec {
  const data = rankRows(kind, items, [measure.key])
  return {
    title,
    description: t('Top {count} · trang này', { count: data.length }),
    data,
    keys: [measure.key],
    nameHeader,
    chart: <RankedBarChart data={data} series={measure} />,
  }
}

function grouped(
  kind: ReportKind,
  items: ReportRow[],
  title: string,
  measures: ChartSeries[],
  nameHeader: string,
  measure?: string,
): ChartSpec {
  const keys = measures.map((m) => m.key)
  const data = rankRows(kind, items, keys, { limit: 8, axis: 'code', measure })
  return {
    title,
    description: t('{count} dòng lớn nhất · trang này', { count: data.length }),
    data,
    keys,
    nameHeader,
    chart: <GroupedBarChart data={data} series={measures} />,
  }
}

function flow(
  title: string,
  totals: ReportRow | undefined,
  steps: typeof debtFlow,
): ChartSpec {
  const data = flowData(totals, steps)
  return {
    title,
    description: FILTERED,
    data,
    keys: ['value'],
    nameHeader: t('Thành phần'),
    chart: <FlowChart data={data} />,
  }
}

function timeline(
  kind: ReportKind,
  items: ReportRow[],
  title: string,
  measures: ChartSeries[],
): ChartSpec {
  const keys = measures.map((m) => m.key)
  const data = timelineRows(kind, items, keys)
  return {
    title,
    description: t('{count} ngày · trang này', { count: data.length }),
    data,
    keys,
    nameHeader: t('Ngày'),
    chart: <GroupedBarChart data={data} series={measures} />,
  }
}

function chartsOf(kind: ReportKind, page: ReportPage): ChartSpec[] {
  const items = page.items
  switch (kind) {
    case 'sales':
      return [
        ranked(
          kind,
          items,
          t('Doanh số theo đại lý'),
          series('salesAmount', 'var(--chart-1)'),
          t('Đại lý'),
        ),
        ranked(
          kind,
          items,
          t('Số phiếu xuất theo đại lý'),
          series('numberOfIssues', 'var(--chart-2)'),
          t('Đại lý'),
        ),
      ]
    case 'debt':
      return [
        ranked(
          kind,
          items,
          t('Đại lý nợ nhiều nhất cuối kỳ'),
          series('closingDebt', 'var(--chart-1)'),
          t('Đại lý'),
        ),
        flow(t('Biến động công nợ trong kỳ'), page.totals, debtFlow),
      ]
    case 'inventory':
      return [
        ranked(
          kind,
          items,
          t('Tồn cuối kỳ theo mặt hàng'),
          series('closingStock', 'var(--chart-1)'),
          t('Mặt hàng'),
        ),
        grouped(
          kind,
          items,
          t('Nhập và xuất theo mặt hàng'),
          [
            series('receiptQuantity', 'var(--chart-1)'),
            series('issueQuantity', 'var(--chart-2)'),
          ],
          t('Mặt hàng'),
          'issueQuantity',
        ),
      ]
    case 'product-sales':
      return [
        ranked(
          kind,
          items,
          t('Mặt hàng doanh số cao nhất'),
          series('salesAmount', 'var(--chart-1)'),
          t('Mặt hàng'),
        ),
        ranked(
          kind,
          items,
          t('Mặt hàng bán nhiều nhất (số lượng)'),
          series('soldQuantity', 'var(--chart-3)'),
          t('Mặt hàng'),
        ),
      ]
    case 'collections':
      return [
        timeline(kind, items, t('Tiền thu theo ngày'), [
          series('cashAmount', 'var(--chart-1)'),
          series('bankTransferAmount', 'var(--chart-2)'),
          series('onlineAmount', 'var(--chart-3)'),
        ]),
        ranked(
          kind,
          items,
          t('Ngày thu nhiều nhất'),
          series('totalAmount', 'var(--chart-1)'),
          t('Ngày'),
        ),
      ]
  }
}

// Avoid a lone fifth tile: use three + two until all five have at least 180px.
// Four tiles keep balanced pairs until all four have at least 200px.
const kpiLayouts: Record<number, string> = {
  2: '@min-[25.75rem]/report-kpis:[--kpi-basis:var(--kpi-full-basis)]',
  3: '@min-[39rem]/report-kpis:[--kpi-basis:var(--kpi-full-basis)]',
  4: '@min-[25.75rem]/report-kpis:[--kpi-basis:calc(50%_-_0.375rem)] @min-[52.25rem]/report-kpis:[--kpi-basis:var(--kpi-full-basis)]',
  5: '@min-[35.25rem]/report-kpis:[--kpi-basis:calc(33.333333%_-_0.5rem)] @min-[59.25rem]/report-kpis:[--kpi-basis:var(--kpi-full-basis)]',
}

/** Only the report's real KPIs, with immediate authoritative values. */
export function ReportKpis({
  kind,
  page,
}: {
  kind: ReportKind
  page: ReportPage
}) {
  const kpis = kpisOf(kind, page)
  return (
    <div className="@container/report-kpis min-w-0">
      <Stagger
        className={cn(
          'flex flex-wrap gap-3 [--kpi-basis:100%]',
          kpiLayouts[kpis.length],
        )}
        style={
          {
            '--kpi-full-basis': `calc((100% - ${(kpis.length - 1) * 0.75}rem) / ${kpis.length})`,
          } as CSSProperties
        }
        aria-label={t('Chỉ số chính')}
        role="group"
      >
        {kpis.map((kpi) => (
          <StaggerItem
            key={kpi.label}
            className="min-w-0 grow basis-(--kpi-basis)"
          >
            <KpiCard
              label={kpi.label}
              value={kpi.value}
              exactValue={kpi.exactValue}
              hint={kpi.hint}
              icon={kpi.icon}
              className="h-full"
            />
          </StaggerItem>
        ))}
      </Stagger>
    </div>
  )
}

/** Donut (with centre total) or radial rings plus an exact-value legend. */
function CompositionVisual({ composition }: { composition: Composition }) {
  const { shape, parts, centerLabel, centerValue } = composition
  const longCenterValue = centerValue.length > 18
  return (
    <div className="grid min-w-0 items-center gap-4 @min-[30rem]/report-composition:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <div className="min-w-0">
        {shape === 'donut' ? (
          <DonutChart
            data={parts}
            centerLabel={centerLabel}
            centerValue={longCenterValue ? '' : centerValue}
            valueFormatter={formatCompactVND}
            height={200}
          />
        ) : (
          <RadialRings
            data={parts}
            centerLabel={centerLabel}
            centerValue={longCenterValue ? '' : centerValue}
            height={200}
          />
        )}
        {longCenterValue && (
          <p className="mt-2 text-center text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">
            {centerValue}
          </p>
        )}
      </div>
      <LegendList
        className="min-w-0 [&>li]:flex-wrap [&>li>span:last-child]:max-w-full [&>li>span:last-child]:min-w-0 [&>li>span:last-child]:[overflow-wrap:anywhere]"
        items={parts.map((part) => ({
          key: part.key,
          label: part.label,
          color: part.color,
          value: (
            <>
              {part.display}
              <span className="ms-1.5 text-xs font-normal text-muted-foreground">
                {formatPercent(part.ratio)}
              </span>
            </>
          ),
        }))}
      />
    </div>
  )
}

// Ranking pairs need width for names; grouped inventory/collection charts need
// more plotting room. Composition stays intrinsic-height in its own compact rail.
const chartLayouts: Record<ReportKind, string> = {
  sales:
    '@min-[52rem]/report-charts:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]',
  debt: '@min-[52rem]/report-charts:grid-cols-[minmax(0,1.6fr)_minmax(17rem,1fr)]',
  inventory:
    '@min-[52rem]/report-charts:grid-cols-[minmax(0,2.4fr)_minmax(17rem,1fr)]',
  'product-sales':
    '@min-[52rem]/report-charts:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]',
  collections:
    '@min-[52rem]/report-charts:grid-cols-[minmax(0,2.4fr)_minmax(17rem,1fr)]',
}

/** Chart cards (each with a table view) of a loaded report page. */
export function ReportCharts({
  kind,
  page,
}: {
  kind: ReportKind
  page: ReportPage
}) {
  const composition = compositionOf(kind, page.totals, page.items)
  const compositionRows: ChartDatum[] = composition.parts.map((part) => ({
    id: part.key,
    label: part.label,
    name: part.label,
    display: { value: part.display, ratio: formatPercent(part.ratio) },
  }))
  const rankingPair = kind === 'sales' || kind === 'product-sales'
  return (
    <div className="@container/report-charts min-w-0">
      <Stagger
        className={cn('grid grid-cols-1 items-start gap-4', chartLayouts[kind])}
        delay={0.15}
      >
        <div className="@container/report-measures min-w-0">
          <div
            className={cn(
              'grid grid-cols-1 items-start gap-4',
              rankingPair && '@min-[46rem]/report-measures:grid-cols-2',
            )}
          >
            {chartsOf(kind, page).map((spec) => (
              <StaggerItem key={spec.title}>
                <ChartCard
                  title={spec.title}
                  description={spec.description}
                  isEmpty={!spec.data.length || allZero(spec.data, spec.keys)}
                  empty={
                    <p className="flex h-40 items-center justify-center text-center text-sm text-muted-foreground">
                      {t('Không có giá trị khác 0 để vẽ biểu đồ.')}
                    </p>
                  }
                  table={
                    <ChartDataTable
                      data={spec.data}
                      nameHeader={spec.nameHeader}
                      columns={spec.keys.map((key) => ({
                        key,
                        label:
                          key === 'value'
                            ? t('Giá trị')
                            : (columnLabels[key] ?? key),
                      }))}
                    />
                  }
                >
                  {spec.chart}
                </ChartCard>
              </StaggerItem>
            ))}
          </div>
        </div>
        <StaggerItem className="@container/report-composition">
          <ChartCard
            title={composition.title}
            description={composition.shape === 'rings' ? THIS_PAGE : FILTERED}
            isEmpty={
              composition.shape === 'donut' &&
              composition.parts.every((part) => !part.value)
            }
            empty={
              <p className="flex h-40 items-center justify-center text-center text-sm text-muted-foreground">
                {t('Chưa có giá trị trong kỳ.')}
              </p>
            }
            table={
              <ChartDataTable
                data={compositionRows}
                nameHeader={t('Thành phần')}
                columns={[
                  { key: 'value', label: t('Giá trị') },
                  { key: 'ratio', label: t('Tỷ lệ') },
                ]}
              />
            }
          >
            <CompositionVisual composition={composition} />
          </ChartCard>
        </StaggerItem>
      </Stagger>
    </div>
  )
}
