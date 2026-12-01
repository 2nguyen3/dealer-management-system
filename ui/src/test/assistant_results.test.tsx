import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cloneElement, type ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  AssistantResultCard,
  type AssistantResultState,
} from '../features/chatbot/AssistantResultCard'
import {
  parseChatbotReply,
  type ChatbotCell,
  type ChatbotTable,
} from '../features/chatbot/contract'
import {
  formatResultCell,
  resultColumnLabel,
} from '../features/chatbot/resultFormat'
import {
  buildAssistantChart,
  parseChartNumber,
} from '../features/chatbot/resultModel'
import { formatDateTime } from '../lib/formatters'
import type { FunctionCode } from '../lib/types'

// jsdom has no layout. Keep real Recharts bars/lines/tooltips, supplying only size.
vi.mock('recharts', async (importOriginal) => {
  const original = await importOriginal<typeof import('recharts')>()
  return {
    ...original,
    ResponsiveContainer: ({ children }: { children: ReactElement }) =>
      cloneElement(
        children as ReactElement<{ width: number; height: number }>,
        {
          width: 300,
          height: 224,
        },
      ),
  }
})

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  Element.prototype.scrollIntoView = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => false)
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
})
afterAll(() => vi.unstubAllGlobals())

function table(overrides: Partial<ChatbotTable> = {}): ChatbotTable {
  return {
    title: 'Đại lý',
    tool: 'list_agencies',
    columns: [
      { key: 'agencyCode', type: 'code' },
      { key: 'agencyName', type: 'text' },
      { key: 'debt', type: 'money' },
      { key: 'stock', type: 'quantity' },
    ],
    rows: [
      {
        agencyCode: 'DL-2',
        agencyName: 'Minh Phát',
        debt: '1500000.25',
        stock: '3.5',
      },
      { agencyCode: 'DL-1', agencyName: 'An Bình', debt: null, stock: '0' },
      { agencyCode: 'DL-3', agencyName: 'Minh Phát', debt: '0', stock: '2' },
    ],
    totalRows: 30,
    truncated: true,
    asOf: '2026-11-15T02:00:00Z',
    ...overrides,
  }
}

function renderCard(data = table(), codes: FunctionCode[] = ['agency.read']) {
  return render(
    <MemoryRouter>
      <AssistantResultCard
        table={data}
        hasPermission={(code) => codes.includes(code)}
      />
    </MemoryRouter>,
  )
}

