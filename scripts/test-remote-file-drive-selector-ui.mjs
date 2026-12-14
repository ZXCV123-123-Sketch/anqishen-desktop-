import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `远程盘符部门-${suffix}`
const employeeName = `远程盘符员工-${suffix}`
const username = `remoteDrive${suffix}`
const password = 'RemoteDrive123'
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `remote-drive-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.19-go' }) })
deviceId = agent.body.data.deviceId
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `RD-${suffix}`, departmentId, password }) })
employeeId = employee.body.data.id
const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'file-list') {
        const requested = String(command.payload?.path || 'C:\\Users\\Public')
        const isDDrive = requested.toUpperCase().startsWith('D:')
        const result = isDDrive
          ? { path: 'D:\\', roots: [{ name: 'C:', path: 'C:\\' }, { name: 'D:', path: 'D:\\' }], truncated: false, entries: [{ name: 'Data', path: 'D:\\Data', isDirectory: true, size: 0, modifiedAt: '2026-12-05T09:00:00Z' }] }
          : { path: requested, roots: [{ name: 'C:', path: 'C:\\' }, { name: 'D:', path: 'D:\\' }], truncated: false, entries: [{ name: 'Docs', path: 'C:\\Users\\Public\\Docs', isDirectory: true, size: 0, modifiedAt: '2026-12-05T09:00:00Z' }] }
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
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401') && !message.text().includes('409')) errors.push(message.text()) })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.locator('.primary-nav').getByRole('button', { name: '终端信息', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '远程文件', exact: true }).click()
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  const panel = page.locator('.remote-file-manager.is-embedded')
  await panel.waitFor({ timeout: 10000 })
  const driveSelect = panel.locator('.remote-file-root-select')
  await driveSelect.waitFor({ timeout: 15000 })
  const options = await driveSelect.locator('option').allTextContents()
  assert(options.includes('C:') && options.includes('D:'), `盘符下拉框不完整: ${options.join(',')}`)
  await driveSelect.selectOption('D:\\')
  await page.waitForFunction(() => document.querySelector('.remote-file-path')?.textContent?.includes('D:\\'))
  assert((await panel.innerText()).includes('Data'), '切换 D 盘后没有显示目录内容')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/remote-file-drive-selector.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ driveSelectorVisible: true, roots: options, switchToDDrive: true, directoryLoaded: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}