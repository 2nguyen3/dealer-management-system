import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, apiFetch } from '@/lib/api'
import { FULL_PAGE } from '@/lib/everyPage'
import { t } from '@/lib/i18n/core'
import {
  describeItem,
  rowsOf,
  type PickerItem,
  type PickerResource,
} from './pickerItems'

interface Page {
  query: string
  items: PickerItem[]
  loading: boolean
  error?: string
}

export function useEntityMultiSelect(
  resource: PickerResource,
  values: readonly string[],
  open: boolean,
  query: string,
  disabled?: boolean,
) {
  const [page, setPage] = useState<Page>({
    query: '',
    items: [],
    loading: true,
  })
  const [cache, setCache] = useState<Record<string, PickerItem>>({})
  const [authError, setAuthError] = useState<string>()
  const blocked = useRef(false)
  const listRequest = useRef<AbortController | null>(null)
  const lookupRequest = useRef<AbortController | null>(null)
  const ids = [...new Set((values ?? []).filter(Boolean))]
  const singleId = ids.length === 1 ? ids[0] : undefined
  const selectedLabel = singleId ? cache[singleId]?.label : undefined

  const fail = useCallback((error: unknown) => {
    if (
      error instanceof ApiError &&
      (error.status === 401 || error.status === 403)
    ) {
      blocked.current = true
      listRequest.current?.abort()
      lookupRequest.current?.abort()
      setAuthError(error.message)
    }
  }, [])

  // The filter lists every option: each search follows its cursor to the end.
  const load = useCallback(
    async (searchQuery: string) => {
      if (blocked.current) return
      listRequest.current?.abort()
      const controller = new AbortController()
      listRequest.current = controller
      setPage({ query: searchQuery, items: [], loading: true })
      const found = new Map<string, PickerItem>()
      const followed = new Set<string>()
      let cursor: string | undefined
      try {
        do {
          const search = new URLSearchParams({ limit: FULL_PAGE })
          if (searchQuery.trim()) search.set('q', searchQuery.trim())
          if (cursor) search.set('cursor', cursor)
          const response = await apiFetch<unknown>(`/${resource}?${search}`, {
            signal: controller.signal,
          })
          if (controller.signal.aborted || blocked.current) return
          const items = rowsOf(response.data)
            .map((row) => describeItem(resource, row))
            .filter((item): item is PickerItem => item !== null)
          for (const item of items)
            if (!found.has(item.id)) found.set(item.id, item)
          const data = response.data as {
            pagination?: { nextCursor?: unknown }
          } | null
          const next = data?.pagination?.nextCursor
          if (cursor) followed.add(cursor)
          cursor =
            typeof next === 'string' && next && !followed.has(next)
              ? next
              : undefined
          setPage({
            query: searchQuery,
            items: [...found.values()],
            loading: !!cursor,
          })
          setCache((previous) => ({
            ...previous,
            ...Object.fromEntries(items.map((item) => [item.id, item])),
          }))
        } while (cursor)
      } catch (error) {
        if (controller.signal.aborted) return
        fail(error)
        setPage((previous) => ({
          ...previous,
          loading: false,
          error: t('Không tải được danh sách.'),
        }))
      }
    },
    [resource, fail],
  )

  useEffect(() => {
    if (!open || disabled || authError) return
    const timer = window.setTimeout(() => void load(query), 350)
    return () => {
      window.clearTimeout(timer)
      listRequest.current?.abort()
    }
  }, [open, disabled, query, authError, load])

  // Multi-selection needs only a count. Resolve one label, never N detail GETs.
  useEffect(() => {
    if (!singleId || selectedLabel || disabled || authError || blocked.current)
      return
    const controller = new AbortController()
    lookupRequest.current = controller
    apiFetch<unknown>(`/${resource}/${encodeURIComponent(singleId)}`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (controller.signal.aborted || blocked.current) return
        const item = describeItem(resource, response.data)
        setCache((previous) => ({
          ...previous,
          [singleId]:
            item?.id === singleId
              ? item
              : { id: singleId, label: `#${singleId}` },
        }))
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        fail(error)
        setCache((previous) => ({
          ...previous,
          [singleId]: { id: singleId, label: `#${singleId}` },
        }))
      })
    return () => controller.abort()
  }, [singleId, selectedLabel, resource, disabled, authError, fail])

  const current = page.query === query
  return {
    items: current && !authError ? page.items : [],
    selectedLabel,
    loading: !authError && open && (current ? page.loading : true),
    error: authError ?? (current ? page.error : undefined),
  }
}
