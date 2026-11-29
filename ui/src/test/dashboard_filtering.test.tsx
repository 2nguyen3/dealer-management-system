import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardOverview } from '../features/dashboard/DashboardOverview'
import { dashboardAdmission } from '../features/dashboard/contracts'
import {
  emptyFilters,
  shiftMonth,
  type Filters,
} from '../features/dashboard/model'
import { useSnapshot } from '../features/dashboard/useReport'
import { vietnamMonth } from '../features/reports/contracts'
import * as api from '../lib/api'
import { formatVND } from '../lib/formatters'
import {
  callsTo,
  mockDashboardApi,
  reportResponse,
  snapshotFixture,
} from './dashboardFixtures'

const auth = vi.hoisted(() => ({
  user: { id: '1' } as { id: string } | null,
  allowedFunctions: [] as string[],
}))
vi.mock('../features/authentication/useAuth', () => ({ useAuth: () => auth }))

const reportKinds = [
  'sales',
  'debt',
  'product-sales',
  'collections',
  'inventory',
] as const
const selectedIds = (params: URLSearchParams, key: string) => [
  ...params.getAll(`${key}s`),
  ...params.getAll(key),
]

function filteredSnapshot(path: string) {
  const params = new URL(path, 'http://test').searchParams
  const month = params.get('month')!
  const base = snapshotFixture(month)
  const product = selectedIds(params, 'productId')
  const agency = selectedIds(params, 'agencyId')
  const amount = product.includes('12')
    ? '0'
    : product.length
      ? '42'
      : agency.length
        ? '137'
        : '2000'
  return {
    ...base,
    sales: {
      ...base.sales,
      salesAmount: amount,
      issueCount: amount === '0' ? 0 : 1,
      monthlyTrend: [
        { month: shiftMonth(month, -1), salesAmount: '100', issueCount: 1 },
        { month, salesAmount: amount, issueCount: amount === '0' ? 0 : 1 },
      ],
    },
  }
}

function filteredReport(path: string) {
  const url = new URL(path, 'http://test')
  const base = reportResponse(path)
  const product = selectedIds(url.searchParams, 'productId')
  const agency = selectedIds(url.searchParams, 'agencyId')
  const filtered = product.length > 0 || agency.length > 0
  if (!filtered) return base
  const zero = product.includes('12')
  const amount = zero ? '0' : product.length ? '42' : '137'
  if (url.pathname === '/reports/sales')
    return {
      ...base,
      items: zero
        ? []
        : [
            {
              agencyId: '1',
              agencyCode: 'DL-01',
              agencyName: 'Đại lý An Phú',
              numberOfIssues: 1,
              salesAmount: amount,
              salesRate: '100',
            },
          ],
      // The exact server total deliberately differs from the visible page sum.
      totals: {
        numberOfIssues: 3,
        salesAmount: '9137',
        companySalesAmount: '10000',
      },
    }
  if (url.pathname === '/reports/product-sales')
    return {
      ...base,
      items: zero
        ? []
        : [
            {
              productId: '11',
              productCode: 'MH-01',
              productName: 'Gạo thơm',
              unitId: 1,
              unitName: 'Kg',
              numberOfIssues: 1,
              soldQuantity: '2',
              salesAmount: amount,
            },
          ],
      totals: { salesAmount: amount, allProductsSalesAmount: '9999' },
    }
  if (url.pathname === '/reports/inventory')
    return {
      ...base,
      items: base.items
        .filter(
          (row) =>
            'productId' in row && product.includes(String(row.productId)),
        )
        .map((row) => ({ ...row, closingStock: '4' })),
    }
  if (url.pathname === '/reports/debt')
    return {
      ...base,
      items: base.items.filter(
        (row) => 'agencyId' in row && agency.includes(String(row.agencyId)),
      ),
    }
  if (url.pathname === '/reports/collections')
    return {
      ...base,
      // No receipt rows, but authoritative channel totals cover the full scope.
      items: [],
      totals: {
        receiptCount: 7,
        cashAmount: '91',
        bankTransferAmount: '23',
        onlineAmount: '0',
        totalAmount: '114',
      },
    }
  return base
}

