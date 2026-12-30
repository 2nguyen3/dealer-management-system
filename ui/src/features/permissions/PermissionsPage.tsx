import { ShieldCheck, ShieldOff, ShieldQuestion } from 'lucide-react'
import { notifyOperation } from '../../components/guide/notifyNextStep'
import { t } from '../../lib/i18n/core'
import { useRef, useState, type ReactNode } from 'react'
import { PageHeader } from '../../components/blocks/PageHeader'
import { SortableHeader, SortMenu } from '../../components/data/SortControls'
import { useSort } from '../../components/data/sorting'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { EntityPicker } from '../../components/ui/EntityPicker'
import { Table } from '../../components/ui/Table'
import { ApiError, apiFetch } from '../../lib/api'
import { invalidateCache } from '../../lib/cache'
import { cn } from '../../lib/utils'
import { useAuth } from '../authentication/useAuth'
import {
  catalog,
  Intent,
  message,
  record,
  text,
  type Row,
} from '../payment_receipts/contracts'
import { useSourcePage } from '../payment_receipts/useSourcePage'
import {
  FilterReset,
  ListCard,
  ResultCount,
  SearchField,
  TableSkeleton,
  ToggleFilter,
} from '../master_data/listParts'

function registry(value: unknown): Row {
  const data = record(value)
  if (typeof data.id !== 'number') throw new Error('Invalid function ID')
  catalog(data.id)
  text(data.code)
  text(data.name)
  return data
}

function grant(value: unknown): Row {
  const data = record(value)
  catalog(data.functionId)
  text(data.functionCode)
  text(data.functionName)
  if (typeof data.isAllowed !== 'boolean')
    throw new Error('Invalid grant response')
  return data
}

/** Contract sort fields of GET /functions. */
const FUNCTION_SORTS = [
  { field: 'code', label: t('Mã chức năng') },
  { field: 'name', label: t('Tên chức năng') },
  { field: 'id', label: t('Thứ tự đăng ký') },
] as const

const NO_FILTERS = {}

export function PermissionsPage() {
  const { hasPermission, refreshProfile } = useAuth()
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const [groupLabel, setGroupLabel] = useState('')
  const [status, setStatus] = useState('')
  const [grantsVersion, setGrantsVersion] = useState(0)
  const functionSort = useSort()
  const list = useSourcePage(
    '/functions',
    { q, ...functionSort.params },
    registry,
    true,
  )
  const [pair, setPair] = useState<{
    group: number
    groupLabel: string
    fn: number
    label: string
    allowed: boolean
    etag: string | null
    absent: boolean
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [error, setError] = useState('')
  const intent = useRef(new Intent())
  const inspect = async (fn: Row) => {
    if (busyRef.current || !hasPermission('permissions.manage')) return
    busyRef.current = true
    setBusy(true)
    setError('')
    setPair(null)
    try {
      const groupId = catalog(group),
        functionId = catalog(fn.id)
      const path = `/user-groups/${groupId}/permissions/${functionId}`
      try {
        const response = await apiFetch<unknown>(path)
        const data = record(response.data)
        if (typeof data.isAllowed !== 'boolean')
          throw new Error('Invalid grant response')
        setPair({
          group: groupId,
          groupLabel: groupLabel || `#${groupId}`,
          fn: functionId,
          label: text(fn.name),
          allowed: data.isAllowed,
          etag: response.etag,
          absent: false,
        })
      } catch (failure) {
        if (!(failure instanceof ApiError) || failure.status !== 404)
          throw failure
        setPair({
          group: groupId,
          groupLabel: groupLabel || `#${groupId}`,
          fn: functionId,
          label: text(fn.name),
          allowed: false,
          etag: null,
          absent: true,
        })
      }
    } catch (failure) {
      setError(message(failure))
    } finally {
      setBusy(false)
      busyRef.current = false
    }
  }
  const toggle = async () => {
    if (
      busyRef.current ||
      !pair ||
      !hasPermission('permissions.manage') ||
      (!pair.absent && !pair.etag)
    )
      return
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      const response = await intent.current.send<unknown>(
        `/user-groups/${pair.group}/permissions/${pair.fn}`,
        {
          method: 'PUT',
          ...(pair.absent ? { ifNoneMatch: '*' } : { ifMatch: pair.etag! }),
          body: { isAllowed: !pair.allowed },
        },
        false,
      )
      const data = record(response.data)
      if (typeof data.isAllowed !== 'boolean')
        throw new Error('Invalid grant response')
      setPair({
        ...pair,
        allowed: data.isAllowed,
        etag: response.etag,
        absent: false,
      })
      invalidateCache(`/user-groups/${pair.group}/permissions`)
      setGrantsVersion((value) => value + 1)
      notifyOperation({
        done: t('Đã cập nhật quyền của nhóm.'),
        next: t(
          'Quyền có hiệu lực ở thao tác tiếp theo của mọi tài khoản trong nhóm; menu của họ đổi theo quyền mới.',
        ),
      })
      await refreshProfile()
    } catch (failure) {
      setError(message(failure))
    } finally {
      setBusy(false)
      busyRef.current = false
    }
  }
  const inspectButton = (fn: Row) => (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      icon={<ShieldQuestion className="size-4" />}
      onClick={() => inspect(fn)}
    >
      {t('Kiểm tra quyền')}
    </Button>
  )
  return (
    <div className="space-y-6">
      <PageHeader title={t('Phân quyền chức năng')} />
      {(error || list.error) && (
        <div className="space-y-3">
          {error && <Alert type="error">{error}</Alert>}
          {list.error && <Alert type="error">{list.error}</Alert>}
        </div>
      )}
      <div className="lg:w-72">
        <EntityPicker
          id="permissions-group"
          resource="user-groups"
          label={t('Nhóm người dùng')}
          placeholder={t('Gõ tên nhóm để chọn…')}
          value={group}
          onChange={(value, item) => {
            setGroup(value)
            setGroupLabel(item?.label ?? '')
            setPair(null)
          }}
          disabled={busy}
        />
      </div>
      {pair && (
        <section
          className="flex flex-col gap-4 rounded-[18px] border bg-card p-4 sm:flex-row sm:items-center sm:p-5"
          aria-live="polite"
        >
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
            aria-hidden="true"
          >
            {pair.allowed ? (
              <ShieldCheck className="size-5" />
            ) : (
              <ShieldOff className="size-5" />
            )}
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <h2 className="text-sm font-semibold break-words">
              {pair.groupLabel}: {pair.label}
            </h2>
            <p>
              <GrantBadge allowed={pair.absent ? undefined : pair.allowed} />
            </p>
          </div>
          <Button
            variant={pair.allowed ? 'danger' : 'primary'}
            disabled={busy || (!pair.absent && !pair.etag)}
            isLoading={busy}
            onClick={toggle}
            icon={
              pair.allowed ? (
                <ShieldOff className="size-4" />
              ) : (
                <ShieldCheck className="size-4" />
              )
            }
          >
            {pair.allowed ? t('Thu hồi') : t('Cho phép')}
          </Button>
        </section>
      )}
      {group ? (
        <GroupGrants
          key={`${group}-${grantsVersion}`}
          groupId={group}
          functions={list}
          q={q}
          onQ={setQ}
          status={status}
          onStatus={setStatus}
          sort={functionSort}
          selected={pair?.fn}
          renderAction={inspectButton}
        />
      ) : (
        <EmptyState title={t('Chọn nhóm người dùng trước khi kiểm tra')} />
      )}
    </div>
  )
}

