import { useSyncExternalStore } from 'react'
import { t } from '@/lib/i18n/core'

/** Legacy preferences remain readable; new selections use an unrestricted HEX accent. */
export const PALETTES = [
  {
    value: 'thuy',
    label: t('Thủy'),
    hint: t('Xanh đại dương'),
    swatch: '#1857d1',
  },
  { value: 'moc', label: t('Mộc'), hint: t('Xanh rừng'), swatch: '#24483d' },
  { value: 'kim', label: 'Kim', hint: t('Bạc than chì'), swatch: '#475569' },
  { value: 'hoa', label: t('Hỏa'), hint: t('Đỏ san hô'), swatch: '#d1432b' },
  { value: 'tho', label: t('Thổ'), hint: t('Hổ phách'), swatch: '#c27407' },
  { value: 'tim', label: t('Tím'), hint: t('Oải hương'), swatch: '#6a43e8' },
] as const

export type Palette = (typeof PALETTES)[number]['value']

export const DEFAULT_PALETTE: Palette = 'thuy'
export const PALETTE_STORAGE_KEY = 'agentra-palette'
export const ACCENT_STORAGE_KEY = 'agentra-accent'

const LEGACY_ACCENTS: Record<Palette, [string, string]> = {
  thuy: ['#2458d3', '#5487f5'],
  moc: ['#16654d', '#67c5a1'],
  kim: ['#414957', '#cbd0d9'],
  hoa: ['#bd3441', '#f7848f'],
  tho: ['#85500d', '#e7b263'],
  tim: ['#6d43bd', '#b49ae9'],
}

export function normalizeHex(value: string): string | null {
  const hex = value.trim().replace(/^#/, '')
  if (/^[\da-f]{3}$/i.test(hex)) {
    return `#${[...hex].map((digit) => digit + digit).join('')}`.toLowerCase()
  }
  return /^[\da-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const [r = 0, g = 0, b = 0] = (normalizeHex(hex) ?? '#000000')
    .slice(1)
    .match(/../g)!
    .map((channel) => parseInt(channel, 16) / 255)
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  let h = 0
  if (delta) {
    if (max === r) h = ((g - b) / delta) % 6
    else if (max === g) h = (b - r) / delta + 2
    else h = (r - g) / delta + 4
  }
  return { h: (h * 60 + 360) % 360, s: max ? delta / max : 0, v: max }
}

export function hsvToHex(h: number, s: number, v: number): string {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`
}

export function relativeLuminance(hex: string): number {
  const channels = (normalizeHex(hex) ?? '#000000')
    .slice(1)
    .match(/../g)!
    .map((channel) => {
      const value = parseInt(channel, 16) / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722
}

export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first)
  const b = relativeLuminance(second)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

export function accentForeground(hex: string): string {
  const dark = contrastRatio(hex, '#0f1114')
  const white = contrastRatio(hex, '#ffffff')
  // Near-black and white both narrowly miss AA for a small mid-luminance band.
  if (Math.max(dark, white) < 4.5) return '#000000'
  return dark >= white ? '#0f1114' : '#ffffff'
}

export function accentChartColor(hex: string, dark: boolean): string {
  const { h, s } = hexToHsv(hex)
  const red = (h < 20 || h >= 340) && s >= 0.35
  return red ||
    relativeLuminance(hex) > 0.85 ||
    contrastRatio(hex, dark ? '#16181b' : '#ffffff') < 3
    ? 'var(--ink-2)'
    : 'var(--brand)'
}

export function isPalette(value: unknown): value is Palette {
  return PALETTES.some((palette) => palette.value === value)
}

/** Stored palette, or the default when storage is empty, invalid or blocked. */
export function readStoredPalette(): Palette {
  try {
    const stored = localStorage.getItem(PALETTE_STORAGE_KEY)
    return isPalette(stored) ? stored : DEFAULT_PALETTE
  } catch {
    return DEFAULT_PALETTE
  }
}

const listeners = new Set<() => void>()
let current: Palette | null = null
let custom: string | null | undefined

function readStoredAccent(): string | null {
  try {
    return normalizeHex(localStorage.getItem(ACCENT_STORAGE_KEY) ?? '')
  } catch {
    return null
  }
}

function accentSnapshot(): string {
  if (custom === undefined) custom = readStoredAccent()
  return (
    custom ??
    LEGACY_ACCENTS[snapshot()][
      document.documentElement.classList.contains('dark') ? 1 : 0
    ]
  )
}

/** Only accent variables change. Signals and additional chart series are untouched. */
export function applyAccentVariables(): void {
  const accent = accentSnapshot()
  const root = document.documentElement
  if (custom) {
    root.style.setProperty('--brand', accent)
    root.style.setProperty('--on-brand', accentForeground(accent))
    root.style.setProperty('--boot-accent', accent)
  } else {
    root.style.removeProperty('--brand')
    root.style.removeProperty('--on-brand')
    root.style.removeProperty('--boot-accent')
  }
  root.style.setProperty(
    '--chart-1',
    accentChartColor(accent, root.classList.contains('dark')),
  )
}

export function setAccentColor(value: string): void {
  const hex = normalizeHex(value)
  if (!hex) return
  custom = hex
  try {
    localStorage.setItem(ACCENT_STORAGE_KEY, hex)
  } catch {
    // Storage blocked: keep the selection for this page view.
  }
  applyAccentVariables()
  listeners.forEach((listener) => listener())
}

/** Restore without overwriting existing settings, then follow theme and other tabs. */
export function initializeAccent(): () => void {
  document.documentElement.dataset.palette = snapshot()
  applyAccentVariables()
  const update = () => {
    applyAccentVariables()
    listeners.forEach((listener) => listener())
  }
  const observer = new MutationObserver(update)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })
  const storage = (event: StorageEvent) => {
    if (
      event.key !== null &&
      event.key !== ACCENT_STORAGE_KEY &&
      event.key !== PALETTE_STORAGE_KEY
    )
      return
    resetPaletteCache()
    document.documentElement.dataset.palette = snapshot()
    update()
  }
  window.addEventListener('storage', storage)
  return () => {
    observer.disconnect()
    window.removeEventListener('storage', storage)
  }
}

export function useAccentColor(): [string, (value: string) => void] {
  return [
    useSyncExternalStore(
      subscribe,
      accentSnapshot,
      () => LEGACY_ACCENTS.thuy[0],
    ),
    setAccentColor,
  ]
}

function snapshot(): Palette {
  current ??= readStoredPalette()
  return current
}

/** Applies a palette to <html data-palette> and remembers it in this browser. */
export function setPalette(value: Palette): void {
  if (!isPalette(value)) return
  current = value
  custom = null
  document.documentElement.dataset.palette = value
  try {
    localStorage.setItem(PALETTE_STORAGE_KEY, value)
    localStorage.removeItem(ACCENT_STORAGE_KEY)
  } catch {
    // Storage blocked: the palette still applies for this page view.
  }
  applyAccentVariables()
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePalette(): [Palette, (value: Palette) => void] {
  const palette = useSyncExternalStore(
    subscribe,
    snapshot,
    () => DEFAULT_PALETTE,
  )
  return [palette, setPalette]
}

/** Test hook: forget the cached palette so the next read hits storage. */
export function resetPaletteCache(): void {
  current = null
  custom = undefined
}
