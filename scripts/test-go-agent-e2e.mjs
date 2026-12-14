import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8796
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anqishen-go-agent-'))
const dbPath = path.join(tempDir, 'test.db')
const agentData = path.join(tempDir, 'agent-data')
const exePath = path.resolve('agent-go/anqishen-agent.exe')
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
const runAgent = async (args) => {
  const child = spawn(exePath, args, { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (data) => { output += data.toString() })
  child.stderr.on('data', (data) => { output += data.toString() })
  const exitCode = await new Promise((resolve) => child.once('exit', resolve))
  return { exitCode, output }
}

try {
  assert(fs.existsSync(exePath), `Go Agent 未编译：${exePath}`)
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

  await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, false)
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: 'Go Agent 测试部门', parentId: 'company' }) })
  const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: department.body.data.id }) })
  const firstRun = await runAgent(['--server', base, '--enroll', enrollment.body.data.enrollmentToken, '--data-dir', agentData, '--once'])
  assert(firstRun.exitCode === 0, `Go Agent 首次运行失败：${firstRun.output}`)
  assert(fs.existsSync(path.join(agentData, 'identity.json')), 'Go Agent 未保存身份文件')

  const tree = await request('/api/organizations/tree')
  const departmentNode = tree.body.data[0].children.find((node) => node.id === department.body.data.id)
  const deviceId = departmentNode?.children?.[0]?.id
  assert(deviceId, 'Go Agent 注册后未出现在组织树')
  const detail = await request(`/api/devices/${deviceId}`)
  assert(detail.status === 200, '设备详情接口失败')
  assert(/Windows/i.test(detail.body.data.os), `操作系统采集异常：${detail.body.data.os}`)
  assert(detail.body.data.processor, 'CPU 型号未采集')
  assert(detail.body.data.agentVersion === '0.1.29-go', `Agent 版本不正确：${detail.body.data.agentVersion}`)
  assert(detail.body.data.capabilities.includes('window-list') && detail.body.data.capabilities.includes('process-list') && detail.body.data.capabilities.includes('service-list') && detail.body.data.capabilities.includes('scheduled-task-list') && detail.body.data.capabilities.includes('startup-list') && detail.body.data.capabilities.includes('account-list') && detail.body.data.capabilities.includes('software-list') && detail.body.data.capabilities.includes('device-list') && detail.body.data.capabilities.includes('share-list') && detail.body.data.capabilities.includes('disk-list') && detail.body.data.capabilities.includes('traffic-list') && detail.body.data.capabilities.includes('communication-list') && detail.body.data.capabilities.includes('screen-capture') && detail.body.data.capabilities.includes('remote-control') && detail.body.data.capabilities.includes('activity') && detail.body.data.capabilities.includes('inventory'), 'Agent 能力清单不完整')

  const command = await request(`/api/devices/${deviceId}/commands`, { method: 'POST', body: JSON.stringify({ type: 'lock' }) })
  assert(command.status === 201, `创建远程指令失败：${command.body?.error?.message}`)
  const secondRun = await runAgent(['--server', base, '--data-dir', agentData, '--once', '--command-simulation'])
  assert(secondRun.exitCode === 0, `Go Agent 指令运行失败：${secondRun.output}`)
  const commands = await request(`/api/devices/${deviceId}/commands`)
  const completed = commands.body.data.commands.find((item) => item.id === command.body.data.id)
  assert(completed?.status === 'succeeded', `Go Agent 指令未成功：${completed?.status}`)

  console.log(JSON.stringify({
    goAgentBuild: true,
    registration: true,
    heartbeat: detail.body.data.online,
    inventory: true,
    os: detail.body.data.os,
    processor: detail.body.data.processor,
    model: detail.body.data.model,
    activity: (await request(`/api/devices/${deviceId}/activity?date=${new Date().toISOString().slice(0, 10)}`)).body.data.activities.length > 0,
    commandSimulation: completed.status,
    identitySaved: true,
  }, null, 2))
} finally {
  if (server) {
    server.kill()
    await new Promise((resolve) => server.once('exit', resolve))
  }
  fs.rmSync(tempDir, { recursive: true, force: true })
}
