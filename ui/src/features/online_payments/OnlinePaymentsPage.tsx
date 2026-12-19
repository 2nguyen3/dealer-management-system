import {
  BadgeCheck,
  CircleCheck,
  CircleX,
  Clock3,
  CreditCard,
  Globe,
  Hourglass,
  QrCode,
  RefreshCw,
  ShieldCheck,
  TimerOff,
} from 'lucide-react'
import { notifyNextStep } from '@/components/guide/notifyNextStep'
import { t } from '@/lib/i18n/core'
import { reconcileNotice } from '../guide/workflows'
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { CheckoutLink, CheckoutQr } from './CheckoutParts'
import { useSearchParams } from 'react-router'
import { DateField } from '@/components/blocks/DateField'
import { PageHeader } from '@/components/blocks/PageHeader'
import { SortableHeader } from '@/components/data/SortControls'
import { nextSort, useSort } from '@/components/data/sorting'
import { CountUp } from '@/components/motion/Motion'
import { Button as ShadcnButton } from '@/components/shadcn/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/shadcn/popover'
import { Skeleton } from '@/components/shadcn/skeleton'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { EntityPicker } from '@/components/ui/EntityPicker'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Pagination } from '@/components/ui/Pagination'
import { Select } from '@/components/ui/Select'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { Table } from '@/components/ui/Table'
import { apiFetch } from '@/lib/api'
import { invalidateCache } from '@/lib/cache'
import { formatCompactVND } from '@/lib/chart'
import { formatDateTime, formatVND } from '@/lib/formatters'
import { enumOptions, statusLabel } from '@/lib/labels'
import { cn } from '@/lib/utils'
import { useAuth } from '../authentication/useAuth'
import {
  dateRangeParams,
  id,
  Intent,
  message,
  page,
  record,
  text,
  type Row,
} from '../payment_receipts/contracts'
import { DetailList } from '../payment_receipts/DetailList'
import { PdfButton } from '../payment_receipts/PdfButton'
import {
  ActionBar,
  FilterBar,
  SectionCard,
  TableCard,
  TableSkeleton,
} from '../payment_receipts/financeUi'
import { groupTotals, type FlowStep } from '../payment_receipts/flow'
import { FlowSteps } from '../payment_receipts/FlowSteps'
import { PageSummary } from '../payment_receipts/PageSummary'
import { useSourcePage } from '../payment_receipts/useSourcePage'
import {
  checkoutUrl,
  payment,
  paymentFlowSteps,
  PAYMENT_STATUSES,
} from './paymentFlow'
import { documentLink } from '../document_history/documentContracts'
import { SafeLink } from '@/components/guide/SafeLink'
import { usePathAllowed } from '../guide/usePathAllowed'

const STATUS_COLORS: Record<string, string> = {
  PENDING: 'var(--warning)',
  SUCCESS: 'var(--success)',
  FAILED: 'var(--destructive)',
  EXPIRED: 'var(--chart-4)',
}
/** Server sort enum for GET /online-payments: createdAt, id (±). */
const DEFAULT_SORT = '-createdAt'
function optionalDateTime(value: unknown, fallback: string): string {
  return typeof value === 'string' && value ? formatDateTime(value) : fallback
}

function eventSummary(value: unknown): Row {
  const data = record(value)
  id(data.id)
  text(data.providerStatus)
  record(data.verifiedData)
  return data
}

