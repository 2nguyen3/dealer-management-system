const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

// Live read-only parity check. One report GET per Apply; exports are separate reads.
const base = process.env.E2E_BASE_URL || 'http://localhost:8080'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    reducedMotion: 'reduce',
  })
  const calls = []
  const writes = []
  await page.route('**/api/**', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) &&
      !url.pathname.includes('/auth/')
    ) {
      writes.push(`${request.method()} ${url.pathname}`)
      return route.abort()
    }
    if (url.pathname.includes('/reports/'))
      calls.push({ url, accept: request.headers().accept })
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

    for (const scenario of [
      {
        tab: 'Xuất nhập tồn',
        field: 'Mặt hàng',
        resource: 'products',
        report: 'inventory',
        param: 'productIds',
      },
      {
        tab: 'Công nợ',
        field: 'Phường/xã',
        resource: 'wards',
        report: 'debt',
        param: 'wardIds',
      },
    ]) {
      await page.getByRole('tab', { name: scenario.tab, exact: true }).click()
      const lookup = page.waitForResponse(
        (response) =>
          response.url().includes(`/api/v1/${scenario.resource}?`) &&
          response.ok(),
      )
      await page
        .getByRole('button', { name: new RegExp(`^${scenario.field} `) })
        .click()
      const options = await (await lookup).json()
      const expected = options.items.slice(0, 2).map((item) => String(item.id))
      assert.equal(
        expected.length,
        2,
        `Not enough ${scenario.resource} to verify batch selection`,
      )
      const dialog = page.getByRole('dialog', {
        name: scenario.field,
        exact: true,
      })
      const checks = dialog.getByRole('checkbox')
      await checks.nth(2).waitFor()
      const before = calls.length
      await checks.nth(1).click()
      await checks.nth(2).click()
      assert(
        await dialog.isVisible(),
        'Checking an option closed the selection menu',
      )
      assert.equal(
        calls.length,
        before,
        'Checkbox changes prematurely fetched reports',
      )
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      assert(
        (
          await page
            .getByRole('button', { name: new RegExp(`^${scenario.field} `) })
            .innerText()
        ).includes('2 đã chọn'),
      )
      const replyPromise = page.waitForResponse(
        (response) =>
          response.url().includes(`/reports/${scenario.report}?`) &&
          response.request().headers().accept?.includes('application/json'),
      )
      await page.getByRole('button', { name: 'Áp dụng', exact: true }).click()
      const reply = await replyPromise
      assert.equal(reply.status(), 200)
      const data = await reply.json()
      await page.waitForLoadState('networkidle')
      assert.equal(
        calls.length,
        before + 1,
        'Apply fanned out into multiple report requests',
      )
      const request = calls.at(-1)
      assert.deepEqual(
        new Set(request.url.searchParams.getAll(scenario.param)),
        new Set(expected),
      )
      if (scenario.report === 'inventory') {
        assert.deepEqual(
          new Set(data.items.map((item) => item.productId)),
          new Set(expected),
          'API ignored the selected products',
        )
      }
      await page.screenshot({
        path: path.join(output, `report-multiselect-${scenario.report}.png`),
        fullPage: true,
      })

      for (const format of ['PDF', 'XLSX']) {
        await page
          .getByRole('button', { name: 'Xuất báo cáo', exact: true })
          .click()
        const downloadPromise = page.waitForEvent('download')
        await page
          .getByRole('menuitem', { name: `Xuất ${format}`, exact: true })
          .click()
        const download = await downloadPromise
        assert.equal(await download.failure(), null)
        await download.saveAs(
          path.join(
            output,
            `report-multiselect-${scenario.report}.${format.toLowerCase()}`,
          ),
        )
        const exported = calls.at(-1)
        assert.deepEqual(
          new Set(exported.url.searchParams.getAll(scenario.param)),
          new Set(expected),
          'Export lost the applied selection',
        )
        assert.equal(exported.url.searchParams.has('cursor'), false)
        assert.equal(exported.url.searchParams.has('limit'), false)
        assert.equal(exported.url.searchParams.has('sort'), false)
      }
      assert.equal(
        calls.length,
        before + 3,
        'Expected one report read and one per export, not per selected ID',
      )
      console.log(
        `PASS ${scenario.report}: 2 checked values; 0 reads before Apply; 1 JSON + 1 PDF + 1 XLSX read, identical scope`,
      )
    }
    assert.deepEqual(writes, [])
    console.log(
      'PASS: exact live batch filtering and matching exports; no business mutations.',
    )
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
