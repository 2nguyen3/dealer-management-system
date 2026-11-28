import { afterEach, beforeEach } from 'vitest'
import { cleanup, configure } from '@testing-library/react'

// findBy*/waitFor default to 1 s; popover-positioned pickers and chart pages can
// exceed that when every worker renders jsdom in parallel (they pass alone).
configure({ asyncUtilTimeout: 3_000 })

const mediaQueries = new Set<() => void>()

// Navigation tests use a desktop unless they explicitly select a smaller viewport.
beforeEach(() => {
  Object.defineProperties(window, {
    innerWidth: { configurable: true, writable: true, value: 1440 },
    innerHeight: { configurable: true, writable: true, value: 900 },
  })
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  mediaQueries.clear()
})

// jsdom lacks matchMedia; shadcn's sidebar uses it to detect mobile layouts.
if (!window.matchMedia) {
  window.addEventListener('resize', () => {
    for (const notify of mediaQueries) notify()
  })
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => {
      const matches = () => {
        const widths = [...query.matchAll(/\((min|max)-width:\s*(\d+)px\)/g)]
        return (
          widths.length > 0 &&
          widths.every(([, bound, width]) =>
            bound === 'min'
              ? window.innerWidth >= Number(width)
              : window.innerWidth <= Number(width),
          )
        )
      }
      const mql = Object.defineProperties(new EventTarget(), {
        matches: { get: matches },
        media: { value: query },
        onchange: { writable: true, value: null },
        addListener: {
          value: (listener: EventListener) =>
            mql.addEventListener('change', listener),
        },
        removeListener: {
          value: (listener: EventListener) =>
            mql.removeEventListener('change', listener),
        },
      }) as MediaQueryList
      let previous = matches()
      mediaQueries.add(() => {
        const next = matches()
        if (next === previous) return
        previous = next
        const event = Object.assign(new Event('change'), {
          matches: next,
          media: query,
        })
        mql.dispatchEvent(event)
        mql.onchange?.call(mql, event)
      })
      return mql
    },
  })
}
