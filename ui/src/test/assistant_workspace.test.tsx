import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cloneElement, type ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AssistantPanel,
  type AssistantPanelProps,
} from '../features/chatbot/AssistantPanel'
import {
  resetAssistantAppearanceForTests,
  setAssistantAppearance,
} from '../features/chatbot/appearance'
import type { ChatbotTable } from '../features/chatbot/contract'
import type { ChatItem } from '../features/chatbot/useAssistantChat'

vi.mock('recharts', async (importOriginal) => {
  const original = await importOriginal<typeof import('recharts')>()
  return {
    ...original,
    ResponsiveContainer: ({ children }: { children: ReactElement }) =>
      cloneElement(
        children as ReactElement<{ width: number; height: number }>,
        { width: 400, height: 240 },
      ),
  }
})

const data: ChatbotTable = {
  title: 'Kết quả A',
  tool: 'list_agencies',
  columns: [
    { key: 'agencyName', type: 'text' },
    { key: 'debt', type: 'money' },
    { key: 'stock', type: 'quantity' },
  ],
  rows: [
    { agencyName: 'Đại lý A', debt: '1500000.25', stock: '3.5' },
    { agencyName: 'Đại lý B', debt: '0', stock: '0' },
  ],
  totalRows: 20,
  truncated: true,
  asOf: '2026-11-15T02:00:00Z',
}
const items: ChatItem[] = [
  {
    id: 2,
    kind: 'reply',
    reply: {
      answer: 'Kết quả trả lời',
      tools: ['list_agencies'],
      tables: [data, { ...data, title: 'Kết quả B' }],
    },
  },
]

beforeEach(() => {
  localStorage.clear()
  resetAssistantAppearanceForTests()
})

function panel(initial: Partial<AssistantPanelProps> = {}) {
  const props: AssistantPanelProps = {
    id: 'assistant-test',
    items,
    pending: false,
    firstName: 'An',
    hasPermission: () => false,
    onSend: vi.fn(),
    onReset: vi.fn(),
    onHide: vi.fn(),
    onClose: vi.fn(),
    onToggleExpanded: vi.fn(),
    ...initial,
  }
  const content = () => (
    <MemoryRouter>
      <AssistantPanel {...props} />
    </MemoryRouter>
  )
  const result = render(content())
  return {
    ...result,
    props,
    update: (next: Partial<AssistantPanelProps>) => {
      Object.assign(props, next)
      result.rerender(content())
    },
  }
}

