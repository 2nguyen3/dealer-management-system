import { FileDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { apiDownload } from '@/lib/api'
import { t } from '@/lib/i18n/core'

/** One server export of the applied scope; never assembles displayed chart pages. */
export function DashboardPdfButton({
  path,
  filename,
  scope,
  disabled = false,
  reason,
}: {
  path: string
  filename: string
  scope: string
  disabled?: boolean
  reason?: string
}) {
  const key = JSON.stringify([scope, path, disabled])
  const active = useRef<AbortController | null>(null)
  const notice = useRef<string | number | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const busy = busyKey === key
  useEffect(
    () => () => {
      active.current?.abort()
      active.current = null
      if (notice.current !== null) toast.dismiss(notice.current)
      notice.current = null
    },
    [key],
  )

  async function download() {
    if (disabled || active.current) return
    const controller = new AbortController()
    const notification = toast.loading(t('Đang xuất tệp, vui lòng chờ.'))
    notice.current = notification
    active.current = controller
    setBusyKey(key)
    try {
      const result = await apiDownload(path, {
        signal: controller.signal,
        headers: { Accept: 'application/pdf' },
      })
      if (controller.signal.aborted) return
      if (
        result.data.type.split(';')[0] !== 'application/pdf' ||
        result.data.size === 0
      )
        throw new Error(t('Tệp xuất không đúng định dạng hoặc rỗng.'))
      const url = URL.createObjectURL(result.data)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.rel = 'noopener'
      document.body.append(anchor)
      try {
        anchor.click()
        toast.success(t('Đã tải tệp báo cáo.'), { id: notification })
      } finally {
        anchor.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (failure) {
      if (!controller.signal.aborted)
        toast.error(t('Không xuất được PDF.'), {
          id: notification,
          description:
            failure instanceof Error
              ? failure.message
              : t('Không thể xuất báo cáo.'),
        })
    } finally {
      if (controller.signal.aborted) toast.dismiss(notification)
      if (notice.current === notification) notice.current = null
      if (active.current === controller) {
        active.current = null
        setBusyKey(null)
      }
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      icon={<FileDown className="size-3.5" aria-hidden="true" />}
      disabled={disabled}
      isLoading={busy}
      title={
        busy
          ? t('Đang xuất tệp, vui lòng chờ.')
          : (reason ?? t('Xuất toàn bộ kết quả ra PDF'))
      }
      aria-label={t('Xuất PDF')}
      onClick={() => void download()}
    >
      <span className="hidden sm:inline">{t('Xuất PDF')}</span>
    </Button>
  )
}
