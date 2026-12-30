import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nativeSelectBridge } from './selectTestUtils'
import { ReportsPage } from '../features/reports/ReportsPage'
import {
  reports,
  vietnamMonth,
  type ReportKind,
} from '../features/reports/contracts'
import { presetPeriod } from '../features/reports/periods'
import {
  displayValue,
  exportHint,
  isNumeric,
  periodLabel,
  sortLabel,
  sortableColumns,
  visibleColumns,
} from '../features/reports/display'
import * as api from '../lib/api'
import { formatVND } from '../lib/formatters'
import * as exports from '../features/reports/export'
import { toast } from 'sonner'

vi.mock('sonner', () => ({
  toast: {
    loading: vi.fn(() => 202),
    success: vi.fn(),
    error: vi.fn(),
    dismiss: vi.fn(),
  },
}))
import { huge, reportFixture } from './reportFixtures'

const auth = vi.hoisted(() => ({
  user: { id: '1' },
  allowedFunctions: ['reports.read', 'sales.read', 'debt.read'],
}))
vi.mock('../features/authentication/useAuth', () => ({ useAuth: () => auth }))

const pickerLabels: Record<string, string> = {
  agencyId: 'Đại lý',
  typeId: 'Loại đại lý',
  productId: 'Mặt hàng',
}
let pickerRows: Record<string, unknown>[] = []

const tabNames: Record<ReportKind, string> = {
  sales: 'Doanh số đại lý',
  debt: 'Công nợ',
  inventory: 'Xuất nhập tồn',
  'product-sales': 'Doanh số mặt hàng',
  collections: 'Thu tiền',
}

function apply() {
  fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }))
}
/** Radix tabs activate on primary mouse down. */
function openTab(kind: ReportKind) {
  fireEvent.mouseDown(screen.getByRole('tab', { name: tabNames[kind] }))
}
function exportTrigger() {
  return screen.getByRole('button', {
    name: /Xuất báo cáo/,
  }) as HTMLButtonElement
}
/** The reason export is unavailable, read through `aria-describedby`. */
function shownExportReason() {
  const id = exportTrigger().getAttribute('aria-describedby')
  return (id && document.getElementById(id)?.textContent) || ''
}
async function exportAs(format: 'pdf' | 'xlsx') {
  fireEvent.keyDown(exportTrigger(), { key: 'Enter' })
  fireEvent.click(
    await screen.findByRole('menuitem', {
      name: `Xuất ${format.toUpperCase()}`,
    }),
  )
}
/** Waits for the detailed table to show the fixture source row. */
function sourceRow() {
  return screen.findByRole('cell', { name: 'Đại lý nguồn' })
}
function response(path: string) {
  const url = new URL(path, 'http://test')
  const kind = url.pathname.split('/').pop() as ReportKind
  return {
    data: reportFixture(
      kind,
      url.searchParams.get('fromDate')!,
      url.searchParams.get('toDate')!,
    ),
    status: 200,
    etag: null,
  }
}
/** Non-report reads: picker searches, including the wards catalogue. */
function lookup(path: string) {
  const items = path.startsWith('/wards')
    ? [
        { id: 1, code: '26740', name: 'Phường Sài Gòn', kind: 'WARD' },
        { id: 2, code: '26741', name: 'Phường Bến Thành', kind: 'WARD' },
      ]
    : pickerRows
  return {
    data: {
      items,
      pagination: { limit: 20, hasMore: false, nextCursor: null },
    },
    status: 200,
    etag: null,
  }
}
function route(path: string) {
  return path.startsWith('/reports/') ? response(path) : lookup(path)
}
function reportCalls() {
  return vi
    .mocked(api.apiFetch)
    .mock.calls.filter(([path]) => String(path).startsWith('/reports/'))
}
function filterTrigger(label: string) {
  return screen.getByRole('button', { name: new RegExp(`^${label} `) })
}
/** Selects the actual filter checkbox, never a native single-select bridge. */
async function choose(label: string, id: string) {
  const user = userEvent.setup()
  pickerRows = [{ id, code: `PK-${id}`, name: 'Bản ghi chọn' }]
  const trigger = filterTrigger(label)
  await user.click(trigger)
  const checkbox = await screen.findByRole('checkbox', {
    name: `PK-${id} — Bản ghi chọn`,
  })
  await user.click(checkbox)
  expect(checkbox.getAttribute('aria-checked')).toBe('true')
  expect(trigger.textContent).toBe(`PK-${id} — Bản ghi chọn`)
  await user.click(trigger)
}

