import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nativeSelectBridge } from './selectTestUtils'
import { allowsNavigation, routePermissions } from '../app/navigation'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { dashboardAdmission } from '../features/dashboard/contracts'
import { ProductsPage } from '../features/products/ProductsPage'
import * as api from '../lib/api'
import * as cache from '../lib/cache'
import { mockDashboardApi, snapshotFixture } from './dashboardFixtures'
import { detail, page, response, summary } from './goodsFixtures'

const auth = vi.hoisted(() => ({
  user: { id: '1' } as { id: string } | null,
  allowedFunctions: [] as string[],
  hasPermission: (permission: string | string[]): boolean =>
    Array.isArray(permission)
      ? permission.some((grant) => auth.allowedFunctions.includes(grant))
      : auth.allowedFunctions.includes(permission),
}))
vi.mock('../features/authentication/useAuth', () => ({ useAuth: () => auth }))

const products = [
  {
    id: '1',
    code: 'SP-1',
    name: 'Bút bi',
    unitId: 1,
    unitName: 'Hộp',
    stock: '0',
    lastPurchasePrice: null,
    sellingPrice: null,
    status: 'ACTIVE',
  },
  {
    id: '2',
    code: 'SP-2',
    name: 'Vở',
    unitId: 1,
    unitName: 'Hộp',
    stock: '12',
    lastPurchasePrice: '1000',
    sellingPrice: '1020',
    status: 'ACTIVE',
  },
]
const agencies = [
  {
    id: '1',
    code: 'DL-1',
    name: 'Minh Phát',
    wardId: 1,
    wardName: 'Phường Sài Gòn',
    typeId: 1,
    typeName: 'Loại 1',
    debt: '45000000',
    maxDebt: '50000000',
    remainingCreditLimit: '5000000',
    status: 'ACTIVE',
  },
  {
    id: '2',
    code: 'DL-2',
    name: 'Bình Minh',
    wardId: 1,
    wardName: 'Phường Sài Gòn',
    typeId: 1,
    typeName: 'Loại 1',
    debt: '5000000',
    maxDebt: '50000000',
    remainingCreditLimit: '45000000',
    status: 'ACTIVE',
  },
]
const requests = () => vi.mocked(api.apiFetch).mock.calls.map(([path]) => path)
const documentRequests = () =>
  vi
    .mocked(cache.cachedApiFetch)
    .mock.calls.map(([path]) => path)
    .filter((path) => path.startsWith('/documents?'))
const activate = (name: string) =>
  fireEvent.mouseDown(screen.getByRole('tab', { name }), {
    button: 0,
    ctrlKey: false,
  })
function mount() {
  return render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  )
}

