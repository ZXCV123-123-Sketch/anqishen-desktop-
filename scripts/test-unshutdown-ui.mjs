import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `未关机部门-${suffix}`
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
const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const atTime = (date, time) => `${dateKey(date)}T${time}:00+08:00`

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
assert(department.status === 201, `未关机测试部门创建失败：${department.status} ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `unshutdown-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `未关机员工-${suffix}`
const employeeUsername = `unshutdownuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `POWER-${suffix}`, departmentId, password: 'UnshutdownUser123' }) })
employeeId = employee.body.data.id

const previousDay = new Date()
previousDay.setDate(previousDay.getDate() - 1)
previousDay.setHours(12, 0, 0, 0)
const today = new Date()
today.setHours(12, 0, 0, 0)
const postActivity = async (windowTitle, startedAt, endedAt, durationSeconds, label) => {
  const response = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, appName: 'Microsoft Word', processName: 'WINWORD.EXE', windowTitle, startedAt, endedAt, durationSeconds, active: true }),
  })
  assert(response.status === 201, `${label}创建失败：${response.status} ${await response.text()}`)
}
await postActivity('夜间文档 - Word', atTime(previousDay, '23:00'), atTime(previousDay, '23:30'), 1800, '前夜活动')
await postActivity('凌晨文档 - Word', atTime(today, '01:00'), atTime(today, '01:30'), 1800, '凌晨活动')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'UnshutdownUser123' }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')

const unshutdown = await api(`/api/behavior/unshutdown?days=7&nightStart=22:00&nightEnd=06:00&deviceIds=${deviceId}`)
const row = unshutdown.body.data.items.find((item) => item.id === deviceId)
assert(unshutdown.status === 200 && row, `未关机 API 未返回设备：${JSON.stringify(unshutdown.body)}`)
assert(row.unshutdownDays === 1 && row.events[0].intervals.length === 2, '夜间未关机时段识别不正确')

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
  await page.locator('.module-nav').getByRole('button', { name: '终端未关机', exact: true }).click()
  await page.waitForSelector('.unshutdown-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('1 夜', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.unshutdown-page').innerText()
  assert(text.includes('未关机终端') && text.includes(employeeName) && text.includes(`unshutdown-agent-${suffix}`), '未关机页面未展示员工或终端')
  assert(text.includes('23:00–23:30') && text.includes('01:00–01:30'), '未关机页面未展示夜间在线时段')
  assert(text.includes('不能完全等同于设备电源状态'), '未关机页面缺少推断说明')

  await page.getByLabel('夜间开始').fill('21:00')
  await page.getByText('1 夜', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.locator('.unshutdown-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('1 夜', { exact: true }).first().waitFor({ timeout: 10000 })
  assert(await page.locator('.unshutdown-actions button.is-active').innerText() === '近14天', '未关机周期切换失败')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.unshutdown-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  text = await page.locator('.unshutdown-page').innerText()
  assert(text.includes(employeeName), '切换员工后未关机页面范围未更新')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/unshutdown.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, unshutdownDetected: true, nightIntervalsVisible: true, rangeSwitch: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
