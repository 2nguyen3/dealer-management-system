const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

// One read-only dashboard visit; resizing must never refetch report data.
const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
const phase = process.env.E2E_PHASE || 'after'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  })
  const dataRequests = []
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
    if (/\/reports\/|\/dashboard\?/.test(request.url()))
      dataRequests.push(request.url())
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
    await page.goto(`${base}/dashboard`, { waitUntil: 'networkidle' })
    await page.getByText(/Cập nhật lúc/).waitFor()
    await page.waitForLoadState('networkidle')
    const initialRequests = dataRequests.length
    for (const width of [1440, 1280, 1200, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      )
      const header = page.getByRole('banner')
      const bounds = await header.boundingBox()
      await page.screenshot({
        path: path.join(output, `feedback-header-${phase}-${width}.png`),
      })
      if (phase !== 'before') {
        assert(
          (await page.evaluate(() => document.documentElement.scrollWidth)) <=
            width + 1,
          `Page overflow at ${width}`,
        )
        assert(
          bounds.height <= (width >= 1280 ? 76 : 120),
          `Header is too tall at ${width}: ${bounds.height}px`,
        )
        assert.equal(await header.getByTestId('page-header-icon').count(), 0)
        const refresh = header.getByRole('button', {
          name: 'Làm mới',
          exact: true,
        })
        await refresh.waitFor()
        assert(
          await refresh.evaluate((element) => {
            const rect = element.getBoundingClientRect()
            const hit = document.elementFromPoint(
              rect.x + rect.width / 2,
              rect.y + rect.height / 2,
            )
            return hit === element || element.contains(hit)
          }),
          `Refresh button is clipped or covered at ${width}`,
        )
        for (const label of await page
          .locator('[data-sidebar="group-label"]')
          .all()) {
          assert.equal(
            await label.locator('span').filter({ hasText: /^\d+$/ }).count(),
            0,
            'Sidebar has decorative function counts',
          )
        }
        assert.equal(
          await page
            .getByRole('list', { name: 'Bộ lọc đang áp dụng', exact: true })
            .count(),
          0,
        )
        const backgrounds = await page
          .getByRole('region', { name: 'Chỉ số chính', exact: true })
          .locator('[data-slot="card"]')
          .evaluateAll((cards) =>
            cards.map((card) => getComputedStyle(card).backgroundColor),
          )
        assert(backgrounds.length > 0, 'KPI cards did not load')
        assert(
          backgrounds.every((value) => value === backgrounds[0]),
          'One KPI has an arbitrary hero treatment',
        )
      }
      console.log(
        `${phase} ${width}px: header ${bounds.height}px; report requests ${dataRequests.length}`,
      )
    }
    assert.equal(
      dataRequests.length,
      initialRequests,
      'Viewport changes caused report API fan-out',
    )
    if (phase !== 'before') {
      for (const width of [1440, 320]) {
        await page.setViewportSize({ width, height: 1000 })
        for (const route of [
          '/',
          '/reports',
          '/stock-receipts',
          '/profile',
          '/audit-logs',
        ]) {
          await page.goto(`${base}${route}`, { waitUntil: 'networkidle' })
          await page.getByRole('heading', { level: 1 }).waitFor()
          assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1)
          assert.equal(await page.getByTestId('page-header-icon').count(), 0)
          assert(
            (await page.evaluate(() => document.documentElement.scrollWidth)) <=
              width + 1,
            `${route} overflows at ${width}`,
          )
          await page.screenshot({
            path: path.join(
              output,
              `feedback-${route.slice(1) || 'home'}-${width}.png`,
            ),
          })
        }
      }
    }
    assert.deepEqual(writes, [])
    console.log(
      phase === 'before'
        ? 'PASS: captured baseline; no resize refetches or business writes.'
        : 'PASS: compact header, reachable refresh, no category tile/sidebar counts/KPI emphasis/chips; no resize refetches or business writes.',
    )
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
