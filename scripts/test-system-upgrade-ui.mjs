import { chromium } from 'playwright'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const deviceName = `UI升级测试终端-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
const commandIds = []
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `UI升级测试部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const device = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: deviceName, departmentId, ip: '10.76.8.31', os: 'Windows 11', online: true }) })
  deviceId = device.body.data.id
  db.prepare("UPDATE devices SET agent_enrolled_at = ?, agent_token_hash = ?, agent_version = ?, online = 1, last_seen_at = ?, updated_at = ? WHERE id = ?").run(new Date().toISOString(), `ui-test-${suffix}`, '0.0.1', new Date().toISOString(), new Date().toISOString(), deviceId)

  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(450)
    await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
    await page.locator('.login-submit').click()
    await page.waitForSelector('.app-shell')
    await page.locator('.primary-nav').getByRole('button', { name: '系统管理', exact: true }).click()
    await page.locator('.module-nav-system').getByRole('button', { name: '系统升级', exact: true }).click()
    await page.waitForSelector('.system-upgrade-page')
    await page.locator('.system-upgrade-versions article.is-package').waitFor({ timeout: 10000 })
    const row = page.locator('.system-upgrade-row', { hasText: deviceName })
    await row.waitFor({ timeout: 10000 })
    assert(await row.locator('.system-upgrade-version.is-outdated').count() === 1, '落后版本标识没有显示')
    await row.locator('input[type=checkbox]').check()
    await page.getByRole('button', { name: /升级已选/ }).click()
    await page.locator('.system-upgrade-confirm').waitFor({ timeout: 5000 })
    await page.getByRole('button', { name: '确认升级', exact: true }).click()
    await page.locator('.system-upgrade-notice', { hasText: '已向 1 台终端下发' }).waitFor({ timeout: 5000 })
    const commands = db.prepare("SELECT id FROM agent_commands WHERE device_id = ? AND command_type = 'agent-upgrade'").all(deviceId)
    commandIds.push(...commands.map((command) => command.id))
    assert(commands.length === 1, 'UI 升级没有创建 Agent 命令')
    await page.getByRole('button', { name: '升级记录', exact: true }).click()
    await page.locator('.system-upgrade-history-row', { hasText: deviceName }).waitFor({ timeout: 5000 })
    await page.screenshot({ path: 'test-results/system-upgrade-page.png' })
    await context.close()
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ upgradeCenterLoaded: true, latestPackageVisible: true, outdatedDevice: true, selection: true, confirmDialog: true, batchUpgrade: true, historyVisible: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  commandIds.forEach((id) => db.prepare('DELETE FROM agent_commands WHERE id = ?').run(id))
  if (deviceId) db.prepare('DELETE FROM devices WHERE id = ?').run(deviceId)
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}