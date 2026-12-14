import { chromium } from 'playwright'
import fs from 'node:fs'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const employeeName = `审批UI员工-${suffix}`
const username = `approvalui${suffix}`
const password = 'ApprovalUi123!'
const firstTitle = `安装软件申请-${suffix}`
const secondTitle = `取消申请测试-${suffix}`
const thirdTitle = `批量取消测试-${suffix}`
let adminCookie = ''
let departmentId = null
let employeeId = null
let workflowId = null
const requestIds = []
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(adminCookie ? { Cookie: adminCookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) adminCookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const login = async (page, account, secret) => {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(450)
  await page.locator('.login-input input').nth(0).fill(account)
  await page.locator('.login-input input').nth(1).fill(secret)
  await page.locator('.login-submit').click()
}
try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(adminLogin.status === 200, '管理员登录失败')
  const approvers = await api('/api/approval-workflow-approvers')
  const adminApprover = approvers.body.data.find((item) => item.username === 'admin')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `审批UI部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `ARUI-${suffix}`, departmentId, password }) })
  employeeId = employee.body.data.id
  const workflow = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: `审批UI流程-${suffix}`, category: 'software', enabled: true, steps: [{ name: '管理员初审', approverType: 'specified_admin', approverId: adminApprover.id, slaHours: 24 }, { name: '超级管理员复核', approverType: 'super_admin', slaHours: 24 }] }) })
  workflowId = workflow.body.data.id
  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const employeeContext = await browser.newContext({ viewport: { width: 1500, height: 950 } })
    const employeePage = await employeeContext.newPage()
    employeePage.on('pageerror', (error) => errors.push(`employee: ${error.message}`))
    employeePage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`employee console: ${message.text()}`) })
    await login(employeePage, username, password)
    await employeePage.waitForSelector('.employee-portal')
    await employeePage.getByRole('button', { name: '审批申请', exact: true }).click()
    await employeePage.waitForSelector('.employee-approval-modal')
    await employeePage.locator('.employee-approval-compose select').selectOption(workflowId)
    await employeePage.locator('input[placeholder="例如：申请安装设计软件"]').fill(firstTitle)
    await employeePage.locator('.employee-approval-compose textarea').fill('工作需要使用设计软件')
    await employeePage.getByRole('button', { name: '提交审批', exact: true }).click()
    const employeeCard = employeePage.locator('.employee-approval-card', { hasText: firstTitle })
    await employeeCard.waitFor({ timeout: 10000 })
    assert(await employeeCard.locator('.employee-approval-card-detail').count() === 0, '员工审批申请卡片默认没有收起')
    fs.mkdirSync('test-results', { recursive: true })
    await employeePage.screenshot({ path: 'test-results/employee-approval-collapsed.png' })
    await employeeCard.locator('.employee-approval-card-toggle').click()
    await employeeCard.locator('.employee-approval-card-detail', { hasText: '工作需要使用设计软件' }).waitFor({ timeout: 5000 })
    await employeePage.getByRole('button', { name: '多选', exact: true }).click()
    await employeeCard.locator('.employee-approval-select').click()
    await employeePage.locator('.employee-approval-bulk', { hasText: '已选择 1 条' }).waitFor({ timeout: 5000 })
    await employeePage.getByRole('button', { name: '退出多选', exact: true }).click()
    const currentRequests = db.prepare('SELECT id FROM approval_requests WHERE title = ?').all(firstTitle)
    assert(currentRequests.length === 1, '员工界面提交审批未保存')
    requestIds.push(currentRequests[0].id)
    assert(await employeeCard.getByText('审批中', { exact: true }).count() === 1, '员工提交后状态不是审批中')
    await employeePage.screenshot({ path: 'test-results/employee-approval-submit.png' })

    const adminContext = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
    const adminPage = await adminContext.newPage()
    adminPage.on('pageerror', (error) => errors.push(`admin: ${error.message}`))
    adminPage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`admin console: ${message.text()}`) })
    await login(adminPage, 'admin', 'admin123')
    await adminPage.waitForSelector('.app-shell')
    await adminPage.locator('.module-nav-home').getByRole('button', { name: '待审批事务', exact: true }).click()
    await adminPage.waitForSelector('.approval-request-page')
    let adminCard = adminPage.locator('.approval-request-card', { hasText: firstTitle })
    await adminCard.waitFor({ timeout: 10000 })
    await adminCard.getByRole('button', { name: '通过', exact: true }).click()
    await adminPage.waitForSelector('.approval-decision-dialog')
    await adminPage.locator('.approval-decision-body textarea').fill('初审通过')
    await adminPage.getByRole('button', { name: '确认通过', exact: true }).click()
    await adminPage.getByText('当前节点已通过，已进入下一节点').waitFor({ timeout: 5000 })
    adminCard = adminPage.locator('.approval-request-card', { hasText: firstTitle })
    await adminCard.getByText('当前：超级管理员复核', { exact: false }).waitFor({ timeout: 10000 })
    await adminCard.getByRole('button', { name: '通过', exact: true }).click()
    await adminPage.waitForSelector('.approval-decision-dialog')
    await adminPage.locator('.approval-decision-body textarea').fill('复核通过')
    await adminPage.getByRole('button', { name: '确认通过', exact: true }).click()
    await adminPage.getByRole('button', { name: '处理记录', exact: true }).click()
    adminCard = adminPage.locator('.approval-request-card', { hasText: firstTitle })
    await adminCard.waitFor({ timeout: 10000 })
    await adminCard.getByText('已通过', { exact: true }).first().waitFor()
    await adminPage.screenshot({ path: 'test-results/approval-request-admin.png' })

    await employeePage.getByRole('button', { name: '关闭审批申请', exact: true }).click()
    await employeePage.getByRole('button', { name: '审批申请', exact: true }).click()
    await employeePage.waitForSelector('.employee-approval-modal')
    await employeePage.locator('.employee-approval-card', { hasText: firstTitle }).locator('.employee-approval-status.is-approved').waitFor({ timeout: 10000 })

    await employeePage.locator('input[placeholder="例如：申请安装设计软件"]').fill(secondTitle)
    await employeePage.locator('.employee-approval-compose textarea').fill('测试取消审批申请')
    await employeePage.getByRole('button', { name: '提交审批', exact: true }).click()
    const cancelCard = employeePage.locator('.employee-approval-card', { hasText: secondTitle })
    await cancelCard.waitFor({ timeout: 10000 })
    const secondRequests = db.prepare('SELECT id FROM approval_requests WHERE title = ?').all(secondTitle)
    requestIds.push(secondRequests[0].id)
    await employeePage.locator('input[placeholder="例如：申请安装设计软件"]').fill(thirdTitle)
    await employeePage.locator('.employee-approval-compose textarea').fill('测试批量取消审批申请')
    await employeePage.getByRole('button', { name: '提交审批', exact: true }).click()
    const thirdCard = employeePage.locator('.employee-approval-card', { hasText: thirdTitle })
    await thirdCard.waitFor({ timeout: 10000 })
    const thirdRequests = db.prepare('SELECT id FROM approval_requests WHERE title = ?').all(thirdTitle)
    requestIds.push(thirdRequests[0].id)
    await employeePage.getByRole('button', { name: '多选', exact: true }).click()
    await cancelCard.locator('.employee-approval-select').click()
    await thirdCard.locator('.employee-approval-select').click()
    await employeePage.locator('.employee-approval-bulk', { hasText: '已选择 2 条' }).waitFor({ timeout: 5000 })
    await employeePage.screenshot({ path: 'test-results/employee-approval-multiselect.png' })
    await employeePage.locator('.employee-approval-bulk').getByRole('button', { name: '批量取消', exact: true }).click()
    await employeePage.locator('.employee-approval-bulk').getByRole('button', { name: '确认取消', exact: true }).click()
    await employeePage.locator('.employee-approval-card', { hasText: secondTitle }).locator('.employee-approval-status.is-cancelled').waitFor({ timeout: 10000 })
    await employeePage.locator('.employee-approval-card', { hasText: thirdTitle }).locator('.employee-approval-status.is-cancelled').waitFor({ timeout: 10000 })
    assert(errors.length === 0, errors.join(' | '))
    await employeeContext.close()
    await adminContext.close()
    console.log(JSON.stringify({ employeeSubmitted: true, collapsedDetails: true, multiSelect: true, adminFirstApproval: true, adminSecondApproval: true, employeeStatusVisible: true, batchCancel: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  for (const id of requestIds) db.prepare('DELETE FROM approval_requests WHERE id = ?').run(id)
  if (workflowId) await api(`/api/approval-workflow-templates/${workflowId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
