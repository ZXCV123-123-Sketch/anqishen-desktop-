import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `打印报表部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `print-report-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `打印报表员工-${suffix}`
const username = `printreportuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `PR-${suffix}`, departmentId, password: 'PrintReport123' }) })
employeeId = employee.body.data.id
const eventResponse = await fetch(`${base}/api/agent/policy-events`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, events: [
    { ruleType: 'print', eventType: 'detected', action: 'audit', target: '周报.docx', detail: { jobId: 101, printer: 'HP LaserJet M404', totalPages: 3 } },
    { ruleType: 'print', eventType: 'blocked', action: 'blocked', target: 'secret.pdf', detail: { jobId: 102, printer: 'HP LaserJet M404', totalPages: 2 } },
    { ruleType: 'print', eventType: 'detected', action: 'audit', target: '会议纪要.docx', detail: { jobId: 103, printer: 'HP LaserJet M404', totalPages: 1 } },
    { ruleType: 'print', eventType: 'detected', action: 'audit', target: 'invoice.xlsx', detail: { jobId: 201, printer: 'Canon iR-ADV', totalPages: 1 } },
    { ruleType: 'print', eventType: 'failed', action: 'blocked', target: '失败任务.docx', detail: { jobId: 202, printer: 'Canon iR-ADV', totalPages: 4, error: '打印机拒绝任务' } },
  ] }),
})
assert(eventResponse.status === 201, '打印策略事件创建失败')
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'PrintReport123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')
const report = await api(`/api/behavior/print-report?days=7&deviceIds=${deviceId}`)
const hp = report.body.data.items.find((item) => item.printer === 'HP LaserJet M404')
assert(report.status === 200 && hp?.jobs === 3, `打印报表统计错误 ${JSON.stringify(report.body)}`)
assert(report.body.data.stats.jobs === 5 && report.body.data.stats.pages === 11, '打印任务或页数汇总错误')
assert(report.body.data.stats.printers === 2 && report.body.data.stats.blocked === 1 && report.body.data.stats.failed === 1, '打印机或拦截状态汇总错误')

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
  await page.locator('.module-nav').getByRole('button', { name: '终端打印', exact: true }).click()
  await page.waitForSelector('.behavior-print-report')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('打印机排行', { exact: true }).waitFor({ timeout: 10000 })
  let text = await page.locator('.behavior-print-report').innerText()
  assert(text.includes('HP LaserJet M404') && text.includes('Canon iR-ADV'), '打印报表缺少打印机数据')
  assert(text.includes('打印任务 Top 6') && text.includes('每日打印趋势'), '打印报表缺少图表区域')
  assert(text.includes('仅审计') && text.includes('禁止打印'), '打印报表缺少策略条件说明')
  const search = page.locator('.behavior-report-toolbar input')
  await search.fill('HP')
  await page.waitForTimeout(700)
  text = await page.locator('.behavior-print-report').innerText()
  assert(text.includes('HP LaserJet M404') && !text.includes('Canon iR-ADV'), '打印报表搜索过滤失败')
  await search.fill('')
  await page.locator('.behavior-report-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('HP LaserJet M404', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.behavior-report-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/behavior-print-report.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, printerAggregation: true, pagesAndBlocks: true, searchFilter: true, trendVisible: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
