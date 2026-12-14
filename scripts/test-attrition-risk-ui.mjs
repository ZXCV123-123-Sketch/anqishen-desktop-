import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `离职风险部门-${suffix}`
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
const dateAtNoon = (offset) => {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + offset)
  return date
}
const localDateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
assert(department.status === 201, `离职风险测试部门创建失败：${department.status} ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `attrition-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `风险员工-${suffix}`
const employeeUsername = `riskuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `RISK-${suffix}`, departmentId, password: 'AttritionUser123' }) })
employeeId = employee.body.data.id

const postActivity = async (payload, label) => {
  const response = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, active: true, ...payload }),
  })
  assert(response.status === 201, `${label}创建失败：${response.status} ${await response.text()}`)
}
for (const offset of [-6, -5, -4]) {
  const day = dateAtNoon(offset)
  await postActivity({ appName: 'Microsoft Word', processName: 'WINWORD.EXE', windowTitle: '项目文档 - Word', startedAt: new Date(day.getTime() - 2 * 3600000).toISOString(), endedAt: day.toISOString(), durationSeconds: 7200 }, `基线办公活动${offset}`)
}
const jobDay = dateAtNoon(-1)
await postActivity({ appName: 'Microsoft Edge', processName: 'msedge.exe', windowTitle: 'BOSS直聘 - 求职招聘 - Microsoft Edge', startedAt: new Date(jobDay.getTime() - 600000).toISOString(), endedAt: jobDay.toISOString(), durationSeconds: 600 }, '招聘网站活动')
await postActivity({ appName: 'Microsoft Edge', processName: 'msedge.exe', windowTitle: '新闻资讯 - Microsoft Edge', startedAt: new Date(jobDay.getTime() - 1200000).toISOString(), endedAt: new Date(jobDay.getTime() - 600000).toISOString(), durationSeconds: 600 }, '普通浏览活动')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'AttritionUser123' }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')

const risk = await api(`/api/behavior/attrition-risk?days=7&deviceIds=${deviceId}`)
const row = risk.body.data.items.find((item) => item.id === deviceId)
assert(risk.status === 200 && row, `离职风险 API 未返回设备：${JSON.stringify(risk.body)}`)
assert(row.riskLevel === 'high' && row.jobSearchCount >= 1, `离职风险计算不正确：${JSON.stringify(row)}`)
assert(row.reasons.some((reason) => reason.includes('BOSS直聘')), '离职风险原因未包含招聘网站访问')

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
  await page.locator('.module-nav').getByRole('button', { name: '离职风险', exact: true }).click()
  await page.waitForSelector('.attrition-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('高风险', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.attrition-page').innerText()
  assert(text.includes('风险指数仅用于管理关注') && text.includes('BOSS直聘'), '离职风险页面缺少说明或风险依据')
  assert(text.includes(employeeName) && text.includes(`attrition-agent-${suffix}`), '离职风险页面未展示员工和终端')

  await page.locator('.attrition-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('高风险', { exact: true }).first().waitFor({ timeout: 10000 })
  assert(await page.locator('.attrition-actions button.is-active').innerText() === '近14天', '离职风险周期切换失败')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.attrition-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  text = await page.locator('.attrition-page').innerText()
  assert(text.includes(employeeName), '切换员工后离职风险页面范围未更新')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/attrition-risk.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, jobSiteDetected: true, riskScoreCalculated: true, rangeSwitch: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
