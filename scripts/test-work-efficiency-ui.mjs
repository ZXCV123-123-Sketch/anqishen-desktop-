import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `效率部门-${suffix}`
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
assert(department.status === 201, `效率测试部门创建失败：${department.status} ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `efficiency-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `效率员工-${suffix}`
const employeeUsername = `efficiencyuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `EFF-${suffix}`, departmentId, password: 'EfficiencyUser123' }) })
employeeId = employee.body.data.id

const now = new Date()
const postActivity = async (payload, label) => {
  const response = await fetch(`${base}/api/agent/activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
    body: JSON.stringify({ deviceId, startedAt: new Date(now.getTime() - 1_200_000).toISOString(), endedAt: now.toISOString(), durationSeconds: 600, active: true, ...payload }),
  })
  assert(response.status === 201, `${label}创建失败：${response.status} ${await response.text()}`)
}
await postActivity({ appName: 'Microsoft Word', processName: 'WINWORD.EXE', windowTitle: '季度报告 - Word' }, '办公活动')
await postActivity({ appName: 'Visual Studio Code', processName: 'Code.exe', windowTitle: 'main.js - Visual Studio Code', durationSeconds: 300 }, '开发活动')
await postActivity({ appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: '项目文档 - Chrome', durationSeconds: 100 }, '浏览活动')
await postActivity({ appName: 'Weixin', processName: 'Weixin.exe', windowTitle: '微信', durationSeconds: 200 }, '沟通活动')
await postActivity({ appName: 'Cursor', processName: 'Cursor.exe', windowTitle: 'main.js - Cursor', durationSeconds: 300 }, 'AI 开发活动')

const heartbeat = await fetch(`${base}/api/agent/heartbeat`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, active: true, idleSeconds: 0 }),
})
assert(heartbeat.status === 200, '效率测试心跳创建失败')
const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'EfficiencyUser123' }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')

const activity = await api(`/api/devices/${deviceId}/activity?date=${new Date().toLocaleDateString('en-CA')}`)
assert(activity.status === 200 && activity.body.data.activities.length >= 5, `效率活动接口未返回完整数据：${JSON.stringify(activity.body)}`)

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
  await page.locator('.primary-nav').getByRole('button', { name: '行为分析', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '工作效率', exact: true }).click()
  await page.waitForSelector('.work-efficiency-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText('综合效率指数', { exact: true }).waitFor({ timeout: 10000 })
  await page.getByText('80%', { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.work-efficiency-page').innerText()
  assert(text.includes('应用分类占比') && text.includes('终端效率排行'), '工作效率页面缺少分类或排行')
  assert(text.includes('日常办公') && text.includes('开发工具') && text.includes('AI辅助') && text.includes('浏览器'), '工作效率页面缺少应用分类')
  assert(text.includes(employeeName) && text.includes(`efficiency-agent-${suffix}`), '工作效率页面未展示员工和终端数据')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.locator('.efficiency-head').getByText(employeeName, { exact: false }).waitFor({ timeout: 10000 })
  await page.waitForSelector('.work-efficiency-page')
  text = await page.locator('.work-efficiency-page').innerText()
  assert(text.includes(employeeName), '切换员工后工作效率仍显示旧范围')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/work-efficiency.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, categoryBreakdown: true, rankingTable: true, efficiencyCalculated: true, employeeScopePreserved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
