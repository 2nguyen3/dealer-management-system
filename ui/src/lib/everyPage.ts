import { apiFetch, type ApiResponse, type RequestOptions } from './api'

interface CursorPage {
  items: unknown[]
  pagination: { hasMore: boolean; nextCursor: string | null }
}

/** Largest page the list contract accepts (`limit` 1–100). */
export const FULL_PAGE = '100'

type Read = (
  path: string,
  options: RequestOptions,
) => Promise<ApiResponse<unknown>>

/**
 * Every row of a cursor list as one page. `url` already carries its query
 * (filters, sort and `limit`); the cursor of each following page is appended.
 * Figures the server computes for the whole scope come from the first page.
 */
export async function everyPage<P extends CursorPage>(
  url: string,
  parse: (data: unknown) => P,
  options: RequestOptions = {},
  read: Read = apiFetch,
): Promise<P> {
  const first = parse((await read(url, options)).data)
  const items = [...first.items]
  const followed = new Set<string>()
  let page = first
  while (page.pagination.hasMore && page.pagination.nextCursor) {
    const cursor = page.pagination.nextCursor
    // A repeated cursor would never end; stop with what has been read.
    if (followed.has(cursor)) break
    followed.add(cursor)
    const separator = url.includes('?') ? '&' : '?'
    page = parse(
      (
        await read(
          `${url}${separator}cursor=${encodeURIComponent(cursor)}`,
          options,
        )
      ).data,
    )
    items.push(...page.items)
  }
  return {
    ...first,
    items,
    pagination: { ...first.pagination, hasMore: false, nextCursor: null },
  } as P
}