function card(title: string) {
  return screen
    .getByText(title, { selector: '[data-slot=card-title]' })
    .closest('[data-slot=card]') as HTMLElement
}

function kpi(label: string) {
  return screen
    .getByText(label, { selector: 'p' })
    .closest('[data-slot=card]') as HTMLElement
}

function table(title: string) {
  fireEvent.click(within(card(title)).getByLabelText('Bảng số liệu'))
}

async function stage(label: string, names: RegExp[]) {
  fireEvent.click(
    screen.getByRole('button', { name: new RegExp(`^${label} `) }),
  )
  for (const name of names)
    fireEvent.click(await screen.findByRole('checkbox', { name }))
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

function expectRequests(snapshotCount: number, counts: number[]) {
  expect(callsTo('/dashboard?')).toHaveLength(snapshotCount)
  reportKinds.forEach((kind, index) =>
    expect(callsTo(`/reports/${kind}?`), kind).toHaveLength(counts[index]!),
  )
}

describe('Dashboard authoritative filter results', { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    auth.user = { id: '1' }
    auth.allowedFunctions = [...dashboardAdmission, 'reports.read']
    mockDashboardApi({
      '/dashboard?': filteredSnapshot,
      '/reports/': filteredReport,
      '/agencies?': () => ({
        items: [
          { id: '1', code: 'DL-01', name: 'Đại lý An Phú' },
          { id: '2', code: 'DL-02', name: 'Đại lý Bình Minh' },
        ],
      }),
      '/products?': () => ({
        items: [
          { id: '11', code: 'MH-01', name: 'Gạo thơm', unitName: 'Kg' },
          { id: '12', code: 'MH-02', name: 'Dầu ăn', unitName: 'Chai' },
        ],
      }),
    })
  })

  async function ready() {
    render(<DashboardOverview />)
    await screen.findByText(/Cập nhật lúc/)
    await within(card('Ma trận đại lý')).findByText('Đại lý Bình Minh')
    expect(kpi('Doanh số').textContent).toContain('(2.000 ₫)')
    expectRequests(1, [1, 1, 1, 1, 1])
  }

  it('stages agency sets without reads, then updates KPIs, trend and report rows in one request each', async () => {
    await ready()
    table('Xu hướng doanh số')
    table('Doanh số theo đại lý')
    table('Mặt hàng bán chạy')
    table('Thu tiền theo hình thức')
    await stage('Đại lý', [/DL-01/, /DL-02/])
    expectRequests(1, [1, 1, 1, 1, 1])
    expect(kpi('Doanh số').textContent).toContain('(2.000 ₫)')
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }))
    await waitFor(() =>
      expect(kpi('Doanh số').textContent).toContain('(137 ₫)'),
    )
    expectRequests(2, [2, 2, 2, 2, 1])
    expect(callsTo('/dashboard?').at(-1)!.getAll('agencyIds')).toEqual([
      '1',
      '2',
    ])
    for (const kind of ['sales', 'debt', 'product-sales', 'collections'])
      expect(callsTo(`/reports/${kind}?`).at(-1)!.getAll('agencyIds')).toEqual([
        '1',
        '2',
      ])
    expect(within(card('Xu hướng doanh số')).getByText('137 ₫')).toBeTruthy()
    expect(card('Xu hướng doanh số').textContent).not.toContain('2.000 ₫')
    expect(
      card('Doanh số theo đại lý').querySelectorAll('tbody tr'),
    ).toHaveLength(1)
    expect(card('Doanh số theo đại lý').textContent).toContain('137 ₫')
    expect(card('Mặt hàng bán chạy').textContent).toContain('137 ₫')
    expect(card('Mặt hàng bán chạy').textContent).not.toContain('Dầu ăn')
    expect(card('Ma trận đại lý').textContent).toContain('9.137 ₫')
    expect(card('Thu tiền theo hình thức').textContent).toContain('91 ₫')
    expect(card('Thu tiền theo hình thức').textContent).toContain('23 ₫')
    const beforeResize = vi.mocked(api.apiFetch).mock.calls.length
    fireEvent(window, new Event('resize'))
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }))
    await act(async () => {})
    expect(vi.mocked(api.apiFetch).mock.calls).toHaveLength(beforeResize)
    fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }))
    await waitFor(() =>
      expect(kpi('Doanh số').textContent).toContain('(2.000 ₫)'),
    )
    expectRequests(3, [3, 3, 3, 3, 1])
    expect(callsTo('/dashboard?').at(-1)!.has('agencyIds')).toBe(false)
    expect(
      card('Doanh số theo đại lý').querySelectorAll('tbody tr'),
    ).toHaveLength(2)
    expect(card('Mặt hàng bán chạy').textContent).toContain('Dầu ăn')
  })

  it('filters sales, products and stock by product without fabricating product debt or payments', async () => {
    await ready()
    table('Xu hướng doanh số')
    table('Mặt hàng bán chạy')
    table('Doanh số theo đại lý')
    table('Sức khỏe tồn kho')
    const debtBefore = kpi('Tổng công nợ').textContent
    const paymentBefore = kpi('Tiền đã thu').textContent
    const agenciesBefore = kpi('Đại lý hoạt động').textContent
    await stage('Mặt hàng', [/MH-01/])
    expectRequests(1, [1, 1, 1, 1, 1])
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }))
    await waitFor(() => expect(kpi('Doanh số').textContent).toContain('(42 ₫)'))
    expectRequests(2, [2, 1, 2, 1, 2])
    expect(callsTo('/dashboard?').at(-1)!.getAll('productIds')).toEqual(['11'])
    expect(card('Xu hướng doanh số').textContent).toContain('42 ₫')
    expect(card('Mặt hàng bán chạy').querySelectorAll('tbody tr')).toHaveLength(
      1,
    )
    expect(card('Mặt hàng bán chạy').textContent).toContain('42 ₫')
    expect(card('Doanh số theo đại lý').textContent).toContain('42 ₫')
    expect(card('Sức khỏe tồn kho').querySelectorAll('tbody tr')).toHaveLength(
      1,
    )
    expect(card('Sức khỏe tồn kho').textContent).not.toContain('Dầu ăn')
    expect(within(card('Sức khỏe tồn kho')).getByText('4')).toBeTruthy()
    for (const label of ['Tổng công nợ', 'Tiền đã thu', 'Đại lý hoạt động'])
      expect(kpi(label).textContent).toContain('Không áp dụng: Mặt hàng')
    expect(kpi('Tổng công nợ').textContent).toContain(
      formatVND(snapshotFixture(vietnamMonth()).debt.totalDebt),
    )
    expect(kpi('Tiền đã thu').textContent).toContain('(700 ₫)')
    expect(kpi('Đại lý hoạt động').textContent).toContain('24 / 30')
    expect(debtBefore).not.toContain('42 ₫')
    expect(paymentBefore).not.toContain('42 ₫')
    expect(agenciesBefore).not.toContain('42')
    expect(card('Đại lý nợ nhiều nhất').textContent).toContain(
      'Không áp dụng: Mặt hàng',
    )
    expect(card('Thu tiền theo hình thức').textContent).toContain(
      'Không áp dụng: Mặt hàng',
    )
    for (const kind of ['debt', 'collections']) {
      expect(callsTo(`/reports/${kind}?`).at(-1)!.has('productId')).toBe(false)
      expect(callsTo(`/reports/${kind}?`).at(-1)!.has('productIds')).toBe(false)
    }
  })

  it('keeps a filtered zero and empty report instead of falling back to company data', async () => {
    await ready()
    table('Xu hướng doanh số')
    await stage('Mặt hàng', [/MH-02/])
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }))
    await waitFor(() => expect(kpi('Doanh số').textContent).toContain('(0 ₫)'))
    expect(kpi('Doanh số').textContent).not.toContain('2.000 ₫')
    expect(within(card('Xu hướng doanh số')).getByText('0 ₫')).toBeTruthy()
    expect(
      await within(card('Mặt hàng bán chạy')).findByText(
        'Không có mặt hàng bán trong kỳ',
      ),
    ).toBeTruthy()
    expect(card('Mặt hàng bán chạy').textContent).not.toContain('Gạo thơm')
    expectRequests(2, [2, 1, 2, 1, 2])
  })
})

