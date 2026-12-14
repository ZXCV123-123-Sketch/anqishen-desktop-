import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentAName = `管辖部门A-${suffix}`
const departmentBName = `越权部门B-${suffix}`
const deviceAName = `管辖电脑A-${suffix}`
const deviceBName = `越权电脑B-${suffix}`
const adminUsername = `scopeui${suffix}`
const adminPassword = 'ScopeUi123'
let cookie = ''
let adminId = null
let departmentAId = null
let departmentBId = null
let deviceAId = null
let deviceBId = null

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

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const departmentA = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentAName, parentId: 'company' }) })
  const departmentB = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentBName, parentId: 'company' }) })
  departmentAId = departmentA.body.data.id
  departmentBId = departmentB.body.data.id
  const deviceA = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: deviceAName, departmentId: departmentAId, ip: '10.220.0.1', os: 'Windows 11', online: true }) })
  const deviceB = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: deviceBName, departmentId: departmentBId, ip: '10.220.0.2', os: 'Windows 11', online: true }) })
  deviceAId = deviceA.body.data.id
  deviceBId = deviceB.body.data.id
  const restricted = await api('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      username: adminUsername,
      displayName: `范围管理员-${suffix}`,
      role: 'admin',
      password: adminPassword,
      allDepartments: false,
      managedDepartments: [departmentAId],
      allMenus: true,
    }),
  })
  adminId = restricted.body?.data?.id
  assert(restricted.status === 201, `创建范围管理员失败：${restricted.status}`)

  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill(adminUsername)
  await page.locator('.login-input input').nth(1).fill(adminPassword)
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.waitForTimeout(1000)

  const treeText = await page.locator('.org-panel').innerText()
  assert(treeText.includes(departmentAName), '受限管理员看不到管辖部门')
  assert(treeText.includes(deviceAName), '受限管理员看不到管辖设备')
  assert(!treeText.includes(departmentBName), '受限管理员看到了越权部门')
  assert(!treeText.includes(deviceBName), '受限管理员看到了越权设备')
  assert(await page.locator('.tree-row', { hasText: departmentAName }).count() === 1, '管辖部门节点未正确渲染')

  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/data-scope-admin.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    scopedDepartmentVisible: true,
    scopedDeviceVisible: true,
    otherDepartmentHidden: true,
    otherDeviceHidden: true,
    errors,
  }, null, 2))
} finally {
  await browser.close()
  if (adminId) await api(`/api/admin/users/${adminId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceAId) await api(`/api/devices/${deviceAId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceBId) await api(`/api/devices/${deviceBId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentAId) await api(`/api/departments/${departmentAId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentBId) await api(`/api/departments/${departmentBId}`, { method: 'DELETE' }).catch(() => {})
}
