import { RoundedBarChart } from '../../components/charts/MebiusCharts'
import { EmptyState } from '../../components/ui/EmptyState'
import { formatCompactVND, formatPlain } from '../../lib/chart'
import { formatVND } from '../../lib/formatters'
import { t } from '../../lib/i18n/core'
import type { Agency, AgencyType } from '../../lib/types'
import { num, partsBy, ratioOf, sumBy } from '../master_data/summaryData'
import {
  ChartTile,
  DonutTile,
  MeterTile,
  MiniTable,
  SummaryGrid,
} from '../master_data/summaryParts'

/** Only the filtered cursor page contributes to these charts. */
export function AgencyAnalytics({
  agencies,
  agencyTypes,
  partial,
}: {
  agencies: Agency[]
  agencyTypes: AgencyType[]
  partial: boolean
}) {
  if (!agencies.length) return <EmptyState title={t('Không tìm thấy đại lý')} />
  const limitOf = (agency: Agency) => {
    const type = agencyTypes.find((item) => item.id === agency.typeId)
    const limit = num(agency.maxDebt || type?.maxDebt)
    return limit > 0 ? limit : null
  }
  const active = agencies.filter((agency) => agency.status === 'ACTIVE')
  const limited = active.filter((agency) => limitOf(agency) !== null)
  const debt = sumBy(limited, (agency) => Math.max(0, num(agency.debt)))
  const limit = sumBy(limited, (agency) => limitOf(agency) ?? 0)
  const byWard = partsBy(
    agencies,
    (agency) => agency.wardId,
    (agency) =>
      agency.wardName || t('Phường/xã #{wardId}', { wardId: agency.wardId }),
    (agency) => num(agency.debt),
  ).map((part) => ({ name: part.label, debt: part.value }))
  return (
    <SummaryGrid
      label={t('Biểu đồ đại lý trên trang')}
      partial={partial}
      className="lg:grid-cols-6"
    >
      <DonutTile
        title={t('Đại lý theo loại')}
        centerLabel={t('đại lý')}
        head={[t('Loại'), t('Số đại lý')]}
        data={partsBy(
          agencies,
          (agency) => agency.typeId,
          (agency) =>
            agency.typeName || t('Loại {typeId}', { typeId: agency.typeId }),
        )}
      />
      <ChartTile
        title={t('Nợ theo phường/xã')}
        table={
          <MiniTable
            caption={t('Nợ theo phường/xã')}
            head={[t('Phường/xã'), t('Nợ hiện tại')]}
            rows={byWard.map((row) => [row.name, formatVND(String(row.debt))])}
          />
        }
      >
        <RoundedBarChart
          data={byWard}
          xKey="name"
          height={190}
          valueFormatter={formatCompactVND}
          series={[{ key: 'debt', label: t('Nợ hiện tại') }]}
        />
      </ChartTile>
      <MeterTile
        title={t('Hạn mức nợ đã dùng')}
        ratio={ratioOf(debt, limit)}
        caption={t('{count} đại lý hoạt động', {
          count: formatPlain(limited.length),
        })}
        color={
          ratioOf(debt, limit) >= 0.9
            ? 'var(--destructive)'
            : ratioOf(debt, limit) >= 0.7
              ? 'var(--warning)'
              : 'var(--chart-1)'
        }
        legend={[
          {
            key: 'debt',
            label: t('Nợ hiện tại'),
            value: formatCompactVND(debt),
          },
          { key: 'limit', label: t('Hạn mức'), value: formatCompactVND(limit) },
        ]}
      />
    </SummaryGrid>
  )
}
