const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1784, height: 1000 },
    reducedMotion: 'reduce',
  })
  const writes = []
  await page.route('**/api/**', (route) => {
    const request = route.request()
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) &&
      !request.url().includes('/auth/')
    ) {
      writes.push(request.method())
      return route.abort()
    }
    return route.continue()
  })
  try {
    await page.goto(`${base}/login`)
    await page.fill(
      '#login-email',
      process.env.E2E_EMAIL || 'thaonguyen@agentra.vn',
    )
    await page.fill(
      '#login-password',
      process.env.E2E_PASSWORD || 'Agentra@2026#QuanLy1',
    )
    await page.click('button[type="submit"]')
    await page.waitForURL(`${base}/`)
    for (const route of [
      '/stock-receipts',
      '/stock-issues',
      '/payment-receipts',
    ]) {
      await page.goto(`${base}${route}`, { waitUntil: 'networkidle' })
      const filters = page.getByRole('form', {
        name: 'Bộ lọc chứng từ',
        exact: true,
      })
      for (const width of [1784, 1600, 1440, 1200, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 1000 })
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        )
        const boxes = await filters
          .locator(
            'input[role="combobox"], input[type="search"], button[data-slot="select-trigger"], button[aria-haspopup="dialog"], button[type="submit"]',
          )
          .evaluateAll((elements) =>
            elements
              .map((element) => {
                const box = element.getBoundingClientRect()
                return { top: box.top, width: box.width, height: box.height }
              })
              .filter((box) => box.width > 20 && box.height > 20),
          )
        const rows = [...new Set(boxes.map((box) => Math.round(box.top / 4)))]
          .length
        await page.screenshot({
          path: path.join(
            output,
            `document-filters-${route.slice(1)}-${width}.png`,
          ),
        })
        if (width >= 1440) {
          assert(boxes.length >= 5, `${route}: missing filter controls`)
          assert(
            Math.max(...boxes.map((box) => box.top)) -
              Math.min(...boxes.map((box) => box.top)) <=
              3,
            `${route} unnecessarily wraps filters to ${rows} rows at ${width}px`,
          )
        }
        assert(
          (await page.evaluate(() => document.documentElement.scrollWidth)) <=
            width + 1,
          `${route} overflows at ${width}px`,
        )
        console.log(
          `PASS ${route} ${width}px: ${boxes.length} controls; ${rows} visual row bands`,
        )
      }
    }
    assert.deepEqual(writes, [])
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
