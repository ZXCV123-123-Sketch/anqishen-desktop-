import { chromium } from 'playwright'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `登录控制测试-${suffix}`
const employeeName = `登录控制员工-${suffix}`
const username = `control${suffix}`
const password = 'ControlUser123'
let cookie = ''
let departmentId = null
let employeeId = null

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
const localIdentity = await fetch('http://127.0.0.1:17688/identity').then((response) => response.json())
const deviceId = localIdentity.deviceId
const deviceDetail = await api(`/api/devices/${deviceId}`)
assert(deviceDetail.status === 200, '当前电脑没有接入真实 Agent')
const deviceName = deviceDetail.body.data.clientName || deviceDetail.body.data.name

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const department = await api('/api/departments', {
    method: 'POST',
    body: JSON.stringify({ name: departmentName, parentId: 'company' }),
  })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', {
    method: 'POST',
    body: JSON.stringify({ username, displayName: employeeName, employeeNo: `CTRL-${suffix}`, departmentId, password }),
  })
  assert(employee.status === 201, `员工账号创建失败：${employee.body?.error?.message || employee.status}`)
  employeeId = employee.body.data.id

  const admin = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  admin.on('pageerror', (error) => errors.push(`admin: ${error}`))
  admin.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(`admin: ${message.text()}`)
  })
  await admin.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await admin.waitForTimeout(500)
  await admin.locator('.login-input input').nth(1).fill('admin123')
  await admin.locator('.login-submit').click()
  await admin.waitForSelector('.app-shell')
  const accountRow = admin.locator('.tree-row', { hasText: employeeName }).first()
  await accountRow.waitFor()
  assert(await accountRow.locator('.tree-node-os').count() === 0, '员工登录前不应已有当前电脑')

  const employeePage = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  employeePage.on('pageerror', (error) => errors.push(`employee: ${error}`))
  employeePage.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(`employee: ${message.text()}`)
  })
  await employeePage.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await employeePage.waitForTimeout(500)
  await employeePage.locator('.login-input input').nth(0).fill(username)
  await employeePage.locator('.login-input input').nth(1).fill(password)
  await employeePage.locator('.login-submit').click()
  await employeePage.waitForSelector('.employee-portal')
  await employeePage.waitForSelector('.employee-local-detection.is-success')
  assert((await employeePage.locator('.employee-local-detection').innerText()).includes(deviceName), '员工端没有自动识别当前电脑')

  await accountRow.locator('.tree-node-os').waitFor({ timeout: 12000 })
  assert((await accountRow.innerText()).includes(deviceDetail.body.data.ip), '管理端组织树没有自动显示当前电脑 IP')

  await accountRow.click({ button: 'right' })
  const menu = admin.locator('.org-context-menu')
  await menu.waitFor()
  await menu.getByRole('button', { name: /其他操作/ }).click()
  await menu.locator('.org-menu-submenu').getByRole('button', { name: '解锁计算机', exact: true }).click()
  const commandDialog = admin.locator('.agent-command-dialog')
  await commandDialog.waitFor()
  assert((await commandDialog.innerText()).includes(deviceName), '远程操作没有定位到员工当前电脑')

  const responsePromise = admin.waitForResponse((response) => response.url().includes(`/api/devices/${deviceId}/commands`) && response.request().method() === 'POST')
  await commandDialog.getByRole('button', { name: '确认下发' }).click()
  const createResponse = await responsePromise
  assert(createResponse.status() === 201, `远程指令创建失败：HTTP ${createResponse.status()}`)
  const created = await createResponse.json()
  const commandId = created.data.id

  await commandDialog.locator('.agent-command-status.is-error').waitFor({ timeout: 12000 })
  const commandList = await api(`/api/devices/${deviceId}/commands`)
  const executed = commandList.body.data.commands.find((item) => item.id === commandId)
  assert(executed?.status === 'failed', `远程指令没有由员工电脑真实执行：${executed?.status}`)
  assert(executed.deviceId === deviceId, '远程指令下发到了错误的电脑')
  assert(executed.errorMessage?.includes('不支持远程解锁'), '远程指令没有返回真实执行结果')

  await commandDialog.getByRole('button', { name: '关闭', exact: true }).last().click()
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    employeeLoginMappedCurrentComputer: true,
    adminAutoRefreshedWithoutReload: true,
    targetDevice: deviceName,
    targetDeviceId: deviceId,
    remoteCommandCreated: true,
    remoteCommandExecutedByAgent: true,
    expectedResult: executed.errorMessage,
    errors,
  }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}