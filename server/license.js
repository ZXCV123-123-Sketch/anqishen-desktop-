import crypto from 'node:crypto'
import { db } from './database.js'

const LICENSE_SETTING_ID = 'system-license'
const EDITIONS = new Set(['trial', 'standard', 'professional', 'enterprise'])

const createTrialLicense = () => {
  const now = Date.now()
  return {
    licenseKey: `TRIAL-${new Date(now).toISOString().slice(0, 10).replaceAll('-', '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    organization: '深圳市恪尽职守科技有限公司',
    edition: 'trial',
    maxDevices: 50,
    activatedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 30 * 86400000).toISOString(),
    note: '系统首次运行自动生成的 30 天试用授权',
    updatedAt: new Date(now).toISOString(),
  }
}

const readLicense = () => {
  const row = db.prepare('SELECT value FROM system_settings WHERE id = ?').get(LICENSE_SETTING_ID)
  if (!row) {
    const trial = createTrialLicense()
    db.prepare('INSERT INTO system_settings (id, value, updated_at) VALUES (?, ?, ?)').run(LICENSE_SETTING_ID, JSON.stringify(trial), trial.updatedAt)
    return trial
  }
  try {
    return JSON.parse(row.value || '{}')
  } catch {
    return createTrialLicense()
  }
}

export function getLicenseUsage() {
  const agentDevices = Number(db.prepare("SELECT COUNT(*) AS total FROM devices WHERE agent_enrolled_at IS NOT NULL AND agent_revoked_at IS NULL").get()?.total || 0)
  const allDevices = Number(db.prepare('SELECT COUNT(*) AS total FROM devices').get()?.total || 0)
  const onlineAgents = Number(db.prepare("SELECT COUNT(*) AS total FROM devices WHERE agent_enrolled_at IS NOT NULL AND agent_revoked_at IS NULL AND online = 1").get()?.total || 0)
  return { used: agentDevices, allDevices, onlineAgents }
}

export function getSystemLicense() {
  const license = readLicense()
  const usage = getLicenseUsage()
  const expiresAt = new Date(license.expiresAt).getTime()
  const remainingDays = Number.isFinite(expiresAt) ? Math.ceil((expiresAt - Date.now()) / 86400000) : 0
  let status = 'active'
  if (!license.licenseKey) status = 'unlicensed'
  else if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) status = 'expired'
  else if (usage.used >= Number(license.maxDevices || 0)) status = 'limit'
  else if (remainingDays < 30) status = 'expiring'
  return {
    license: {
      licenseKey: String(license.licenseKey || ''),
      organization: String(license.organization || ''),
      edition: EDITIONS.has(license.edition) ? license.edition : 'trial',
      maxDevices: Math.max(Number(license.maxDevices || 0), 0),
      activatedAt: license.activatedAt || null,
      expiresAt: license.expiresAt || null,
      note: license.note || '',
      updatedAt: license.updatedAt || null,
    },
    usage,
    status,
    remainingDays,
    remainingSeats: Math.max(Number(license.maxDevices || 0) - usage.used, 0),
  }
}

export function updateSystemLicense(payload = {}) {
  const current = readLicense()
  const edition = EDITIONS.has(payload.edition) ? payload.edition : current.edition || 'trial'
  const now = new Date().toISOString()
  const next = {
    licenseKey: String(payload.licenseKey ?? current.licenseKey ?? '').trim().slice(0, 200),
    organization: String(payload.organization ?? current.organization ?? '').trim().slice(0, 200),
    edition,
    maxDevices: Math.min(Math.max(Math.round(Number(payload.maxDevices ?? current.maxDevices) || 1), 1), 100000),
    activatedAt: payload.activatedAt || current.activatedAt || now,
    expiresAt: payload.expiresAt || current.expiresAt,
    note: String(payload.note ?? current.note ?? '').trim().slice(0, 500),
    updatedAt: now,
  }
  db.prepare('INSERT INTO system_settings (id, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run(LICENSE_SETTING_ID, JSON.stringify(next), now)
  return getSystemLicense()
}

export function assertAgentLicenseAvailable() {
  const summary = getSystemLicense()
  if (summary.status === 'expired' || summary.status === 'unlicensed') {
    return { allowed: false, code: 'LICENSE_EXPIRED', message: '系统授权已过期，请先在系统管理 → 系统授权中更新授权', ...summary }
  }
  if (summary.usage.used >= summary.license.maxDevices) {
    return { allowed: false, code: 'LICENSE_LIMIT_REACHED', message: `授权终端席位已用完（${summary.usage.used}/${summary.license.maxDevices}）`, ...summary }
  }
  return { allowed: true, ...summary }
}
