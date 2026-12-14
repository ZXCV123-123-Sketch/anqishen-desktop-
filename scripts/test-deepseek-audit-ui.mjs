import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `DeepSeek部门-${suffix}`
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
assert(department.status === 201, `DeepSeek 测试部门创建失败：${department.status} ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `deepseek-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `DeepSeek员工-${suffix}`
const employeeUsername = `deepseekuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `DS-${suffix}`, departmentId, password: 'DeepSeekUser123' }) })
employeeId = employee.body.data.id

const now = new Date()
const postActivity = async (payload, label) => {
  const response = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, startedAt: new Date(now.getTime() - 60_000).toISOString(), endedAt: now.toISOString(), durationSeconds: 60, active: true, ...payload }),
  })
  assert(response.status === 201, `${label}创建失败：${response.status} ${await response.text()}`)
}
await postActivity({ appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: 'DeepSeek - Google Chrome' }, 'DeepSeek 网页活动')
await postActivity({ appName: 'DeepSeek', processName: 'deepseek.exe', windowTitle: 'DeepSeek - 新对话' }, 'DeepSeek 桌面活动')
await postActivity({ appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: '通义千问 - Google Chrome' }, '千问对照活动')
await postActivity({ appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: '豆包 - Google Chrome' }, '豆包对照活动')

const deepseekAudit = await api(`/api/network-audit/ai-tools?limit=100&deviceIds=${deviceId}&tool=DeepSeek`)
assert(deepseekAudit.status === 200 && deepseekAudit.body.data.items.length >= 2, `DeepSeek API 未返回专属记录：${JSON.stringify(deepseekAudit.body)}`)
assert(deepseekAudit.body.data.items.every((item) => item.ai?.tool === 'DeepSeek'), 'DeepSeek API 混入了其他 AI 工具')
const browserRecord = deepseekAudit.body.data.items.find((item) => item.windowTitle === 'DeepSeek - Google Chrome')
assert(browserRecord?.ai.kind === '网页 AI', 'DeepSeek 网页版识别不正确')
assert(deepseekAudit.body.data.stats.tools === 1, 'DeepSeek 工具数量统计不正确')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'DeepSeekUser123' }) })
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
  await page.locator('.module-nav').getByRole('button', { name: 'Deepseek', exact: true }).click()
  await page.waitForSelector('.network-access-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('DeepSeek', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.getByText('DeepSeek · 网页 AI', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.getByText('DeepSeek · 桌面 AI', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.network-access-page').innerText()
  assert(text.includes('DeepSeek') && text.includes('DeepSeek · 网页 AI') && text.includes('DeepSeek · 桌面 AI'), 'DeepSeek 页面未展示网页版和桌面端记录')
  assert(text.includes(`deepseek-agent-${suffix}`), 'DeepSeek 页面未展示设备信息')
  assert(!text.includes('通义千问 - Google Chrome'), 'DeepSeek 页面混入了千问记录')
  assert(!text.includes('豆包 - Google Chrome'), 'DeepSeek 页面混入了豆包记录')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.getByText(`范围：${employeeName}`, { exact: false }).waitFor({ timeout: 10000 })
  await page.waitForTimeout(500)
  text = await page.locator('.network-access-page').innerText()
  assert(text.includes('DeepSeek - Google Chrome') && text.includes('DeepSeek - 新对话'), '员工范围没有显示自己的 DeepSeek 记录')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/deepseek-audit.png' })

  const totalCard = page.locator('.app-control-stats article').filter({ hasText: 'DeepSeek记录' }).first()
  const totalBefore = Number(await totalCard.locator('b').innerText())
  const browserRow = page.locator('.network-access-list article').filter({ hasText: 'DeepSeek - Google Chrome' }).first()
  await browserRow.locator('.network-access-delete-one').click()
  await page.getByText('已删除 1 条DeepSeek记录', { exact: false }).waitFor({ timeout: 10000 })
  assert(await page.locator('.network-access-list article').filter({ hasText: 'DeepSeek - Google Chrome' }).count() === 0, '删除后 DeepSeek 记录仍然留在页面')
  assert(Number(await totalCard.locator('b').innerText()) === totalBefore - 1, '删除后 DeepSeek 记录总数没有减少 1')

  const deepseekAfterDelete = await api(`/api/network-audit/ai-tools?limit=100&deviceIds=${deviceId}&tool=DeepSeek`)
  const genericAiAfterDelete = await api(`/api/network-audit/ai-tools?limit=100&deviceIds=${deviceId}`)
  const accessAfterDelete = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
  assert(!deepseekAfterDelete.body.data.items.some((item) => item.id === browserRecord.id), '删除后 DeepSeek API 仍返回该记录')
  assert(!accessAfterDelete.body.data.items.some((item) => item.id === browserRecord.id), '删除后网络访问 API 仍返回 DeepSeek 网页记录')
  assert(genericAiAfterDelete.body.data.items.some((item) => item.ai?.tool === '通义千问'), '删除 DeepSeek 记录时误删了千问记录')
  assert(genericAiAfterDelete.body.data.items.some((item) => item.ai?.tool === '豆包'), '删除 DeepSeek 记录时误删了豆包记录')
  assert(deepseekAfterDelete.body.data.items.some((item) => item.windowTitle === 'DeepSeek - 新对话'), '删除 DeepSeek 网页记录时误删了桌面记录')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ apiLoaded: true, pageLoaded: true, providerFiltered: true, webAndDesktopDetected: true, otherAiExcluded: true, employeeScopeFiltered: true, deleteRemovedFromBothViews: true, totalDecremented: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
