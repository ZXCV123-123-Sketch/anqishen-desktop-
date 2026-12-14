import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `Agent页面测试-${suffix}`
let cookie = ''
let departmentId = null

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
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  departmentId = department.body.data.id

  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.getByRole('button', { name: '系统管理', exact: true }).click()
  await page.locator('.module-nav-system .module-item', { hasText: 'Agent接入管理' }).click()
  await page.waitForSelector('.agent-management-page')
  await page.locator('.agent-table-row').first().waitFor()
  assert((await page.locator('.agent-management-head').innerText()).includes('Agent 接入管理'), 'Agent 管理页面标题不正确')
  assert((await page.locator('.agent-table-row').first().innerText()).includes('饼干'), '当前接入电脑未显示')
  assert((await page.locator('.agent-management-head').innerText()).includes('最新安装包 v0.1.5'), 'Agent 管理页未显示最新安装包版本')
  assert(await page.locator('.agent-stat-card').count() === 6, 'Agent 实时通道统计卡未显示')
  const currentAgentRow = page.locator('.agent-table-row').first()
  assert(await currentAgentRow.getByRole('button', { name: '升级' }).count() === 1, 'Agent 行缺少升级按钮')
  assert(await currentAgentRow.getByRole('button', { name: '轮换' }).count() === 1, 'Agent 行缺少 Token 轮换按钮')

  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/agent-management.png' })

  await page.getByRole('button', { name: '生成接入令牌' }).click()
  const picker = page.locator('.agent-department-picker')
  await picker.waitFor()
  await picker.locator('select').selectOption(departmentId)
  const enrollmentResponse = page.waitForResponse((response) => response.url().endsWith('/api/agent-enrollments') && response.request().method() === 'POST')
  await picker.getByRole('button', { name: '下一步，生成令牌' }).click()
  const enrollment = await enrollmentResponse
  assert(enrollment.status() === 201, '页面生成接入令牌失败')
  const enrollmentBody = await enrollment.json()
  const enrollmentId = enrollmentBody.data.enrollmentId
  await page.getByText('复制接入令牌', { exact: true }).waitFor()
  await page.getByRole('button', { name: '关闭', exact: true }).last().click()
  await page.waitForTimeout(700)
  const generatedOverview = await api('/api/agent-management')
  const generatedForDepartment = generatedOverview.body.data.enrollments.filter((item) => item.departmentId === departmentId)
  assert(generatedForDepartment.length === 1, `一次点击生成了 ${generatedForDepartment.length} 枚令牌`)

  await page.locator('.agent-management-tabs button', { hasText: '接入令牌' }).click()
  await page.locator('.agent-management-filters input').fill(departmentName)
  const tokenRow = page.locator('.agent-token-row', { hasText: departmentName }).first()
  await tokenRow.waitFor()
  assert((await tokenRow.innerText()).includes('待使用'), '新令牌没有显示为待使用')
  await tokenRow.getByRole('button', { name: '吊销' }).click()
  const revokeDialog = page.locator('.agent-revoke-dialog')
  await revokeDialog.waitFor()
  await revokeDialog.locator('input').fill('页面自动化测试')
  await revokeDialog.getByRole('button', { name: '确认吊销' }).click()
  await page.getByText('接入令牌已吊销', { exact: true }).waitFor({ timeout: 6000 })
  await page.waitForTimeout(700)
  assert((await tokenRow.innerText()).includes('已吊销'), '页面吊销后令牌状态未更新')

  let revoked = null
  for (let attempt = 0; attempt < 15; attempt += 1) {
    await page.locator('.agent-management-filters input').fill('')
  await page.locator('.agent-management-tabs button', { hasText: '指令记录' }).click()
  const commandRow = page.locator('.agent-command-row').first()
  await commandRow.waitFor({ timeout: 6000 })
  assert((await commandRow.innerText()).trim().length > 0, '指令记录列表内容异常')
  await commandRow.getByRole('button', { name: '详情' }).click()
  const commandDetail = page.locator('.agent-command-detail')
  await commandDetail.waitFor()
  assert((await commandDetail.innerText()).includes('目标电脑'), '指令详情缺少目标电脑信息')
  await page.screenshot({ path: 'test-results/agent-command-history.png' })
  await page.getByRole('button', { name: '关闭', exact: true }).last().click()
  const overview = await api('/api/agent-management')
    revoked = overview.body.data.enrollments.find((item) => item.id === enrollmentId)
    if (revoked?.status === 'revoked') break
    await page.waitForTimeout(200)
  }
  assert(revoked?.status === 'revoked', `后端令牌状态没有变为已吊销：${JSON.stringify(revoked)} / id=${enrollmentId}`)
  await page.screenshot({ path: 'test-results/agent-management-token-revoked.png' })
  assert(errors.length === 0, errors.join(' | '))

  console.log(JSON.stringify({
    pageLoaded: true,
    currentAgentVisible: true,
    tokenGeneratedFromPage: true,
    tokenPendingVisible: true,
    tokenRevokedFromPage: true,
    commandHistoryVisible: true,
    upgradeActionVisible: true,
    tokenRotationActionVisible: true,
    websocketStatVisible: true,
    backendStatus: revoked.status,
    errors,
  }, null, 2))
} finally {
  await browser.close()
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}