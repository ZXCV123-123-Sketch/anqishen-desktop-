import crypto from 'node:crypto'
import { db, getEmployeeUserById } from '../server/database.js'
import { getPortalEarnings } from '../server/earnings.js'

const base = 'http://127.0.0.1:8787'
const employeeId = 'employee-eae83581-e5fc-4c7e-a413-bb6e1dd21d4d'
const deviceId = 'd3006492-2321-469d-aed7-b2c6479f2ae9'
const eventId = 'test-earnings-' + crypto.randomUUID()
const weekendEventId = 'test-earnings-weekend-' + crypto.randomUUID()
let cookie = ''
let originalSalary = 0
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const api = async (url, options = {}) => {
  const response = await fetch(base + url, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  const body = await response.json().catch(() => null)
  return { status: response.status, body }
}

try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(adminLogin.status === 200, '管理员登录失败')
  const employeeBefore = getEmployeeUserById(employeeId)
  originalSalary = Number(employeeBefore?.monthlySalary || 0)
  const updated = await api('/api/admin/employees/' + employeeId, { method: 'PATCH', body: JSON.stringify({ monthlySalary: 10000 }) })
  assert(updated.status === 200 && Number(updated.body?.data?.monthlySalary) === 10000, '管理员更新月薪失败')
  const now = new Date()
  const start = new Date(now.getTime() - 5 * 60 * 1000).toISOString()
  const end = now.toISOString()
  db.prepare(`INSERT INTO activity_events (id, device_id, app_name, process_name, window_title, category, started_at, ended_at, duration_seconds, idle_seconds, active, created_at)
    VALUES (?, ?, '测试应用', 'test.exe', '测试薪资窗口', 'office', ?, ?, 300, 0, 1, ?)`).run(eventId, deviceId, start, end, end)
  const earnings = getPortalEarnings(employeeId, deviceId)
  assert(earnings?.salaryConfigured === true, '薪资未生效')
  assert(Number(earnings?.minuteRate) > 0 && Number(earnings?.hourlyRate) > 0, '分钟/小时工资计算失败')
  assert(Number(earnings?.todayActiveSeconds) >= 300, '今日活跃秒数计算失败')
  assert(Number(earnings?.todayEarned) > 0, '今日已赚金额计算失败')
  assert(Number(earnings?.monthEarned) >= Number(earnings?.todayEarned), '本月累计金额计算失败')
  assert(Number(earnings?.totalEarned) >= Number(earnings?.monthEarned), '累计金额计算失败')
  const weekendStart = '2026-12-05T02:00:00.000Z'
  const weekendEnd = '2026-12-05T02:05:00.000Z'
  db.prepare(`INSERT INTO activity_events (id, device_id, app_name, process_name, window_title, category, started_at, ended_at, duration_seconds, idle_seconds, active, created_at) VALUES (?, ?, '周末测试', 'weekend.exe', '周末测试窗口', 'office', ?, ?, 300, 0, 1, ?)`).run(weekendEventId, deviceId, weekendStart, weekendEnd, weekendEnd)
  const weekendEarnings = getPortalEarnings(employeeId, deviceId, new Date('2026-12-05T02:00:00.000Z'))
  assert(weekendEarnings?.weekend === true && Number(weekendEarnings?.todayActiveSeconds) === 0, '周六日未正确排除')
  console.log(JSON.stringify({ page: 'portal-earnings-api', salaryConfigured: earnings.salaryConfigured, monthlySalary: earnings.monthlySalary, hourlyRate: earnings.hourlyRate, minuteRate: earnings.minuteRate, todayActiveSeconds: earnings.todayActiveSeconds, todayEarned: earnings.todayEarned }, null, 2))
} finally {
  try { db.prepare('DELETE FROM activity_events WHERE id = ?').run(eventId) } catch {}
  try { db.prepare('DELETE FROM activity_events WHERE id = ?').run(weekendEventId) } catch {}
  if (cookie) { try { await api('/api/admin/employees/' + employeeId, { method: 'PATCH', body: JSON.stringify({ monthlySalary: originalSalary }) }) } catch {} }
}
