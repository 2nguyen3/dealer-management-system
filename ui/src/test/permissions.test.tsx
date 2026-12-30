import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionsPage } from '../features/permissions/PermissionsPage'
import * as api from '../lib/api'

vi.mock('../features/authentication/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true, refreshProfile: vi.fn() }),
}))

function list(items: unknown[]) {
  return {
    data: {
      items,
      pagination: { limit: 25, nextCursor: null, hasMore: false },
    },
    etag: null,
    status: 200,
  }
}

describe('PermissionsPage', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('chooses the user group by name and reads that exact grant pair', async () => {
    const fetch = vi.spyOn(api, 'apiFetch').mockImplementation(async (path) => {
      if (path.startsWith('/functions'))
        return list([{ id: 1, code: 'reports.read', name: 'Xem báo cáo' }])
      if (path.startsWith('/user-groups?'))
        return list([{ id: 4, code: 'KHO', name: 'Quản lý kho' }])
      if (path === '/user-groups/4/permissions/1')
        return { data: { isAllowed: true }, etag: '"g1"', status: 200 }
      if (path.startsWith('/user-groups/4/permissions?'))
        return list([
          {
            functionId: 1,
            functionCode: 'reports.read',
            functionName: 'Xem báo cáo',
            isAllowed: true,
          },
        ])
      throw new Error(`unexpected ${path}`)
    })
    render(<PermissionsPage />)
    expect(screen.queryByLabelText(/ID nhóm/)).toBeNull()
    // No function list and no tab strip until a group is chosen.
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Kiểm tra quyền' })).toBeNull()
    expect(
      screen.getByText('Chọn nhóm người dùng trước khi kiểm tra'),
    ).toBeDefined()
    const group = screen.getByRole('combobox', { name: 'Nhóm người dùng' })
    fireEvent.focus(group)
    fireEvent.click(await screen.findByText('KHO — Quản lý kho'))
    expect((group as HTMLInputElement).value).toBe('KHO — Quản lý kho')
    const table = await screen.findByRole('table', { name: 'Quyền của nhóm' })
    expect(within(table).getByText('Được phép')).toBeDefined()
    fireEvent.click(
      within(table).getByRole('button', { name: 'Kiểm tra quyền' }),
    )
    const heading = await screen.findByRole('heading', {
      name: 'KHO — Quản lý kho: Xem báo cáo',
    })
    expect(
      within(heading.closest('section')!).getByText('Được phép'),
    ).toBeDefined()
    expect(fetch).toHaveBeenCalledWith('/user-groups/4/permissions/1')
    expect(screen.getByRole('button', { name: 'Thu hồi' })).toBeDefined()
  })

  it('lists a never-granted function so it can still be granted', async () => {
    vi.spyOn(api, 'apiFetch').mockImplementation(async (path) => {
      if (path.startsWith('/functions'))
        return list([{ id: 1, code: 'reports.read', name: 'Xem báo cáo' }])
      if (path.startsWith('/user-groups?'))
        return list([{ id: 4, code: 'KHO', name: 'Quản lý kho' }])
      // The group has no stored grants at all.
      if (path.startsWith('/user-groups/4/permissions?')) return list([])
      throw new api.ApiError(404, 'NOT_FOUND', 'Không tìm thấy')
    })
    render(<PermissionsPage />)
    const group = screen.getByRole('combobox', { name: 'Nhóm người dùng' })
    fireEvent.focus(group)
    fireEvent.click(await screen.findByText('KHO — Quản lý kho'))
    const table = await screen.findByRole('table', { name: 'Quyền của nhóm' })
    const row = within(table).getByText('Xem báo cáo').closest('tr')!
    expect(within(row).getByText('Chưa được cấp')).toBeDefined()
    fireEvent.click(within(row).getByRole('button', { name: 'Kiểm tra quyền' }))
    expect(
      await screen.findByRole('button', { name: 'Cho phép' }),
    ).toBeDefined()
    // "Không được phép" keeps the never-granted row; "Được phép" hides it.
    fireEvent.click(screen.getByRole('radio', { name: 'Không được phép' }))
    expect(within(table).getByText('Xem báo cáo')).toBeDefined()
    fireEvent.click(screen.getByRole('radio', { name: 'Được phép' }))
    expect(
      await screen.findByText('Không tìm thấy chức năng phù hợp.'),
    ).toBeDefined()
  })
})
