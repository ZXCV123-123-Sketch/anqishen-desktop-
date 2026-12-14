import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `磁盘信息部门-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
let employeeId = null
let running = true
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `disk-list-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.18-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `磁盘员工-${suffix}`
const username = `disklist${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `DK-${suffix}`, departmentId, password: 'DiskList123' }) })
employeeId = employee.body.data.id
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'DiskList123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'disk-list') {
        const result = {
          capturedAt: new Date().toISOString(), platform: 'windows', totalCount: 2, truncated: false,
          disks: [
            { name: '系统 (C:)', device: 'C:', mountPoint: 'C:\\', fileSystem: 'NTFS', diskType: '系统盘', totalBytes: 536870912000, freeBytes: 214748364800, usedBytes: 322122547200, usedPercent: 60, readOnly: false, source: '系统分区' },
            { name: '资料 (D:)', device: 'D:', mountPoint: 'D:\\', fileSystem: 'NTFS', diskType: '本地磁盘', totalBytes: 1099511627776, freeBytes: 79000000000, usedBytes: 1020511627776, usedPercent: 92.8, readOnly: false, source: '系统分区' },
          ],
        }
        await fetch(`${base}/api/agent/commands/${command.id}/result`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId, status: 'success', result }) })
      }
    } catch {}
    await sleep(250)
  }
})()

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
  await page.locator('.primary-nav').getByRole('button', { name: '终端信息', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '磁盘信息', exact: true }).click()
  await page.waitForSelector('.disk-list-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.disk-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  const text = await page.locator('.disk-list-page').innerText()
  assert(text.includes('系统 (C:)') && text.includes('资料 (D:)'), '磁盘信息未展示分区')
  assert(text.includes('NTFS') && text.includes('系统盘'), '磁盘信息未展示文件系统或磁盘类型')
  assert(text.includes('92.8%') && text.includes('空间不足'), '磁盘信息未展示使用率告警')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/disk-list.png' })
  const search = page.locator('.disk-list-toolbar input')
  await search.fill('资料')
  await page.waitForTimeout(300)
  assert(await page.locator('.disk-list-row:not(.is-head)').count() === 1, '磁盘信息搜索过滤失败')
  assert((await page.locator('.disk-list-row:not(.is-head)').first().innerText()).includes('92.8%'), '磁盘搜索结果不正确')
  await search.fill('')
  const statusFilter = page.locator('.disk-status-filter')
  await statusFilter.selectOption('warning')
  await page.waitForTimeout(300)
  assert(await page.locator('.disk-list-row:not(.is-head)').count() === 1, '空间不足状态筛选失败')
  assert((await page.locator('.disk-list-row:not(.is-head)').first().innerText()).includes('资料 (D:)'), '空间不足筛选结果不正确')
  await statusFilter.selectOption('normal')
  await page.waitForTimeout(300)
  assert(await page.locator('.disk-list-row:not(.is-head)').count() === 1, '正常状态筛选失败')
  assert((await page.locator('.disk-list-row:not(.is-head)').first().innerText()).includes('系统 (C:)'), '正常筛选结果不正确')
  await statusFilter.selectOption('all')
  await page.getByRole('button', { name: '刷新' }).click()
  await page.locator('.disk-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, diskData: true, fileSystem: true, usageWarning: true, searchFilter: true, statusFilter: true, refresh: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}