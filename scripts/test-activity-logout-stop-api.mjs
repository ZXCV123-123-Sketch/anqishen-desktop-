const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let departmentId = null
let deviceId = null
let agentToken = ''
let employeeId = null
const api = async (url, options = {}, auth = true) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(auth && cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (auth && setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const now = new Date()
const startedAt = new Date(now.getTime() - 60_000).toISOString()
const endedAt = now.toISOString()

try {
  await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `退出停止采集-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const enrollment = await api('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId }) })
  const agent = await api('/api/agent/register', { method: 'POST', body: JSON.stringify({ enrollmentToken: enrollment.body.data.enrollmentToken, hostname: `activity-stop-agent-${suffix}`, os: 'Windows 11', agentVersion: '0.1.12-go' }) }, false)
  deviceId = agent.body.data.deviceId
  agentToken = agent.body.data.agentToken
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: `activitystop${suffix}`, displayName: `退出采集员工-${suffix}`, employeeNo: `AS-${suffix}`, departmentId, password: 'ActivityStop123' }) })
  employeeId = employee.body.data.id
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: `activitystop${suffix}`, password: 'ActivityStop123' }) })
  const employeeCookie = login.headers.getSetCookie?.()[0]?.split(';')[0]
  await fetch(`${base}/api/portal/current-device`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
  const activityPayload = { deviceId, appName: '退出前程序', processName: 'before.exe', windowTitle: '退出前记录', startedAt, endedAt, durationSeconds: 60, active: true }
  const first = await api('/api/agent/activity', { method: 'POST', headers: { Authorization: `Bearer ${agentToken}` }, body: JSON.stringify(activityPayload) }, false)
  assert(first.status === 201 && first.body.data.accepted === true, '员工在线时活动没有被接收')
  const offline = await fetch(`${base}/api/presence/offline`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: employeeCookie }, body: JSON.stringify({ deviceId }) })
  assert(offline.ok && (await offline.json()).data.active === false, '员工退出后在线状态没有失效')
  const second = await api('/api/agent/activity', { method: 'POST', headers: { Authorization: `Bearer ${agentToken}` }, body: JSON.stringify({ ...activityPayload, appName: '退出后程序', processName: 'after.exe', windowTitle: '退出后记录', startedAt: new Date(Date.now() - 30_000).toISOString(), endedAt: new Date().toISOString() }) }, false)
  assert(second.status === 202 && second.body.data.accepted === false && second.body.data.reason === 'EMPLOYEE_LOGGED_OUT', '员工退出后活动仍被记录')
  await api(`/api/devices/${deviceId}`, { method: 'PATCH', body: JSON.stringify({ online: true }) })
  const blockedCommand = await api(`/api/devices/${deviceId}/commands`, { method: 'POST', body: JSON.stringify({ type: 'window-list' }) })
  assert(blockedCommand.status === 409 && blockedCommand.body?.error?.code === 'EMPLOYEE_LOGGED_OUT', '员工退出后终端采集指令仍可下发')
  const blockedHistory = await api(`/api/devices/${deviceId}/commands`)
  assert(blockedHistory.status === 409 && blockedHistory.body?.error?.code === 'EMPLOYEE_LOGGED_OUT', '员工退出后仍可读取终端指令结果')
  const activity = await api(`/api/devices/${deviceId}/activity?date=${new Date().toLocaleDateString('sv-SE')}`)
  assert(activity.body.data.presence?.active === false, '时间画像接口没有返回退出状态')
  assert(activity.body.data.activities.some((item) => item.appName === '退出前程序'), '退出前历史记录不应丢失')
  assert(!activity.body.data.activities.some((item) => item.appName === '退出后程序'), '退出后活动不应写入时间画像')
  console.log(JSON.stringify({ onlineActivityAccepted: true, presenceDeactivated: true, logoutActivityRejected: true, historicalDataPreserved: true, terminalCommandBlocked: true }, null, 2))
} finally {
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}

