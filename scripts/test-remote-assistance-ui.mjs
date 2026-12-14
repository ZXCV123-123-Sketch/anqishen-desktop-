import { chromium } from 'playwright'
import fs from 'node:fs'
import { WebSocket as NodeWebSocket } from 'ws'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `远程协助部门-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
let employeeId = null
let running = true
const imageBase64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#174f83"/><rect x="80" y="80" width="1440" height="740" rx="18" fill="#f7fbff"/><text x="120" y="180" fill="#23415d" font-size="44">Remote Assistance Test</text><circle cx="1320" cy="650" r="70" fill="#3d8f58"/></svg>').toString('base64')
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
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `remote-assist-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.29-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `协助员工-${suffix}`
const username = `remoteassist${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `RA-${suffix}`, departmentId, password: 'RemoteAssist123' }) })
employeeId = employee.body.data.id
const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'RemoteAssist123' }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })

const agentSocket = new NodeWebSocket(`ws://127.0.0.1:8787/agent-ws?deviceId=${deviceId}`, { headers: { Authorization: `Bearer ${agent.body.data.agentToken}` } })
await new Promise((resolve, reject) => { agentSocket.once('open', resolve); agentSocket.once('error', reject) })
const remoteInputs = []
let frameTimer = null
agentSocket.on('message', (data) => {
  let event = null
  try { event = JSON.parse(data.toString()) } catch {}
  if (event?.type === 'screen-stream-start') {
    if (frameTimer) clearInterval(frameTimer)
    const sendFrame = () => {
      if (agentSocket.readyState !== NodeWebSocket.OPEN) return
      agentSocket.send(JSON.stringify({ type: 'screen-frame', streamId: event.streamId, capturedAt: new Date().toISOString(), platform: 'windows', format: 'svg+xml', width: 1600, height: 900, sourceWidth: 2560, sourceHeight: 1600, imageBase64 }))
    }
    sendFrame()
    frameTimer = setInterval(sendFrame, 500)
  }
  if (event?.type === 'screen-stream-stop' && frameTimer) {
    clearInterval(frameTimer)
    frameTimer = null
  }
  if (event?.type === 'remote-input') remoteInputs.push(event.input)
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
  await page.locator('.module-nav').getByRole('button', { name: '远程协助', exact: true }).click()
  await page.waitForSelector('.remote-assistance-page')
  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  try {
    await page.locator('.remote-assistance-screen').waitFor({ timeout: 15000 })
  } catch (error) {
    console.error(await page.locator('body').innerText())
    fs.mkdirSync('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/remote-assistance-timeout.png', fullPage: true })
    throw error
  }

  const text = await page.locator('.remote-assistance-page').innerText()
  assert(text.includes('2560 × 1600'), '远程协助未展示源屏幕分辨率')
  assert(text.includes('1600 × 900'), '远程协助未展示传输分辨率')
  assert(text.includes('只读查看'), '远程协助应默认保持只读查看')

  await page.getByRole('button', { name: '开始控制', exact: true }).click()
  await page.getByRole('button', { name: '结束控制', exact: true }).waitFor({ timeout: 5000 })
  await page.getByText('控制中', { exact: true }).first().waitFor({ timeout: 5000 })

  const image = page.locator('.remote-assistance-screen')
  const imageBox = await image.boundingBox()
  assert(imageBox, '无法读取远程协助画面')
  await image.click({ position: { x: imageBox.width * 0.4, y: imageBox.height * 0.5 } })
  await image.click({ button: 'right', position: { x: imageBox.width * 0.7, y: imageBox.height * 0.6 } })
  await page.locator('[data-key="backspace"]').click()
  await page.locator('.remote-text-input').fill('远程协助自动化测试')
  await page.getByRole('button', { name: '发送文字', exact: true }).click()

  const deadline = Date.now() + 5000
  while (remoteInputs.length < 4 && Date.now() < deadline) await sleep(100)
  assert(remoteInputs.length >= 4, `远程输入未完整转发，实际收到 ${remoteInputs.length} 条`)
  assert(remoteInputs.some((input) => input.kind === 'click' && input.button === 'left'), '未转发鼠标左键操作')
  assert(remoteInputs.some((input) => input.kind === 'click' && input.button === 'right'), '未转发鼠标右键操作')
  assert(remoteInputs.some((input) => input.kind === 'key' && input.key === 'backspace'), '未转发键盘操作')
  assert(remoteInputs.some((input) => input.kind === 'text' && input.text === '远程协助自动化测试'), '未转发文字输入')
  assert(errors.length === 0, errors.join(' | '))

  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/remote-assistance.png' })
  await page.getByRole('button', { name: '结束控制', exact: true }).click()
  await page.getByRole('button', { name: '开始控制', exact: true }).waitFor({ timeout: 5000 })
  console.log(JSON.stringify({ pageLoaded: true, streamRendered: true, controlEnabled: true, mouseLeft: true, mouseRight: true, keyboard: true, textInput: true, forwardedInputs: remoteInputs.length, errors }, null, 2))
} finally {
  running = false
  if (frameTimer) clearInterval(frameTimer)
  agentSocket.close()
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
