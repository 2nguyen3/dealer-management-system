import { useRef, useState, type KeyboardEvent } from 'react'
import { Popover } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import { t } from '@/lib/i18n/core'
import { Label } from '../shadcn/label'

export interface MultiSelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface MultiSelectProps {
  id: string
  label: string
  /** Empty means no filter, not every option selected. */
  values: readonly string[]
  onChange: (values: string[]) => void
  options: readonly MultiSelectOption[]
  placeholder?: string
  disabled?: boolean
  error?: string
}

interface MenuProps extends MultiSelectProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  query: string
  onQueryChange: (query: string) => void
  selectedLabel?: string
  loading?: boolean
  loadError?: string
  onLoadMore?: () => void
}

/** Shared filter presentation; the entity adapter owns server-side searching. */
export function MultiSelectMenu({
  id,
  label,
  values,
  onChange,
  options,
  placeholder = t('Tất cả'),
  disabled,
  error,
  open,
  onOpenChange,
  query,
  onQueryChange,
  selectedLabel,
  loading,
  loadError,
  onLoadMore,
}: MenuProps) {
  const trigger = useRef<HTMLButtonElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState('')
  const selected = new Set((values ?? []).filter(Boolean))
  const byValue = new Map<string, MultiSelectOption>()
  for (const option of options)
    if (option.value && !byValue.has(option.value))
      byValue.set(option.value, option)
  const uniqueOptions = [...byValue.values()]
  const activeValue = uniqueOptions.some(
    (o) => o.value === active && !o.disabled,
  )
    ? active
    : ''
  const summary =
    selected.size > 1
      ? t('{count} đã chọn', { count: selected.size })
      : selected.size === 1
        ? (selectedLabel ??
          options.find((o) => selected.has(o.value))?.label ??
          `#${[...selected][0]}`)
        : placeholder

  const move = (event: KeyboardEvent, fromSearch = false) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    if (fromSearch && !['ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    const nodes = [
      ...(content.current?.querySelectorAll<HTMLButtonElement>(
        'button[role="checkbox"]:not(:disabled)',
      ) ?? []),
    ]
    const current = nodes.indexOf(document.activeElement as HTMLButtonElement)
    const index =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? nodes.length - 1
          : event.key === 'ArrowDown'
            ? (current + 1) % nodes.length
            : current < 0
              ? nodes.length - 1
              : (current - 1 + nodes.length) % nodes.length
    nodes[index]?.focus()
  }

  return (
    <div
      className={`form-field grid min-w-0 gap-1.5 ${error ? 'form-field--error' : ''}`}
    >
      <Label
        id={`${id}-label`}
        htmlFor={id}
        className="text-[12.5px] font-semibold text-muted-foreground"
      >
        {label}
      </Label>
      <Popover.Root open={open && !disabled} onOpenChange={onOpenChange}>
        <Popover.Trigger asChild>
          <button
            ref={trigger}
            id={id}
            type="button"
            disabled={disabled}
            aria-labelledby={`${id}-label ${id}-value`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            title={summary}
            className="flex h-[42px] w-full min-w-0 items-center justify-between gap-2 rounded-[11px] border-[1.5px] border-transparent bg-[var(--surface-2)] px-3 text-start text-[13px] font-medium outline-none transition-[background,border-color,box-shadow] focus-visible:border-[var(--accent-edge)] focus-visible:ring-4 focus-visible:ring-ring/22 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive data-[state=open]:border-[var(--accent-edge)] data-[state=open]:ring-4 data-[state=open]:ring-ring/22"
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                onOpenChange(true)
              }
            }}
          >
            <span id={`${id}-value`} className="min-w-0 truncate">
              {summary}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            ref={content}
            aria-labelledby={`${id}-label`}
            align="start"
            sideOffset={4}
            collisionPadding={8}
            className="z-[70] flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-[max(16rem,var(--radix-popover-trigger-width))] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-[14px] border border-border bg-popover p-1 text-popover-foreground shadow-[var(--popover-shadow)] outline-none"
            onEscapeKeyDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onOpenChange(false)
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              trigger.current?.focus()
            }}
          >
            <input
              type="search"
              autoComplete="off"
              aria-label={t('Tìm kiếm')}
              placeholder={t('Tìm kiếm')}
              value={query}
              className="m-1 min-h-9 min-w-0 shrink-0 rounded-lg border border-border bg-[var(--surface-2)] px-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.preventDefault()
                move(event, true)
              }}
            />
            <div
              role="group"
              aria-labelledby={`${id}-label`}
              aria-busy={loading || undefined}
              className="min-h-0 overflow-y-auto overscroll-contain"
              onKeyDown={move}
            >
              {[{ value: '', label: placeholder }, ...uniqueOptions].map(
                (option) => {
                  const checked =
                    option.value === ''
                      ? selected.size === 0
                      : selected.has(option.value)
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      disabled={disabled || option.disabled}
                      tabIndex={activeValue === option.value ? 0 : -1}
                      onFocus={() => setActive(option.value)}
                      onClick={() => {
                        if (disabled || option.disabled) return
                        if (option.value === '') onChange([])
                        else {
                          const next = new Set(selected)
                          if (next.has(option.value)) next.delete(option.value)
                          else next.add(option.value)
                          onChange([...next])
                        }
                      }}
                      className="flex w-full min-w-0 items-start gap-2 rounded-lg px-2 py-2 text-start text-[13px] whitespace-normal outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border ${checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}
                      >
                        {checked && <Check className="size-3" />}
                      </span>
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {option.label}
                      </span>
                    </button>
                  )
                },
              )}
              {loading && (
                <p
                  role="status"
                  className="px-2 py-2 text-xs text-muted-foreground"
                >
                  {t('Đang tìm…')}
                </p>
              )}
              {loadError && (
                <p role="alert" className="px-2 py-2 text-xs text-destructive">
                  {loadError}
                </p>
              )}
              {!loading && !loadError && uniqueOptions.length === 0 && (
                <p className="px-2 py-2 text-xs text-muted-foreground">
                  {t('Không có kết quả phù hợp.')}
                </p>
              )}
              {onLoadMore && !loadError && (
                <button
                  type="button"
                  disabled={loading || disabled}
                  onClick={onLoadMore}
                  className="w-full rounded-lg px-2 py-2 text-[13px] text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  {t('Trang tiếp')}
                </button>
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** Controlled, filter-only selection: no chips and no per-dropdown apply state. */
export function MultiSelect(props: MultiSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  return (
    <MultiSelectMenu
      {...props}
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
      query={query}
      onQueryChange={setQuery}
      options={props.options.filter((option) =>
        option.label
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase()),
      )}
      selectedLabel={
        props.options.find((o) => o.value === props.values?.find(Boolean))
          ?.label
      }
    />
  )
}