describe('useSnapshot filter request identity', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    mockDashboardApi({ '/dashboard?': filteredSnapshot })
  })

  it('preserves the exact legacy URL without filters', async () => {
    const { result } = renderHook(() => useSnapshot('2026-10', true, 'user:1'))
    await waitFor(() =>
      expect(result.current.data?.sales?.salesAmount).toBe('2000'),
    )
    expect(vi.mocked(api.apiFetch).mock.calls[0]![0]).toBe(
      '/dashboard?month=2026-10',
    )
    expect(api.apiFetch).toHaveBeenCalledTimes(1)
  })

  it('canonicalizes all dimensions into one plural-ID request and does not refetch equivalent sets', async () => {
    const initialProps = {
      filters: {
        agencyId: ['2', '1', '2'],
        typeId: ['4', '3'],
        wardId: ['6', '5'],
        productId: ['12', '11'],
      },
    }
    const { result, rerender } = renderHook(
      ({ filters }: { filters: Filters }) =>
        useSnapshot('2026-10', true, 'user:1', filters),
      { initialProps },
    )
    await waitFor(() => expect(result.current.data).not.toBeNull())
    expect(api.apiFetch).toHaveBeenCalledTimes(1)
    expect(vi.mocked(api.apiFetch).mock.calls[0]![0]).toBe(
      '/dashboard?month=2026-10&agencyIds=1&agencyIds=2&typeIds=3&typeIds=4&wardIds=5&wardIds=6&productIds=11&productIds=12',
    )
    rerender({
      filters: {
        agencyId: ['1', '2'],
        typeId: ['3', '4'],
        wardId: ['5', '6'],
        productId: ['11', '12'],
      },
    })
    expect(api.apiFetch).toHaveBeenCalledTimes(1)
  })

  it('aborts stale filtered requests and rejects their late values after scope changes', async () => {
    let resolve!: (value: api.ApiResponse<unknown>) => void
    vi.mocked(api.apiFetch).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        }) as never,
    )
    const { result, rerender, unmount } = renderHook(
      ({ filters, scope }) => useSnapshot('2026-10', true, scope, filters),
      {
        initialProps: {
          filters: { ...emptyFilters, agencyId: ['1'] },
          scope: 'user:1',
        },
      },
    )
    const firstSignal = vi.mocked(api.apiFetch).mock.calls[0]![1]!.signal!
    rerender({
      filters: { ...emptyFilters, productId: ['11'] },
      scope: 'user:2',
    })
    expect(firstSignal.aborted).toBe(true)
    expect(result.current.data).toBeNull()
    await waitFor(() =>
      expect(result.current.data?.sales?.salesAmount).toBe('42'),
    )
    await act(async () =>
      resolve({ data: snapshotFixture('2026-10'), status: 200, etag: null }),
    )
    expect(result.current.data?.sales?.salesAmount).toBe('42')
    unmount()
    expect(vi.mocked(api.apiFetch).mock.calls[1]![1]!.signal!.aborted).toBe(
      true,
    )
  })

  it('does not fetch while disabled and removes data when permission is revoked', async () => {
    const { result, rerender } = renderHook(
      ({ enabled }) =>
        useSnapshot('2026-10', enabled, 'user:1', {
          ...emptyFilters,
          agencyId: ['1'],
        }),
      { initialProps: { enabled: false } },
    )
    expect(api.apiFetch).not.toHaveBeenCalled()
    rerender({ enabled: true })
    await waitFor(() =>
      expect(result.current.data?.sales?.salesAmount).toBe('137'),
    )
    expect(callsTo('/dashboard?')[0]!.getAll('agencyIds')).toEqual(['1'])
    rerender({ enabled: false })
    expect(result.current.data).toBeNull()
    expect(result.current.loading).toBe(false)
    expect(vi.mocked(api.apiFetch).mock.calls[0]![1]!.signal!.aborted).toBe(
      true,
    )
  })
})
