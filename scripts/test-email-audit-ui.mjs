import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `电子邮件部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `email-audit-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `邮件员工-${suffix}`
const employeeUsername = `mailuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `MAIL-${suffix}`, departmentId, password: 'EmailUser123' }) })
employeeId = employee.body.data.id

const now = new Date()
const postActivity = async (payload, label) => {
  const response = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, startedAt: new Date(now.getTime() - 60_000).toISOString(), endedAt: now.toISOString(), durationSeconds: 60, active: true, ...payload }),
  })
  assert(response.status === 201, `${label}创建失败`)
}
await postActivity({ appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: '项目周报 - Gmail - Google Chrome' }, 'Gmail 活动')
await postActivity({ appName: 'Microsoft Outlook', processName: 'OUTLOOK.EXE', windowTitle: '收件箱 - Outlook' }, 'Outlook 活动')
await postActivity({ appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: '系统设置 - Google Chrome' }, '普通浏览器活动')

const emailAudit = await api(`/api/network-audit/email?limit=100&deviceIds=${deviceId}`)
const gmailRecord = emailAudit.body.data.items.find((item) => item.deviceId === deviceId && item.email?.provider === 'Gmail')
const outlookRecord = emailAudit.body.data.items.find((item) => item.deviceId === deviceId && item.email?.provider === 'Outlook')
assert(emailAudit.status === 200 && gmailRecord && outlookRecord, `电子邮件 API 未返回网页邮箱和邮件客户端：${JSON.stringify(emailAudit.body)}`)
assert(gmailRecord.email.subject === '项目周报', 'Gmail 邮件主题解析不正确')
assert(gmailRecord.email.kind === '网页邮箱', 'Gmail 类型识别不正确')
assert(outlookRecord.email.subject === '收件箱' && outlookRecord.email.kind === '邮件客户端', 'Outlook 邮件活动识别不正确')
assert(!emailAudit.body.data.items.some((item) => item.windowTitle === '系统设置 - Google Chrome'), '普通浏览器活动被误判为电子邮件')
assert(emailAudit.body.data.stats.providers >= 2, '邮箱类型统计不正确')
const access = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
assert(access.body.data.items.some((item) => item.id === gmailRecord.id), '网络访问 API 未包含网页邮箱活动')
assert(access.body.data.items.some((item) => item.windowTitle === '系统设置 - Google Chrome'), '网络访问 API 丢失普通浏览器活动')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'EmailUser123' }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
  page.on('dialog', (dialog) => dialog.accept())
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.locator('.primary-nav').getByRole('button', { name: '网络审计', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '电子邮件', exact: true }).click()
  await page.waitForSelector('.network-access-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('项目周报', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.network-access-page').innerText()
  assert(text.includes('电子邮件') && text.includes('Gmail · 网页邮箱') && text.includes('Outlook · 邮件客户端'), '电子邮件页面未展示邮箱类型')
  assert(text.includes(`email-audit-agent-${suffix}`), '电子邮件页面未展示设备信息')
  assert(!text.includes('系统设置 - Google Chrome'), '电子邮件页面展示了普通浏览器活动')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.getByText(`范围：${employeeName}`, { exact: false }).waitFor({ timeout: 10000 })
  await page.waitForTimeout(500)
  text = await page.locator('.network-access-page').innerText()
  assert(text.includes('项目周报') && text.includes('收件箱'), '员工范围没有显示自己的电子邮件记录')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/email-audit.png' })

  const totalCard = page.locator('.app-control-stats article').filter({ hasText: '电子邮件记录' }).first()
  const totalBefore = Number(await totalCard.locator('b').innerText())
  const gmailRow = page.locator('.network-access-list article').filter({ hasText: '项目周报' }).first()
  await gmailRow.locator('.network-access-delete-one').click()
  await page.getByText('已删除 1 条电子邮件记录', { exact: false }).waitFor({ timeout: 10000 })
  assert(await page.locator('.network-access-list article').filter({ hasText: '项目周报' }).count() === 0, '删除后电子邮件记录仍然留在页面')
  assert(Number(await totalCard.locator('b').innerText()) === totalBefore - 1, '删除后电子邮件记录总数没有减少 1')

  const emailAfterDelete = await api(`/api/network-audit/email?limit=100&deviceIds=${deviceId}`)
  const accessAfterDelete = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
  assert(!emailAfterDelete.body.data.items.some((item) => item.id === gmailRecord.id), '删除后电子邮件 API 仍返回该记录')
  assert(!accessAfterDelete.body.data.items.some((item) => item.id === gmailRecord.id), '删除后网络访问 API 仍返回网页邮箱记录')
  assert(emailAfterDelete.body.data.items.some((item) => item.id === outlookRecord.id), '删除 Gmail 记录时误删了 Outlook 邮件')
  assert(accessAfterDelete.body.data.items.some((item) => item.windowTitle === '系统设置 - Google Chrome'), '删除邮件记录时误删了普通浏览器活动')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ apiLoaded: true, pageLoaded: true, webmailDetected: true, mailClientDetected: true, nonEmailExcluded: true, employeeScopeFiltered: true, deleteRemovedFromBothViews: true, totalDecremented: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
