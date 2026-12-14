import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let departmentId = null
let originalLicenseRow = null
const enrollmentIds = []
const deviceIds = []
const api = async (url, options = {}, useCookie = cookie) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(useCookie ? { Cookie: useCookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie ? setCookie.split(';')[0] : useCookie }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  originalLicenseRow = db.prepare("SELECT value, updated_at FROM system_settings WHERE id = 'system-license'").get() || null
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  assert(login.status === 200, '管理员登录失败')
  cookie = login.cookie
  const initial = await api('/api/system-license')
  assert(initial.status === 200 && initial.body.data.license, '授权信息读取失败')
  const used = initial.body.data.usage.used
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `授权测试部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id

  const license = {
    licenseKey: `TEST-LICENSE-${suffix}-ENTERPRISE`,
    organization: `授权测试单位-${suffix}`,
    edition: 'enterprise',
    maxDevices: used,
    expiresAt: new Date(Date.now() + 365 * 86400000).toISOString(),
    note: '自动化测试授权',
  }
  const blockedLicense = await api('/api/system-license', { method: 'PATCH', body: JSON.stringify(license) })
  assert(blockedLicense.status === 200 && blockedLicense.body.data.status === 'limit', '席位满额状态没有正确计算')
  const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId, expiresInMinutes: 30 }) })
  enrollmentIds.push(enrollment.body.data.enrollmentId)
  const blockedRegister = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `license-blocked-${suffix}`, ip: '10.70.0.11', os: 'Windows 11', agentVersion: '0.1.29-go' }) }, '')
  assert(blockedRegister.status === 403 && blockedRegister.body?.error?.code === 'LICENSE_LIMIT_REACHED', '席位用完时 Agent 仍可注册')

  const expandedLicense = await api('/api/system-license', { method: 'PATCH', body: JSON.stringify({ ...license, maxDevices: used + 1 }) })
  assert(expandedLicense.status === 200 && expandedLicense.body.data.status !== 'limit', '扩展席位后授权状态没有恢复')
  const registered = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `license-allowed-${suffix}`, ip: '10.70.0.12', os: 'Windows 11', agentVersion: '0.1.29-go' }) }, '')
  assert(registered.status === 201, '席位充足时 Agent 注册失败')
  deviceIds.push(registered.body.data.deviceId)

  const expiredEnrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId, expiresInMinutes: 30 }) })
  enrollmentIds.push(expiredEnrollment.body.data.enrollmentId)
  const expiredLicense = await api('/api/system-license', { method: 'PATCH', body: JSON.stringify({ ...license, maxDevices: used + 10, expiresAt: new Date(Date.now() - 86400000).toISOString() }) })
  assert(expiredLicense.status === 200 && expiredLicense.body.data.status === 'expired', '过期授权状态没有正确计算')
  const expiredRegister = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: expiredEnrollment.body.data.enrollmentToken, hostname: `license-expired-${suffix}`, ip: '10.70.0.13', os: 'Windows 11', agentVersion: '0.1.29-go' }) }, '')
  assert(expiredRegister.status === 403 && expiredRegister.body?.error?.code === 'LICENSE_EXPIRED', '授权过期后 Agent 仍可注册')

  const invalid = await api('/api/system-license', { method: 'PATCH', body: JSON.stringify({ ...license, maxDevices: 0 }) })
  assert(invalid.status === 400, '非法授权席位没有被拒绝')

  console.log(JSON.stringify({ licenseRead: true, usage: true, activeLicense: true, seatLimitStatus: true, seatLimitEnforced: true, expandedSeatRegistration: true, expiredStatus: true, expiredRegistrationBlocked: true, validation: true }, null, 2))
} finally {
  if (originalLicenseRow) db.prepare("INSERT INTO system_settings (id, value, updated_at) VALUES ('system-license', ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").run(originalLicenseRow.value, originalLicenseRow.updated_at)
  else db.prepare("DELETE FROM system_settings WHERE id = 'system-license'").run()
  deviceIds.forEach((id) => db.prepare('DELETE FROM devices WHERE id = ?').run(id))
  enrollmentIds.forEach((id) => db.prepare('DELETE FROM agent_enrollments WHERE id = ?').run(id))
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}