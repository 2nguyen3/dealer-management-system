const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

const base = process.env.E2E_BASE_URL || 'http://localhost:8080'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')
const dataPath = (url) => /\/dashboard$|\/reports\//.test(new URL(url).pathname)
const exactMoney = (value) =>
  `${new Intl.NumberFormat('vi-VN').format(BigInt(value))}₫`

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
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
    if (dataPath(request.url())) reads.push(new URL(request.url()))
    return route.continue()
  })
  const reply = (suffix) =>
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith(`/api/v1${suffix}`) &&
        response.ok(),
    )
  const kpi = (label) =>
    page
      .locator('[data-slot="card"] p')
      .filter({ hasText: new RegExp(`^${label}$`) })
      .first()
      .locator('xpath=ancestor::*[@data-slot="card"][1]')
  const stage = async (label, code) => {
    await page.getByRole('button', { name: new RegExp(`^${label} `) }).click()
    const popup = page.getByRole('dialog', { name: label, exact: true })
    await popup.getByRole('searchbox').fill(code)
    await popup
      .getByRole('checkbox', { name: new RegExp(`^${code} —`) })
      .click()
    await page.keyboard.press('Escape')
    await popup.waitFor({ state: 'hidden' })
  }
  const expectKpi = async (amount) => {
    await page.waitForLoadState('networkidle')
    assert(
      (await kpi('Doanh số').textContent())
        .replace(/\s/g, '')
        .includes(exactMoney(amount)),
      `Visible KPI did not update to exact server amount ${amount}`,
    )
  }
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
    const originalSnapshot = reply('/dashboard')
    const originalSales = reply('/reports/sales')
    await page.goto(`${base}/dashboard`, { waitUntil: 'networkidle' })
    const original = await (await originalSnapshot).json()
    const sales = await (await originalSales).json()
    await expectKpi(original.sales.salesAmount)
    const agency = sales.items.find(
      (row) =>
        BigInt(row.salesAmount) > 0n &&
        row.salesAmount !== original.sales.salesAmount,
    )
    assert(
      agency,
      'Need one active-sales agency to verify a real scoped change',
    )
    let before = reads.length
    await stage('Đại lý', agency.agencyCode)
    assert.equal(reads.length, before, 'Staging a checkbox fetched report data')
    let snapshot = reply('/dashboard')
    let started = performance.now()
    await page.getByRole('button', { name: 'Áp dụng', exact: true }).click()
    const agencySnapshot = await (await snapshot).json()
    assert.equal(agencySnapshot.sales.salesAmount, agency.salesAmount)
    assert.notEqual(
      agencySnapshot.sales.salesAmount,
      original.sales.salesAmount,
    )
    assert.equal(agencySnapshot.agencies.total, 1)
    await expectKpi(agency.salesAmount)
    assert.equal(
      reads.length - before,
      5,
      'Agency filter must fetch one snapshot and four related reports, not per selected ID',
    )
    console.log(
      `PASS agency: KPI ${original.sales.salesAmount} -> ${agency.salesAmount}; ${Math.round(performance.now() - started)}ms; 5 bounded reads`,
    )
    await page.screenshot({
      path: path.join(output, 'dashboard-filter-agency.png'),
      fullPage: true,
    })

    snapshot = reply('/dashboard')
    await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click()
    const cleared = await (await snapshot).json()
    assert.equal(cleared.sales.salesAmount, original.sales.salesAmount)
    await expectKpi(original.sales.salesAmount)
    const product = original.sales.topProducts.find(
      (row) => row.salesAmount !== original.sales.salesAmount,
    )
    assert(product, 'Need one product to verify selected line amounts')
    before = reads.length
    await stage('Mặt hàng', product.productCode)
    assert.equal(reads.length, before)
    snapshot = reply('/dashboard')
    const filteredProducts = reply('/reports/product-sales')
    const filteredStock = reply('/reports/inventory')
    started = performance.now()
    await page.getByRole('button', { name: 'Áp dụng', exact: true }).click()
    const productSnapshot = await (await snapshot).json()
    assert.equal(productSnapshot.sales.salesAmount, product.salesAmount)
    assert.equal(productSnapshot.sales.issueCount, product.numberOfIssues)
    assert.equal(
      productSnapshot.sales.monthlyTrend.at(-1).salesAmount,
      product.salesAmount,
    )
    assert.deepEqual(
      (await (await filteredProducts).json()).items.map((row) => row.productId),
      [product.productId],
    )
    assert.deepEqual(
      (await (await filteredStock).json()).items.map((row) => row.productId),
      [product.productId],
    )
    await expectKpi(product.salesAmount)
    assert.equal(
      reads.length - before,
      4,
      'Product filter must fetch one snapshot and three related reports',
    )
    for (const label of ['Tổng công nợ', 'Tiền đã thu', 'Đại lý hoạt động'])
      assert(
        (await kpi(label).textContent()).includes('Không áp dụng: Mặt hàng'),
      )
    assert.equal(
      await page
        .getByRole('region', { name: 'Đối tượng đang chọn', exact: true })
        .count(),
      0,
    )
    console.log(
      `PASS product: KPI ${original.sales.salesAmount} -> ${product.salesAmount}; ${Math.round(performance.now() - started)}ms; distinct issue count and scoped chart rows; 4 bounded reads`,
    )
    await page.screenshot({
      path: path.join(output, 'dashboard-filter-product.png'),
      fullPage: true,
    })
    before = reads.length
    await page.setViewportSize({ width: 390, height: 900 })
    await page.getByRole('button', { name: 'Áp dụng', exact: true }).click()
    await page.waitForLoadState('networkidle')
    assert.equal(
      reads.length,
      before,
      'Resize or identical filters refetched data',
    )
    assert(
      (await page.evaluate(() => document.documentElement.scrollWidth)) <= 390,
    )
    assert.deepEqual(writes, [])
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
