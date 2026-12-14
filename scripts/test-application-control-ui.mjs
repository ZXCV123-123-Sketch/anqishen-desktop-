import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const policyName = `应用管控界面-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
let policyId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `应用管控界面部门-${suffix}`, parentId: 'company' }) })
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `app-ui-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const policy = await api('/api/policies', { method: 'POST', body: JSON.stringify({ name: policyName, description: '应用管控页面测试', priority: 8, enabled: true, scopeDepartmentIds: [departmentId], scopeEmployeeIds: [], rules: { usbMode: 'off', appMode: 'blocklist', appList: 'Steam.exe\nC:\\Games\\Demo.exe', websiteMode: 'off', websiteList: '', printMode: 'allow', fileAudit: false } }) })
assert(policy.status === 201, `应用管控策略创建失败：${JSON.stringify(policy.body)}`)
policyId = policy.body.data.id
const eventResponse = await fetch(`${base}/api/agent/policy-events`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, events: [{ policyId, ruleType: 'app', eventType: 'blocked', action: 'blocked', target: 'C:\\Games\\Steam.exe', detail: { processName: 'Steam.exe', pid: 4321, matched: 'Steam.exe' } }] }),
})
assert(eventResponse.status === 201, '应用管控事件创建失败')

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
  await page.locator('.primary-nav').getByRole('button', { name: '安全策略', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '应用管控', exact: true }).click()
  await page.waitForSelector('.application-control-page')
  await page.getByText(policyName, { exact: true }).waitFor({ timeout: 10000 })
  await page.getByText('Steam.exe', { exact: true }).first().waitFor({ timeout: 10000 })
  const text = await page.locator('.application-control-page').innerText()
  assert(text.includes('应用管控'), '应用管控页面未加载')
  assert(text.includes(policyName) && text.includes('Steam.exe'), '应用策略未展示')
  assert(text.includes('已拦截') && text.includes(`app-ui-agent-${suffix}`), '应用拦截事件未展示')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/application-control.png' })
  await page.getByRole('button', { name: '前往策略集管理' }).click()
  await page.waitForSelector('.policy-center-page')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, policyVisible: true, blockedEventVisible: true, policyCenterNavigation: true, errors }, null, 2))
} finally {
  await browser.close()
  if (policyId) await api(`/api/policies/${policyId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
