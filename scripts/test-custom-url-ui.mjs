import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `自定义网址部门-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
let employeeId = null
let integrationRuleId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
await api('/api/behavior/office-standard', { method: 'PUT', body: JSON.stringify({ threshold: 70, standardCategories: ['office', 'development', 'design', 'ai'] }) })
const analyzed = await api('/api/custom-urls/analyze', { method: 'POST', body: JSON.stringify({ name: 'GitHub', domain: 'github.com', usageType: 'auto' }) })
assert(analyzed.status === 200 && analyzed.body.data.category === 'development' && analyzed.body.data.standard === true && analyzed.body.data.domains.includes('github.com'), `网址智能分析结果错误 ${JSON.stringify(analyzed.body)}`)
const analyzedExplicit = await api('/api/custom-urls/analyze', { method: 'POST', body: JSON.stringify({ name: '未知网站', domain: 'example.com', usageType: 'media' }) })
assert(analyzedExplicit.body.data.category === 'media' && analyzedExplicit.body.data.standard === false, '用户选择的网站用途未参与智能分析')

const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `custom-url-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.8-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `自定义网址员工-${suffix}`
const username = `customurl${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `CU-${suffix}`, departmentId, password: 'CustomUrl123' }) })
employeeId = employee.body.data.id
const integrationRule = await api('/api/custom-urls', { method: 'POST', body: JSON.stringify({ name: `GitHub办公规则-${suffix}`, domains: ['github.com'], category: 'office', standard: true, enabled: true }) })
assert(integrationRule.status === 201, `自定义网址创建失败 ${JSON.stringify(integrationRule.body)}`)
integrationRuleId = integrationRule.body.data.id
const updated = await api(`/api/custom-urls/${integrationRuleId}`, { method: 'PATCH', body: JSON.stringify({ name: `GitHub办公规则更新-${suffix}`, domains: ['github.com', 'gist.github.com'], category: 'office', standard: true, enabled: true }) })
assert(updated.status === 200 && updated.body.data.domains.length === 2, '自定义网址更新失败')
const now = new Date()
const activityResponse = await fetch(`${base}/api/agent/activity`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, appName: 'Google Chrome', processName: 'chrome.exe', windowTitle: 'GitHub https://github.com/explore - Google Chrome', startedAt: new Date(now.getTime() - 300_000).toISOString(), endedAt: now.toISOString(), durationSeconds: 300, active: true }),
})
assert(activityResponse.status === 201, '网页活动创建失败')
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'CustomUrl123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
const knownSites = await api('/api/custom-urls/known-sites?q=github')
assert(knownSites.status === 200 && knownSites.body.data.items.some((item) => item.domain === 'github.com'), `已采集网站列表缺少 GitHub ${JSON.stringify(knownSites.body)}`)
const standard = await api(`/api/behavior/office-standard?days=7&deviceIds=${deviceId}`)
assert(standard.body.data.stats.standardSeconds === 300 && standard.body.data.stats.overallRate === 100, `自定义网址规则未覆盖办公标准分类 ${JSON.stringify(standard.body)}`)

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
  page.on('dialog', (dialog) => dialog.accept())
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.locator('.primary-nav').getByRole('button', { name: '行为分析', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '自定义网址', exact: true }).click()
  await page.waitForSelector('.custom-url-page')
  await page.getByText(`GitHub办公规则更新-${suffix}`, { exact: true }).waitFor({ timeout: 10000 })
  let text = await page.locator('.custom-url-page').innerText()
  assert(text.includes('自定义网址') && text.includes('github.com') && text.includes('标准网站'), '自定义网址页面未展示规则数据')

  await page.getByRole('button', { name: '新增网址' }).click()
  await page.locator('.custom-url-known-site').selectOption('github.com')
  assert(await page.locator('.custom-url-domain').inputValue() === 'github.com', '从已采集网站选择后没有自动带出域名')
  await page.locator('.custom-app-form input').first().fill(`开发文档-${suffix}`)
  await page.locator('.custom-url-domain').fill('docs.example.com')
  await page.locator('.custom-url-usage').selectOption('development')
  await page.getByRole('button', { name: '智能分析并填写' }).click()
  await page.locator('.custom-app-analysis').waitFor({ timeout: 10000 })
  assert((await page.locator('.custom-url-domains-input').inputValue()).includes('docs.example.com'), '网址智能分析没有自动填写域名规则')
  assert(await page.locator('.custom-app-form select').last().inputValue() === 'development', '网址智能分析没有自动填写网站分类')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/custom-url-analysis.png' })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByText('自定义网址已创建', { exact: true }).waitFor({ timeout: 10000 })
  await page.locator('.custom-app-row b', { hasText: `开发文档-${suffix}` }).first().waitFor({ timeout: 10000 })

  const search = page.locator('.custom-app-toolbar input')
  await search.fill('github.com')
  await page.waitForTimeout(300)
  assert(await page.locator('.custom-app-row:not(.is-head)').count() === 1, '自定义网址搜索过滤失败')
  await search.fill('')

  const row = page.locator('.custom-app-row', { hasText: `GitHub办公规则更新-${suffix}` }).first()
  await row.getByRole('button', { name: '编辑' }).click()
  await page.locator('.custom-app-form input').first().fill(`GitHub最终规则-${suffix}`)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByText('自定义网址已更新', { exact: true }).waitFor({ timeout: 10000 })
  await page.getByText(`GitHub最终规则-${suffix}`, { exact: true }).waitFor({ timeout: 10000 })
  const finalRow = page.locator('.custom-app-row', { hasText: `GitHub最终规则-${suffix}` }).first()
  await finalRow.getByRole('button', { name: '删除' }).click()
  await page.getByText('自定义网址已删除', { exact: true }).waitFor({ timeout: 10000 })
  assert(await page.getByText(`GitHub最终规则-${suffix}`, { exact: true }).count() === 0, '删除后自定义网址仍然显示')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, analyzeUrl: true, knownSites: true, createRule: true, updateRule: true, deleteRule: true, officeStandardOverride: true, errors }, null, 2))
} finally {
  await browser.close()
  const rules = await api('/api/custom-urls').catch(() => ({ body: { data: { items: [] } } }))
  for (const rule of rules.body?.data?.items || []) {
    if (rule.name.includes(suffix) || rule.domains?.includes('docs.example.com')) await api(`/api/custom-urls/${rule.id}`, { method: 'DELETE' }).catch(() => {})
  }
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
