import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8811
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-policy-center-'))
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
const request = async (url, options = {}, sessionCookie = cookie) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(sessionCookie ? { Cookie: sessionCookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie?.split(';')[0] || sessionCookie }
}
const server = spawn(process.execPath, ['server/index.js'], { cwd: process.cwd(), env: { ...process.env, API_PORT: String(port), DB_PATH: path.join(tempDir, 'test.db'), ADMIN_PASSWORD: 'admin123' }, stdio: ['ignore', 'pipe', 'pipe'] })
let serverError = ''
server.stderr.on('data', (data) => { serverError += data.toString() })
try {
  let ready = false
  for (let index = 0; index < 60; index += 1) { await sleep(120); try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {} }
  assert(ready, `API 未启动：${serverError}`)
  const login = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  cookie = login.cookie
  const deptA = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '策略部门A', parentId: 'company' }) })
  const deptB = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '策略部门B', parentId: 'company' }) })
  const enrollA = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: deptA.body.data.id }) })
  const enrollB = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: deptB.body.data.id }) })
  const agentA = await request('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollA.body.data.enrollmentToken, hostname: 'policy-agent-a', ip: '10.230.0.1', os: 'Windows 11', agentVersion: '0.1.3-go' }) }, '')
  const agentB = await request('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollB.body.data.enrollmentToken, hostname: 'policy-agent-b', ip: '10.230.0.2', os: 'Windows 11', agentVersion: '0.1.3-go' }) }, '')
  const deviceAId = agentA.body.data.deviceId
  const deviceBId = agentB.body.data.deviceId

  const unsupportedAllowlist = await request('/api/policies', { method: 'POST', body: JSON.stringify({ name: '未开放白名单', priority: 1, enabled: true, scopeDepartmentIds: [deptA.body.data.id], scopeEmployeeIds: [], rules: { appMode: 'allowlist', appList: 'Steam.exe' } }) })
  assert(unsupportedAllowlist.status === 400, '服务端仍允许创建未开放的应用白名单')
  const emptyBlocklist = await request('/api/policies', { method: 'POST', body: JSON.stringify({ name: '空黑名单', priority: 1, enabled: true, scopeDepartmentIds: [deptA.body.data.id], scopeEmployeeIds: [], rules: { appMode: 'blocklist', appList: '' } }) })
  assert(emptyBlocklist.status === 400, '服务端允许保存空应用黑名单')
  const unsupportedWebsiteAllowlist = await request('/api/policies', { method: 'POST', body: JSON.stringify({ name: '未开放网站白名单', priority: 1, enabled: true, scopeDepartmentIds: [deptA.body.data.id], scopeEmployeeIds: [], rules: { websiteMode: 'allowlist', websiteList: 'example.com' } }) })
  assert(unsupportedWebsiteAllowlist.status === 400, '服务端仍允许创建未开放的网站白名单')
  const emptyWebsiteBlocklist = await request('/api/policies', { method: 'POST', body: JSON.stringify({ name: '空网站黑名单', priority: 1, enabled: true, scopeDepartmentIds: [deptA.body.data.id], scopeEmployeeIds: [], rules: { websiteMode: 'blocklist', websiteList: '' } }) })
  assert(emptyWebsiteBlocklist.status === 400, '服务端允许保存空网站黑名单')
  const invalidPrintMode = await request('/api/policies', { method: 'POST', body: JSON.stringify({ name: '错误打印策略', priority: 1, enabled: true, scopeDepartmentIds: [deptA.body.data.id], scopeEmployeeIds: [], rules: { printMode: 'invalid' } }) })
  assert(invalidPrintMode.status === 400, '服务端允许保存无效打印模式')

  const created = await request('/api/policies', { method: 'POST', body: JSON.stringify({ name: '研发安全策略', description: '策略中心测试', priority: 10, enabled: true, scopeDepartmentIds: [deptA.body.data.id], scopeEmployeeIds: [], rules: { usbMode: 'readonly', appMode: 'blocklist', appList: 'Steam.exe', websiteMode: 'off', websiteList: '', printMode: 'audit', fileAudit: true } }) })
  assert(created.status === 201, `策略创建失败：${JSON.stringify(created.body)}`)
  const policyId = created.body.data.id
  assert(created.body.data.name === '研发安全策略' && created.body.data.priority === 10, '策略基础信息不正确')
  assert(created.body.meta.sync.targetCount === 1, '策略目标终端数量不正确')

  const list = await request('/api/policies')
  const policy = list.body.data.find((item) => item.id === policyId)
  assert(policy?.targetDeviceCount === 1, '策略使用数量不正确')
  const effectiveA = await request(`/api/policies/effective/${deviceAId}`)
  const effectiveB = await request(`/api/policies/effective/${deviceBId}`)
  assert(effectiveA.status === 200 && effectiveB.status === 200, `生效策略接口失败：${effectiveA.status}/${effectiveB.status} ${JSON.stringify(effectiveA.body)} ${JSON.stringify(effectiveB.body)} ${serverError}`)
  assert(effectiveA.body.data.policies.some((item) => item.id === policyId), '目标终端未解析到生效策略')
  assert(effectiveB.body.data.policies.length === 0, '范围外终端错误获得策略')

  const eventResponse = await request('/api/agent/policy-events', {
    method: 'POST',
    headers: { Authorization: `Bearer ${agentA.body.data.agentToken}` },
    body: JSON.stringify({ deviceId: deviceAId, events: [
      { policyId, ruleType: 'usb', eventType: 'inserted', action: 'readonly', target: 'E: 测试U盘', detail: { serial: 'ABCD1234' } },
      { policyId, ruleType: 'app', eventType: 'blocked', action: 'blocked', target: 'C:\\Games\\Steam.exe', detail: { processName: 'Steam.exe' } },
      { policyId, ruleType: 'website', eventType: 'applied', action: 'blocklist', target: 'blocked.example.com', detail: { ruleCount: 1 } },
      { policyId, ruleType: 'print', eventType: 'blocked', action: 'blocked', target: 'secret.docx', detail: { printer: 'TestPrinter', totalPages: 2 } },
      { policyId, ruleType: 'file', eventType: 'detected', action: 'audit', target: 'C:\\Users\\Test\\Documents\\secret.docx', detail: { changeType: 'modified', size: 2048 } },
    ] }),
  }, '')
  assert(eventResponse.status === 201 && eventResponse.body.data.accepted === 5, 'Agent 策略事件回传失败')
  const events = await request('/api/policy-events')
  const usbEvent = events.body.data.find((item) => item.policyId === policyId && item.ruleType === 'usb')
  const appEvent = events.body.data.find((item) => item.policyId === policyId && item.ruleType === 'app')
  const websiteEvent = events.body.data.find((item) => item.policyId === policyId && item.ruleType === 'website')
  const printEvent = events.body.data.find((item) => item.policyId === policyId && item.ruleType === 'print')
  const fileEvent = events.body.data.find((item) => item.policyId === policyId && item.ruleType === 'file')
  assert(usbEvent?.action === 'readonly' && usbEvent?.target.includes('测试U盘'), '管理端未收到 U 盘执行事件')
  assert(appEvent?.eventType === 'blocked' && appEvent?.detail?.processName === 'Steam.exe', '管理端未收到应用拦截事件')
  assert(websiteEvent?.eventType === 'applied' && websiteEvent?.target.includes('blocked.example.com'), '管理端未收到网站策略应用事件')
  assert(printEvent?.eventType === 'blocked' && printEvent?.detail?.printer === 'TestPrinter', '管理端未收到打印阻止事件')
  assert(fileEvent?.eventType === 'detected' && fileEvent?.detail?.changeType === 'modified', '管理端未收到文件操作审计事件')

  const updated = await request(`/api/policies/${policyId}`, { method: 'PATCH', body: JSON.stringify({ enabled: false, priority: 20 }) })
  assert(updated.status === 200 && updated.body.data.enabled === false && updated.body.data.priority === 20, '策略更新失败')
  const effectiveDisabled = await request(`/api/policies/effective/${deviceAId}`)
  assert(effectiveDisabled.body.data.policies.length === 0, '停用策略仍然生效')

  const copy = await request(`/api/policies/${policyId}/duplicate`, { method: 'POST', body: '{}' })
  assert(copy.status === 201 && copy.body.data.name.includes('副本') && copy.body.data.enabled === false, '策略复制失败')
  const removed = await request(`/api/policies/${policyId}`, { method: 'DELETE' })
  assert(removed.status === 200, '策略删除失败')
  assert((await request('/api/policies')).body.data.every((item) => item.id !== policyId), '删除后策略仍然存在')

  console.log(JSON.stringify({
    policyCreated: true,
    targetDeviceResolved: true,
    outOfScopeRejected: true,
    unsupportedAllowlistRejected: true,
    emptyBlocklistRejected: true,
    unsupportedWebsiteAllowlistRejected: true,
    emptyWebsiteBlocklistRejected: true,
    invalidPrintModeRejected: true,
    usbPolicyEventReported: true,
    appPolicyEventReported: true,
    websitePolicyEventReported: true,
    printPolicyEventReported: true,
    fileAuditEventReported: true,
    policyUpdated: true,
    disabledPolicyIgnored: true,
    duplicatePolicy: true,
    deletePolicy: true,
    errors: [],
  }, null, 2))
} finally {
  server.kill()
  await new Promise((resolve) => server.once('exit', resolve))
  fs.rmSync(tempDir, { recursive: true, force: true })
}
