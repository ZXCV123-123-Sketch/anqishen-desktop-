import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `办公标准部门-${suffix}`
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

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
await api('/api/behavior/office-standard', { method: 'PUT', body: JSON.stringify({ threshold: 70, standardCategories: ['office', 'development', 'design', 'ai'] }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `office-standard-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.8-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `办公标准员工-${suffix}`
const username = `officestandard${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `OS-${suffix}`, departmentId, password: 'OfficeStandard123' }) })
employeeId = employee.body.data.id
const now = new Date()
const postActivity = async (appName, processName, title, durationSeconds) => {
  const response = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, appName, processName, windowTitle: title, startedAt: new Date(now.getTime() - durationSeconds * 1000).toISOString(), endedAt: now.toISOString(), durationSeconds, active: true }),
  })
  assert(response.status === 201, `活动创建失败 ${title}`)
}
await postActivity('Microsoft Word', 'WINWORD.EXE', '季度报告 - Word', 600)
await postActivity('Visual Studio Code', 'Code.exe', 'main.js - Visual Studio Code', 300)
await postActivity('Cursor', 'Cursor.exe', 'main.js - Cursor', 300)
await postActivity('Google Chrome', 'chrome.exe', '项目文档 - Google Chrome', 200)
await postActivity('Weixin', 'Weixin.exe', '微信', 200)
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'OfficeStandard123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')
const report = await api(`/api/behavior/office-standard?days=7&deviceIds=${deviceId}`)
assert(report.status === 200 && report.body.data.stats.overallRate === 75, `办公标准占比错误 ${JSON.stringify(report.body)}`)
assert(report.body.data.stats.standardSeconds === 1200 && report.body.data.stats.totalSeconds === 1600, '标准应用时长或总时长错误')
assert(report.body.data.stats.compliantDevices === 1, '达标终端统计错误')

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
  await page.locator('.module-nav').getByRole('button', { name: '办公应用标准', exact: true }).click()
  await page.waitForSelector('.office-standard-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('终端达标情况', { exact: true }).waitFor({ timeout: 10000 })
  let text = await page.locator('.office-standard-page').innerText()
  assert(text.includes('75%') && text.includes('已达标'), '办公标准页面未显示默认达标结果')
  assert(text.includes('应用分类占比') && text.includes('每日标准占比'), '办公标准页面缺少分类或趋势区域')
  const thresholdInput = page.locator('.office-threshold input')
  await thresholdInput.fill('80')
  await page.getByRole('button', { name: '保存标准' }).click()
  await page.getByText('办公应用标准已保存', { exact: true }).waitFor({ timeout: 10000 })
  await page.getByText('未达标', { exact: true }).waitFor({ timeout: 10000 })
  text = await page.locator('.office-standard-page').innerText()
  assert(text.includes('未达标'), '修改达标线后未重新计算终端状态')
  await api('/api/behavior/office-standard', { method: 'PUT', body: JSON.stringify({ threshold: 70, standardCategories: ['office', 'development', 'design', 'ai'] }) })
  await page.locator('.behavior-report-actions').getByRole('button', { name: '刷新' }).click()
  await page.getByText('已达标', { exact: true }).waitFor({ timeout: 10000 })
  await page.locator('.behavior-report-actions').getByRole('button', { name: '近14天' }).click()
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.behavior-report-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/office-application-standard.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, standardRateCalculated: true, categoryBreakdown: true, thresholdSaveReload: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  await api('/api/behavior/office-standard', { method: 'PUT', body: JSON.stringify({ threshold: 70, standardCategories: ['office', 'development', 'design', 'ai'] }) }).catch(() => {})
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
