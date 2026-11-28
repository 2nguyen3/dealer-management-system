import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HomePage } from '../features/home/HomePage'

const access = vi.hoisted(() => ({ granted: [] as string[] }))
vi.mock('../features/authentication/useAuth', () => ({
  useAuth: () => ({
    user: null,
    hasPermission: (code: string) => access.granted.includes(code),
  }),
}))

function renderHome() {
  return render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  )
}

describe('HomePage quick-action cards', () => {
  beforeEach(() => {
    access.granted = []
  })

  it('groups permitted modules into concise action cards without filler descriptions', () => {
    access.granted = ['users.manage', 'audit.read', 'agency.read']
    renderHome()
    // The catalogue is the second Portal tab (favourites open first).
    fireEvent.mouseDown(
      screen.getByRole('tab', { name: /Chức năng nghiệp vụ/ }),
    )
    const users = screen.getByRole('link', { name: /Tài khoản người dùng/ })
    expect(users.getAttribute('href')).toBe('/users')
    expect(users.textContent).toBe('Tài khoản người dùng')
    expect(screen.queryByText('Tài khoản, nhóm và trạng thái')).toBeNull()
    expect(
      screen.getByRole('heading', { name: 'Quản trị & Lịch sử' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Danh mục & Quy định' }),
    ).toBeTruthy()
    const directory = screen
      .getByRole('heading', { name: 'Nghiệp vụ' })
      .closest('section')!
    const paths = within(directory)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'))
    expect(paths).toContain('/agencies')
    expect(paths).toContain('/audit-logs')
    expect(paths).not.toContain('/permissions')
    expect(paths).not.toContain('/chatbot')
    expect(paths).not.toContain('/document-history')
  })

  it('offers both quick shortcuts when dashboard and reports are allowed', () => {
    access.granted = ['reports.read', 'sales.read']
    renderHome()
    expect(
      screen.getByRole('link', { name: 'Xem tổng quan' }).getAttribute('href'),
    ).toBe('/dashboard')
    expect(
      screen.getByRole('link', { name: 'Mở báo cáo' }).getAttribute('href'),
    ).toBe('/reports')
    expect(
      screen.queryByRole('navigation', { name: 'Truy cập nhanh' }),
    ).toBeNull()
  })
})
