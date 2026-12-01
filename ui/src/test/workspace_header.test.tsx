import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PageHeader } from '../components/blocks/PageHeader'
import {
  PageHeaderHostContext,
  PageNavigationContext,
  PageToolsContext,
} from '../components/blocks/pageIconContext'

function Workspace({
  title = 'Nhật ký hệ thống',
  tools,
  actions,
}: {
  title?: string
  tools?: ReactNode
  actions?: ReactNode
}) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  return (
    <>
      <header>
        <div ref={setHost} />
      </header>
      <main>
        <PageHeaderHostContext.Provider value={host}>
          <PageToolsContext.Provider value={tools}>
            <PageNavigationContext.Provider
              value={<nav aria-label="Danh mục">Danh mục</nav>}
            >
              <PageHeader
                title={title}
                eyebrow="Agentra"
                icon={<svg data-testid="category-icon" />}
                actions={actions}
              />
              <section>Nội dung nghiệp vụ</section>
            </PageNavigationContext.Provider>
          </PageToolsContext.Provider>
        </PageHeaderHostContext.Provider>
      </main>
    </>
  )
}

describe('single workspace header', () => {
  it('renders one title in the main banner, leaving section navigation in content', () => {
    render(<Workspace />)
    expect(screen.getAllByRole('heading', { level: 1 }).length).toBe(1)
    expect(screen.queryByTestId('category-icon')).toBeNull()
    expect(within(screen.getByRole('banner')).queryByText('Agentra')).toBeNull()
    expect(
      within(screen.getByRole('banner')).getByRole('heading', {
        name: 'Nhật ký hệ thống',
      }),
    ).toBeTruthy()
    expect(
      within(screen.getByRole('main')).queryByRole('heading', { level: 1 }),
    ).toBeNull()
    expect(
      within(screen.getByRole('main')).getByRole('navigation', {
        name: 'Danh mục',
      }),
    ).toBeTruthy()
  })

  it('moves guide/favourite tools and page actions without changing handlers', () => {
    const guide = vi.fn()
    const create = vi.fn()
    render(
      <Workspace
        tools={<button onClick={guide}>Hướng dẫn</button>}
        actions={<button onClick={create}>Tạo phiếu</button>}
      />,
    )
    const header = within(screen.getByRole('banner'))
    fireEvent.click(header.getByRole('button', { name: 'Hướng dẫn' }))
    fireEvent.click(header.getByRole('button', { name: 'Tạo phiếu' }))
    expect(guide).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledTimes(1)
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull()
  })

  it('replaces the title and actions rather than accumulating headers across routes', () => {
    const { rerender } = render(
      <Workspace actions={<button>Tạo phiếu</button>} />,
    )
    rerender(<Workspace title="Hồ sơ cá nhân" />)
    expect(screen.getAllByRole('heading', { level: 1 }).length).toBe(1)
    expect(screen.getByRole('heading', { name: 'Hồ sơ cá nhân' })).toBeTruthy()
    expect(
      screen.queryByRole('heading', { name: 'Nhật ký hệ thống' }),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tạo phiếu' })).toBeNull()
  })
})
