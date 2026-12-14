import { chromium } from 'playwright'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `UI局域网安装部门-${suffix}`
let cookie = ''
let departmentId = null
let enrollmentId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  departmentId = department.body.data.id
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
    await page.locator('.module-nav-system').getByRole('button', { name: '局域网安装', exact: true }).click()
    await page.waitForSelector('.lan-install-page')
    await page.locator('.lan-install-card').first().waitFor({ timeout: 10000 })
    await page.locator('.lan-install-form label', { hasText: '安装到部门' }).locator('select').selectOption(departmentId)
    await page.locator('.lan-install-form label', { hasText: '操作系统平台' }).locator('select').selectOption('windows-amd64')
    await page.getByRole('button', { name: '生成安装令牌', exact: true }).click()
    await page.locator('.lan-install-result').waitFor({ timeout: 5000 })
    const generated = await api('/api/lan-installation')
    const enrollment = generated.body.data.enrollments.find((item) => item.departmentName === departmentName)
    assert(enrollment, '页面生成的安装令牌没有出现在最近列表中')
    enrollmentId = enrollment.id
    const resultText = await page.locator('.lan-install-result').innerText()
    assert(resultText.includes('install-service.cmd') && resultText.includes('一次性接入令牌'), '安装结果没有展示令牌或 Windows 脚本')
    await page.locator('.lan-install-enrollment-table', { hasText: departmentName }).waitFor({ timeout: 5000 })
    await page.screenshot({ path: 'test-results/lan-install-page.png' })
    await context.close()
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ lanInstallLoaded: true, departmentSelected: true, windowsPackage: true, tokenGenerated: true, scriptVisible: true, recentEnrollment: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  if (enrollmentId) db.prepare('DELETE FROM agent_enrollments WHERE id = ?').run(enrollmentId)
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}