describe('assistant result workspace', () => {
  it('retains independent chart/metric/style choices by reply and table across compact and expanded mounts', () => {
    const { container, update } = panel()
    let first = within(screen.getByRole('figure', { name: 'Kết quả A' }))
    fireEvent.click(first.getByRole('radio', { name: 'Biểu đồ' }))
    fireEvent.change(
      container.querySelector('[data-slot="select-native-bridge"]')!,
      { target: { value: 'stock' } },
    )
    fireEvent.click(first.getByRole('radio', { name: 'Dạng đường' }))
    update({ expanded: true })
    first = within(screen.getByRole('figure', { name: 'Kết quả A' }))
    expect(first.getByRole('img', { name: 'Tồn kho hiện tại' })).toBeTruthy()
    expect(
      first
        .getByRole('radio', { name: 'Dạng đường' })
        .getAttribute('aria-checked'),
    ).toBe('true')
    expect(container.querySelector('.recharts-line-curve')).toBeTruthy()
    expect(
      within(screen.getByRole('figure', { name: 'Kết quả B' })).getByRole(
        'table',
      ),
    ).toBeTruthy()
    expect(container.querySelector('.assistant-transcript figure')).toBeNull()
    expect(
      container.querySelectorAll('[data-assistant-result-workspace] figure'),
    ).toHaveLength(2)
    update({ expanded: false })
    expect(
      within(screen.getByRole('figure', { name: 'Kết quả A' })).getByRole(
        'img',
        { name: 'Tồn kho hiện tại' },
      ),
    ).toBeTruthy()
    expect(
      container.querySelector('[data-assistant-result-workspace]'),
    ).toBeNull()
    // A different reply with the same table index starts in table view.
    update({ items: [...items, { ...items[0]!, id: 4 }] })
    expect(
      screen
        .getAllByRole('figure', { name: 'Kết quả A' })[1]
        ?.querySelector('table'),
    ).toBeTruthy()
  })

  it('resets draft, mobile workspace view and chart choices when starting a new conversation', async () => {
    const user = userEvent.setup()
    const { props, update, container } = panel({ expanded: true })
    fireEvent.click(
      within(screen.getByRole('figure', { name: 'Kết quả A' })).getByRole(
        'radio',
        { name: 'Biểu đồ' },
      ),
    )
    fireEvent.change(screen.getByLabelText('Câu hỏi cho trợ lý'), {
      target: { value: 'Unsent draft' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Dữ liệu/ }))
    await user.click(screen.getByRole('button', { name: 'Tùy chọn trợ lý' }))
    await user.click(
      screen.getByRole('menuitem', { name: /Cuộc trò chuyện mới/ }),
    )
    expect(props.onReset).toHaveBeenCalledOnce()
    expect(
      (screen.getByLabelText('Câu hỏi cho trợ lý') as HTMLTextAreaElement)
        .value,
    ).toBe('')
    expect(container.querySelector('[data-view="conversation"]')).toBeTruthy()
    update({ items: [] })
    expect(screen.getByText('Chào An!')).toBeTruthy()
    expect(screen.getByText('Chưa có dữ liệu')).toBeTruthy()
    update({ items })
    expect(screen.getAllByRole('table')).toHaveLength(2)
  })

  it('rechecks source permissions when results move between layouts', () => {
    const { update } = panel({
      hasPermission: (code) => code === 'agency.read',
    })
    expect(
      screen.getAllByRole('link', { name: /Mở dữ liệu nguồn/ }),
    ).toHaveLength(2)
    update({ expanded: true, hasPermission: () => false })
    expect(screen.queryByRole('link')).toBeNull()
    update({ expanded: false })
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('keeps answers, questions, errors and table values inert React text in both layouts', () => {
    const attack = '<iframe src="javascript:alert(1)"><script>alert(1)</script>'
    const unsafe: ChatItem[] = [
      { id: 1, kind: 'user', text: attack },
      { id: 2, kind: 'error', message: attack, unavailable: false },
      {
        id: 3,
        kind: 'reply',
        reply: {
          answer: attack,
          tools: [],
          tables: [
            {
              ...data,
              title: attack,
              rows: [{ agencyName: attack, debt: '1', stock: '2' }],
            },
          ],
        },
      },
    ]
    const { container, update } = panel({ items: unsafe })
    expect(screen.getAllByText(attack)).toHaveLength(5)
    expect(container.querySelector('iframe, script, img')).toBeNull()
    update({ expanded: true })
    expect(screen.getAllByText(attack)).toHaveLength(5)
    expect(container.querySelector('iframe, script, img')).toBeNull()
  })
})

describe('assistant composer and appearance integration', () => {
  it('submits Enter but not Shift+Enter/IME/blank/pending and keeps the length limit', () => {
    const { props, update } = panel({ items: [] })
    const input = screen.getByLabelText('Câu hỏi cho trợ lý')
    expect(input.getAttribute('maxlength')).toBe('2000')
    expect(document.activeElement).toBe(input)
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.change(input, { target: { value: 'Tồn kho?' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(props.onSend).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(props.onSend).toHaveBeenCalledExactlyOnceWith('Tồn kho?')
    expect((input as HTMLTextAreaElement).value).toBe('')
    update({ pending: true })
    fireEvent.change(input, { target: { value: 'Second' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(props.onSend).toHaveBeenCalledOnce()
    expect(
      (screen.getByRole('button', { name: 'Gửi câu hỏi' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    expect(screen.getByLabelText('Trợ lý đang trả lời')).toBeTruthy()
  })

  it('updates all panel mascots and effects via a portaled picker and Escape closes only the picker first', async () => {
    const user = userEvent.setup()
    setAssistantAppearance({ mascot: 'fox', effects: false })
    const { props, container } = panel({ items: [] })
    expect(container.querySelectorAll('[data-variant="fox"]')).toHaveLength(2)
    expect(screen.getByRole('dialog').getAttribute('data-effects')).toBe(
      'false',
    )
    await user.click(screen.getByRole('button', { name: 'Linh vật' }))
    expect(container.contains(screen.getByRole('radiogroup'))).toBe(false)
    await user.click(screen.getByRole('radio', { name: 'Cú' }))
    expect(container.querySelectorAll('[data-variant="owl"]')).toHaveLength(2)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(props.onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(props.onClose).toHaveBeenCalledOnce()
  })
})
