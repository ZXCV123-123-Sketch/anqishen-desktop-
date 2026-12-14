import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `通信列表部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `communication-list-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.21-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `通信员工-${suffix}`
const username = `communication${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `CM-${suffix}`, departmentId, password: 'Communication123' }) })
employeeId = employee.body.data.id
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'Communication123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'communication-list') {
        const result = {
          capturedAt: new Date().toISOString(), platform: 'windows', totalCount: 3, truncated: false,
          connections: [
            { processName: 'chrome.exe', processPath: 'C:\\Program Files\\Google\\Chrome\\chrome.exe', pid: 4321, protocol: 'TCP', family: 'IPv4', localAddress: '192.168.1.20', localPort: 51500, remoteAddress: '142.250.72.14', remotePort: 443, status: 'ESTABLISHED' },
            { processName: 'svchost.exe', processPath: 'C:\\Windows\\System32\\svchost.exe', pid: 1024, protocol: 'TCP', family: 'IPv4', localAddress: '0.0.0.0', localPort: 135, remoteAddress: '', remotePort: 0, status: 'LISTEN' },
            { processName: 'dns.exe', processPath: 'C:\\Windows\\System32\\dns.exe', pid: 3000, protocol: 'UDP', family: 'IPv6', localAddress: '::', localPort: 53, remoteAddress: '', remotePort: 0, status: 'NONE' },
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
  await page.locator('.module-nav').getByRole('button', { name: '通信列表', exact: true }).click()
  await page.waitForSelector('.communication-list-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.communication-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  const text = await page.locator('.communication-list-page').innerText()
  assert(text.includes('chrome.exe') && text.includes('svchost.exe') && text.includes('dns.exe'), '通信列表未展示进程')
  assert(text.includes('192.168.1.20:51500') && text.includes('142.250.72.14:443'), '通信列表未展示本地或远程地址')
  assert(text.includes('已建立') && text.includes('监听中') && text.includes('UDP'), '通信列表未展示连接状态')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/communication-list.png' })
  const protocolFilter = page.locator('.communication-protocol-filter')
  await protocolFilter.selectOption('UDP')
  await page.waitForTimeout(300)
  assert(await page.locator('.communication-list-row:not(.is-head)').count() === 1, 'UDP 协议筛选失败')
  assert((await page.locator('.communication-list-row:not(.is-head)').first().innerText()).includes('dns.exe'), 'UDP 筛选结果不正确')
  await protocolFilter.selectOption('all')
  const statusFilter = page.locator('.communication-status-filter')
  await statusFilter.selectOption('ESTABLISHED')
  await page.waitForTimeout(300)
  assert(await page.locator('.communication-list-row:not(.is-head)').count() === 1, '已建立状态筛选失败')
  assert((await page.locator('.communication-list-row:not(.is-head)').first().innerText()).includes('chrome.exe'), '已建立筛选结果不正确')
  await statusFilter.selectOption('all')
  const search = page.locator('.communication-list-toolbar input')
  await search.fill('svchost')
  await page.waitForTimeout(300)
  assert(await page.locator('.communication-list-row:not(.is-head)').count() === 1, '通信列表搜索失败')
  await search.fill('')
  await page.getByRole('button', { name: '刷新' }).click()
  await page.locator('.communication-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, connections: true, addresses: true, protocolFilter: true, statusFilter: true, searchFilter: true, refresh: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}