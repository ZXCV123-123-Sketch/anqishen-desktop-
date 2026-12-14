import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8792
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anqishen-agent-test-'))
const dbPath = path.join(tempDir, 'test.db')
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, API_PORT: String(port), DB_PATH: dbPath, ADMIN_PASSWORD: 'admin123' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let stderr = ''
child.stderr.on('data', (data) => { stderr += data.toString() })
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let ready = false
for (let i = 0; i < 40; i += 1) {
  await sleep(150)
  try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
}
if (!ready) throw new Error(`API did not start: ${stderr}`)
let cookie = ''
const request = async (url, options = {}, auth = true) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(auth && cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  const body = await response.json().catch(() => null)
  return { status: response.status, body }
}
const result = {}
const login = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123', remember: true }) }, false)
result.login = login.status
const dept = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: 'Agent测试部门', parentId: 'company' }) })
const departmentId = dept.body.data.id
const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId, expiresInMinutes: 30 }) })
result.enrollment = enrollment.status
const register = await request('/api/agent/register', {
  method: 'POST',
  body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, deviceKey: 'test-device-key', hostname: 'TEST-AGENT-PC', ip: '10.0.0.20', mac: 'aa-bb-cc-dd-ee-ff', os: 'Windows 11 Test', agentVersion: '0.1.0' }),
}, false)
result.register = register.status
const { deviceId, agentToken } = register.body.data
const agentHeaders = { Authorization: `Bearer ${agentToken}` }
const heartbeat = await request('/api/agent/heartbeat', { method: 'POST', headers: agentHeaders, body: JSON.stringify({ deviceId, hostname: 'TEST-AGENT-PC', ip: '10.0.0.20', os: 'Windows 11 Test', agentVersion: '0.1.0' }) }, false)
result.heartbeat = heartbeat.status
const inventory = await request('/api/agent/inventory', {
  method: 'POST', headers: agentHeaders,
  body: JSON.stringify({ deviceId, hostname: 'TEST-AGENT-PC', os: 'Windows 11 Test', processor: 'Test CPU', processorCores: ['Test CPU', 'Test CPU'], memory: '16 GB', storage: '512 GB', software: [{ name: 'Test App', version: '1.0.0', publisher: 'Test Inc.' }] }),
}, false)
result.inventory = inventory.status
const detail = await request(`/api/devices/${deviceId}`)
result.detail = detail.status
result.online = detail.body.data.online
result.software = detail.body.data.software?.map((item) => item.name)
const tree = await request('/api/organizations/tree')
const deptNode = tree.body.data[0].children.find((node) => node.id === departmentId)
result.treeCount = deptNode?.count
result.deviceInTree = deptNode?.children?.some((node) => node.id === deviceId)
const replay = await request('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, deviceKey: 'other', hostname: 'REPLAY' }) }, false)
result.replay = replay.status
console.log(JSON.stringify(result, null, 2))
child.kill()
await new Promise((resolve) => child.once('exit', resolve))
fs.rmSync(tempDir, { recursive: true, force: true })
