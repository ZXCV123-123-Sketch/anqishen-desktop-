import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import WebSocket from 'ws'

const port = 8809
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-agent-realtime-'))
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let adminCookie = ''
const request = async (url, options = {}, cookie = adminCookie, expectJson = true) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: expectJson ? await response.json().catch(() => null) : await response.arrayBuffer(), cookie: setCookie?.split(';')[0] || cookie }
}
const server = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, API_PORT: String(port), DB_PATH: path.join(tempDir, 'test.db'), ADMIN_PASSWORD: 'admin123' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverError = ''
server.stderr.on('data', (data) => { serverError += data.toString() })
let socket
try {
  let ready = false
  for (let index = 0; index < 60; index += 1) {
    await sleep(120)
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
  }
  assert(ready, `API 未启动：${serverError}`)
  const login = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  adminCookie = login.cookie
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '实时通道测试部门', parentId: 'company' }) })
  const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: department.body.data.id }) })
  const register = await request('/api/agent/register', {
    method: 'POST',
    body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: 'realtime-agent-test', ip: '10.240.0.10', os: 'Windows 11', agentVersion: '0.1.3-go' }),
  }, '', true)
  const deviceId = register.body.data.deviceId
  const agentToken = register.body.data.agentToken
  assert(register.status === 201 && deviceId && agentToken, 'Agent 注册失败')
  const initialDevice = await request(`/api/devices/${deviceId}`)
  const originalClientVersion = initialDevice.body.data.version
  const versionHeartbeat = await fetch(`${base}/api/agent/heartbeat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentToken}` },
    body: JSON.stringify({ deviceId, agentVersion: '0.2.0-heartbeat' }),
  })
  assert(versionHeartbeat.status === 200, 'Agent 心跳版本更新失败')
  const versionInventory = await fetch(`${base}/api/agent/inventory`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentToken}` },
    body: JSON.stringify({ deviceId, agentVersion: '0.2.0-inventory', processorCores: [] }),
  })
  assert(versionInventory.status === 200, 'Agent 硬件清单版本更新失败')
  const versionedDevice = await request(`/api/devices/${deviceId}`)
  const versionedManagement = await request('/api/agent-management')
  const versionedAgent = versionedManagement.body.data.agents.find((agent) => agent.id === deviceId)
  assert(versionedDevice.body.data.version === originalClientVersion, 'Agent 版本覆盖了客户端版本')
  assert(versionedAgent?.agentVersion === '0.2.0-inventory', 'Agent 版本未按心跳/清单更新')

  const connected = new Promise((resolve, reject) => {
    socket = new WebSocket(`ws://127.0.0.1:${port}/agent-ws?deviceId=${encodeURIComponent(deviceId)}`, { headers: { Authorization: `Bearer ${agentToken}` } })
    socket.once('message', (data) => resolve(JSON.parse(String(data))))
    socket.once('error', reject)
  })
  const connectedEvent = await connected
  assert(connectedEvent.type === 'connected', 'WebSocket 未返回连接确认')

  const eventPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WebSocket 指令事件超时')), 3000)
    socket.on('message', (data) => {
      const event = JSON.parse(String(data))
      if (event.type === 'command') {
        clearTimeout(timer)
        resolve(event)
      }
    })
  })
  const startedAt = Date.now()
  const command = await request(`/api/devices/${deviceId}/commands`, {
    method: 'POST',
    body: JSON.stringify({ type: 'notify', payload: { message: 'WebSocket 实时测试' } }),
  })
  assert(command.status === 201, `指令创建失败：${command.status}`)
  assert(command.body.meta.pushed === 1 && command.body.meta.transport === 'websocket', '指令没有通过 WebSocket 推送')
  const commandTtl = new Date(command.body.data.expiresAt).getTime() - new Date(command.body.data.createdAt).getTime()
  assert(commandTtl <= 2 * 60 * 1000 + 1000, '即时指令 TTL 超过 2 分钟')
  const event = await eventPromise
  const latency = Date.now() - startedAt
  assert(event.commandId === command.body.data.id, 'WebSocket 推送的指令 ID 不一致')
  assert(latency < 1000, `WebSocket 推送延迟过高：${latency}ms`)

  const management = await request('/api/agent-management')
  const managedAgent = management.body.data.agents.find((agent) => agent.id === deviceId)
  assert(managedAgent?.websocketConnected === true, 'Agent 管理页未显示实时通道已连接')
  assert(management.body.data.latestPackage?.version, 'Agent 管理页缺少最新安装包版本')
  const upgrade = await request(`/api/agent-management/devices/${deviceId}/upgrade`, { method: 'POST', body: '{}' })
  assert(upgrade.status === 201 && upgrade.body.data.type === 'agent-upgrade', '升级指令创建失败')
  const upgradeTtl = new Date(upgrade.body.data.expiresAt).getTime() - new Date(upgrade.body.data.createdAt).getTime()
  assert(upgradeTtl >= 23 * 60 * 60 * 1000, '长任务指令 TTL 未延长到 24 小时')

  const rotateResponse = await fetch(`${base}/api/agent/token/rotate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentToken}` },
    body: JSON.stringify({ deviceId }),
  })
  const rotateBody = await rotateResponse.json()
  assert(rotateResponse.status === 200 && rotateBody.data?.agentToken, `Token 轮换失败：${rotateResponse.status} ${JSON.stringify(rotateBody)}`) 
  const oldHeartbeat = await fetch(`${base}/api/agent/heartbeat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentToken}` }, body: JSON.stringify({ deviceId }),
  })
  assert(oldHeartbeat.status === 401, '旧 Token 轮换后仍然有效')
  const newHeartbeat = await fetch(`${base}/api/agent/heartbeat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rotateBody.data.agentToken}` }, body: JSON.stringify({ deviceId }),
  })
  assert(newHeartbeat.status === 200, '新 Token 无法通过心跳认证')

  const socketClosed = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('吊销 Agent 后 WebSocket 未断开')), 3000)
    socket.once('close', (code, reason) => {
      clearTimeout(timer)
      resolve({ code, reason: String(reason) })
    })
  })
  const revoked = await request(`/api/agent-management/devices/${deviceId}/revoke`, { method: 'POST', body: JSON.stringify({ reason: '实时通道吊销测试' }) })
  assert(revoked.status === 200, 'Agent 吊销失败')
  const closed = await socketClosed
  assert(closed.code === 4001, `Agent 吊销后的 WebSocket 关闭码不正确：${closed.code}`)

  console.log(JSON.stringify({
    websocketConnected: true,
    pushedCommand: true,
    transport: 'websocket',
    latencyMs: latency,
    upgradeCommand: true,
    tokenRotation: true,
    oldTokenRejected: true,
    newTokenAccepted: true,
    clientVersionPreserved: true,
    longRunningCommandTtl: true,
    revokedSocketClosed: true,
    errors: [],
  }, null, 2))
} finally {
  socket?.close()
  server.kill()
  await new Promise((resolve) => server.once('exit', resolve))
  fs.rmSync(tempDir, { recursive: true, force: true })
}
