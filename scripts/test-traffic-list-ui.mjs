import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `实时流量部门-${suffix}`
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `traffic-list-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.20-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `流量员工-${suffix}`
const username = `trafficlist${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `TL-${suffix}`, departmentId, password: 'TrafficList123' }) })
employeeId = employee.body.data.id
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'TrafficList123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const mockAgent = (async () => {
  while (running) {
    try {
      const response = await fetch(`${base}/api/agent/commands/next`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` }, body: JSON.stringify({ deviceId }) })
      const payload = await response.json()
      const command = payload?.data?.command
      if (command?.type === 'traffic-list') {
        const result = {
          capturedAt: new Date().toISOString(), platform: 'windows', sampleSeconds: 1.2, totalCount: 2, truncated: false,
          interfaces: [
            { name: 'Wi-Fi', status: 'up', addresses: ['192.168.1.20/24', 'fe80::1234/64'], mac: 'AA:BB:CC:DD:EE:01', mtu: 1500, uploadBytesPerSecond: 125000, downloadBytesPerSecond: 2500000, totalUploadBytes: 104857600, totalDownloadBytes: 524288000, packetsSent: 12000, packetsReceived: 45000, errors: 0, dropped: 0, loopback: false },
            { name: 'Ethernet', status: 'down', addresses: [], mac: 'AA:BB:CC:DD:EE:02', mtu: 1500, uploadBytesPerSecond: 0, downloadBytesPerSecond: 0, totalUploadBytes: 0, totalDownloadBytes: 0, packetsSent: 0, packetsReceived: 0, errors: 2, dropped: 1, loopback: false },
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
  await page.locator('.module-nav').getByRole('button', { name: '实时流量', exact: true }).click()
  await page.waitForSelector('.traffic-list-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.traffic-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  const text = await page.locator('.traffic-list-page').innerText()
  assert(text.includes('Wi-Fi') && text.includes('Ethernet'), '实时流量未展示网卡')
  assert(text.includes('2.4 MB/s') && text.includes('122 KB/s'), '实时流量未展示上下行速率')
  assert(text.includes('192.168.1.20/24') && text.includes('AA:BB:CC:DD:EE:01'), '实时流量未展示 IP 或 MAC')
  assert(text.includes('错误 2') && text.includes('丢失 1'), '实时流量未展示错误统计')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/traffic-list.png' })
  const statusFilter = page.locator('.traffic-status-filter')
  await statusFilter.selectOption('down')
  await page.waitForTimeout(300)
  assert(await page.locator('.traffic-list-row:not(.is-head)').count() === 1, '未连接网卡筛选失败')
  assert((await page.locator('.traffic-list-row:not(.is-head)').first().innerText()).includes('Ethernet'), '未连接筛选结果不正确')
  await statusFilter.selectOption('up')
  await page.waitForTimeout(300)
  assert(await page.locator('.traffic-list-row:not(.is-head)').count() === 1, '已连接网卡筛选失败')
  await statusFilter.selectOption('all')
  const search = page.locator('.traffic-list-toolbar input')
  await search.fill('192.168.1.20')
  await page.waitForTimeout(300)
  assert(await page.locator('.traffic-list-row:not(.is-head)').count() === 1, '实时流量搜索失败')
  await search.fill('')
  await page.getByRole('button', { name: '刷新' }).click()
  await page.locator('.traffic-list-row:not(.is-head)').first().waitFor({ timeout: 15000 })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, trafficData: true, rates: true, addresses: true, statusFilter: true, searchFilter: true, refresh: true, errors }, null, 2))
} finally {
  running = false
  await mockAgent
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}