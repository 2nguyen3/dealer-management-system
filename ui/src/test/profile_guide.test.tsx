import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HINTS_KEY, resetHintsForTests } from '../components/guide/preferences'
import { AuthContext } from '../features/authentication/useAuth'
import { ProfilePage } from '../features/profile/ProfilePage'
import {
  ASSISTANT_KEY,
  resetAssistantPlacementForTests,
} from '../features/chatbot/preferences'
import {
  ACCENT_STORAGE_KEY,
  resetPaletteCache,
} from '../components/theme/palette'
import { LocationProbe } from './LocationProbe'
import { auth } from './goodsFixtures'

beforeEach(() => {
  localStorage.clear()
  resetHintsForTests()
  resetAssistantPlacementForTests()
  resetPaletteCache()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})
afterEach(() => vi.unstubAllGlobals())

function renderProfile(context = auth(), appearance = true) {
  const result = render(
    <MemoryRouter>
      <AuthContext.Provider value={context}>
        <ProfilePage />
        <LocationProbe />
      </AuthContext.Provider>
    </MemoryRouter>,
  )
  // Radix tabs activate on mouse down.
  if (appearance) {
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Giao diện/ }))
  }
  return result
}

describe('profile next-step hint switch', () => {
  it('is on by default and persists turning it off and on', () => {
    renderProfile()
    const toggle = screen.getByRole('switch', {
      name: /Hiện gợi ý bước tiếp theo/,
    })
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(toggle)
    expect(localStorage.getItem(HINTS_KEY)).toBe('off')
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(toggle)
    expect(localStorage.getItem(HINTS_KEY)).toBe('on')
  })

  it('reflects a stored "off" choice', () => {
    localStorage.setItem(HINTS_KEY, 'off')
    renderProfile()
    expect(
      screen
        .getByRole('switch', { name: /Hiện gợi ý bước tiếp theo/ })
        .getAttribute('aria-checked'),
    ).toBe('false')
  })
})

describe('profile settings workspace', () => {
  it('shows account details and permitted links without dashboard graphics', () => {
    const { container } = renderProfile(auth(['agency.read']), false)
    expect(screen.getByRole('heading', { name: 'Hồ sơ cá nhân' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Test operator' })).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Thông tin tài khoản' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Hồ sơ đại lý' }).getAttribute('href'),
    ).toBe('/agencies')
    expect(screen.queryByRole('link', { name: 'Mặt hàng' })).toBeNull()
    expect(screen.queryByText('Mức phủ quyền')).toBeNull()
    expect(screen.queryByText('Số ngày tham gia')).toBeNull()
    expect(container.querySelector('.recharts-wrapper')).toBeNull()
  })

  it('retains a textual listing of granted and unavailable permissions', () => {
    renderProfile(auth(['agency.read']), false)
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Quyền hạn/ }))
    expect(screen.getByText('agency.read')).toBeTruthy()
    expect(screen.getByText('Xem đại lý').className).not.toContain(
      'line-through',
    )
    expect(screen.getByText('Quản lý đại lý').className).toContain(
      'line-through',
    )
    expect(screen.getByText('Quyền được cấp · 1/6')).toBeTruthy()
  })

  it('keeps free accent, language and assistant preferences available', () => {
    renderProfile()
    fireEvent.change(screen.getByRole('textbox', { name: 'HEX' }), {
      target: { value: '#087fba' },
    })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#087fba')
    expect(screen.getByRole('slider', { name: 'Sắc độ' })).toBeTruthy()
    expect(screen.getByTestId('language-settings')).toBeTruthy()
    const assistant = screen.getByRole('switch', { name: /Hiện trợ lý ảo/ })
    fireEvent.click(assistant)
    expect(JSON.parse(localStorage.getItem(ASSISTANT_KEY)!).hidden).toBe(true)
    expect(assistant.getAttribute('aria-checked')).toBe('false')
  })

  it('keeps the assistant preference permission-gated', () => {
    renderProfile(auth([]))
    expect(screen.queryByRole('switch', { name: /Hiện trợ lý ảo/ })).toBeNull()
  })

  it('opens the existing password dialog and logs out to the login route', async () => {
    const context = auth()
    context.logout = vi.fn().mockResolvedValue(undefined)
    renderProfile(context, false)
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
    expect(
      screen.getByRole('dialog', { name: 'Đổi mật khẩu tài khoản' }),
    ).toBeTruthy()
    // The dialog closes through its X; it has no "Hủy" button.
    expect(screen.queryByRole('button', { name: 'Hủy' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng hộp thoại' }))
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    await waitFor(() => expect(context.logout).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe('/login'),
    )
  })
})
