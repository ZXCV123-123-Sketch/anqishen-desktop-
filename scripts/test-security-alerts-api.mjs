import crypto from 'node:crypto'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const keyword = '测试公司'
const eventId = 'test-security-alert-' + crypto.randomUUID()
const deviceId = 'd3006492-2321-469d-aed7-b2c6479f2ae9'
let cookie = ''
let ruleId = ''
let alertId = ''
let originalConfig = null

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const api = async (url, options = {}) => {
  const response = await fetch(base + url, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) }, signal: AbortSignal.timeout(90000) })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  const body = await response.json().catch(() => null)
  return { status: response.status, body }
}

const cleanup = async () => {
  try { db.prepare('DELETE FROM security_alerts WHERE keyword = ?').run(keyword) } catch {}
  try { db.prepare('DELETE FROM security_keyword_rules WHERE keyword = ?').run(keyword) } catch {}
  try { db.prepare('DELETE FROM activity_events WHERE id = ?').run(eventId) } catch {}
  if (originalConfig) { try { await api('/api/security-alerts/config', { method: 'PATCH', body: JSON.stringify(originalConfig) }) } catch {} }
}

try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const configBefore = await api('/api/security-alerts/config')
  assert(configBefore.status === 200, '扫描设置读取失败')
  originalConfig = configBefore.body.data
  const configSaved = await api('/api/security-alerts/config', { method: 'PATCH', body: JSON.stringify({ ...originalConfig, autoScanEnabled: false, modelEnabled: false, sources: ['activity'], scanIntervalMinutes: 5, lookbackHours: 1 }) })
  assert(configSaved.status === 200 && configSaved.body.data.modelEnabled === false, '扫描设置保存失败')
  const created = await api('/api/security-keywords', { method: 'POST', body: JSON.stringify({ keyword, category: 'company', riskWeight: 90, enabled: true }) })
  assert(created.status === 201 && created.body?.data?.id, '关键字规则创建失败')
  ruleId = created.body.data.id
  const timestamp = new Date().toISOString()
  db.prepare(`INSERT INTO activity_events (id, device_id, app_name, process_name, window_title, category, started_at, ended_at, duration_seconds, idle_seconds, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`).run(eventId, deviceId, '测试应用', 'test.exe', '测试公司资料窗口', 'office', timestamp, timestamp, 30, timestamp)
  const scan = await api('/api/security-alerts/scan', { method: 'POST', body: JSON.stringify({ hours: 24, limit: 3000 }) })
  assert(scan.status === 200 && scan.body?.data?.created >= 1, '安全告警扫描未创建记录')
  const list = await api('/api/security-alerts?q=' + encodeURIComponent(keyword) + '&limit=50')
  assert(list.status === 200 && list.body?.data?.items?.length >= 1, '告警列表未返回命中记录')
  const alert = list.body.data.items[0]
  alertId = alert.id
  assert(alert.keyword === keyword, '告警关键字不正确')
  assert(!JSON.stringify(alert).includes('测试公司资料窗口'), '告警记录了原始窗口标题')
  const detail = await api('/api/security-alerts/' + encodeURIComponent(alertId))
  assert(detail.status === 200 && detail.body?.data?.alert?.id === alertId, '告警详情查询失败')
  const source = await api('/api/security-alerts/' + encodeURIComponent(alertId) + '/source')
  assert(source.status === 200 && source.body?.data?.appName === '测试应用', '审计元数据查询失败')
  assert(!JSON.stringify(source.body.data).includes('测试公司资料窗口'), '审计元数据返回了原始窗口标题')
  const reviewed = await api('/api/security-alerts/' + encodeURIComponent(alertId) + '/review', { method: 'POST', body: JSON.stringify({ action: 'confirm', note: '接口测试复核' }) })
  assert(reviewed.status === 200 && reviewed.body?.data?.status === 'confirmed', '告警复核失败')
  const summary = await api('/api/security-alerts/summary')
  assert(summary.status === 200 && Number(summary.body?.data?.total || 0) >= 1, '告警汇总失败')
  console.log(JSON.stringify({ page: 'security-alerts-api', configVerified: true, ruleCreated: true, scanCreated: scan.body.data.created, alertCreated: true, rawTextNotStored: true, sourceMetadataVerified: true, reviewVerified: true, summaryVerified: true }, null, 2))
} finally {
  await cleanup()
}
