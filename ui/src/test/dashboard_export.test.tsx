import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { DashboardPdfButton } from '../features/dashboard/DashboardPdfButton'
import * as api from '../lib/api'

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    loading: vi.fn(() => 101),
    success: vi.fn(),
    dismiss: vi.fn(),
  },
}))
const props = {
  path: '/dashboard?month=2026-11&agencyIds=2&agencyIds=8',
  filename: 'dashboard-2026-11.pdf',
  scope: 'user:1:reports.read',
}
const pdf = () => ({
  data: new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
  status: 200,
  etag: null,
})

beforeEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:dashboard')
      static revokeObjectURL = vi.fn()
    },
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.spyOn(api, 'apiDownload').mockResolvedValue(pdf())
})
afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('complete Dashboard PDF download', () => {
  it('uses one PDF request for the applied scope, then releases the download URL', async () => {
    render(<DashboardPdfButton {...props} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Xuất PDF' }))
    })
    expect(api.apiDownload).toHaveBeenCalledExactlyOnceWith(props.path, {
      signal: expect.any(AbortSignal),
      headers: { Accept: 'application/pdf' },
    })
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1)
    expect(toast.loading).toHaveBeenCalledWith('Đang xuất tệp, vui lòng chờ.')
    expect(toast.success).toHaveBeenCalledWith('Đã tải tệp báo cáo.', {
      id: 101,
    })
    expect(document.querySelector('a[download]')).toBeNull()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:dashboard')
  })

  it('does not export unapplied or unavailable data', () => {
    render(
      <DashboardPdfButton {...props} disabled reason="Bộ lọc đã thay đổi" />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Xuất PDF' }))
    expect(api.apiDownload).not.toHaveBeenCalled()
    expect(screen.getByRole('button').getAttribute('aria-description')).toBe(
      'Bộ lọc đã thay đổi',
    )
  })

  it.each([
    new Blob(['{"sales":1}'], { type: 'application/json' }),
    new Blob([], { type: 'application/pdf' }),
  ])(
    'refuses incorrect or empty binary instead of saving a fake PDF',
    async (data) => {
      vi.mocked(api.apiDownload).mockResolvedValueOnce({
        data,
        status: 200,
        etag: null,
      })
      render(<DashboardPdfButton {...props} />)
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Xuất PDF' }))
      })
      expect(URL.createObjectURL).not.toHaveBeenCalled()
      expect(toast.error).toHaveBeenCalledWith('Không xuất được PDF.', {
        id: 101,
        description: 'Tệp xuất không đúng định dạng hoặc rỗng.',
      })
    },
  )

  it.each(['scope', 'path', 'disabled', 'unmount'] as const)(
    'aborts and discards a late export when %s changes',
    async (change) => {
      let resolve!: (value: api.ApiResponse<Blob>) => void
      vi.mocked(api.apiDownload).mockReturnValueOnce(
        new Promise((value) => {
          resolve = value
        }),
      )
      const { rerender, unmount } = render(<DashboardPdfButton {...props} />)
      fireEvent.click(screen.getByRole('button', { name: 'Xuất PDF' }))
      fireEvent.click(screen.getByRole('button', { name: 'Xuất PDF' }))
      expect(api.apiDownload).toHaveBeenCalledTimes(1)
      const signal = vi.mocked(api.apiDownload).mock.calls[0]![1]!.signal!
      if (change === 'unmount') unmount()
      else
        rerender(
          <DashboardPdfButton
            {...props}
            {...(change === 'scope'
              ? { scope: 'user:2' }
              : change === 'path'
                ? { path: '/dashboard?month=2026-10' }
                : { disabled: true })}
          />,
        )
      expect(signal.aborted).toBe(true)
      expect(toast.dismiss).toHaveBeenCalledWith(101)
      await act(async () => {
        resolve(pdf())
      })
      expect(URL.createObjectURL).not.toHaveBeenCalled()
      expect(toast.error).not.toHaveBeenCalled()
    },
  )
})
