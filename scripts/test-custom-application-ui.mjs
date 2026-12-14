import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `自定义应用部门-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
let employeeId = null
let firstRuleId = null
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
const analyzed = await api('/api/custom-applications/analyze', { method: 'POST', body: JSON.stringify({ name: '企业微信', processName: 'WXWork.exe', usageType: 'auto' }) })
assert(analyzed.status === 200 && analyzed.body.data.category === 'communication' && analyzed.body.data.standard === false && analyzed.body.data.patterns.includes('WXWork.exe'), `智能分析结果错误 ${JSON.stringify(analyzed.body)}`)
const analyzedExplicit = await api('/api/custom-applications/analyze', { method: 'POST', body: JSON.stringify({ name: '未知工具', processName: 'unknown.exe', usageType: 'office' }) })
assert(analyzedExplicit.body.data.category === 'office' && analyzedExplicit.body.data.standard === true, '用户选择的用途未参与智能分析')

const firstRule = await api('/api/custom-applications', { method: 'POST', body: JSON.stringify({ name: `企业微信-${suffix}`, patterns: ['WXWork.exe'], category: 'communication', standard: false, enabled: true }) })
assert(firstRule.status === 201, `自定义应用创建失败 ${JSON.stringify(firstRule.body)}`)
firstRuleId = firstRule.body.data.id
const updated = await api(`/api/custom-applications/${firstRuleId}`, { method: 'PATCH', body: JSON.stringify({ name: `企业微信更新-${suffix}`, patterns: ['WXWork.exe', '企业微信'], category: 'office', standard: true, enabled: true }) })
assert(updated.status === 200 && updated.body.data.standard === true && updated.body.data.patterns.length === 2, '自定义应用更新失败')

const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `custom-app-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.8-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `自定义应用员工-${suffix}`
const username = `customapp${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `CA-${suffix}`, departmentId, password: 'CustomApp123' }) })
employeeId = employee.body.data.id
const integrationRule = await api('/api/custom-applications', { method: 'POST', body: JSON.stringify({ name: `Word非标准-${suffix}`, patterns: ['WINWORD.EXE'], category: 'media', standard: false, enabled: true }) })
integrationRuleId = integrationRule.body.data.id
const now = new Date()
const activityResponse = await fetch(`${base}/api/agent/activity`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, appName: 'Microsoft Word', processName: 'WINWORD.EXE', windowTitle: '季度报告 - Word', startedAt: new Date(now.getTime() - 600_000).toISOString(), endedAt: now.toISOString(), durationSeconds: 600, active: true }),
})
assert(activityResponse.status === 201, '应用活动创建失败')
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'CustomApp123' }) })
const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
const knownApps = await api('/api/custom-applications/known-apps?q=WINWORD')
assert(knownApps.status === 200 && knownApps.body.data.items.some((item) => item.appName === 'Microsoft Word' && item.processName === 'WINWORD.EXE'), `已采集应用列表缺少进程信息 ${JSON.stringify(knownApps.body)}`)
const standard = await api(`/api/behavior/office-standard?days=7&deviceIds=${deviceId}`)
assert(standard.body.data.stats.standardSeconds === 0 && standard.body.data.stats.totalSeconds === 600, `自定义应用规则未覆盖办公标准分类 ${JSON.stringify(standard.body)}`)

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
  await page.locator('.module-nav').getByRole('button', { name: '自定义应用', exact: true }).click()
  await page.waitForSelector('.custom-application-page')
  await page.getByText(`企业微信更新-${suffix}`, { exact: true }).waitFor({ timeout: 10000 })
  let text = await page.locator('.custom-application-page').innerText()
  assert(text.includes('自定义应用') && text.includes('标准应用') && text.includes('WXWork.exe'), '自定义应用页面未展示规则数据')

  await page.getByRole('button', { name: '新增应用' }).click()
  await page.locator('.custom-app-known-app').selectOption('Microsoft Word::WINWORD.EXE')
  assert(await page.locator('.custom-app-process').inputValue() === 'WINWORD.EXE', '从已采集应用选择后没有自动带出进程名')
  await page.locator('.custom-app-form input').first().fill(`Figma自定义-${suffix}`)
  await page.locator('.custom-app-process').fill('Figma.exe')
  await page.locator('.custom-app-usage').selectOption('design')
  await page.getByRole('button', { name: '智能分析并填写' }).click()
  await page.locator('.custom-app-analysis').waitFor({ timeout: 10000 })
  assert((await page.locator('.custom-app-patterns-input').inputValue()).includes('Figma.exe'), '智能分析没有自动填写匹配规则')
  assert(await page.locator('.custom-app-form select').last().inputValue() === 'design', '智能分析没有自动填写应用分类')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/custom-application-analysis.png' })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByText('自定义应用已创建', { exact: true }).waitFor({ timeout: 10000 })
  await page.locator('.custom-app-row b', { hasText: `Figma自定义-${suffix}` }).first().waitFor({ timeout: 10000 })

  const search = page.locator('.custom-app-toolbar input')
  await search.fill('企业微信')
  await page.waitForTimeout(300)
  assert(await page.locator('.custom-app-row:not(.is-head)').count() === 1, '自定义应用搜索过滤失败')
  await search.fill('')

  const row = page.locator('.custom-app-row', { hasText: `企业微信更新-${suffix}` }).first()
  await row.getByRole('button', { name: '编辑' }).click()
  await page.locator('.custom-app-form input').first().fill(`企业微信最终-${suffix}`)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByText('自定义应用已更新', { exact: true }).waitFor({ timeout: 10000 })
  await page.getByText(`企业微信最终-${suffix}`, { exact: true }).waitFor({ timeout: 10000 })

  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/custom-application.png' })
  const finalRow = page.locator('.custom-app-row', { hasText: `企业微信最终-${suffix}` }).first()
  await finalRow.getByRole('button', { name: '删除' }).click()
  await page.getByText('自定义应用已删除', { exact: true }).waitFor({ timeout: 10000 })
  assert(await page.getByText(`企业微信最终-${suffix}`, { exact: true }).count() === 0, '删除后自定义应用仍然显示')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, createRule: true, updateRule: true, deleteRule: true, searchFilter: true, officeStandardOverride: true, errors }, null, 2))
} finally {
  await browser.close()
  const rules = await api('/api/custom-applications').catch(() => ({ body: { data: { items: [] } } }))
  for (const rule of rules.body?.data?.items || []) {
    if (rule.name.includes(suffix)) await api(`/api/custom-applications/${rule.id}`, { method: 'DELETE' }).catch(() => {})
  }
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
