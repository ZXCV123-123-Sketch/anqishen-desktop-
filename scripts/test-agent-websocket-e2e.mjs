import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = 'http://127.0.0.1:8787'
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-ws-agent-e2e-'))
const suffix = Date.now().toString().slice(-6)
const departmentName = `实时Agent测试-${suffix}`
const exePath = path.resolve('agent-go/anqishen-agent.exe')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
let departmentId = null
let deviceId = null
let agentProcess = null
const request = async (url, options = {}, expectJson = true) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: expectJson ? await response.json().catch(() => null) : await response.arrayBuffer() }
}
try {
  assert(fs.existsSync(exePath), `Agent 未编译：${exePath}`)
  await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  departmentId = department.body.data.id
  const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
  const agentData = path.join(tempDir, 'agent-data')
  agentProcess = spawn(exePath, ['--server', base, '--enroll', enrollment.body.data.enrollmentToken, '--data-dir', agentData, ], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] })
  let agentOutput = ''
  agentProcess.stdout.on('data', (data) => { agentOutput += data.toString() })
  agentProcess.stderr.on('data', (data) => { agentOutput += data.toString() })

  const identityPath = path.join(agentData, 'identity.json')
  for (let index = 0; index < 50 && !fs.existsSync(identityPath); index += 1) await sleep(150)
  assert(fs.existsSync(identityPath), `Agent 未完成注册：${agentOutput}`)
  const identity = JSON.parse(fs.readFileSync(identityPath, 'utf8'))
  deviceId = identity.deviceId

  let agent = null
  for (let index = 0; index < 50; index += 1) {
    const overview = await request('/api/agent-management')
    agent = overview.body.data.agents.find((item) => item.id === deviceId)
    if (agent?.websocketConnected) break
    await sleep(150)
  }
  assert(agent?.websocketConnected, `Agent 未建立 WebSocket：${agentOutput}`)

  const startedAt = Date.now()
  const command = await request(`/api/devices/${deviceId}/commands`, { method: 'POST', body: JSON.stringify({ type: 'file-list', payload: { path: 'C:\\Users\\Public' } }) })
  assert(command.status === 201 && command.body.meta.pushed === 1, 'WebSocket 指令推送失败')
  let completed = null
  for (let index = 0; index < 40; index += 1) {
    const commands = await request(`/api/devices/${deviceId}/commands`)
    completed = commands.body.data.commands.find((item) => item.id === command.body.data.id)
    if (completed?.status === 'succeeded') break
    await sleep(100)
  }
  assert(completed?.status === 'succeeded', `Agent 未执行实时指令：${JSON.stringify(completed)} / ${agentOutput}`)
  const latency = Date.now() - startedAt

  const oldToken = JSON.parse(fs.readFileSync(identityPath, 'utf8')).agentToken
  const rotate = await request(`/api/agent-management/devices/${deviceId}/rotate-token`, { method: 'POST', body: '{}' })
  assert(rotate.status === 201 && rotate.body.data.type === 'rotate-token', 'Token 轮换指令创建失败')
  let rotateCommand = null
  for (let index = 0; index < 50; index += 1) {
    const commands = await request(`/api/devices/${deviceId}/commands`)
    rotateCommand = commands.body.data.commands.find((item) => item.id === rotate.body.data.id)
    if (rotateCommand?.status === 'succeeded') break
    await sleep(100)
  }
  assert(rotateCommand?.status === 'succeeded', `Token 轮换未完成：${JSON.stringify(rotateCommand)}`)
  const newToken = JSON.parse(fs.readFileSync(identityPath, 'utf8')).agentToken
  assert(oldToken && newToken && oldToken !== newToken, 'Agent 本地 Token 未更新')


  console.log(JSON.stringify({
    agentVersion: agent.agentVersion,
    websocketConnected: true,
    websocketPushedCommand: true,
    commandLatencyMs: latency,
    tokenRotationCompleted: true,
    localTokenUpdated: true,
    errors: [],
  }, null, 2))
} finally {
  if (agentProcess) {
    agentProcess.kill()
    await Promise.race([new Promise((resolve) => agentProcess.once('exit', resolve)), sleep(2000)])
  }
  if (deviceId) await request(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await request(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
  fs.rmSync(tempDir, { recursive: true, force: true })
}