describe('authoritative reports', { timeout: 20000 }, () => {
  afterEach(() => vi.unstubAllGlobals())
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
    pickerRows = []
    auth.user = { id: '1' }
    auth.allowedFunctions = ['reports.read', 'sales.read', 'debt.read']
    vi.spyOn(api, 'apiFetch').mockImplementation(
      async (path) => route(path) as never,
    )
  })

  it.each(Object.keys(reports) as ReportKind[])(
    'reads only selected %s on explicit apply with KPIs, charts and table',
    async (kind) => {
      render(<ReportsPage />)
      expect(api.apiFetch).not.toHaveBeenCalled()
      if (kind !== 'sales') openTab(kind)
      expect(
        screen
          .getByRole('tab', { name: tabNames[kind] })
          .getAttribute('aria-selected'),
      ).toBe('true')
      const filter = reports[kind].filters[0]!
      await choose(pickerLabels[filter]!, '9223372036854775807')
      expect(reportCalls()).toHaveLength(0)
      apply()
      const region = await screen.findByRole('region', {
        name: reports[kind].label,
      })
      expect(reportCalls()).toHaveLength(1)
      const [path, options] = reportCalls()[0]!
      expect(path).toContain(`/reports/${kind}?`)
      expect(path).toContain(`${filter}=9223372036854775807`)
      expect(path).toContain(
        'sort=' + encodeURIComponent(reports[kind].sorts[0]!),
      )
      expect(path).toContain('limit=100')
      expect(options?.headers).toEqual({ Accept: 'application/json' })
      // Database IDs are request values only; the table shows codes/names.
      expect(screen.queryByText('9223372036854775807')).toBeNull()
      const product = kind === 'inventory' || kind === 'product-sales'
      expect(
        within(region).getByRole('cell', {
          name:
            kind === 'collections'
              ? '05/10/2026'
              : product
                ? 'MH-01'
                : 'DL-101',
        }),
      ).toBeTruthy()
      expect(screen.queryByRole('columnheader', { name: 'ID' })).toBeNull()
      expect(
        screen.getByText(/^Kỳ báo cáo: \d{2}\/\d{2}\/\d{4} – /),
      ).toBeTruthy()
      const generated = document.querySelector('time')!
      expect(generated.getAttribute('dateTime')).toBe(
        '2026-10-30T00:39:22.123456+00:00',
      )
      expect(generated.textContent).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/)
      // KPI strip and three chart cards (two measures + composition) with a
      // table view each.
      const kpis = within(region).getByRole('group', { name: 'Chỉ số chính' })
      expect(kpis.children).toHaveLength(
        kind === 'product-sales' ? 5 : kind === 'collections' ? 3 : 4,
      )
      expect(
        within(region).getAllByRole('radio', { name: 'Bảng số liệu' }),
      ).toHaveLength(3)
      const footer = region.querySelector('tfoot')
      if (kind === 'inventory') expect(footer).toBeNull()
      else expect(footer!.textContent).toContain('Tổng toàn bộ kết quả đã lọc')
      if (kind === 'sales') {
        expect(within(kpis).getByText('Số phiếu xuất')).toBeTruthy()
        expect(within(kpis).getByText('999')).toBeTruthy()
        expect(within(footer as HTMLElement).getByText('999')).toBeTruthy()
        const rate = screen.getByText('0,0001 %')
        expect(rate.className).toContain('cell-number')
        expect(within(kpis).getByText('Doanh số toàn công ty')).toBeTruthy()
        expect(kpis.textContent).toContain(`(${formatVND(huge + '00')})`)
        expect(within(kpis).getByText('Tỷ trọng')).toBeTruthy()
        expect(screen.getByText('Tỷ trọng trong doanh số công ty')).toBeTruthy()
        expect(screen.queryByText(huge)).toBeNull()
        expect(screen.queryByText(/Doanh số thuần|Hàng trả lại/)).toBeNull()
        // Compact KPI values keep the exact amount for assistive technology.
        expect(kpis.textContent).toContain(`(${formatVND(huge)})`)
      }
      if (kind === 'debt') {
        expect(within(kpis).getByText('Nợ cuối kỳ')).toBeTruthy()
        expect(within(kpis).getByText('Đã thu')).toBeTruthy()
        expect(screen.getByText('Biến động công nợ trong kỳ')).toBeTruthy()
        // A prepaid (negative) opening debt keeps its sign.
        expect(
          within(region).getAllByRole('cell', { name: '-5 ₫' }).length,
        ).toBeGreaterThan(0)
        expect(screen.queryByText(/Dư có|Cấn trừ/)).toBeNull()
      }
      if (kind === 'inventory') {
        expect(screen.getByText('0,001').className).toContain('cell-number')
        expect(screen.getByText('-0,001')).toBeTruthy()
        expect(within(kpis).getByText('Hết tồn cuối kỳ')).toBeTruthy()
        expect(within(kpis).getByText('Có xuất bán')).toBeTruthy()
        expect(screen.queryByText(/Điều chỉnh|Trả lại/)).toBeNull()
        // Every closing stock is zero: the ranked chart explains the blank.
        expect(
          screen.getByText('Không có giá trị khác 0 để vẽ biểu đồ.'),
        ).toBeTruthy()
      }
      if (kind === 'product-sales') {
        expect(
          screen.getByText('Mặt hàng bán nhiều nhất (số lượng)'),
        ).toBeTruthy()
        expect(screen.getByText('Mặt hàng doanh số cao nhất')).toBeTruthy()
        expect(screen.getByText('Mặt hàng dẫn đầu doanh số')).toBeTruthy()
      }
      if (kind === 'collections') {
        expect(within(kpis).getByText('Tổng thu')).toBeTruthy()
        expect(within(kpis).getByText('3 phiếu thu')).toBeTruthy()
        expect(within(kpis).getByText('Chuyển khoản (VNPAY)')).toBeTruthy()
        expect(screen.getByText('Tiền thu theo ngày')).toBeTruthy()
        expect(screen.getByText('Cơ cấu hình thức thu')).toBeTruthy()
        expect(
          within(region).getByRole('columnheader', { name: 'Số phiếu thu' }),
        ).toBeTruthy()
      }
    },
  )

  it('switches chart cards to an exact-value table view', async () => {
    render(<ReportsPage />)
    apply()
    await sourceRow()
    fireEvent.click(screen.getAllByRole('radio', { name: 'Bảng số liệu' })[0]!)
    const header = screen.getByRole('rowheader', {
      name: 'DL-101 — Đại lý nguồn',
    })
    expect(header.closest('tr')!.textContent).toContain(formatVND(huge))
  })

  it('re-sorts on the server from a column header and restarts at page one', async () => {
    render(<ReportsPage />)
    apply()
    await sourceRow()
    const header = screen.getByRole('columnheader', { name: 'Doanh số' })
    expect(header.getAttribute('aria-sort')).toBe('none')
    // Identity/rate columns are not in the sort enum and stay plain headers.
    expect(
      within(
        screen.getByRole('columnheader', { name: 'Tỷ lệ doanh số' }),
      ).queryByRole('button'),
    ).toBeNull()
    fireEvent.click(within(header).getByRole('button'))
    await waitFor(() => expect(reportCalls()).toHaveLength(2))
    expect(reportCalls()[1]![0]).toContain('sort=-salesAmount')
    expect(reportCalls()[1]![0]).not.toContain('cursor=')
    await sourceRow()
    expect(
      screen
        .getByRole('columnheader', { name: 'Doanh số' })
        .getAttribute('aria-sort'),
    ).toBe('descending')
    // The filter bar follows, so the applied query is not marked dirty.
    expect(
      nativeSelectBridge(screen.getByRole('combobox', { name: 'Sắp xếp' }))
        .value,
    ).toBe('-salesAmount')
    expect(exportTrigger().disabled).toBe(false)
    fireEvent.click(
      within(screen.getByRole('columnheader', { name: 'Doanh số' })).getByRole(
        'button',
      ),
    )
    await waitFor(() => expect(reportCalls()).toHaveLength(3))
    expect(reportCalls()[2]![0]).toContain('sort=salesAmount')
    await sourceRow()
    fireEvent.click(
      within(screen.getByRole('columnheader', { name: 'Doanh số' })).getByRole(
        'button',
      ),
    )
    // Third click returns to the report's default contract sort.
    await waitFor(() => expect(reportCalls()).toHaveLength(4))
    expect(reportCalls()[3]![0]).toContain(
      'sort=' + encodeURIComponent(reports.sales.sorts[0]!),
    )
  })

  it('keeps each tab independent and only reads the active report', async () => {
    render(<ReportsPage />)
    apply()
    await sourceRow()
    openTab('debt')
    expect(screen.queryByRole('cell', { name: 'Đại lý nguồn' })).toBeNull()
    expect(screen.getByRole('status').textContent).toContain(
      'Chưa có dữ liệu báo cáo',
    )
    expect(exportTrigger().disabled).toBe(true)
    expect(reportCalls()).toHaveLength(1)
    apply()
    await screen.findByRole('region', { name: reports.debt.label })
    expect(reportCalls()[1]![0]).toContain('/reports/debt?')
    expect(reportCalls()[1]![0]).toContain('sort=agencyId')
    openTab('sales')
    await screen.findByRole('region', { name: reports.sales.label })
    expect(reportCalls()[2]![0]).toContain('/reports/sales?')
  })

  it('applies period presets and resets filters to the current month', async () => {
    const month = vietnamMonth()
    const previous = presetPeriod('lastMonth', month)
    const current = presetPeriod('thisMonth', month)
    render(<ReportsPage />)
    const clear = screen.getByRole('button', { name: 'Xóa bộ lọc' })
    expect((clear as HTMLButtonElement).disabled).toBe(true)
    const [year, mon] = current.fromDate.split('-')
    expect(
      screen.getByRole('button', { name: `Từ ngày: 01/${mon}/${year}` }),
    ).toBeTruthy()
    expect(
      screen
        .getByRole('radio', { name: 'Tháng này' })
        .getAttribute('aria-checked'),
    ).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Tháng trước' }))
    await choose('Đại lý', '5')
    apply()
    await sourceRow()
    const first = reportCalls()[0]![0]
    expect(first).toContain(`fromDate=${previous.fromDate}`)
    expect(first).toContain(`toDate=${previous.toDate}`)
    expect(first).toContain('agencyId=5')
    fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }))
    expect(filterTrigger('Đại lý').textContent).toBe('Tất cả')
    apply()
    await waitFor(() => expect(reportCalls()).toHaveLength(2))
    const second = reportCalls()[1]![0]
    expect(second).toContain(`fromDate=${current.fromDate}`)
    expect(second).toContain(`toDate=${current.toDate}`)
    expect(second).not.toContain('agencyId=')
  })

  it('filters by agency type and ward through readable choices', async () => {
    render(<ReportsPage />)
    await choose('Loại đại lý', '3')
    apply()
    await sourceRow()
    expect(reportCalls()[0]![0]).toContain('typeId=3')
    openTab('debt')
    const ward = filterTrigger('Phường/xã')
    expect(ward.textContent).toBe('Tất cả phường/xã')
    fireEvent.click(ward)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm kiếm' }), {
      target: { value: 'Sài' },
    })
    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Phường Sài Gòn' }),
    )
    expect(ward.textContent).toBe('Phường Sài Gòn')
    const search = vi
      .mocked(api.apiFetch)
      .mock.calls.map(([path]) => String(path))
      .filter((path) => path.startsWith('/wards?'))
      .at(-1)
    expect(search).toContain(`q=${encodeURIComponent('Sài')}`)
    fireEvent.click(ward)
    apply()
    await waitFor(() => expect(reportCalls()).toHaveLength(2))
    expect(reportCalls()[1]![0]).toContain('wardId=1')
  })

  it('offers readable sort choices and no page-size control', async () => {
    render(<ReportsPage />)
    const sort = nativeSelectBridge(
      screen.getByRole('combobox', { name: 'Sắp xếp' }),
    )
    const labels = Array.from(sort.options).map((o) => o.textContent)
    expect(labels).toEqual([
      'Đại lý: cũ trước',
      'Đại lý: mới thêm trước',
      'Doanh số: thấp đến cao',
      'Doanh số: cao đến thấp',
      'Số phiếu xuất: thấp đến cao',
      'Số phiếu xuất: cao đến thấp',
    ])
    expect(Array.from(sort.options).map((o) => o.value)).toEqual(
      reports.sales.sorts,
    )
    expect(labels.join(' ')).not.toMatch(/ID|Tăng:|Giảm:/)
    // Every row is shown, so there is nothing to choose a page size for.
    expect(
      screen.queryByRole('combobox', { name: 'Số dòng mỗi trang' }),
    ).toBeNull()
    fireEvent.change(sort, { target: { value: '-numberOfIssues' } })
    apply()
    await sourceRow()
    expect(reportCalls()[0]![0]).toContain('sort=-numberOfIssues')
    expect(reportCalls()[0]![0]).toContain('limit=100')
  })

  it('shows an empty state and explains why export is disabled', () => {
    render(<ReportsPage />)
    const status = screen.getByRole('status')
    expect(status.textContent).toContain('Chưa có dữ liệu báo cáo')
    expect(status.textContent).toContain(
      'Chọn bộ lọc và nhấn Áp dụng để tải dữ liệu.',
    )
    const trigger = exportTrigger()
    expect(trigger.disabled).toBe(true)
    expect(trigger.getAttribute('title')).toBeNull()
    expect(
      document.getElementById(trigger.getAttribute('aria-describedby')!)!
        .textContent,
    ).toBe('Xem báo cáo trước để có thể xuất tệp.')
  })

  it.each(
    [
      ['sales.read'],
      ['sales.read', 'debt.read'],
      [],
      ['product.manage', 'agency.read'],
    ].map((grants) => ({ grants })),
  )('does not request with missing allOf grants $grants', ({ grants }) => {
    auth.allowedFunctions = grants
    render(<ReportsPage />)
    expect(screen.getByText(/Bạn không có quyền xem báo cáo/)).toBeTruthy()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.queryByRole('button', { name: /Xuất báo cáo/ })).toBeNull()
    expect(api.apiFetch).not.toHaveBeenCalled()
  })

  it('uses inventory defaults for a reader with only reports.read', async () => {
    auth.allowedFunctions = ['reports.read']
    render(<ReportsPage />)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Xuất nhập tồn',
    ])
    apply()
    await screen.findByRole('region', { name: 'Xuất nhập tồn' })
    expect(vi.mocked(api.apiFetch).mock.calls[0]![0]).toContain(
      'sort=productId',
    )
  })

  it('offers sales.read and debt.read readers the tabs their grants allow', () => {
    auth.allowedFunctions = ['reports.read', 'debt.read']
    render(<ReportsPage />)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Công nợ',
      'Xuất nhập tồn',
      'Thu tiền',
    ])
  })

  it('filters collections by a receipt type choice and by agency', async () => {
    render(<ReportsPage />)
    openTab('collections')
    const type = filterTrigger('Hình thức thu')
    fireEvent.click(type)
    expect(screen.getAllByRole('checkbox').map((o) => o.textContent)).toEqual([
      'Tất cả',
      'Tiền mặt',
      'Chuyển khoản (VNPAY)',
    ])
    expect(
      nativeSelectBridge(screen.getByRole('combobox', { name: 'Sắp xếp' }))
        .value,
    ).toBe('businessDate')
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Chuyển khoản (VNPAY)' }),
    )
    fireEvent.click(type)
    await choose('Đại lý', '4')
    apply()
    await screen.findByRole('region', { name: reports.collections.label })
    const path = reportCalls()[0]![0]
    expect(path).toContain('/reports/collections?')
    expect(path).toContain('receiptType=ONLINE')
    expect(path).toContain('agencyId=4')
    expect(path).toContain('sort=businessDate')
    // Back to "all" omits the parameter entirely.
    fireEvent.click(type)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tất cả' }))
    fireEvent.click(type)
    apply()
    await waitFor(() => expect(reportCalls()).toHaveLength(2))
    expect(reportCalls()[1]![0]).not.toContain('receiptType')
  })

  it.each([
    {
      kind: 'product-sales' as const,
      field: 'productId',
      plural: 'productIds',
      label: 'Mặt hàng',
      names: ['PK-10 — Hàng thứ mười', 'PK-2 — Hàng thứ hai'],
      ids: ['2', '10'],
    },
    {
      kind: 'debt' as const,
      field: 'wardId',
      plural: 'wardIds',
      label: 'Phường/xã',
      names: ['Phường Bến Thành', 'Phường Sài Gòn'],
      ids: ['1', '2'],
    },
  ])(
    'stages two $field values, exports the same server selection, and reads every page only on apply',
    async ({ kind, field, plural, label, names, ids }) => {
      vi.stubGlobal(
        'URL',
        class extends URL {
          static createObjectURL = vi.fn(() => 'blob:report')
          static revokeObjectURL = vi.fn()
        },
      )
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
        () => {},
      )
      const download = vi.spyOn(api, 'apiDownload')
      vi.mocked(api.apiFetch).mockImplementation(async (path) => {
        const result = route(path)
        if (path.startsWith('/reports/')) {
          const data = result.data as { items: unknown[]; pagination: unknown }
          if (path.includes('cursor=')) data.items = []
          else
            data.pagination = {
              limit: 100,
              hasMore: true,
              nextCursor: 'multi+cursor/=',
            }
        }
        return result as never
      })
      pickerRows = [
        { id: '10', code: 'PK-10', name: 'Hàng thứ mười' },
        { id: '2', code: 'PK-2', name: 'Hàng thứ hai' },
      ]
      render(<ReportsPage />)
      openTab(kind)
      const trigger = filterTrigger(label)
      fireEvent.click(trigger)
      for (const name of names)
        fireEvent.click(await screen.findByRole('checkbox', { name }))
      expect(trigger.textContent).toBe('2 đã chọn')
      expect(reportCalls()).toHaveLength(0)
      // Options are loaded once, not one request for each selected ID.
      expect(api.apiFetch).toHaveBeenCalledTimes(1)
      fireEvent.click(trigger)
      apply()
      await screen.findByRole('region', { name: reports[kind].label })
      // The following page is read without a pager, in the same selection.
      expect(reportCalls()).toHaveLength(2)
      const firstPath = reportCalls()[0]![0]
      const json = new URL(firstPath, 'http://t')
      expect(json.searchParams.getAll(plural)).toEqual(ids)
      expect(json.searchParams.has(field)).toBe(false)
      expect(reportCalls()[1]![0]).toBe(
        `${firstPath}&cursor=multi%2Bcursor%2F%3D`,
      )
      expect(screen.queryByRole('button', { name: 'Trang tiếp' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Trang trước' })).toBeNull()
      for (const key of ['sort', 'limit', 'cursor'])
        json.searchParams.delete(key)
      for (const format of ['pdf', 'xlsx'] as const) {
        download.mockResolvedValueOnce({
          data: new Blob(['binary'], { type: exports.reportMedia[format] }),
          status: 200,
          etag: null,
        })
        await exportAs(format)
        await waitFor(() => expect(exportTrigger().disabled).toBe(false))
        const [path, options] = download.mock.calls.at(-1)!
        expect(path).toBe(json.pathname + json.search)
        expect(options?.headers).toEqual({
          Accept: exports.reportMedia[format],
        })
      }
      expect(download).toHaveBeenCalledTimes(2)
      expect(reportCalls()).toHaveLength(2)

      fireEvent.click(trigger)
      fireEvent.click(await screen.findByRole('checkbox', { name: names[0] }))
      expect(reportCalls()).toHaveLength(2)
      expect(exportTrigger().disabled).toBe(true)
      fireEvent.click(trigger)
      apply()
      await waitFor(() => expect(reportCalls()).toHaveLength(4))
      await screen.findByRole('region', { name: reports[kind].label })
      const scalar = new URL(reportCalls()[2]![0], 'http://t')
      expect(scalar.searchParams.has('cursor')).toBe(false)
      expect(scalar.searchParams.has(plural)).toBe(false)
      expect(scalar.searchParams.get(field)).toBe(kind === 'debt' ? '1' : '2')

      fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }))
      expect(reportCalls()).toHaveLength(4)
      expect(exportTrigger().disabled).toBe(true)
      expect(filterTrigger(label).textContent).toBe(
        kind === 'debt' ? 'Tất cả phường/xã' : 'Tất cả',
      )
      apply()
      await waitFor(() => expect(reportCalls()).toHaveLength(6))
      const unfiltered = new URL(reportCalls()[4]![0], 'http://t')
      expect(unfiltered.searchParams.has(field)).toBe(false)
      expect(unfiltered.searchParams.has(plural)).toBe(false)
      expect(unfiltered.searchParams.has('cursor')).toBe(false)
    },
  )

  it('stages multiple receipt channels with one shared apply and no empty enum parameter', async () => {
    render(<ReportsPage />)
    openTab('collections')
    const trigger = filterTrigger('Hình thức thu')
    fireEvent.click(trigger)
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Chuyển khoản (VNPAY)' }),
    )
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tiền mặt' }))
    expect(trigger.textContent).toBe('2 đã chọn')
    expect(reportCalls()).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: 'Áp dụng' })).toHaveLength(1)
    fireEvent.click(trigger)
    apply()
    await screen.findByRole('region', { name: reports.collections.label })
    const multi = new URL(reportCalls()[0]![0], 'http://t')
    expect(multi.searchParams.getAll('receiptTypes')).toEqual([
      'CASH',
      'ONLINE',
    ])
    expect(multi.searchParams.has('receiptType')).toBe(false)
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tất cả' }))
    expect(reportCalls()).toHaveLength(1)
    fireEvent.click(trigger)
    apply()
    await waitFor(() => expect(reportCalls()).toHaveLength(2))
    expect(reportCalls()[1]![0]).not.toContain('receiptType')
  })

  it('rejects 51 selected products and sends one report GET for 50 or one selected product', async () => {
    vi.mocked(api.apiFetch).mockImplementation(async (path) => {
      if (!path.startsWith('/products?')) return route(path) as never
      const offset = Number(
        new URL(path, 'http://t').searchParams.get('cursor') ?? '0',
      )
      const next = offset + 20 < 51 ? String(offset + 20) : null
      return {
        data: {
          items: Array.from({ length: Math.min(20, 51 - offset) }, (_, i) => ({
            id: String(offset + i + 1),
            name: `Hàng ${offset + i + 1}`,
          })),
          pagination: { limit: 20, hasMore: next !== null, nextCursor: next },
        },
        status: 200,
        etag: null,
      } as never
    })
    render(<ReportsPage />)
    openTab('inventory')
    const trigger = filterTrigger('Mặt hàng')
    fireEvent.click(trigger)
    // All three server pages are listed on opening; there is no "Trang tiếp".
    await screen.findByRole('checkbox', { name: 'Hàng 51' })
    expect(
      within(screen.getByRole('dialog', { name: 'Mặt hàng' })).queryByRole(
        'button',
        { name: 'Trang tiếp' },
      ),
    ).toBeNull()
    const checkboxes = new Map(
      screen
        .getAllByRole('checkbox')
        .map((element) => [element.textContent, element]),
    )
    for (let n = 1; n <= 51; n++) {
      const checkbox = checkboxes.get(`Hàng ${n}`)
      expect(checkbox).toBeDefined()
      fireEvent.click(checkbox!)
    }
    expect(trigger.textContent).toBe('51 đã chọn')
    expect(api.apiFetch).toHaveBeenCalledTimes(3)
    expect(reportCalls()).toHaveLength(0)
    fireEvent.click(trigger)
    apply()
    await screen.findByText('Chọn tối đa 50 giá trị cho ID mặt hàng.')
    expect(reportCalls()).toHaveLength(0)
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hàng 51' }))
    fireEvent.click(trigger)
    apply()
    await screen.findByRole('region', { name: reports.inventory.label })
    expect(reportCalls()).toHaveLength(1)
    expect(
      new URL(reportCalls()[0]![0], 'http://t').searchParams.getAll(
        'productIds',
      ),
    ).toHaveLength(50)
    // Clearing then choosing one remains a draft, with the legacy singular path on Apply.
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tất cả' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hàng 1' }))
    expect(reportCalls()).toHaveLength(1)
    fireEvent.click(trigger)
    apply()
    await waitFor(() => expect(reportCalls()).toHaveLength(2))
    const scalar = new URL(reportCalls()[1]![0], 'http://t')
    expect(scalar.searchParams.get('productId')).toBe('1')
    expect(scalar.searchParams.has('productIds')).toBe(false)
    expect(
      vi
        .mocked(api.apiFetch)
        .mock.calls.some(([path]) => /^\/products\//.test(path)),
    ).toBe(false)
  })

  it('shows loading skeletons until the report arrives', async () => {
    let resolve!: () => void
    vi.mocked(api.apiFetch).mockImplementationOnce(
      (path) =>
        new Promise((done) => {
          resolve = () => done(route(path) as never)
        }) as never,
    )
    render(<ReportsPage />)
    apply()
    expect(screen.getByText('Đang tải báo cáo...')).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: 'Áp dụng' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    await act(async () => {
      resolve()
    })
    await sourceRow()
    expect(screen.queryByText('Đang tải báo cáo...')).toBeNull()
  })

  it('preserves empty as empty and exposes invalid-response/network errors with retry', async () => {
    vi.mocked(api.apiFetch).mockResolvedValueOnce({
      ...response('/reports/sales?fromDate=2026-10-01&toDate=2026-11-01'),
      data: [],
    })
    render(<ReportsPage />)
    apply()
    await screen.findByText(/Dữ liệu máy chủ không đúng hợp đồng/)
    expect(screen.getByRole('alert').textContent).toContain(
      'Không thể tải báo cáo',
    )
    vi.mocked(api.apiFetch).mockRejectedValueOnce(
      new Error('HTTP 429: thử lại sau'),
    )
    fireEvent.click(screen.getByText('Thử lại'))
    await screen.findByText(/HTTP 429/)
    vi.mocked(api.apiFetch).mockImplementationOnce(async (path) => {
      const result = response(path)
      result.data.items = []
      return result as never
    })
    fireEvent.click(screen.getByText('Thử lại'))
    await screen.findByText('Không có dữ liệu trong kỳ và bộ lọc đã chọn.')
    expect(screen.queryByText('Đại lý nguồn')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Chỉ số chính' })).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('validates exact ID filters before issuing any report request', async () => {
    render(<ReportsPage />)
    await choose('Đại lý', '9223372036854775808')
    apply()
    await screen.findByText('ID đại lý không hợp lệ.')
    expect(reportCalls()).toHaveLength(0)
  })

  it('follows opaque cursors to the last page and does not refetch while editing filters', async () => {
    vi.mocked(api.apiFetch).mockImplementation(async (path) => {
      const result = route(path)
      if (!path.startsWith('/reports/')) return result as never
      const data = result.data as {
        items: Record<string, unknown>[]
        pagination: unknown
      }
      if (path.includes('cursor='))
        data.items = data.items.map((item) => ({
          ...item,
          agencyId: '2',
          agencyCode: 'DL-102',
          agencyName: 'Đại lý trang sau',
        }))
      else
        data.pagination = {
          limit: 100,
          hasMore: true,
          nextCursor: 'opaque+cursor/=',
        }
      return result as never
    })
    render(<ReportsPage />)
    apply()
    // Both server pages land in the one table, with no pager under it.
    await sourceRow()
    expect(screen.getByRole('cell', { name: 'Đại lý trang sau' })).toBeTruthy()
    expect(screen.getByText('2 dòng')).toBeTruthy()
    expect(reportCalls()).toHaveLength(2)
    expect(reportCalls()[0]![0]).not.toContain('cursor=')
    expect(reportCalls()[1]![0]).toBe(
      `${reportCalls()[0]![0]}&cursor=opaque%2Bcursor%2F%3D`,
    )
    expect(screen.queryByText('Trang tiếp')).toBeNull()
    expect(screen.queryByText('Trang trước')).toBeNull()
    await choose('Đại lý', '2')
    expect(reportCalls()).toHaveLength(2)
    expect(exportTrigger().disabled).toBe(true)
    expect(shownExportReason()).toContain('Bộ lọc đã thay đổi')
    apply()
    await waitFor(() => expect(reportCalls()).toHaveLength(4))
    await sourceRow()
    expect(reportCalls()[2]![0]).toContain('agencyId=2')
    expect(reportCalls()[2]![0]).not.toContain('cursor=')
  })

  it('aborts stale reads on apply/unmount and never paints a late response', async () => {
    let resolve!: (value: api.ApiResponse<unknown>) => void
    vi.mocked(api.apiFetch).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        }) as never,
    )
    const view = render(<ReportsPage />)
    apply()
    const first = reportCalls()[0]!
    await choose('Đại lý', '2')
    apply()
    await sourceRow()
    expect(first[1]!.signal!.aborted).toBe(true)
    await act(async () => {
      resolve({ data: [], status: 200, etag: null })
    })
    expect(screen.queryByText(/Dữ liệu máy chủ không đúng hợp đồng/)).toBeNull()
    view.unmount()
    expect(reportCalls()[1]![1]!.signal!.aborted).toBe(true)
  })

  it('clears sensitive results immediately and aborts on identity/grant changes', async () => {
    const view = render(<ReportsPage />)
    apply()
    await sourceRow()
    auth.allowedFunctions = ['reports.read']
    view.rerender(<ReportsPage />)
    expect(screen.queryByText('Đại lý nguồn')).toBeNull()
    expect(vi.mocked(api.apiFetch).mock.calls[0]![1]!.signal!.aborted).toBe(
      true,
    )
    expect(api.apiFetch).toHaveBeenCalledTimes(1)
  })

  it.each(['pdf', 'xlsx'] as const)(
    'exports %s once from the menu with applied filters and handles errors',
    async (format) => {
      let finish!: () => void
      const download = vi
        .spyOn(exports, 'downloadReport')
        .mockImplementationOnce(
          () =>
            new Promise<void>((done) => {
              finish = done
            }),
        )
      render(<ReportsPage />)
      await choose('Đại lý', '7')
      apply()
      await sourceRow()
      expect(exportTrigger().getAttribute('aria-describedby')).toBeNull()
      await exportAs(format)
      expect(download).toHaveBeenCalledTimes(1)
      expect(download.mock.calls[0]![0].filters).toEqual({ agencyId: '7' })
      expect(download.mock.calls[0]![1]).toBe(format)
      // While exporting the menu is locked, preventing a duplicate export.
      expect(exportTrigger().disabled).toBe(true)
      expect(shownExportReason()).toContain('Đang xuất')
      expect(reportCalls()).toHaveLength(1)
      expect(toast.loading).toHaveBeenCalledWith(
        'Đang xuất toàn bộ kết quả đã lọc...',
      )
      expect(
        screen.queryByText('Đang xuất toàn bộ kết quả đã lọc...'),
      ).toBeNull()
      await act(async () => {
        finish()
      })
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith('Đã tải tệp báo cáo.', {
          id: 202,
        }),
      )
      expect(
        screen.queryByText('Đã tải tệp báo cáo toàn bộ kết quả đã lọc.'),
      ).toBeNull()
      download.mockRejectedValueOnce(new Error('HTTP 406'))
      await exportAs(format)
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith('HTTP 406', { id: 202 }),
      )
      expect(screen.queryByText('HTTP 406')).toBeNull()
      expect(download).toHaveBeenCalledTimes(2)
    },
  )

  it('aborts an in-flight export on permission loss', async () => {
    const download = vi
      .spyOn(exports, 'downloadReport')
      .mockReturnValue(new Promise(() => {}))
    const view = render(<ReportsPage />)
    apply()
    await sourceRow()
    await exportAs('pdf')
    const signal = download.mock.calls[0]![2]
    auth.allowedFunctions = []
    view.rerender(<ReportsPage />)
    expect(signal.aborted).toBe(true)
    expect(toast.dismiss).toHaveBeenCalledWith(202)
    expect(toast.success).not.toHaveBeenCalled()
    expect(screen.queryByText('Đại lý nguồn')).toBeNull()
  })
})

