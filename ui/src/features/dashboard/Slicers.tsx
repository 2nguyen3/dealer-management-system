import { FilterX } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { EntityMultiSelect } from '../../components/ui/EntityMultiSelect'
import { Select } from '../../components/ui/Select'
import { type FilterKey, type Filters } from './model'
import { t } from '@/lib/i18n/core'

export interface SlicerAvailability {
  agencyId: boolean
  typeId: boolean
  wardId: boolean
  productId: boolean
}

/** Checkbox changes stage the entire filter bar; chart selections commit directly. */
export function Slicers({
  month,
  months,
  onMonth,
  filters,
  available,
  onFilter,
  onApply,
  onReset,
}: {
  month: string
  months: { value: string; label: string }[]
  onMonth: (value: string) => void
  filters: Filters
  available: SlicerAvailability
  onFilter: (key: FilterKey, values: string[]) => void
  onApply: () => void
  onReset: () => void
}) {
  return (
    <section
      aria-label={t('Bộ lọc bảng điều khiển')}
      className="rounded-[18px] border-0 bg-card p-4 shadow-[var(--card-shadow)]"
    >
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(180px,1fr))] [&_.form-field]:mb-0">
        <Select
          id="dashboard-month"
          label={t('Tháng')}
          options={months}
          value={month}
          onChange={(event) => onMonth(event.target.value)}
        />
        {available.agencyId && (
          <EntityMultiSelect
            id="dashboard-agency"
            resource="agencies"
            label={t('Đại lý')}
            placeholder={t('Tất cả đại lý')}
            values={filters.agencyId}
            onChange={(values) => onFilter('agencyId', values)}
          />
        )}
        {available.typeId && (
          <EntityMultiSelect
            id="dashboard-type"
            resource="agency-types"
            label={t('Loại đại lý')}
            placeholder={t('Tất cả loại')}
            values={filters.typeId}
            onChange={(values) => onFilter('typeId', values)}
          />
        )}
        {available.wardId && (
          <EntityMultiSelect
            id="dashboard-ward"
            resource="wards"
            label={t('Phường/xã')}
            placeholder={t('Tất cả phường/xã')}
            values={filters.wardId}
            onChange={(values) => onFilter('wardId', values)}
          />
        )}
        {available.productId && (
          <EntityMultiSelect
            id="dashboard-product"
            resource="products"
            label={t('Mặt hàng')}
            placeholder={t('Tất cả mặt hàng')}
            values={filters.productId}
            onChange={(values) => onFilter('productId', values)}
          />
        )}
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onApply}>
          {t('Áp dụng')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={<FilterX className="size-4" aria-hidden="true" />}
          onClick={onReset}
        >
          {t('Xóa bộ lọc')}
        </Button>
      </div>
    </section>
  )
}
