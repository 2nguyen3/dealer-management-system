import {
  ArrowUp,
  ArrowUpRight,
  ChartNoAxesCombined,
  CornerDownLeft,
  EyeOff,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  Package,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
  X,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { Button } from '@/components/shadcn/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/shadcn/dropdown-menu'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/shadcn/popover'
import { t } from '@/lib/i18n/core'
import type { FunctionCode } from '@/lib/types'
import { cn } from '@/lib/utils'
import { AssistantAppearancePicker } from './AssistantAppearancePicker'
import {
  AssistantResultCard,
  type AssistantResultState,
} from './AssistantResultCard'
import { useAssistantAppearance } from './appearance'
import { INVENTORY_PERMISSIONS, MAX_TURN_LENGTH } from './contract'
import { PetMascot, type PetMood } from './PetMascot'
import type { ChatItem } from './useAssistantChat'
import './AssistantPanel.css'

function Bubble({
  from,
  children,
  warning = false,
  effects,
}: {
  from: 'user' | 'assistant'
  children: ReactNode
  warning?: boolean
  effects: boolean
}) {
  const reduce = useReducedMotion()
  return (
    <motion.li
      initial={reduce || !effects ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce || !effects ? 0 : 0.18, ease: 'easeOut' }}
      className={cn(
        'flex min-w-0',
        from === 'user' ? 'justify-end' : 'justify-start',
      )}
    >
      <div
        className={cn(
          'min-w-0 text-[13px] leading-relaxed [overflow-wrap:anywhere]',
          from === 'user'
            ? 'max-w-[88%] rounded-[18px] rounded-ee-md bg-primary px-4 py-3 text-primary-foreground'
            : 'w-full space-y-3 py-1 text-foreground',
          warning && 'rounded-[14px] bg-[var(--warning-bg)] p-3',
        )}
      >
        {children}
      </div>
    </motion.li>
  )
}

export interface AssistantPanelProps {
  id: string
  items: readonly ChatItem[]
  pending: boolean
  firstName: string
  hasPermission: (code: FunctionCode) => boolean
  onSend: (text: string) => void
  onReset: () => void
  onHide: () => void
  onClose: () => void
  mood?: PetMood
  expanded?: boolean
  onToggleExpanded?: () => void
  style?: CSSProperties
  className?: string
}

