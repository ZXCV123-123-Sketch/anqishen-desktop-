import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `邮件报表部门-${suffix}`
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
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
assert(department.status === 201, `部门创建失败 ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `email-report-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `邮件报表员工-${suffix}`
const username = `emailreportuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `ER-${suffix}`, departmentId, password: 'EmailReport123' }) })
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
await postActivity('Google Chrome', 'chrome.exe', '撰写新邮件 - Gmail - Google Chrome', 120)
await postActivity('Google Chrome', 'chrome.exe', '项目周报 - Gmail - Google Chrome', 60)
await postActivity('Microsoft Outlook', 'OUTLOOK.EXE', '收件箱 - Outlook', 180)
await postActivity('Microsoft Outlook', 'OUTLOOK.EXE', '写邮件 - Outlook', 90)
await postActivity('Google Chrome', 'chrome.exe', '写邮件 - QQ邮箱 - Google Chrome', 90)
await postActivity('Google Chrome', 'chrome.exe', '系统设置 - Google Chrome', 30)
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'EmailReport123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')
const report = await api(`/api/behavior/email-report?days=7&deviceIds=${deviceId}`)
const gmail = report.body.data.items.find((item) => item.provider === 'Gmail')
assert(report.status === 200 && gmail?.activities === 2, `邮件报表统计错误 ${JSON.stringify(report.body)}`)
assert(report.body.data.stats.providers === 3 && report.body.data.stats.activities === 5, '邮件报表汇总错误')
assert(report.body.data.stats.composeActivities === 3 && gmail?.composeActivities === 1, '疑似撰写统计错误')
assert(!report.body.data.items.some((item) => item.provider.includes('系统设置')), '普通浏览器活动被计入邮件报表')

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
  await page.locator('.module-nav').getByRole('button', { name: '邮件发送', exact: true }).click()
  await page.waitForSelector('.behavior-email-report')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('邮件平台排行', { exact: true }).waitFor({ timeout: 10000 })
  let text = await page.locator('.behavior-email-report').innerText()
  assert(text.includes('Gmail') && text.includes('Outlook') && text.includes('QQ邮箱'), '邮件报表缺少邮箱服务数据')
  assert(text.includes('邮件活动 Top 6') && text.includes('每日邮件活动趋势'), '邮件报表缺少图表区域')
  assert(text.includes('不采集邮件正文'), '邮件报表缺少数据边界说明')
  const search = page.locator('.behavior-report-toolbar input')
  await search.fill('Gmail')
  await page.waitForTimeout(700)
  text = await page.locator('.behavior-email-report').innerText()
  assert(text.includes('Gmail') && !text.includes('Outlook'), '邮件报表搜索过滤失败')
  await search.fill('')
  await page.locator('.behavior-report-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('Gmail', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.behavior-report-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/behavior-email-report.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, providerAggregation: true, composeDetection: true, searchFilter: true, trendVisible: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
