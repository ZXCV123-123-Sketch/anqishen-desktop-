import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8807
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-data-scope-'))
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
const request = async (url, options = {}, sessionCookie = cookie) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(sessionCookie ? { Cookie: sessionCookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie?.split(';')[0] || '' }
}
const login = async (username, password) => request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, '')

const server = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, API_PORT: String(port), DB_PATH: path.join(tempDir, 'test.db'), FILE_DISTRIBUTION_DIR: path.join(tempDir, 'files'), ADMIN_PASSWORD: 'admin123' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverError = ''
server.stderr.on('data', (data) => { serverError += data.toString() })
try {
  let ready = false
  for (let index = 0; index < 60; index += 1) {
    await sleep(120)
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
  }
  assert(ready, `API 未启动：${serverError}`)

  const health = await request('/api/health', {}, '')
  assert(health.status === 200, '健康检查接口不可用')
  assert(health.body.data.status === 'ok' && health.body.data.service === 'anqishen-admin-api', '健康检查基础信息不正确')
  assert(!('databaseFile' in health.body.data) && !('database' in health.body.data) && !('users' in health.body.data), '健康检查泄露数据库信息')

  const allowedPreflight = await fetch(`${base}/api/health`, {
    method: 'OPTIONS',
    headers: { Origin: 'http://127.0.0.1:5173', 'Access-Control-Request-Method': 'GET' },
  })
  assert(allowedPreflight.status === 204, '允许来源的 CORS 预检失败')
  assert(allowedPreflight.headers.get('access-control-allow-origin') === 'http://127.0.0.1:5173', '允许来源未返回正确的 CORS 头')

  const rejectedPreflight = await fetch(`${base}/api/health`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' },
  })
  assert(rejectedPreflight.status === 403, '未知来源的 CORS 预检未被拒绝')
  assert(!rejectedPreflight.headers.get('access-control-allow-origin'), '未知来源被反射到 CORS 响应头')

  const rootLogin = await login('admin', 'admin123')
  cookie = rootLogin.cookie
  assert(rootLogin.status === 200, '超级管理员登录失败')

  await request('/api/admin/roles/admin', {
    method: 'PATCH',
    body: JSON.stringify({ permissions: ['organization:manage', 'client:manage', 'agent:manage', 'employee:manage', 'audit:view'] }),
  })

  const deptA = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '数据范围A', parentId: 'company' }) })
  const deptB = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '数据范围B', parentId: 'company' }) })
  const departmentAId = deptA.body.data.id
  const departmentBId = deptB.body.data.id
  const deviceA = await request('/api/devices', { method: 'POST', body: JSON.stringify({ name: '范围电脑A', departmentId: departmentAId, ip: '10.210.0.1', os: 'Windows 11', online: true }) })
  const deviceB = await request('/api/devices', { method: 'POST', body: JSON.stringify({ name: '范围电脑B', departmentId: departmentBId, ip: '10.210.0.2', os: 'Windows 11', online: true }) })
  const employeeA = await request('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: 'scopea', displayName: '范围员工A', employeeNo: 'SA-001', departmentId: departmentAId, password: 'ScopeTest123' }) })
  const employeeB = await request('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: 'scopeb', displayName: '范围员工B', employeeNo: 'SB-001', departmentId: departmentBId, password: 'ScopeTest123' }) })
  const deviceAId = deviceA.body.data.id
  const deviceBId = deviceB.body.data.id
  const employeeAId = employeeA.body.data.id
  const employeeBId = employeeB.body.data.id

  const restricted = await request('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      username: 'scopeadmin', displayName: '范围管理员', role: 'admin', password: 'ScopeAdmin123',
      allDepartments: false, managedDepartments: [departmentAId], allMenus: true,
    }),
  })
  assert(restricted.status === 201, `受限管理员创建失败：${restricted.status}`)
  const restrictedLogin = await login('scopeadmin', 'ScopeAdmin123')
  assert(restrictedLogin.status === 200, '受限管理员登录失败')
  const scopedCookie = restrictedLogin.cookie

  const personalAdmin = await request('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({ username: 'personaladmin', displayName: '个人范围管理员', role: 'admin', password: 'PersonalAdmin123', allDepartments: false, managedDepartments: [], managedEmployees: [employeeAId], managedDevices: [deviceAId], allMenus: true }),
  })
  assert(personalAdmin.status === 201, '个人范围管理员创建失败')
  assert(personalAdmin.body.data.managedEmployees.length === 1 && personalAdmin.body.data.managedEmployees[0] === employeeAId, '个人范围员工账号未独立保存')
  assert(personalAdmin.body.data.managedDevices.length === 1 && personalAdmin.body.data.managedDevices[0] === deviceAId, '个人范围员工电脑未独立保存')
  const personalLogin = await login('personaladmin', 'PersonalAdmin123')
  const personalCookie = personalLogin.cookie
  const personalTree = await request('/api/organizations/tree', {}, personalCookie)
  const personalTreeText = JSON.stringify(personalTree.body.data)
  assert(personalTreeText.includes('范围电脑A') && personalTreeText.includes('范围员工A'), '个人范围树缺少指定员工或电脑')
  assert(!personalTreeText.includes('范围员工B') && !personalTreeText.includes('范围电脑B'), '个人范围树泄露其他员工')
  const personalDevices = await request('/api/devices', {}, personalCookie)
  assert(personalDevices.body.data.length === 1 && personalDevices.body.data[0].id === deviceAId, '个人范围设备列表不正确')
  const personalEmployees = await request('/api/admin/employees', {}, personalCookie)
  assert(personalEmployees.body.data.length === 1 && personalEmployees.body.data[0].id === employeeAId, '个人范围员工账号列表不正确')
  assert((await request('/api/devices', { method: 'POST', body: JSON.stringify({ name: '个人范围新增电脑', departmentId: departmentAId }) }, personalCookie)).status === 403, '个人范围不应允许在部门内新增其他电脑')

  const tree = await request('/api/organizations/tree', {}, scopedCookie)
  const treeText = JSON.stringify(tree.body.data)
  assert(treeText.includes('数据范围A'), '组织树缺少管辖部门')
  assert(!treeText.includes('数据范围B'), '组织树泄露非管辖部门')
  assert(treeText.includes('范围电脑A'), '组织树缺少管辖设备')

  const devices = await request('/api/devices', {}, scopedCookie)
  assert(devices.body.data.length === 1 && devices.body.data[0].id === deviceAId, '设备列表没有按部门范围过滤')
  assert((await request(`/api/devices/${deviceAId}`, {}, scopedCookie)).status === 200, '无法查看管辖设备详情')
  assert((await request(`/api/devices/${deviceBId}`, {}, scopedCookie)).status === 403, '越权设备详情未被拦截')
  assert((await request(`/api/devices/${deviceBId}/activity?date=2026-12-02`, {}, scopedCookie)).status === 403, '越权活动数据未被拦截')
  assert((await request(`/api/devices/${deviceBId}`, { method: 'PATCH', body: JSON.stringify({ computerName: 'SHOULD-NOT-UPDATE' }) }, scopedCookie)).status === 403, '越权设备修改未被拦截')
  assert((await request(`/api/devices/${deviceAId}`, { method: 'PATCH', body: JSON.stringify({ computerName: '范围电脑A-修改' }) }, scopedCookie)).status === 200, '管辖设备无法修改')
  assert((await request('/api/devices', { method: 'POST', body: JSON.stringify({ name: '越权新电脑', departmentId: departmentBId }) }, scopedCookie)).status === 403, '可在范围外新增设备')
  assert((await request('/api/devices', { method: 'POST', body: JSON.stringify({ name: '范围新电脑', departmentId: departmentAId }) }, scopedCookie)).status === 201, '无法在管辖范围内新增设备')
  const audit = await request('/api/audit/logs?action=CREATE_DEVICE&limit=100', {}, scopedCookie)
  assert(audit.body.data.items.some((item) => item.targetId === deviceAId), '操作日志缺少管辖范围内的设备记录')
  assert(audit.body.data.items.every((item) => item.targetId !== deviceBId), '操作日志泄露范围外设备记录')

  const employees = await request('/api/admin/employees', {}, scopedCookie)
  assert(employees.body.data.length === 1 && employees.body.data[0].id === employeeAId, '员工账号列表没有按范围过滤')
  assert((await request(`/api/admin/employees/${employeeBId}`, { method: 'PATCH', body: JSON.stringify({ displayName: '越权修改' }) }, scopedCookie)).status === 403, '越权员工账号修改未被拦截')

  assert((await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: departmentBId }) }, scopedCookie)).status === 403, '可在范围外生成接入令牌')
  assert((await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: departmentAId }) }, scopedCookie)).status === 201, '无法在范围内生成接入令牌')
  const agentManagement = await request('/api/agent-management', {}, scopedCookie)
  assert(agentManagement.body.data.enrollments.every((item) => item.departmentId === departmentAId), 'Agent 接入列表泄露其他部门令牌')

  const fileContent = Buffer.from('scope-file').toString('base64')
  assert((await request('/api/file-distributions', {
    method: 'POST',
    body: JSON.stringify({ fileName: '越权.txt', contentBase64: fileContent, departmentIds: [], employeeIds: [employeeBId] }),
  }, scopedCookie)).status === 403, '可向范围外员工分发文件')
  const allowedDistribution = await request('/api/file-distributions', {
    method: 'POST',
    body: JSON.stringify({ fileName: '范围内.txt', contentBase64: fileContent, departmentIds: [], employeeIds: [employeeAId] }),
  }, scopedCookie)
  assert(allowedDistribution.status === 201, '无法向范围内员工分发文件')
  const history = await request('/api/file-distributions', {}, scopedCookie)
  assert(history.body.data.length === 1 && history.body.data[0].fileName === '范围内.txt', '文件分发历史没有按范围过滤')

  assert((await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '越权子部门', parentId: departmentBId }) }, scopedCookie)).status === 403, '可在范围外创建部门')
  assert((await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '范围子部门', parentId: departmentAId }) }, scopedCookie)).status === 201, '无法在范围内创建部门')
  assert((await request('/api/organizations/import', { method: 'POST', body: JSON.stringify({ rows: [] }) }, scopedCookie)).status === 403, '受限管理员仍可导入组织架构')

  console.log(JSON.stringify({
    treeScoped: true,
    devicesScoped: true,
    deviceDetailDenied: true,
    activityDenied: true,
    mutationsScoped: true,
    employeesScoped: true,
    agentEnrollmentsScoped: true,
    fileDistributionsScoped: true,
    departmentMutationsScoped: true,
    organizationImportDenied: true,
    auditLogsScoped: true,
    personalScopeScoped: true,
    errors: [],
  }, null, 2))
} finally {
  server.kill()
  await new Promise((resolve) => server.once('exit', resolve))
  fs.rmSync(tempDir, { recursive: true, force: true })
}
