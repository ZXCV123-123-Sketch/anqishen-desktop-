const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let ruleId = null
let departmentId = null
let employeeId = null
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
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `网址A部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const username = `sitea${suffix}`
  const password = 'WebsiteA123!'
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: `网址员工A-${suffix}`, employeeNo: `WA-${suffix}`, departmentId, password }) })
  employeeId = employee.body.data.id

  const created = await api('/api/website-library-rules', { method: 'POST', body: JSON.stringify({ name: `研发文档库-${suffix}`, domains: ['https://docs.example.com/path', 'www.example.com'], category: 'development', action: 'allow', enabled: true, note: 'API测试网址资源', allEmployees: false, departmentIds: [departmentId], employeeIds: [] }) })
  assert(created.status === 201, `创建网址资源失败 ${created.status} ${JSON.stringify(created.body)}`)
  ruleId = created.body.data.id
  assert(created.body.data.audienceLabel === '1 个部门 / 0 名员工', '可见范围没有保存')
  assert(created.body.data.domains.includes('docs.example.com') && created.body.data.domains.includes('www.example.com'), '域名没有正确规范化')

  const employeeLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, '')
  const portalWebsite = await api('/api/portal/website-library', {}, employeeLogin.cookie)
  assert(portalWebsite.status === 404, '员工端网址库接口仍然存在')
  const overview = await api('/api/portal/overview', {}, employeeLogin.cookie)
  assert(!Object.prototype.hasOwnProperty.call(overview.body.data, 'websiteLibrary'), '员工门户仍然返回网址库数据')

  const updated = await api(`/api/website-library-rules/${ruleId}`, { method: 'PATCH', body: JSON.stringify({ name: `禁止网址-${suffix}`, category: 'risk', action: 'block', enabled: false, allEmployees: true }) })
  assert(updated.status === 200 && updated.body.data.action === 'block' && !updated.body.data.enabled, '网址资源更新失败')
  const removed = await api(`/api/website-library-rules/${ruleId}`, { method: 'DELETE' })
  assert(removed.status === 200, '删除网址资源失败')
  ruleId = null
  console.log(JSON.stringify({ created: true, normalized: true, audienceScoped: true, employeePortalRemoved: true, updated: true, deleted: true }, null, 2))
} finally {
  if (ruleId) await api(`/api/website-library-rules/${ruleId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}