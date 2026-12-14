import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `网络访问部门-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
let secondDeviceId = null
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `network-audit-ui-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const enrollmentB = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agentB = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollmentB.body.data.enrollmentToken, hostname: `network-audit-other-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
secondDeviceId = agentB.body.data.deviceId
const employeeName = `网络员工-${suffix}`
const employeeUsername = `netuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `NET-${suffix}`, departmentId, password: 'NetworkUser123' }) })
employeeId = employee.body.data.id
const now = new Date()
const startedAt = new Date(now.getTime() - 60_000).toISOString()
const activityResponse = await fetch(`${base}/api/agent/activity`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: 'GitHub https://github.com/explore', startedAt, endedAt: now.toISOString(), durationSeconds: 60, active: true }),
})
assert(activityResponse.status === 201, '浏览器活动创建失败')
const secondActivity = await fetch(`${base}/api/agent/activity`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentB.body.data.agentToken}` },
  body: JSON.stringify({ deviceId: secondDeviceId, appName: 'Microsoft Edge', processName: 'msedge.exe', windowTitle: 'Other https://other.example.com', startedAt, endedAt: now.toISOString(), durationSeconds: 60, active: true }),
})
assert(secondActivity.status === 201, '第二台电脑浏览器活动创建失败')
const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'NetworkUser123' }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')
for (let index = 0; index < 20; index += 1) {
  const extraResponse = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: `GitHub scroll test ${index} https://github.com/explore`, startedAt, endedAt: now.toISOString(), durationSeconds: 60, active: true }),
  })
  assert(extraResponse.status === 201, '浏览器滚动测试活动创建失败')
}
const access = await api('/api/network-audit/access?limit=100&q=GitHub')
assert(access.status === 200 && access.body.data.items.some((item) => item.deviceId === deviceId && item.appName === 'Google Chrome'), `网络访问 API 未返回浏览器活动：${access.status} ${JSON.stringify(access.body)}`)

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
  await page.locator('.module-nav').getByRole('button', { name: '网络访问', exact: true }).click()
  await page.waitForSelector('.network-access-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('github.com', { exact: true }).first().waitFor({ timeout: 10000 })
  const text = await page.locator('.network-access-page').innerText()
  assert(text.includes('网络访问') && text.includes('Google Chrome'), '网络访问页面未展示浏览器活动')
  assert(text.includes(`network-audit-ui-agent-${suffix}`), '网络访问页面未显示设备信息')
  const list = page.locator('.network-access-list')
  const beforeScroll = await list.evaluate((element) => ({ clientHeight: element.clientHeight, scrollHeight: element.scrollHeight, scrollTop: element.scrollTop }))
  assert(beforeScroll.scrollHeight > beforeScroll.clientHeight, '网络访问记录区域没有可滚动高度')
  await list.hover()
  await page.mouse.wheel(0, 700)
  await page.waitForTimeout(200)
  const afterScrollTop = await list.evaluate((element) => element.scrollTop)
  assert(afterScrollTop > 0, '网络访问记录区域无法滚动')
  const employeeRow = page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first()
  await employeeRow.click()
  await page.getByText(`范围：${employeeName}`, { exact: false }).waitFor({ timeout: 10000 })
  await page.waitForTimeout(500)
  const employeeScopedText = await page.locator('.network-access-page').innerText()
  assert(employeeScopedText.includes(`network-audit-ui-agent-${suffix}`), '员工范围没有显示自己的电脑记录')
  assert(!employeeScopedText.includes(`network-audit-other-${suffix}`), '员工范围混入了其他员工电脑记录')
  await page.getByRole('button', { name: '查看全部员工' }).click()
  await page.getByText('范围：全部员工', { exact: false }).waitFor({ timeout: 10000 })
  await page.locator('.network-access-list').getByText(`network-audit-other-${suffix}`, { exact: false }).first().waitFor({ timeout: 10000 })
  const selectAll = page.locator('.network-access-select-all input')
  const selectableRows = page.locator('.network-access-list article')
  await selectableRows.first().locator('.network-access-check input').check()
  assert(await selectAll.evaluate((element) => element.indeterminate), '部分选中时全选框没有半选状态')
  await selectAll.check()
  const selectedRowCount = await selectableRows.count()
  assert((await page.getByRole('button', { name: /删除选中/ }).innerText()).includes(`(${selectedRowCount})`), '全选后删除数量不正确')
  await selectAll.uncheck()
  assert(await page.getByRole('button', { name: /删除选中/ }).isDisabled(), '取消全选后删除按钮仍可用')
  const deleteRow = page.locator('.network-access-list article', { hasText: 'GitHub scroll test 0' }).first()
  await deleteRow.waitFor({ timeout: 10000 })
  await deleteRow.locator('.network-access-check input').check()
  await page.getByRole('button', { name: /删除选中/ }).click()
  await page.getByText('已删除 1 条网络访问记录', { exact: false }).waitFor({ timeout: 10000 })
  assert(await page.locator('.network-access-list article', { hasText: 'GitHub scroll test 0' }).count() === 0, '删除后网络访问记录仍然存在')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/network-access.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ apiLoaded: true, pageLoaded: true, browserActivityVisible: true, deviceVisible: true, employeeScopeFiltered: true, allEmployeesToggle: true, selectAll: true, deleteRecord: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (secondDeviceId) await api(`/api/devices/${secondDeviceId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
