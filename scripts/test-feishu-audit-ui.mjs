import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `飞书部门-${suffix}`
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
assert(department.status === 201, `飞书测试部门创建失败：${department.status} ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `feishu-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `飞书员工-${suffix}`
const employeeUsername = `feishuuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `FS-${suffix}`, departmentId, password: 'FeishuUser123' }) })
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
await postActivity({ appName: 'Feishu', processName: 'Feishu.exe', windowTitle: '项目群 - 飞书' }, '飞书桌面活动')
await postActivity({ appName: 'Microsoft Edge', processName: 'msedge.exe', windowTitle: '项目群聊 - 飞书 - Microsoft Edge' }, '飞书网页活动')
await postActivity({ appName: 'DingTalk', processName: 'DingTalk.exe', windowTitle: '钉钉项目群 - 钉钉' }, '钉钉对照活动')
await postActivity({ appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: '系统设置 - Google Chrome' }, '普通浏览器活动')

const feishuAudit = await api(`/api/network-audit/im-tools?limit=100&deviceIds=${deviceId}&tool=${encodeURIComponent('飞书')}`)
assert(feishuAudit.status === 200 && feishuAudit.body.data.items.length >= 2, `飞书 API 未返回专属记录：${JSON.stringify(feishuAudit.body)}`)
assert(feishuAudit.body.data.items.every((item) => item.im?.tool === '飞书'), '飞书 API 混入了其他聊天工具')
const webRecord = feishuAudit.body.data.items.find((item) => item.windowTitle === '项目群聊 - 飞书 - Microsoft Edge')
assert(webRecord?.im.kind === '网页聊天' && webRecord?.im.conversationTitle === '项目群聊', '飞书网页会话识别不正确')
const allFeishuAudit = await api(`/api/network-audit/im-tools?limit=100&tool=${encodeURIComponent('飞书')}`)
assert(allFeishuAudit.status === 200 && allFeishuAudit.body.data.items.some((item) => item.deviceId === deviceId), '公司级全部员工视图无法读取飞书记录')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'FeishuUser123' }) })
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
  await page.locator('.module-nav').getByRole('button', { name: '飞书', exact: true }).click()
  await page.waitForSelector('.network-access-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('项目群', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.getByText('飞书 · 网页聊天', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.getByText('飞书 · 桌面客户端', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.network-access-page').innerText()
  assert(text.includes('飞书') && text.includes(`feishu-agent-${suffix}`), '飞书页面未展示记录或设备')
  assert(!text.includes('钉钉项目群 - 钉钉'), '飞书页面混入了钉钉记录')
  assert(!text.includes('系统设置 - Google Chrome'), '飞书页面混入了普通浏览器活动')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.getByText(`范围：${employeeName}`, { exact: false }).waitFor({ timeout: 10000 })
  await page.waitForTimeout(500)
  text = await page.locator('.network-access-page').innerText()
  assert(text.includes('项目群 - 飞书') && text.includes('项目群聊 - 飞书'), '员工范围没有显示自己的飞书记录')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/feishu-audit.png' })

  const totalCard = page.locator('.app-control-stats article').filter({ hasText: '飞书聊天记录' }).first()
  const totalBefore = Number(await totalCard.locator('b').innerText())
  const webRow = page.locator('.network-access-list article').filter({ hasText: '项目群聊 - 飞书' }).first()
  await webRow.locator('.network-access-delete-one').click()
  await page.getByText('已删除 1 条飞书聊天记录', { exact: false }).waitFor({ timeout: 10000 })
  assert(await page.locator('.network-access-list article').filter({ hasText: '项目群聊 - 飞书' }).count() === 0, '删除后飞书记录仍然留在页面')
  assert(Number(await totalCard.locator('b').innerText()) === totalBefore - 1, '删除后飞书记录总数没有减少 1')

  const feishuAfterDelete = await api(`/api/network-audit/im-tools?limit=100&deviceIds=${deviceId}&tool=${encodeURIComponent('飞书')}`)
  const allImAfterDelete = await api(`/api/network-audit/im-tools?limit=100&deviceIds=${deviceId}`)
  const accessAfterDelete = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
  assert(!feishuAfterDelete.body.data.items.some((item) => item.id === webRecord.id), '删除后飞书 API 仍返回该记录')
  assert(!accessAfterDelete.body.data.items.some((item) => item.id === webRecord.id), '删除后网络访问 API 仍返回飞书网页记录')
  assert(allImAfterDelete.body.data.items.some((item) => item.im?.tool === '钉钉'), '删除飞书记录时误删了钉钉记录')
  assert(feishuAfterDelete.body.data.items.some((item) => item.windowTitle === '项目群 - 飞书'), '删除飞书网页记录时误删了桌面记录')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ apiLoaded: true, pageLoaded: true, providerFiltered: true, webAndDesktopDetected: true, otherImExcluded: true, employeeScopeFiltered: true, deleteRemovedFromBothViews: true, totalDecremented: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