describe('assistant exact result formatting', () => {
  it.each([
    ['money', '9007199254740993.25', '9.007.199.254.740.993,25 ₫'],
    ['money', '0', '0 ₫'],
    ['quantity', '1234.500', '1.234,5'],
    ['integer', '1234', '1.234'],
    ['rate', '12.50', '12,5 %'],
    ['date', '2026-10-03', '03/10/2026'],
    ['status', 'POSTED', 'Đã ghi sổ'],
    ['kind', 'STOCK_ISSUE', 'Phiếu xuất hàng'],
    ['status', 'constructor', 'constructor'],
    ['kind', '__proto__', '__proto__'],
    ['text', 'Tên Việt Nam', 'Tên Việt Nam'],
    ['code', '00123', '00123'],
    ['text', null, '—'],
    ['text', '', '—'],
  ] as const)('keeps original %s formatting of %s', (type, raw, expected) => {
    expect(formatResultCell(type, raw)).toBe(expected)
  })

  it('preserves report/extra labels and plain fallback keys', () => {
    expect(resultColumnLabel('agencyName')).toBe('Tên đại lý')
    expect(resultColumnLabel('debt')).toBe('Dư nợ hiện tại')
    expect(resultColumnLabel('wardName')).toBe('Phường/xã')
    expect(resultColumnLabel('unknownKey')).toBe('unknownKey')
    expect(resultColumnLabel('constructor')).toBe('constructor')
  })

  it('defaults to the original table, exact cells, scope and freshness', () => {
    const data = table()
    renderCard(data)
    const cells = within(screen.getByRole('table'))
    expect(cells.getByText('1.500.000,25 ₫')).toBeTruthy()
    expect(cells.getByText('3,5')).toBeTruthy()
    expect(cells.getByText('0 ₫')).toBeTruthy()
    expect(cells.getByText('—')).toBeTruthy()
    expect(cells.getAllByRole('row')[1]?.textContent).toContain('DL-2')
    expect(
      screen.getByText(`3/30 dòng · cập nhật ${formatDateTime(data.asOf)}`),
    ).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Bảng dữ liệu' }).tabIndex).toBe(
      0,
    )
    expect(screen.queryByRole('img')).toBeNull()
    expect(
      screen
        .getByRole('radio', { name: 'Bảng dữ liệu' })
        .getAttribute('aria-checked'),
    ).toBe('true')
  })

  it.each([
    ['list_agencies', ['agency.read'], '/agencies'],
    ['list_agencies', ['debt.read'], null],
    ['get_sales_report', ['reports.read'], '/reports'],
    ['get_sales_report', ['sales.read'], null],
    ['list_stock_issues', ['stock.issue.prepare'], '/stock-issues'],
    ['unknown_tool', ['agency.read', 'reports.read'], null],
    ['https://evil.example', ['agency.read'], null],
    ['constructor', ['agency.read'], null],
    ['__proto__', ['agency.read'], null],
  ] as const)('guards the source link for %s and %s', (tool, codes, href) => {
    renderCard(table({ tool }), [...codes])
    const link = screen.queryByRole('link', { name: /Mở dữ liệu nguồn/ })
    expect(link?.getAttribute('href') ?? null).toBe(href)
  })
})

describe('conservative chart model', () => {
  it.each([
    ['0', 0],
    ['-0.00', -0],
    ['001.2500', 1.25],
    ['+12', 12],
    ['-12.5', -12.5],
    ['0.0000001', 0.0000001],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
    [0, 0],
    [123, 123],
  ] as const)('accepts the complete safe value %s', (raw, expected) => {
    expect(parseChartNumber(raw)).toBe(expected)
  })

  it.each([
    null,
    '',
    ' ',
    ' 12',
    '12 ',
    '12x',
    '1,000',
    '1.2.3',
    '0x10',
    '1e3',
    'NaN',
    'Infinity',
    '-Infinity',
    '9007199254740992',
    '9007199254740993',
    '9007199254740991.1',
    '0.10000000000000001',
    '1.234567890123456789',
    '0.00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001',
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ] satisfies ChatbotCell[])(
    'rejects invalid or precision-losing value %s',
    (raw) => {
      expect(parseChartNumber(raw)).toBeUndefined()
    },
  )

  it('keeps each server row, duplicate categories, null gaps and zero without aggregating', () => {
    const model = buildAssistantChart(table())!
    expect(model.category.key).toBe('agencyName')
    expect(model.metrics.map((item) => item.column.key)).toEqual([
      'debt',
      'stock',
    ])
    expect(model.metrics[0]?.points).toEqual([
      { category: 'Minh Phát', value: 1500000.25, raw: '1500000.25' },
      { category: 'An Bình', value: null, raw: null },
      { category: 'Minh Phát', value: 0, raw: '0' },
    ])
  })

  it('prefers dates without reordering them or translating business labels', () => {
    const data = table({
      columns: [
        { key: 'businessDate', type: 'date' },
        { key: 'agencyName', type: 'text' },
        { key: 'stock', type: 'quantity' },
      ],
      rows: [
        { businessDate: '2026-11-20', agencyName: 'Tên Việt Nam', stock: 0 },
        {
          businessDate: '2026-11-01',
          agencyName: 'Tên Việt Nam',
          stock: '2.5',
        },
      ],
    })
    expect(
      buildAssistantChart(data)?.metrics[0]?.points.map(
        (point) => point.category,
      ),
    ).toEqual(['20/11/2026', '01/11/2026'])
  })

  it('excludes an entire unsafe metric, not only its offending row', () => {
    const data = table({
      rows: [{ agencyName: 'A', debt: '9007199254740993', stock: '0' }],
    })
    expect(
      buildAssistantChart(data)?.metrics.map((item) => item.column.key),
    ).toEqual(['stock'])
    expect(
      buildAssistantChart(
        table({ rows: [{ agencyName: 'A', debt: '1x', stock: '' }] }),
      ),
    ).toBeNull()
  })

  it('charts only returned scope, at most 50 rows, never inventing totals', () => {
    const data = table({
      rows: Array.from({ length: 50 }, (_, index) => ({
        agencyName: `Đại lý ${index}`,
        debt: String(index),
      })),
      totalRows: 500,
    })
    expect(buildAssistantChart(data)?.metrics[0]?.points).toHaveLength(50)
    expect(
      buildAssistantChart({ ...data, rows: [...data.rows, data.rows[0]!] }),
    ).toBeNull()
  })
})

