import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentAName = `网址A部门-${suffix}`
const departmentBName = `网址B部门-${suffix}`
const employeeAName = `网址员工A-${suffix}`
const employeeBName = `网址员工B-${suffix}`
const usernameA = `websitea${suffix}`
const usernameB = `websiteb${suffix}`
const passwordA = 'WebsiteA123!'
const passwordB = 'WebsiteB123!'
const name = `UI网址资源-${suffix}`
const updatedName = `UI禁止网址-${suffix}`
let adminCookie = ''
let departmentAId = null
let departmentBId = null
let employeeAId = null
let employeeBId = null
let ruleId = null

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
  const employeeA = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameA, displayName: employeeAName, employeeNo: `WA-${suffix}`, departmentId: departmentAId, password: passwordA }) })
  const employeeB = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameB, displayName: employeeBName, employeeNo: `WB-${suffix}`, departmentId: departmentBId, password: passwordB }) })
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
    await adminPage.locator('.module-nav-toolbox').getByRole('button', { name: '网址库', exact: true }).click()
    await adminPage.waitForSelector('.website-library-page')
    await adminPage.getByRole('button', { name: '新增网址', exact: true }).click()
    await adminPage.waitForSelector('.website-rule-dialog')
    await adminPage.locator('input[placeholder="例如：公司官网或研发文档"]').fill(name)
    await adminPage.locator('.website-rule-form textarea').nth(0).fill('https://docs.example.com/path\nexample.com')
    await adminPage.locator('.website-rule-grid select').nth(0).selectOption('development')
    await adminPage.locator('.website-rule-grid select').nth(1).selectOption('allow')
    await adminPage.locator('.website-audience-all input').uncheck()
    await adminPage.locator('.website-audience-tree .file-recipient-row', { hasText: employeeAName }).locator('input').check()
    await adminPage.screenshot({ path: 'test-results/website-audience-layout.png' })
    await adminPage.getByRole('button', { name: '保存', exact: true }).click()
    await adminPage.waitForSelector('.website-rule-dialog', { state: 'detached' })
    const row = adminPage.locator('.website-library-row', { hasText: name })
    await row.waitFor({ timeout: 10000 })
    const list = await api('/api/website-library-rules')
    ruleId = list.body.data.items.find((item) => item.name === name)?.id
    assert(ruleId, '界面创建网址资源未保存')
    const adminOpenLink = row.getByRole('link', { name: '打开', exact: true })
    const adminHref = await adminOpenLink.getAttribute('href')
    assert(adminHref === 'https://docs.example.com', '管理端打开网址链接不正确: ' + adminHref)
    assert(await adminOpenLink.getAttribute('target') === '_blank', '管理端打开网址未设置新窗口')
    assert((await adminOpenLink.getAttribute('rel') || '').includes('noopener'), '管理端打开网址缺少 noopener 安全属性')
    await row.getByRole('button', { name: '复制', exact: true }).click()
    await adminPage.getByText(/已复制.*的网址/).waitFor({ timeout: 5000 })
    fs.mkdirSync('test-results', { recursive: true })
    await adminPage.screenshot({ path: 'test-results/website-library-page.png' })

    const employeeAContext = await browser.newContext({ viewport: { width: 1500, height: 950 } })
    const employeeAPage = await employeeAContext.newPage()
    employeeAPage.on('pageerror', (error) => errors.push(`employeeA: ${error.message}`))
    employeeAPage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`employeeA console: ${message.text()}`) })
    await login(employeeAPage, usernameA, passwordA)
    await employeeAPage.waitForSelector('.employee-portal')
    assert(await employeeAPage.getByRole('button', { name: /网址库/ }).count() === 0, '员工端仍然显示网址库入口')
    assert(await employeeAPage.locator('.employee-website-modal').count() === 0, '员工端仍然存在网址库弹窗')
    await employeeAPage.screenshot({ path: 'test-results/employee-website-library-removed.png' })

    await adminPage.locator('.website-library-toolbar input').fill('docs.example.com')
    assert(await adminPage.locator('.website-library-row:not(.is-head)').count() === 1, '网址资源搜索过滤失败')
    await adminPage.locator('.website-library-toolbar input').fill('')
    await row.getByRole('button', { name: '编辑', exact: true }).click()
    await adminPage.locator('input[placeholder="例如：公司官网或研发文档"]').fill(updatedName)
    await adminPage.locator('.website-rule-grid select').nth(0).selectOption('risk')
    await adminPage.locator('.website-rule-grid select').nth(1).selectOption('block')
    await adminPage.getByRole('button', { name: '保存', exact: true }).click()
    await adminPage.getByText(updatedName, { exact: true }).waitFor({ timeout: 10000 })
    const updatedRow = adminPage.locator('.website-library-row', { hasText: updatedName })
    await updatedRow.getByRole('button', { name: '删除', exact: true }).click()
    await adminPage.waitForSelector('.website-delete-dialog')
    await adminPage.getByRole('button', { name: '确认删除', exact: true }).click()
    await updatedRow.waitFor({ state: 'detached', timeout: 5000 })
    ruleId = null
    assert(errors.length === 0, errors.join(' | '))
    await employeeAContext.close()
    await adminContext.close()
    console.log(JSON.stringify({ pageLoaded: true, created: true, openAdmin: true, copyAdmin: true, employeePortalRemoved: true, searched: true, updated: true, deleted: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  if (ruleId) await api(`/api/website-library-rules/${ruleId}`, { method: 'DELETE' }).catch(() => {})
  for (const id of [employeeAId, employeeBId]) if (id) await api(`/api/admin/employees/${id}`, { method: 'DELETE' }).catch(() => {})
  for (const id of [departmentAId, departmentBId]) if (id) await api(`/api/departments/${id}`, { method: 'DELETE' }).catch(() => {})
}