import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef, useState, type ChangeEvent } from 'react'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Select } from '../components/ui/Select'
import { Pagination } from '../components/ui/Pagination'
import { Modal } from '../components/ui/Modal'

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

const options = [
  { value: '', label: 'All' },
  { value: '9007199254740993', label: 'Exact server ID' },
  { value: 'a', label: 'Alpha' },
]

function Controlled({
  onChange,
}: {
  onChange: (e: ChangeEvent<HTMLSelectElement>) => void
}) {
  const [value, setValue] = useState('')
  return (
    <Select
      label="Status"
      name="status"
      value={value}
      options={options}
      onChange={(event) => {
        onChange(event)
        setValue(event.target.value)
      }}
    />
  )
}

describe('themed selection dropdown', () => {
  it('supports a foreground popup layer without passing it to native form fields', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <Select label="Metric" options={options} contentClassName="z-[80]" />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Metric' }))
    expect(screen.getByRole('listbox').className).toContain('z-[80]')
    expect(
      container.querySelector('select')?.hasAttribute('contentClassName'),
    ).toBe(false)
  })

  it('dispatches an actual native event with exact target/currentTarget values, including empty filters', async () => {
    const user = userEvent.setup()
    const values: string[] = []
    const change = vi.fn((event: ChangeEvent<HTMLSelectElement>) => {
      expect(event.target).toBeInstanceOf(HTMLSelectElement)
      expect(event.currentTarget).toBe(event.target)
      expect(event.nativeEvent).toBeInstanceOf(Event)
      values.push(event.currentTarget.value)
    })
    const { container } = render(<Controlled onChange={change} />)
    const trigger = screen.getByRole('combobox', { name: 'Status' })
    expect(trigger.tagName).toBe('BUTTON')
    await user.click(trigger)
    await user.click(screen.getByRole('option', { name: 'Exact server ID' }))
    expect(trigger.textContent).toContain('Exact server ID')
    await user.click(trigger)
    await user.click(screen.getByRole('option', { name: 'All' }))
    expect(values).toEqual(['9007199254740993', ''])
    expect(change).toHaveBeenCalledTimes(2)
    const native = container.querySelector<HTMLSelectElement>(
      '[data-slot="select-native-bridge"]',
    )!
    fireEvent.change(native, { target: { value: 'a' } })
    expect(trigger.textContent).toContain('Alpha')
    expect(values.at(-1)).toBe('a')
  })

  it('opens with the keyboard, navigates and selects, then restores trigger focus', async () => {
    const user = userEvent.setup()
    const change = vi.fn()
    render(<Controlled onChange={change} />)
    const trigger = screen.getByRole('combobox', { name: 'Status' })
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('listbox')).toBeTruthy()
    await user.keyboard('{End}{Enter}')
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
    expect(trigger.textContent).toContain('Alpha')
    expect(document.activeElement).toBe(trigger)
    expect(change).toHaveBeenCalledTimes(1)
    await user.keyboard('{Enter}{Escape}')
    expect(change).toHaveBeenCalledTimes(1)
  })

  it('keeps repeated labels, identical selected values and separate field IDs independent', async () => {
    const user = userEvent.setup()
    const first = vi.fn()
    const second = vi.fn()
    render(
      <>
        <Select label="Type" value="a" options={options} onChange={first} />
        <Select label="Type" value="a" options={options} onChange={second} />
      </>,
    )
    const triggers = screen.getAllByRole('combobox', { name: 'Type' })
    expect(triggers[0]!.id).not.toBe(triggers[1]!.id)
    await user.click(triggers[1]!)
    await user.click(screen.getByRole('option', { name: 'All' }))
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('preserves disabled/loading options and themed separators without enabling them', async () => {
    const user = userEvent.setup()
    const change = vi.fn()
    const { rerender } = render(
      <Select
        aria-label="Catalogue"
        disabled
        options={[{ value: '', label: 'Loading' }]}
        onChange={change}
      />,
    )
    const trigger = screen.getByRole('combobox', { name: 'Catalogue' })
    expect(trigger.hasAttribute('disabled')).toBe(true)
    await user.click(trigger)
    expect(screen.queryByRole('listbox')).toBeNull()
    rerender(
      <Select
        aria-label="Catalogue"
        options={[
          { value: 'a', label: 'Alpha' },
          {
            value: 'b',
            label: 'Unavailable',
            disabled: true,
            separatorBefore: true,
          },
        ]}
        onChange={change}
      />,
    )
    await user.click(trigger)
    expect(
      screen
        .getByRole('option', { name: 'Unavailable' })
        .getAttribute('aria-disabled'),
    ).toBe('true')
    expect(
      screen
        .getByRole('listbox')
        .querySelector('[data-slot="select-separator"]'),
    ).toBeTruthy()
    await user.keyboard('{End}{Enter}')
    expect(change).not.toHaveBeenCalled()
  })

  it('retains required native validation, form values, forwarded refs and error descriptions', async () => {
    const user = userEvent.setup()
    const ref = createRef<HTMLSelectElement>()
    const { container } = render(
      <form>
        <Select
          ref={ref}
          label="Unit"
          name="unit"
          required
          placeholder="Choose"
          options={[{ value: '7', label: 'Box' }]}
          error="Required field"
        />
      </form>,
    )
    const trigger = screen.getByRole('combobox', { name: 'Unit' })
    expect(trigger.getAttribute('aria-required')).toBe('true')
    expect(trigger.getAttribute('aria-invalid')).toBe('true')
    expect(
      document.getElementById(trigger.getAttribute('aria-describedby')!)
        ?.textContent,
    ).toBe('Required field')
    expect(ref.current).toBeInstanceOf(HTMLSelectElement)
    expect(ref.current!.checkValidity()).toBe(false)
    expect(document.activeElement).toBe(trigger)
    await user.click(trigger)
    await user.click(screen.getByRole('option', { name: 'Box' }))
    expect(ref.current!.checkValidity()).toBe(true)
    expect(new FormData(container.querySelector('form')!).get('unit')).toBe('7')
  })

  it('portals the scrollable viewport-constrained menu outside clipped modal content', async () => {
    const user = userEvent.setup()
    render(
      <Modal isOpen onClose={vi.fn()} title="Editor">
        <div style={{ overflow: 'hidden', height: 40 }}>
          <Select label="Kind" options={options} />
        </div>
      </Modal>,
    )
    await user.click(screen.getByRole('combobox', { name: 'Kind' }))
    const menu = screen.getByRole('listbox')
    expect(menu.closest('[role="dialog"]')).toBeNull()
    expect(menu.className).toContain('--radix-select-content-available-height')
    expect(menu.className).toContain('max-w-[calc(100vw-1rem)]')
    expect(menu.className).toContain('bg-popover')
    expect(menu.querySelector('[data-radix-select-viewport]')).toBeTruthy()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Editor' })).toBeTruthy()
  })

  it('changes row count numerically and preserves cursor callbacks and loading guards', async () => {
    const user = userEvent.setup()
    const onLimitChange = vi.fn()
    const onNext = vi.fn()
    const onPrevious = vi.fn()
    const props = {
      limit: 20,
      onLimitChange,
      onNext,
      onPrevious,
      hasNext: true,
      hasPrevious: true,
    }
    const { rerender } = render(<Pagination {...props} />)
    await user.click(
      screen.getByRole('combobox', { name: 'Số dòng mỗi trang' }),
    )
    await user.click(screen.getByRole('option', { name: '50' }))
    expect(onLimitChange).toHaveBeenCalledWith(50)
    await user.click(screen.getByRole('button', { name: /Trang sau/ }))
    await user.click(screen.getByRole('button', { name: /Trang trước/ }))
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(onPrevious).toHaveBeenCalledTimes(1)
    rerender(<Pagination {...props} isLoading />)
    expect(screen.getByRole('combobox').hasAttribute('disabled')).toBe(true)
    expect(
      screen
        .getByRole('button', { name: /Trang sau/ })
        .hasAttribute('disabled'),
    ).toBe(true)
    expect(
      screen
        .getByRole('button', { name: /Trang trước/ })
        .hasAttribute('disabled'),
    ).toBe(true)
  })

  it('keeps form reset silent and restores the uncontrolled default selection', async () => {
    const user = userEvent.setup()
    const change = vi.fn()
    const formChange = vi.fn()
    render(
      <form onChange={formChange}>
        <Select
          label="Resettable"
          defaultValue="a"
          name="kind"
          options={options}
          onChange={change}
        />
        <button type="reset">Reset</button>
      </form>,
    )
    const trigger = screen.getByRole('combobox', { name: 'Resettable' })
    await user.click(trigger)
    await user.click(screen.getByRole('option', { name: 'Exact server ID' }))
    expect(change).toHaveBeenCalledTimes(1)
    expect(formChange).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    await waitFor(() => expect(trigger.textContent).toContain('Alpha'))
    expect(change).toHaveBeenCalledTimes(1)
    expect(formChange).toHaveBeenCalledTimes(1)
  })
})
