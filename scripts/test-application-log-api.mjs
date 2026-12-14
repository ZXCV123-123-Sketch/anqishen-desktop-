import crypto from 'node:crypto'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let departmentId = null
let employeeId = null
const requestIds = []
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const insertRequest = ({ title, status, category = 'device', createdOffset = 0 }) => {
  const id = crypto.randomUUID()
  requestIds.push(id)
  const createdAt = new Date(Date.now() + createdOffset).toISOString()
  db.prepare(`INSERT INTO approval_requests (id, tenant_id, workflow_template_id, workflow_name, category, requester_user_id, requester_name, department_id, department_name, title, reason, status, current_step_index, created_at, updated_at, completed_at)
    VALUES (?, 'company', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`).run(id, `申请日志测试流程-${suffix}`, category, employeeId, `申请日志员工-${suffix}`, departmentId, `申请日志部门-${suffix}`, title, `${title} 的测试事由`, status, createdAt, createdAt, status === 'pending' ? null : createdAt)
  db.prepare(`INSERT INTO approval_request_steps (id, request_id, step_index, name, approver_type, approver_id, approver_name, status, decided_by, decided_by_name, decision_note, decided_at, created_at) VALUES (?, ?, 0, '管理员审批', 'specified_admin', ?, '系统管理员', ?, ?, ?, ?, ?, ?)`).run(crypto.randomUUID(), id, null, status === 'pending' ? 'pending' : status, status === 'pending' ? null : null, status === 'pending' ? null : '系统管理员', status === 'approved' ? '同意申请' : status === 'rejected' ? '不同意' : '', status === 'pending' ? null : createdAt, createdAt)
  return id
}
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `申请日志部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: `applog${suffix}`, displayName: `申请日志员工-${suffix}`, employeeNo: `AL-${suffix}`, departmentId, password: 'AppLog123!' }) })
  employeeId = employee.body.data.id
  insertRequest({ title: `申请日志关键字-${suffix}-待审批`, status: 'pending', category: 'device' })
  insertRequest({ title: `申请日志关键字-${suffix}-已通过`, status: 'approved', category: 'software' })
  insertRequest({ title: `申请日志关键字-${suffix}-已驳回`, status: 'rejected', category: 'network' })
  insertRequest({ title: `申请日志关键字-${suffix}-已取消`, status: 'cancelled', category: 'other' })

  const all = await api(`/api/application-logs?q=${encodeURIComponent(`申请日志关键字-${suffix}`)}`)
  assert(all.status === 200 && all.body.data.total === 4, '申请日志总数或关键词筛选不正确')
  assert(all.body.data.stats.pending >= 1 && all.body.data.stats.approved >= 1 && all.body.data.stats.rejected >= 1 && all.body.data.stats.cancelled >= 1, '申请状态统计不正确')
  assert(all.body.data.departments.some((item) => item.id === departmentId) && all.body.data.employees.some((item) => item.id === employeeId), '部门或员工筛选项缺失')
  const approved = await api(`/api/application-logs?q=${encodeURIComponent(`申请日志关键字-${suffix}`)}&status=approved`)
  assert(approved.body.data.total === 1 && approved.body.data.items[0].status === 'approved', '按状态筛选失败')
  const software = await api(`/api/application-logs?q=${encodeURIComponent(`申请日志关键字-${suffix}`)}&category=software`)
  assert(software.body.data.total === 1 && software.body.data.items[0].category === 'software', '按分类筛选失败')
  const byDepartment = await api(`/api/application-logs?q=${encodeURIComponent(`申请日志关键字-${suffix}`)}&departmentId=${encodeURIComponent(departmentId)}&employeeUserId=${encodeURIComponent(employeeId)}`)
  assert(byDepartment.body.data.total === 4, '按部门或员工筛选失败')
  const today = new Date().toISOString().slice(0, 10)
  const byDate = await api(`/api/application-logs?q=${encodeURIComponent(`申请日志关键字-${suffix}`)}&from=${today}&to=${today}`)
  assert(byDate.body.data.total === 4, '按日期筛选失败')
  assert(byDate.body.data.items.every((item) => item.steps.length > 0), '申请日志没有返回审批节点')

  console.log(JSON.stringify({ logsRead: true, keywordFilter: true, statusFilter: true, categoryFilter: true, departmentEmployeeFilter: true, dateFilter: true, stats: true, timeline: true }, null, 2))
} finally {
  requestIds.forEach((id) => db.prepare('DELETE FROM approval_requests WHERE id = ?').run(id))
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}