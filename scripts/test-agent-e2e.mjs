import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8793
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anqishen-agent-e2e-'))
const dbPath = path.join(tempDir, 'test.db')
const agentData = path.join(tempDir, 'agent-data')
const server = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, API_PORT: String(port), DB_PATH: dbPath, ADMIN_PASSWORD: 'admin123' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let ready = false
for (let i = 0; i < 50; i += 1) {
  await sleep(150)
  try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
}
if (!ready) throw new Error('test API did not start')
let cookie = ''
const request = async (url, options = {}, auth = true) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(auth && cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, false)
const dept = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: 'Agent端到端部门', parentId: 'company' }) })
const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: dept.body.data.id }) })
let output = ''
const agent = spawn(process.execPath, ['agent/agent.js', '--server', base, '--enroll', enrollment.body.data.enrollmentToken, '--data-dir', agentData, '--once'], { cwd: process.cwd(), env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] })
agent.stdout.on('data', (data) => { output += data.toString() })
agent.stderr.on('data', (data) => { output += data.toString() })
const exitCode = await new Promise((resolve) => agent.once('exit', resolve))
const tree = await request('/api/organizations/tree')
const department = tree.body.data[0].children.find((node) => node.id === dept.body.data.id)
const deviceId = department?.children?.[0]?.id
const detail = deviceId ? await request(`/api/devices/${deviceId}`) : null
const today = new Date().toISOString().slice(0, 10)
const activity = deviceId ? await request(`/api/devices/${deviceId}/activity?date=${today}`) : null
const result = {
  agentExitCode: exitCode,
  agentDevice: department?.children?.[0]?.name,
  treeCount: department?.count,
  detailStatus: detail?.status,
  online: detail?.body?.data?.online,
  os: detail?.body?.data?.os,
  processor: detail?.body?.data?.processor,
  softwareCount: detail?.body?.data?.software?.length,
  activityCount: activity?.body?.data?.activities?.length,
  heartbeatCount: activity?.body?.data?.heartbeats?.length,
  activityApp: activity?.body?.data?.activities?.[0]?.appName,
  identitySaved: fs.existsSync(path.join(agentData, 'identity.json')),
  output: output.trim().split(/\r?\n/).slice(-4),
}
console.log(JSON.stringify(result, null, 2))
server.kill()
await new Promise((resolve) => server.once('exit', resolve))
fs.rmSync(tempDir, { recursive: true, force: true })


