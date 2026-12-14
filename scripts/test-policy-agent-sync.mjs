import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = 'http://127.0.0.1:8787'
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-policy-agent-'))
const suffix = Date.now().toString().slice(-6)
const exePath = path.resolve('agent-go/anqishen-agent.exe')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
let departmentId = null
let deviceId = null
let policyId = null
let agentProcess = null
const request = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
try {
  await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: `策略同步测试-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
  const agentData = path.join(tempDir, 'agent-data')
  const hostsPath = path.join(tempDir, 'hosts')
  const fileAuditDir = path.join(tempDir, 'audit-files')
  fs.writeFileSync(hostsPath, '127.0.0.1 localhost\r\n', 'utf8')
  fs.mkdirSync(fileAuditDir, { recursive: true })
  fs.writeFileSync(path.join(fileAuditDir, 'baseline.txt'), 'baseline', 'utf8')
  agentProcess = spawn(exePath, ['--server', base, '--enroll', enrollment.body.data.enrollmentToken, '--data-dir', agentData], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      AGENT_USB_ENFORCEMENT: '0',
      AGENT_USB_TEST_DRIVES_JSON: JSON.stringify([{ letter: 'E:', label: '策略测试U盘', serial: 'ABCD1234' }]),
      AGENT_APP_ENFORCEMENT: '0',
      AGENT_APP_TEST_PROCESSES_JSON: JSON.stringify([{ pid: 98765, name: 'Steam.exe', exe: 'C:\\Games\\Steam\\Steam.exe' }]),
      AGENT_HOSTS_FILE: hostsPath,
      AGENT_SKIP_DNS_FLUSH: '1',
      AGENT_PRINT_ENFORCEMENT: '0',
      AGENT_PRINT_TEST_JOBS_JSON: JSON.stringify([{ jobId: 7001, document: 'print-policy-test.docx', owner: 'tester', printer: 'TestPrinter', status: 'Printing', totalPages: 2 }]),
      AGENT_FILE_AUDIT_DIRS: fileAuditDir,
      AGENT_FILE_AUDIT_INTERVAL_MS: '200',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let agentOutput = ''
  agentProcess.stdout.on('data', (data) => { agentOutput += data.toString() })
  agentProcess.stderr.on('data', (data) => { agentOutput += data.toString() })
  const identityPath = path.join(agentData, 'identity.json')
  for (let index = 0; index < 60 && !fs.existsSync(identityPath); index += 1) await sleep(120)
  assert(fs.existsSync(identityPath), '策略 Agent 未完成注册')
  deviceId = JSON.parse(fs.readFileSync(identityPath, 'utf8')).deviceId

  for (let index = 0; index < 60; index += 1) {
    const overview = await request('/api/agent-management')
    const agent = overview.body.data.agents.find((item) => item.id === deviceId)
    if (agent?.websocketConnected) break
    await sleep(120)
  }

  const policy = await request('/api/policies', {
    method: 'POST',
    body: JSON.stringify({
      name: `Agent策略同步-${suffix}`,
      description: '真实 Agent 策略同步',
      priority: 5,
      enabled: true,
      scopeDepartmentIds: [departmentId],
      scopeEmployeeIds: [],
      rules: { usbMode: 'readonly', appMode: 'blocklist', appList: 'Steam.exe', websiteMode: 'blocklist', websiteList: 'blocked.example.com', printMode: 'blocked', fileAudit: true },
    }),
  })
  assert(policy.status === 201 && policy.body.meta?.sync?.targetCount === 1, `策略创建或目标终端解析失败：${JSON.stringify(policy.body)}`)
  policyId = policy.body.data.id

  const policyFile = path.join(agentData, 'policies', 'effective-policies.json')
  let stored = null
  for (let index = 0; index < 80; index += 1) {
    if (fs.existsSync(policyFile)) {
      try { stored = JSON.parse(fs.readFileSync(policyFile, 'utf8')) } catch {}
      if (stored?.policies?.some((item) => item.id === policyId)) break
    }
    await sleep(120)
  }
  assert(stored?.policies?.some((item) => item.id === policyId), `Agent 本地未写入生效策略：${agentOutput}`)
  const localPolicy = stored.policies.find((item) => item.id === policyId)
  assert(localPolicy.rules?.usbMode === 'readonly' && localPolicy.rules?.fileAudit === true, 'Agent 本地策略规则不完整')

  let syncCommand = null
  for (let index = 0; index < 60; index += 1) {
    const commands = await request(`/api/devices/${deviceId}/commands`)
    syncCommand = commands.body.data.commands.find((item) => item.type === 'policy-sync' && item.status === 'succeeded')
    if (syncCommand) break
    await sleep(120)
  }
  assert(syncCommand && syncCommand.result?.policyCount >= 1, '策略同步指令未成功回传')
  assert(syncCommand.result?.usbMode === 'readonly' && syncCommand.result?.usbEnforcement === false, '策略同步未返回 U 盘执行状态')
  assert(syncCommand.result?.appMode === 'blocklist' && syncCommand.result?.appRuleCount === 1 && syncCommand.result?.appEnforcement === false, '策略同步未返回应用管控执行状态')
  assert(syncCommand.result?.websiteMode === 'blocklist' && syncCommand.result?.websiteRuleCount === 1 && syncCommand.result?.websiteEnforcement === true, '策略同步未返回网站管控执行状态')
  assert(syncCommand.result?.printMode === 'blocked' && syncCommand.result?.printEnforcement === false, '策略同步未返回打印管控执行状态')
  const hostsContent = fs.readFileSync(hostsPath, 'utf8')
  assert(hostsContent.includes('127.0.0.1 localhost') && hostsContent.includes('0.0.0.0 blocked.example.com') && hostsContent.includes('0.0.0.0 www.blocked.example.com'), '网站黑名单未正确写入 hosts')

  let usbAppliedEvent = null
  for (let index = 0; index < 60; index += 1) {
    const events = await request('/api/policy-events')
    usbAppliedEvent = events.body.data.find((item) => item.ruleType === 'usb' && item.eventType === 'applied' && item.action === 'readonly')
    if (usbAppliedEvent) break
    await sleep(120)
  }
  assert(usbAppliedEvent, 'Agent 未回传 U 盘策略应用事件')
  let appBlockedEvent = null
  for (let index = 0; index < 60; index += 1) {
    const events = await request('/api/policy-events')
    appBlockedEvent = events.body.data.find((item) => item.ruleType === 'app' && item.eventType === 'blocked' && item.detail?.processName === 'Steam.exe')
    if (appBlockedEvent) break
    await sleep(120)
  }
  assert(appBlockedEvent, 'Agent 未回传应用黑名单拦截事件')
  let websiteAppliedEvent = null
  for (let index = 0; index < 60; index += 1) {
    const events = await request('/api/policy-events')
    websiteAppliedEvent = events.body.data.find((item) => item.ruleType === 'website' && item.eventType === 'applied' && item.action === 'blocklist')
    if (websiteAppliedEvent) break
    await sleep(120)
  }
  assert(websiteAppliedEvent, 'Agent 未回传网站策略应用事件')
  let printBlockedEvent = null
  for (let index = 0; index < 60; index += 1) {
    const events = await request('/api/policy-events')
    printBlockedEvent = events.body.data.find((item) => item.ruleType === 'print' && item.eventType === 'blocked' && item.target === 'print-policy-test.docx')
    if (printBlockedEvent) break
    await sleep(120)
  }
  assert(printBlockedEvent, 'Agent 未回传打印阻止事件')

  await sleep(600)
  fs.writeFileSync(path.join(fileAuditDir, 'audit-created.txt'), 'created-by-file-audit-test', 'utf8')
  let fileAuditEvent = null
  for (let index = 0; index < 60; index += 1) {
    const events = await request('/api/policy-events')
    fileAuditEvent = events.body.data.find((item) => item.ruleType === 'file' && item.eventType === 'detected' && item.detail?.changeType === 'created' && item.target.endsWith('audit-created.txt'))
    if (fileAuditEvent) break
    await sleep(120)
  }
  assert(fileAuditEvent, 'Agent 未回传文件新增审计事件')
  const policyList = await request('/api/policies')
  const syncedPolicy = policyList.body.data.find((item) => item.id === policyId)
  assert(syncedPolicy?.syncSummary?.succeeded >= 1, '策略列表未汇总成功执行状态')

  console.log(JSON.stringify({
    agentConnected: true,
    policyCreated: true,
    policySyncCommandSucceeded: true,
    localPolicyStored: true,
    localPolicyCount: stored.policies.length,
    policyRulesVerified: true,
    usbPolicyApplied: true,
    usbEventReported: true,
    appPolicyApplied: true,
    appProcessBlocked: true,
    websitePolicyApplied: true,
    websiteHostsUpdated: true,
    websiteEventReported: true,
    printPolicyApplied: true,
    printJobBlocked: true,
    fileAuditDetected: true,
    policySyncSummaryUpdated: true,
    errors: [],
  }, null, 2))
} finally {
  if (agentProcess) { agentProcess.kill(); await sleep(500) }
  if (policyId) await request(`/api/policies/${policyId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await request(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await request(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
  fs.rmSync(tempDir, { recursive: true, force: true })
}