describe('Dashboard source tabs', { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    auth.user = { id: '1' }
    auth.allowedFunctions = [
      ...dashboardAdmission,
      'agency.manage',
      'product.manage',
    ]
    vi.spyOn(api, 'apiFetch').mockImplementation(async (path) => {
      if (path.startsWith('/dashboard?'))
        return response(
          snapshotFixture(
            new URL(path, 'http://test').searchParams.get('month')!,
          ),
        ) as never
      // Source lists span two cursor pages; the tabs must show both.
      if (path.startsWith('/agencies?'))
        return response(
          path.includes('cursor=')
            ? page([agencies[1]])
            : page([agencies[0]], 'agency-next'),
        ) as never
      if (path.startsWith('/products?'))
        return response(
          path.includes('cursor=')
            ? page([products[1]])
            : page([products[0]], 'product-next'),
        ) as never
      if (path.startsWith('/units?'))
        return response(page([{ id: 1, code: 'DVT-1', name: 'Hộp' }])) as never
      if (path.startsWith('/wards?')) return response(page([])) as never
      throw new Error(`Unexpected API request ${path}`)
    })
    vi.spyOn(cache, 'cachedApiFetch').mockImplementation(async (path) => {
      if (path.startsWith('/agency-types'))
        return response([
          { id: 1, code: 'LDL-1', name: 'Loại 1', maxDebt: '50000000' },
        ]) as never
      if (path.startsWith('/units'))
        return response([{ id: 1, code: 'DVT-1', name: 'Hộp' }]) as never
      if (path.startsWith('/documents?'))
        return response(
          path.includes('cursor=')
            ? page([summary({ ...detail(), id: '2', code: 'PN-2' })])
            : page([summary()], 'document-next'),
        ) as never
      throw new Error(`Unexpected cached request ${path}`)
    })
  })

  it('starts on overview and mounts no inactive source requests', async () => {
    mount()
    await screen.findByText(/Cập nhật lúc/)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Tổng quan',
      'Đại lý',
      'Mặt hàng',
      'Chứng từ',
    ])
    expect(requests()).toHaveLength(1)
    expect(cache.cachedApiFetch).not.toHaveBeenCalled()
    expect(
      screen
        .getByRole('tab', { name: 'Tổng quan' })
        .getAttribute('aria-selected'),
    ).toBe('true')
  })

  it('aborts report visuals when leaving overview and makes no inactive report requests', async () => {
    auth.allowedFunctions.push('reports.read')
    mockDashboardApi({
      '/products?': () => page(products),
      '/units?': () => page([{ id: 1, code: 'DVT-1', name: 'Hộp' }]),
    })
    mount()
    await screen.findByText('Đại lý Bình Minh', {
      selector: 'span.font-medium',
    })
    const reports = vi
      .mocked(api.apiFetch)
      .mock.calls.filter(([path]) => path.startsWith('/reports/'))
    expect(reports).toHaveLength(5)
    activate('Mặt hàng')
    await screen.findByRole('meter', { name: 'Mặt hàng đã có giá bán' })
    expect(reports.every(([, options]) => options!.signal!.aborted)).toBe(true)
    expect(
      requests().filter((path) => path.startsWith('/reports/')),
    ).toHaveLength(5)
    expect(
      screen.queryByRole('region', { name: 'Bộ lọc bảng điều khiển' }),
    ).toBeNull()
    expect(screen.queryByText('Ma trận đại lý')).toBeNull()
  })

  it('keeps header, tabs and linked content in that order on every tab', async () => {
    mount()
    await screen.findByText(/Cập nhật lúc/)
    for (const name of ['Tổng quan', 'Đại lý', 'Mặt hàng', 'Chứng từ']) {
      if (name !== 'Tổng quan') activate(name)
      const header = screen.getByRole('heading', {
        level: 1,
        name: 'Bảng điều khiển',
      })
      const navigation = screen.getByRole('tablist', {
        name: 'Bảng điều khiển',
      })
      const tab = screen.getByRole('tab', { name })
      const panel = screen.getByRole('tabpanel', { name })
      expect(
        header.compareDocumentPosition(navigation) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).not.toBe(0)
      expect(
        navigation.compareDocumentPosition(panel) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).not.toBe(0)
      expect(panel.contains(navigation)).toBe(false)
      expect(tab.getAttribute('aria-controls')).toBe(panel.id)
      expect(panel.getAttribute('aria-labelledby')).toBe(tab.id)
    }
  })

  it('balances six overview KPIs without emphasizing a hero', async () => {
    mount()
    await screen.findByText(/Cập nhật lúc/)
    const section = screen.getByRole('region', { name: 'Chỉ số chính' })
    const cards = Array.from(section.querySelectorAll('[data-slot=card]'))
    expect(cards).toHaveLength(6)
    expect(
      cards.filter((card) =>
        card.parentElement?.className.includes(
          '[&>[data-slot=card]]:bg-primary',
        ),
      ),
    ).toHaveLength(0)
    expect(cards[0]!.parentElement?.parentElement?.className).toContain(
      'xl:grid-cols-3',
    )
    expect(cards[0]!.parentElement?.parentElement?.className).toContain(
      '@min-[1440px]:grid-cols-6',
    )
  })

  it('moves agency charts behind their tab, over every matching agency with no pager', async () => {
    mount()
    await screen.findByText(/Cập nhật lúc/)
    const snapshotSignal = vi.mocked(api.apiFetch).mock.calls[0]![1]!.signal!
    activate('Đại lý')
    const region = await screen.findByRole('region', {
      name: 'Biểu đồ đại lý trên trang',
    })
    expect(snapshotSignal.aborted).toBe(true)
    expect(within(region).getByText('Toàn bộ danh sách')).toBeTruthy()
    expect(screen.queryByText('Trang hiện tại')).toBeNull()
    // 45 + 5 of 50 + 50 million: both cursor pages feed the meter.
    expect(
      within(region)
        .getByRole('meter', { name: 'Hạn mức nợ đã dùng' })
        .getAttribute('aria-valuenow'),
    ).toBe('50')
    expect(
      screen.queryByRole('button', { name: /Tiếp nhận đại lý mới/ }),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull()
    expect(screen.queryByText('Mỗi trang:')).toBeNull()
    expect(requests().filter((path) => path.startsWith('/agencies?'))).toEqual([
      '/agencies?limit=100',
      '/agencies?limit=100&cursor=agency-next',
    ])
    fireEvent.click(screen.getByRole('radio', { name: 'Ngừng hợp tác' }))
    await waitFor(() =>
      expect(
        requests().filter((path) => path.includes('status=TERMINATED')),
      ).toEqual([
        '/agencies?limit=100&status=TERMINATED',
        '/agencies?limit=100&status=TERMINATED&cursor=agency-next',
      ]),
    )
    expect(requests().some((path) => path.startsWith('/products'))).toBe(false)
    expect(documentRequests()).toHaveLength(0)
  })

  it('admits product-only source analytics without admitting the dashboard endpoint', async () => {
    auth.allowedFunctions = ['product.manage']
    expect(
      allowsNavigation(auth.hasPermission, routePermissions['/dashboard']),
    ).toBe(true)
    mount()
    expect(screen.queryByRole('tab', { name: 'Tổng quan' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Đại lý' })).toBeNull()
    const meter = await screen.findByRole('meter', {
      name: 'Mặt hàng đã có giá bán',
    })
    // One of the two products is priced: both cursor pages are counted.
    expect(meter.getAttribute('aria-valuenow')).toBe('50')
    expect(screen.getByText('Toàn bộ danh sách')).toBeTruthy()
    expect(screen.queryByText('Trang hiện tại')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull()
    expect(
      requests().every(
        (path) => path.startsWith('/products?') || path.startsWith('/units?'),
      ),
    ).toBe(true)
    expect(requests().filter((path) => path.startsWith('/products?'))).toEqual([
      '/products?limit=100',
      '/products?limit=100&cursor=product-next',
    ])
    fireEvent.change(
      nativeSelectBridge(screen.getByRole('combobox', { name: 'Đơn vị tính' })),
      {
        target: { value: '1' },
      },
    )
    await waitFor(() =>
      expect(
        requests().filter((path) => path.includes('unitId=1')),
      ).toHaveLength(2),
    )
    const stockCard = screen
      .getByText('Tồn hiện tại', { selector: '[data-slot=card-title]' })
      .closest('[data-slot=card]') as HTMLElement
    fireEvent.click(within(stockCard).getByLabelText('Bảng số liệu'))
    expect(await within(stockCard).findByText('SP-2')).toBeTruthy()
    expect(requests().some((path) => path.startsWith('/dashboard'))).toBe(false)
  })

  it('retains agency-manage-only admission with no snapshot or product calls', async () => {
    auth.allowedFunctions = ['agency.manage']
    mount()
    await screen.findByRole('region', { name: 'Biểu đồ đại lý trên trang' })
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Đại lý',
    ])
    expect(
      requests().some(
        (path) =>
          path.startsWith('/dashboard') ||
          path.startsWith('/products') ||
          path.startsWith('/reports'),
      ),
    ).toBe(false)
  })

  it('preserves document scope and hides unauthorized lookup filters for document-only users', async () => {
    auth.allowedFunctions = ['documents.cancel']
    mount()
    const region = await screen.findByRole('region', {
      name: 'Tổng quan danh sách',
    })
    expect(
      within(region).getAllByText('Toàn bộ kết quả').length,
    ).toBeGreaterThan(0)
    expect(screen.queryByText('Trang hiện tại')).toBeNull()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Chứng từ',
    ])
    expect(screen.queryByRole('combobox', { name: 'Đại lý' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Mặt hàng' })).toBeNull()
    expect(requests()).toHaveLength(0)
    // Both cursor pages are listed in one table, with no pager under it.
    expect(documentRequests()).toEqual([
      '/documents?limit=100&sort=-businessDate',
      '/documents?limit=100&sort=-businessDate&cursor=document-next',
    ])
    expect(screen.getByText('PN-1')).toBeTruthy()
    expect(screen.getByText('PN-2')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Đã ghi sổ' }))
    await waitFor(() =>
      expect(
        documentRequests().filter((path) => path.includes('status=POSTED')),
      ).toEqual([
        '/documents?status=POSTED&limit=100&sort=-businessDate',
        '/documents?status=POSTED&limit=100&sort=-businessDate&cursor=document-next',
      ]),
    )
  })

  it('does not fetch units for products readers lacking unit admission', async () => {
    auth.allowedFunctions = ['sales.read']
    mount()
    await screen.findByText(/Cập nhật lúc/)
    activate('Mặt hàng')
    await screen.findByRole('meter', { name: 'Mặt hàng đã có giá bán' })
    expect(screen.queryByLabelText('Đơn vị tính')).toBeNull()
    expect(cache.cachedApiFetch).not.toHaveBeenCalled()
  })

  it.each(
    [[], ['users.manage'], ['unit.manage']].map((grants) => ({ grants })),
  )(
    'denies all tabs without business source grants: $grants',
    async ({ grants }) => {
      auth.allowedFunctions = grants
      mount()
      expect(
        screen.getByText(/Bạn không có quyền truy cập bảng điều khiển/),
      ).toBeTruthy()
      expect(screen.queryByRole('tab')).toBeNull()
      expect(requests()).toHaveLength(0)
      expect(cache.cachedApiFetch).not.toHaveBeenCalled()
    },
  )

  it('aborts the old source and removes revoked data immediately when grants change', async () => {
    auth.allowedFunctions = ['product.manage']
    const view = mount()
    await screen.findByRole('meter', { name: 'Mặt hàng đã có giá bán' })
    const signal = vi.mocked(api.apiFetch).mock.calls[0]![1]!.signal!
    auth.allowedFunctions = []
    view.rerender(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    )
    expect(signal.aborted).toBe(true)
    expect(screen.queryByRole('meter')).toBeNull()
    expect(
      screen.getByText(/Bạn không có quyền truy cập bảng điều khiển/),
    ).toBeTruthy()
  })

  it('keeps catalogue CRUD without the relocated product analytics', async () => {
    auth.allowedFunctions = ['product.manage']
    render(
      <MemoryRouter>
        <ProductsPage />
      </MemoryRouter>,
    )
    await screen.findByText('Bút bi')
    expect(
      screen.queryByRole('meter', { name: 'Mặt hàng đã có giá bán' }),
    ).toBeNull()
    expect(
      screen.queryByText('Tồn hiện tại', {
        selector: '[data-slot=card-title]',
      }),
    ).toBeNull()
    expect(
      screen.getByRole('columnheader', { name: /Tồn hiện tại/ }),
    ).toBeTruthy()
  })

  it('renders source errors without substituting overview data and permits retry', async () => {
    auth.allowedFunctions = ['documents.cancel']
    vi.mocked(cache.cachedApiFetch).mockRejectedValueOnce(new Error('HTTP 403'))
    mount()
    expect(await screen.findByText('HTTP 403')).toBeTruthy()
    expect(
      screen.queryByRole('region', { name: 'Tổng quan danh sách' }),
    ).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại' }))
    await screen.findByText('PN-1')
    expect(requests()).toHaveLength(0)
  })

  it('labels a complete filtered document page as results, never company totals', async () => {
    auth.allowedFunctions = ['documents.cancel']
    vi.mocked(cache.cachedApiFetch).mockResolvedValue(
      response(page([summary(detail('PAYMENT_RECEIPT'))])),
    )
    mount()
    const region = await screen.findByRole('region', {
      name: 'Tổng quan danh sách',
    })
    expect(
      within(region).getAllByText('Toàn bộ kết quả').length,
    ).toBeGreaterThan(0)
    expect(within(region).queryByText('Toàn công ty')).toBeNull()
  })
})
