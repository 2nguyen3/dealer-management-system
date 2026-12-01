import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReportCharts, ReportKpis } from '../features/reports/ReportVisuals'
import type { ReportKind, ReportPage } from '../features/reports/contracts'
import { compositionOf } from '../features/reports/insights'
import { formatCompactVND, formatPercent } from '../lib/chart'
import { formatVND } from '../lib/formatters'
import { huge, reportFixture } from './reportFixtures'

const cases: {
  kind: ReportKind
  labels: string[]
  values: string[]
  money: (string | null)[]
}[] = [
  {
    kind: 'sales',
    labels: ['Doanh số', 'Doanh số toàn công ty', 'Tỷ trọng', 'Số phiếu xuất'],
    values: [
      formatCompactVND(Number(huge)),
      formatCompactVND(Number(huge + '00')),
      formatPercent(0.01),
      '999',
    ],
    money: [huge, huge + '00', null, null],
  },
  {
    kind: 'debt',
    labels: ['Nợ đầu kỳ', 'Phát sinh nợ', 'Đã thu', 'Nợ cuối kỳ'],
    values: [
      formatCompactVND(-5),
      formatCompactVND(Number(huge)),
      formatCompactVND(1),
      formatCompactVND(Number(huge)),
    ],
    money: ['-5', huge, '1', huge],
  },
  {
    kind: 'inventory',
    labels: ['Mặt hàng', 'Có nhập/xuất', 'Có xuất bán', 'Hết tồn cuối kỳ'],
    values: ['1', '1', '0', '1'],
    money: [null, null, null, null],
  },
  {
    kind: 'product-sales',
    labels: [
      'Doanh số',
      'Tổng doanh số',
      'Tỷ trọng',
      'Mặt hàng có giao dịch',
      'Lượt xuất',
    ],
    values: [
      formatCompactVND(Number(huge)),
      formatCompactVND(Number(huge + '00')),
      formatPercent(0.01),
      '1',
      '4',
    ],
    money: [huge, huge + '00', null, null, null],
  },
  {
    kind: 'collections',
    labels: ['Tổng thu', 'Tiền mặt', 'Chuyển khoản', 'Trực tuyến'],
    values: [
      formatCompactVND(3),
      formatCompactVND(1),
      formatCompactVND(2),
      formatCompactVND(0),
    ],
    money: ['3', '1', '2', '0'],
  },
]

afterEach(() => vi.unstubAllGlobals())

describe('content-adaptive report KPIs', () => {
  it.each(cases)(
    'keeps only the real $kind KPIs and their original financial semantics',
    ({ kind, labels, values, money }) => {
      render(
        <ReportKpis kind={kind} page={reportFixture(kind) as ReportPage} />,
      )
      const group = screen.getByRole('group', { name: 'Chỉ số chính' })
      const cards = Array.from(group.querySelectorAll('[data-slot="card"]'))
      expect(cards).toHaveLength(labels.length)
      expect(group.children).toHaveLength(labels.length)
      expect(
        [...group.children].every((item) => item.classList.contains('min-w-0')),
      ).toBe(true)
      expect(group.parentElement?.className).toContain('@container/report-kpis')
      expect(group.className).not.toMatch(/(?:sm|md|lg|xl):grid-cols/)
      expect(group.style.getPropertyValue('--kpi-full-basis')).toBe(
        `calc((100% - ${(labels.length - 1) * 0.75}rem) / ${labels.length})`,
      )
      cards.forEach((card, index) => {
        expect(card.querySelector('p')?.textContent).toBe(labels[index])
        const headline = card.querySelectorAll('p')[1]!
        const raw = money[index]
        expect(headline.textContent).toBe(
          values[index] + (raw === null ? '' : ` (${formatVND(raw!)})`),
        )
        expect(headline.getAttribute('title')).toBe(
          raw === null ? null : formatVND(raw!),
        )
        expect(card.className).not.toMatch(/bg-primary|bg-accent|col-span/)
        expect(card.parentElement?.className).toBe(
          cards[0]!.parentElement?.className,
        )
        expect(card.parentElement?.className).toContain('basis-(--kpi-basis)')
        expect(card.parentElement?.getAttribute('aria-hidden')).not.toBe('true')
      })
      if (kind === 'inventory') {
        expect(within(group).getAllByText('Trang này')).toHaveLength(4)
      } else if (kind === 'product-sales') {
        expect(
          within(group).getByText('Cộng số phiếu theo mặt hàng · trang này'),
        ).toBeTruthy()
        expect(within(group).getByText('Mặt hàng / Tổng doanh số')).toBeTruthy()
      } else if (kind === 'sales') {
        expect(within(group).getByText('Cùng kỳ, mọi đại lý')).toBeTruthy()
        expect(
          within(group).getByText('Doanh số đã lọc / toàn công ty'),
        ).toBeTruthy()
      } else if (kind === 'collections') {
        expect(within(group).getByText('3 phiếu thu')).toBeTruthy()
      }
    },
  )

  it('uses balanced pairs for four cards and three-plus-two before a full five-card row', () => {
    const view = render(
      <ReportKpis kind="sales" page={reportFixture('sales') as ReportPage} />,
    )
    const four = screen.getByRole('group', { name: 'Chỉ số chính' })
    expect(four.className).toContain('[--kpi-basis:100%]')
    expect(four.className).toContain(
      '@min-[25.75rem]/report-kpis:[--kpi-basis:calc(50%_-_0.375rem)]',
    )
    expect(four.className).toContain(
      '@min-[52.25rem]/report-kpis:[--kpi-basis:var(--kpi-full-basis)]',
    )
    view.rerender(
      <ReportKpis
        kind="product-sales"
        page={reportFixture('product-sales') as ReportPage}
      />,
    )
    const five = screen.getByRole('group', { name: 'Chỉ số chính' })
    expect(five.className).toContain(
      '@min-[35.25rem]/report-kpis:[--kpi-basis:calc(33.333333%_-_0.5rem)]',
    )
    expect(five.className).toContain(
      '@min-[59.25rem]/report-kpis:[--kpi-basis:var(--kpi-full-basis)]',
    )
    expect(five.className).not.toContain('grid-cols-4')
    expect(five.querySelectorAll('[data-slot="card"]')).toHaveLength(5)
  })

  it('paints new money and count values synchronously without observing a count-up animation', () => {
    const observe = vi.fn()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = observe
        unobserve = vi.fn()
        disconnect = vi.fn()
      },
    )
    const page = reportFixture('sales') as ReportPage
    const view = render(<ReportKpis kind="sales" page={page} />)
    expect(screen.getByText('999')).toBeTruthy()
    view.rerender(
      <ReportKpis
        kind="sales"
        page={{
          ...page,
          totals: {
            salesAmount: '321000',
            companySalesAmount: '642000',
            numberOfIssues: 27,
          },
        }}
      />,
    )
    const cards = screen
      .getByRole('group', { name: 'Chỉ số chính' })
      .querySelectorAll('[data-slot="card"]')
    expect(cards[0]!.querySelectorAll('p')[1]!.textContent).toBe(
      `${formatCompactVND(321000)} (${formatVND('321000')})`,
    )
    expect(screen.getByText('27')).toBeTruthy()
    expect(screen.queryByText('999')).toBeNull()
    expect(observe).not.toHaveBeenCalled()
  })
})

