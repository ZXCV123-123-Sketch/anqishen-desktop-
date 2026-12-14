import { chromium } from 'playwright'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let originalLicenseRow = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  originalLicenseRow = db.prepare("SELECT value, updated_at FROM system_settings WHERE id = 'system-license'").get() || null
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const initial = await api('/api/system-license')
  const organization = `UI授权单位-${suffix}`
  const licenseKey = `UI-LICENSE-${suffix}-PROFESSIONAL`
  const maxDevices = initial.body.data.usage.used + 20
  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(450)
    await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
    await page.locator('.login-submit').click()
    await page.waitForSelector('.app-shell')
    await page.locator('.primary-nav').getByRole('button', { name: '系统管理', exact: true }).click()
    await page.locator('.module-nav-system').getByRole('button', { name: '系统授权', exact: true }).click()
    await page.waitForSelector('.system-license-page')
    await page.locator('.system-license-banner').waitFor({ timeout: 10000 })
    assert(await page.locator('.system-license-seat-summary > div').count() === 3, '授权席位概况不完整')
    await page.locator('.system-license-form label', { hasText: '授权单位' }).locator('input').fill(organization)
    await page.locator('.system-license-form label', { hasText: '授权码' }).locator('input').fill(licenseKey)
    await page.locator('.system-license-form label', { hasText: '授权版本' }).locator('select').selectOption('professional')
    await page.locator('.system-license-form label', { hasText: '授权终端数' }).locator('input').fill(String(maxDevices))
    const future = new Date(Date.now() + 730 * 86400000)
    const futureLocal = new Date(future.getTime() - future.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    await page.locator('.system-license-form input[type=datetime-local]').fill(futureLocal)
    await page.getByRole('button', { name: '保存授权', exact: true }).click()
    await page.locator('.system-license-notice', { hasText: '系统授权已更新并立即生效' }).waitFor({ timeout: 5000 })
    const updated = await api('/api/system-license')
    assert(updated.body.data.license.organization === organization && updated.body.data.license.edition === 'professional', '授权没有保存到接口')
    assert(updated.body.data.license.maxDevices === maxDevices, '授权终端数没有保存')
    await page.screenshot({ path: 'test-results/system-license-page.png' })
    await context.close()
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ licensePageLoaded: true, seatSummary: true, licenseSaved: true, edition: true, organization: true, maxDevices: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  if (originalLicenseRow) db.prepare("INSERT INTO system_settings (id, value, updated_at) VALUES ('system-license', ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").run(originalLicenseRow.value, originalLicenseRow.updated_at)
  else db.prepare("DELETE FROM system_settings WHERE id = 'system-license'").run()
}