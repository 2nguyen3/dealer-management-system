import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadReport, reportMedia } from '../features/reports/export'
import {
  reportPath,
  reports,
  type ReportKind,
} from '../features/reports/contracts'
import * as api from '../lib/api'
import { reportQuery } from './reportFixtures'

describe('authenticated full-filter downloads', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.useFakeTimers()
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = vi.fn(() => 'blob:report')
        static revokeObjectURL = vi.fn()
      },
    )
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    vi.spyOn(api, 'apiDownload').mockResolvedValue({
      data: new Blob(['binary'], { type: reportMedia.pdf }),
      status: 200,
      etag: null,
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each(['pdf', 'xlsx'] as const)(
    'negotiates %s with one authenticated shared-client request and releases blob URLs',
    async (format) => {
      vi.mocked(api.apiDownload).mockResolvedValueOnce({
        data: new Blob(['binary'], { type: reportMedia[format] }),
        status: 200,
        etag: null,
      })
      const query = {
        ...reportQuery(),
        filters: { agencyId: '9223372036854775807', typeId: '1' },
      }
      const signal = new AbortController().signal
      await downloadReport(query, format, signal)
      expect(api.apiDownload).toHaveBeenCalledExactlyOnceWith(
        '/reports/sales?fromDate=2026-10-01&toDate=2026-11-01&agencyId=9223372036854775807&typeId=1',
        { signal, headers: { Accept: reportMedia[format] } },
      )
      expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1)
      expect(document.querySelector('a[download]')).toBeNull()
      expect(URL.revokeObjectURL).not.toHaveBeenCalled()
      vi.runAllTimers()
      expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:report')
    },
  )

  it.each(Object.keys(reports) as ReportKind[])(
    'forwards all %s selections identically to PDF/XLSX, removing only page controls',
    async (kind) => {
      const query = {
        ...reportQuery(kind),
        filters: {
          agencyId: ['10', '2', '10'],
          typeId: ['3', '1'],
          wardId: ['2', '1'],
          productId: ['9223372036854775807', '2'],
          receiptType: ['ONLINE', 'CASH'],
        },
      }
      const json = new URL(reportPath(query, 'opaque+cursor'), 'http://t')
      for (const key of ['sort', 'cursor', 'limit'])
        json.searchParams.delete(key)
      for (const format of ['pdf', 'xlsx'] as const) {
        vi.mocked(api.apiDownload).mockResolvedValueOnce({
          data: new Blob(['binary'], { type: reportMedia[format] }),
          status: 200,
          etag: null,
        })
        await downloadReport(query, format, new AbortController().signal)
        const [path, options] = vi.mocked(api.apiDownload).mock.calls.at(-1)!
        expect(path).toBe(json.pathname + json.search)
        expect(options?.headers).toEqual({ Accept: reportMedia[format] })
      }
      expect(api.apiDownload).toHaveBeenCalledTimes(2)
    },
  )

  it.each([
    new Blob(['error'], { type: 'application/json' }),
    new Blob([], { type: reportMedia.pdf }),
  ])('rejects unexpected or empty binary without saving', async (blob) => {
    vi.mocked(api.apiDownload).mockResolvedValueOnce({
      data: blob,
      status: 200,
      etag: null,
    })
    await expect(
      downloadReport(reportQuery(), 'pdf', new AbortController().signal),
    ).rejects.toThrow(/không đúng định dạng hoặc rỗng/)
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('never saves a late download from an aborted account/filter', async () => {
    const controller = new AbortController()
    controller.abort()
    await downloadReport(reportQuery(), 'pdf', controller.signal)
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it.each([
    { productId: ['2', '9223372036854775808'] },
    { productId: Array.from({ length: 51 }, (_, i) => String(i + 1)) },
  ])(
    'rejects an invalid multi-selection before any download request',
    async ({ productId }) => {
      await expect(
        downloadReport(
          { ...reportQuery('inventory'), filters: { productId } },
          'pdf',
          new AbortController().signal,
        ),
      ).rejects.toThrow()
      expect(api.apiDownload).not.toHaveBeenCalled()
      expect(URL.createObjectURL).not.toHaveBeenCalled()
    },
  )

  it('propagates 406/403/network failure without a fallback file', async () => {
    vi.mocked(api.apiDownload).mockRejectedValueOnce(new Error('HTTP 406'))
    await expect(
      downloadReport(reportQuery(), 'pdf', new AbortController().signal),
    ).rejects.toThrow('HTTP 406')
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })
})
