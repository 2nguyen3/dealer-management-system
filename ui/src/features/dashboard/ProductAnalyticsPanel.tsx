import { Package, PackageX } from 'lucide-react'
import { useState } from 'react'
import { allowsNavigation, routePermissions } from '../../app/navigation'
import { RoundedBarChart } from '../../components/charts/MebiusCharts'
import { SortMenu } from '../../components/data/SortControls'
import { useSort } from '../../components/data/sorting'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { formatQuantity } from '../../lib/formatters'
import { t } from '../../lib/i18n/core'
import { useAuth } from '../authentication/useAuth'
import { CatalogSelect } from '../master_data/CatalogSelect'
import {
  FilterReset,
  SearchField,
  TableSkeleton,
  ToggleFilter,
} from '../master_data/listParts'
import { product } from '../master_data/masterContracts'
import { countWhere, num, ratioOf } from '../master_data/summaryData'
import {
  ChartTile,
  MeterTile,
  MiniTable,
  StatTile,
  SummaryGrid,
} from '../master_data/summaryParts'
import { useSourcePage } from '../payment_receipts/useSourcePage'

const STOCK_BARS = 12
const sorts = [
  { field: 'name', label: t('Tên mặt hàng') },
  { field: 'stock', label: t('Tồn hiện tại'), firstDirection: 'desc' as const },
  {
    field: 'sellingPrice',
    label: t('Giá bán'),
    firstDirection: 'desc' as const,
  },
  { field: 'id', label: t('Thứ tự tạo') },
]

/** The same products parser and cursor endpoint as the catalogue, without CRUD. */
export function ProductAnalyticsPanel() {
  const { hasPermission } = useAuth()
  const [filters, setFilters] = useState({
    q: '',
    status: '',
    unitId: '',
    limit: '25',
  })
  const sort = useSort()
  const list = useSourcePage(
    '/products',
    { ...filters, ...sort.params },
    product,
  )
  const items = list.items
  const priced = countWhere(
    items,
    (item) => item.sellingPrice !== null && item.sellingPrice !== undefined,
  )
  const empty = countWhere(items, (item) => num(item.stock) <= 0)
  const bars = items
    .slice(0, STOCK_BARS)
    .map((item) => ({ name: String(item.code), stock: num(item.stock) }))
  const activeFilters = [
    filters.q.trim(),
    filters.status,
    filters.unitId,
  ].filter(Boolean).length
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-[18px] border bg-card p-4">
        <SearchField
          id="dashboard-product-search"
          value={filters.q}
          onChange={(q) => setFilters({ ...filters, q })}
          placeholder={t('Tìm kiếm')}
        />
        {allowsNavigation(hasPermission, routePermissions['/units']) && (
          <div className="w-48">
            <CatalogSelect
              id="dashboard-product-unit"
              label={t('Đơn vị tính')}
              value={filters.unitId}
              onChange={(unitId) => setFilters({ ...filters, unitId })}
              path="/units"
              emptyLabel={t('Tất cả')}
            />
          </div>
        )}
        <ToggleFilter
          label={t('Trạng thái')}
          value={filters.status}
          onChange={(status) => setFilters({ ...filters, status })}
          options={[
            { value: 'ACTIVE', label: t('Hoạt động') },
            { value: 'INACTIVE', label: t('Ngừng hoạt động') },
          ]}
        />
        <SortMenu options={sorts} sort={sort.sort} onChange={sort.setSort} />
        <FilterReset
          count={activeFilters}
          onReset={() =>
            setFilters({ ...filters, q: '', status: '', unitId: '' })
          }
        />
        <Button variant="outline" onClick={list.reload}>
          {t('Tải lại')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {t('Trang hiện tại')} · {t('{count} dòng', { count: items.length })}
      </p>
      {list.error ? (
        <Alert type="error">
          {list.error}
          <Button variant="outline" onClick={list.reload}>
            {t('Thử lại')}
          </Button>
        </Alert>
      ) : list.loading ? (
        <TableSkeleton columns={3} label={t('Đang tải dữ liệu…')} />
      ) : !items.length ? (
        <EmptyState title={t('Không có dữ liệu.')} />
      ) : (
        <SummaryGrid
          label={t('Tổng quan danh sách')}
          partial={list.hasMore || list.hasPrevious}
          className="lg:grid-cols-4"
        >
          <StatTile
            label={t('Mặt hàng')}
            value={items.length}
            icon={<Package />}
          />
          <StatTile
            label={t('Hết hàng')}
            value={empty}
            icon={<PackageX />}
            hint={empty ? t('Cần nhập thêm') : t('Đều còn hàng')}
          />
          <MeterTile
            title={t('Mặt hàng đã có giá bán')}
            ratio={ratioOf(priced, items.length)}
            caption={t('{value}/{count} mặt hàng', {
              value: priced,
              count: items.length,
            })}
            color="var(--success)"
            legend={[
              { key: 'priced', label: t('Đã có giá bán'), value: priced },
              {
                key: 'unpriced',
                label: t('Chưa nhập lần nào'),
                value: items.length - priced,
              },
            ]}
          />
          <ChartTile
            title={t('Tồn hiện tại')}
            className="lg:col-span-4"
            table={
              <MiniTable
                caption={t('Tồn hiện tại')}
                head={[t('Mã hàng'), t('Tồn hiện tại')]}
                rows={items
                  .slice(0, STOCK_BARS)
                  .map((item) => [
                    String(item.code),
                    formatQuantity(String(item.stock)),
                  ])}
              />
            }
          >
            <RoundedBarChart
              data={bars}
              xKey="name"
              height={240}
              series={[{ key: 'stock', label: t('Tồn hiện tại') }]}
            />
          </ChartTile>
        </SummaryGrid>
      )}
      <Pagination
        limit={Number(filters.limit)}
        onLimitChange={(limit) =>
          setFilters({ ...filters, limit: String(limit) })
        }
        totalShowing={items.length}
        hasNext={list.hasMore}
        hasPrevious={list.hasPrevious}
        onNext={list.next}
        onPrevious={list.previous}
        isLoading={list.loading}
      />
    </div>
  )
}
