import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `AI文件部门-${suffix}`
let cookie = ''
let departmentId = null
let deviceId = null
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
assert(department.status === 201, `AI 文件测试部门创建失败：${department.status} ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `ai-file-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
deviceId = agent.body.data.deviceId
const employeeName = `AI文件员工-${suffix}`
const employeeUsername = `aifileuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `AIFILE-${suffix}`, departmentId, password: 'AiFileUser123' }) })
employeeId = employee.body.data.id

const chatgptPath = `C:\\Users\\Tester\\Documents\\ChatGPT-result-${suffix}.docx`
const deepseekPath = `C:\\Users\\Tester\\Downloads\\DeepSeek-result-${suffix}.txt`
const plainPath = `C:\\Users\\Tester\\Documents\\plain-${suffix}.txt`
const policyEventsResponse = await fetch(`${base}/api/agent/policy-events`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, events: [
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: chatgptPath, detail: { changeType: 'modified', direction: 'local', size: 8192, aiTool: 'ChatGPT', aiActivity: 'ChatGPT - Google Chrome', attribution: 'active-window' } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: deepseekPath, detail: { changeType: 'created', direction: 'download', size: 4096, aiTool: 'DeepSeek', aiActivity: 'DeepSeek - 新对话', attribution: 'active-window' } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: plainPath, detail: { changeType: 'modified', direction: 'local', size: 1024 } },
  ] }),
})
assert(policyEventsResponse.status === 201, `AI 文件测试事件创建失败：${policyEventsResponse.status} ${await policyEventsResponse.text()}`)

const aiFiles = await api(`/api/network-audit/ai-files?limit=100&deviceIds=${deviceId}`)
const chatgptRecord = aiFiles.body.data.items.find((item) => item.target === chatgptPath)
const deepseekRecord = aiFiles.body.data.items.find((item) => item.target === deepseekPath)
assert(aiFiles.status === 200 && chatgptRecord?.detail?.aiTool === 'ChatGPT', `AI 文件 API 未返回 ChatGPT 关联记录：${JSON.stringify(aiFiles.body)}`)
assert(deepseekRecord?.detail?.aiTool === 'DeepSeek', 'AI 文件 API 未返回 DeepSeek 关联记录')
assert(!aiFiles.body.data.items.some((item) => item.target === plainPath), '普通文件变化被误判为 AI 文件操作')
assert(aiFiles.body.data.stats.files >= 2 && aiFiles.body.data.stats.tools >= 2, 'AI 文件操作统计不正确')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'AiFileUser123' }) })
const employeeCookie = employeeLogin.headers.getSetCookie?.()[0]?.split(';')[0]
const presence = await fetch(`${base}/api/presence/heartbeat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
assert(presence.status === 200, '员工当前电脑设置失败')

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
  await page.locator('.primary-nav').getByRole('button', { name: '网络审计', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: 'AI文件操作', exact: true }).click()
  await page.waitForSelector('.ai-file-operation-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText(`ChatGPT-result-${suffix}.docx`, { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.ai-file-operation-page').innerText()
  assert(text.includes('ChatGPT · 修改') && text.includes('DeepSeek · 新增'), 'AI 文件操作页面未展示 AI 工具和变化类型')
  assert(text.includes(`ai-file-agent-${suffix}`), 'AI 文件操作页面未展示设备信息')
  assert(!text.includes(`plain-${suffix}.txt`), 'AI 文件操作页面展示了普通文件变化')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.getByText(`范围：${employeeName}`, { exact: false }).waitFor({ timeout: 10000 })
  await page.waitForTimeout(500)
  text = await page.locator('.ai-file-operation-page').innerText()
  assert(text.includes(`ChatGPT-result-${suffix}.docx`) && text.includes(`DeepSeek-result-${suffix}.txt`), '员工范围没有显示自己的 AI 文件操作记录')
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/ai-file-audit.png' })

  const totalCard = page.locator('.app-control-stats article').filter({ hasText: 'AI文件变化' }).first()
  const totalBefore = Number(await totalCard.locator('b').innerText())
  const chatgptRow = page.locator('.network-access-list article').filter({ hasText: `ChatGPT-result-${suffix}.docx` }).first()
  await chatgptRow.locator('.network-access-delete-one').click()
  await page.getByText('已删除 1 条AI文件操作记录', { exact: false }).waitFor({ timeout: 10000 })
  assert(await page.locator('.network-access-list article').filter({ hasText: `ChatGPT-result-${suffix}.docx` }).count() === 0, '删除后 AI 文件操作记录仍然留在页面')
  assert(Number(await totalCard.locator('b').innerText()) === totalBefore - 1, '删除后 AI 文件操作总数没有减少 1')

  const aiFilesAfterDelete = await api(`/api/network-audit/ai-files?limit=100&deviceIds=${deviceId}`)
  const policyEventsAfterDelete = await api('/api/policy-events?limit=300')
  assert(!aiFilesAfterDelete.body.data.items.some((item) => item.id === chatgptRecord.id), '删除后 AI 文件 API 仍返回该记录')
  assert(!policyEventsAfterDelete.body.data.some((item) => item.id === chatgptRecord.id), '删除后文件审计底层事件仍然存在')
  assert(aiFilesAfterDelete.body.data.items.some((item) => item.id === deepseekRecord.id), '删除 ChatGPT 文件记录时误删了 DeepSeek 记录')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ apiLoaded: true, pageLoaded: true, aiToolContextVisible: true, changeTypeVisible: true, plainFileExcluded: true, employeeScopeFiltered: true, deleteRemovedUnderlyingEvent: true, totalDecremented: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
