import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `USB文件报表部门-${suffix}`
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
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `usb-file-report-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.8-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `USB文件员工-${suffix}`
const username = `usbfilereport${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `UF-${suffix}`, departmentId, password: 'UsbFileReport123' }) })
employeeId = employee.body.data.id
const usbEventResponse = await fetch(`${base}/api/agent/policy-events`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, events: [
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'E:\\工作\\周报.docx', detail: { direction: 'usb', changeType: 'created', size: 2048, driveLetter: 'E:', volumeLabel: '工作U盘', serial: 'USB-001' } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'E:\\工作\\周报.docx', detail: { direction: 'usb', changeType: 'modified', size: 4096, driveLetter: 'E:', volumeLabel: '工作U盘', serial: 'USB-001' } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'E:\\工作\\旧文件.txt', detail: { direction: 'usb', changeType: 'deleted', size: 1024, driveLetter: 'E:', volumeLabel: '工作U盘', serial: 'USB-001' } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'F:\\backup.zip', detail: { direction: 'usb', changeType: 'created', size: 8192, driveLetter: 'F:', volumeLabel: '备份U盘', serial: 'USB-002' } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: 'C:\\Users\\Tester\\Desktop\\local.txt', detail: { direction: 'local', changeType: 'created', size: 512 } },
  ] }),
})
assert(usbEventResponse.status === 201, 'USB 文件事件创建失败')
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'UsbFileReport123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')
const report = await api(`/api/behavior/usb-file-report?days=7&deviceIds=${deviceId}`)
const workDrive = report.body.data.items.find((item) => item.serial === 'USB-001')
assert(report.status === 200 && workDrive?.operations === 3, `USB 文件报表统计错误 ${JSON.stringify(report.body)}`)
assert(report.body.data.stats.operations === 4 && report.body.data.stats.created === 2 && report.body.data.stats.modified === 1 && report.body.data.stats.deleted === 1, 'USB 文件操作类型汇总错误')
assert(report.body.data.stats.drives === 2 && report.body.data.stats.size === 15360, 'USB 设备或容量汇总错误')
const localReport = await api(`/api/behavior/file-report?days=7&deviceIds=${deviceId}`)
assert(!localReport.body.data.items.some((item) => item.sampleFile?.includes('工作')), '普通文件报表错误包含 USB 文件记录')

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
  await page.locator('.module-nav').getByRole('button', { name: 'USB文件操作', exact: true }).click()
  await page.waitForSelector('.behavior-usb-file-report')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('USB设备排行', { exact: true }).waitFor({ timeout: 10000 })
  let text = await page.locator('.behavior-usb-file-report').innerText()
  assert(text.includes('工作U盘') && text.includes('备份U盘') && !text.includes('local.txt'), 'USB 文件报表数据不正确')
  assert(text.includes('USB操作 Top 6') && text.includes('每日USB文件趋势'), 'USB 文件报表缺少图表区域')
  assert(text.includes('首次识别到某个 U 盘时只建立基线'), 'USB 文件报表缺少基线说明')
  const search = page.locator('.behavior-report-toolbar input')
  await search.fill('工作U盘')
  await page.waitForTimeout(700)
  const filteredRows = page.locator('.behavior-report-row:not(.is-head)')
  assert(await filteredRows.count() === 1, 'USB 文件报表搜索过滤后仍显示多个 U 盘')
  assert((await filteredRows.first().innerText()).includes('工作U盘'), 'USB 文件报表搜索没有保留工作U盘')
  await search.fill('')
  await page.locator('.behavior-report-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('工作U盘', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.behavior-report-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/behavior-usb-file-report.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, usbDriveAggregation: true, operationStats: true, localFilesExcluded: true, searchFilter: true, trendVisible: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
