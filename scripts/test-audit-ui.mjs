import { chromium } from 'playwright'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const username = `audit${suffix}`
const displayName = `审计菜单管理员-${suffix}`
const password = 'AuditMenu123'
let cookie = ''

const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const created = await api('/api/admin/users', {
  method: 'POST',
  body: JSON.stringify({ username, displayName, role: 'admin', password }),
})
const adminId = created.body.data.id
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
const attachErrors = (page) => {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
}

try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  attachErrors(page)
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.getByRole('button', { name: '系统管理', exact: true }).click()
  await page.locator('.module-nav-system .module-item', { hasText: '操作日志' }).click()
  await page.waitForSelector('.audit-log-page')
  await page.waitForSelector('.audit-table-row')
  assert(await page.locator('.audit-table-row').count() > 0, '操作日志列表为空')
  await page.getByRole('button', { name: '登录审计', exact: true }).click()
  await page.waitForTimeout(400)
  assert(await page.locator('.audit-table-row').count() > 0, '登录审计筛选没有数据')
  assert(await page.locator('.audit-type.login').count() > 0, '登录审计筛选结果不正确')

  await page.locator('.audit-search input').fill('admin')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await page.waitForTimeout(400)
  assert(await page.locator('.audit-table-row').count() > 0, '审计日志关键字搜索失败')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 CSV' }).click()
  const download = await downloadPromise
  assert(download.suggestedFilename().startsWith('操作日志-'), '审计日志导出文件名不正确')

  const operatorPage = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  attachErrors(operatorPage)
  await operatorPage.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await operatorPage.waitForTimeout(500)
  await operatorPage.locator('.login-input input').nth(0).fill(username)
  await operatorPage.locator('.login-input input').nth(1).fill(password)
  await operatorPage.locator('.login-submit').click()
  await operatorPage.waitForSelector('.app-shell')
  await operatorPage.getByRole('button', { name: '系统管理', exact: true }).click()
  await operatorPage.waitForSelector('.module-nav-system')
  assert(await operatorPage.locator('.module-nav-system .module-item', { hasText: '账户管理' }).count() === 0, '普通管理员仍能看到账户管理菜单')
  assert(await operatorPage.locator('.module-nav-system .module-item', { hasText: '操作日志' }).count() === 1, '有审计权限的管理员看不到操作日志菜单')
  await operatorPage.locator('.module-nav-system .module-item', { hasText: '操作日志' }).click()
  await operatorPage.waitForSelector('.audit-log-page')

  await api('/api/admin/roles/admin', {
    method: 'PATCH', body: JSON.stringify({ permissions: ['organization:manage', 'client:manage', 'agent:manage'] }),
  })
  const operatorLoginResponse = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
  })
  const operatorCookie = operatorLoginResponse.headers.getSetCookie?.()[0]?.split(';')[0]
  const denied = await fetch(`${base}/api/audit/logs`, { headers: { Cookie: operatorCookie } })
  assert(denied.status === 403, '取消审计权限后接口没有拒绝访问')
  const restrictedPage = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  attachErrors(restrictedPage)
  await restrictedPage.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await restrictedPage.waitForTimeout(500)
  await restrictedPage.locator('.login-input input').nth(0).fill(username)
  await restrictedPage.locator('.login-input input').nth(1).fill(password)
  await restrictedPage.locator('.login-submit').click()
  await restrictedPage.waitForSelector('.app-shell')
  await restrictedPage.getByRole('button', { name: '系统管理', exact: true }).click()
  await restrictedPage.waitForSelector('.module-nav-system')
  assert(await restrictedPage.locator('.module-nav-system .module-item', { hasText: '操作日志' }).count() === 0, '取消权限后操作日志菜单仍然显示')

  console.log(JSON.stringify({
    auditPage: true,
    loginTab: true,
    keywordSearch: true,
    export: download.suggestedFilename(),
    sensitiveMenuHiddenForAdmin: true,
    auditMenuShownWithPermission: true,
    auditMenuHiddenAfterPermissionRemoved: true,
    backendPermissionDenied: denied.status,
    errors,
  }, null, 2))
  assert(errors.length === 0, `页面运行错误：${errors.join(' | ')}`)
} finally {
  await browser.close()
  await api('/api/admin/roles/admin', {
    method: 'PATCH', body: JSON.stringify({ permissions: ['organization:manage', 'client:manage', 'agent:manage', 'employee:manage', 'audit:view'] }),
  }).catch(() => {})
  if (adminId) await api(`/api/admin/users/${adminId}`, { method: 'DELETE' }).catch(() => {})
}