/** Conversation chrome is separate from result renderers and the HTTP contract. */
export function AssistantPanel({
  id,
  items,
  pending,
  firstName,
  hasPermission,
  onSend,
  onReset,
  onHide,
  onClose,
  mood = 'idle',
  expanded = false,
  onToggleExpanded,
  style,
  className,
}: AssistantPanelProps) {
  const [draft, setDraft] = useState('')
  const [view, setView] = useState<'conversation' | 'data'>('conversation')
  const [resultStates, setResultStates] = useState<
    Record<string, AssistantResultState>
  >({})
  const appearance = useAssistantAppearance()
  const input = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLOListElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    const node = log.current
    if (node) node.scrollTop = node.scrollHeight
  }, [items, pending])

  const suggestions = [
    hasPermission('debt.read') && {
      icon: Wallet,
      label: t('Công nợ'),
      text: t('Đại lý nào đang nợ nhiều nhất?'),
    },
    INVENTORY_PERMISSIONS.some(hasPermission) && {
      icon: Package,
      label: t('Tồn kho hiện tại'),
      text: t('Mặt hàng nào sắp hết hàng?'),
    },
    hasPermission('sales.read') && {
      icon: ChartNoAxesCombined,
      label: t('Doanh số'),
      text: t('Top 5 đại lý có doanh số cao nhất tháng này'),
    },
  ].filter((item) => item !== false)
  const results = items.flatMap((item) =>
    item.kind === 'reply'
      ? item.reply.tables.map((table, index) => ({
          key: `${item.id}-${index}`,
          table,
        }))
      : [],
  )

  const renderResult = (
    key: string,
    table: (typeof results)[number]['table'],
  ) => (
    <AssistantResultCard
      key={key}
      table={table}
      hasPermission={hasPermission}
      state={
        resultStates[key] ?? { view: 'table', metricKey: '', chartStyle: 'bar' }
      }
      onStateChange={(state) =>
        setResultStates((current) => ({ ...current, [key]: state }))
      }
    />
  )

  const reset = () => {
    setDraft('')
    setView('conversation')
    setResultStates({})
    onReset()
    input.current?.focus()
  }

  const submit = (text = draft) => {
    if (!text.trim() || pending) return
    onSend(text)
    setDraft('')
    setView('conversation')
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <section
      id={id}
      role="dialog"
      aria-modal="false"
      aria-labelledby={`${id}-title`}
      data-effects={appearance.effects}
      style={style}
      className={cn(
        'assistant-panel flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[24px] bg-popover text-popover-foreground shadow-[var(--popover-shadow)]',
        className,
      )}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return
        if (
          event.target instanceof Element &&
          event.target.closest(
            '[data-radix-popper-content-wrapper], [role="menu"], [role="listbox"]',
          )
        )
          return
        event.stopPropagation()
        onClose()
      }}
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-muted">
          <PetMascot
            variant={appearance.mascot}
            effects={appearance.effects}
            mood={pending ? 'think' : mood}
            size={36}
          />
        </span>
        <div className="min-w-0 flex-1">
          <h2
            id={`${id}-title`}
            className="truncate text-[15px] font-bold tracking-[-0.02em]"
          >
            {t('Trợ lý Agentra')}
          </h2>
          <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
            <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {t('Chỉ tra cứu, theo quyền của bạn')}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('Linh vật')}
                title={t('Linh vật')}
              >
                <SlidersHorizontal className="size-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              collisionPadding={12}
              data-assistant-effects={appearance.effects}
              className="z-[80] w-[320px] max-w-[calc(100vw-24px)] p-4"
            >
              <AssistantAppearancePicker className="" />
            </PopoverContent>
          </Popover>
          {onToggleExpanded && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onToggleExpanded}
              aria-label={expanded ? t('Thu gọn') : t('Mở rộng')}
              title={expanded ? t('Thu gọn') : t('Mở rộng')}
            >
              {expanded ? (
                <Minimize2 className="size-4" />
              ) : (
                <Maximize2 className="size-4" />
              )}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('Tùy chọn trợ lý')}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="z-[80]">
              <DropdownMenuItem onSelect={reset} disabled={items.length === 0}>
                <RotateCcw className="size-4" />
                {t('Cuộc trò chuyện mới')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onHide}>
                <EyeOff className="size-4" />
                {t('Ẩn trợ lý')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label={t('Đóng')}
          >
            <X className="size-4" />
          </Button>
        </div>
      </header>

      {expanded && (
        <div
          className="assistant-view-switch shrink-0 gap-2 border-b border-border px-4 py-2"
          role="group"
          aria-label={t('Kiểu hiển thị {title}', {
            title: t('Trợ lý Agentra'),
          })}
        >
          <Button
            size="sm"
            variant={view === 'conversation' ? 'default' : 'ghost'}
            aria-pressed={view === 'conversation'}
            onClick={() => setView('conversation')}
          >
            <MessageSquare className="size-3.5" />
            {t('Hội thoại')}
          </Button>
          <Button
            size="sm"
            variant={view === 'data' ? 'default' : 'ghost'}
            aria-pressed={view === 'data'}
            onClick={() => setView('data')}
          >
            <ChartNoAxesCombined className="size-3.5" />
            {t('Dữ liệu')}
            <span className="text-[11px] tabular-nums">{results.length}</span>
          </Button>
        </div>
      )}

      <div
        className="assistant-workspace grid min-h-0 flex-1"
        data-expanded={expanded}
        data-view={view}
      >
        <div className="assistant-conversation flex min-h-0 min-w-0 flex-col">
          <ol
            ref={log}
            role="log"
            aria-live="polite"
            aria-label={t('Hội thoại')}
            className="assistant-transcript flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 py-5"
          >
            {items.length === 0 && (
              <li className="my-auto flex flex-col items-start py-3">
                <PetMascot
                  variant={appearance.mascot}
                  effects={appearance.effects}
                  mood="wave"
                  size={72}
                />
                <h3 className="mt-4 text-xl font-bold tracking-[-0.02em]">
                  {t('Chào {name}!', { name: firstName })}
                </h3>
                <div className="mt-5 grid w-full gap-2">
                  {suggestions.map(({ icon: Icon, label, text }) => (
                    <button
                      key={text}
                      type="button"
                      disabled={pending}
                      onClick={() => submit(text)}
                      className="group flex w-full items-center gap-3 rounded-[14px] bg-muted px-3 py-3 text-start transition-colors duration-150 hover:bg-[var(--surface-3)] focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-card text-muted-foreground">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[10px] font-semibold text-muted-foreground">
                          {label}
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed">
                          {text}
                        </span>
                      </span>
                      <ArrowUpRight
                        className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </li>
            )}
            {items.map((item) =>
              item.kind === 'user' ? (
                <Bubble key={item.id} from="user" effects={appearance.effects}>
                  <p className="whitespace-pre-wrap">{item.text}</p>
                </Bubble>
              ) : item.kind === 'error' ? (
                <Bubble
                  key={item.id}
                  from="assistant"
                  warning
                  effects={appearance.effects}
                >
                  <p role="alert">{item.message}</p>
                </Bubble>
              ) : (
                <Bubble
                  key={item.id}
                  from="assistant"
                  effects={appearance.effects}
                >
                  <p className="whitespace-pre-wrap">{item.reply.answer}</p>
                  {!expanded &&
                    item.reply.tables.map((table, index) =>
                      renderResult(`${item.id}-${index}`, table),
                    )}
                </Bubble>
              ),
            )}
            {pending && (
              <li
                className="flex items-center gap-2.5 text-xs text-muted-foreground"
                aria-label={t('Trợ lý đang trả lời')}
              >
                <PetMascot
                  variant={appearance.mascot}
                  effects={appearance.effects}
                  mood="think"
                  size={30}
                />
                <span>{t('Trợ lý đang trả lời')}</span>
                <span
                  className={cn(
                    'assistant-thinking flex gap-1',
                    !appearance.effects && 'assistant-effects-off',
                  )}
                  aria-hidden="true"
                >
                  <i />
                  <i />
                  <i />
                </span>
              </li>
            )}
          </ol>

          <form
            className="shrink-0 border-t border-border bg-card p-3"
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            <div className="rounded-[16px] border-[1.5px] border-transparent bg-muted p-3 transition-[border-color,box-shadow] duration-150 focus-within:border-[var(--accent-edge)] focus-within:ring-4 focus-within:ring-ring/22">
              <label htmlFor={`${id}-input`} className="sr-only">
                {t('Câu hỏi cho trợ lý')}
              </label>
              <textarea
                id={`${id}-input`}
                ref={input}
                rows={2}
                value={draft}
                maxLength={MAX_TURN_LENGTH}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
                placeholder={t('Hỏi về công nợ, tồn kho, doanh số…')}
                className="field-sizing-content max-h-36 min-h-12 w-full min-w-0 resize-none bg-transparent text-[13px] leading-relaxed outline-none placeholder:text-[var(--subtle)]"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <span
                  className="flex items-center gap-1 text-[10px] text-muted-foreground"
                  aria-hidden="true"
                >
                  <CornerDownLeft className="size-3" />
                  Enter<span className="mx-1 text-border">/</span>Shift + Enter
                </span>
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      'text-[10px] tabular-nums',
                      draft.length > MAX_TURN_LENGTH * 0.9
                        ? 'text-warning'
                        : 'text-muted-foreground',
                    )}
                  >
                    {draft.length}/{MAX_TURN_LENGTH}
                  </span>
                  <Button
                    type="submit"
                    size="icon-sm"
                    disabled={pending || !draft.trim()}
                    aria-label={t('Gửi câu hỏi')}
                    className="rounded-[11px]"
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                </div>
              </div>
            </div>
          </form>
        </div>

        {expanded && (
          <aside
            className="assistant-results min-h-0 min-w-0 flex-col bg-muted/40"
            aria-label={t('Dữ liệu')}
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3">
              <ChartNoAxesCombined
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <h3 className="flex-1 text-xs font-semibold">{t('Dữ liệu')}</h3>
              <span className="rounded-full bg-card px-2 py-0.5 text-[10px] text-muted-foreground tabular-nums">
                {results.length}
              </span>
            </div>
            <div
              className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4"
              data-assistant-result-workspace
            >
              {results.length ? (
                results.map(({ key, table }) => renderResult(key, table))
              ) : (
                <div className="m-auto flex flex-col items-center gap-3 py-10 text-muted-foreground">
                  <ChartNoAxesCombined
                    className="size-8"
                    strokeWidth={1.3}
                    aria-hidden="true"
                  />
                  <p className="text-xs">{t('Chưa có dữ liệu')}</p>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </section>
  )
}
