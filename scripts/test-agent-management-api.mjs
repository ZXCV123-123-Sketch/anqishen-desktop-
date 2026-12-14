import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8801
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-agent-management-'))
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
let server = null

const request = async (url, options = {}, auth = true) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(auth && cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}

try {
  server = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, API_PORT: String(port), DB_PATH: path.join(tempDir, 'test.db'), ADMIN_PASSWORD: 'admin123' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverError = ''
  server.stderr.on('data', (data) => { serverError += data.toString() })
  let ready = false
  for (let index = 0; index < 50; index += 1) {
    await sleep(120)
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
  }
  assert(ready, `测试 API 未启动：${serverError}`)

  await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, false)
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: 'Agent 管理测试部门', parentId: 'company' }) })
  const departmentId = department.body.data.id

  const revokedEnrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId, expiresInMinutes: 10 }) })
  const revokedToken = revokedEnrollment.body.data.enrollmentToken
  const pendingOverview = await request('/api/agent-management')
  assert(pendingOverview.body.data.enrollments.some((item) => item.id === revokedEnrollment.body.data.enrollmentId && item.status === 'pending'), '新令牌未出现在待使用列表')
  const revokeToken = await request(`/api/agent-management/enrollments/${revokedEnrollment.body.data.enrollmentId}/revoke`, { method: 'POST', body: JSON.stringify({ reason: '测试令牌吊销' }) })
  assert(revokeToken.status === 200 && revokeToken.body.data.status === 'revoked', '接入令牌吊销失败')
  const revokedRegister = await request('/api/agent/register', {
    method: 'POST',
    body: JSON.stringify({ enrollmentToken: revokedToken, deviceKey: 'revoked-device-key', hostname: 'REVOKED-PC', ip: '10.88.0.1', mac: 'aa-bb-cc-dd-ee-01', os: 'Windows 11', agentVersion: 'test' }),
  }, false)
  assert(revokedRegister.status === 401, '已吊销令牌仍可注册 Agent')

  const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId, expiresInMinutes: 10 }) })
  const registration = await request('/api/agent/register', {
    method: 'POST',
    body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, deviceKey: 'managed-device-key', hostname: 'MANAGED-PC', ip: '10.88.0.2', mac: 'aa-bb-cc-dd-ee-02', os: 'Windows 11 Pro', agentVersion: '0.1.0-go' }),
  }, false)
  assert(registration.status === 201, `Agent 注册失败：${registration.body?.error?.message}`)
  const deviceId = registration.body.data.deviceId
  const agentToken = registration.body.data.agentToken
  const heartbeat = await request('/api/agent/heartbeat', {
    method: 'POST',
    body: JSON.stringify({ deviceId, hostname: 'MANAGED-PC', ip: '10.88.0.2', os: 'Windows 11 Pro', agentVersion: '0.1.0-go' }),
    headers: { Authorization: `Bearer ${agentToken}` },
  }, false)
  assert(heartbeat.status === 200, '已接入 Agent 心跳失败')

  const employee = await request('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: 'agentmanage1', displayName: '接入测试员工', employeeNo: 'AG-001', departmentId, password: 'Employee123' }) })
  assert(employee.status === 201, '测试员工创建失败')
  const employeeLogin = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'agentmanage1', password: 'Employee123' }) }, false)
  cookie = employeeLogin.body ? cookie : ''
  const currentDevice = await request('/api/portal/current-device', { method: 'POST', body: JSON.stringify({ deviceId }) })
  assert(currentDevice.status === 200, '员工当前电脑关联失败')

  cookie = ''
  await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, false)
  const onlineOverview = await request('/api/agent-management')
  const onlineAgent = onlineOverview.body.data.agents.find((item) => item.id === deviceId)
  assert(onlineAgent?.state === 'online', 'Agent 管理列表未显示在线状态')
  assert(onlineAgent?.employeeName === '接入测试员工', 'Agent 管理列表未显示当前登录员工')

  const notifyCommand = await request(`/api/devices/${deviceId}/commands`, {
    method: 'POST',
    body: JSON.stringify({ type: 'notify', payload: { title: '测试提醒', message: '这是一条测试提醒消息' } }),
  })
  assert(notifyCommand.status === 201 && notifyCommand.body.data.payload.message === '这是一条测试提醒消息', '提醒指令创建失败')
  const claimed = await request('/api/agent/commands/next', {
    method: 'POST',
    body: JSON.stringify({ deviceId }),
    headers: { Authorization: `Bearer ${agentToken}` },
  }, false)
  assert(claimed.status === 200 && claimed.body.data.command?.type === 'notify', 'Agent 未领取提醒指令')
  const result = await request(`/api/agent/commands/${notifyCommand.body.data.id}/result`, {
    method: 'POST',
    body: JSON.stringify({ deviceId, status: 'success', result: { notified: true, test: true } }),
    headers: { Authorization: `Bearer ${agentToken}` },
  }, false)
  assert(result.status === 200 && result.body.data.status === 'succeeded', '提醒指令结果回传失败')
  const commandOverview = await request('/api/agent-management')
  const recordedCommand = commandOverview.body.data.commands.find((item) => item.id === notifyCommand.body.data.id)
  assert(recordedCommand?.status === 'succeeded' && recordedCommand.deviceName === 'MANAGED-PC', '指令记录未正确显示提醒指令')
  const revokeAgent = await request(`/api/agent-management/devices/${deviceId}/revoke`, { method: 'POST', body: JSON.stringify({ reason: '测试 Agent 吊销' }) })
  assert(revokeAgent.status === 200 && revokeAgent.body.data.state === 'revoked', 'Agent 吊销失败')
  const blockedHeartbeat = await request('/api/agent/heartbeat', {
    method: 'POST',
    body: JSON.stringify({ deviceId, hostname: 'MANAGED-PC' }),
    headers: { Authorization: `Bearer ${agentToken}` },
  }, false)
  assert(blockedHeartbeat.status === 401, '已吊销 Agent 仍可心跳')
  const revokedOverview = await request('/api/agent-management')
  const revokedAgent = revokedOverview.body.data.agents.find((item) => item.id === deviceId)
  assert(revokedAgent?.state === 'revoked' && !revokedAgent.employeeName, '已吊销 Agent 状态或员工关系未清理')

  console.log(JSON.stringify({
    enrollmentPendingListed: true,
    enrollmentRevoked: true,
    revokedEnrollmentBlocked: true,
    agentRegistered: true,
    employeeCurrentDeviceListed: true,
    notifyCommandRecorded: true,
    agentRevoked: true,
    revokedAgentHeartbeatBlocked: true,
    revokedAgentState: revokedAgent.state,
    errors: [],
  }, null, 2))
} finally {
  if (server) {
    server.kill()
    await new Promise((resolve) => server.once('exit', resolve))
  }
  fs.rmSync(tempDir, { recursive: true, force: true })
}