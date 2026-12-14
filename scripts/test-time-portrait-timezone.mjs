import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8818
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-time-portrait-timezone-'))
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
const request = async (url, options = {}, sessionCookie = cookie) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(sessionCookie ? { Cookie: sessionCookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie?.split(';')[0] || sessionCookie }
}

const server = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, API_PORT: String(port), DB_PATH: path.join(tempDir, 'test.db'), ADMIN_PASSWORD: 'admin123' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverError = ''
server.stderr.on('data', (data) => { serverError += data.toString() })

try {
  let ready = false
  for (let index = 0; index < 60; index += 1) {
    await sleep(120)
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
  }
  assert(ready, `API 未启动：${serverError}`)

  const login = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  cookie = login.cookie
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '时区测试部门', parentId: 'company' }) })
  const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: department.body.data.id }) })
  const register = await request('/api/agent/register', {
    method: 'POST',
    body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: 'timezone-agent-test' }),
  }, '')
  const { deviceId, agentToken } = register.body.data
  const recordActivity = (startedAt, endedAt, appName) => request('/api/agent/activity', {
    method: 'POST',
    body: JSON.stringify({ deviceId, appName, startedAt, endedAt, durationSeconds: 60, active: true }),
    headers: { Authorization: `Bearer ${agentToken}` },
  }, '')

  assert((await recordActivity('2026-12-02T16:30:00.000Z', '2026-12-02T16:31:00.000Z', '北京时间凌晨')).status === 201, '记录跨 UTC 日活动失败')
  assert((await recordActivity('2026-12-03T16:00:01.000Z', '2026-12-03T16:01:01.000Z', '北京时间次日凌晨')).status === 201, '记录次日边界活动失败')

  const decemberThird = await request(`/api/devices/${deviceId}/activity?date=2026-12-03`)
  const decemberFourth = await request(`/api/devices/${deviceId}/activity?date=2026-12-04`)
  assert(decemberThird.body.data.activities.length === 1 && decemberThird.body.data.activities[0].appName === '北京时间凌晨', '北京时间 12 月 3 日活动归属错误')
  assert(decemberFourth.body.data.activities.length === 1 && decemberFourth.body.data.activities[0].appName === '北京时间次日凌晨', '北京时间 12 月 4 日活动归属错误')

  console.log(JSON.stringify({
    asiaShanghaiDayBoundary: true,
    decemberThirdMatched: true,
    decemberFourthMatched: true,
    errors: [],
  }, null, 2))
} finally {
  server.kill()
  await new Promise((resolve) => server.once('exit', resolve))
  fs.rmSync(tempDir, { recursive: true, force: true })
}