describe('report display helpers', () => {
  it('formats exact strings by column kind without numeric coercion', () => {
    expect(displayValue('salesAmount', huge)).toBe(formatVND(huge))
    expect(displayValue('closingDebt', '-1500000')).toBe('-1.500.000 ₫')
    expect(displayValue('businessDate', '2026-10-05')).toBe('05/10/2026')
    expect(displayValue('receiptCount', 1200)).toBe('1.200')
    expect(displayValue('closingStock', '1234.500')).toBe('1.234,5')
    expect(displayValue('numberOfIssues', 1200)).toBe('1.200')
    expect(displayValue('salesRate', '12.5')).toBe('12,5 %')
    expect(displayValue('agencyCode', 'DL-1')).toBe('DL-1')
    expect(displayValue('agencyName', '')).toBe('—')
    expect(isNumeric('cashAmount')).toBe(true)
    expect(isNumeric('businessDate')).toBe(false)
    expect(isNumeric('productName')).toBe(false)
  })

  it('hides database ids, labels sorts and periods for people', () => {
    expect(visibleColumns('inventory')).not.toContain('productId')
    expect(visibleColumns('inventory')).not.toContain('unitId')
    expect(visibleColumns('sales')[0]).toBe('agencyCode')
    expect(sortLabel('-closingDebt')).toBe('Nợ cuối kỳ: cao đến thấp')
    expect(sortLabel('productId')).toBe('Mặt hàng: cũ trước')
    expect(periodLabel('2026-10-01', '2026-11-01')).toBe(
      '01/10/2026 – 31/10/2026',
    )
    expect(periodLabel('2026-12-01', '2027-01-01')).toBe(
      '01/12/2026 – 31/12/2026',
    )
  })

  it('offers header sorting only for visible columns in the sort enum', () => {
    expect([...sortableColumns('sales')]).toEqual([
      'numberOfIssues',
      'salesAmount',
    ])
    expect([...sortableColumns('debt')]).toEqual([
      'debtIncrease',
      'closingDebt',
    ])
    expect([...sortableColumns('inventory')]).toEqual(['closingStock'])
    expect([...sortableColumns('product-sales')]).toEqual([
      'soldQuantity',
      'salesAmount',
    ])
    expect([...sortableColumns('collections')]).toEqual([
      'businessDate',
      'totalAmount',
    ])
    for (const kind of Object.keys(reports) as ReportKind[]) {
      expect(sortableColumns(kind).has('agencyId')).toBe(false)
      expect(sortableColumns(kind).has('productId')).toBe(false)
    }
  })

  it('explains each disabled export reason and none when ready', () => {
    expect(exportHint(false, false, false)).toContain('Xem báo cáo trước')
    expect(exportHint(true, true, false)).toContain('Nhấn Áp dụng')
    expect(exportHint(true, false, true)).toContain('Đang xuất')
    expect(exportHint(true, false, false)).toBeNull()
  })
})
