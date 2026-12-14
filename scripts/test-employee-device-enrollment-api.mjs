const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let adminCookie = ''
let employeeCookie = ''
let departmentId = ''
let employeeId = ''

const request = async (url, options = {}, cookie = '') => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...(options.headers || {}),
    },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  return {
    status: response.status,
    body: await response.json().catch(() => null),
    cookie: setCookie ? setCookie.split(';')[0] : cookie,
  }
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  const admin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin', password: 'admin123' }),
  })
  assert(admin.status === 200, '管理员登录失败')
  adminCookie = admin.cookie

  const department = await request('/api/departments', {
    method: 'POST',
    body: JSON.stringify({ name: `自动接入测试-${suffix}`, parentId: 'company' }),
  }, adminCookie)
  assert(department.status === 201, '创建测试部门失败')
  departmentId = department.body.data.id

  const employee = await request('/api/admin/employees', {
    method: 'POST',
    body: JSON.stringify({
      username: `autoagent${suffix}`,
      displayName: `自动接入员工-${suffix}`,
      employeeNo: `AA-${suffix}`,
      departmentId,
      password: 'AutoAgent123!',
    }),
  }, adminCookie)
  assert(employee.status === 201, '创建测试员工失败')
  employeeId = employee.body.data.id

  const login = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: `autoagent${suffix}`, password: 'AutoAgent123!' }),
  })
  assert(login.status === 200, '员工登录失败')
  employeeCookie = login.cookie

  const forbidden = await request('/api/portal/device-enrollment', { method: 'POST' }, adminCookie)
  assert(forbidden.status === 403, '管理员不应使用员工自动接入接口')

  const enrollment = await request('/api/portal/device-enrollment', { method: 'POST' }, employeeCookie)
  assert(enrollment.status === 201, '员工自动接入令牌创建失败')
  assert(enrollment.body?.data?.token, '返回中缺少接入令牌')
  assert(enrollment.body?.data?.serverUrl, '返回中缺少管理端地址')
  assert(enrollment.body?.data?.expiresAt, '返回中缺少过期时间')

  console.log(JSON.stringify({
    employeeSelfEnrollment: true,
    tokenCreated: true,
    serverUrlReturned: true,
    adminDenied: true,
  }, null, 2))
} finally {
  if (employeeId) await request(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }, adminCookie).catch(() => {})
  if (departmentId) await request(`/api/departments/${departmentId}`, { method: 'DELETE' }, adminCookie).catch(() => {})
}
