import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  Sidebar,
  SidebarContent,
  SidebarProvider,
  SidebarTrigger,
} from '../components/shadcn/sidebar'

function SidebarHarness() {
  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarContent>
          <a href="/agencies">Hồ sơ đại lý</a>
        </SidebarContent>
      </Sidebar>
      <SidebarTrigger />
      <main>Nội dung nghiệp vụ</main>
    </SidebarProvider>
  )
}

function resize(width: number) {
  act(() => {
    window.innerWidth = width
    window.dispatchEvent(new Event('resize'))
  })
}

describe('responsive navigation breakpoint', () => {
  it.each([390, 768, 1024, 1199])(
    'uses an accessible, initially closed drawer at %ipx',
    async (width) => {
      resize(width)
      render(<SidebarHarness />)
      expect(screen.queryByRole('link', { name: 'Hồ sơ đại lý' })).toBeNull()
      expect(screen.getByRole('main').textContent).toBe('Nội dung nghiệp vụ')
      fireEvent.click(
        screen.getByRole('button', { name: 'Ẩn/hiện thanh điều hướng' }),
      )
      const drawer = await screen.findByRole('dialog', {
        name: 'Thanh điều hướng',
      })
      expect(drawer.getAttribute('data-mobile')).toBe('true')
      expect(
        within(drawer)
          .getByRole('link', { name: 'Hồ sơ đại lý' })
          .getAttribute('href'),
      ).toBe('/agencies')
      fireEvent.keyDown(drawer, { key: 'Escape' })
      expect(screen.queryByRole('dialog')).toBeNull()
    },
  )

  it('keeps desktop navigation mounted at exactly 1200px', () => {
    resize(1200)
    render(<SidebarHarness />)
    expect(
      document
        .querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]')
        ?.style.getPropertyValue('--sidebar-width'),
    ).toBe('19rem')
    expect(
      document
        .querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]')
        ?.style.getPropertyValue('--sidebar-width-icon'),
    ).toBe('3.5rem')
    expect(screen.getByRole('link', { name: 'Hồ sơ đại lý' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: 'Ẩn/hiện thanh điều hướng' }),
    )
    expect(
      document
        .querySelector('[data-slot="sidebar"]')
        ?.getAttribute('data-state'),
    ).toBe('collapsed')
    expect(screen.getByRole('link', { name: 'Hồ sơ đại lý' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('reacts to crossing 1200px in either direction without remounting the page', () => {
    resize(1200)
    render(<SidebarHarness />)
    const content = screen.getByRole('main')
    const query = window.matchMedia('(max-width: 1199px)')
    expect(query.matches).toBe(false)
    resize(1199)
    expect(query.matches).toBe(true)
    expect(screen.queryByRole('link', { name: 'Hồ sơ đại lý' })).toBeNull()
    resize(1200)
    expect(query.matches).toBe(false)
    expect(screen.getByRole('link', { name: 'Hồ sơ đại lý' })).toBeTruthy()
    expect(screen.getByRole('main')).toBe(content)
  })
})
