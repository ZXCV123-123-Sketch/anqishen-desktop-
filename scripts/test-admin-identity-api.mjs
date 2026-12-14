import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8796
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-admin-identity-'))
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

const request = async (url, options = {}, cookie = '') => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie?.split(';')[0] || '' }
}
const login = async (username, password) => {
  const result = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
  return { ...result, cookie: result.cookie }
}

const out = {}
try {
  const superLogin = await login('admin', 'admin123')
  const rootCookie = superLogin.cookie

  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '身份测试部门', parentId: 'company' }) }, rootCookie)
  const device = await request('/api/devices', { method: 'POST', body: JSON.stringify({ name: '身份测试用户', departmentId: department.body.data.id, ip: '10.90.1.10' }) }, rootCookie)
  const bound = await request(`/api/devices/${device.body.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ externalIdentityType: 'feishu', externalIdentity: 'ou-test-user' }),
  }, rootCookie)
  const detail = await request(`/api/devices/${device.body.data.id}`, {}, rootCookie)
  out.identityBound = bound.status === 200 && detail.body.data.externalIdentity === 'ou-test-user' && detail.body.data.externalIdentityType === 'feishu'

  const roles = await request('/api/admin/roles', {}, rootCookie)
  out.roles = roles.body.data.roles.map((role) => role.code)

  const created = await request('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({ username: 'operator1', displayName: '运营管理员', role: 'admin', password: 'operator123' }),
  }, rootCookie)
  out.createAdminStatus = created.status
  const operatorId = created.body.data.id

  const operatorLogin = await login('operator1', 'operator123')
  out.operatorLogin = operatorLogin.status
  const operatorCookie = operatorLogin.cookie
  out.operatorAdminApi = (await request('/api/admin/users', {}, operatorCookie)).status
  out.operatorDeviceUpdate = (await request(`/api/devices/${device.body.data.id}`, {
    method: 'PATCH', body: JSON.stringify({ computerName: 'OPERATOR-PC' }),
  }, operatorCookie)).status

  const roleUpdate = await request('/api/admin/roles/admin', {
    method: 'PATCH', body: JSON.stringify({ permissions: ['organization:manage', 'agent:manage', 'audit:view'] }),
  }, rootCookie)
  out.roleUpdateStatus = roleUpdate.status
  out.permissionDenied = (await request(`/api/devices/${device.body.data.id}`, {
    method: 'PATCH', body: JSON.stringify({ computerName: 'SHOULD-FAIL' }),
  }, operatorCookie)).status

  out.resetPasswordStatus = (await request(`/api/admin/users/${operatorId}/reset-password`, {
    method: 'POST', body: JSON.stringify({ password: 'operator456' }),
  }, rootCookie)).status
  out.oldPasswordAfterReset = (await login('operator1', 'operator123')).status
  const relogin = await login('operator1', 'operator456')
  out.newPasswordAfterReset = relogin.status

  out.disableStatus = (await request(`/api/admin/users/${operatorId}`, {
    method: 'PATCH', body: JSON.stringify({ active: false }),
  }, rootCookie)).status
  out.disabledLogin = (await login('operator1', 'operator456')).status

  out.protectCurrentUser = (await request('/api/admin/users/admin-001', { method: 'DELETE' }, rootCookie)).status
  out.deleteAdminStatus = (await request(`/api/admin/users/${operatorId}`, { method: 'DELETE' }, rootCookie)).status

  const unbound = await request(`/api/devices/${device.body.data.id}`, {
    method: 'PATCH', body: JSON.stringify({ externalIdentityType: null, externalIdentity: null }),
  }, rootCookie)
  const detailAfterUnbind = await request(`/api/devices/${device.body.data.id}`, {}, rootCookie)
  out.identityUnbound = unbound.status === 200 && detailAfterUnbind.body.data.externalIdentity === null
  console.log(JSON.stringify(out, null, 2))
} finally {
  child.kill()
  await new Promise((resolve) => child.once('exit', resolve))
  fs.rmSync(tempDir, { recursive: true, force: true })
}