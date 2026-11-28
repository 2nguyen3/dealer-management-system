const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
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
    await page.goto(`${base}/document-history`, { waitUntil: 'networkidle' })
    const heading = page.getByRole('heading', { level: 1 })
    assert.equal(await heading.count(), 1)
    assert(
      await heading.evaluate((element) => Boolean(element.closest('header'))),
      'Page title is duplicated below the main header',
    )
    assert(
      (await page.locator('[data-sidebar="sidebar"]').boundingBox()).width >=
        280,
      'Expanded sidebar is not wider',
    )
    for (const theme of ['light', 'dark']) {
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
      const search = page.getByRole('searchbox', { name: 'Tìm chứng từ' })
      assert(
        (await search.locator('..').boundingBox()).width >= 200,
        'Document search field is squeezed between the other filters',
      )
      await search.fill('PN')
      assert.equal(
        await search.evaluate(
          (element) => getComputedStyle(element).backgroundColor,
        ),
        'rgba(0, 0, 0, 0)',
        'Search input paints over its icon/rounded parent when focused',
      )
      await search.fill('')
      await page
        .getByRole('combobox', { name: 'Loại chứng từ', exact: true })
        .click()
      const options = page.getByRole('listbox')
      await options.waitFor()
      assert.equal(
        await options.evaluate(
          (element) => getComputedStyle(element).backgroundColor,
        ),
        await page.evaluate(
          () =>
            getComputedStyle(document.querySelector('header')).backgroundColor,
        ),
        'Selection dropdown does not use the themed surface',
      )
      await page.screenshot({
        path: path.join(output, `workspace-selection-${theme}.png`),
      })
      await page
        .getByRole('option', { name: 'Phiếu nhập hàng', exact: true })
        .click()
      assert(
        (
          await page
            .getByRole('combobox', { name: 'Loại chứng từ', exact: true })
            .innerText()
        ).includes('Phiếu nhập hàng'),
      )
      await page.screenshot({
        path: path.join(output, `workspace-chrome-${theme}.png`),
      })
    }
    await page.getByRole('button', { name: 'Mở hoặc thu gọn menu' }).click()
    await page
      .locator('[data-state="collapsed"][data-slot="sidebar"]')
      .waitFor()
    await page.screenshot({
      path: path.join(output, 'workspace-sidebar-collapsed.png'),
    })
    await page.getByRole('button', { name: 'Mở hoặc thu gọn menu' }).click()
    await page.locator('[data-state="expanded"][data-slot="sidebar"]').waitFor()
    await page
      .getByRole('button', { name: 'Đổi giao diện và màu chủ đạo' })
      .click()
    const picker = page.getByTestId('accent-color-picker')
    const hex = picker.getByRole('textbox', { name: 'HEX', exact: true })
    await hex.fill('#36a8c1')
    assert.equal(
      await page.evaluate(() => localStorage.getItem('agentra-accent')),
      '#36a8c1',
    )
    await hex.fill('#zzzzzz')
    assert.equal(await hex.getAttribute('aria-invalid'), 'true')
    assert.equal(
      await page.evaluate(() => localStorage.getItem('agentra-accent')),
      '#36a8c1',
    )
    await hex.fill('#e60016')
    assert.notEqual(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--chart-1')
          .trim(),
      ),
      '#e60016',
      'Red accent leaked into the main data series',
    )
    const square = picker.getByRole('slider', {
      name: 'Độ bão hòa / Độ sáng',
      exact: true,
    })
    await square.click({ position: { x: 120, y: 70 } })
    const dragged = await page.evaluate(() =>
      localStorage.getItem('agentra-accent'),
    )
    await square.press('ArrowRight')
    assert.notEqual(
      await page.evaluate(() => localStorage.getItem('agentra-accent')),
      dragged,
    )
    await hex.fill('#c8e94d')
    await page.screenshot({
      path: path.join(output, 'workspace-free-color.png'),
    })
    await page.keyboard.press('Escape')
    await page.reload({ waitUntil: 'networkidle' })
    assert.equal(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--brand')
          .trim(),
      ),
      '#c8e94d',
    )
    await page.goto(`${base}/profile`, { waitUntil: 'networkidle' })
    await page.getByRole('tab', { name: 'Giao diện', exact: true }).click()
    assert.equal(
      await page
        .getByRole('textbox', { name: 'HEX', exact: true })
        .inputValue(),
      '#c8e94d',
    )
    assert.equal(
      await page
        .getByText('Chỉ chữ của phần mềm đổi theo ngôn ngữ.', { exact: false })
        .count(),
      0,
    )
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page
        .getByRole('button', { name: 'Đổi giao diện và màu chủ đạo' })
        .click()
      const popover = page.locator('[data-slot="popover-content"]')
      const bounds = await popover.boundingBox()
      assert(
        bounds.x >= 0 && bounds.x + bounds.width <= width,
        'Color picker overflows narrow viewport',
      )
      assert(
        (await page.evaluate(() => document.documentElement.scrollWidth)) <=
          width,
      )
      await page.screenshot({
        path: path.join(output, `workspace-free-color-${width}.png`),
      })
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Mở hoặc thu gọn menu' }).click()
      const drawer = page.getByRole('dialog', {
        name: 'Thanh điều hướng',
        exact: true,
      })
      await drawer.waitFor()
      assert((await drawer.boundingBox()).width <= width)
      await page.screenshot({
        path: path.join(output, `workspace-sidebar-${width}.png`),
      })
      await page.keyboard.press('Escape')
    }
    console.log(
      'PASS: single header; 304px/sidebar/drawer; light/dark search and styled selections; HSV/HEX/keyboard/invalid/persistence; mobile color popover; removed settings copy.',
    )
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
