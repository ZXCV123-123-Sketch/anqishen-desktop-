import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `终端远程文件部门-${suffix}`
const employeeName = `终端远程员工-${suffix}`
const username = `terminalremote${suffix}`
const password = 'TerminalRemote123'
const deviceName = `终端远程电脑-${suffix}`
let cookie = ''
let departmentId = null
let employeeId = null
let deviceId = null
const api = async (url, options = {}, useAdmin = true) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(useAdmin && cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const device = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: deviceName, departmentId, ip: '10.251.0.20', os: 'Windows 11', online: true }) })
deviceId = device.body.data.id
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `TR-${suffix}`, departmentId, password }) })
employeeId = employee.body.data.id
const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401') && !message.text().includes('409')) errors.push(message.text()) })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.locator('.primary-nav').getByRole('button', { name: '终端信息', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '远程文件', exact: true }).click()
  await page.locator('.workspace-state.is-empty', { hasText: '请先在左侧选择' }).waitFor({ timeout: 8000 })
  const employeeRow = page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first()
  await employeeRow.waitFor({ timeout: 10000 })
  await employeeRow.click()
  const panel = page.locator('.remote-file-manager.is-embedded')
  await panel.waitFor({ timeout: 10000 })
  const text = await panel.innerText()
  assert(text.includes(employeeName), '终端远程文件未显示当前员工')
  assert(text.includes(deviceName), '终端远程文件未显示当前电脑')
  assert((await page.locator('.module-item.is-active').innerText()).includes('远程文件'), '终端远程文件二级菜单未保持选中')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/terminal-remote-file.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ terminalRouteLoaded: true, emptySelectionState: true, employeeBound: true, deviceBound: true, activeMenu: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}