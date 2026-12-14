import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `远程文件工作区-${suffix}`
const employeeName = `远程员工-${suffix}`
const username = `remote${suffix}`
const password = 'RemoteFile123'
const deviceName = `远程电脑-${suffix}`
let adminCookie = ''
let employeeCookie = ''
let departmentId = null
let employeeId = null
let deviceId = null

const parseCookie = (response) => response.headers.getSetCookie?.()[0]?.split(';')[0] || ''
const request = async (url, options = {}, cookie = adminCookie) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const loginResponse = await fetch(`${base}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' }),
})
adminCookie = parseCookie(loginResponse)
assert(adminCookie, '管理员登录失败')

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  departmentId = department.body?.data?.id
  assert(departmentId, `创建测试岗位失败：${department.status}`)

  const device = await request('/api/devices', {
    method: 'POST',
    body: JSON.stringify({ name: deviceName, departmentId, ip: '10.250.0.20', os: 'Windows 11', online: true }),
  })
  deviceId = device.body?.data?.id
  assert(deviceId, `创建测试设备失败：${device.status}`)

  const employee = await request('/api/admin/employees', {
    method: 'POST',
    body: JSON.stringify({ username, displayName: employeeName, employeeNo: `REMOTE-${suffix}`, departmentId, password }),
  })
  employeeId = employee.body?.data?.id
  assert(employeeId, `创建测试员工失败：${employee.status}`)

  const employeeLogin = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  employeeCookie = parseCookie(employeeLogin)
  assert(employeeCookie, '测试员工登录失败')
  const presence = await request('/api/presence/heartbeat', { method: 'POST', body: JSON.stringify({ deviceId }) }, employeeCookie)
  assert(presence.status === 200, `设置员工当前电脑失败：${presence.status}`)

  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401') && !message.text().includes('409')) errors.push(message.text())
  })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')

  const employeeRow = page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first()
  await employeeRow.waitFor({ timeout: 12000 })
  const departmentRow = page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first()
  await departmentRow.waitFor()
  await departmentRow.click()

  await page.getByRole('button', { name: '远程文件', exact: true }).click()
  await page.locator('.workspace-state.is-empty', { hasText: '请先在左侧选择' }).waitFor({ timeout: 8000 })
  assert(await page.locator('.department-page').count() === 0, '远程文件未选择员工时仍错误展示部门列表')

  await employeeRow.click()
  const panel = page.locator('.remote-file-manager.is-embedded')
  await panel.waitFor({ timeout: 10000 })
  assert((await panel.innerText()).includes(employeeName), '选择员工后远程文件没有使用当前员工')
  assert((await panel.innerText()).includes(deviceName), '远程文件没有显示员工当前电脑')
  assert((await page.locator('.module-item.is-active').innerText()).includes('远程文件'), '远程文件二级标签未保持选中')
  await panel.getByText('正在加载目录...').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/remote-file-workspace.png' })

  await page.getByRole('button', { name: '终端画像', exact: true }).click()
  await page.waitForSelector('.terminal-portrait-page')
  await employeeRow.click()
  await page.waitForSelector('.terminal-portrait-page')
  assert((await page.locator('.terminal-portrait-page').innerText()).includes(employeeName), '终端画像切换员工后没有保持当前模块')

  await page.getByRole('button', { name: '时间画像', exact: true }).click()
  await page.waitForSelector('.portrait')
  await employeeRow.click()
  await page.waitForSelector('.portrait')
  assert((await page.locator('.portrait-title').innerText()).includes(employeeName), '时间画像切换员工后没有展示当前员工')

  await page.getByRole('button', { name: '远程协助', exact: true }).click()
  await page.locator('.workspace-state.is-empty', { hasText: '功能尚未接入' }).waitFor({ timeout: 8000 })
  assert(await page.locator('.department-page').count() === 0, '未接入模块仍错误展示部门列表')
  await page.screenshot({ path: 'test-results/home-module-placeholder.png' })

  await page.getByRole('button', { name: '终端信息', exact: true }).click()
  await page.getByRole('button', { name: '窗口列表', exact: true }).click()
  await page.locator('.workspace-state.is-empty', { hasText: '「窗口列表」功能尚未接入' }).waitFor({ timeout: 8000 })
  assert(await page.locator('.department-page').count() === 0, '非首页未接入模块仍错误展示部门列表')

  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    remoteFileRequiresEmployee: true,
    remoteFileUsesSelectedEmployee: true,
    remoteFileTabKeepsSelection: true,
    terminalPortraitKeepsEmployee: true,
    timePortraitKeepsEmployee: true,
    otherHomeModulesDoNotShowDepartmentPage: true,
    nonHomeModulesUsePlaceholder: true,
    errors,
  }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await request(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await request(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await request(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
