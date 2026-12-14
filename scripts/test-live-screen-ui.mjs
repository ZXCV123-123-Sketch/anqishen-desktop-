import { chromium } from 'playwright'
import fs from 'node:fs'
import { WebSocket as NodeWebSocket } from 'ws'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `实时屏幕部门-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
let employeeId = null
let running = true
const imageBase64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2560" height="1600"><rect width="2560" height="1600" fill="#1f6feb"/><text x="80" y="120" fill="white" font-size="48">Live Screen Test</text></svg>').toString('base64')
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `live-screen-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.22-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `屏幕员工-${suffix}`
const username = `livescreen${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `LS-${suffix}`, departmentId, password: 'LiveScreen123' }) })
employeeId = employee.body.data.id
const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'LiveScreen123' }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const agentSocket = new NodeWebSocket(`ws://127.0.0.1:8787/agent-ws?deviceId=${deviceId}`, { headers: { Authorization: `Bearer ${agent.body.data.agentToken}` } })
await new Promise((resolve, reject) => { agentSocket.once('open', resolve); agentSocket.once('error', reject) })
let frameTimer = null
agentSocket.on('message', (data) => {
  let event = null
  try { event = JSON.parse(data.toString()) } catch {}
  if (event?.type === 'screen-stream-start') {
    if (frameTimer) clearInterval(frameTimer)
    const sendFrame = () => {
      if (agentSocket.readyState !== NodeWebSocket.OPEN) return
      agentSocket.send(JSON.stringify({ type: 'screen-frame', streamId: event.streamId, capturedAt: new Date().toISOString(), platform: 'windows', format: 'svg+xml', width: 2560, height: 1600, sourceWidth: 2560, sourceHeight: 1600, imageBase64 }))
    }
    sendFrame()
    frameTimer = setInterval(sendFrame, 500)
  }
  if (event?.type === 'screen-stream-stop' && frameTimer) {
    clearInterval(frameTimer)
    frameTimer = null
  }
})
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
  await page.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '实时屏幕', exact: true }).click()
  await page.waitForSelector('.live-screen-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  try {
    await page.locator('.live-screen-image-button img').waitFor({ timeout: 15000 })
  } catch (error) {
    console.error(await page.locator('body').innerText())
    fs.mkdirSync('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/live-screen-timeout.png' })
    throw error
  }
  const stageBox = await page.locator('.live-screen-stage').boundingBox()
  const imageBox = await page.locator('.live-screen-image-button img').boundingBox()
  assert(stageBox && imageBox, '无法读取实时屏幕显示区域')
  assert(imageBox.x >= stageBox.x - 1 && imageBox.y >= stageBox.y - 1 && imageBox.x + imageBox.width <= stageBox.x + stageBox.width + 1 && imageBox.y + imageBox.height <= stageBox.y + stageBox.height + 1, '实时屏幕画面超出可视区域')
  const text = await page.locator('.live-screen-page').innerText()
  assert(text.includes('2560 × 1600'), '实时屏幕未展示源屏幕分辨率')
  assert(text.includes('2560 × 1600'), '实时屏幕未展示传输分辨率')
  assert(text.includes('实时共享中'), '实时屏幕未展示画面状态')
  assert(await page.locator('.live-screen-auto-refresh input').isChecked() === true, '实时屏幕应默认开启实时共享')
  await page.locator('.live-screen-interval').selectOption('3')
  assert(await page.locator('.live-screen-interval').inputValue() === '3', '实时屏幕帧率设置失败')
  await page.locator('.live-screen-auto-refresh input').uncheck()
  await page.getByText('已暂停', { exact: true }).first().waitFor({ timeout: 5000 })
  await page.locator('.live-screen-auto-refresh input').check()
  await page.locator('.live-screen-image-button img').waitFor({ timeout: 15000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/live-screen.png' })
  await page.locator('.live-screen-image-button').click()
  await page.locator('.live-screen-fullscreen').waitFor({ timeout: 5000 })
  await page.locator('.live-screen-close').click()
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, imageRendered: true, resolution: true, streamingControl: true, fullscreen: true, errors }, null, 2))
} finally {
  if (frameTimer) clearInterval(frameTimer)
  agentSocket.close()
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
