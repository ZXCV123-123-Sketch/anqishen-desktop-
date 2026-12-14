import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let departmentId = null
let deviceId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const departmentName = `网络搜索部门-${suffix}`
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `network-search-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const now = new Date()
const activityResponse = await fetch(`${base}/api/agent/activity`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: '测试搜索关键词 - Google 搜索', startedAt: new Date(now.getTime() - 60_000).toISOString(), endedAt: now.toISOString(), durationSeconds: 60, active: true }),
})
assert(activityResponse.status === 201, '搜索活动创建失败')
const falsePositiveTitle = '安企神软件 - 时间画像 - Google Chrome'
const falsePositiveResponse = await fetch(`${base}/api/agent/activity`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: falsePositiveTitle, startedAt: new Date(now.getTime() - 30_000).toISOString(), endedAt: now.toISOString(), durationSeconds: 30, active: true }),
})
assert(falsePositiveResponse.status === 201, '普通浏览器活动创建失败')
const search = await api(`/api/network-audit/search?limit=100&deviceIds=${deviceId}`)
const searchRecord = search.body.data.items.find((item) => item.deviceId === deviceId && item.windowTitle === '测试搜索关键词 - Google 搜索')
assert(search.status === 200 && searchRecord, '网络搜索 API 未返回搜索活动')
assert(!search.body.data.items.some((item) => item.windowTitle === falsePositiveTitle), '普通 Google Chrome 窗口被误判为搜索记录')
const access = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
assert(access.status === 200 && access.body.data.items.some((item) => item.id === searchRecord.id), '网络访问 API 未包含同一条搜索活动')
assert(access.body.data.items.some((item) => item.windowTitle === falsePositiveTitle), '网络访问 API 未保留普通浏览器活动')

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
  await page.locator('.module-nav').getByRole('button', { name: '网络搜索', exact: true }).click()
  await page.waitForSelector('.network-access-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.locator('.network-access-page h2', { hasText: '网络搜索' }).waitFor({ timeout: 10000 })
  await page.getByText('测试搜索关键词', { exact: true }).first().waitFor({ timeout: 10000 })
  const text = await page.locator('.network-access-page').innerText()
  assert(text.includes('Google') && text.includes(`network-search-agent-${suffix}`), '网络搜索页面未展示搜索引擎或设备')
  assert(!text.includes(falsePositiveTitle), '网络搜索页面展示了普通浏览器窗口误报')
  const totalCard = page.locator('.app-control-stats article').filter({ hasText: '搜索记录' }).first()
  const totalBefore = Number(await totalCard.locator('b').innerText())
  const searchRow = page.locator('.network-access-list article').filter({ hasText: '测试搜索关键词' }).first()
  await searchRow.locator('.network-access-delete-one').click()
  await page.getByText('已删除 1 条搜索记录', { exact: false }).waitFor({ timeout: 10000 })
  assert(await page.locator('.network-access-list article').filter({ hasText: '测试搜索关键词' }).count() === 0, '删除后搜索记录仍然留在页面')
  assert(Number(await totalCard.locator('b').innerText()) === totalBefore - 1, '删除后搜索记录总数没有减少 1')
  const searchAfterDelete = await api(`/api/network-audit/search?limit=100&deviceIds=${deviceId}`)
  const accessAfterDelete = await api(`/api/network-audit/access?limit=100&deviceIds=${deviceId}`)
  assert(!searchAfterDelete.body.data.items.some((item) => item.id === searchRecord.id), '删除后网络搜索 API 仍返回该记录')
  assert(!accessAfterDelete.body.data.items.some((item) => item.id === searchRecord.id), '删除后网络访问 API 仍返回该记录')
  assert(accessAfterDelete.body.data.items.some((item) => item.windowTitle === falsePositiveTitle), '删除搜索记录时误删了普通浏览器活动')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/network-search.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ apiLoaded: true, pageLoaded: true, keywordVisible: true, searchEngineVisible: true, deviceVisible: true, falsePositiveExcluded: true, deleteRemovedFromBothViews: true, totalDecremented: true, errors }, null, 2))
} finally {
  await browser.close()
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
