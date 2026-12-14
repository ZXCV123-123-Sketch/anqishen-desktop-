import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `文件报表部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `file-report-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `文件报表员工-${suffix}`
const username = `filereportuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `FR-${suffix}`, departmentId, password: 'FileReport123' }) })
employeeId = employee.body.data.id
const eventResponse = await fetch(`${base}/api/agent/policy-events`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, events: [
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'C:\\Users\\Tester\\Desktop\\周报.docx', detail: { changeType: 'created', size: 2048 } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'C:\\Users\\Tester\\Desktop\\周报.docx', detail: { changeType: 'modified', size: 4096 } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'C:\\Users\\Tester\\Documents\\secret.pdf', detail: { changeType: 'deleted', size: 1024 } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'C:\\Users\\Tester\\Downloads\\setup.exe', detail: { changeType: 'created', size: 8192 } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'C:\\Users\\Tester\\Documents\\notes.txt', detail: { changeType: 'modified', size: 512 } },
  ] }),
})
assert(eventResponse.status === 201, '文件操作事件创建失败')
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'FileReport123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')
const report = await api(`/api/behavior/file-report?days=7&deviceIds=${deviceId}`)
const desktop = report.body.data.items.find((item) => item.location === '桌面')
assert(report.status === 200 && desktop?.operations === 2, `文件操作报表统计错误 ${JSON.stringify(report.body)}`)
assert(report.body.data.stats.operations === 5 && report.body.data.stats.created === 2 && report.body.data.stats.modified === 2 && report.body.data.stats.deleted === 1, '文件操作类型汇总错误')
assert(report.body.data.stats.locations === 3 && report.body.data.stats.size === 15872, '文件位置或大小汇总错误')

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
  await page.locator('.module-nav').getByRole('button', { name: '文件操作', exact: true }).click()
  await page.waitForSelector('.behavior-file-report')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('文件位置排行', { exact: true }).waitFor({ timeout: 10000 })
  let text = await page.locator('.behavior-file-report').innerText()
  assert(text.includes('桌面') && text.includes('文档目录') && text.includes('下载目录'), '文件报表缺少目录数据')
  assert(text.includes('目录操作 Top 6') && text.includes('每日文件操作趋势'), '文件报表缺少图表区域')
  assert(text.includes('不读取文件正文'), '文件报表缺少数据边界说明')
  const search = page.locator('.behavior-report-toolbar input')
  await search.fill('Desktop')
  await page.waitForTimeout(700)
  const filteredRows = page.locator('.behavior-report-row:not(.is-head)')
  assert(await filteredRows.count() === 1, '文件报表搜索过滤后仍显示多个位置')
  assert((await filteredRows.first().innerText()).includes('桌面'), '文件报表搜索没有保留桌面目录')
  await search.fill('')
  await page.locator('.behavior-report-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('桌面', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.behavior-report-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/behavior-file-report.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, locationAggregation: true, changeTypeStats: true, sizeStats: true, searchFilter: true, trendVisible: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
