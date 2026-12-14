import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentAName = `互联A部门-${suffix}`
const departmentBName = `互联B部门-${suffix}`
const employeeAName = `互联员工A-${suffix}`
const employeeBName = `互联员工B-${suffix}`
const usernameA = `innerui${suffix}`
const usernameB = `inneruib${suffix}`
const passwordA = 'InternalUI123!'
const passwordB = 'InternalUI456!'
const name = `OA系统-${suffix}`
const updatedName = `文件服务器-${suffix}`
let adminCookie = ''
let departmentAId = null
let departmentBId = null
let employeeAId = null
let employeeBId = null
let resourceId = null

const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(adminCookie ? { Cookie: adminCookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) adminCookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const login = async (page, account, password) => {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(450)
  await page.locator('.login-input input').nth(0).fill(account)
  await page.locator('.login-input input').nth(1).fill(password)
  await page.locator('.login-submit').click()
}

try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(adminLogin.status === 200, '管理员登录失败')
  const depA = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentAName, parentId: 'company' }) })
  const depB = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentBName, parentId: 'company' }) })
  departmentAId = depA.body.data.id
  departmentBId = depB.body.data.id
  const employeeA = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameA, displayName: employeeAName, employeeNo: `IUA-${suffix}`, departmentId: departmentAId, password: passwordA }) })
  const employeeB = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameB, displayName: employeeBName, employeeNo: `IUB-${suffix}`, departmentId: departmentBId, password: passwordB }) })
  employeeAId = employeeA.body.data.id
  employeeBId = employeeB.body.data.id

  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const adminContext = await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })
    const adminPage = await adminContext.newPage()
    adminPage.on('pageerror', (error) => errors.push(`admin: ${error.message}`))
    adminPage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`admin console: ${message.text()}`) })
    await login(adminPage, 'admin', 'admin123')
    await adminPage.waitForSelector('.app-shell')
    await adminPage.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
    await adminPage.locator('.module-nav-toolbox').getByRole('button', { name: '内部互联区', exact: true }).click()
    await adminPage.waitForSelector('.internal-connections-page')
    await adminPage.getByRole('button', { name: '新增资源', exact: true }).click()
    await adminPage.waitForSelector('.internal-connection-dialog')
    await adminPage.locator('input[placeholder="例如：OA办公系统"]').fill(name)
    await adminPage.locator('.website-rule-form > label input').fill('https://oa.example.com/path')
    await adminPage.locator('.website-audience-all input').uncheck()
    await adminPage.locator('.website-audience-tree .file-recipient-row', { hasText: employeeAName }).locator('input').check()
    await adminPage.getByRole('button', { name: '保存', exact: true }).click()
    await adminPage.waitForSelector('.internal-connection-dialog', { state: 'detached' })
    const row = adminPage.locator('.internal-connection-row', { hasText: name })
    await row.waitFor({ timeout: 10000 })
    const list = await api('/api/internal-connections')
    resourceId = list.body.data.items.find((item) => item.name === name)?.id
    assert(resourceId, '界面创建内部资源未保存')
    const adminOpenLink = row.getByRole('link', { name: '打开', exact: true })
    const adminHref = await adminOpenLink.getAttribute('href')
    assert(adminHref === 'https://oa.example.com/path', '管理端打开内部系统链接不正确: ' + adminHref)
    assert(await adminOpenLink.getAttribute('target') === '_blank', '管理端打开内部系统未设置新窗口')
    await row.getByRole('button', { name: '复制', exact: true }).click()
    await adminPage.getByText(/已复制.*的资源地址/).waitFor({ timeout: 5000 })
    fs.mkdirSync('test-results', { recursive: true })
    await adminPage.screenshot({ path: 'test-results/internal-connections-admin.png' })

    const employeeAContext = await browser.newContext({ viewport: { width: 1500, height: 950 }, permissions: ['clipboard-read', 'clipboard-write'] })
    const employeeAPage = await employeeAContext.newPage()
    employeeAPage.on('pageerror', (error) => errors.push(`employeeA: ${error.message}`))
    await login(employeeAPage, usernameA, passwordA)
    await employeeAPage.waitForSelector('.employee-portal')
    await employeeAPage.getByRole('button', { name: /内部互联区/ }).click()
    await employeeAPage.waitForSelector('.employee-internal-modal')
    const employeeCard = employeeAPage.locator('.employee-internal-card', { hasText: name })
    await employeeCard.waitFor({ timeout: 10000 })
    const employeeOpenLink = employeeCard.getByRole('link', { name: '打开网址', exact: true })
    assert(await employeeOpenLink.getAttribute('href') === 'https://oa.example.com/path', '员工端打开内部系统链接不正确')
    assert(await employeeOpenLink.getAttribute('target') === '_blank', '员工端打开内部系统未设置新窗口')
    await employeeCard.getByRole('button', { name: '复制资源地址', exact: true }).click()
    await employeeAPage.getByText(/已复制.*的资源地址/).waitFor({ timeout: 5000 })
    await employeeAPage.screenshot({ path: 'test-results/internal-connections-employee.png' })

    const employeeBContext = await browser.newContext({ viewport: { width: 1500, height: 950 } })
    const employeeBPage = await employeeBContext.newPage()
    await login(employeeBPage, usernameB, passwordB)
    await employeeBPage.waitForSelector('.employee-portal')
    await employeeBPage.getByRole('button', { name: /内部互联区/ }).click()
    await employeeBPage.waitForSelector('.employee-internal-modal')
    await employeeBPage.getByText('暂无可查看的内部资源', { exact: true }).waitFor({ timeout: 5000 })
    assert(await employeeBPage.locator('.employee-internal-card', { hasText: name }).count() === 0, '未分配员工错误看到内部资源')

    await adminPage.locator('.internal-connection-toolbar input').fill('oa.example.com')
    assert(await adminPage.locator('.internal-connection-row:not(.is-head)').count() === 1, '内部资源搜索过滤失败')
    await adminPage.locator('.internal-connection-toolbar input').fill('')
    await row.getByRole('button', { name: '编辑', exact: true }).click()
    await adminPage.locator('input[placeholder="例如：OA办公系统"]').fill(updatedName)
    await adminPage.locator('.internal-connection-primary-grid select').nth(0).selectOption('share')
    await adminPage.locator('.website-rule-form > label input').fill('\\\\fileserver\\share')
    await adminPage.getByRole('button', { name: '保存', exact: true }).click()
    await adminPage.getByText(updatedName, { exact: true }).waitFor({ timeout: 10000 })
    const updatedRow = adminPage.locator('.internal-connection-row', { hasText: updatedName })
    assert(await updatedRow.getByRole('link', { name: '打开', exact: true }).count() === 0, '共享目录错误显示网页打开按钮')
    await updatedRow.getByRole('button', { name: '删除', exact: true }).click()
    await adminPage.waitForSelector('.website-delete-dialog')
    await adminPage.getByRole('button', { name: '确认删除', exact: true }).click()
    await updatedRow.waitFor({ state: 'detached', timeout: 5000 })
    resourceId = null
    assert(errors.length === 0, errors.join(' | '))
    await employeeAContext.close()
    await employeeBContext.close()
    await adminContext.close()
    console.log(JSON.stringify({ pageLoaded: true, created: true, openAdmin: true, copyAdmin: true, openEmployee: true, copyEmployee: true, audienceScoped: true, employeeVisibility: true, searched: true, updated: true, deleted: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  if (resourceId) await api(`/api/internal-connections/${resourceId}`, { method: 'DELETE' }).catch(() => {})
  for (const id of [employeeAId, employeeBId]) if (id) await api(`/api/admin/employees/${id}`, { method: 'DELETE' }).catch(() => {})
  for (const id of [departmentAId, departmentBId]) if (id) await api(`/api/departments/${id}`, { method: 'DELETE' }).catch(() => {})
}