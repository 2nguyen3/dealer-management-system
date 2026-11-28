const { chromium } = require('playwright-core')
const fs = require('node:fs/promises')
const path = require('node:path')
const assert = require('node:assert/strict')

// Read-only browser sweep. Unlike e2e_browser_smoke.cjs, never submits business forms.
const base = (process.env.E2E_BASE_URL || 'http://localhost:8080').replace(
  /\/$/,
  '',
)
const phase = process.env.E2E_PHASE || 'after'
const output =
  process.env.E2E_OUTPUT ||
  path.join(process.env.TEMP, 'kilo', `agentra-${phase}`)
const routes = [
  '/',
  '/dashboard',
  '/agencies',
  '/products',
  '/stock-receipts',
  '/stock-issues',
  '/payment-receipts',
  '/online-payments',
  '/reports',
  '/agency-types',
  '/units',
  '/business-rules',
  '/users',
  '/user-groups',
  '/permissions',
  '/audit-logs',
  '/document-history',
  '/profile',
]

async function run() {
  await fs.mkdir(output, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const errors = []
  const writes = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) &&
      !request.url().includes('/auth/')
    )
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`)
  })
  await page.goto(`${base}/login`, { waitUntil: 'networkidle' })
  await page.screenshot({
    path: path.join(output, 'login-light.png'),
    fullPage: true,
  })
  if (phase !== 'before') {
    const form = await page.locator('form').boundingBox()
    assert(
      form && Math.abs(form.x + form.width / 2 - 720) < 30,
      'Login form is not centered',
    )
    assert(
      await page
        .locator('img[src*="uit-campus"]')
        .evaluate((img) => img.complete && img.naturalWidth > 0),
      'UIT image did not load',
    )
  }
  await page.fill(
    '#login-email',
    process.env.E2E_EMAIL || 'thaonguyen@agentra.vn',
  )
  await page.fill(
    '#login-password',
    process.env.E2E_PASSWORD || 'Agentra@2026#QuanLy1',
  )
  await page.click('button[type="submit"]')
  await page.waitForURL(`${base}/`, { timeout: 60000 })

  const results = []
  for (const theme of phase === 'before' ? ['light'] : ['light', 'dark']) {
    if (phase !== 'before') {
      await page
        .getByRole('button', { name: 'Đổi giao diện và màu chủ đạo' })
        .click()
      await page
        .getByRole('radio', {
          name: theme === 'dark' ? 'Tối' : 'Sáng',
          exact: true,
        })
        .click()
      await page.keyboard.press('Escape')
    }
    for (const route of routes) {
      await page.goto(`${base}${route}`, {
        waitUntil: 'networkidle',
        timeout: 60000,
      })
      await page.locator('h1').first().waitFor()
      if (phase !== 'before') {
        assert.equal(
          await page.locator('h1').count(),
          1,
          `${route}: duplicate page headings`,
        )
        assert(
          await page
            .locator('h1')
            .evaluate((element) => Boolean(element.closest('header'))),
          `${route}: title is outside the main header`,
        )
        const tools = page
          .getByRole('banner')
          .getByRole('button', { name: /^Hướng dẫn:/ })
        assert.equal(
          await tools.count(),
          1,
          `${route}: page tools missing from main header`,
        )
      }
      const slug = route === '/' ? 'portal' : route.slice(1)
      await page.screenshot({
        path: path.join(output, `${slug}-${theme}.png`),
        fullPage: true,
      })
      const metrics = await page.evaluate(() => ({
        title: document.querySelector('h1')?.textContent,
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        forms: document.querySelectorAll('form').length,
        tables: document.querySelectorAll('table').length,
        tabs: [...document.querySelectorAll('[role="tab"]')].map(
          (tab) => tab.textContent,
        ),
        alerts: [...document.querySelectorAll('[role="alert"]')].map(
          (alert) => alert.textContent,
        ),
      }))
      results.push({ route, theme, ...metrics })
      if (phase !== 'before')
        assert(
          metrics.scrollWidth <= metrics.width + 1,
          `Page overflows on ${route} ${theme}: ${metrics.scrollWidth}`,
        )
      console.log(
        `${theme} ${route}: ${metrics.title}; ${metrics.tables} tables; ${metrics.alerts.length} alerts`,
      )

      if (phase !== 'before' && route === '/dashboard') {
        const tabs = page.locator('[role="tab"]')
        for (let i = 0; i < (await tabs.count()); i++) {
          await tabs.nth(i).click()
          await page.waitForLoadState('networkidle')
          await page.screenshot({
            path: path.join(output, `dashboard-tab-${i}-${theme}.png`),
            fullPage: true,
          })
          assert.equal(await tabs.nth(i).getAttribute('aria-selected'), 'true')
        }
      }
      if (phase !== 'before' && route === '/profile') {
        for (const name of ['Quyền hạn', 'Giao diện', 'Tổng quan']) {
          await page.getByRole('tab', { name, exact: true }).click()
          await page.screenshot({
            path: path.join(output, `profile-${name}-${theme}.png`),
            fullPage: true,
          })
        }
      }
      if (
        phase !== 'before' &&
        [
          '/products',
          '/agency-types',
          '/units',
          '/users',
          '/user-groups',
        ].includes(route)
      ) {
        await page
          .getByRole('button', { name: 'Thêm mới', exact: true })
          .click()
        const dialog = page.getByRole('dialog')
        await dialog.waitFor()
        await page.screenshot({
          path: path.join(output, `${slug}-create-${theme}.png`),
          fullPage: true,
        })
        assert(
          (await dialog.locator('input').count()) > 0,
          `${route}: missing form fields`,
        )
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
      }
    }
  }
  if (phase !== 'before') {
    for (const width of [320, 390, 768, 1024, 1200]) {
      await page.setViewportSize({ width, height: 900 })
      for (const route of [
        '/dashboard',
        '/agencies',
        '/products',
        '/stock-receipts',
        '/reports',
        '/profile',
      ]) {
        await page.goto(`${base}${route}`, { waitUntil: 'networkidle' })
        const overflow = await page.evaluate(() => ({
          width: innerWidth,
          scroll: document.documentElement.scrollWidth,
        }))
        await page.screenshot({
          path: path.join(output, `${route.slice(1)}-${width}.png`),
          fullPage: true,
        })
        assert(
          overflow.scroll <= width + 1,
          `${route} overflows at ${width}: ${overflow.scroll}`,
        )
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto(`${base}/profile`, { waitUntil: 'networkidle' })
    assert(
      await page
        .locator('html')
        .evaluate((el) => el.classList.contains('dark')),
      'Dark theme did not persist',
    )
  }
  await fs.writeFile(
    path.join(output, 'results.json'),
    JSON.stringify({ base, phase, results, errors, writes }, null, 2),
  )
  await browser.close()
  assert.deepEqual(writes, [], 'Unexpected business mutation')
  assert.deepEqual(errors, [], 'Browser runtime errors')
  console.log(
    `PASS: ${results.length} route/theme checks; no business mutations. Artifacts: ${output}`,
  )
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
