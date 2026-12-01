const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

// Contract-mocked browser verification. Every API request is intercepted; no business writes.
const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')
const user = {
  id: '7',
  fullName: 'Nguyễn Văn An',
  email: 'assistant-test@example.test',
  groupId: 2,
  groupCode: 'SALES',
  groupName: 'Kinh doanh',
  status: 'ACTIVE',
  createdAt: '2026-06-01T00:00:00Z',
  updatedAt: '2026-06-01T00:00:00Z',
}
const table = {
  title: 'Đại lý',
  tool: 'list_agencies',
  columns: [
    { key: 'agencyName', type: 'text' },
    { key: 'debt', type: 'money' },
    { key: 'stock', type: 'quantity' },
  ],
  rows: [
    { agencyName: 'Minh Phát', debt: '1500000.25', stock: '3.5' },
    { agencyName: 'An Bình', debt: null, stock: '0' },
    { agencyName: 'Minh Phát', debt: '0', stock: '2' },
  ],
  totalRows: 30,
  truncated: true,
  asOf: '2026-11-15T02:00:00Z',
}
const reply = {
  answer: 'Số liệu trong phạm vi trả về. <script>alert(1)</script>',
  tools: ['list_agencies'],
  tables: [
    table,
    { ...table, title: 'Kết quả khác' },
    {
      ...table,
      title: 'Giá trị chính xác',
      rows: [
        {
          agencyName: '<iframe src="javascript:alert(1)">',
          debt: '9007199254740993.25',
          stock: null,
        },
      ],
    },
  ],
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  const errors = []
  const writes = []
  const requests = []
  let permissions = ['agency.read', 'debt.read', 'sales.read']
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() =>
    sessionStorage.setItem('agentra-assistant-greeted', '1'),
  )
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url()).pathname
    let body
    if (url.endsWith('/auth/login') || url.endsWith('/auth/refresh'))
      body = {
        user,
        accessToken: 'browser-fixture-only',
        refreshToken: 'browser-fixture-refresh',
        tokenType: 'Bearer',
        expiresAt: '2099-12-01T00:00:00Z',
        refreshExpiresAt: '2099-12-02T00:00:00Z',
      }
    else if (url.endsWith('/auth/me'))
      body = { user, allowedFunctions: permissions }
    else if (url.endsWith('/chatbot/messages')) {
      requests.push(request.postDataJSON())
      body = reply
    } else {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()))
        writes.push(`${request.method()} ${url}`)
      return route.fulfill({
        status: 404,
        json: { code: 'FIXTURE_NO_ENDPOINT', message: 'No browser fixture' },
      })
    }
    await route.fulfill({ status: 200, json: body })
  })
  const dialog = () =>
    page.getByRole('dialog', { name: 'Trợ lý Agentra', exact: true })
  const figure = () =>
    dialog().getByRole('figure', { name: 'Đại lý', exact: true })
  const screenshot = async (name) => {
    if (await dialog().count())
      await dialog().evaluate((el) =>
        Promise.all(
          el
            .getAnimations({ subtree: true })
            .filter(
              (animation) =>
                animation.effect?.getTiming().iterations !== Infinity,
            )
            .map((animation) => animation.finished.catch(() => {})),
        ),
      )
    await page.screenshot({ path: path.join(output, `assistant-${name}.png`) })
  }
  const ask = async () => {
    await dialog()
      .getByRole('textbox', { name: 'Câu hỏi cho trợ lý' })
      .fill('Ai đang nợ?')
    await dialog()
      .getByRole('textbox', { name: 'Câu hỏi cho trợ lý' })
      .press('Enter')
    await figure().waitFor()
  }
  const insideViewport = async () => {
    await page.waitForFunction(() => {
      const panel = document.querySelector('.assistant-panel')
      return (
        panel &&
        Math.abs(panel.getBoundingClientRect().width - panel.offsetWidth) < 0.1
      )
    })
    const box = await dialog().boundingBox()
    const viewport = page.viewportSize()
    assert(
      box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= viewport.width + 1 &&
        box.y + box.height <= viewport.height + 1,
      'Panel overflows viewport',
    )
    const overflow = await page.evaluate(() => ({
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      elements: [...document.querySelectorAll('body *')]
        .filter((el) => {
          const box = el.getBoundingClientRect()
          return (
            box.width > 0 &&
            box.right > innerWidth + 1 &&
            getComputedStyle(el).visibility !== 'hidden'
          )
        })
        .slice(0, 12)
        .map((el) => `${el.tagName}.${el.className?.baseVal ?? el.className}`),
    }))
    if (overflow.scrollWidth > overflow.width) {
      await screenshot(`overflow-${viewport.width}`)
    }
    assert(
      overflow.scrollWidth <= overflow.width,
      `Document overflows viewport: ${JSON.stringify(overflow)}`,
    )
    assert(
      await dialog().evaluate((el) => el.scrollWidth <= el.clientWidth),
      'Assistant content overflows panel',
    )
    return box
  }
  try {
    await page.goto(`${base}/login`)
    await page.locator('#login-email').fill(user.email)
    await page.locator('#login-password').fill('fixture-only-password')
    await page.locator('button[type="submit"]').click()
    await page.waitForURL(`${base}/`)
    await page.getByRole('button', { name: 'Mở trợ lý Agentra' }).click()
    assert.equal(Math.round((await insideViewport()).width), 480)
    await screenshot('compact-welcome')
    await ask()
    assert.equal(requests.length, 1)
    assert.equal(requests[0].messages[0].content, 'Ai đang nợ?')
    assert.equal(await dialog().locator('iframe, script, img').count(), 0)
    assert.equal(
      await dialog()
        .getByText('9.007.199.254.740.993,25 ₫', { exact: true })
        .count(),
      1,
    )
    assert.equal(
      await dialog()
        .getByRole('figure', { name: 'Giá trị chính xác' })
        .getByRole('radio', { name: 'Biểu đồ', exact: true })
        .count(),
      0,
    )
    await figure().getByRole('radio', { name: 'Biểu đồ', exact: true }).click()
    await figure()
      .getByRole('combobox', { name: 'Chỉ số', exact: true })
      .click()
    await page
      .getByRole('option', { name: 'Tồn kho hiện tại', exact: true })
      .click()
    await figure()
      .getByRole('radio', { name: 'Dạng đường', exact: true })
      .click()
    await screenshot('compact-chart')
    await dialog().getByRole('button', { name: 'Mở rộng', exact: true }).click()
    assert.equal(Math.round((await insideViewport()).width), 1100)
    assert.equal(
      await figure()
        .getByRole('radio', { name: 'Dạng đường' })
        .getAttribute('aria-checked'),
      'true',
    )
    assert.equal(
      await figure().getByRole('combobox', { name: 'Chỉ số' }).innerText(),
      'Tồn kho hiện tại',
    )
    assert.equal(
      await dialog()
        .locator('.assistant-workspace')
        .evaluate(
          (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length,
        ),
      2,
    )
    assert.equal(
      await dialog().locator('.assistant-transcript figure').count(),
      0,
    )
    assert.equal(
      await dialog()
        .locator('[data-assistant-result-workspace] figure')
        .count(),
      3,
    )
    await figure().getByRole('combobox', { name: 'Chỉ số' }).click()
    const menu = page.getByRole('listbox')
    await menu.waitFor()
    const menuLayer = await menu.evaluate((element) =>
      Number(getComputedStyle(element).zIndex),
    )
    const chatLayer = await dialog()
      .locator('..')
      .evaluate((element) => Number(getComputedStyle(element).zIndex))
    assert(
      menuLayer > chatLayer,
      `Metric dropdown is behind the chat panel (${menuLayer} <= ${chatLayer})`,
    )
    await page
      .getByRole('option', { name: 'Dư nợ hiện tại', exact: true })
      .click()
    assert.equal(
      await figure().getByRole('combobox', { name: 'Chỉ số' }).innerText(),
      'Dư nợ hiện tại',
    )
    await figure().getByRole('combobox', { name: 'Chỉ số' }).click()
    await page
      .getByRole('option', { name: 'Tồn kho hiện tại', exact: true })
      .click()
    await figure().getByRole('combobox', { name: 'Chỉ số' }).click()
    await page.keyboard.press('Escape')
    assert(
      await dialog().isVisible(),
      'Escape on metric selector closed the assistant',
    )
    await screenshot('expanded-light')
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await screenshot('expanded-dark')
    await dialog().getByRole('button', { name: 'Thu gọn', exact: true }).click()
    assert.equal(
      await figure()
        .getByRole('radio', { name: 'Dạng đường' })
        .getAttribute('aria-checked'),
      'true',
    )

    await dialog()
      .getByRole('button', { name: 'Linh vật', exact: true })
      .click()
    const picker = page.getByRole('radiogroup', {
      name: 'Linh vật',
      exact: true,
    })
    for (const [name, variant] of [
      ['Robot', 'robot'],
      ['Mèo', 'cat'],
      ['Cáo', 'fox'],
      ['Cú', 'owl'],
    ]) {
      await picker.getByRole('radio', { name, exact: true }).click()
      assert.equal(
        await dialog()
          .locator('header [data-mood][data-variant]')
          .getAttribute('data-variant'),
        variant,
      )
      await screenshot(`mascot-${variant}`)
    }
    await page.getByRole('switch', { name: 'Hiệu ứng', exact: true }).click()
    assert.equal(await dialog().getAttribute('data-effects'), 'false')
    await page.keyboard.press('Escape')
    assert(
      await dialog().isVisible(),
      'Escape on appearance picker closed the assistant',
    )
    assert.deepEqual(
      await page.evaluate(() =>
        JSON.parse(localStorage.getItem('agentra-assistant-appearance')),
      ),
      { mascot: 'owl', effects: false },
    )
    await page.reload()
    await page.getByRole('button', { name: 'Mở trợ lý Agentra' }).click()
    assert.equal(
      await dialog()
        .locator('header [data-mood][data-variant]')
        .getAttribute('data-variant'),
      'owl',
    )
    await ask()

    for (const width of [1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await dialog()
        .getByRole('button', { name: 'Mở rộng', exact: true })
        .click()
      await insideViewport()
      if (width < 800) {
        await dialog()
          .getByRole('button', { name: /Dữ liệu/ })
          .click()
        assert(await figure().isVisible())
        assert.equal(
          await dialog()
            .getByRole('textbox', { name: 'Câu hỏi cho trợ lý' })
            .isVisible(),
          false,
        )
        await screenshot(`expanded-data-${width}`)
        await dialog()
          .getByRole('button', { name: 'Hội thoại', exact: true })
          .click()
      }
      assert(
        await dialog()
          .getByRole('textbox', { name: 'Câu hỏi cho trợ lý' })
          .isVisible(),
      )
      await screenshot(`expanded-${width}`)
      await dialog()
        .getByRole('button', { name: 'Thu gọn', exact: true })
        .click()
      await insideViewport()
      await screenshot(`compact-${width}`)
    }
    // Actual CSS motion checks: events are finite and idle has no active animations.
    await page.setViewportSize({ width: 1440, height: 1000 })
    await dialog()
      .getByRole('button', { name: 'Linh vật', exact: true })
      .click()
    await page.getByRole('switch', { name: 'Hiệu ứng', exact: true }).click()
    await picker.getByRole('radio', { name: 'Mèo', exact: true }).click()
    const hand = picker.locator('[data-variant="cat"] [class*="hand"]')
    assert.equal(
      await hand.evaluate((el) => getComputedStyle(el).animationIterationCount),
      '1',
    )
    await page.emulateMedia({ reducedMotion: 'reduce' })
    assert.equal(
      await hand.evaluate((el) => getComputedStyle(el).animationName),
      'none',
    )
    await page.keyboard.press('Escape')
    await dialog().getByRole('button', { name: 'Đóng', exact: true }).click()
    await page.getByRole('button', { name: 'Mở trợ lý Agentra' }).waitFor()
    assert.equal(
      await page
        .getByTestId('assistant-companion')
        .evaluate(
          (el) =>
            el
              .getAnimations({ subtree: true })
              .filter((a) => a.playState === 'running').length,
        ),
      0,
    )

    await page.goto(`${base}/profile`)
    await page.getByRole('tab', { name: 'Giao diện', exact: true }).click()
    assert.equal(
      await page
        .getByRole('radio', { name: 'Mèo', exact: true })
        .getAttribute('aria-checked'),
      'true',
    )
    await page.getByRole('switch', { name: /Hiện trợ lý ảo/ }).click()
    assert.equal(await page.getByTestId('assistant-companion').count(), 0)
    await page.getByRole('radio', { name: 'Cáo', exact: true }).click()
    await page.getByRole('switch', { name: /Hiện trợ lý ảo/ }).click()
    assert.equal(
      await page
        .getByTestId('assistant-companion')
        .locator('[data-variant]')
        .getAttribute('data-variant'),
      'fox',
    )
    await screenshot('profile-appearance')
    permissions = ['debt.read']
    await page.reload()
    await page.getByRole('button', { name: 'Mở trợ lý Agentra' }).click()
    await ask()
    assert.equal(
      await dialog()
        .getByRole('link', { name: /Mở dữ liệu nguồn/ })
        .count(),
      0,
    )
    permissions = []
    await page.reload()
    await page.getByRole('tab', { name: 'Giao diện', exact: true }).click()
    assert.equal(
      await page.getByRole('radiogroup', { name: 'Linh vật' }).count(),
      0,
    )
    assert.equal(await page.getByTestId('assistant-companion').count(), 0)
    assert.deepEqual(writes, [], 'Unexpected business mutation')
    assert.deepEqual(errors, [], 'Browser runtime error')
    console.log(
      'PASS: mocked chat; 480/1100px layouts; independent results; metric/style persistence; exact unsafe money/table-only; inert text; source permission; all mascots/persistence/profile; finite/reduced/idle motion; 1024/768/390/320px layouts. Screenshots:',
      output,
    )
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
