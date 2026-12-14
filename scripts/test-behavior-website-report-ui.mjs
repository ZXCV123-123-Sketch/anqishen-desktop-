import { chromium } from 'playwright'
import fs from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `网站报表部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `website-report-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `报表员工-${suffix}`
const username = `reportuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `WR-${suffix}`, departmentId, password: 'ReportUser123' }) })
employeeId = employee.body.data.id
const now = new Date()
const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
const postActivity = async (title, durationSeconds) => {
  const response = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: title, startedAt: new Date(now.getTime() - durationSeconds * 1000).toISOString(), endedAt: now.toISOString(), durationSeconds, active: true }),
  })
  assert(response.status === 201, `活动创建失败 ${title}`)
}
await postActivity('GitHub https://github.com/explore', 60)
await postActivity('GitHub Issues https://github.com/issues', 120)
await postActivity('文档 https://docs.example.com/guide', 300)
await postActivity('系统设置 - Google Chrome', 30)
// 历史数据可能因为旧版分类规则被标成 development；网站报表仍应识别它是浏览器活动。
const testDb = new DatabaseSync('server/data/anqishen.db')
testDb.prepare("UPDATE activity_events SET category = 'development' WHERE device_id = ? AND window_title LIKE 'GitHub Issues%'").run(deviceId)
testDb.close()
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'ReportUser123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')
const report = await api(`/api/behavior/website-report?days=7&deviceIds=${deviceId}`)
const github = report.body.data.items.find((item) => item.domain === 'github.com')
assert(report.status === 200 && github?.visits === 2, `网站报表统计错误 ${JSON.stringify(report.body)}`)
assert(report.body.data.stats.websites === 2 && report.body.data.stats.users === 1, '网站报表汇总错误')
assert(report.body.data.stats.activities === 4 && report.body.data.stats.recognizedActivities === 3, '网站报表未区分浏览器活动与可识别域名活动')
const todayTrend = report.body.data.dailyTrend.find((item) => item.date === todayKey)
assert(todayTrend?.activities === 4 && todayTrend?.visits === 3, `每日网页活动趋势错误 ${JSON.stringify(todayTrend)}`)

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
  await page.locator('.module-nav').getByRole('button', { name: '浏览网站', exact: true }).click()
  await page.waitForSelector('.behavior-website-report')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('github.com', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.behavior-website-report').innerText()
  assert(text.includes('可识别网站排行') && text.includes('访问次数 Top 6') && text.includes('每日网页活动趋势'), '网站报表缺少主要区域')
  assert(text.includes('docs.example.com') && text.includes('使用员工'), '网站报表缺少域名或员工统计')
  const search = page.locator('.behavior-report-toolbar input')
  await search.fill('github')
  await page.waitForTimeout(700)
  text = await page.locator('.behavior-website-report').innerText()
  assert(text.includes('github.com') && !text.includes('docs.example.com'), '网站报表搜索过滤失败')
  await search.fill('')
  await page.locator('.behavior-report-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('github.com', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.behavior-report-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/behavior-website-report.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, aggregationCorrect: true, searchFilter: true, trendVisible: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}