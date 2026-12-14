import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = 'http://127.0.0.1:8787'
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-ws-multi-'))
const suffix = Date.now().toString().slice(-6)
const departmentName = `多设备实时测试-${suffix}`
const exePath = path.resolve('agent-go/anqishen-agent.exe')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
let departmentId = null
const deviceIds = []
const processes = []
const request = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
try {
  await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  departmentId = department.body.data.id
  for (let index = 1; index <= 3; index += 1) {
    const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
    const dataDir = path.join(tempDir, `agent-${index}`)
    const child = spawn(exePath, ['--server', base, '--enroll', enrollment.body.data.enrollmentToken, '--data-dir', dataDir, '--command-simulation'], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] })
    processes.push(child)
    for (let wait = 0; wait < 50 && !fs.existsSync(path.join(dataDir, 'identity.json')); wait += 1) await sleep(120)
    assert(fs.existsSync(path.join(dataDir, 'identity.json')), `Agent ${index} 注册失败`)
    deviceIds.push(JSON.parse(fs.readFileSync(path.join(dataDir, 'identity.json'), 'utf8')).deviceId)
  }

  let connectedAgents = []
  for (let index = 0; index < 60; index += 1) {
    const overview = await request('/api/agent-management')
    connectedAgents = overview.body.data.agents.filter((agent) => deviceIds.includes(agent.id) && agent.websocketConnected)
    if (connectedAgents.length === 3) break
    await sleep(150)
  }
  assert(connectedAgents.length === 3, `WebSocket 并发连接数不正确：${connectedAgents.length}`)

  const commands = await Promise.all(deviceIds.map((deviceId) => request(`/api/devices/${deviceId}/commands`, {
    method: 'POST',
    body: JSON.stringify({ type: 'file-list', payload: { path: 'C:\\Users\\Public' } }),
  })))
  assert(commands.every((item) => item.status === 201 && item.body.meta.pushed === 1), '部分多设备指令未通过 WebSocket 推送')

  let completedCount = 0
  for (let index = 0; index < 60; index += 1) {
    completedCount = 0
    for (let commandIndex = 0; commandIndex < 3; commandIndex += 1) {
      const history = await request(`/api/devices/${deviceIds[commandIndex]}/commands`)
      const command = history.body.data.commands.find((item) => item.id === commands[commandIndex].body.data.id)
      if (command?.status === 'succeeded') completedCount += 1
    }
    if (completedCount === 3) break
    await sleep(120)
  }
  assert(completedCount === 3, `多设备指令完成数不正确：${completedCount}`)

  console.log(JSON.stringify({
    connectedAgents: connectedAgents.length,
    concurrentCommands: 3,
    pushedViaWebSocket: true,
    completedCommands: completedCount,
    errors: [],
  }, null, 2))
} finally {
  processes.forEach((child) => child.kill())
  await sleep(500)
  for (const deviceId of deviceIds) await request(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await request(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
  fs.rmSync(tempDir, { recursive: true, force: true })
}
