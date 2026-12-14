import { chromium } from 'playwright'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `导航保持部门-${suffix}`
const employeeName = `导航保持员工-${suffix}`
let cookie = ''
let departmentId = null
let employeeId = null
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
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const employee = await api('/api/admin/employees', {
  method: 'POST',
  body: JSON.stringify({ username: `navkeep${suffix}`, displayName: employeeName, employeeNo: `NV-${suffix}`, departmentId, password: 'NavKeep123' }),
})
employeeId = employee.body.data.id

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')

  await page.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
  await page.waitForSelector('.module-nav-toolbox')
  const initialModule = (await page.locator('.module-nav-toolbox .module-item.is-active').innerText()).trim()
  const accountRow = page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first()
  await accountRow.waitFor({ timeout: 10000 })
  await accountRow.click()
  await page.waitForTimeout(300)

  assert((await page.locator('.primary-tab.is-active').innerText()).includes('工具箱'), '点击员工后一级导航不应跳到首页')
  assert((await page.locator('.module-nav-toolbox .module-item.is-active').innerText()).trim() === initialModule, '点击员工后当前工具箱模块不应改变')
  assert(await page.locator('.module-nav-toolbox').count() === 1, '点击员工后工具箱二级菜单不应消失')

  await page.locator('.module-nav-toolbox').getByRole('button', { name: '远程协助', exact: true }).click()
  await page.locator('.module-nav-toolbox .module-item.is-active', { hasText: '远程协助' }).waitFor({ timeout: 5000 })
  await accountRow.click()
  await page.waitForTimeout(300)
  assert((await page.locator('.primary-tab.is-active').innerText()).includes('工具箱'), '远程协助选择员工后一级导航不应跳到首页')
  assert((await page.locator('.module-nav-toolbox .module-item.is-active').innerText()).trim() === '远程协助', '远程协助选择员工后模块不应改变')
  assert(await page.locator('.basic-info-page').count() === 0, '远程协助选择员工后不应跳回基本信息')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ toolboxSelectionStable: true, remoteAssistanceSelectionStable: true, initialModule, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
