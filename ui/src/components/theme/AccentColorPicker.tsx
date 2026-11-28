import { useId, useRef, useState, type PointerEvent } from 'react'
import { Input } from '@/components/shadcn/input'
import { Label } from '@/components/shadcn/label'
import { t } from '@/lib/i18n/core'
import { cn } from '@/lib/utils'
import {
  accentForeground,
  hexToHsv,
  hsvToHex,
  normalizeHex,
  useAccentColor,
} from './palette'

const clamp = (value: number, max = 1) => Math.max(0, Math.min(max, value))

/** The same editor is embedded in the header popover and profile appearance. */
export function AccentColorPicker({ className }: { className?: string }) {
  const [accent, setAccent] = useAccentColor()
  const [editor, setEditor] = useState(() => ({
    color: accent,
    hex: accent,
    ...hexToHsv(accent),
  }))
  const pointer = useRef<number | null>(null)
  const id = useId()
  if (editor.color !== accent) {
    setEditor({ color: accent, hex: accent, ...hexToHsv(accent) })
  }
  const { h, s, v, hex } = editor
  const valid = normalizeHex(hex) !== null
  function commit(hue: number, saturation: number, value: number) {
    const color = hsvToHex(hue, saturation, value)
    setEditor({ color, hex: color, h: hue, s: saturation, v: value })
    setAccent(color)
  }
  function pick(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    commit(
      h,
      clamp((event.clientX - rect.left) / rect.width),
      1 - clamp((event.clientY - rect.top) / rect.height),
    )
  }

  return (
    <div
      className={cn('w-full min-w-0 space-y-4', className)}
      data-testid="accent-color-picker"
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${t('Độ bão hòa')} / ${t('Độ sáng')}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(s * 100)}
        aria-valuetext={`S ${Math.round(s * 100)}%, V ${Math.round(v * 100)}%`}
        className="relative h-44 w-full touch-none cursor-crosshair rounded-xl border border-border outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        style={{
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), ${hsvToHex(h, 1, 1)}`,
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          event.currentTarget.focus()
          event.currentTarget.setPointerCapture(event.pointerId)
          pointer.current = event.pointerId
          pick(event)
        }}
        onPointerMove={(event) => {
          if (pointer.current === event.pointerId) pick(event)
        }}
        onPointerUp={(event) => {
          if (pointer.current !== event.pointerId) return
          pick(event)
          pointer.current = null
          event.currentTarget.releasePointerCapture(event.pointerId)
        }}
        onLostPointerCapture={() => {
          pointer.current = null
        }}
        onPointerCancel={() => {
          pointer.current = null
        }}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 0.1 : 0.01
          if (event.key === 'ArrowLeft') commit(h, clamp(s - step), v)
          else if (event.key === 'ArrowRight') commit(h, clamp(s + step), v)
          else if (event.key === 'ArrowUp') commit(h, s, clamp(v + step))
          else if (event.key === 'ArrowDown') commit(h, s, clamp(v - step))
          else if (event.key === 'Home') commit(h, 0, v)
          else if (event.key === 'End') commit(h, 1, v)
          else return
          event.preventDefault()
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_#0f1114]"
          style={{
            left: `${s * 100}%`,
            top: `${(1 - v) * 100}%`,
            background: accent,
          }}
        />
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <Label htmlFor={`${id}-hue`} className="text-xs">
            {t('Sắc độ')}
          </Label>
          <span className="text-muted-foreground tabular-nums">
            {Math.round(h)}°
          </span>
        </div>
        <input
          id={`${id}-hue`}
          type="range"
          min={0}
          max={360}
          step={1}
          value={h}
          dir="ltr"
          onChange={(event) => commit(Number(event.target.value), s, v)}
          className="block h-5 w-full cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-foreground [&::-moz-range-thumb]:bg-card [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-foreground [&::-webkit-slider-thumb]:bg-card"
          style={{
            background:
              'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
          }}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[
          { key: 's', label: t('Độ bão hòa'), value: s },
          { key: 'v', label: t('Độ sáng'), value: v },
        ].map((channel) => (
          <div key={channel.key} className="space-y-2">
            <Label className="text-xs" htmlFor={`${id}-${channel.key}`}>
              {channel.label} (%)
            </Label>
            <Input
              id={`${id}-${channel.key}`}
              type="number"
              min={0}
              max={100}
              step={1}
              value={Math.round(channel.value * 100)}
              onChange={(event) => {
                if (event.target.value === '') return
                const value = clamp(Number(event.target.value) / 100)
                commit(
                  h,
                  channel.key === 's' ? value : s,
                  channel.key === 'v' ? value : v,
                )
              }}
            />
          </div>
        ))}
      </div>
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <Label className="text-xs" htmlFor={`${id}-hex`}>
            HEX
          </Label>
          <Input
            id={`${id}-hex`}
            dir="ltr"
            value={hex}
            spellCheck={false}
            autoComplete="off"
            maxLength={7}
            aria-invalid={!valid}
            className="font-mono"
            onChange={(event) => {
              const text = event.target.value
              const color = normalizeHex(text)
              setEditor(
                color
                  ? { color, hex: text, ...hexToHsv(color) }
                  : { ...editor, hex: text },
              )
              if (color) setAccent(color)
            }}
            onBlur={() => {
              if (valid) setEditor({ ...editor, hex: accent })
            }}
          />
        </div>
        <output
          aria-label={t('Xem trước')}
          className="flex h-10 min-w-16 items-center justify-center rounded-xl border border-border px-3 text-sm font-semibold"
          style={{ background: accent, color: accentForeground(accent) }}
        >
          Aa
        </output>
      </div>
    </div>
  )
}
