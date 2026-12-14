import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let departmentId = null
let enrollmentId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null), response }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `局域网安装测试部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const overview = await api('/api/lan-installation')
  assert(overview.status === 200, '局域网安装信息读取失败')
  assert(overview.body.data.packages.some((item) => item.platform === 'windows-amd64'), '没有识别到 Windows 安装包')
  assert(overview.body.data.departments.some((item) => item.id === departmentId), '部门列表缺少测试部门')
  assert(overview.body.data.serverAddresses.length > 0, '没有返回可用的管理端地址')

  const invalidPlatform = await api('/api/lan-installation', { method: 'POST', body: JSON.stringify({ departmentId, platform: 'linux-arm64', serverUrl: 'http://127.0.0.1:8787', expiresInMinutes: 60 }) })
  assert(invalidPlatform.status === 404, '不存在的平台安装包没有被拒绝')
  const invalidUrl = await api('/api/lan-installation', { method: 'POST', body: JSON.stringify({ departmentId, platform: 'windows-amd64', serverUrl: 'not-a-url', expiresInMinutes: 60 }) })
  assert(invalidUrl.status === 400, '非法管理端地址没有被拒绝')

  const generated = await api('/api/lan-installation', { method: 'POST', body: JSON.stringify({ departmentId, platform: 'windows-amd64', serverUrl: 'http://192.168.1.20:8787', expiresInMinutes: 60 }) })
  assert(generated.status === 201, '局域网安装令牌生成失败')
  enrollmentId = generated.body.data.enrollmentId
  assert(generated.body.data.enrollmentToken && generated.body.data.script, '没有返回接入令牌或安装脚本')
  assert(generated.body.data.script.includes('install-service.cmd') && generated.body.data.script.includes('192.168.1.20:8787/api/lan-installation/packages/windows-amd64/download'), 'Windows 安装脚本内容或安装包下载地址不正确')
  const enrollment = db.prepare('SELECT used_at, revoked_at, expires_at FROM agent_enrollments WHERE id = ?').get(enrollmentId)
  assert(enrollment && !enrollment.used_at && !enrollment.revoked_at, '安装令牌状态不正确')

  const packageDownload = await fetch(`${base}/api/lan-installation/packages/windows-amd64/download`, { headers: { Cookie: cookie } })
  assert(packageDownload.status === 200 && Number(packageDownload.headers.get('content-length') || 0) > 0, 'Windows 安装包下载失败')
  const refreshed = await api('/api/lan-installation')
  assert(refreshed.body.data.enrollments.some((item) => item.id === enrollmentId && item.status === 'pending'), '最近安装令牌没有显示')

  console.log(JSON.stringify({ overview: true, packages: true, serverAddresses: true, invalidPlatformRejected: true, invalidUrlRejected: true, tokenGenerated: true, windowsScript: true, packageDownload: true, recentEnrollment: true }, null, 2))
} finally {
  if (enrollmentId) db.prepare('DELETE FROM agent_enrollments WHERE id = ?').run(enrollmentId)
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
