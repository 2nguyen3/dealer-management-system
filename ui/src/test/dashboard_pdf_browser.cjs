const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

const base = process.env.E2E_BASE_URL || 'http://localhost:8080'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    reducedMotion: 'reduce',
  })
  const reads = []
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
    if (/\/dashboard$|\/reports\//.test(new URL(request.url()).pathname))
      reads.push({
        url: new URL(request.url()),
        accept: request.headers().accept,
      })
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
    const initial = page.waitForResponse(
      (reply) =>
        new URL(reply.url()).pathname.endsWith('/api/v1/dashboard') &&
        reply.ok(),
    )
    await page.goto(`${base}/dashboard`, { waitUntil: 'networkidle' })
    const initialData = await (await initial).json()
    const populated = initialData.sales?.monthlyTrend?.findLast(
      (point) => BigInt(point.salesAmount) > 0n,
    )?.month
    if (populated && populated !== initialData.month) {
      const option = await page
        .locator(`#dashboard-month-native option[value="${populated}"]`)
        .textContent()
      await page.getByRole('combobox', { name: 'Tháng', exact: true }).click()
      await page.getByRole('option', { name: option, exact: true }).click()
    }
    const exportButton = page.getByRole('button', {
      name: 'Xuất PDF',
      exact: true,
    })
    await page.waitForFunction(() =>
      [...document.querySelectorAll('button')].some(
        (button) =>
          button.getAttribute('aria-label') === 'Xuất PDF' && !button.disabled,
      ),
    )
    await page.getByRole('button', { name: /^Mặt hàng / }).click()
    const popup = page.getByRole('dialog', { name: 'Mặt hàng', exact: true })
    await popup.getByRole('checkbox').nth(2).waitFor()
    await popup.getByRole('checkbox').nth(1).click()
    await popup.getByRole('checkbox').nth(2).click()
    await page.keyboard.press('Escape')
    await popup.waitFor({ state: 'hidden' })
    assert(
      await exportButton.isDisabled(),
      'Export ignored unapplied filter changes',
    )
    await page.getByRole('button', { name: 'Áp dụng', exact: true }).click()
    await page.waitForFunction(() =>
      [...document.querySelectorAll('button')].some(
        (button) =>
          button.getAttribute('aria-label') === 'Xuất PDF' && !button.disabled,
      ),
    )
    const snapshot = reads
      .filter(
        (read) =>
          read.url.pathname.endsWith('/dashboard') &&
          read.accept?.includes('application/json'),
      )
      .at(-1)
    assert.equal(snapshot.url.searchParams.getAll('productIds').length, 2)
    const before = reads.length
    const response = page.waitForResponse(
      (reply) =>
        reply.request().headers().accept === 'application/pdf' &&
        new URL(reply.url()).pathname.endsWith('/dashboard'),
    )
    const download = page.waitForEvent('download')
    await exportButton.click()
    const exported = await response
    assert.equal(exported.status(), 200)
    assert(exported.headers()['content-type'].startsWith('application/pdf'))
    const file = await download
    assert.equal(await file.failure(), null)
    await file.saveAs(path.join(output, 'dashboard-filtered-complete.pdf'))
    await page
      .locator('[data-sonner-toast]')
      .getByText('Đã tải tệp báo cáo.', { exact: true })
      .waitFor()
    assert.equal(
      await page
        .getByRole('main')
        .getByText('Đã tải tệp báo cáo.', { exact: true })
        .count(),
      0,
      'Success announcement leaked back into page layout',
    )
    const pdfCalls = reads.slice(before)
    assert.equal(
      pdfCalls.length,
      1,
      'Client paged through or fanned out report sources for export',
    )
    assert.deepEqual(
      [...pdfCalls[0].url.searchParams],
      [...snapshot.url.searchParams],
      'PDF and displayed Dashboard use different scopes',
    )
    assert.equal(pdfCalls[0].url.searchParams.has('limit'), false)
    assert.equal(pdfCalls[0].url.searchParams.has('cursor'), false)
    await page.screenshot({
      path: path.join(output, 'dashboard-pdf-controls.png'),
      fullPage: true,
    })
    await page.setViewportSize({ width: 320, height: 900 })
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    )
    await page.waitForFunction(
      () => document.documentElement.scrollWidth <= innerWidth,
      null,
      { timeout: 5000 },
    )
    assert(
      (await page.evaluate(() => document.documentElement.scrollWidth)) <= 320,
    )
    assert.deepEqual(writes, [])
    console.log(
      'PASS: one server PDF request, same applied IDs/month, no page/cursor limit, no client fan-out, valid PDF download and no business writes',
    )
  } catch (error) {
    console.log(
      await page.evaluate(() => ({
        viewport: innerWidth,
        page: document.documentElement.scrollWidth,
      })),
    )
    await page.screenshot({
      path: path.join(output, 'dashboard-pdf-failure.png'),
      fullPage: true,
    })
    console.log(
      await page.evaluate(() =>
        [...document.querySelectorAll('body *')]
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
