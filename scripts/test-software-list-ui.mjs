import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `软件列表部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `software-list-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.15-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `软件员工-${suffix}`
const username = `softwarelist${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `SL-${suffix}`, departmentId, password: 'SoftwareList123' }) })
employeeId = employee.body.data.id
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'SoftwareList123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'software-list') {
        const result = {
          capturedAt: new Date().toISOString(), platform: 'windows', totalCount: 2, truncated: false,
          software: [
            { name: 'Visual Studio Code', version: '1.96.0', publisher: 'Microsoft Corporation', architecture: '64-bit', source: 'Windows 注册表', installLocation: 'C:\\Program Files\\Microsoft VS Code', installDate: '20261204', uninstallString: 'C:\\Program Files\\Microsoft VS Code\\uninstall.exe', systemComponent: false },
            { name: 'Windows SDK', version: '10.0.26100', publisher: 'Microsoft Corporation', architecture: '64-bit', source: 'Windows 注册表', installLocation: 'C:\\Program Files (x86)\\Windows Kits', installDate: '20261120', uninstallString: '', systemComponent: true },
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
  await page.locator('.module-nav').getByRole('button', { name: '软件列表', exact: true }).click()
  await page.waitForSelector('.software-list-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  try {
    await page.locator('.software-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  } catch (error) {
    console.error(await page.locator('body').innerText())
    fs.mkdirSync('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/software-list-timeout.png' })
    throw error
  }
  const text = await page.locator('.software-list-page').innerText()
  assert(text.includes('Visual Studio Code') && text.includes('Windows SDK'), '软件列表未展示软件')
  assert(text.includes('1.96.0') && text.includes('Microsoft Corporation'), '软件列表未展示版本或发布者')
  assert(text.includes('Windows 注册表') && text.includes('64-bit'), '软件列表未展示来源或架构')
  assert(text.includes('用户软件') && text.includes('系统组件'), '软件列表未展示软件类型')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/software-list.png' })
  const search = page.locator('.software-list-toolbar input')
  await search.fill('Visual Studio')
  await page.waitForTimeout(300)
  assert(await page.locator('.software-list-row:not(.is-head)').count() === 1, '软件列表搜索过滤失败')
  assert((await page.locator('.software-list-row:not(.is-head)').first().innerText()).includes('1.96.0'), '软件搜索结果不正确')
  await search.fill('')
  await page.getByRole('button', { name: '刷新' }).click()
  await page.locator('.software-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, softwareData: true, versionPublisher: true, sourceArchitecture: true, softwareType: true, searchFilter: true, refresh: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}