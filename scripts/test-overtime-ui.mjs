import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `加班部门-${suffix}`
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
const recentWeekday = () => {
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = new Date()
    date.setDate(date.getDate() - offset)
    if (date.getDay() !== 0 && date.getDay() !== 6) {
      date.setHours(12, 0, 0, 0)
      return date
    }
  }
  throw new Error('未找到最近工作日')
}
const localDateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const recentSaturday = () => {
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = new Date()
    date.setDate(date.getDate() - offset)
    if (date.getDay() === 6) {
      date.setHours(12, 0, 0, 0)
      return date
    }
  }
  throw new Error('未找到最近周六')
}
const atTime = (date, time) => `${localDateKey(date)}T${time}:00+08:00`

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
assert(department.status === 201, `加班测试部门创建失败：${department.status} ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `overtime-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `加班员工-${suffix}`
const employeeUsername = `overtimeuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `OT-${suffix}`, departmentId, password: 'OvertimeUser123' }) })
employeeId = employee.body.data.id

const workday = recentWeekday()
const postActivity = async (windowTitle, startedAt, endedAt, durationSeconds, label) => {
  const response = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, appName: 'Microsoft Word', processName: 'WINWORD.EXE', windowTitle, startedAt, endedAt, durationSeconds, active: true }),
  })
  assert(response.status === 201, `${label}创建失败：${response.status} ${await response.text()}`)
}
await postActivity('早间文档 - Word', atTime(workday, '07:30'), atTime(workday, '08:30'), 3600, '早间加班活动')
await postActivity('早间补充 - Word', atTime(workday, '08:32'), atTime(workday, '08:35'), 180, '早间碎片活动')
await postActivity('日常文档 - Word', atTime(workday, '10:00'), atTime(workday, '11:00'), 3600, '正常办公活动')
await postActivity('午休文档 - Word', atTime(workday, '12:30'), atTime(workday, '13:30'), 3600, '午休活动')
await postActivity('晚间文档 - Word', atTime(workday, '18:30'), atTime(workday, '20:30'), 7200, '晚间加班活动')

const weekend = recentSaturday()
await postActivity('周六上午文档 - Word', atTime(weekend, '09:00'), atTime(weekend, '12:00'), 10800, '周六上午活动')
await postActivity('周六下午文档 - Word', atTime(weekend, '14:00'), atTime(weekend, '18:00'), 14400, '周六下午活动')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'OvertimeUser123' }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')

const overtime = await api(`/api/behavior/overtime?days=7&morningStart=09:00&morningEnd=12:00&afternoonStart=14:00&afternoonEnd=19:00&deviceIds=${deviceId}`)
const row = overtime.body.data.items.find((item) => item.id === deviceId)
assert(overtime.status === 200 && row, `加班 API 未返回设备：${JSON.stringify(overtime.body)}`)
assert(row.overtimeSeconds === 34500, `加班时长计算不正确：${JSON.stringify(row)}`)
assert(row.overtimeDays === 2 && row.daily.length === 2, '加班日期统计不正确')
const workdayDaily = row.daily.find((day) => day.date === localDateKey(workday))
assert(workdayDaily?.intervals.length === 2, '工作日的早加班和晚加班时段没有分别记录')
assert(workdayDaily.intervals[0].seconds === 3900, '间隔不超过 5 分钟的加班碎片没有合并')
const weekendDaily = row.daily.find((day) => day.date === localDateKey(weekend))
assert(weekendDaily?.seconds === 25200, '周末下午活动没有计入加班')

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
  await page.locator('.module-nav').getByRole('button', { name: '员工加班', exact: true }).click()
  await page.waitForSelector('.overtime-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('9小时35分', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.overtime-page').innerText()
  assert(text.includes('加班人员') && text.includes(employeeName) && text.includes(`overtime-agent-${suffix}`), '加班页面未展示员工或终端')
  assert(text.includes('不代表正式考勤'), '加班页面缺少参考说明')
  assert(text.includes('上午 1小时5分') && text.includes('晚间 1小时30分'), '加班页面没有按上午和晚间汇总工作日时段')
assert(text.includes('上午 3小时') && text.includes('下午 4小时'), '加班页面没有按上午和下午汇总周六时段')
const weekendItem = page.locator('.overtime-day-item', { hasText: localDateKey(weekend).slice(5) })
await weekendItem.locator('summary').click()
const weekendItemText = await weekendItem.innerText()
assert(weekendItemText.includes('09:00–12:00') && weekendItemText.includes('14:00–18:00'), '展开后没有展示周六上午和下午的具体时间段')

  await page.getByLabel('下午下班').fill('20:00')
  await page.getByText('8小时35分', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.getByText('晚间 30分钟', { exact: false }).first().waitFor({ timeout: 10000 })
  await page.locator('.overtime-actions').getByRole('button', { name: '近14天' }).click()
  await page.getByText('8小时35分', { exact: true }).first().waitFor({ timeout: 10000 })
  assert(await page.locator('.overtime-actions button.is-active').innerText() === '近14天', '加班周期切换失败')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.overtime-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  text = await page.locator('.overtime-page').innerText()
  assert(text.includes(employeeName), '切换员工后加班页面范围未更新')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/overtime.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, overtimeCalculated: true, scheduleAdjustment: true, rangeSwitch: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
