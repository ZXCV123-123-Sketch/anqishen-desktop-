import { db } from './database.js'

export const DEFAULT_SYSTEM_CONFIG = {
  companyName: '深圳市恪尽职守科技有限公司',
  systemName: '安企神',
  loginSubtitle: '企业终端安全管理平台',
  loginNotice: '',
  supportEmail: '',
  supportPhone: '',
  presenceTimeoutSeconds: 60,
  operationLogRetentionDays: 180,
  loginAuditRetentionDays: 180,
  activityRetentionDays: 90,
}

const boundedInteger = (value, fallback, min, max) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(Math.max(Math.round(number), min), max)
}

const readStoredConfig = () => {
  const row = db.prepare("SELECT value FROM system_settings WHERE id = 'system-config'").get()
  try {
    return row ? JSON.parse(row.value || '{}') : {}
  } catch {
    return {}
  }
}

export function getSystemConfig() {
  const stored = readStoredConfig()
  const tenant = db.prepare("SELECT name FROM tenants WHERE id = 'company'").get()
  return {
    companyName: String(tenant?.name || stored.companyName || DEFAULT_SYSTEM_CONFIG.companyName),
    systemName: String(stored.systemName || DEFAULT_SYSTEM_CONFIG.systemName),
    loginSubtitle: String(stored.loginSubtitle ?? DEFAULT_SYSTEM_CONFIG.loginSubtitle),
    loginNotice: String(stored.loginNotice || ''),
    supportEmail: String(stored.supportEmail || ''),
    supportPhone: String(stored.supportPhone || ''),
    presenceTimeoutSeconds: boundedInteger(stored.presenceTimeoutSeconds, DEFAULT_SYSTEM_CONFIG.presenceTimeoutSeconds, 30, 600),
    operationLogRetentionDays: boundedInteger(stored.operationLogRetentionDays, DEFAULT_SYSTEM_CONFIG.operationLogRetentionDays, 7, 3650),
    loginAuditRetentionDays: boundedInteger(stored.loginAuditRetentionDays, DEFAULT_SYSTEM_CONFIG.loginAuditRetentionDays, 7, 3650),
    activityRetentionDays: boundedInteger(stored.activityRetentionDays, DEFAULT_SYSTEM_CONFIG.activityRetentionDays, 7, 3650),
    updatedAt: String(stored.updatedAt || ''),
  }
}

export function updateSystemConfig(payload = {}) {
  const current = getSystemConfig()
  const updatedAt = new Date().toISOString()
  const next = {
    companyName: String(payload.companyName ?? current.companyName).trim().slice(0, 100),
    systemName: String(payload.systemName ?? current.systemName).trim().slice(0, 50),
    loginSubtitle: String(payload.loginSubtitle ?? current.loginSubtitle).trim().slice(0, 120),
    loginNotice: String(payload.loginNotice ?? current.loginNotice).trim().slice(0, 500),
    supportEmail: String(payload.supportEmail ?? current.supportEmail).trim().slice(0, 200),
    supportPhone: String(payload.supportPhone ?? current.supportPhone).trim().slice(0, 80),
    presenceTimeoutSeconds: boundedInteger(payload.presenceTimeoutSeconds, current.presenceTimeoutSeconds, 30, 600),
    operationLogRetentionDays: boundedInteger(payload.operationLogRetentionDays, current.operationLogRetentionDays, 7, 3650),
    loginAuditRetentionDays: boundedInteger(payload.loginAuditRetentionDays, current.loginAuditRetentionDays, 7, 3650),
    activityRetentionDays: boundedInteger(payload.activityRetentionDays, current.activityRetentionDays, 7, 3650),
    updatedAt,
  }
  db.exec('BEGIN')
  try {
    db.prepare("UPDATE tenants SET name = ? WHERE id = 'company'").run(next.companyName)
    db.prepare(`INSERT INTO system_settings (id, value, updated_at) VALUES ('system-config', ?, ?)
      ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
      .run(JSON.stringify(next), updatedAt)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return next
}

export function getPublicSystemConfig() {
  const config = getSystemConfig()
  return {
    companyName: config.companyName,
    systemName: config.systemName,
    loginSubtitle: config.loginSubtitle,
    loginNotice: config.loginNotice,
    supportEmail: config.supportEmail,
    supportPhone: config.supportPhone,
  }
}

export function getSystemMaintenanceStats() {
  const pageCount = Number(db.prepare('PRAGMA page_count').get()?.page_count || 0)
  const pageSize = Number(db.prepare('PRAGMA page_size').get()?.page_size || 0)
  const count = (table) => Number(db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get()?.total || 0)
  return {
    databaseSizeBytes: pageCount * pageSize,
    operationLogs: count('operation_logs'),
    loginAudits: count('login_audits'),
    activeSessions: count('sessions'),
    devices: count('devices'),
    employees: Number(db.prepare("SELECT COUNT(*) AS total FROM users WHERE role = 'employee'").get()?.total || 0),
    communicationMessages: count('communication_messages'),
    agentHeartbeats: count('agent_heartbeats'),
    activityEvents: count('activity_events'),
  }
}

export function cleanupSystemData(scope = 'all') {
  const config = getSystemConfig()
  const result = { operationLogs: 0, loginAudits: 0, activityEvents: 0, agentHeartbeats: 0 }
  if (scope === 'all' || scope === 'operation') {
    const cutoff = new Date(Date.now() - config.operationLogRetentionDays * 86400000).toISOString()
    result.operationLogs = Number(db.prepare('DELETE FROM operation_logs WHERE created_at < ?').run(cutoff).changes || 0)
  }
  if (scope === 'all' || scope === 'login') {
    const cutoff = new Date(Date.now() - config.loginAuditRetentionDays * 86400000).toISOString()
    result.loginAudits = Number(db.prepare('DELETE FROM login_audits WHERE created_at < ?').run(cutoff).changes || 0)
  }
  if (scope === 'all' || scope === 'activity') {
    const cutoff = new Date(Date.now() - config.activityRetentionDays * 86400000).toISOString()
    result.activityEvents = Number(db.prepare('DELETE FROM activity_events WHERE started_at < ?').run(cutoff).changes || 0)
    result.agentHeartbeats = Number(db.prepare('DELETE FROM agent_heartbeats WHERE received_at < ?').run(cutoff).changes || 0)
  }
  return { ...result, scope, cleanedAt: new Date().toISOString(), config }
}