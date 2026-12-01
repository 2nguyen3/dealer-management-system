import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  MultiSelect,
  type MultiSelectProps,
} from '../components/ui/MultiSelect'
import {
  EntityMultiSelect,
  type EntityMultiSelectProps,
} from '../components/ui/EntityMultiSelect'
import { Modal } from '../components/ui/Modal'
import * as api from '../lib/api'

const options = [
  { value: 'a', label: 'An Phát' },
  { value: 'b', label: 'Minh Châu' },
  { value: 'c', label: 'Disabled', disabled: true },
]
const agencies = [
  { id: '70', code: 'DL-70', name: 'An Phát' },
  { id: '71', code: 'DL-71', name: 'Minh Châu' },
]
const page = (items: unknown[], nextCursor: string | null = null) => ({
  data: { items, pagination: { limit: 20, nextCursor, hasMore: !!nextCursor } },
  status: 200,
  etag: null,
})

function Harness({
  values: initial = [],
  onChange = () => {},
  ...props
}: Partial<MultiSelectProps>) {
  const [values, setValues] = useState<readonly string[]>(initial)
  return (
    <MultiSelect
      id="filter"
      label="Đại lý"
      options={options}
      {...props}
      values={values}
      onChange={(next) => {
        setValues(next)
        onChange(next)
      }}
    />
  )
}

