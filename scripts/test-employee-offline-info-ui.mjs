import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `离线信息部门-${suffix}`
const employeeName = `离线员工-${suffix}`
const username = `offline${suffix}`
const password = 'OfflineInfo123'
let cookie = ''
let departmentId = null
let employeeId = null
let deviceId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const device = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: `离线电脑-${suffix}`, departmentId, ip: '10.110.0.20', os: 'Windows 11', online: true }) })
deviceId = device.body.data.id
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `OFF-${suffix}`, departmentId, password }) })
employeeId = employee.body.data.id
const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/portal/current-device`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
const offlinePresenceResponse = await fetch(`${base}/api/presence/offline`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
const offlinePresence = await offlinePresenceResponse.json()
assert(offlinePresenceResponse.ok && offlinePresence.data.active === false, `员工退出后设备在场状态没有失效: ${offlinePresenceResponse.status} ${JSON.stringify(offlinePresence)}`)
const overviewResponse = await fetch(`${base}/api/portal/overview`, { headers: { Cookie: employeeCookie } })
const overview = await overviewResponse.json()
assert(overview.data.devices.find((item) => item.id === deviceId)?.presence?.active === false, '员工门户仍显示当前设备在线使用者')
const offline = await api(`/api/devices/${deviceId}`, { method: 'PATCH', body: JSON.stringify({ online: false }) })
assert(offline.status === 200 && offline.body.data.online === false, '设备未切换为离线状态')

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
  await page.locator('.tree-row', { hasText: employeeName }).first().click()
  await page.waitForSelector('.basic-info-page')
  await page.locator('.device-offline-notice').waitFor({ timeout: 10000 })
  const notice = await page.locator('.device-offline-notice').innerText()
  assert(notice.includes('终端当前离线') && notice.includes('最后心跳'), '离线提示没有说明最后采集信息')
  const heading = await page.locator('.basic-page-head').innerText()
  assert(heading.includes('最后采集信息'), '离线终端仍被标记为当前基本信息')
  const statusPill = await page.locator('.device-live-pill').innerText()
  assert(statusPill.includes('当前离线'), '员工退出后状态仍显示当前在线')
  const statusRow = await page.locator('.basic-field-row', { hasText: '状态' }).first().innerText()
  assert(statusRow.includes('当前离线'), '基本信息状态字段未切换为当前离线')
  const actionButtons = page.locator('.device-hero-actions button')
  assert(await actionButtons.count() === 3, '终端在线操作数量异常')
  for (let index = 0; index < 3; index += 1) assert(await actionButtons.nth(index).isDisabled(), '离线终端仍允许执行在线操作')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/employee-offline-info.png' })
  await page.getByRole('button', { name: '时间画像', exact: true }).click()
  await page.locator('.portrait-tracking-stopped').waitFor({ timeout: 10000 })
  const portraitNotice = await page.locator('.portrait-tracking-stopped').innerText()
  assert(portraitNotice.includes('员工已退出登录') && portraitNotice.includes('停止记录新的时间画像数据'), '时间画像没有展示员工退出后的停止采集提示')
  const statusSegments = await page.locator('.track').filter({ hasText: '状态' }).first().locator('.segment').evaluateAll((nodes) => nodes.map((node) => ({ tone: node.dataset.tone, start: Number(node.dataset.start), end: Number(node.dataset.end) })))
  const offlineSegment = statusSegments.find((segment) => segment.tone === 'offline')
  assert(offlineSegment, '时间画像没有展示离线时间段')
  assert(!statusSegments.some((segment) => segment.tone === 'online' && segment.start >= offlineSegment.start), '员工退出后仍展示在线时间段')
  await page.screenshot({ path: 'test-results/employee-logout-time-portrait-stopped.png' })
  await page.locator('.primary-nav').getByRole('button', { name: '终端信息', exact: true }).click()
  await page.locator('.tree-row', { hasText: employeeName }).first().click()
  for (const item of ['窗口列表', '进程列表', '服务列表', '启动项', '账户列表', '软件列表', '设备列表', '共享列表', '磁盘信息', '远程文件', '实时流量', '通信列表']) {
    await page.locator('.module-nav').getByRole('button', { name: item, exact: true }).click()
    const state = page.locator('.workspace-state.is-empty', { hasText: '已退出登录' }).first()
    await state.waitFor({ timeout: 10000 })
    assert((await state.innerText()).includes('终端信息已停止展示'), `离线员工仍可查看${item}`)
  }
  await page.locator('.primary-nav').getByRole('button', { name: '首页', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '远程文件', exact: true }).click()
  await page.locator('.workspace-state.is-empty', { hasText: '已退出登录' }).first().waitFor({ timeout: 10000 })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ offlineState: true, presenceDeactivated: true, lastSnapshotNotice: true, onlineActionsDisabled: true, timePortraitStopped: true, terminalInfoHidden: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}

