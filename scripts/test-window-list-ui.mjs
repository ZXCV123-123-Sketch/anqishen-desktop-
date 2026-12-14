import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `窗口列表部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `window-list-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.9-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `窗口员工-${suffix}`
const username = `windowlist${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `WL-${suffix}`, departmentId, password: 'WindowList123' }) })
employeeId = employee.body.data.id
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'WindowList123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'window-list') {
        const result = {
          capturedAt: new Date().toISOString(),
          platform: 'windows',
          sessionLabel: 'Windows 会话 21',
          sessionId: 21,
          truncated: false,
          windows: [
            { handle: '0x1001', title: '季度报告 - Microsoft Excel', processName: 'EXCEL', processId: 4201, foreground: true, visible: true, x: 120, y: 80, width: 1280, height: 760, order: 1 },
            { handle: '0x1002', title: '项目群 - 企业微信', processName: 'WXWork', processId: 4202, foreground: false, visible: true, x: 180, y: 120, width: 1080, height: 700, order: 2 },
            { handle: '0x1003', title: 'ChatGPT - Microsoft Edge', processName: 'msedge', processId: 4203, foreground: false, visible: true, x: 240, y: 140, width: 1400, height: 860, order: 3 },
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
  await page.locator('.module-nav').getByRole('button', { name: '窗口列表', exact: true }).click()
  await page.waitForSelector('.window-list-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.getByText('季度报告 - Microsoft Excel', { exact: true }).waitFor({ timeout: 15000 })
  let text = await page.locator('.window-list-page').innerText()
  assert(text.includes('EXCEL') && text.includes('WXWork') && text.includes('4201') && text.includes('前台'), '窗口列表未展示窗口、进程、PID 或前台状态')
  const search = page.locator('.window-list-toolbar input')
  await search.fill('企业微信')
  await page.waitForTimeout(300)
  assert(await page.locator('.window-list-row:not(.is-head)').count() === 1, '窗口列表搜索过滤失败')
  assert((await page.locator('.window-list-row:not(.is-head)').first().innerText()).includes('WXWork'), '窗口列表搜索结果不正确')
  await search.fill('')
  await page.getByRole('button', { name: '刷新' }).click()
  await page.getByText('季度报告 - Microsoft Excel', { exact: true }).waitFor({ timeout: 15000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/window-list.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, windowData: true, processAndPid: true, foregroundState: true, searchFilter: true, refresh: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
