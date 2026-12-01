import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { UsersPage } from '../features/users/UsersPage'
import {
  resetHintsForTests,
  setHintsEnabled,
} from '../components/guide/preferences'
import { masterNotice } from '../features/guide/workflows'
import * as api from '../lib/api'
import { invalidateCache } from '../lib/cache'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))
vi.mock('../features/authentication/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}))

const sources = import.meta.glob('../features/**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>
const original = {
  id: '1',
  fullName: 'Người dùng mẫu',
  email: 'fixture@example.test',
  groupId: 1,
  groupName: 'Quản lý',
  status: 'ACTIVE',
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  localStorage.clear()
  resetHintsForTests()
  invalidateCache('/')
})

describe('operation confirmations are toast-only', () => {
  it('does not leave any success Alert strip in application screens', () => {
    const banners = Object.entries(sources)
      .filter(([, text]) => /<Alert\b[^>]*\btype=["']success["']/.test(text))
      .map(([file]) => file)
    expect(banners).toEqual([])
  })

  it.each([true, false])(
    'saves the real account workbench with one toast and no banner, hints=%s',
    async (enabled) => {
      setHintsEnabled(enabled)
      let row = { ...original }
      const fetch = vi
        .spyOn(api, 'apiFetch')
        .mockImplementation(async (path, options) => {
          if (path === '/users/1') {
            if (options?.method === 'PATCH')
              row = { ...row, ...(options.body as object) }
            return { data: row, etag: '"u1"', status: 200 }
          }
          if (path.startsWith('/users?'))
            return {
              data: {
                items: [row],
                pagination: { limit: 25, hasMore: false, nextCursor: null },
              },
              etag: null,
              status: 200,
            }
          if (path === '/user-groups/1')
            return {
              data: { id: 1, code: 'MGR', name: 'Quản lý', status: 'ACTIVE' },
              etag: '"g1"',
              status: 200,
            }
          throw new Error(`Unexpected request ${path}`)
        })
      const { container } = render(<UsersPage />)
      fireEvent.click(await screen.findByRole('button', { name: 'Chi tiết' }))
      fireEvent.change(await screen.findByLabelText(/^Họ tên/), {
        target: { value: 'Người dùng đã cập nhật' },
      })
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
      })
      await screen.findByText('Người dùng đã cập nhật')
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(toast.success).toHaveBeenCalledTimes(1)
      expect(vi.mocked(toast.success).mock.calls[0]![0]).toBe(
        masterNotice('/users', false).done,
      )
      expect(container.querySelector('[data-slot="alert"]')).toBeNull()
      expect(container.textContent).not.toContain('Đã lưu thay đổi.')
      const writes = fetch.mock.calls.filter(
        ([, options]) => options?.method === 'PATCH',
      )
      expect(writes).toHaveLength(1)
      expect(writes[0]).toEqual([
        '/users/1',
        expect.objectContaining({
          ifMatch: '"u1"',
          body: {
            fullName: 'Người dùng đã cập nhật',
            email: original.email,
            groupId: 1,
            status: 'ACTIVE',
          },
        }),
      ])
    },
  )

  it('keeps a failed save inline and never confirms it as successful', async () => {
    vi.spyOn(api, 'apiFetch').mockImplementation(async (path, options) => {
      if (options?.method === 'PATCH')
        throw new Error('Không thể lưu thay đổi.')
      if (path === '/users/1')
        return { data: original, etag: '"u1"', status: 200 }
      if (path.startsWith('/users?'))
        return {
          data: {
            items: [original],
            pagination: { limit: 25, hasMore: false, nextCursor: null },
          },
          etag: null,
          status: 200,
        }
      if (path === '/user-groups/1')
        return {
          data: { id: 1, code: 'MGR', name: 'Quản lý' },
          etag: null,
          status: 200,
        }
      throw new Error(`Unexpected request ${path}`)
    })
    render(<UsersPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Chi tiết' }))
    fireEvent.change(await screen.findByLabelText(/^Họ tên/), {
      target: { value: 'Tên mới' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await screen.findByText('Không thể lưu thay đổi.')
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(toast.success).not.toHaveBeenCalled()
  })
})
