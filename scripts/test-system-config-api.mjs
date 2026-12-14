import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let originalConfig = null
let originalTenantName = ''
let originalSystemConfigRow = null
let employeeId = null
let deviceId = null
let departmentId = null
let employeeCookie = ''
const insertedOperationIds = []
const insertedAuditIds = []
const insertedActivityIds = []
const insertedHeartbeatIds = []
const api = async (url, options = {}, useCookie = cookie) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(useCookie ? { Cookie: useCookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie ? setCookie.split(';')[0] : useCookie }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  assert(login.status === 200, '管理员登录失败')
  cookie = login.cookie
  originalTenantName = db.prepare("SELECT name FROM tenants WHERE id = 'company'").get()?.name || ''
  originalSystemConfigRow = db.prepare("SELECT value, updated_at FROM system_settings WHERE id = 'system-config'").get() || null
  const current = await api('/api/system-config')
  assert(current.status === 200, '系统配置读取失败')
  originalConfig = current.body.data.config
  const publicBefore = await api('/api/public/system-config', {}, '')
  assert(publicBefore.status === 200 && publicBefore.body.data.companyName, '公开系统配置读取失败')

  const companyName = `系统配置测试公司-${suffix}`
  const systemName = `KJZS-${suffix}`
  const payload = {
    companyName,
    systemName,
    loginSubtitle: `测试副标题-${suffix}`,
    loginNotice: `测试登录公告-${suffix}`,
    supportEmail: `support${suffix}@example.com`,
    supportPhone: `400-${suffix}`,
    presenceTimeoutSeconds: 120,
    operationLogRetentionDays: 3650,
    loginAuditRetentionDays: 3650,
    activityRetentionDays: 3650,
  }
  const updated = await api('/api/system-config', { method: 'PATCH', body: JSON.stringify(payload) })
  assert(updated.status === 200, '系统配置保存失败')
  assert(updated.body.data.config.companyName === companyName, '公司名称没有保存')
  assert(updated.body.data.config.presenceTimeoutSeconds === 120, '在线超时时间没有保存')
  const publicAfter = await api('/api/public/system-config', {}, '')
  assert(publicAfter.body.data.systemName === systemName && publicAfter.body.data.loginNotice === payload.loginNotice, '公开登录配置没有同步')
  const tree = await api('/api/organizations/tree')
  assert(tree.body.data[0]?.name === companyName, '公司名称没有同步到组织架构根节点')

  const invalidEmail = await api('/api/system-config', { method: 'PATCH', body: JSON.stringify({ ...payload, supportEmail: 'invalid-email' }) })
  assert(invalidEmail.status === 400, '系统配置没有校验邮箱格式')
  const invalidTimeout = await api('/api/system-config', { method: 'PATCH', body: JSON.stringify({ ...payload, presenceTimeoutSeconds: 5 }) })
  assert(invalidTimeout.status === 400, '系统配置没有校验在线超时范围')

  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `系统配置测试部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: `syscfg${suffix}`, displayName: `系统配置员工-${suffix}`, employeeNo: `SC-${suffix}`, departmentId: department.body.data.id, password: 'SystemConfig123!' }) })
  employeeId = employee.body.data.id
  const device = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: `系统配置设备-${suffix}`, departmentId: department.body.data.id, ip: '10.88.7.20', os: 'Windows 11', online: true }) })
  deviceId = device.body.data.id
  const employeeLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: `syscfg${suffix}`, password: 'SystemConfig123!' }) }, '')
  employeeCookie = employeeLogin.cookie
  const heartbeat = await api('/api/presence/heartbeat', { method: 'POST', body: JSON.stringify({ deviceId }) }, employeeCookie)
  assert(heartbeat.status === 200, '员工心跳写入失败')
  const presenceRow = db.prepare('SELECT last_seen_at, expires_at FROM device_presence WHERE device_id = ?').get(deviceId)
  const timeoutSeconds = Math.round((new Date(presenceRow.expires_at).getTime() - new Date(presenceRow.last_seen_at).getTime()) / 1000)
  assert(timeoutSeconds === 120, '在线超时配置没有影响设备在线有效期')

  const oldTimestamp = new Date(Date.now() - 4000 * 86400000).toISOString()
  const recentTimestamp = new Date().toISOString()
  for (const [createdAt, label] of [[oldTimestamp, 'old'], [recentTimestamp, 'recent']]) {
    const operationId = `syscfg-op-${label}-${suffix}`
    insertedOperationIds.push(operationId)
    db.prepare('INSERT INTO operation_logs (id, user_id, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(operationId, null, `SYSTEM_CONFIG_TEST_${label.toUpperCase()}`, 'system', 'test', '{}', createdAt)
    const auditId = `syscfg-audit-${label}-${suffix}`
    insertedAuditIds.push(auditId)
    db.prepare('INSERT INTO login_audits (id, username, success, reason, ip, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(auditId, `syscfg${suffix}`, 1, `TEST_${label.toUpperCase()}`, '127.0.0.1', 'test', createdAt)
    const activityId = `syscfg-activity-${label}-${suffix}`
    insertedActivityIds.push(activityId)
    db.prepare('INSERT INTO activity_events (id, device_id, app_name, process_name, window_title, category, started_at, ended_at, duration_seconds, idle_seconds, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(activityId, deviceId, `Test App ${label}`, 'test.exe', 'Test Window', 'other', createdAt, createdAt, 60, 0, 1, createdAt)
    const heartbeatId = `syscfg-heartbeat-${label}-${suffix}`
    insertedHeartbeatIds.push(heartbeatId)
    db.prepare('INSERT INTO agent_heartbeats (id, device_id, ip, idle_seconds, active, received_at) VALUES (?, ?, ?, ?, ?, ?)').run(heartbeatId, deviceId, '127.0.0.1', 0, 1, createdAt)
  }
  const cleanup = await api('/api/system-config/cleanup', { method: 'POST', body: JSON.stringify({ scope: 'all' }) })
  assert(cleanup.status === 200, '数据清理接口失败')
  assert(!db.prepare('SELECT id FROM operation_logs WHERE id = ?').get(insertedOperationIds[0]), '过期操作日志没有清理')
  assert(db.prepare('SELECT id FROM operation_logs WHERE id = ?').get(insertedOperationIds[1]), '最近操作日志被错误清理')
  assert(!db.prepare('SELECT id FROM login_audits WHERE id = ?').get(insertedAuditIds[0]), '过期登录审计没有清理')
  assert(db.prepare('SELECT id FROM login_audits WHERE id = ?').get(insertedAuditIds[1]), '最近登录审计被错误清理')
  assert(!db.prepare('SELECT id FROM activity_events WHERE id = ?').get(insertedActivityIds[0]), '过期活动记录没有清理')
  assert(db.prepare('SELECT id FROM activity_events WHERE id = ?').get(insertedActivityIds[1]), '最近活动记录被错误清理')
  assert(!db.prepare('SELECT id FROM agent_heartbeats WHERE id = ?').get(insertedHeartbeatIds[0]), '过期心跳记录没有清理')
  assert(db.prepare('SELECT id FROM agent_heartbeats WHERE id = ?').get(insertedHeartbeatIds[1]), '最近心跳记录被错误清理')

  console.log(JSON.stringify({ configRead: true, configSaved: true, publicBrandSynced: true, organizationRootSynced: true, validation: true, presenceTimeoutApplied: true, operationCleanup: true, loginAuditCleanup: true, activityCleanup: true, heartbeatCleanup: true }, null, 2))
} finally {
  if (originalTenantName) db.prepare("UPDATE tenants SET name = ? WHERE id = 'company'").run(originalTenantName)
  if (originalSystemConfigRow) {
    db.prepare("INSERT INTO system_settings (id, value, updated_at) VALUES ('system-config', ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").run(originalSystemConfigRow.value, originalSystemConfigRow.updated_at)
  } else {
    db.prepare("DELETE FROM system_settings WHERE id = 'system-config'").run()
  }
  insertedOperationIds.forEach((id) => db.prepare('DELETE FROM operation_logs WHERE id = ?').run(id))
  insertedAuditIds.forEach((id) => db.prepare('DELETE FROM login_audits WHERE id = ?').run(id))
  insertedActivityIds.forEach((id) => db.prepare('DELETE FROM activity_events WHERE id = ?').run(id))
  insertedHeartbeatIds.forEach((id) => db.prepare('DELETE FROM agent_heartbeats WHERE id = ?').run(id))
  if (deviceId) db.prepare('DELETE FROM device_presence WHERE device_id = ?').run(deviceId)
  if (deviceId) db.prepare('DELETE FROM devices WHERE id = ?').run(deviceId)
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
