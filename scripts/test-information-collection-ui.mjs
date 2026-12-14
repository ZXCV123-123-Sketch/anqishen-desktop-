import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `信息收集UI部门-${suffix}`
const employeeName = `收集UI员工-${suffix}`
const username = `infoui${suffix}`
const password = 'CollectUi123!'
const title = `信息收集UI测试-${suffix}`
let adminCookie = ''
let departmentId = null
let employeeId = null
let collectionId = null
let scope = null

const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(adminCookie ? { Cookie: adminCookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) adminCookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const login = async (page, account, accountPassword) => {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(450)
  await page.locator('.login-input input').nth(0).fill(account)
  await page.locator('.login-input input').nth(1).fill(accountPassword)
  await page.locator('.login-submit').click()
}

try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(adminLogin.status === 200, '管理员登录失败')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `ICUI-${suffix}`, departmentId, password }) })
  employeeId = employee.body.data.id

  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const adminContext = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
    const adminPage = await adminContext.newPage()
    adminPage.on('pageerror', (error) => errors.push(error.message))
    adminPage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await login(adminPage, 'admin', 'admin123')
    await adminPage.waitForSelector('.app-shell')
    await adminPage.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
    await adminPage.locator('.module-nav-toolbox').getByRole('button', { name: '信息收集', exact: true }).click()
    await adminPage.waitForSelector('.information-collection-page')
    await adminPage.getByRole('button', { name: '新建收集', exact: true }).click()
    await adminPage.waitForSelector('.information-collection-composer-modal')
    const form = adminPage.locator('.information-collection-form')
    await form.locator('input').nth(0).fill(title)
    await form.locator('textarea').fill('验证管理端创建任务和员工端提交的完整流程')
    await adminPage.locator('.information-collection-field-picker button', { hasText: '软件信息' }).click()
    await adminPage.locator('.file-recipient-row', { hasText: employeeName }).locator('input').check()
    await adminPage.getByRole('button', { name: '创建并发送', exact: true }).click()
    await adminPage.waitForSelector('.information-collection-composer-modal', { state: 'detached' })
    const adminCard = adminPage.locator('.information-collection-card', { hasText: title })
    await adminCard.waitFor({ timeout: 10000 })
    collectionId = (await api('/api/information-collections')).body.data.items.find((item) => item.title === title)?.id
    assert(collectionId, '管理端页面创建后没有生成任务')
    fs.mkdirSync('test-results', { recursive: true })
    await adminPage.screenshot({ path: 'test-results/information-collection-admin.png' })

    const employeeContext = await browser.newContext({ viewport: { width: 1500, height: 950 } })
    const employeePage = await employeeContext.newPage()
    employeePage.on('pageerror', (error) => errors.push(error.message))
    employeePage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await login(employeePage, username, password)
    await employeePage.waitForSelector('.employee-portal')
    await employeePage.getByRole('button', { name: /信息收集/ }).click()
    await employeePage.waitForSelector('.employee-information-modal')
    const employeeCard = employeePage.locator('.employee-information-card', { hasText: title })
    await employeeCard.waitFor({ timeout: 10000 })
    await employeeCard.locator('textarea').fill('员工端 UI 自动测试提交')
    await employeeCard.getByRole('button', { name: '自动收集并提交', exact: true }).click()
    await employeeCard.getByText(/已于 .* 提交/).waitFor({ timeout: 10000 })
    await employeePage.screenshot({ path: 'test-results/information-collection-employee.png' })

    await adminPage.getByRole('button', { name: '刷新', exact: true }).click()
    await adminPage.waitForTimeout(800)
    await adminPage.locator('.information-collection-card', { hasText: title }).getByRole('button', { name: '接收人与结果', exact: true }).click()
    await adminPage.getByRole('button', { name: '查看结果', exact: true }).click()
    await adminPage.waitForSelector('.information-collection-result-modal')
    const resultText = await adminPage.locator('.information-collection-result-modal').innerText()
    assert(resultText.includes(employeeName), '结果窗口没有显示员工姓名')
    assert(resultText.includes('员工端 UI 自动测试提交'), '结果窗口没有显示员工补充说明')
    assert(resultText.includes('基本信息') && resultText.includes('硬件信息'), '结果窗口没有显示配置的收集字段')
    await adminPage.screenshot({ path: 'test-results/information-collection-result.png' })
    await employeeContext.close()
    await adminContext.close()
  } finally {
    await browser.close()
  }
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ adminCreate: true, employeeReceived: true, employeeSubmitted: true, adminRefresh: true, resultDialog: true, screenshots: 3, errors }, null, 2))
} finally {
  if (collectionId) await api(`/api/information-collections/${collectionId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}