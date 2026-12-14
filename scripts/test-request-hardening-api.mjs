const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let adminCookie = ''
let employeeCookie = ''
let departmentId = null
let employeeId = null
let notificationId = null
const api = async (url, options = {}, cookie = adminCookie) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie ? setCookie.split(';')[0] : cookie }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  assert(login.status === 200, '管理员登录失败')
  adminCookie = login.cookie

  const invalidJson = await fetch(`${base}/api/notifications`, { method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' }, body: '{bad json' })
  const invalidJsonBody = await invalidJson.json().catch(() => null)
  assert(invalidJson.status === 400 && invalidJsonBody?.error?.code === 'INVALID_JSON', '非法 JSON 没有返回 400 INVALID_JSON')

  const protectedEndpoints = ['/api/todo-tasks', '/api/questionnaires', '/api/notifications', '/api/information-collections', '/api/website-library-rules', '/api/internal-connections', '/api/approval-workflow-templates', '/api/watermark-templates']
  for (const endpoint of protectedEndpoints) {
    const response = await api(endpoint, { method: 'POST', body: 'null' })
    assert(response.status === 400, `${endpoint} 对 null body 返回了 ${response.status}`)
    assert(response.body?.error?.code === 'VALIDATION_ERROR', `${endpoint} 没有返回 VALIDATION_ERROR`)
  }

  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `安全测试部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const username = `hardening${suffix}`
  const password = 'Hardening123!'
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: `安全测试员工-${suffix}`, employeeNo: `HS-${suffix}`, departmentId, password }) })
  employeeId = employee.body.data.id

  const created = await api('/api/notifications', { method: 'POST', body: JSON.stringify({ title: 'a\u0000b\u200b\r\nc', content: '第一行\u200b\r\n第二行', priority: 'normal', employeeIds: [employeeId] }) })
  assert(created.status === 201, '创建字符过滤测试通知失败')
  notificationId = created.body.data.id
  const adminList = await api('/api/notifications')
  const notification = adminList.body.data.find((item) => item.id === notificationId)
  assert(notification?.title === 'abc', `通知标题控制字符未过滤: ${JSON.stringify(notification?.title)}`)
  assert(notification?.content === '第一行\n第二行', `通知正文换行处理不正确: ${JSON.stringify(notification?.content)}`)

  const employeeLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, '')
  employeeCookie = employeeLogin.cookie
  const employeeDelete = await api(`/api/portal/notifications/${notificationId}`, { method: 'DELETE' }, employeeCookie)
  assert(employeeDelete.status === 200, '员工删除通知失败')
  const afterDelete = await api('/api/notifications')
  const afterDeleteNotification = afterDelete.body.data.find((item) => item.id === notificationId)
  assert(afterDeleteNotification?.deletedCount === 1, '管理端没有统计员工已删除人数')
  notificationId = null
  console.log(JSON.stringify({ invalidJson: true, nullBodyHandled: true, sanitizedTitle: true, sanitizedMultilineContent: true, employeeDeletedCount: true }, null, 2))
} finally {
  if (notificationId) await api(`/api/notifications/${notificationId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}