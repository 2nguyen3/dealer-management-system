import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionsPage } from '../features/permissions/PermissionsPage'
import * as api from '../lib/api'

const refreshProfile = vi.hoisted(() => vi.fn())
vi.mock('../features/authentication/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true, refreshProfile }),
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

async function chooseGroupAndInspect() {
  const group = screen.getByRole('combobox', { name: 'Nhóm người dùng' })
  fireEvent.focus(group)
  fireEvent.click(await screen.findByText('KHO — Quản lý kho'))
  fireEvent.click(await screen.findByRole('button', { name: 'Kiểm tra quyền' }))
}

describe('PermissionsPage grant toggle', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    refreshProfile.mockReset()
  })

  it('grants an unset pair with If-None-Match and highlights the row', async () => {
    const fetch = vi
      .spyOn(api, 'apiFetch')
      .mockImplementation(async (path, options) => {
        if (path.startsWith('/functions'))
          return list([{ id: 1, code: 'reports.read', name: 'Xem báo cáo' }])
        if (path.startsWith('/user-groups?'))
          return list([{ id: 4, code: 'KHO', name: 'Quản lý kho' }])
        if (options?.method === 'PUT')
          return { data: { isAllowed: true }, etag: '"g2"', status: 200 }
        throw new api.ApiError(404, 'NOT_FOUND', 'Không tìm thấy')
      })
    render(<PermissionsPage />)
    await chooseGroupAndInspect()
    fireEvent.click(await screen.findByRole('button', { name: 'Cho phép' }))
    expect(await screen.findByText('Được phép')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Thu hồi' })).toBeTruthy()
    const put = fetch.mock.calls.find(
      ([, options]) => options?.method === 'PUT',
    )
    expect(put?.[0]).toBe('/user-groups/4/permissions/1')
    expect(put?.[1]).toMatchObject({
      ifNoneMatch: '*',
      body: { isAllowed: true },
    })
    await waitFor(() => expect(refreshProfile).toHaveBeenCalled())
    const row = screen.getByText('Xem báo cáo').closest('tr')!
    expect(row.getAttribute('aria-current')).toBe('true')
  })

  it('reports a failed revoke and keeps the current grant', async () => {
    vi.spyOn(api, 'apiFetch').mockImplementation(async (path, options) => {
      if (path.startsWith('/functions'))
        return list([{ id: 1, code: 'reports.read', name: 'Xem báo cáo' }])
      if (path.startsWith('/user-groups?'))
        return list([{ id: 4, code: 'KHO', name: 'Quản lý kho' }])
      if (options?.method === 'PUT')
        throw new api.ApiError(412, 'PRECONDITION_FAILED', 'Dữ liệu đã đổi')
      return { data: { isAllowed: true }, etag: '"g1"', status: 200 }
    })
    render(<PermissionsPage />)
    await chooseGroupAndInspect()
    fireEvent.click(await screen.findByRole('button', { name: 'Thu hồi' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Được phép')).toBeTruthy()
    expect(refreshProfile).not.toHaveBeenCalled()
  })

  it('revokes an existing grant with its exact ETag', async () => {
    const fetch = vi
      .spyOn(api, 'apiFetch')
      .mockImplementation(async (path, options) => {
        if (path.startsWith('/functions'))
          return list([{ id: 1, code: 'reports.read', name: 'Xem báo cáo' }])
        if (path.startsWith('/user-groups?'))
          return list([{ id: 4, code: 'KHO', name: 'Quản lý kho' }])
        return options?.method === 'PUT'
          ? { data: { isAllowed: false }, etag: '"g2"', status: 200 }
          : { data: { isAllowed: true }, etag: '"g1"', status: 200 }
      })
    render(<PermissionsPage />)
    await chooseGroupAndInspect()
    fireEvent.click(await screen.findByRole('button', { name: 'Thu hồi' }))
    expect(await screen.findByText('Không được phép')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cho phép' })).toBeTruthy()
    expect(
      fetch.mock.calls.find(([, options]) => options?.method === 'PUT'),
    ).toEqual([
      '/user-groups/4/permissions/1',
      expect.objectContaining({
        method: 'PUT',
        ifMatch: '"g1"',
        body: { isAllowed: false },
      }),
    ])
    await waitFor(() => expect(refreshProfile).toHaveBeenCalledOnce())
  })

  it('blocks changes to an existing grant without an ETag', async () => {
    const fetch = vi.spyOn(api, 'apiFetch').mockImplementation(async (path) => {
      if (path.startsWith('/functions'))
        return list([{ id: 1, code: 'reports.read', name: 'Xem báo cáo' }])
      if (path.startsWith('/user-groups?'))
        return list([{ id: 4, code: 'KHO', name: 'Quản lý kho' }])
      return { data: { isAllowed: true }, etag: null, status: 200 }
    })
    render(<PermissionsPage />)
    await chooseGroupAndInspect()
    const revoke = (await screen.findByRole('button', {
      name: 'Thu hồi',
    })) as HTMLButtonElement
    expect(revoke.disabled).toBe(true)
    fireEvent.click(revoke)
    expect(
      fetch.mock.calls.some(([, options]) => options?.method === 'PUT'),
    ).toBe(false)
    expect(refreshProfile).not.toHaveBeenCalled()
  })

  it('shows stored grants without decorative summaries and retains inspection', async () => {
    const fetch = vi.spyOn(api, 'apiFetch').mockImplementation(async (path) => {
      if (path.startsWith('/functions'))
        return list([{ id: 1, code: 'reports.read', name: 'Xem báo cáo' }])
      if (path.startsWith('/user-groups?'))
        return list([{ id: 4, code: 'KHO', name: 'Quản lý kho' }])
      if (path === '/user-groups/4/permissions/1')
        return { data: { isAllowed: true }, etag: '"g1"', status: 200 }
      return list([
        {
          functionId: 1,
          functionCode: 'reports.read',
          functionName: 'Xem báo cáo',
          isAllowed: true,
        },
      ])
    })
    render(<PermissionsPage />)
    fireEvent.focus(screen.getByRole('combobox', { name: 'Nhóm người dùng' }))
    fireEvent.click(await screen.findByText('KHO — Quản lý kho'))
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Quyền của nhóm' }))
    const table = await screen.findByRole('table', { name: 'Quyền của nhóm' })
    expect(within(table).getByText('Được phép')).toBeTruthy()
    expect(screen.queryByLabelText('Tổng quan quyền của nhóm')).toBeNull()
    expect(screen.queryByText('Tỷ lệ cấp quyền')).toBeNull()
    fireEvent.click(
      within(table).getByRole('button', { name: 'Kiểm tra quyền' }),
    )
    const heading = await screen.findByRole('heading', {
      name: 'KHO — Quản lý kho: Xem báo cáo',
    })
    const group = screen.getByRole('combobox', { name: 'Nhóm người dùng' })
    expect(
      group.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith('/user-groups/4/permissions/1')
  })
})
