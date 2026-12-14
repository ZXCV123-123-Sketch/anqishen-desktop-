import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8803
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-file-distribution-'))
const base = `http://127.0.0.1:${port}`
const fileDir = path.join(tempDir, 'files')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let adminCookie = ''
let employeeCookie = ''
let server = null

const request = async (url, options = {}, cookie = adminCookie, expectJson = true) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  const nextCookie = setCookie?.split(';')[0] || cookie
  return { status: response.status, body: expectJson ? await response.json().catch(() => null) : await response.arrayBuffer(), cookie: nextCookie }
}

try {
  server = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, API_PORT: String(port), DB_PATH: path.join(tempDir, 'test.db'), FILE_DISTRIBUTION_DIR: fileDir, ADMIN_PASSWORD: 'admin123' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverError = ''
  server.stderr.on('data', (data) => { serverError += data.toString() })
  let ready = false
  for (let index = 0; index < 50; index += 1) {
    await sleep(120)
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
  }
  assert(ready, `测试 API 未启动：${serverError}`)

  const adminLogin = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '', true)
  adminCookie = adminLogin.cookie
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '文件分发测试部门', parentId: 'company' }) })
  const employee1 = await request('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: 'filedist1', displayName: '分发员工一', employeeNo: 'FD-001', departmentId: department.body.data.id, password: 'FileDist123' }) })
  const employee2 = await request('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: 'filedist2', displayName: '分发员工二', employeeNo: 'FD-002', departmentId: department.body.data.id, password: 'FileDist123' }) })
  assert(employee1.status === 201 && employee2.status === 201, '测试员工创建失败')
  const device = await request('/api/devices', { method: 'POST', body: JSON.stringify({ name: '分发测试员工电脑', departmentId: department.body.data.id, ip: '10.250.0.30', os: 'Windows 11', online: true }) })
  assert(device.status === 201, '测试员工电脑创建失败')

  const content = Buffer.from('distributed-file-content', 'utf8')
  const created = await request('/api/file-distributions', {
    method: 'POST',
    body: JSON.stringify({ fileName: '分发测试.txt', mimeType: 'text/plain', contentBase64: content.toString('base64'), departmentIds: [department.body.data.id], employeeIds: [] }),
  })
  assert(created.status === 201, `文件分发失败：${created.body?.error?.message}`)
  const distributionId = created.body.data.id
  assert(created.body.data.recipientCount === 3, '部门收件人展开数量不正确')
  assert(created.body.data.deviceRecipients?.length === 1, '员工电脑收件人未记录')
  assert(created.body.data.deviceRecipients[0].status === 'failed', '未接入 Agent 的员工电脑应显示投递失败')

  const employeeLogin = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'filedist1', password: 'FileDist123' }) }, '', true)
  employeeCookie = employeeLogin.cookie
  const overview = await request('/api/portal/overview', {}, employeeCookie)
  assert(overview.body.data.receivedFiles.some((file) => file.id === distributionId && file.fileName === '分发测试.txt'), '员工未看到收到的文件')

  const download = await request(`/api/portal/files/${distributionId}/download`, {}, employeeCookie, false)
  assert(download.status === 200 && Buffer.from(download.body).toString('utf8') === 'distributed-file-content', '员工下载文件内容不正确')

  const deleted = await request(`/api/portal/files/${distributionId}`, { method: 'DELETE' }, employeeCookie)
  assert(deleted.status === 200, '员工删除接收记录失败')
  const overviewAfterDelete = await request('/api/portal/overview', {}, employeeCookie)
  assert(!overviewAfterDelete.body.data.receivedFiles.some((file) => file.id === distributionId), '员工删除后仍能看到文件')

  const history = await request('/api/file-distributions')
  const distribution = history.body.data.find((item) => item.id === distributionId)
  assert(distribution?.recipientCount === 3, '管理端收件人历史不正确')
  assert(distribution.deviceRecipients?.length === 1, '管理端缺少员工电脑投递记录')
  assert(distribution.downloadedCount === 1, '管理端下载状态未更新')
  assert(distribution.deletedCount === 1, '管理端删除状态未更新')

  const adminDownload = await request(`/api/file-distributions/${distributionId}/download`, {}, adminCookie, false)
  assert(adminDownload.status === 200 && Buffer.from(adminDownload.body).toString('utf8') === 'distributed-file-content', '管理端下载文件内容不正确')

  const removed = await request(`/api/file-distributions/${distributionId}`, { method: 'DELETE' })
  assert(removed.status === 200, '管理端删除分发记录失败')
  const afterRemoval = await request('/api/file-distributions')
  assert(!afterRemoval.body.data.some((item) => item.id === distributionId), '管理端删除后仍存在记录')

  console.log(JSON.stringify({
    departmentRecipients: 3,
    deviceRecipientTracked: true,
    employeeReceived: true,
    employeeDownload: true,
    employeeDelete: true,
    adminHistory: true,
    adminDownload: true,
    adminDelete: true,
    errors: [],
  }, null, 2))
} finally {
  if (server) {
    server.kill()
    await new Promise((resolve) => server.once('exit', resolve))
  }
  fs.rmSync(tempDir, { recursive: true, force: true })
}