function EntityHarness({
  values: initial = [],
  onChange = () => {},
  ...props
}: Partial<EntityMultiSelectProps>) {
  const [values, setValues] = useState<readonly string[]>(initial)
  return (
    <EntityMultiSelect
      id="entities"
      label="Đại lý"
      resource="agencies"
      {...props}
      values={values}
      onChange={(next) => {
        setValues(next)
        onChange(next)
      }}
    />
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('MultiSelect filter', () => {
  it('toggles several checkboxes immediately, stays open, and shows only a count without chips', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { container } = render(<Harness onChange={onChange} />)
    const trigger = screen.getByRole('button', { name: 'Đại lý Tất cả' })
    await user.click(trigger)
    const menu = screen.getByRole('dialog', { name: 'Đại lý' })
    expect(container.contains(menu)).toBe(false)
    expect(
      screen
        .getByRole('checkbox', { name: 'Tất cả' })
        .getAttribute('aria-checked'),
    ).toBe('true')
    await user.click(screen.getByRole('checkbox', { name: 'An Phát' }))
    expect(trigger.textContent).toBe('An Phát')
    await user.click(screen.getByRole('checkbox', { name: 'Minh Châu' }))
    expect(onChange).toHaveBeenLastCalledWith(['a', 'b'])
    expect(trigger.textContent).toBe('2 đã chọn')
    expect(screen.getByRole('dialog')).toBe(menu)
    expect(
      container.querySelectorAll('[data-slot*="badge"], [class*="chip"]'),
    ).toHaveLength(0)
    expect(
      screen.queryByRole('button', { name: /Áp dụng|Hủy|Bỏ chọn/ }),
    ).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: 'An Phát' }))
    expect(onChange).toHaveBeenLastCalledWith(['b'])
    expect(trigger.textContent).toBe('Minh Châu')
  })

  it('All empties the filter rather than selecting the full catalog', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness values={['a', 'b']} onChange={onChange} />)
    await user.click(screen.getByRole('button'))
    await user.click(screen.getByRole('checkbox', { name: 'Tất cả' }))
    expect(onChange).toHaveBeenLastCalledWith([])
    expect(screen.getByRole('button', { name: 'Đại lý Tất cả' })).toBeTruthy()
    expect(
      screen
        .getByRole('checkbox', { name: 'An Phát' })
        .getAttribute('aria-checked'),
    ).toBe('false')
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('reflects parent clear without local apply/cancel state and retains off-page IDs', async () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <MultiSelect
        id="f"
        label="Filter"
        values={['off-page', 'a', 'a']}
        onChange={onChange}
        options={options}
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button'))
    await user.click(screen.getByRole('checkbox', { name: 'Minh Châu' }))
    expect(onChange).toHaveBeenLastCalledWith(['off-page', 'a', 'b'])
    rerender(
      <MultiSelect
        id="f"
        label="Filter"
        values={[]}
        onChange={onChange}
        options={options}
      />,
    )
    expect(screen.getByRole('button', { name: 'Filter Tất cả' })).toBeTruthy()
    expect(
      screen
        .getByRole('checkbox', { name: 'Tất cả' })
        .getAttribute('aria-checked'),
    ).toBe('true')
  })

  it('supports search, roving arrows, Space/Enter toggles and restores focus on Escape', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole('button')
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(
      screen.getByRole('searchbox', { name: 'Tìm kiếm' }),
    )
    await user.keyboard('{ArrowDown}{ArrowDown} ')
    expect(document.activeElement).toBe(
      screen.getByRole('checkbox', { name: 'An Phát' }),
    )
    expect(
      screen
        .getByRole('checkbox', { name: 'An Phát' })
        .getAttribute('aria-checked'),
    ).toBe('true')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(
      screen
        .getByRole('checkbox', { name: 'Minh Châu' })
        .getAttribute('aria-checked'),
    ).toBe('true')
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(
      screen.getByRole('checkbox', { name: 'Tất cả' }),
    )
    await user.keyboard('{End}')
    expect(document.activeElement).toBe(
      screen.getByRole('checkbox', { name: 'Minh Châu' }),
    )
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    await user.keyboard(' ')
    const search = screen.getByRole('searchbox')
    await user.type(search, 'Minh')
    expect(screen.queryByRole('checkbox', { name: 'An Phát' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Minh Châu' })).toBeTruthy()
  })

  it('does not close a containing modal on Escape and portals outside its clipped body', async () => {
    const close = vi.fn()
    const user = userEvent.setup()
    render(
      <Modal isOpen title="Parent" onClose={close}>
        <Harness />
      </Modal>,
    )
    const parent = screen.getByRole('dialog', { name: 'Parent' })
    const trigger = within(parent).getByRole('button', {
      name: 'Đại lý Tất cả',
    })
    await user.click(trigger)
    expect(
      parent.contains(screen.getByRole('dialog', { name: 'Đại lý' })),
    ).toBe(false)
    await user.keyboard('{Escape}')
    expect(close).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Parent' })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Đại lý' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('labels errors, prevents disabled selection and never submits enclosing forms', async () => {
    const user = userEvent.setup()
    const submit = vi.fn((event) => event.preventDefault())
    const onChange = vi.fn()
    const { rerender } = render(
      <form onSubmit={submit}>
        <Harness disabled error="Invalid filter" onChange={onChange} />
      </form>,
    )
    const trigger = screen.getByRole('button') as HTMLButtonElement
    expect(trigger.disabled).toBe(true)
    expect(trigger.getAttribute('aria-invalid')).toBe('true')
    expect(
      document.getElementById(trigger.getAttribute('aria-describedby')!)
        ?.textContent,
    ).toBe('Invalid filter')
    await user.click(trigger)
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(
      <form onSubmit={submit}>
        <Harness onChange={onChange} />
      </form>,
    )
    await user.click(screen.getByRole('button'))
    await user.click(screen.getByRole('checkbox', { name: 'Disabled' }))
    expect(onChange).not.toHaveBeenCalled()
    await user.type(screen.getByRole('searchbox'), '{Enter}')
    await user.click(screen.getByRole('checkbox', { name: 'An Phát' }))
    expect(submit).not.toHaveBeenCalled()
    for (const button of screen.getAllByRole('checkbox'))
      expect(button.getAttribute('type')).toBe('button')
  })

  it('deduplicates IDs/options, supports a custom All label and treats null runtime values as empty', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(
      <Harness
        values={['a', 'a']}
        options={[...options, options[0]!]}
        onChange={onChange}
        placeholder="All agencies"
      />,
    )
    expect(screen.getByRole('button').textContent).toBe('An Phát')
    await user.click(screen.getByRole('button'))
    expect(screen.getAllByRole('checkbox', { name: 'An Phát' })).toHaveLength(1)
    await user.click(screen.getByRole('checkbox', { name: 'An Phát' }))
    expect(onChange).toHaveBeenLastCalledWith([])
    expect(
      screen.getByRole('button', { name: 'Đại lý All agencies' }),
    ).toBeTruthy()
    rerender(
      <MultiSelect
        id="null"
        label="Null"
        values={null as unknown as string[]}
        onChange={onChange}
        options={options}
      />,
    )
    expect(screen.getByRole('button', { name: 'Null Tất cả' })).toBeTruthy()
  })
})

describe('EntityMultiSelect filter', () => {
  it('loads one page on demand, deduplicates stable IDs, and only pages after explicit request', async () => {
    const spy = vi
      .spyOn(api, 'apiFetch')
      .mockResolvedValueOnce(
        page([agencies[0], agencies[0], { code: 'invalid' }], 'cursor/+20'),
      )
      .mockResolvedValueOnce(page([agencies[0], agencies[1]], 'cursor/+20'))
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(
      <EntityHarness
        values={['off-page', 'also-off-page']}
        onChange={onChange}
      />,
    )
    expect(spy).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button'))
    await screen.findByRole('checkbox', { name: 'DL-70 — An Phát' })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0]?.[0]).toBe('/agencies?limit=20')
    expect(screen.getAllByRole('checkbox', { name: /DL-70/ })).toHaveLength(1)
    await user.click(screen.getByRole('checkbox', { name: /DL-70/ }))
    expect(onChange).toHaveBeenLastCalledWith([
      'off-page',
      'also-off-page',
      '70',
    ])
    expect(screen.getByRole('dialog')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Trang tiếp' }))
    await screen.findByRole('checkbox', { name: /DL-71/ })
    expect(
      new URL(`https://local${spy.mock.calls[1]?.[0]}`).searchParams.get(
        'cursor',
      ),
    ).toBe('cursor/+20')
    expect(screen.getAllByRole('checkbox', { name: /DL-70/ })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Trang tiếp' })).toBeNull()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('resolves only one selected label with the actual resource parser and encoded ID', async () => {
    const spy = vi.spyOn(api, 'apiFetch').mockResolvedValue({
      data: { id: 'ward/1', name: 'Phường An Phú', kind: 'WARD', code: 'A' },
      status: 200,
      etag: null,
    })
    render(<EntityHarness resource="wards" values={['ward/1', 'ward/1']} />)
    await screen.findByRole('button', { name: 'Đại lý Phường An Phú' })
    expect(spy.mock.calls[0]?.[0]).toBe('/wards/ward%2F1')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('uses fetched business labels without an extra detail request after a checkbox selection', async () => {
    const spy = vi.spyOn(api, 'apiFetch').mockResolvedValue(page(agencies))
    const user = userEvent.setup()
    render(<EntityHarness />)
    await user.click(screen.getByRole('button'))
    await user.click(await screen.findByRole('checkbox', { name: /DL-70/ }))
    expect(
      screen.getByRole('button', { name: 'Đại lý DL-70 — An Phát' }),
    ).toBeTruthy()
    await user.click(screen.getByRole('checkbox', { name: /DL-71/ }))
    expect(
      screen.getByRole('button', { name: 'Đại lý 2 đã chọn' }),
    ).toBeTruthy()
    await user.click(screen.getByRole('checkbox', { name: /DL-70/ }))
    expect(
      screen.getByRole('button', { name: 'Đại lý DL-71 — Minh Châu' }),
    ).toBeTruthy()
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('aborts obsolete selected-ID lookups and ignores their stale labels', async () => {
    let resolveOld!: (value: api.ApiResponse<unknown>) => void
    const spy = vi
      .spyOn(api, 'apiFetch')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOld = resolve
          }),
      )
      .mockResolvedValue({ data: agencies[1], status: 200, etag: null })
    const { rerender } = render(
      <EntityMultiSelect
        id="lookup"
        label="Entity"
        resource="agencies"
        values={['70']}
        onChange={() => {}}
      />,
    )
    const signal = spy.mock.calls[0]?.[1]?.signal
    rerender(
      <EntityMultiSelect
        id="lookup"
        label="Entity"
        resource="agencies"
        values={['71']}
        onChange={() => {}}
      />,
    )
    expect(signal?.aborted).toBe(true)
    await screen.findByRole('button', { name: 'Entity DL-71 — Minh Châu' })
    await act(async () => {
      resolveOld({ data: agencies[0], status: 200, etag: null })
      await Promise.resolve()
    })
    expect(
      screen.getByRole('button', { name: 'Entity DL-71 — Minh Châu' }),
    ).toBeTruthy()
    expect(spy).toHaveBeenCalledTimes(2)
    rerender(
      <EntityMultiSelect
        id="lookup"
        label="Entity"
        resource="agencies"
        values={['70', '71']}
        onChange={() => {}}
      />,
    )
    expect(
      screen.getByRole('button', { name: 'Entity 2 đã chọn' }),
    ).toBeTruthy()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('does not fetch while disabled, including a sole preselected ID', async () => {
    const spy = vi.spyOn(api, 'apiFetch')
    const user = userEvent.setup()
    render(<EntityHarness disabled values={['70']} />)
    await user.click(screen.getByRole('button'))
    expect(spy).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('debounces at 350ms, aborts previous queries, and ignores late responses', async () => {
    vi.useFakeTimers()
    let resolveOld!: (value: ReturnType<typeof page>) => void
    const spy = vi
      .spyOn(api, 'apiFetch')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOld = resolve
          }),
      )
      .mockResolvedValue(page([agencies[1]]))
    render(<EntityHarness />)
    fireEvent.click(screen.getByRole('button'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(349)
    })
    expect(spy).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    const signal = spy.mock.calls[0]?.[1]?.signal
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: ' Minh ' },
    })
    expect(signal?.aborted).toBe(true)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    expect(spy.mock.calls[1]?.[0]).toBe('/agencies?limit=20&q=Minh')
    await act(async () => {
      resolveOld(page([agencies[0]], 'stale-cursor'))
      await Promise.resolve()
    })
    expect(screen.queryByRole('checkbox', { name: /DL-70/ })).toBeNull()
    expect(screen.getByRole('checkbox', { name: /DL-71/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Trang tiếp' })).toBeNull()
  })

  it('resets pagination for a new search and rejects a late load-more page', async () => {
    vi.useFakeTimers()
    let resolvePage!: (value: ReturnType<typeof page>) => void
    const spy = vi
      .spyOn(api, 'apiFetch')
      .mockResolvedValueOnce(page([agencies[0]], 'next-page'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePage = resolve
          }),
      )
      .mockResolvedValueOnce(
        page([{ id: '72', code: 'DL-72', name: 'New result' }]),
      )
    render(<EntityHarness values={['off-page', '70']} />)
    fireEvent.click(screen.getByRole('button'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Trang tiếp' }))
    const signal = spy.mock.calls[1]?.[1]?.signal
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'New' },
    })
    expect(signal?.aborted).toBe(true)
    expect(screen.queryByRole('checkbox', { name: /DL-70/ })).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    expect(spy.mock.calls[2]?.[0]).toBe('/agencies?limit=20&q=New')
    await act(async () => {
      resolvePage(page([agencies[1]], 'unwanted'))
      await Promise.resolve()
    })
    expect(screen.getByRole('checkbox', { name: /DL-72/ })).toBeTruthy()
    expect(screen.queryByRole('checkbox', { name: /DL-71/ })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Đại lý 2 đã chọn' }),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Trang tiếp' })).toBeNull()
  })

  it('aborts a pending page on query change, close, disable and unmount', async () => {
    vi.useFakeTimers()
    const spy = vi
      .spyOn(api, 'apiFetch')
      .mockImplementation(() => new Promise(() => {}))
    const { rerender, unmount } = render(<EntityHarness />)
    fireEvent.click(screen.getByRole('button'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    const first = spy.mock.calls[0]?.[1]?.signal
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
    expect(first?.aborted).toBe(true)
    fireEvent.click(screen.getByRole('button'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    const second = spy.mock.calls[1]?.[1]?.signal
    rerender(<EntityHarness disabled />)
    expect(second?.aborted).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(<EntityHarness />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    const third = spy.mock.calls[2]?.[1]?.signal
    unmount()
    expect(third?.aborted).toBe(true)
  })

  it.each([401, 403])(
    'stops all follow-up requests after a list auth error (%s)',
    async (status) => {
      const spy = vi
        .spyOn(api, 'apiFetch')
        .mockRejectedValue(new api.ApiError(status, 'DENIED', 'No access'))
      const user = userEvent.setup()
      render(<EntityHarness />)
      const trigger = screen.getByRole('button')
      await user.click(trigger)
      expect(await screen.findByRole('alert')).toBeTruthy()
      expect(screen.getByRole('alert').textContent).toBe('No access')
      await user.type(screen.getByRole('searchbox'), 'blocked')
      await user.keyboard('{Escape}')
      await user.click(trigger)
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(spy).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('button', { name: 'Trang tiếp' })).toBeNull()
    },
  )

  it('blocks list requests after lookup authorization failure and never resolves N selected IDs', async () => {
    const spy = vi
      .spyOn(api, 'apiFetch')
      .mockRejectedValue(new api.ApiError(403, 'DENIED', 'No access'))
    const { rerender } = render(<EntityHarness values={['70']} />)
    await screen.findByRole('button', { name: 'Đại lý #70' })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button'))
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(spy).toHaveBeenCalledTimes(1)
    rerender(
      <EntityMultiSelect
        id="x"
        label="Other"
        resource="products"
        values={['a', 'b', 'c']}
        onChange={() => {}}
      />,
    )
    expect(screen.getByRole('button', { name: 'Other 3 đã chọn' })).toBeTruthy()
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('shows empty/failure states, keeps an ID on lookup mismatch, and supports parent clear', async () => {
    const spy = vi
      .spyOn(api, 'apiFetch')
      .mockResolvedValueOnce({ data: agencies[1], status: 200, etag: null })
      .mockResolvedValueOnce(page([]))
      .mockRejectedValueOnce(new Error('network'))
    const { rerender } = render(
      <EntityMultiSelect
        id="x"
        label="Entity"
        resource="agencies"
        values={['70']}
        onChange={() => {}}
      />,
    )
    await screen.findByRole('button', { name: 'Entity #70' })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button'))
    await screen.findByText('Không có kết quả phù hợp.')
    await user.type(screen.getByRole('searchbox'), 'missing')
    await screen.findByText('Không tải được danh sách.')
    rerender(
      <EntityMultiSelect
        id="x"
        label="Entity"
        resource="agencies"
        values={[]}
        onChange={() => {}}
      />,
    )
    expect(screen.getByRole('button', { name: 'Entity Tất cả' })).toBeTruthy()
    expect(spy).toHaveBeenCalledTimes(3)
  })
})
