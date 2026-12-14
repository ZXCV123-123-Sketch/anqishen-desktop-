import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const policyName = `界面策略-${suffix}`
let cookie = ''
let policyId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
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
  await page.getByRole('button', { name: '策略集管理', exact: true }).click()
  await page.waitForSelector('.policy-center-page')
  await page.getByRole('button', { name: '新增策略' }).click()
  const modal = page.locator('.management-modal')
  await modal.waitFor()
  await modal.locator('input[placeholder="例如：研发终端基础策略"]').fill(policyName)
  await modal.locator('input[type=number]').fill('12')
  await modal.locator('textarea').nth(0).fill('界面自动化策略')
  await modal.getByRole('checkbox', { name: /^技术 部门及下级部门$/ }).check()
  await modal.locator('.policy-rule-grid select').nth(0).selectOption('readonly')
  await modal.locator('.policy-rule-grid select').nth(1).selectOption('audit')
  await modal.locator('.management-checkbox').filter({ hasText: '启用文件操作审计' }).locator('input').check()
  await modal.getByRole('button', { name: '创建策略' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached', timeout: 15000 })
  const policyCard = page.locator('.policy-card', { hasText: policyName })
  await policyCard.waitFor({ timeout: 10000 })
  assert((await policyCard.innerText()).includes('已启用'), '新策略未显示为已启用')
  assert((await policyCard.innerText()).includes('U盘：只读'), 'U盘规则未回显')
  assert((await policyCard.innerText()).includes('文件审计'), '文件审计规则未回显')
  assert(await page.locator('.policy-execution-panel').isVisible(), 'U盘执行记录面板未展示')
  assert((await page.locator('.policy-execution-panel').innerText()).includes('U盘执行记录'), 'U盘执行记录标题不正确')

  const policies = await api('/api/policies')
  const policy = policies.body.data.find((item) => item.name === policyName)
  policyId = policy?.id
  assert(policyId && policy.priority === 12 && policy.enabled === true, '新建策略数据未正确保存')
  assert(policy.scopeDepartmentIds.length === 1 && policy.targetDeviceCount >= 1, '策略应用范围或目标终端不正确')

  await page.getByRole('button', { name: '策略使用', exact: true }).click()
  await page.waitForSelector('.policy-center-page')
  await page.locator('.policy-card', { hasText: policyName }).waitFor()
  assert((await page.locator('.policy-center-page').innerText()).includes('策略使用'), '策略使用页面未打开')
  await page.screenshot({ path: 'test-results/policy-center.png' })

  await page.getByRole('button', { name: '策略集管理', exact: true }).click()
  await page.waitForSelector('.policy-center-page')
  const activeCard = page.locator('.policy-card', { hasText: policyName })
  await activeCard.getByRole('button', { name: '停用' }).click()
  await page.waitForTimeout(600)
  assert((await page.locator('.policy-card', { hasText: policyName }).innerText()).includes('已停用'), '策略停用后状态未更新')

  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    pageLoaded: true,
    policyCreated: true,
    departmentScopeSelected: true,
    ruleConfigurationSaved: true,
    usbExecutionPanelVisible: true,
    targetDevicesResolved: true,
    usagePageVisible: true,
    policyDisabled: true,
    errors,
  }, null, 2))
} finally {
  await browser.close()
  if (policyId) await api(`/api/policies/${policyId}`, { method: 'DELETE' }).catch(() => {})
}
