const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  })
  const calls = []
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
    if (new URL(request.url()).pathname.includes('/reports/'))
      calls.push(request.url())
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
    await page.goto(`${base}/reports`, { waitUntil: 'networkidle' })
    for (const [label, kind, count] of [
      ['Doanh số đại lý', 'sales', 4],
      ['Công nợ', 'debt', 4],
      ['Xuất nhập tồn', 'inventory', 4],
      ['Doanh số mặt hàng', 'product-sales', 5],
      ['Thu tiền', 'collections', 4],
    ]) {
      await page.getByRole('tab', { name: label, exact: true }).click()
      await page.getByText('Tháng trước', { exact: true }).click()
      const response = page.waitForResponse(
        (reply) =>
          new URL(reply.url()).pathname.endsWith(`/reports/${kind}`) &&
          reply.ok(),
      )
      await page.getByRole('button', { name: 'Áp dụng', exact: true }).click()
      await response
      const metrics = page
        .getByRole('group', { name: 'Chỉ số chính', exact: true })
        .locator('[data-slot="card"]')
      await metrics.first().waitFor()
      assert.equal(
        await metrics.count(),
        count,
        `${kind}: invented or missing KPI cards`,
      )
      const before = calls.length
      for (const width of [1440, 1280, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 1000 })
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        )
        const rects = await metrics.evaluateAll((cards) =>
          cards.map((card) => {
            const box = card.getBoundingClientRect()
            return { top: box.top, width: box.width }
          }),
        )
        assert(
          (await page.evaluate(() => document.documentElement.scrollWidth)) <=
            width + 1,
          `${kind}: overflow at ${width}`,
        )
        if (width === 1440)
          assert(
            Math.max(...rects.map((rect) => rect.top)) -
              Math.min(...rects.map((rect) => rect.top)) <
              2,
            `${kind}: KPI strip leaves an orphan despite enough width`,
          )
        assert(
          rects.every((rect) => rect.width > 100),
          `${kind}: squeezed KPI card`,
        )
        await page.screenshot({
          path: path.join(output, `report-layout-${kind}-${width}.png`),
          fullPage: true,
        })
      }
      assert.equal(calls.length, before, 'Responsive layout refetched reports')
      await page.setViewportSize({ width: 1440, height: 1000 })
      console.log(
        `PASS ${kind}: ${count} real KPIs; complete desktop row; responsive content without placeholders or refetches`,
      )
    }
    assert.deepEqual(writes, [])
  } catch (error) {
    await page.screenshot({
      path: path.join(output, 'report-layout-failure.png'),
      fullPage: true,
    })
    console.log(
      await page.evaluate(() =>
        [...document.querySelectorAll('main *')]
          .filter((element) => {
            const box = element.getBoundingClientRect()
            const parent = element.parentElement?.getBoundingClientRect()
            return (
              box.width > 1 &&
              box.right > innerWidth + 1 &&
              parent &&
              parent.right <= innerWidth + 1
            )
          })
          .map((element) => ({
            tag: element.tagName,
            classes: element.getAttribute('class'),
            width: element.getBoundingClientRect().width,
            right: element.getBoundingClientRect().right,
          })),
      ),
    )
    throw error
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
