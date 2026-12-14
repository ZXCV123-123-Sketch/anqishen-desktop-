import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `上传下载部门-${suffix}`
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
assert(department.status === 201, `上传下载测试部门创建失败：${department.status} ${JSON.stringify(department.body)}`)
departmentId = department.body.data.id
const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
assert(enrollment.status === 201 && enrollment.body.data?.enrollmentToken, `上传下载测试接入令牌创建失败：${enrollment.status} ${JSON.stringify(enrollment.body)}`)
const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `upload-download-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.3-go' }) })
assert(agent.status === 201 && agent.body.data?.agentToken, `上传下载测试 Agent 注册失败：${agent.status} ${JSON.stringify(agent.body)}`)
deviceId = agent.body.data.deviceId
const employeeName = `传输员工-${suffix}`
const employeeUsername = `transferuser${suffix}`
const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `TRANSFER-${suffix}`, departmentId, password: 'TransferUser123' }) })
employeeId = employee.body.data.id

const downloadPath = `C:\\Users\\Tester\\Downloads\\report-${suffix}.pdf`
const uploadPath = `C:\\Users\\Tester\\Documents\\project-${suffix}.docx`
const localPath = `C:\\Users\\Tester\\Desktop\\notes-${suffix}.txt`
const policyEventsResponse = await fetch(`${base}/api/agent/policy-events`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agent.body.data.agentToken}` },
  body: JSON.stringify({ deviceId, events: [
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: downloadPath, detail: { changeType: 'created', size: 2048 } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: uploadPath, detail: { changeType: 'modified', direction: 'upload', size: 4096 } },
    { ruleType: 'file', eventType: 'detected', action: 'audit', target: localPath, detail: { changeType: 'modified', direction: 'local', size: 1024 } },
  ] }),
})
assert(policyEventsResponse.status === 201, `上传下载测试事件创建失败：${policyEventsResponse.status} ${await policyEventsResponse.text()}`)
const transfers = await api(`/api/network-audit/transfers?limit=100&deviceIds=${deviceId}`)
const downloadRecord = transfers.body.data.items.find((item) => item.target === downloadPath)
const uploadRecord = transfers.body.data.items.find((item) => item.target === uploadPath)
assert(transfers.status === 200 && downloadRecord?.direction === 'download', `未从下载目录识别下载记录：${JSON.stringify(transfers.body)}`)
assert(uploadRecord?.direction === 'upload', '显式上传记录未被保留')
assert(!transfers.body.data.items.some((item) => item.target === localPath), '本地普通文件变化被误判为上传下载')
assert(transfers.body.data.stats.downloads >= 1 && transfers.body.data.stats.uploads >= 1, '上传下载统计不正确')

const employeeLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: employeeUsername, password: 'TransferUser123' }) })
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
  await page.locator('.module-nav').getByRole('button', { name: '上传下载', exact: true }).click()
  await page.waitForSelector('.upload-download-page')
  await page.locator('.tree-row[data-node-kind="department"]', { hasText: departmentName }).first().click()
  await page.getByText(`report-${suffix}.pdf`, { exact: true }).first().waitFor({ timeout: 10000 })
  let text = await page.locator('.upload-download-page').innerText()
  assert(text.includes('下载记录') && text.includes(`upload-download-agent-${suffix}`), '下载记录页面未展示文件或设备')
  assert(!text.includes(`notes-${suffix}.txt`), '上传下载页面展示了普通本地文件变化')
  await page.locator('.upload-download-tabs').getByRole('button', { name: /上传记录/ }).click()
  await page.getByText(`project-${suffix}.docx`, { exact: true }).first().waitFor({ timeout: 10000 })
  assert(!(await page.locator('.network-access-list article').filter({ hasText: `report-${suffix}.pdf` }).count()), '上传页签混入了下载记录')

  await page.locator('.tree-row[data-node-kind="account"]', { hasText: employeeName }).first().click()
  await page.getByText(`范围：${employeeName}`, { exact: false }).waitFor({ timeout: 10000 })
  await page.waitForTimeout(500)
  assert(await page.getByText(`project-${suffix}.docx`, { exact: true }).count() > 0, '员工范围未显示上传记录')
  await page.locator('.upload-download-tabs').getByRole('button', { name: /下载记录/ }).click()
  await page.getByText(`report-${suffix}.pdf`, { exact: true }).first().waitFor({ timeout: 10000 })
  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/upload-download.png' })

  const downloadCard = page.locator('.app-control-stats article').filter({ hasText: '下载记录' }).first()
  const downloadBefore = Number(await downloadCard.locator('b').innerText())
  const downloadRow = page.locator('.network-access-list article').filter({ hasText: `report-${suffix}.pdf` }).first()
  await downloadRow.locator('.network-access-delete-one').click()
  await page.getByText('已删除 1 条下载记录', { exact: false }).waitFor({ timeout: 10000 })
  assert(await page.locator('.network-access-list article').filter({ hasText: `report-${suffix}.pdf` }).count() === 0, '删除后下载记录仍然留在页面')
  assert(Number(await downloadCard.locator('b').innerText()) === downloadBefore - 1, '删除后下载记录总数没有减少 1')

  const transfersAfterDelete = await api(`/api/network-audit/transfers?limit=100&deviceIds=${deviceId}`)
  assert(!transfersAfterDelete.body.data.items.some((item) => item.id === downloadRecord.id), '删除后上传下载 API 仍返回下载记录')
  assert(transfersAfterDelete.body.data.items.some((item) => item.id === uploadRecord.id), '删除下载记录时误删了上传记录')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ apiLoaded: true, pageLoaded: true, downloadInferredFromDirectory: true, uploadDirectionSupported: true, localFileExcluded: true, tabsSeparated: true, employeeScopeFiltered: true, deleteAndTotalUpdated: true, errors }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
