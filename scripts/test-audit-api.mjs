import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8797
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-audit-api-'))
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, API_PORT: String(port), DB_PATH: path.join(tempDir, 'test.db'), ADMIN_PASSWORD: 'admin123' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let ready = false
for (let index = 0; index < 50; index += 1) {
  await sleep(120)
  try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
}
if (!ready) throw new Error('API not ready')
let cookie = ''
const req = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const out = {}
try {
  const login = await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  out.superPermissions = login.body.data.user.permissions
  const department = await req('/api/departments', { method: 'POST', body: JSON.stringify({ name: '审计测试部门', parentId: 'company' }) })
  await req('/api/devices', { method: 'POST', body: JSON.stringify({ name: '审计测试用户', departmentId: department.body.data.id, ip: '10.92.1.10' }) })

  const all = await req('/api/audit/logs?limit=20')
  out.auditStatus = all.status
  out.hasItems = all.body.data.items.length > 0
  out.stats = all.body.data.stats
  const filtered = await req('/api/audit/logs?type=operation&q=CREATE_DEPARTMENT&limit=20')
  out.filteredCreateDepartment = filtered.body.data.items.some((item) => item.action === 'CREATE_DEPARTMENT' && item.detail?.name === '审计测试部门')
  out.filteredStats = filtered.body.data.stats
  if (filtered.body.data.stats.total !== filtered.body.data.items.length) throw new Error('审计统计未跟随筛选条件')
  if (filtered.body.data.stats.loginTotal !== 0 || filtered.body.data.stats.operationTotal !== filtered.body.data.items.length) throw new Error('审计类型统计未跟随筛选条件')

  const created = await req('/api/admin/users', {
    method: 'POST', body: JSON.stringify({ username: 'auditadmin', displayName: '审计管理员', role: 'admin', password: 'auditadmin123' }),
  })
  const adminId = created.body.data.id
  const operatorLogin = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'auditadmin', password: 'auditadmin123' }),
  })
  const operatorCookie = operatorLogin.headers.getSetCookie?.()[0]?.split(';')[0]
  const operatorData = await operatorLogin.json()
  out.adminPermissions = operatorData.data.user.permissions
  out.adminAuditStatus = (await fetch(`${base}/api/audit/logs`, { headers: { Cookie: operatorCookie } })).status

  await req('/api/admin/roles/admin', {
    method: 'PATCH', body: JSON.stringify({ permissions: ['organization:manage', 'client:manage', 'agent:manage'] }),
  })
  out.adminAuditDenied = (await fetch(`${base}/api/audit/logs`, { headers: { Cookie: operatorCookie } })).status
  await req(`/api/admin/users/${adminId}`, { method: 'DELETE' })
  console.log(JSON.stringify(out, null, 2))
} finally {
  child.kill()
  await new Promise((resolve) => child.once('exit', resolve))
  fs.rmSync(tempDir, { recursive: true, force: true })
}