export function OnlinePaymentsPage() {
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payments.online')
  const [searchParams] = useSearchParams()
  const requestedPaymentId = searchParams.get('paymentId')
  const requestedReference = searchParams.get('merchantReference')
  const [reference, setReference] = useState(requestedReference ?? '')
  const [agencyFilter, setAgencyFilter] = useState('')
  const [status, setStatus] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const range = dateRangeParams(
    fromDate,
    toDate,
    ['createdFrom', 'createdTo'],
    true,
  )
  const sorter = useSort(DEFAULT_SORT)
  const onSort = (field: string, first?: 'asc' | 'desc') =>
    sorter.setSort(nextSort(sorter.sort, field, first) || DEFAULT_SORT)
  const list = useSourcePage(
    '/online-payments',
    {
      merchantReference: reference,
      agencyId: agencyFilter,
      status,
      ...range.params,
      sort: sorter.sort,
    },
    payment,
  )
  const [selected, setSelected] = useState<string | null>(null)
  const [detail, setDetail] = useState<Row | null>(null)
  const [events, setEvents] = useState<Row[]>([])
  const [eventsMore, setEventsMore] = useState(false)
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pathAllowed = usePathAllowed()
  const intent = useRef(new Intent())
  const reloadList = useEffectEvent(() => {
    invalidateCache('/online-payments')
    list.reload()
  })

  useEffect(() => {
    if (requestedPaymentId === null && requestedReference === null) return
    const controller = new AbortController()
    let current = true
    const locate = async () => {
      if (requestedPaymentId === null && !requestedReference)
        throw new Error(t('Mã tham chiếu không hợp lệ.'))
      const response = await apiFetch<unknown>(
        requestedPaymentId !== null
          ? `/online-payments/${id(requestedPaymentId)}`
          : `/online-payments?merchantReference=${encodeURIComponent(requestedReference!)}&limit=25`,
        { signal: controller.signal },
      )
      const item =
        requestedPaymentId !== null
          ? payment(response.data)
          : page(response.data, payment).items.find(
              (item) => item.merchantReference === requestedReference,
            )
      if (!item)
        throw new Error(t('Không tìm thấy giao dịch với mã tham chiếu này.'))
      if (current) {
        setSelected(id(item.id))
        setDetail(item)
        setEvents([])
        setEventsMore(false)
        setError('')
        if (requestedReference) setReference(requestedReference)
      }
    }
    void locate().catch((failure: unknown) => {
      if (current) {
        setSelected(null)
        setDetail(null)
        setError(message(failure))
      }
    })
    return () => {
      current = false
      controller.abort()
    }
  }, [requestedPaymentId, requestedReference])

  useEffect(() => {
    if (!selected) return
    const refresh = () => setVersion((value) => value + 1)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [selected])

  useEffect(() => {
    if (!selected) return
    const controller = new AbortController()
    let current = true
    apiFetch<unknown>(`/online-payments/${selected}`, {
      signal: controller.signal,
    })
      .then((response) => {
        const item = payment(response.data)
        if (current) {
          setDetail(item)
          reloadList()
        }
      })
      .catch((failure: unknown) => {
        if (current) setError(message(failure))
      })
    if (canManage)
      apiFetch<unknown>(`/online-payments/${selected}/events?limit=25`, {
        signal: controller.signal,
      })
        .then((response) => {
          const result = page(response.data, eventSummary)
          if (current) {
            setEvents(result.items)
            setEventsMore(result.pagination.hasMore)
          }
        })
        .catch((failure: unknown) => {
          if (current) setError(message(failure))
        })
    return () => {
      current = false
      controller.abort()
    }
  }, [selected, version, canManage])

  const reconcile = async () => {
    if (!selected || busy || !canManage) return
    setBusy(true)
    setError('')
    try {
      const response = await intent.current.send<unknown>(
        `/online-payments/${selected}/reconcile`,
        { method: 'POST' },
      )
      const reconciled = payment(response.data)
      setDetail(reconciled)
      notifyNextStep(reconcileNotice(reconciled.status))
      setVersion((value) => value + 1)
      for (const prefix of [
        '/online-payments',
        '/payment-receipts',
        '/documents',
        '/agencies',
        '/dashboard',
        '/reports',
      ])
        invalidateCache(prefix)
      list.reload()
    } catch (failure) {
      setError(message(failure))
    } finally {
      setBusy(false)
    }
  }
  const url = checkoutUrl(detail?.checkoutUrl)
  const payable = !!url && detail?.status === 'PENDING'
  const detailSteps = detail
    ? paymentFlowSteps(detail.status, detail.receiptDocumentId)
    : null
  const groups = groupTotals(
    list.items,
    'status',
    'amount',
    PAYMENT_STATUSES,
  ).map((group) => ({
    ...group,
    label: statusLabel(group.key),
    color: STATUS_COLORS[group.key] ?? 'var(--chart-4)',
  }))
  const group = (key: string) => groups.find((entry) => entry.key === key)
  const stopped = (group('FAILED')?.count ?? 0) + (group('EXPIRED')?.count ?? 0)
  return (
    <div className="page-container space-y-6">
      <PageHeader
        eyebrow={t('Tài chính')}
        title={t('Thanh toán trực tuyến')}
        description={t(
          'Tạo giao dịch → đại lý trả trên VNPAY → cổng xác nhận (IPN) → phiếu thu tự động.',
        )}
      />
      {error && <Alert type="error">{error}</Alert>}
      {!list.loading && list.items.length > 0 && (
        <PageSummary
          title={t('Tổng quan giao dịch')}
          noun={t('giao dịch')}
          total={list.items.length}
          groups={groups}
          kpis={[
            {
              label: t('Đã ghi nhận'),
              icon: <BadgeCheck />,
              value: formatCompactVND(group('SUCCESS')?.amount ?? 0),
              hint: t('{count} giao dịch có phiếu thu', {
                count: group('SUCCESS')?.count ?? 0,
              }),
            },
            {
              label: t('Chờ cổng xác nhận'),
              icon: <Hourglass />,
              value: formatCompactVND(group('PENDING')?.amount ?? 0),
              hint: t('{count} giao dịch', {
                count: group('PENDING')?.count ?? 0,
              }),
            },
            {
              label: t('Không thành công'),
              icon: <CircleX />,
              value: <CountUp value={stopped} />,
              hint: t('Thất bại hoặc hết hạn'),
            },
          ]}
        />
      )}
      <FilterBar>
        <Input
          label={t('Mã tham chiếu')}
          placeholder={t('Mã tham chiếu chính xác')}
          value={reference}
          onChange={(event) => setReference(event.target.value)}
        />
        <EntityPicker
          resource="agencies"
          label={t('Đại lý')}
          value={agencyFilter}
          onChange={(value) => setAgencyFilter(value)}
          placeholder={t('Tất cả đại lý')}
        />
        <Select
          label={t('Trạng thái')}
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          options={enumOptions(PAYMENT_STATUSES, statusLabel, t('Tất cả'))}
        />
        <DateField
          label={t('Tạo từ ngày')}
          value={fromDate}
          onChange={setFromDate}
          max={toDate || undefined}
        />
        <DateField
          label={t('Đến ngày')}
          value={toDate}
          onChange={setToDate}
          min={fromDate || undefined}
          error={range.error || undefined}
        />
        <Button
          variant="outline"
          icon={<RefreshCw className="size-4" />}
          onClick={list.reload}
        >
          {t('Tải lại')}
        </Button>
      </FilterBar>
      {list.error && <Alert type="error">{list.error}</Alert>}
      <TableCard
        title={t('Giao dịch trực tuyến')}
        description={t('Trạng thái theo xác nhận IPN của cổng.')}
        icon={<Globe />}
      >
        {list.loading ? (
          <TableSkeleton label={t('Đang tải giao dịch...')} />
        ) : !list.items.length ? (
          <div className="p-4">
            <EmptyState
              icon={<CreditCard className="size-6" />}
              title={t('Không có giao dịch phù hợp.')}
            />
          </div>
        ) : (
          <Table caption={t('Danh sách giao dịch trực tuyến')}>
            <thead>
              <tr>
                <th scope="col">{t('Mã tham chiếu')}</th>
                <th scope="col">{t('Đại lý')}</th>
                <SortableHeader
                  field="createdAt"
                  sort={sorter.sort}
                  onSort={onSort}
                  firstDirection="desc"
                >
                  {t('Tạo lúc')}
                </SortableHeader>
                <th scope="col">{t('Thời điểm thanh toán')}</th>
                <th scope="col" className="cell-number">
                  {t('Số tiền')}
                </th>
                <th scope="col">{t('Tiến trình')}</th>
                <th scope="col">{t('Trạng thái')}</th>
                <th scope="col" className="cell-actions">
                  {t('Thao tác')}
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={String(item.id)}>
                  <td>
                    <span className="font-mono text-xs">
                      {String(item.merchantReference)}
                    </span>
                    <div className="text-[0.7rem] text-muted-foreground">
                      {String(item.provider)}
                    </div>
                  </td>
                  <td>{agencyText(item)}</td>
                  <td className="tabular-nums">
                    {optionalDateTime(item.createdAt, '—')}
                  </td>
                  <td className="tabular-nums">
                    {optionalDateTime(item.paymentTime, '—')}
                  </td>
                  <td className="cell-number font-medium">
                    {formatVND(String(item.amount))}
                  </td>
                  <td>
                    <MiniFlow
                      steps={paymentFlowSteps(
                        item.status,
                        item.receiptDocumentId,
                      )}
                    />
                  </td>
                  <td>
                    <StatusBadge status={String(item.status)} />
                  </td>
                  <td className="cell-actions">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={t('Chi tiết {merchantReference}', {
                        merchantReference: String(item.merchantReference),
                      })}
                      onClick={() => {
                        setSelected(String(item.id))
                        setDetail(null)
                        setEvents([])
                        setError('')
                      }}
                    >
                      {t('Chi tiết')}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination
          hasNext={list.hasMore}
          hasPrevious={list.hasPrevious}
          onNext={list.next}
          onPrevious={list.previous}
          totalShowing={list.loading ? undefined : list.items.length}
        />
      </TableCard>
      <Modal
        isOpen={!!selected}
        onClose={() => {
          setSelected(null)
          setDetail(null)
        }}
        title={t('Chi tiết giao dịch')}
        maxWidth="lg"
      >
        {!detail ? (
          <div role="status" className="space-y-3">
            <span className="sr-only">{t('Đang tải chi tiết...')}</span>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <div className="space-y-4">
            <PaymentStatusPanel
              status={String(detail.status)}
              amount={formatVND(String(detail.amount))}
            />
            {detailSteps && (
              <FlowSteps
                label={t('Tiến trình thanh toán')}
                steps={detailSteps}
              />
            )}
            <DetailList
              entries={[
                [
                  t('Mã tham chiếu'),
                  <span key="ref" className="font-mono text-xs">
                    {String(detail.merchantReference)}
                  </span>,
                ],
                [t('Đại lý'), agencyText(detail)],
                [t('Cổng thanh toán'), String(detail.provider)],
                [
                  t('Mã giao dịch cổng'),
                  typeof detail.providerTransactionId === 'string'
                    ? detail.providerTransactionId
                    : t('Chưa có'),
                ],
                [
                  t('Phiếu thu'),
                  <ReceiptLink
                    key="receipt"
                    payment={detail}
                    allowed={pathAllowed}
                  />,
                ],
                [
                  t('Thời điểm thanh toán'),
                  optionalDateTime(detail.paymentTime, t('Chưa xác nhận')),
                ],
                [t('Hết hạn lúc'), optionalDateTime(detail.expiresAt, '—')],
              ]}
            />
            <ActionBar>
              <Button
                variant="ghost"
                icon={<RefreshCw className="size-4" />}
                onClick={() => setVersion((value) => value + 1)}
              >
                {t('Kiểm tra trạng thái')}
              </Button>
              {canManage && detail.status === 'PENDING' && (
                <Button variant="outline" disabled={busy} onClick={reconcile}>
                  {t('Đối soát giao dịch hiện tại')}
                </Button>
              )}
              {payable && (
                <Popover>
                  <PopoverTrigger asChild>
                    <ShadcnButton variant="outline">
                      <QrCode className="size-4" aria-hidden="true" />
                      {t('Mã QR')}
                    </ShadcnButton>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-3">
                    <CheckoutQr url={url} size={176} />
                  </PopoverContent>
                </Popover>
              )}
              {payable && <CheckoutLink url={url} />}
              <PdfButton
                path={`/online-payments/${String(detail.id)}/print`}
                filename={`phieu-bao-thanh-toan-${String(detail.id)}.pdf`}
              >
                {t('PDF phiếu báo')}
              </PdfButton>
              {typeof detail.receiptDocumentId === 'string' &&
                detail.receiptDocumentId && (
                  <PdfButton
                    path={`/documents/${detail.receiptDocumentId}/print`}
                    filename={`${typeof detail.receiptCode === 'string' && detail.receiptCode ? detail.receiptCode : `PT-${detail.receiptDocumentId}`}.pdf`}
                  >
                    {t('PDF phiếu thu')}
                  </PdfButton>
                )}
            </ActionBar>
            {canManage && (
              <SectionCard
                title={t('Phản hồi từ cổng thanh toán')}
                description={t('Đã kiểm tra chữ ký.')}
                icon={<ShieldCheck />}
              >
                {events.length ? (
                  <div className="overflow-x-auto rounded-lg border">
                    <Table caption={t('Lịch sử phản hồi từ cổng thanh toán')}>
                      <thead>
                        <tr>
                          <th scope="col">{t('Thời điểm')}</th>
                          <th scope="col">{t('Mã giao dịch cổng')}</th>
                          <th scope="col" className="cell-number">
                            {t('Số tiền')}
                          </th>
                          <th scope="col">{t('Kết quả')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {events.map((event) => {
                          const verified = record(event.verifiedData)
                          return (
                            <tr key={String(event.id)}>
                              <td className="tabular-nums">
                                {optionalDateTime(event.createdAt, '—')}
                              </td>
                              <td>
                                {typeof verified.providerTransactionId ===
                                'string'
                                  ? verified.providerTransactionId
                                  : '—'}
                              </td>
                              <td className="cell-number">
                                {typeof verified.amount === 'string'
                                  ? formatVND(verified.amount)
                                  : '—'}
                              </td>
                              <td>
                                <StatusBadge
                                  status={String(event.providerStatus)}
                                />
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </Table>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t('Chưa có phản hồi nào.')}
                  </p>
                )}
                {eventsMore && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t('Chỉ hiển thị 25 phản hồi đầu tiên.')}
                  </p>
                )}
              </SectionCard>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}

function agencyText(payment: Row) {
  const name = typeof payment.agencyName === 'string' ? payment.agencyName : ''
  const code = typeof payment.agencyCode === 'string' ? payment.agencyCode : ''
  if (name && code) return `${code} · ${name}`
  return name || code || `#${String(payment.agencyId)}`
}

/** The automatic receipt (PT-…) of a successful payment, linked when allowed. */
function ReceiptLink({
  payment,
  allowed,
}: {
  payment: Row
  allowed: (path: string) => boolean
}) {
  if (
    typeof payment.receiptDocumentId !== 'string' ||
    !payment.receiptDocumentId
  )
    return <>{t('Chưa có')}</>
  const label =
    typeof payment.receiptCode === 'string' && payment.receiptCode
      ? payment.receiptCode
      : `#${payment.receiptDocumentId}`
  const to = documentLink('PAYMENT_RECEIPT', payment.receiptDocumentId)
  return allowed(to) ? (
    <SafeLink to={to} className="font-medium text-primary hover:underline">
      {label}
    </SafeLink>
  ) : (
    <>{label}</>
  )
}

/** Four dots in a table cell: the server-derived position in the VNPAY flow. */
function MiniFlow({ steps }: { steps: FlowStep[] | null }) {
  if (!steps) return <span className="text-xs text-muted-foreground">—</span>
  const done = steps.filter((step) => step.state === 'done').length
  const stop = steps.find(
    (step) => step.state === 'failed' || step.state === 'expired',
  )
  const current = steps.find((step) => step.state === 'current')
  const summary = stop
    ? t('dừng ở {label}', { label: stop.label })
    : current
      ? t('đang ở {label}', { label: current.label })
      : t('hoàn thành')
  return (
    <span
      role="img"
      aria-label={t('Tiến trình {done}/{count}: {summary}', {
        done,
        count: steps.length,
        summary,
      })}
      title={summary}
      className="inline-flex items-center gap-1"
    >
      {steps.map((step) => (
        <span
          key={step.key}
          className={cn(
            'h-1.5 w-4 rounded-full',
            step.state === 'done' && 'bg-success',
            step.state === 'current' && 'animate-pulse bg-primary',
            step.state === 'upcoming' && 'bg-muted',
            step.state === 'failed' && 'bg-destructive',
            step.state === 'expired' && 'bg-warning',
            step.state === 'skipped' && 'bg-muted opacity-50',
          )}
        />
      ))}
    </span>
  )
}

const STATUS_VIEWS: Record<
  string,
  {
    icon: ReactNode
    title: string
    description: string
    tone: string
    iconTone: string
  }
> = {
  PENDING: {
    icon: <Clock3 />,
    title: t('Đang chờ cổng thanh toán xác nhận'),
    description: t(
      'Việc quay lại từ trang VNPAY không có nghĩa là đã thanh toán. Chỉ ghi nhận khi cổng gửi xác nhận hợp lệ.',
    ),
    tone: 'border-warning/30 bg-warning/8',
    iconTone: 'text-warning',
  },
  SUCCESS: {
    icon: <CircleCheck />,
    title: t('Đã ghi nhận thanh toán'),
    description: t('Cổng đã xác nhận; phiếu thu được lập tự động.'),
    tone: 'border-success/30 bg-success/8',
    iconTone: 'text-success',
  },
  FAILED: {
    icon: <CircleX />,
    title: t('Thanh toán không thành công'),
    description: t('Không có tiền được ghi nhận. Có thể tạo giao dịch mới.'),
    tone: 'border-destructive/30 bg-destructive/8',
    iconTone: 'text-destructive',
  },
  EXPIRED: {
    icon: <TimerOff />,
    title: t('Liên kết thanh toán đã hết hạn'),
    description: t('Không có tiền được ghi nhận. Tạo giao dịch mới nếu cần.'),
    tone: 'border-border bg-muted/60',
    iconTone: 'text-muted-foreground',
  },
}

/** Server-confirmed payment state with icon, explanation and amount. */
function PaymentStatusPanel({
  status,
  amount,
}: {
  status: string
  amount: string
}) {
  const view = STATUS_VIEWS[status] ?? STATUS_VIEWS.PENDING!
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between',
        view.tone,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full bg-card shadow-xs [&_svg]:size-5',
            view.iconTone,
          )}
          aria-hidden="true"
        >
          {view.icon}
        </span>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-foreground">{view.title}</span>
            <StatusBadge status={status} />
          </div>
          <p className="text-sm text-foreground/75">{view.description}</p>
        </div>
      </div>
      <div className="shrink-0 sm:text-end">
        <p className="text-xs font-medium text-muted-foreground">
          {t('Số tiền')}
        </p>
        <p className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {amount}
        </p>
      </div>
    </div>
  )
}
