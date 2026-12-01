const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')

// All APIs are fixtures. Account edits never reach the real backend/database.
const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
const output = process.env.E2E_OUTPUT || path.join(process.env.TEMP, 'kilo')
const operator = {
  id: '999',
  fullName: 'Fixture Operator',
  email: 'operator@example.test',
  groupId: 1,
  groupName: 'Quản lý',
  groupCode: 'MGR',
  status: 'ACTIVE',
  createdAt: '2026-06-01T00:00:00Z',
  updatedAt: '2026-06-01T00:00:00Z',
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    for (const language of ['vi', 'en']) {
      for (const hints of ['on', 'off']) {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 1000 },
          reducedMotion: 'reduce',
        })
        const page = await context.newPage()
        const errors = []
        const writes = []
        const unexpected = []
        let account = {
          id: '1',
          fullName: 'Người dùng mẫu',
          email: 'account@example.test',
          groupId: 1,
          groupName: 'Quản lý',
          status: 'ACTIVE',
        }
        page.on('pageerror', (error) => errors.push(error.message))
        await page.addInitScript(
          ({ language, hints }) => {
            localStorage.setItem('agentra-locale', language)
            localStorage.setItem('agentra-next-step-hints', hints)
            sessionStorage.setItem('agentra-assistant-greeted', '1')
          },
          { language, hints },
        )
        await page.route('**/api/**', async (route) => {
          const request = route.request()
          const url = new URL(request.url())
          let body
          let etag
          if (/\/auth\/(login|refresh)$/.test(url.pathname))
            body = {
              user: operator,
              accessToken: 'fixture-only',
              refreshToken: 'fixture-refresh',
              tokenType: 'Bearer',
              expiresAt: '2099-12-01T00:00:00Z',
              refreshExpiresAt: '2099-12-02T00:00:00Z',
            }
          else if (url.pathname.endsWith('/auth/me'))
            body = { user: operator, allowedFunctions: ['users.manage'] }
          else if (url.pathname.endsWith('/users/1')) {
            if (request.method() === 'PATCH') {
              writes.push({
                path: url.pathname,
                body: request.postDataJSON(),
                ifMatch: request.headers()['if-match'],
              })
              account = { ...account, ...request.postDataJSON() }
            }
            body = account
            etag = '"u1"'
          } else if (url.pathname.endsWith('/users'))
            body = {
              items: [account],
              pagination: { limit: 25, hasMore: false, nextCursor: null },
            }
          else if (url.pathname.endsWith('/user-groups/1'))
            body = { id: 1, code: 'MGR', name: 'Quản lý', status: 'ACTIVE' }
          else {
            unexpected.push(`${request.method()} ${url.pathname}`)
            return route.fulfill({
              status: 404,
              json: {
                code: 'FIXTURE_NO_ENDPOINT',
                message: 'No live backend request permitted',
              },
            })
          }
          return route.fulfill({
            status: 200,
            json: body,
            headers: etag ? { ETag: etag } : {},
          })
        })
        await page.goto(`${base}/login`)
        await page.fill('#login-email', 'operator@example.test')
        await page.fill('#login-password', 'fixture-only')
        await page.click('button[type="submit"]')
        await page.waitForURL(`${base}/`)
        await page.goto(`${base}/users`, { waitUntil: 'networkidle' })
        const english = language === 'en'
        await page
          .getByRole('button', {
            name: english ? 'Details' : 'Chi tiết',
            exact: true,
          })
          .click()
        const dialog = page.getByRole('dialog')
        await dialog.waitFor()
        await dialog
          .getByRole('textbox', { name: english ? /^Full name/ : /^Họ tên/ })
          .fill('Người dùng đã cập nhật')
        await dialog
          .getByRole('button', {
            name: english ? 'Save changes' : 'Lưu thay đổi',
            exact: true,
          })
          .click()
        await dialog.waitFor({ state: 'hidden' })
        await page
          .getByRole('cell', { name: 'Người dùng đã cập nhật', exact: true })
          .waitFor()
        const message = english ? 'Changes saved.' : 'Đã lưu thay đổi.'
        await page
          .locator('[data-sonner-toast]')
          .getByText(message, { exact: true })
          .waitFor()
        assert.equal(
          await page
            .getByRole('main')
            .getByText(message, { exact: true })
            .count(),
          0,
          'Success is still duplicated inside the page',
        )
        assert.equal(
          await page
            .locator('[data-sonner-toast]')
            .filter({ hasText: message })
            .count(),
          1,
          'Save emitted duplicate success toasts',
        )
        assert.equal(
          await page.getByRole('main').locator('[data-slot="alert"]').count(),
          0,
          'Saved page contains a green notification strip',
        )
        await page.screenshot({
          path: path.join(output, `account-toast-${language}-${hints}.png`),
          fullPage: true,
        })
        await page.setViewportSize({ width: 320, height: 900 })
        await page.waitForFunction(
          () => document.documentElement.scrollWidth <= innerWidth,
          null,
          { timeout: 5000 },
        )
        assert.equal(writes.length, 1)
        assert.equal(writes[0].ifMatch, '"u1"')
        assert.equal(writes[0].body.fullName, 'Người dùng đã cập nhật')
        assert.deepEqual(errors, [])
        assert.deepEqual(unexpected, [])
        console.log(
          `PASS ${language}, hints ${hints}: one account PATCH with original ETag; exactly one toast; no success strip; no overflow; APIs fully intercepted`,
        )
        await context.close()
      }
    }
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
