const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

// Opens draft forms only. Mutations are blocked even if keyboard handling regresses.
const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  })
  const writes = []
  await page.route('**/api/**', (route) => {
    const request = route.request()
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) &&
      !request.url().includes('/auth/')
    ) {
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`)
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
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 })
      for (const route of ['/stock-receipts', '/stock-issues']) {
        await page.goto(`${base}${route}`, { waitUntil: 'networkidle' })
        await page
          .getByRole('button', { name: 'Tạo phiếu', exact: true })
          .click()
        const input = page.locator('#line-0-product')
        const dialog = page.getByRole('dialog')
        await input.click()
        const option = page.getByRole('option').first()
        await option.waitFor()
        const bounds = await input.boundingBox()
        const menu = await page.getByRole('listbox').boundingBox()
        const panel = await dialog.boundingBox()
        assert(
          bounds.width >= Math.min(220, panel.width - 100),
          `Product input collapsed to ${bounds.width}px at ${width}`,
        )
        assert(
          menu.x >= 0 && menu.x + menu.width <= width + 1,
          'Product dropdown overflows the viewport',
        )
        assert(
          await page.evaluate(({ x, y, width, height }) => {
            const hit = document.elementFromPoint(
              x + width / 2,
              y + height - 12,
            )
            return Boolean(hit?.closest('[role="listbox"]'))
          }, menu),
          'Product dropdown is clipped by the dialog scroll container',
        )
        await page.screenshot({
          path: path.join(
            output,
            `goods-picker-${route.slice(1)}-${width}.png`,
          ),
        })
        const label = await option.locator('.entity-picker__label').innerText()
        await option.click()
        await page.getByRole('listbox').waitFor({ state: 'hidden' })
        assert.equal(await input.inputValue(), label)
        await input.click()
        await page.getByRole('listbox').waitFor()
        await input.press('ArrowDown')
        await input.press('Enter')
        await page.getByRole('listbox').waitFor({ state: 'hidden' })
        assert(await input.inputValue(), 'Keyboard selection lost product')
        await page.locator('#line-0-quantity').fill('2')
        if (route === '/stock-receipts') {
          await page.locator('#line-0-price').fill('10000')
          assert(
            (await dialog.innerText()).includes('20.000'),
            'Line estimate changed',
          )
        }
        await input.click()
        await page.getByRole('listbox').waitFor()
        await input.press('Escape')
        assert(
          await dialog.isVisible(),
          'Closing dropdown also closed the document form',
        )
        const scrollWidth = await page.evaluate(
          () => document.documentElement.scrollWidth,
        )
        assert(scrollWidth <= width + 1, `Document form overflows at ${width}`)
        await page
          .getByRole('button', { name: 'Đóng hộp thoại', exact: true })
          .click()
        console.log(
          `PASS ${route} ${width}px: input ${bounds.width}px; dropdown unclipped; mouse/keyboard/reopen/escape OK`,
        )
      }
    }
    assert.deepEqual(writes, [], 'Unexpected business mutation attempted')
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
