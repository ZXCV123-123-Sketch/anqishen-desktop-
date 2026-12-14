import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `搜索报表部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `search-report-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `搜索报表员工-${suffix}`
const username = `searchreportuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `SR-${suffix}`, departmentId, password: 'SearchReport123' }) })
employeeId = employee.body.data.id
const now = new Date()
const postActivity = async (title, durationSeconds) => {
  const response = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: title, startedAt: new Date(now.getTime() - durationSeconds * 1000).toISOString(), endedAt: now.toISOString(), durationSeconds, active: true }),
  })
  assert(response.status === 201, `活动创建失败 ${title}`)
}
await postActivity('项目进度 - Google 搜索', 60)
await postActivity('周报模板 - Google 搜索', 40)
await postActivity('附近餐厅 - 百度搜索', 50)
await postActivity('Node.js 教程 - Bing', 30)
await postActivity('系统设置 - Google Chrome', 20)
await postActivity('ChatGPT - Google Chrome', 20)
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'SearchReport123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')
const report = await api(`/api/behavior/search-report?days=7&deviceIds=${deviceId}`)
const google = report.body.data.items.find((item) => item.engine === 'Google')
assert(report.status === 200 && google?.searches === 2, `搜索报表统计错误 ${JSON.stringify(report.body)}`)
assert(report.body.data.stats.engines === 3 && report.body.data.stats.searches === 4, '搜索报表汇总错误')
assert(report.body.data.stats.keywords === 4, '搜索关键词统计错误')
assert(!report.body.data.items.some((item) => item.engine === 'Google Chrome'), '普通浏览器窗口被误判为搜索活动')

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
  await page.locator('.module-nav').getByRole('button', { name: '网络搜索', exact: true }).click()
  await page.waitForSelector('.behavior-search-report')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('搜索引擎排行', { exact: true }).waitFor({ timeout: 10000 })
  let text = await page.locator('.behavior-search-report').innerText()
  assert(text.includes('Google') && text.includes('百度') && text.includes('Bing'), '搜索报表缺少搜索引擎数据')
  assert(text.includes('搜索次数 Top 6') && text.includes('每日搜索趋势'), '搜索报表缺少图表区域')
  assert(text.includes('不采集搜索结果页正文'), '搜索报表缺少数据边界说明')
  const search = page.locator('.behavior-report-toolbar input')
  await search.fill('Google')
  await page.waitForTimeout(700)
  text = await page.locator('.behavior-search-report').innerText()
  assert(text.includes('Google') && !text.includes('百度'), '搜索报表搜索过滤失败')
  await search.fill('')
  await page.locator('.behavior-report-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('Google', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.behavior-report-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/behavior-search-report.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, engineAggregation: true, keywordStats: true, falsePositiveExcluded: true, searchFilter: true, trendVisible: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