function GrantBadge({ allowed }: { allowed: boolean | undefined }) {
  return allowed === undefined ? (
    <Badge variant="neutral">{t('Chưa được cấp')}</Badge>
  ) : allowed ? (
    <Badge variant="success">{t('Được phép')}</Badge>
  ) : (
    <Badge variant="danger">{t('Không được phép')}</Badge>
  )
}

/**
 * Every registered function with the group's stored grant beside it, so a
 * function the group was never given can still be granted from this list.
 */
function GroupGrants({
  groupId,
  functions,
  q,
  onQ,
  status,
  onStatus,
  sort,
  selected,
  renderAction,
}: {
  groupId: string
  functions: { items: Row[]; loading: boolean; error?: string }
  q: string
  onQ: (value: string) => void
  status: string
  onStatus: (value: string) => void
  sort: ReturnType<typeof useSort>
  selected?: number
  renderAction: (fn: Row) => ReactNode
}) {
  const grants = useSourcePage(
    `/user-groups/${groupId}/permissions`,
    NO_FILTERS,
    grant,
    true,
  )
  const stored = new Map(
    grants.items.map((item) => [item.functionId, item.isAllowed === true]),
  )
  // "Không được phép" also covers functions the group was never given.
  const rows = functions.items
    .map((fn) => ({ fn, allowed: stored.get(fn.id) }))
    .filter((row) => !status || (row.allowed === true) === (status === 'true'))
  const loading = functions.loading || grants.loading
  return (
    <div className="space-y-4">
      {grants.error && <Alert type="error">{grants.error}</Alert>}
      <ListCard
        toolbar={
          <>
            <SearchField
              id="permissions-search"
              label={t('Tìm chức năng')}
              placeholder={t('Mã hoặc tên chức năng…')}
              value={q}
              onChange={onQ}
            />
            <ToggleFilter
              label={t('Trạng thái quyền')}
              value={status}
              onChange={onStatus}
              options={[
                { value: 'true', label: t('Được phép') },
                { value: 'false', label: t('Không được phép') },
              ]}
            />
            <SortMenu
              options={FUNCTION_SORTS}
              sort={sort.sort}
              onChange={sort.setSort}
              className="lg:self-end"
            />
            <FilterReset
              count={(q.trim() ? 1 : 0) + (status ? 1 : 0)}
              onReset={() => {
                onQ('')
                onStatus('')
              }}
            />
            <ResultCount count={rows.length} loading={loading} />
          </>
        }
      >
        {loading ? (
          <TableSkeleton columns={4} label={t('Đang tải quyền của nhóm…')} />
        ) : functions.error || grants.error ? null : !rows.length ? (
          <div className="p-4">
            <EmptyState title={t('Không tìm thấy chức năng phù hợp.')} />
          </div>
        ) : (
          <Table caption={t('Quyền của nhóm')}>
            <thead>
              <tr>
                <SortableHeader
                  field="name"
                  sort={sort.sort}
                  onSort={sort.toggle}
                >
                  {t('Tên chức năng')}
                </SortableHeader>
                <SortableHeader
                  field="code"
                  sort={sort.sort}
                  onSort={sort.toggle}
                >
                  {t('Mã')}
                </SortableHeader>
                <th scope="col">{t('Trạng thái')}</th>
                <th scope="col" className="cell-actions text-end">
                  {t('Thao tác')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ fn, allowed }) => (
                <tr
                  key={String(fn.id)}
                  className={cn(selected === fn.id && 'bg-primary/5')}
                  aria-current={selected === fn.id ? 'true' : undefined}
                >
                  <td className="font-medium">{String(fn.name)}</td>
                  <td className="font-mono text-xs text-foreground/80">
                    {String(fn.code)}
                  </td>
                  <td>
                    <GrantBadge allowed={allowed} />
                  </td>
                  <td className="cell-actions text-end">{renderAction(fn)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </ListCard>
    </div>
  )
}
