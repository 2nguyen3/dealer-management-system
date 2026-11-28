import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './Button'
import { Select } from './Select'
import { t } from '@/lib/i18n/core'

export interface PaginationProps {
  onNext?: () => void
  onPrevious?: () => void
  hasNext?: boolean
  hasPrevious?: boolean
  isLoading?: boolean
  limit?: number
  onLimitChange?: (newLimit: number) => void
  totalShowing?: number
}

export function Pagination({
  onNext,
  onPrevious,
  hasNext = false,
  hasPrevious = false,
  isLoading = false,
  limit,
  onLimitChange,
  totalShowing,
}: PaginationProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
      <div className="flex flex-wrap items-center gap-4">
        {totalShowing !== undefined && (
          <span>
            {t('Đang hiển thị')}{' '}
            <strong className="font-semibold text-foreground tabular-nums">
              {totalShowing}
            </strong>{' '}
            {t('kết quả')}
          </span>
        )}
        {limit !== undefined && onLimitChange && (
          <div className="flex items-center gap-2">
            <span aria-hidden="true">{t('Mỗi trang:')}</span>
            <Select
              aria-label={t('Số dòng mỗi trang')}
              className="h-8 min-h-8 w-20 tabular-nums"
              value={limit}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              disabled={isLoading}
              options={[10, 20, 25, 50].map((value) => ({
                value,
                label: String(value),
              }))}
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onPrevious}
          disabled={!hasPrevious || isLoading}
          icon={<ChevronLeft className="size-4" />}
        >
          {t('Trang trước')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={onNext}
          disabled={!hasNext || isLoading}
        >
          Trang sau
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