describe('local assistant result renderers', () => {
  it('supports event-only controlled state across external panel remounts', () => {
    const data = table()
    const change = vi.fn()
    let state: AssistantResultState = {
      view: 'table',
      metricKey: '',
      chartStyle: 'bar',
    }
    const card = () => (
      <MemoryRouter>
        <AssistantResultCard
          table={data}
          hasPermission={() => false}
          state={state}
          onStateChange={change}
        />
      </MemoryRouter>
    )
    const first = render(card())
    expect(change).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Biểu đồ' }))
    expect(change).toHaveBeenLastCalledWith({ ...state, view: 'chart' })
    expect(screen.getByRole('table')).toBeTruthy()
    state = { ...state, view: 'chart' }
    first.rerender(card())
    fireEvent.change(
      first.container.querySelector('[data-slot="select-native-bridge"]')!,
      { target: { value: 'stock' } },
    )
    expect(change).toHaveBeenLastCalledWith({ ...state, metricKey: 'stock' })
    state = { ...state, metricKey: 'stock' }
    first.rerender(card())
    fireEvent.click(screen.getByRole('radio', { name: 'Dạng đường' }))
    expect(change).toHaveBeenLastCalledWith({ ...state, chartStyle: 'line' })
    state = { ...state, chartStyle: 'line' }
    first.unmount()
    const second = render(card())
    expect(screen.getByRole('img', { name: 'Tồn kho hiện tại' })).toBeTruthy()
    expect(second.container.querySelector('.recharts-line-curve')).toBeTruthy()
    expect(change).toHaveBeenCalledTimes(3)
  })

  it('falls back to the table for stale chart state without notifications', () => {
    const change = vi.fn()
    render(
      <AssistantResultCard
        table={table({ rows: [] })}
        hasPermission={() => false}
        state={{
          view: 'chart',
          metricKey: 'removedMetric',
          chartStyle: 'line',
        }}
        onStateChange={change}
      />,
    )
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.queryByRole('img')).toBeNull()
    expect(change).not.toHaveBeenCalled()
  })

  it('renders actual bars and lines, exact tooltip and unchanged scope footer', async () => {
    const { container } = renderCard()
    fireEvent.click(screen.getByRole('radio', { name: 'Biểu đồ' }))
    await waitFor(() =>
      expect(
        container.querySelector('.recharts-bar-rectangle path'),
      ).toBeTruthy(),
    )
    expect(
      container
        .querySelector('.recharts-bar-rectangle path')
        ?.getAttribute('fill'),
    ).toBe('var(--chart-1)')
    expect(screen.queryByRole('table')).toBeNull()
    const chart = container.querySelector('.recharts-wrapper')!
    fireEvent.mouseMove(chart, { clientX: 48, clientY: 50 })
    await waitFor(() =>
      expect(screen.getByText('Dư nợ hiện tại: 1.500.000,25 ₫')).toBeTruthy(),
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Dạng đường' }))
    expect(container.querySelector('.recharts-line-curve')).toBeTruthy()
    expect(
      container.querySelector('.recharts-line-curve')?.getAttribute('stroke'),
    ).toBe('var(--chart-1)')
    expect(container.querySelectorAll('.recharts-line-dot')).toHaveLength(2)
    expect(screen.getByText(/3\/30 dòng/)).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Bảng dữ liệu' }))
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.getByText('1.500.000,25 ₫')).toBeTruthy()
  })

  it('uses a portaled keyboard metric selector and never combines units', async () => {
    const user = userEvent.setup()
    const { container } = renderCard()
    const tableButton = screen.getByRole('radio', { name: 'Bảng dữ liệu' })
    act(() => tableButton.focus())
    await user.keyboard('{ArrowRight} ')
    const selector = screen.getByRole('combobox', { name: 'Chỉ số' })
    act(() => selector.focus())
    await user.keyboard('{ArrowDown}')
    const listbox = screen.getByRole('listbox')
    expect(container.contains(listbox)).toBe(false)
    await user.keyboard('{End}{Enter}')
    await waitFor(() =>
      expect(selector.textContent).toContain('Tồn kho hiện tại'),
    )
    expect(document.activeElement).toBe(selector)
    expect(screen.getByRole('img', { name: 'Tồn kho hiện tại' })).toBeTruthy()
    expect(container.querySelectorAll('.recharts-bar')).toHaveLength(1)
    expect(container.querySelectorAll('.recharts-bar-rectangle')).toHaveLength(
      2,
    )
    expect(container.querySelector('iframe, script, img')).toBeNull()
  })

  it.each([
    { rows: [] },
    { rows: [{ agencyName: 'A', debt: null, stock: null }] },
    { rows: [{ agencyName: 'A', debt: 'NaN', stock: 'Infinity' }] },
    {
      columns: [{ key: 'agencyName', type: 'text' as const }],
      rows: [{ agencyName: 'A' }],
    },
    {
      columns: [{ key: 'debt', type: 'money' as const }],
      rows: [{ debt: '123' }],
    },
  ])('omits chart controls for an empty or non-chartable result %j', (data) => {
    renderCard(table(data))
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'Biểu đồ' })).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
    if (data.rows.length === 0)
      expect(screen.getByText('Không có dữ liệu phù hợp.')).toBeTruthy()
  })

  it('keeps a validated large money string exact and table-only', () => {
    const data = table({
      columns: [
        { key: 'agencyName', type: 'text' },
        { key: 'debt', type: 'money' },
      ],
      rows: [{ agencyName: 'A', debt: '9007199254740993.25' }],
    })
    expect(
      parseChatbotReply({
        answer: 'Kết quả',
        tools: ['list_agencies'],
        tables: [data],
      }),
    ).not.toBeNull()
    renderCard(data)
    expect(screen.getByText('9.007.199.254.740.993,25 ₫')).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'Biểu đồ' })).toBeNull()
  })

  it('renders malicious business data as text, never HTML, URLs or executable widgets', () => {
    const malicious = '<img src=x onerror=alert(1)><script>alert(1)</script>'
    const { container } = renderCard(
      table({
        title: malicious,
        tool: 'unknown_tool',
        rows: [
          {
            agencyName: malicious,
            agencyCode: 'javascript:alert(1)',
            debt: '2',
            stock: 0,
          },
        ],
      }),
    )
    expect(screen.getAllByText(malicious)).toHaveLength(2)
    expect(screen.getByText('javascript:alert(1)')).toBeTruthy()
    expect(container.querySelector('img, script, iframe, a')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Biểu đồ' }))
    expect(screen.getByRole('img', { name: 'Dư nợ hiện tại' })).toBeTruthy()
    expect(container.querySelector('img, script, iframe, a')).toBeNull()
  })
})
