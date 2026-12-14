import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `实时沟通部门-${suffix}`
const employeeName = `沟通员工-${suffix}`
const username = `chat${suffix}`
const password = 'ChatTest123'
let adminCookie = ''
let departmentId = null
let employeeId = null
let deviceId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(adminCookie ? { Cookie: adminCookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) adminCookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const device = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: `沟通设备-${suffix}`, departmentId, ip: '10.99.1.20', os: 'Windows 11', online: false }) })
deviceId = device.body.data.id
const employee = await api('/api/admin/employees', {
  method: 'POST',
  body: JSON.stringify({ username, displayName: employeeName, employeeNo: `CH-${suffix}`, departmentId, password }),
})
employeeId = employee.body.data.id

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
const loginPage = async (page, loginUsername, loginPassword) => {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill(loginUsername)
  await page.locator('.login-input input').nth(1).fill(loginPassword)
  await page.locator('.login-submit').click()
}
try {
  const employeeContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const employeePage = await employeeContext.newPage()
  employeePage.on('pageerror', (error) => errors.push(`employee: ${error.message}`))
  employeePage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`employee console: ${message.text()}`) })
  await loginPage(employeePage, username, password)
  await employeePage.waitForSelector('.employee-portal', { timeout: 15000 })
  await employeePage.evaluate(() => { window.__chatSounds = []; window.addEventListener('anqishen:notification-sound', (event) => window.__chatSounds.push(event.detail.kind)) })
  await employeePage.locator('.employee-portal-nav').getByRole('button', { name: /实时沟通/ }).click()
  await employeePage.waitForSelector('.employee-chat-modal')
  await employeePage.locator('.employee-chat-head-state', { hasText: '在线' }).waitFor({ timeout: 5000 })

  const adminContext = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  const adminPage = await adminContext.newPage()
  adminPage.on('pageerror', (error) => errors.push(`admin: ${error.message}`))
  adminPage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`admin console: ${message.text()}`) })
  await loginPage(adminPage, 'admin', 'admin123')
  await adminPage.waitForSelector('.app-shell')
  await adminPage.evaluate(() => { window.__chatSounds = []; window.addEventListener('anqishen:notification-sound', (event) => window.__chatSounds.push(event.detail.kind)) })
  await adminPage.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
  await adminPage.locator('.module-nav-toolbox').getByRole('button', { name: '实时沟通', exact: true }).click()
  await adminPage.waitForSelector('.realtime-chat-page')
  await adminPage.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await adminPage.locator('.realtime-chat-connection', { hasText: '实时连接正常' }).waitFor({ timeout: 5000 })

  const adminMessage = `管理员测试消息-${suffix}`
  const employeeReply = `员工已收到-${suffix}`
  await adminPage.locator('.realtime-chat-composer textarea').fill(adminMessage)
  await adminPage.getByRole('button', { name: '发送', exact: true }).click()
  await employeePage.locator('.employee-chat-bubble', { hasText: adminMessage }).waitFor({ timeout: 5000 })

  await employeePage.locator('.employee-chat-composer textarea').fill(employeeReply)
  await employeePage.locator('.employee-chat-composer').getByRole('button', { name: '发送', exact: true }).click()
  await adminPage.locator('.realtime-chat-bubble', { hasText: employeeReply }).waitFor({ timeout: 5000 })

  const unreadMessage = `未读提醒-${suffix}`
  const archiveName = `测试资料-${suffix}.zip`
  await adminPage.locator('.realtime-chat-composer input[type=file]').setInputFiles({ name: archiveName, mimeType: 'application/zip', buffer: Buffer.from(`archive-${suffix}`) })
  await employeePage.locator('.employee-chat-message .chat-attachment-file', { hasText: archiveName }).waitFor({ timeout: 10000 })
  const adminAttachmentMessage = employeePage.locator('.employee-chat-message', { hasText: archiveName }).first()
  const adminAttachmentId = await adminAttachmentMessage.getAttribute('data-message-id')
  const adminAttachmentDownload = await employeePage.request.get(`${base}/api/portal/communication/${adminAttachmentId}/attachment`)
  assert(adminAttachmentDownload.ok(), '员工无法下载管理员发送的聊天附件')

  const imageName = `测试图片-${suffix}.png`
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=', 'base64')
  await employeePage.locator('.employee-chat-composer input[type=file]').setInputFiles({ name: imageName, mimeType: 'image/png', buffer: png })
  await adminPage.locator('.realtime-chat-message .chat-attachment img').waitFor({ timeout: 10000 })
  const employeeSoundsWithFile = await employeePage.evaluate(() => window.__chatSounds)
  assert(employeeSoundsWithFile.includes('file'), '员工收到聊天附件时没有触发文件提示音')
  await employeePage.locator('.employee-chat-close').click()
  await adminPage.locator('.realtime-chat-composer textarea').fill(unreadMessage)
  await adminPage.getByRole('button', { name: '发送', exact: true }).click()
  await adminPage.locator('.realtime-chat-message', { hasText: unreadMessage }).locator('small', { hasText: '未读' }).waitFor({ timeout: 5000 })
  const chatNavButton = employeePage.locator('.employee-portal-nav').getByRole('button', { name: /实时沟通/ })
  await chatNavButton.locator('em').filter({ hasText: '1' }).waitFor({ timeout: 5000 })
  await chatNavButton.click()
  await employeePage.locator('.employee-chat-bubble', { hasText: unreadMessage }).waitFor({ timeout: 5000 })
  await adminPage.locator('.realtime-chat-message', { hasText: unreadMessage }).locator('small', { hasText: '已读' }).waitFor({ timeout: 5000 })
  await employeePage.locator('.employee-chat-conversation', { hasText: '系统管理员' }).waitFor({ timeout: 5000 })
  await employeePage.locator('.employee-chat-message', { hasText: employeeReply }).locator('small', { hasText: '已读' }).waitFor({ timeout: 5000 })
  fs.mkdirSync('test-results', { recursive: true })
  await adminPage.screenshot({ path: 'test-results/realtime-chat-admin.png' })
  await employeePage.screenshot({ path: 'test-results/realtime-chat-employee.png' })
  await adminPage.locator('.module-nav-toolbox').getByRole('button', { name: '沟通日志', exact: true }).click()
  await adminPage.waitForSelector('.communication-log-page')
  await adminPage.locator('.communication-log-content', { hasText: adminMessage }).waitFor({ timeout: 5000 })
  await adminPage.locator('.communication-log-content', { hasText: employeeReply }).waitFor({ timeout: 5000 })
  const scopeSelect = adminPage.getByLabel('日志查看范围')
  assert(await scopeSelect.inputValue() === 'employee', '沟通日志没有默认只看当前员工')
  await scopeSelect.selectOption('department')
  await adminPage.locator('.communication-log-content', { hasText: adminMessage }).waitFor({ timeout: 5000 })
  await scopeSelect.selectOption('all')
  await adminPage.locator('.communication-log-content', { hasText: employeeReply }).waitFor({ timeout: 5000 })
  const logText = await adminPage.locator('.communication-log-page').innerText()
  await adminPage.screenshot({ path: 'test-results/communication-log.png' })
  assert(logText.includes('管理员发送') && logText.includes('员工回复'), '沟通日志未区分消息方向')
  const employeeSounds = await employeePage.evaluate(() => window.__chatSounds)
  assert(employeeSounds.includes('message'), '员工收到实时沟通消息时没有触发提示音')
  await adminPage.locator('.module-nav-toolbox').getByRole('button', { name: '实时沟通', exact: true }).click()
  const deviceRow = adminPage.locator(`.tree-row:has-text("沟通设备-${suffix}")`).first()
  await deviceRow.waitFor()
  await deviceRow.click()
  await adminPage.locator('.realtime-chat-page .app-control-empty', { hasText: '当前选择的是电脑设备' }).waitFor({ timeout: 5000 })
  const devicePageText = await adminPage.locator('.realtime-chat-page').innerText()
  assert(!devicePageText.includes(employeeName), '选择电脑节点后仍展示了上一个员工资料')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ adminToEmployee: true, employeeReply: true, communicationLog: true, directionLabels: true, unreadBadge: true, messageSound: true, deviceTargetCleared: true, logScopes: true, attachmentTransfer: true, conversationList: true, readReceipt: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
