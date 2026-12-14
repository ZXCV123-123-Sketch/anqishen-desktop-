import crypto from 'node:crypto'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let departmentId = null
let deviceId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const heartbeatCount = () => db.prepare('SELECT COUNT(*) AS c FROM agent_heartbeats WHERE device_id = ?').get(deviceId).c
const sendHeartbeat = (agentToken) => fetch(`${base}/api/agent/heartbeat`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentToken}` },
  body: JSON.stringify({ deviceId, hostname: 'heartbeat-gate-test', ip: '10.9.9.9', active: true, idleSeconds: 0 }),
})
const setPresence = (active) => {
  const user = db.prepare("SELECT id FROM users LIMIT 1").get()
  assert(user, '缺少用户记录')
  const lastSeen = active ? new Date().toISOString() : new Date(Date.now() - 10 * 60 * 1000).toISOString()
  const expires = active ? new Date(Date.now() + 60 * 1000).toISOString() : new Date(Date.now() - 60 * 1000).toISOString()
  const loggedOutAt = active ? null : new Date().toISOString()
  db.prepare(`INSERT INTO device_presence (device_id, user_id, last_seen_at, expires_at, logged_out_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(device_id) DO UPDATE SET user_id = excluded.user_id, last_seen_at = excluded.last_seen_at, expires_at = excluded.expires_at, logged_out_at = excluded.logged_out_at`)
    .run(deviceId, user.id, lastSeen, expires, loggedOutAt)
}
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `心跳门禁测试-${suffix}`, parentId: 'company' }) })
  assert(department.status === 201, '测试部门创建失败')
  departmentId = department.body.data.id
  const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId, expiresInMinutes: 30 }) })
  assert(enrollment.status === 201, '接入令牌创建失败')
  const register = await fetch(`${base}/api/agent/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: 'heartbeat-gate-test', os: 'Windows 11', agentVersion: 'test' }) })
  assert(register.status === 201, `Agent 注册失败：${register.status}`)
  const registered = await register.json()
  deviceId = registered.data.deviceId
  const agentToken = registered.data.agentToken
  assert(deviceId && agentToken, 'Agent 注册没有返回设备或令牌')

  setPresence(false)
  const before = heartbeatCount()
  const loggedOutHeartbeat = await sendHeartbeat(agentToken)
  assert(loggedOutHeartbeat.status === 200, '退出状态心跳请求失败')
  const afterLoggedOut = heartbeatCount()
  assert(afterLoggedOut === before, `员工退出期间仍然写入了时间画像心跳：${before} -> ${afterLoggedOut}`)

  setPresence(true)
  const beforeActive = heartbeatCount()
  const activeHeartbeat = await sendHeartbeat(agentToken)
  assert(activeHeartbeat.status === 200, '在线状态心跳请求失败')
  const afterActive = heartbeatCount()
  assert(afterActive === beforeActive + 1, `员工在线时没有写入时间画像心跳：${beforeActive} -> ${afterActive}`)

  console.log(JSON.stringify({ loggedOutHeartbeatSkipped: true, activeHeartbeatRecorded: true }, null, 2))
} finally {
  if (deviceId) {
    try { db.prepare('DELETE FROM device_presence WHERE device_id = ?').run(deviceId) } catch {}
    try { db.prepare('DELETE FROM agent_heartbeats WHERE device_id = ?').run(deviceId) } catch {}
    try { db.prepare('DELETE FROM devices WHERE id = ?').run(deviceId) } catch {}
  }
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}