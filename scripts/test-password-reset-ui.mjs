import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `密码重置部门-${suffix}`
const employeeName = `重置员工-${suffix}`
const username = `reset${suffix}`
const oldPassword = 'OldReset123!'
let cookie = ''
let departmentId = null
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
departmentId = department.body.data.id
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `PR-${suffix}`, departmentId, password: oldPassword }) })
employeeId = employee.body.data.id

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
  await page.locator('.module-nav-toolbox').getByRole('button', { name: '密码重置', exact: true }).click()
  await page.waitForSelector('.password-reset-page')
  await page.locator('.password-reset-filters input').fill(employeeName)
  const row = page.locator('.password-reset-row', { hasText: employeeName }).first()
  await row.waitFor({ timeout: 10000 })
  await row.getByRole('button', { name: '重置密码', exact: true }).click()
  await page.waitForSelector('.password-reset-dialog')
  const temporaryPassword = await page.locator('.password-reset-input input').inputValue()
  assert(temporaryPassword.length >= 8 && /[a-z]/.test(temporaryPassword) && /[A-Z]/.test(temporaryPassword) && /\d/.test(temporaryPassword) && /[^A-Za-z0-9]/.test(temporaryPassword), '自动生成的临时密码不符合复杂度要求')
  await page.getByRole('button', { name: '确认重置', exact: true }).click()
  await page.waitForSelector('.password-result-dialog')
  const displayedPassword = await page.locator('.password-result code').innerText()
  assert(displayedPassword === temporaryPassword, '结果窗口没有显示正确的临时密码')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/password-reset-result.png' })
  await page.getByRole('button', { name: '我已保存', exact: true }).click()
  await page.waitForSelector('.password-result-dialog', { state: 'detached' })
  await page.locator('.password-reset-history', { hasText: employeeName }).waitFor({ timeout: 5000 })

  const oldLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password: oldPassword }) })
  assert(oldLogin.status === 401, '重置后旧密码仍然可以登录')
  const newLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password: temporaryPassword }) })
  assert(newLogin.status === 200 && newLogin.body.data.passwordChangeRequired === true, '新密码登录后没有要求修改密码')
  await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, generatedPassword: true, resetSucceeded: true, oldPasswordRejected: true, newPasswordWorks: true, forcePasswordChange: true, auditHistory: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
