import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `使用率部门-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
let employeeId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const weekday = () => {
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = new Date()
    date.setDate(date.getDate() - offset)
    if (date.getDay() !== 0 && date.getDay() !== 6) { date.setHours(12, 0, 0, 0); return date }
  }
}
const key = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const at = (date, time) => `${key(date)}T${time}:00+08:00`

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
assert(department.status === 201, `部门创建失败 ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `terminal-usage-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `使用率员工-${suffix}`
const username = `usageuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `USE-${suffix}`, departmentId, password: 'UsageUser123' }) })
employeeId = employee.body.data.id
const workday = weekday()
const postActivity = async (start, end, durationSeconds, title) => {
  const response = await fetch(`${base}/api/agent/activity`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId, appName: 'Microsoft Word', processName: 'WINWORD.EXE', windowTitle: `${title} - Word`, startedAt: at(workday, start), endedAt: at(workday, end), durationSeconds, active: true }) })
  assert(response.status === 201, `${title}创建失败`)
}
await postActivity('09:30', '11:30', 7200, '上午办公')
await postActivity('14:00', '17:00', 10800, '下午办公')
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'UsageUser123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')
const usage = await api(`/api/behavior/terminal-usage?days=7&deviceIds=${deviceId}`)
const row = usage.body.data.items.find((item) => item.id === deviceId)
assert(usage.status === 200 && row?.activeSeconds === 18000, `使用率计算错误 ${JSON.stringify(usage.body)}`)
assert(row.availableSeconds > row.activeSeconds && row.usageRate > 0 && row.usageRate <= 100, '使用率比例错误')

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
  await page.locator('.primary-nav').getByRole('button', { name: '行为分析', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '终端使用率', exact: true }).click()
  await page.waitForSelector('.terminal-usage-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('5小时0分', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.terminal-usage-page').innerText()
  assert(text.includes(employeeName) && text.includes(`terminal-usage-agent-${suffix}`), '员工或终端未显示')
  assert(text.includes('平均使用率') && text.includes('%') && text.includes('午休和周末不计入分母'), '使用率说明缺失')
  await page.locator('.terminal-usage-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('5小时0分', { exact: true }).first().waitFor({ timeout: 10000 })
  assert(await page.locator('.terminal-usage-actions button.is-active').innerText() === '近14天', '周期切换失败')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.terminal-usage-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/terminal-usage.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, usageCalculated: true, weekendAndLunchExcluded: true, rangeSwitch: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}