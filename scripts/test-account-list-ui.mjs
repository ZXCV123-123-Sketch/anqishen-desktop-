import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `账户列表部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `account-list-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.14-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `账户员工-${suffix}`
const username = `accountlist${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `AL-${suffix}`, departmentId, password: 'AccountList123' }) })
employeeId = employee.body.data.id
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'AccountList123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'account-list') {
        const result = {
          capturedAt: new Date().toISOString(), platform: 'windows', totalCount: 2, truncated: false,
          accounts: [
            { name: 'luowei', displayName: '罗威', accountType: 'local', enabled: true, administrator: true, domain: 'CORP', computer: 'PC-001', groups: ['Administrators', 'Users'], lastLogin: '2026-12-04T09:20:00+08:00', source: 'Windows 本地账户', description: '管理员账户' },
            { name: 'guest', displayName: '来宾账户', accountType: 'local', enabled: false, administrator: false, domain: 'CORP', computer: 'PC-001', groups: ['Guests'], lastLogin: '', source: 'Windows 本地账户', description: '来宾账户' },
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
  await page.locator('.module-nav').getByRole('button', { name: '账户列表', exact: true }).click()
  await page.waitForSelector('.account-list-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.account-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  const text = await page.locator('.account-list-page').innerText()
  assert(text.includes('luowei') && text.includes('guest'), '账户列表未展示账户')
  assert(text.includes('管理员账户') && text.includes('已启用') && text.includes('已禁用'), '账户列表未展示权限或状态')
  assert(text.includes('Administrators') && text.includes('Users') && text.includes('Guests'), '账户列表未展示所属组')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/account-list.png' })
  const search = page.locator('.account-list-toolbar input')
  await search.fill('guest')
  await page.waitForTimeout(300)
  assert(await page.locator('.account-list-row:not(.is-head)').count() === 1, '账户列表搜索过滤失败')
  assert((await page.locator('.account-list-row:not(.is-head)').first().innerText()).includes('已禁用'), '账户搜索结果不正确')
  await search.fill('')
  await page.getByRole('button', { name: '刷新' }).click()
  await page.locator('.account-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, accountData: true, administratorState: true, groups: true, searchFilter: true, refresh: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}