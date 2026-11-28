import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import bootHtml from '../../index.html?raw'
import { AccentColorPicker } from '@/components/theme/AccentColorPicker'
import { ModeToggle } from '@/components/theme/ModeToggle'
import { ThemeProvider } from '@/components/theme/ThemeProvider'
import {
  ACCENT_STORAGE_KEY,
  PALETTE_STORAGE_KEY,
  accentChartColor,
  accentForeground,
  contrastRatio,
  hexToHsv,
  hsvToHex,
  initializeAccent,
  normalizeHex,
  resetPaletteCache,
  setAccentColor,
  setPalette,
} from '@/components/theme/palette'

beforeEach(() => {
  localStorage.clear()
  resetPaletteCache()
  document.documentElement.removeAttribute('style')
  document.documentElement.removeAttribute('data-palette')
  document.documentElement.classList.remove('dark')
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('style')
  document.documentElement.classList.remove('dark')
})

describe('accent color validation and conversion', () => {
  it.each([
    ['#A2B3C4', '#a2b3c4'],
    ['#abc', '#aabbcc'],
    ['12ABef', '#12abef'],
    [' aBc ', '#aabbcc'],
    ['#000000', '#000000'],
    ['#ffffff', '#ffffff'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeHex(input)).toBe(expected)
  })

  it.each([
    '',
    '#',
    'red',
    '#1234',
    '#12345678',
    '#gg00ff',
    'url(x)',
    '##abcdef',
  ])('rejects %s', (input) => {
    expect(normalizeHex(input)).toBeNull()
  })

  it.each([
    '#000000',
    '#ffffff',
    '#808080',
    '#ff0000',
    '#ffff00',
    '#00ff00',
    '#00ffff',
    '#0000ff',
    '#ff00ff',
    '#12abef',
  ])('round trips RGB and HSV for %s', (hex) => {
    const { h, s, v } = hexToHsv(hex)
    expect(hsvToHex(h, s, v)).toBe(hex)
  })

  it.each([
    '#ffffff',
    '#000000',
    '#ff0000',
    '#00ff00',
    '#0000ff',
    '#ffff00',
    '#fefefa',
    '#123456',
    '#2458d3',
  ])('selects readable on-accent text for %s', (hex) => {
    const foreground = accentForeground(hex)
    expect(['#0f1114', '#ffffff']).toContain(foreground)
    expect(contrastRatio(hex, foreground)).toBeGreaterThanOrEqual(4.5)
  })

  it('uses neutral chart ink for red and low-contrast accents, and follows the mode', () => {
    expect(accentChartColor('#ff0000', false)).toBe('var(--ink-2)')
    expect(accentChartColor('#ff0000', true)).toBe('var(--ink-2)')
    expect(accentChartColor('#ffffee', false)).toBe('var(--ink-2)')
    expect(accentChartColor('#ffffee', true)).toBe('var(--ink-2)')
    expect(accentChartColor('#2458d3', false)).toBe('var(--brand)')
    expect(accentChartColor('#123456', false)).toBe('var(--brand)')
    expect(accentChartColor('#123456', true)).toBe('var(--ink-2)')
  })

  it('uses black only in the narrow band where neither near-black nor white reaches AA', () => {
    expect(contrastRatio('#777777', '#0f1114')).toBeLessThan(4.5)
    expect(contrastRatio('#777777', '#ffffff')).toBeLessThan(4.5)
    expect(accentForeground('#777777')).toBe('#000000')
    for (let channel = 0; channel <= 255; channel++) {
      const gray = `#${channel.toString(16).padStart(2, '0').repeat(3)}`
      expect(
        contrastRatio(gray, accentForeground(gray)),
      ).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('accent persistence and token isolation', () => {
  it('applies valid custom values immediately and ignores invalid values', () => {
    setAccentColor('#AbC')
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#aabbcc')
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe(
      '#aabbcc',
    )
    setAccentColor('#invalid')
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#aabbcc')
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe(
      '#aabbcc',
    )
  })

  it('restores custom color across remount/cache reset without changing old palette or theme', () => {
    localStorage.setItem(PALETTE_STORAGE_KEY, 'moc')
    localStorage.setItem('agentra-theme', 'dark')
    const first = render(<AccentColorPicker />)
    fireEvent.change(screen.getByLabelText('HEX'), {
      target: { value: '#9028ab' },
    })
    first.unmount()
    resetPaletteCache()
    render(<AccentColorPicker />)
    expect((screen.getByLabelText('HEX') as HTMLInputElement).value).toBe(
      '#9028ab',
    )
    expect(localStorage.getItem(PALETTE_STORAGE_KEY)).toBe('moc')
    expect(localStorage.getItem('agentra-theme')).toBe('dark')
  })

  it('preserves legacy saved palettes and lets legacy callers restore their fallback', () => {
    localStorage.setItem(PALETTE_STORAGE_KEY, 'moc')
    const stop = initializeAccent()
    const result = render(<AccentColorPicker />)
    expect(document.documentElement.dataset.palette).toBe('moc')
    expect((screen.getByLabelText('HEX') as HTMLInputElement).value).toBe(
      '#16654d',
    )
    act(() => setAccentColor('#123456'))
    act(() => setPalette('tim'))
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBeNull()
    expect(document.documentElement.dataset.palette).toBe('tim')
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe('')
    expect((screen.getByLabelText('HEX') as HTMLInputElement).value).toBe(
      '#6d43bd',
    )
    result.unmount()
    stop()
  })

  it('ignores an invalid saved accent and keeps its saved legacy fallback', () => {
    localStorage.setItem(PALETTE_STORAGE_KEY, 'tho')
    localStorage.setItem(ACCENT_STORAGE_KEY, 'url(unsafe)')
    const stop = initializeAccent()
    render(<AccentColorPicker />)
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe('')
    expect((screen.getByLabelText('HEX') as HTMLInputElement).value).toBe(
      '#85500d',
    )
    stop()
  })

  it('applies when storage is blocked and does not overwrite semantic signals or other chart series', () => {
    const root = document.documentElement
    const signals = {
      '--success': '#12844a',
      '--destructive': '#d32245',
      '--warning': '#8f5400',
      '--info': '#196ee6',
      '--chart-2': '#df7a27',
      '--chart-8': '#a27d61',
    }
    Object.entries(signals).forEach(([name, value]) =>
      root.style.setProperty(name, value),
    )
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    setAccentColor('#ff0000')
    expect(root.style.getPropertyValue('--brand')).toBe('#ff0000')
    expect(root.style.getPropertyValue('--chart-1')).toBe('var(--ink-2)')
    Object.entries(signals).forEach(([name, value]) =>
      expect(root.style.getPropertyValue(name)).toBe(value),
    )
  })

  it('recomputes chart contrast on theme changes without replacing custom color', async () => {
    setAccentColor('#123456')
    const stop = initializeAccent()
    document.documentElement.classList.add('dark')
    await waitFor(() =>
      expect(document.documentElement.style.getPropertyValue('--chart-1')).toBe(
        'var(--ink-2)',
      ),
    )
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe(
      '#123456',
    )
    document.documentElement.classList.remove('dark')
    await waitFor(() =>
      expect(document.documentElement.style.getPropertyValue('--chart-1')).toBe(
        'var(--brand)',
      ),
    )
    stop()
  })

  it('synchronizes changes from another browser tab', () => {
    const stop = initializeAccent()
    render(<AccentColorPicker />)
    localStorage.setItem(ACCENT_STORAGE_KEY, '#abcdef')
    act(() =>
      window.dispatchEvent(
        new StorageEvent('storage', { key: ACCENT_STORAGE_KEY }),
      ),
    )
    expect((screen.getByLabelText('HEX') as HTMLInputElement).value).toBe(
      '#abcdef',
    )
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe(
      '#abcdef',
    )
    stop()
  })

  it.each(['#ABC', '#9028ab', '#ffffff', '#ff0000', '#123456', '#777777'])(
    'restores %s before paint with the same variables as the provider',
    (hex) => {
      localStorage.setItem(ACCENT_STORAGE_KEY, hex)
      localStorage.setItem(PALETTE_STORAGE_KEY, 'moc')
      localStorage.setItem('agentra-theme', 'dark')
      const script = bootHtml.split('<script>')[1]!.split('</script>')[0]!
      new Function('localStorage', 'document', 'window', script)(
        localStorage,
        document,
        window,
      )
      const root = document.documentElement
      expect(root.dataset.palette).toBe('moc')
      expect(root.classList.contains('dark')).toBe(true)
      expect(root.style.getPropertyValue('--brand')).toBe(normalizeHex(hex))
      expect(root.style.getPropertyValue('--on-brand')).toBe(
        accentForeground(hex),
      )
      expect(root.style.getPropertyValue('--chart-1')).toBe(
        accentChartColor(hex, true),
      )
      expect(root.style.getPropertyValue('--boot-accent')).toBe(
        normalizeHex(hex),
      )
    },
  )
})

describe('inline HSV editor', () => {
  it('commits valid HEX immediately, flags incomplete/invalid text and preserves the applied preview', () => {
    render(<AccentColorPicker />)
    const input = screen.getByLabelText('HEX') as HTMLInputElement
    fireEvent.change(input, { target: { value: '#123abc' } })
    const preview = screen.getByLabelText('Xem trước')
    const color = preview.style.backgroundColor
    fireEvent.change(input, { target: { value: '#12zz' } })
    expect(input.value).toBe('#12zz')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#123abc')
    expect(preview.style.backgroundColor).toBe(color)
    fireEvent.change(input, { target: { value: 'fed' } })
    expect(input.getAttribute('aria-invalid')).toBe('false')
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#ffeedd')
    fireEvent.blur(input)
    expect(input.value).toBe('#ffeedd')
  })

  it('supports hue and numeric saturation/value editing, preserving hue through achromatic colors', () => {
    setAccentColor('#ff0000')
    render(<AccentColorPicker />)
    fireEvent.change(screen.getByLabelText('Sắc độ'), {
      target: { value: '120' },
    })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#00ff00')
    fireEvent.change(screen.getByLabelText('Độ bão hòa (%)'), {
      target: { value: '0' },
    })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#ffffff')
    fireEvent.change(screen.getByLabelText('Sắc độ'), {
      target: { value: '240' },
    })
    fireEvent.change(screen.getByLabelText('Độ bão hòa (%)'), {
      target: { value: '100' },
    })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#0000ff')
    fireEvent.change(screen.getByLabelText('Độ sáng (%)'), {
      target: { value: '50' },
    })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#000080')
  })

  it('supports both keyboard axes, shift for coarse changes and saturation bounds', () => {
    setAccentColor('#804040')
    render(<AccentColorPicker />)
    const panel = screen.getByRole('slider', { name: 'Độ bão hòa / Độ sáng' })
    fireEvent.keyDown(panel, { key: 'ArrowRight', shiftKey: true })
    expect(panel.getAttribute('aria-valuenow')).toBe('60')
    fireEvent.keyDown(panel, { key: 'ArrowLeft' })
    expect(panel.getAttribute('aria-valuenow')).toBe('59')
    fireEvent.keyDown(panel, { key: 'ArrowUp', shiftKey: true })
    expect(
      (screen.getByLabelText('Độ sáng (%)') as HTMLInputElement).value,
    ).toBe('60')
    fireEvent.keyDown(panel, { key: 'ArrowDown' })
    expect(
      (screen.getByLabelText('Độ sáng (%)') as HTMLInputElement).value,
    ).toBe('59')
    fireEvent.keyDown(panel, { key: 'Home' })
    fireEvent.keyDown(panel, { key: 'ArrowLeft' })
    expect(panel.getAttribute('aria-valuenow')).toBe('0')
    fireEvent.keyDown(panel, { key: 'End' })
    fireEvent.keyDown(panel, { key: 'ArrowRight' })
    expect(panel.getAttribute('aria-valuenow')).toBe('100')
  })

  it('drags the 2D panel with pointer capture, clamps outside coordinates and stops on release', () => {
    vi.stubGlobal('PointerEvent', MouseEvent)
    setAccentColor('#ff0000')
    render(<AccentColorPicker />)
    const panel = screen.getByRole('slider', { name: 'Độ bão hòa / Độ sáng' })
    panel.setPointerCapture = vi.fn()
    panel.releasePointerCapture = vi.fn()
    vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({
      x: 10,
      y: 20,
      left: 10,
      top: 20,
      width: 200,
      height: 100,
      right: 210,
      bottom: 120,
      toJSON() {},
    })
    fireEvent.pointerDown(panel, { button: 0, clientX: 110, clientY: 70 })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#804040')
    fireEvent.pointerMove(panel, { clientX: 310, clientY: -20 })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#ff0000')
    fireEvent.pointerUp(panel, { clientX: 10, clientY: 20 })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#ffffff')
    fireEvent.pointerMove(panel, { clientX: 210, clientY: 120 })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#ffffff')
    expect(panel.setPointerCapture).toHaveBeenCalledOnce()
    expect(panel.releasePointerCapture).toHaveBeenCalledOnce()
  })

  it('exposes the complete picker in the mode popover, keeps it open while editing and preserves mode selection', async () => {
    localStorage.setItem('agentra-theme', 'light')
    render(
      <ThemeProvider>
        <ModeToggle />
      </ThemeProvider>,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Đổi giao diện và màu chủ đạo' }),
    )
    const popover = await screen.findByRole('dialog', {
      name: 'Đổi giao diện và màu chủ đạo',
    })
    expect(within(popover).getByTestId('accent-color-picker')).toBeTruthy()
    expect(within(popover).queryByRole('radio', { name: /Mộc/ })).toBeNull()
    fireEvent.change(within(popover).getByLabelText('HEX'), {
      target: { value: '#ffccee' },
    })
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('#ffccee')
    fireEvent.click(within(popover).getByRole('radio', { name: 'Tối' }))
    await waitFor(() =>
      expect(document.documentElement.classList.contains('dark')).toBe(true),
    )
    expect(localStorage.getItem('agentra-theme')).toBe('dark')
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe(
      '#ffccee',
    )
    expect(within(popover).getByLabelText('HEX')).toBeTruthy()
  })
})
