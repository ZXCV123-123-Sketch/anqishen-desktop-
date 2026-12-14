import crypto from 'node:crypto'
import { chromium } from 'playwright'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `UI申请日志部门-${suffix}`
const employeeName = `UI申请日志员工-${suffix}`
let cookie = ''
let departmentId = null
let employeeId = null
const requestIds = []
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const insertRequest = ({ title, status }) => {
  const id = crypto.randomUUID()
  requestIds.push(id)
  const createdAt = new Date().toISOString()
  db.prepare(`INSERT INTO approval_requests (id, tenant_id, workflow_template_id, workflow_name, category, requester_user_id, requester_name, department_id, department_name, title, reason, status, current_step_index, created_at, updated_at, completed_at) VALUES (?, 'company', NULL, ?, 'software', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`).run(id, `UI申请日志流程-${suffix}`, employeeId, employeeName, departmentId, departmentName, title, 'UI申请日志详情测试', status, createdAt, createdAt, status === 'pending' ? null : createdAt)
  db.prepare(`INSERT INTO approval_request_steps (id, request_id, step_index, name, approver_type, approver_id, approver_name, status, decided_by, decided_by_name, decision_note, decided_at, created_at) VALUES (?, ?, 0, '管理员审批', 'specified_admin', NULL, '系统管理员', ?, NULL, ?, ?, ?, ?)`).run(crypto.randomUUID(), id, status, status === 'pending' ? null : '系统管理员', status === 'approved' ? '测试通过' : '', status === 'pending' ? null : createdAt, createdAt)
}
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: `applogui${suffix}`, displayName: employeeName, employeeNo: `ALUI-${suffix}`, departmentId, password: 'AppLogUi123!' }) })
  employeeId = employee.body.data.id
  insertRequest({ title: `UI申请待审批-${suffix}`, status: 'pending' })
  insertRequest({ title: `UI申请已通过-${suffix}`, status: 'approved' })
  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(450)
    await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
    await page.locator('.login-submit').click()
    await page.waitForSelector('.app-shell')
    await page.locator('.primary-nav').getByRole('button', { name: '系统管理', exact: true }).click()
    await page.locator('.module-nav-system').getByRole('button', { name: '申请日志', exact: true }).click()
    await page.waitForSelector('.application-log-page')
    await page.getByPlaceholder('搜索标题、申请人、部门、流程或申请事由').fill(`UI申请待审批-${suffix}`)
    const row = page.locator('.application-log-row', { hasText: `UI申请待审批-${suffix}` })
    await row.waitFor({ timeout: 10000 })
    assert((await page.locator('.application-log-stats article').count()) === 5, '申请日志统计卡不完整')
    await row.getByRole('button', { name: '详情', exact: true }).click()
    const detail = page.locator('.application-log-detail')
    await detail.waitFor({ timeout: 5000 })
    assert((await detail.innerText()).includes('管理员审批') && (await detail.innerText()).includes('UI申请日志详情测试'), '申请日志详情或审批流程不完整')
    await page.screenshot({ path: 'test-results/application-log-page.png' })
    await detail.locator('button[aria-label="关闭"]').click().catch(() => {})
    await page.getByPlaceholder('搜索标题、申请人、部门、流程或申请事由').fill('')
    await page.locator('.application-log-toolbar select[aria-label="申请状态"]').selectOption('approved')
    await page.locator('.application-log-row', { hasText: `UI申请已通过-${suffix}` }).waitFor({ timeout: 5000 })
    await context.close()
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ applicationLogLoaded: true, stats: true, search: true, detail: true, timeline: true, statusFilter: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  requestIds.forEach((id) => db.prepare('DELETE FROM approval_requests WHERE id = ?').run(id))
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
