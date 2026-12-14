const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let resourceId = null
const departmentIds = []
const employeeIds = []
const api = async (url, options = {}, sessionCookie = cookie) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(sessionCookie ? { Cookie: sessionCookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie ? setCookie.split(';')[0] : sessionCookie }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  assert(login.status === 200, '管理员登录失败')
  cookie = login.cookie
  const depA = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `互联A部门-${suffix}`, parentId: 'company' }) })
  const depB = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `互联B部门-${suffix}`, parentId: 'company' }) })
  departmentIds.push(depA.body.data.id, depB.body.data.id)
  const usernameA = `innera${suffix}`
  const usernameB = `innerb${suffix}`
  const empA = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameA, displayName: `互联员工A-${suffix}`, employeeNo: `IA-${suffix}`, departmentId: depA.body.data.id, password: 'InternalA123!' }) })
  const empB = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameB, displayName: `互联员工B-${suffix}`, employeeNo: `IB-${suffix}`, departmentId: depB.body.data.id, password: 'InternalB123!' }) })
  employeeIds.push(empA.body.data.id, empB.body.data.id)

  const invalid = await api('/api/internal-connections', { method: 'POST', body: JSON.stringify({ name: '错误地址', resourceType: 'web', address: 'ftp://invalid.example.com', allEmployees: true }) })
  assert(invalid.status === 400, '网页资源错误协议未被拒绝')

  const created = await api('/api/internal-connections', { method: 'POST', body: JSON.stringify({ name: `OA系统-${suffix}`, resourceType: 'web', address: 'https://oa.example.com/path', enabled: true, note: 'API测试内部资源', allEmployees: false, departmentIds: [depA.body.data.id], employeeIds: [] }) })
  assert(created.status === 201, `创建内部资源失败 ${created.status} ${JSON.stringify(created.body)}`)
  resourceId = created.body.data.id
  assert(created.body.data.resourceType === 'web' && created.body.data.audienceLabel === '1 个部门 / 0 名员工', '内部资源字段没有正确保存')

  const loginA = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: usernameA, password: 'InternalA123!' }) }, '')
  const loginB = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: usernameB, password: 'InternalB123!' }) }, '')
  const portalA = await api('/api/portal/internal-connections', {}, loginA.cookie)
  const portalB = await api('/api/portal/internal-connections', {}, loginB.cookie)
  assert(portalA.body.data.items.some((item) => item.id === resourceId), '目标部门员工看不到内部资源')
  assert(!portalB.body.data.items.some((item) => item.id === resourceId), '其他部门员工错误看到内部资源')
  const overviewA = await api('/api/portal/overview', {}, loginA.cookie)
  assert(overviewA.body.data.internalConnections.some((item) => item.id === resourceId), '员工门户概览未返回内部资源')

  const updated = await api(`/api/internal-connections/${resourceId}`, { method: 'PATCH', body: JSON.stringify({ name: `文件服务器-${suffix}`, resourceType: 'share', address: '\\\\fileserver\\share', enabled: false, allEmployees: true }) })
  assert(updated.status === 200 && updated.body.data.resourceType === 'share' && !updated.body.data.enabled, '内部资源更新失败')

  const removed = await api(`/api/internal-connections/${resourceId}`, { method: 'DELETE' })
  assert(removed.status === 200, '删除内部资源失败')
  resourceId = null
  console.log(JSON.stringify({ created: true, validation: true, audienceScoped: true, employeeVisibility: true, portalOverview: true, updated: true, deleted: true }, null, 2))
} finally {
  if (resourceId) await api(`/api/internal-connections/${resourceId}`, { method: 'DELETE' }).catch(() => {})
  for (const id of employeeIds) await api(`/api/admin/employees/${id}`, { method: 'DELETE' }).catch(() => {})
  for (const id of departmentIds) await api(`/api/departments/${id}`, { method: 'DELETE' }).catch(() => {})
}