import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8791
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anqishen-api-test-'))
const dbPath = path.join(tempDir, 'test.db')
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, API_PORT: String(port), DB_PATH: dbPath, ADMIN_PASSWORD: 'admin123' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let stderr = ''
child.stderr.on('data', (data) => { stderr += data.toString() })
child.stdout.on('data', () => {})

const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let ready = false
for (let i = 0; i < 40; i += 1) {
  await sleep(150)
  try {
    const response = await fetch(`${base}/api/health`)
    if (response.ok) { ready = true; break }
  } catch {}
}
if (!ready) throw new Error(`API did not start: ${stderr}`)

const result = {}
let cookie = ''
const request = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  let body = null
  try { body = await response.json() } catch {}
  return { status: response.status, body }
}

result.unauthorizedTree = (await request('/api/organizations/tree')).status
result.badLogin = (await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'wrong', remember: true }) })).status
const login = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123', remember: true }) })
result.login = login.status
result.loginUser = login.body?.data?.user?.username
result.me = (await request('/api/auth/me')).body?.data?.user?.role
const tree = await request('/api/organizations/tree')
result.tree = tree.status
result.root = tree.body?.data?.[0]?.name
const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '测试部门', parentId: 'company' }) })
result.createDepartment = department.status
const departmentId = department.body?.data?.id
const device = await request('/api/devices', { method: 'POST', body: JSON.stringify({ name: '测试终端', departmentId, ip: '10.0.0.88', kind: 'employee', online: true, os: 'Windows 11' }) })
result.createDevice = device.status
const deviceId = device.body?.data?.id
result.detail = (await request(`/api/devices/${deviceId}`)).body?.data?.name
const update = await request(`/api/devices/${deviceId}`, { method: 'PATCH', body: JSON.stringify({ online: false, ip: '10.0.0.89' }) })
result.update = update.status
result.updatedOnline = update.body?.data?.online
result.departmentClients = (await request(`/api/departments/${departmentId}/clients`)).body?.data?.clientCount
result.logout = (await request('/api/auth/logout', { method: 'POST' })).status
result.afterLogout = (await request('/api/auth/me')).status

console.log(JSON.stringify(result, null, 2))
child.kill()
await new Promise((resolve) => child.once('exit', resolve))
fs.rmSync(tempDir, { recursive: true, force: true })

