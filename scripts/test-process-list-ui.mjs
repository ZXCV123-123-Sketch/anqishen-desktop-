import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `进程列表部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `process-list-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.10-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `进程员工-${suffix}`
const username = `processlist${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `PL-${suffix}`, departmentId, password: 'ProcessList123' }) })
employeeId = employee.body.data.id
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'ProcessList123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'process-list') {
        const result = {
          capturedAt: new Date().toISOString(), platform: 'windows', totalProcessCount: 3, truncated: false,
          processes: [
            { pid: 1001, parentPid: 880, name: 'EXCEL.EXE', executable: 'C:\\Program Files\\Microsoft Office\\EXCEL.EXE', commandLine: 'EXCEL.EXE', username: 'CORP\\luowei', status: 'running', memoryBytes: 536870912, createdAt: new Date(Date.now() - 3600000).toISOString() },
            { pid: 1002, parentPid: 880, name: 'msedge.exe', executable: 'C:\\Program Files\\Microsoft\\Edge\\msedge.exe', commandLine: 'msedge.exe', username: 'CORP\\luowei', status: 'running', memoryBytes: 268435456, createdAt: new Date(Date.now() - 7200000).toISOString() },
            { pid: 1003, parentPid: 4, name: 'svchost.exe', executable: 'C:\\Windows\\System32\\svchost.exe', commandLine: 'svchost.exe -k netsvcs', username: 'SYSTEM', status: 'running', memoryBytes: 67108864, createdAt: new Date(Date.now() - 86400000).toISOString() },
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
  await page.locator('.module-nav').getByRole('button', { name: '进程列表', exact: true }).click()
  await page.waitForSelector('.process-list-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.getByText('EXCEL.EXE', { exact: true }).waitFor({ timeout: 15000 })
  let text = await page.locator('.process-list-page').innerText()
  assert(text.includes('EXCEL.EXE') && text.includes('1001') && text.includes('CORP\\luowei') && text.includes('512.0 MB'), '进程列表未展示进程、PID、用户或内存信息')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/process-list.png' })
  const search = page.locator('.process-list-toolbar input')
  await search.fill('msedge')
  await page.waitForTimeout(300)
  assert(await page.locator('.process-list-row:not(.is-head)').count() === 1, '进程列表搜索过滤失败')
  assert((await page.locator('.process-list-row:not(.is-head)').first().innerText()).includes('msedge.exe'), '进程列表搜索结果不正确')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, processData: true, pidAndUser: true, memory: true, searchFilter: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
