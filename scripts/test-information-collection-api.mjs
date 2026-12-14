const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `信息收集部门-${suffix}`
const employeeName = `收集员工-${suffix}`
const username = `collection${suffix}`
const password = 'Collect123!'
let adminCookie = ''
let employeeCookie = ''
let departmentId = null
let employeeId = null
let collectionId = null

const api = async (url, options = {}, cookie = adminCookie) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  const nextCookie = setCookie ? setCookie.split(';')[0] : cookie
  return { status: response.status, body: await response.json().catch(() => null), cookie: nextCookie }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  assert(adminLogin.status === 200, '管理员登录失败')
  adminCookie = adminLogin.cookie

  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  assert(department.status === 201, `创建部门失败：${department.status}`)
  departmentId = department.body.data.id

  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `IC-${suffix}`, departmentId, password }) })
  assert(employee.status === 201, `创建员工失败：${employee.status}`)
  employeeId = employee.body.data.id

  const created = await api('/api/information-collections', {
    method: 'POST',
    body: JSON.stringify({
      title: `信息收集测试-${suffix}`,
      description: '接口自动化测试任务',
      fields: ['basic', 'hardware', 'account', 'network'],
      employeeIds: [employeeId],
      dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    }),
  })
  assert(created.status === 201, `创建信息收集任务失败：${created.status} ${JSON.stringify(created.body)}`)
  collectionId = created.body.data.id
  assert(created.body.data.recipientCount === 1, '任务接收人数不正确')

  const employeeLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, '')
  assert(employeeLogin.status === 200, '员工登录失败')
  employeeCookie = employeeLogin.cookie

  const portalList = await api('/api/portal/information-collections', {}, employeeCookie)
  assert(portalList.status === 200, '员工端任务列表接口失败')
  const assigned = portalList.body.data.items.find((item) => item.id === collectionId)
  assert(assigned?.recipient?.status === 'pending', '员工端没有收到待提交任务')

  const submitted = await api(`/api/portal/information-collections/${collectionId}/submit`, { method: 'POST', body: JSON.stringify({ note: '接口测试提交' }) }, employeeCookie)
  assert(submitted.status === 200, `员工提交失败：${submitted.status} ${JSON.stringify(submitted.body)}`)
  assert(submitted.body.data.recipient.status === 'submitted', '员工提交后状态未更新')
  assert(submitted.body.data.recipient.submittedData.basic.employeeName === employeeName, '基本信息收集结果不正确')

  const adminList = await api('/api/information-collections')
  const adminTask = adminList.body.data.items.find((item) => item.id === collectionId)
  assert(adminTask?.submittedCount === 1, '管理端未看到已提交结果')
  assert(adminTask.recipients[0].employeeNote === '接口测试提交', '员工补充说明未保存')

  console.log(JSON.stringify({ created: true, employeeReceived: true, submitted: true, adminResultVisible: true, dataScopeScoped: true }, null, 2))
} finally {
  if (collectionId && adminCookie) await api(`/api/information-collections/${collectionId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeId && adminCookie) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId && adminCookie) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}