describe('report chart layout', () => {
  it('keeps overlong formatted center totals intact in a wrapping caption instead of clipping SVG text', () => {
    const veryLarge = huge + '000000'
    const page = {
      ...reportFixture('sales'),
      totals: {
        salesAmount: veryLarge,
        companySalesAmount: veryLarge + '00',
        numberOfIssues: 999,
      },
    } as ReportPage
    const composition = compositionOf('sales', page.totals, page.items)
    render(<ReportCharts kind="sales" page={page} />)
    const caption = screen.getByText(
      composition.centerValue.replace(/\s+/g, ' '),
      { selector: 'p' },
    )
    expect(caption.className).toContain('[overflow-wrap:anywhere]')
    expect(caption.closest('[data-slot="card"]')?.textContent).toContain(
      'Tổng đã lọc',
    )
    expect(screen.getByText(formatVND(veryLarge))).toBeTruthy()
  })

  it.each(cases)(
    'gives $kind its useful plotting width without stretching short cards',
    ({ kind }) => {
      const page = reportFixture(kind) as ReportPage
      const { container } = render(<ReportCharts kind={kind} page={page} />)
      const layout = container.firstElementChild!
      expect(layout.className).toContain('@container/report-charts')
      const grid = layout.firstElementChild!
      expect(grid.className).toContain('grid-cols-1 items-start')
      expect(grid.className).toContain('@min-[52rem]/report-charts:grid-cols-')
      const weight =
        kind === 'debt'
          ? '1.6fr'
          : kind === 'inventory' || kind === 'collections'
            ? '2.4fr'
            : '2fr'
      expect(grid.className).toContain(`minmax(0,${weight})_minmax(17rem,1fr)`)
      expect(grid.className).not.toMatch(/(?:sm|md|lg|xl):grid-cols/)
      const measures = grid.firstElementChild!
      expect(measures.className).toContain('@container/report-measures')
      expect(measures.querySelectorAll('[data-slot="card"]')).toHaveLength(2)
      expect(
        measures.firstElementChild!.className.includes(
          '@min-[46rem]/report-measures:grid-cols-2',
        ),
      ).toBe(kind === 'sales' || kind === 'product-sales')
      const composition = grid.lastElementChild!
      expect(composition.className).toContain('@container/report-composition')
      expect(composition.querySelectorAll('[data-slot="card"]')).toHaveLength(1)
      for (const card of grid.querySelectorAll('[data-slot="card"]')) {
        expect(card.className).not.toMatch(/h-full|min-h-/)
        expect(card.parentElement?.className).not.toContain('row-span')
      }
      expect(
        screen.getAllByRole('radio', { name: 'Bảng số liệu' }),
      ).toHaveLength(3)
      expect(
        within(composition as HTMLElement).getByText(
          kind === 'inventory' ? 'Trang này' : 'Tổng đã lọc',
        ),
      ).toBeTruthy()
    },
  )

  it.each(cases)(
    'preserves the $kind composition exact-value table and scope',
    ({ kind }) => {
      const page = reportFixture(kind) as ReportPage
      render(<ReportCharts kind={kind} page={page} />)
      fireEvent.click(
        screen.getAllByRole('radio', { name: 'Bảng số liệu' })[2]!,
      )
      const table = screen.getByRole('table')
      expect(
        within(table)
          .getAllByRole('columnheader')
          .map((header) => header.textContent),
      ).toEqual(['Thành phần', 'Giá trị', 'Tỷ lệ'])
      const composition = compositionOf(kind, page.totals, page.items)
      const rows = within(table).getAllByRole('row').slice(1)
      expect(rows).toHaveLength(composition.parts.length)
      rows.forEach((row, index) => {
        const part = composition.parts[index]!
        expect(within(row).getByRole('rowheader').textContent).toBe(part.label)
        expect(
          within(row)
            .getAllByRole('cell')
            .map((cell) => cell.textContent),
        ).toEqual([part.display, formatPercent(part.ratio)])
      })
      expect(table.closest('[data-slot="card"]')?.className).not.toContain(
        'h-full',
      )
    },
  )
})
