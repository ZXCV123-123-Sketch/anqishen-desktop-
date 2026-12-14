import { chromium } from 'playwright'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let originalConfig = null
let originalTenantName = ''
let originalSystemConfigRow = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const login = async (page) => {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(450)
  await page.locator('.login-input input').nth(0).fill('admin')
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
}
try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(adminLogin.status === 200, '管理员登录失败')
  originalTenantName = db.prepare("SELECT name FROM tenants WHERE id = 'company'").get()?.name || ''
  originalSystemConfigRow = db.prepare("SELECT value, updated_at FROM system_settings WHERE id = 'system-config'").get() || null
  const current = await api('/api/system-config')
  originalConfig = current.body.data.config
  const companyName = `UI系统配置公司-${suffix}`
  const systemName = `UI-KJZS-${suffix}`
  const subtitle = `UI系统副标题-${suffix}`
  const loginNotice = `UI登录公告-${suffix}`
  const supportEmail = `support-ui-${suffix}@example.com`

  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const adminContext = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
    const adminPage = await adminContext.newPage()
    adminPage.on('pageerror', (error) => errors.push(`admin: ${error.message}`))
    adminPage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401') && !message.text().includes('400')) errors.push(`admin console: ${message.text()}`) })
    await login(adminPage)
    await adminPage.waitForSelector('.app-shell')
    await adminPage.locator('.primary-nav').getByRole('button', { name: '系统管理', exact: true }).click()
    await adminPage.locator('.module-nav-system').getByRole('button', { name: '系统配置', exact: true }).click()
    await adminPage.waitForSelector('.system-config-page')
    await adminPage.locator('.system-config-card').first().waitFor({ timeout: 10000 })
    assert(await adminPage.locator('.system-config-stats article').count() === 4, '系统配置概况卡片数量不正确')

    const field = (label) => adminPage.locator('.system-config-form-grid label', { hasText: label }).locator('input, textarea').first()
    await field('公司名称').fill(companyName)
    await field('系统名称').fill(systemName)
    await field('登录页副标题').fill(subtitle)
    await field('登录页公告').fill(loginNotice)
    await field('技术支持邮箱').fill('invalid-email')
    await adminPage.getByRole('button', { name: '保存配置', exact: true }).click()
    await adminPage.locator('.system-config-error', { hasText: '邮箱格式不正确' }).waitFor({ timeout: 5000 })
    await field('技术支持邮箱').fill(supportEmail)
    await field('技术支持电话').fill('400-123-4567')
    await field('终端在线超时').fill('120')
    await field('操作日志保留').fill('3650')
    await field('登录审计保留').fill('3650')
    await adminPage.getByRole('button', { name: '保存配置', exact: true }).click()
    await adminPage.waitForTimeout(800)
    const savedConfig = await api('/api/system-config')
    assert(savedConfig.body.data.config.companyName === companyName && savedConfig.body.data.config.systemName === systemName, '页面保存后系统配置没有写入接口')
    await adminPage.screenshot({ path: 'test-results/system-config-page.png' })

    await adminPage.locator('.system-config-maintenance').getByRole('button', { name: '清理操作日志', exact: true }).click()
    await adminPage.locator('.system-config-cleanup-confirm').getByRole('button', { name: '确认清理', exact: true }).click()
    await adminPage.locator('.system-config-cleanup-confirm').waitFor({ state: 'detached', timeout: 5000 })

    const publicConfig = await api('/api/public/system-config', {}, '')
    assert(publicConfig.body.data.companyName === companyName && publicConfig.body.data.systemName === systemName, '公开系统配置没有保存')

    const loginContext = await browser.newContext({ viewport: { width: 1400, height: 900 } })
    const publicPage = await loginContext.newPage()
    publicPage.on('pageerror', (error) => errors.push(`login: ${error.message}`))
    await publicPage.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
    await publicPage.locator('.login-brand strong', { hasText: systemName }).waitFor({ timeout: 5000 })
    await publicPage.locator('.login-card h2', { hasText: `登录${systemName}平台` }).waitFor({ timeout: 5000 })
    await publicPage.locator('.login-card-head p', { hasText: loginNotice }).waitFor({ timeout: 5000 })
    assert((await publicPage.locator('.login-card-footer').innerText()).includes(supportEmail), '登录页没有展示技术支持邮箱')
    await publicPage.screenshot({ path: 'test-results/system-config-login-preview.png' })
    await loginContext.close()
    await adminContext.close()
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ systemConfigLoaded: true, validation: true, save: true, cleanup: true, publicBrand: true, loginNotice: true, supportContact: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  if (originalTenantName) db.prepare("UPDATE tenants SET name = ? WHERE id = 'company'").run(originalTenantName)
  if (originalSystemConfigRow) {
    db.prepare("INSERT INTO system_settings (id, value, updated_at) VALUES ('system-config', ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").run(originalSystemConfigRow.value, originalSystemConfigRow.updated_at)
  } else {
    db.prepare("DELETE FROM system_settings WHERE id = 'system-config'").run()
  }
}
