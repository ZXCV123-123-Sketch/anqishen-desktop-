import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8794
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anqishen-command-test-'))
const dbPath = path.join(tempDir, 'test.db')
const agentData = path.join(tempDir, 'agent-data')
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
let server = null

const request = async (url, options = {}, auth = true) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(auth && cookie ? { Cookie: cookie } : {}),
      ...(options.headers || {}),
    },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}

try {
  server = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, API_PORT: String(port), DB_PATH: dbPath, ADMIN_PASSWORD: 'admin123' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverError = ''
  server.stderr.on('data', (data) => { serverError += data.toString() })
  let ready = false
  for (let index = 0; index < 50; index += 1) {
    await sleep(150)
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
  }
  assert(ready, `测试 API 未启动：${serverError}`)

  const login = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, false)
  assert(login.status === 200, '超级管理员登录失败')
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '指令测试部门', parentId: 'company' }) })
  assert(department.status === 201, '创建测试部门失败')
  const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: department.body.data.id, expiresInMinutes: 30 }) })
  assert(enrollment.status === 201, '生成 Agent 接入令牌失败')
  const registration = await request('/api/agent/register', {
    method: 'POST',
    body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, deviceKey: 'command-test-key', hostname: 'COMMAND-TEST-PC', ip: '10.20.0.8', mac: 'aa-bb-cc-dd-ee-01', os: 'Windows 11 Test', agentVersion: '0.2.0' }),
  }, false)
  assert(registration.status === 201, '测试 Agent 注册失败')
  const { deviceId, agentToken } = registration.body.data
  const agentHeaders = { Authorization: `Bearer ${agentToken}` }
  const heartbeat = await request('/api/agent/heartbeat', {
    method: 'POST',
    headers: agentHeaders,
    body: JSON.stringify({ deviceId, hostname: 'COMMAND-TEST-PC', ip: '10.20.0.8', os: 'Windows 11 Test', agentVersion: '0.2.0' }),
  }, false)
  assert(heartbeat.status === 200, '测试 Agent 心跳失败')

  const invalidType = await request(`/api/devices/${deviceId}/commands`, { method: 'POST', body: JSON.stringify({ type: 'invalid' }) })
  assert(invalidType.status === 400, '非法指令类型未被拒绝')
  const lockCommand = await request(`/api/devices/${deviceId}/commands`, { method: 'POST', body: JSON.stringify({ type: 'lock' }) })
  assert(lockCommand.status === 201 && lockCommand.body.data.status === 'pending', '锁定指令未进入等待队列')

  fs.mkdirSync(agentData, { recursive: true })
  fs.writeFileSync(path.join(agentData, 'identity.json'), JSON.stringify({ deviceId, agentToken, deviceKey: 'command-test-key', serverUrl: base }, null, 2))
  const agent = spawn(process.execPath, ['agent/agent.js', '--server', base, '--once', '--command-simulation', '--data-dir', agentData], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let agentOutput = ''
  agent.stdout.on('data', (data) => { agentOutput += data.toString() })
  agent.stderr.on('data', (data) => { agentOutput += data.toString() })
  const agentExit = await new Promise((resolve) => agent.once('exit', resolve))
  assert(agentExit === 0, `模拟 Agent 执行失败：${agentOutput}`)
  const lockHistory = await request(`/api/devices/${deviceId}/commands`)
  const completedLock = lockHistory.body.data.commands.find((command) => command.id === lockCommand.body.data.id)
  assert(completedLock?.status === 'succeeded', '模拟 Agent 未回传锁定指令成功状态')

  const restartCommand = await request(`/api/devices/${deviceId}/commands`, { method: 'POST', body: JSON.stringify({ type: 'restart' }) })
  assert(restartCommand.status === 201, '重启指令创建失败')
  const claim = await request('/api/agent/commands/next', { method: 'POST', headers: agentHeaders, body: JSON.stringify({ deviceId }) }, false)
  assert(claim.body.data.command?.id === restartCommand.body.data.id && claim.body.data.command.status === 'delivered', 'Agent 未正确领取指令')
  const duplicateClaim = await request('/api/agent/commands/next', { method: 'POST', headers: agentHeaders, body: JSON.stringify({ deviceId }) }, false)
  assert(duplicateClaim.body.data.command === null, '同一条指令被重复领取')
  const report = await request(`/api/agent/commands/${restartCommand.body.data.id}/result`, {
    method: 'POST',
    headers: agentHeaders,
    body: JSON.stringify({ deviceId, status: 'failed', errorMessage: '测试失败回传' }),
  }, false)
  assert(report.status === 200 && report.body.data.status === 'failed', 'Agent 失败结果回传失败')

  const unconnectedDevice = await request('/api/devices', { method: 'POST', body: JSON.stringify({ name: '未接入 Agent 的设备', departmentId: department.body.data.id, ip: '10.20.0.9', os: 'Windows 11' }) })
  const unconnectedCommand = await request(`/api/devices/${unconnectedDevice.body.data.id}/commands`, { method: 'POST', body: JSON.stringify({ type: 'shutdown' }) })
  assert(unconnectedCommand.status === 409 && unconnectedCommand.body.error.code === 'AGENT_NOT_CONNECTED', '未接入 Agent 的设备未被拒绝')

  console.log(JSON.stringify({
    agentRegistration: true,
    commandCreated: true,
    agentClaimed: true,
    noDuplicateDelivery: true,
    successReported: true,
    failureReported: true,
    invalidTypeRejected: true,
    unconnectedDeviceRejected: true,
    simulatedCommand: completedLock.type,
    simulatedStatus: completedLock.status,
  }, null, 2))
} finally {
  if (server) {
    server.kill()
    await new Promise((resolve) => server.once('exit', resolve))
  }
  fs.rmSync(tempDir, { recursive: true, force: true })
}