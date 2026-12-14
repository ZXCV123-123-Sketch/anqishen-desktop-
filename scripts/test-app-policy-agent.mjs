import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-app-policy-'))
const agentData = path.join(tempDir, 'agent-data')
const targetName = `kjzs-block-test-${suffix}.exe`
const targetPath = path.join(tempDir, targetName)
const agentExe = path.resolve('agent-go/anqishen-agent.exe')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
let departmentId = null
let deviceId = null
let policyId = null
let agentProcess = null
let targetProcess = null
const request = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}

try {
  fs.copyFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'ping.exe'), targetPath)
  await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: `应用拦截测试-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
  agentProcess = spawn(agentExe, ['--server', base, '--enroll', enrollment.body.data.enrollmentToken, '--data-dir', agentData], {
    cwd: process.cwd(),
    env: { ...process.env, AGENT_USB_ENFORCEMENT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let agentOutput = ''
  agentProcess.stdout.on('data', (data) => { agentOutput += data.toString() })
  agentProcess.stderr.on('data', (data) => { agentOutput += data.toString() })
  const identityPath = path.join(agentData, 'identity.json')
  for (let index = 0; index < 80 && !fs.existsSync(identityPath); index += 1) await sleep(120)
  assert(fs.existsSync(identityPath), `Agent 未完成注册：${agentOutput}`)
  deviceId = JSON.parse(fs.readFileSync(identityPath, 'utf8')).deviceId

  const policy = await request('/api/policies', {
    method: 'POST',
    body: JSON.stringify({ name: `应用进程拦截-${suffix}`, priority: 3, enabled: true, scopeDepartmentIds: [departmentId], scopeEmployeeIds: [], rules: { usbMode: 'off', appMode: 'blocklist', appList: targetName, websiteMode: 'off', websiteList: '', printMode: 'allow', fileAudit: false } }),
  })
  assert(policy.status === 201, `应用管控策略创建失败：${JSON.stringify(policy.body)}`)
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
  assert(stored?.policies?.some((item) => item.id === policyId), `Agent 未同步应用策略：${agentOutput}`)

  targetProcess = spawn(targetPath, ['-t', '127.0.0.1'], { stdio: 'ignore' })
  const targetStarted = await Promise.race([
    new Promise((resolve) => targetProcess.once('spawn', () => resolve(true))),
    sleep(2000).then(() => false),
  ])
  assert(targetStarted, '测试进程启动失败')
  const wasKilled = await Promise.race([
    new Promise((resolve) => targetProcess.once('exit', () => resolve(true))),
    sleep(15000).then(() => false),
  ])
  assert(wasKilled, '命中黑名单的进程没有被 Agent 结束')
  targetProcess = null

  let blockedEvent = null
  for (let index = 0; index < 50; index += 1) {
    const events = await request('/api/policy-events')
    blockedEvent = events.body.data.find((item) => item.ruleType === 'app' && item.eventType === 'blocked' && item.detail?.processName === targetName)
    if (blockedEvent) break
    await sleep(120)
  }
  assert(blockedEvent, '真实进程拦截后没有回传事件')
  console.log(JSON.stringify({ realProcessBlocked: true, blockedEventReported: true, processName: targetName, errors: [] }, null, 2))
} finally {
  if (targetProcess) targetProcess.kill()
  if (agentProcess) { agentProcess.kill(); await sleep(500) }
  if (policyId) await request(`/api/policies/${policyId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await request(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await request(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
  fs.rmSync(tempDir, { recursive: true, force: true })
}
