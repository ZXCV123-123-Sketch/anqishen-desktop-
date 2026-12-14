import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `启动项部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `startup-list-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.14-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `启动员工-${suffix}`
const username = `startuplist${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `ST-${suffix}`, departmentId, password: 'StartupList123' }) })
employeeId = employee.body.data.id
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'StartupList123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'startup-list') {
        const result = {
          capturedAt: new Date().toISOString(), platform: 'windows', totalCount: 3, truncated: false,
          items: [
            { name: '企业微信', command: 'C:\\Program Files\\WXWork\\WXWork.exe --autostart', location: 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', source: '注册表 Run / 64 位', scope: 'user', user: 'CORP\\luowei', enabled: true },
            { name: 'Windows Update', command: 'C:\\Windows\\System32\\UsoClient.exe StartScan', location: 'HKEY_LOCAL_MACHINE\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', source: '注册表 Run / 64 位', scope: 'machine', user: '所有用户', enabled: false },
            { name: '云盘同步', command: 'C:\\Users\\luowei\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\CloudDrive.lnk', location: 'C:\\Users\\luowei\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup', source: '启动文件夹', scope: 'user', user: 'CORP\\luowei', enabled: true },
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
  await page.locator('.module-nav').getByRole('button', { name: '启动项', exact: true }).click()
  await page.waitForSelector('.startup-list-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.startup-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  const text = await page.locator('.startup-list-page').innerText()
  assert(text.includes('企业微信') && text.includes('Windows Update') && text.includes('云盘同步'), '启动项列表未展示启动项')
  assert(text.includes('已启用') && text.includes('已禁用'), '启动项列表未展示启用状态')
  assert(text.includes('当前用户') && text.includes('所有用户'), '启动项列表未展示作用范围')
  assert(text.includes('注册表 Run') && text.includes('启动文件夹'), '启动项列表未展示来源')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/startup-list.png' })
  const search = page.locator('.startup-list-toolbar input')
  await search.fill('Windows Update')
  await page.waitForTimeout(300)
  assert(await page.locator('.startup-list-row:not(.is-head)').count() === 1, '启动项搜索过滤失败')
  assert((await page.locator('.startup-list-row:not(.is-head)').first().innerText()).includes('已禁用'), '启动项搜索结果不正确')
  await search.fill('')
  await page.getByRole('button', { name: '刷新' }).click()
  await page.locator('.startup-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, startupData: true, enabledState: true, scopeAndSource: true, searchFilter: true, refresh: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
