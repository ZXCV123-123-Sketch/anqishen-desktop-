import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `AI调用部门-${suffix}`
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
assert(department.status === 201, `AI 调用测试部门创建失败：${department.status} ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `ai-tool-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `AI员工-${suffix}`
const employeeUsername = `aiuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `AI-${suffix}`, departmentId, password: 'AiToolUser123' }) })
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
await postActivity({ appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: 'ChatGPT - Google Chrome' }, 'ChatGPT 活动')
await postActivity({ appName: 'DeepSeek', processName: 'deepseek.exe', windowTitle: 'DeepSeek - 新对话' }, 'DeepSeek 活动')
await postActivity({ appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: '系统设置 - Google Chrome' }, '普通浏览器活动')

const aiAudit = await api(`/api/network-audit/ai-tools?limit=100&deviceIds=${deviceId}`)
const chatgptRecord = aiAudit.body.data.items.find((item) => item.deviceId === deviceId && item.ai?.tool === 'ChatGPT')
const deepseekRecord = aiAudit.body.data.items.find((item) => item.deviceId === deviceId && item.ai?.tool === 'DeepSeek')
assert(aiAudit.status === 200 && chatgptRecord && deepseekRecord, `AI 调用 API 未返回网页 AI 和桌面 AI：${JSON.stringify(aiAudit.body)}`)
assert(chatgptRecord.ai.kind === '网页 AI' && deepseekRecord.ai.kind === '桌面 AI', 'AI 工具类型识别不正确')
assert(!aiAudit.body.data.items.some((item) => item.windowTitle === '系统设置 - Google Chrome'), '普通浏览器活动被误判为 AI 调用')
assert(aiAudit.body.data.stats.tools >= 2, 'AI 工具数量统计不正确')
const allAiAudit = await api('/api/network-audit/ai-tools?limit=100')
assert(allAiAudit.status === 200 && allAiAudit.body.data.items.some((item) => item.deviceId === deviceId), '公司级全部员工视图无法读取 AI 调用记录')
const access = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
assert(access.body.data.items.some((item) => item.id === chatgptRecord.id), '网络访问 API 未包含网页 AI 活动')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'AiToolUser123' }) })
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
  await page.locator('.module-nav').getByRole('button', { name: 'AI调用程序', exact: true }).click()
  await page.waitForSelector('.network-access-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('ChatGPT', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.network-access-page').innerText()
  assert(text.includes('AI调用程序') && text.includes('ChatGPT · 网页 AI') && text.includes('DeepSeek · 桌面 AI'), 'AI 调用页面未展示网页 AI 和桌面 AI')
  assert(text.includes(`ai-tool-agent-${suffix}`), 'AI 调用页面未展示设备信息')
  assert(!text.includes('系统设置 - Google Chrome'), 'AI 调用页面展示了普通浏览器活动')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.getByText(`范围：${employeeName}`, { exact: false }).waitFor({ timeout: 10000 })
  await page.waitForTimeout(500)
  text = await page.locator('.network-access-page').innerText()
  assert(text.includes('ChatGPT') && text.includes('DeepSeek'), '员工范围没有显示自己的 AI 调用记录')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/ai-tool-audit.png' })

  const totalCard = page.locator('.app-control-stats article').filter({ hasText: 'AI调用记录' }).first()
  const totalBefore = Number(await totalCard.locator('b').innerText())
  const chatgptRow = page.locator('.network-access-list article').filter({ hasText: 'ChatGPT · 网页 AI' }).first()
  await chatgptRow.locator('.network-access-delete-one').click()
  await page.getByText('已删除 1 条AI调用记录', { exact: false }).waitFor({ timeout: 10000 })
  assert(await page.locator('.network-access-list article').filter({ hasText: 'ChatGPT · 网页 AI' }).count() === 0, '删除后 AI 调用记录仍然留在页面')
  assert(Number(await totalCard.locator('b').innerText()) === totalBefore - 1, '删除后 AI 调用记录总数没有减少 1')

  const aiAfterDelete = await api(`/api/network-audit/ai-tools?limit=100&deviceIds=${deviceId}`)
  const accessAfterDelete = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
  assert(!aiAfterDelete.body.data.items.some((item) => item.id === chatgptRecord.id), '删除后 AI 调用 API 仍返回该记录')
  assert(!accessAfterDelete.body.data.items.some((item) => item.id === chatgptRecord.id), '删除后网络访问 API 仍返回网页 AI 记录')
  assert(aiAfterDelete.body.data.items.some((item) => item.id === deepseekRecord.id), '删除 ChatGPT 时误删了 DeepSeek 记录')
  assert(accessAfterDelete.body.data.items.some((item) => item.windowTitle === '系统设置 - Google Chrome'), '删除 AI 记录时误删了普通浏览器活动')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ apiLoaded: true, pageLoaded: true, webAiDetected: true, desktopAiDetected: true, nonAiExcluded: true, employeeScopeFiltered: true, deleteRemovedFromBothViews: true, totalDecremented: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
