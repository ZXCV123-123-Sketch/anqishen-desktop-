import fs from 'node:fs'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `待办API部门-${suffix}`
const employeeName = `待办API员工-${suffix}`
const username = `todoapi${suffix}`
const password = 'TodoApi123!'
let adminCookie = ''
let employeeCookie = ''
let departmentId = null
let employeeId = null
const taskIds = []

const api = async (url, options = {}, cookie = adminCookie) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie ? setCookie.split(';')[0] : cookie }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  assert(adminLogin.status === 200, '管理员登录失败')
  adminCookie = adminLogin.cookie
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `TD-${suffix}`, departmentId, password }) })
  employeeId = employee.body.data.id
  const created = await api('/api/todo-tasks', { method: 'POST', body: JSON.stringify({ title: `待办附件测试-${suffix}`, description: '请上传处理文档', priority: 'important', dueAt: new Date(Date.now() + 86400000).toISOString(), employeeIds: [employeeId] }) })
  assert(created.status === 201, `创建待办失败 ${created.status} ${JSON.stringify(created.body)}`)
  taskIds.push(created.body.data.id)
  const taskId = created.body.data.id

  const employeeLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, '')
  employeeCookie = employeeLogin.cookie
  const portal = await api('/api/portal/todo-tasks', {}, employeeCookie)
  assert(portal.body.data.items.find((item) => item.id === taskId)?.recipient?.status === 'pending', '员工端未收到待办')

  const attachments = [
    { name: '处理说明.md', mimeType: 'text/markdown', contentBase64: Buffer.from('# 已处理\n附件测试内容').toString('base64') },
    { name: '检查结果.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', contentBase64: Buffer.from('spreadsheet-test').toString('base64') },
  ]
  const completed = await api(`/api/portal/todo-tasks/${taskId}/complete`, { method: 'POST', body: JSON.stringify({ note: '已完成后台配置检查', attachments }) }, employeeCookie)
  assert(completed.status === 200, `员工完成任务失败 ${completed.status} ${JSON.stringify(completed.body)}`)
  assert(completed.body.data.recipient.attachments.length === 2, '任务附件未保存到员工端')
  const repeated = await api(`/api/portal/todo-tasks/${taskId}/complete`, { method: 'POST', body: JSON.stringify({ note: '重复提交' }) }, employeeCookie)
  assert(repeated.status === 409, '重复完成没有被拦截')

  const admin = await api('/api/todo-tasks')
  const task = admin.body.data.items.find((item) => item.id === taskId)
  assert(task?.completedCount === 1, '管理端未看到完成状态')
  assert(task.recipients[0].completionNote === '已完成后台配置检查', '处理说明未保存')
  const markdown = task.recipients[0].attachments.find((file) => file.name === '处理说明.md')
  assert(markdown, '管理端未看到 Markdown 附件')
  const adminDownload = await fetch(`${base}/api/todo-tasks/${taskId}/attachments/${markdown.id}/download`, { headers: { Cookie: adminCookie } })
  assert(adminDownload.status === 200 && (await adminDownload.text()).includes('附件测试内容'), '管理端附件下载失败')

  const employeeDelete = await api(`/api/portal/todo-tasks/${taskId}`, { method: 'DELETE' }, employeeCookie)
  assert(employeeDelete.status === 200, '员工删除自己的待办失败')
  const portalAfterEmployeeDelete = await api('/api/portal/todo-tasks', {}, employeeCookie)
  assert(!portalAfterEmployeeDelete.body.data.items.some((item) => item.id === taskId), '员工删除后自己的列表仍有任务')
  const adminAfterEmployeeDelete = await api('/api/todo-tasks')
  const adminTaskAfterEmployeeDelete = adminAfterEmployeeDelete.body.data.items.find((item) => item.id === taskId)
  assert(Boolean(adminTaskAfterEmployeeDelete?.recipients[0]?.deletedAt), '员工删除后管理端没有保留删除状态')

  const second = await api('/api/todo-tasks', { method: 'POST', body: JSON.stringify({ title: `管理端同步删除测试-${suffix}`, description: '验证管理端删除会同步移除员工端待办', priority: 'normal', employeeIds: [employeeId] }) })
  taskIds.push(second.body.data.id)
  const adminDelete = await api(`/api/todo-tasks/${second.body.data.id}`, { method: 'DELETE' })
  assert(adminDelete.status === 200, '管理端删除待办失败')
  const employeeAfterAdminDelete = await api('/api/portal/todo-tasks', {}, employeeCookie)
  assert(!employeeAfterAdminDelete.body.data.items.some((item) => item.id === second.body.data.id), '管理端删除后员工端仍然能看到待办')

  console.log(JSON.stringify({ created: true, employeeReceived: true, completed: true, attachmentsSaved: true, attachmentDownload: true, employeeDeleteScoped: true, adminDeleteCascades: true, repeatBlocked: true }, null, 2))
} finally {
  const paths = []
  for (const taskId of taskIds) {
    paths.push(...db.prepare(`SELECT a.stored_path FROM todo_task_attachments a JOIN todo_task_recipients r ON r.id = a.recipient_id WHERE r.task_id = ?`).all(taskId).map((row) => row.stored_path))
    db.prepare('DELETE FROM todo_tasks WHERE id = ?').run(taskId)
  }
  paths.forEach((filePath) => { try { fs.unlinkSync(filePath) } catch {} })
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}