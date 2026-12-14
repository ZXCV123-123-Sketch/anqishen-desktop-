import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `设备列表部门-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
let employeeId = null
let running = true
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `device-list-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.16-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `设备员工-${suffix}`
const username = `devicelist${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `DL-${suffix}`, departmentId, password: 'DeviceList123' }) })
employeeId = employee.body.data.id
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'DeviceList123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'device-list') {
        const result = {
          capturedAt: new Date().toISOString(), platform: 'windows', totalCount: 2, truncated: false,
          devices: [
            { name: 'USB Composite Device', category: 'USB', manufacturer: 'Microsoft', status: 'OK', connectionType: 'USB', deviceId: 'USB\\VID_1234&PID_5678', driver: 'usbccgp', driverVersion: '10.0.26100.1', location: 'Port_#0001.Hub_#0001', source: 'Windows PnP', present: true },
            { name: 'Display Adapter', category: 'Display', manufacturer: 'Example Corp', status: 'Error', connectionType: 'PCI', deviceId: 'PCI\\VEN_1234&DEV_5678', driver: 'displaydriver', driverVersion: '1.0.0', location: 'PCI bus 1', source: 'Windows PnP', present: true },
          ],
        }
        await fetch(`${base}/api/agent/commands/${command.id}/result`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId, status: 'success', result }) })
      }
    } catch {}
    await sleep(250)
  }
})()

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
  await page.locator('.primary-nav').getByRole('button', { name: '终端信息', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '设备列表', exact: true }).click()
  await page.waitForSelector('.device-list-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.device-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  const text = await page.locator('.device-list-page').innerText()
  assert(text.includes('USB Composite Device') && text.includes('Display Adapter'), '设备列表未展示设备')
  assert(text.includes('正常') && text.includes('异常'), '设备列表未展示状态')
  assert(text.includes('USB') && text.includes('PCI'), '设备列表未展示连接方式')
  assert(text.includes('usbccgp') && text.includes('USB\\VID_1234&PID_5678'), '设备列表未展示驱动或设备 ID')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/device-list.png' })
  const search = page.locator('.device-list-toolbar input')
  await search.fill('Display Adapter')
  await page.waitForTimeout(300)
  assert(await page.locator('.device-list-row:not(.is-head)').count() === 1, '设备列表搜索过滤失败')
  assert((await page.locator('.device-list-row:not(.is-head)').first().innerText()).includes('异常'), '设备搜索结果不正确')
  await search.fill('')
  const statusFilter = page.locator('.device-status-filter')
  await statusFilter.selectOption('abnormal')
  await page.waitForTimeout(300)
  assert(await page.locator('.device-list-row:not(.is-head)').count() === 1, '异常状态筛选失败')
  assert((await page.locator('.device-list-row:not(.is-head)').first().innerText()).includes('Display Adapter'), '异常筛选结果不正确')
  await statusFilter.selectOption('normal')
  await page.waitForTimeout(300)
  assert(await page.locator('.device-list-row:not(.is-head)').count() === 1, '正常状态筛选失败')
  assert((await page.locator('.device-list-row:not(.is-head)').first().innerText()).includes('USB Composite Device'), '正常筛选结果不正确')
  await statusFilter.selectOption('all')
  await page.getByRole('button', { name: '刷新' }).click()
  await page.locator('.device-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, deviceData: true, status: true, connection: true, driverDeviceId: true, searchFilter: true, statusFilter: true, refresh: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}