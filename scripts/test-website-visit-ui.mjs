import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `网站访问部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `website-visit-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `网站员工-${suffix}`
const employeeUsername = `webuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `WEB-${suffix}`, departmentId, password: 'WebsiteUser123' }) })
employeeId = employee.body.data.id

const now = new Date()
const websiteTitle = 'GitHub https://github.com/explore'
const nonWebsiteTitle = '系统设置 - Google Chrome'
const websiteResponse = await fetch(`${base}/api/agent/activity`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: websiteTitle, startedAt: new Date(now.getTime() - 60_000).toISOString(), endedAt: now.toISOString(), durationSeconds: 60, active: true }),
})
assert(websiteResponse.status === 201, '网站访问活动创建失败')
const nonWebsiteResponse = await fetch(`${base}/api/agent/activity`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: nonWebsiteTitle, startedAt: new Date(now.getTime() - 30_000).toISOString(), endedAt: now.toISOString(), durationSeconds: 30, active: true }),
})
assert(nonWebsiteResponse.status === 201, '普通浏览器活动创建失败')

const websites = await api(`/api/network-audit/websites?limit=100&deviceIds=${deviceId}`)
const websiteRecord = websites.body.data.items.find((item) => item.deviceId === deviceId && item.domain === 'github.com')
assert(websites.status === 200 && websiteRecord, `网站访问 API 未返回目标记录：${JSON.stringify(websites.body)}`)
assert(!websites.body.data.items.some((item) => item.windowTitle === nonWebsiteTitle), '无域名浏览器活动被误判为网站访问')
assert(websites.body.data.stats.websites >= 1, '网站数量统计不正确')
const access = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
assert(access.body.data.items.some((item) => item.id === websiteRecord.id), '网络访问 API 未包含网站访问记录')
assert(access.body.data.items.some((item) => item.windowTitle === nonWebsiteTitle), '网络访问 API 丢失普通浏览器活动')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'WebsiteUser123' }) })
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
  await page.locator('.module-nav').getByRole('button', { name: '浏览网站', exact: true }).click()
  await page.waitForSelector('.network-access-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('github.com', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.network-access-page').innerText()
  assert(text.includes('浏览网站') && text.includes(`website-visit-agent-${suffix}`), '浏览网站页面未展示域名或设备')
  assert(!text.includes(nonWebsiteTitle), '浏览网站页面展示了无域名浏览器活动')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.getByText(`范围：${employeeName}`, { exact: false }).waitFor({ timeout: 10000 })
  await page.waitForTimeout(500)
  text = await page.locator('.network-access-page').innerText()
  assert(text.includes('github.com'), '员工范围没有显示自己的网站访问记录')
  assert(!text.includes(nonWebsiteTitle), '员工范围混入了普通浏览器活动')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/website-visit.png' })

  const totalCard = page.locator('.app-control-stats article').filter({ hasText: '网站访问记录' }).first()
  const totalBefore = Number(await totalCard.locator('b').innerText())
  const websiteRow = page.locator('.network-access-list article').filter({ hasText: 'github.com' }).first()
  await websiteRow.locator('.network-access-check input').check()
  await page.getByRole('button', { name: /删除选中/ }).click()
  await page.getByText('已删除 1 条网站访问记录', { exact: false }).waitFor({ timeout: 10000 })
  assert(await page.locator('.network-access-list article').filter({ hasText: 'github.com' }).count() === 0, '删除后网站访问记录仍然留在页面')
  assert(Number(await totalCard.locator('b').innerText()) === totalBefore - 1, '删除后网站访问记录总数没有减少 1')

  const websitesAfterDelete = await api(`/api/network-audit/websites?limit=100&deviceIds=${deviceId}`)
  const accessAfterDelete = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
  assert(!websitesAfterDelete.body.data.items.some((item) => item.id === websiteRecord.id), '删除后网站访问 API 仍返回该记录')
  assert(!accessAfterDelete.body.data.items.some((item) => item.id === websiteRecord.id), '删除后网络访问 API 仍返回该记录')
  assert(accessAfterDelete.body.data.items.some((item) => item.windowTitle === nonWebsiteTitle), '删除网站记录时误删了普通浏览器活动')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ apiLoaded: true, pageLoaded: true, domainVisible: true, nonWebsiteExcluded: true, employeeScopeFiltered: true, deleteRemovedFromBothViews: true, totalDecremented: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
