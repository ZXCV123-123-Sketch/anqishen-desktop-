import crypto from 'node:crypto'
import path from 'node:path'
import { db, getDepartmentById, getDeviceById } from './database.js'
import { getProviderConfig } from './modelSettings.js'

const now = () => new Date().toISOString()
const normalizeText = (value, fallback = '') => String(value ?? fallback).trim()
const clamp = (value, min, max) => Math.min(Math.max(Number(value) || 0, min), max)
const safeInt = (value, fallback = 0) => Number.isFinite(Number(value)) ? Math.round(Number(value)) : fallback
const parseJson = (value, fallback) => { try { const parsed = JSON.parse(value); return parsed ?? fallback } catch { return fallback } }

const SECURITY_ALERT_CONFIG_KEY = 'security_alert_config'
const SECURITY_ALERT_SOURCES = ['activity', 'file', 'usb', 'print', 'website', 'app']
const DEFAULT_SECURITY_ALERT_CONFIG = {
  autoScanEnabled: true,
  scanIntervalMinutes: 1,
  lookbackHours: 1,
  modelEnabled: true,
  sources: SECURITY_ALERT_SOURCES,
}

const normalizeSourceList = (value) => {
  const list = Array.isArray(value) ? value.map(String) : []
  const selected = list.filter((item) => SECURITY_ALERT_SOURCES.includes(item))
  return selected.length ? [...new Set(selected)] : [...SECURITY_ALERT_SOURCES]
}

export function getSecurityAlertConfig() {
  const row = db.prepare('SELECT value FROM system_settings WHERE id = ?').get(SECURITY_ALERT_CONFIG_KEY)
  const stored = parseJson(row?.value, {})
  return {
    autoScanEnabled: stored.autoScanEnabled !== false,
    scanIntervalMinutes: clamp(stored.scanIntervalMinutes ?? DEFAULT_SECURITY_ALERT_CONFIG.scanIntervalMinutes, 1, 1440),
    lookbackHours: clamp(stored.lookbackHours ?? DEFAULT_SECURITY_ALERT_CONFIG.lookbackHours, 1, 720),
    modelEnabled: stored.modelEnabled !== false,
    sources: normalizeSourceList(stored.sources),
  }
}

export function saveSecurityAlertConfig(payload = {}) {
  const current = getSecurityAlertConfig()
  const config = {
    autoScanEnabled: payload.autoScanEnabled !== undefined ? Boolean(payload.autoScanEnabled) : current.autoScanEnabled,
    scanIntervalMinutes: clamp(payload.scanIntervalMinutes ?? current.scanIntervalMinutes, 1, 1440),
    lookbackHours: clamp(payload.lookbackHours ?? current.lookbackHours, 1, 720),
    modelEnabled: payload.modelEnabled !== undefined ? Boolean(payload.modelEnabled) : current.modelEnabled,
    sources: payload.sources !== undefined ? normalizeSourceList(payload.sources) : current.sources,
  }
  db.prepare('INSERT INTO system_settings (id, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run(SECURITY_ALERT_CONFIG_KEY, JSON.stringify(config), now())
  return config
}


db.exec(`
  CREATE TABLE IF NOT EXISTS security_keyword_rules (
    id TEXT PRIMARY KEY,
    keyword TEXT NOT NULL,
    normalized_keyword TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'company',
    match_fields TEXT NOT NULL DEFAULT '[]',
    risk_weight INTEGER NOT NULL DEFAULT 70,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS security_alerts (
    id TEXT PRIMARY KEY,
    rule_id TEXT REFERENCES security_keyword_rules(id) ON DELETE SET NULL,
    keyword TEXT NOT NULL,
    rule_category TEXT,
    evidence_type TEXT NOT NULL,
    evidence_id TEXT NOT NULL,
    device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
    employee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    employee_name TEXT,
    department_id TEXT,
    department_name TEXT,
    matched_field TEXT,
    source_label TEXT,
    occurred_at TEXT,
    risk_score INTEGER NOT NULL DEFAULT 0,
    risk_level TEXT NOT NULL DEFAULT 'low',
    model_name TEXT,
    model_reason TEXT,
    model_suggestion TEXT,
    model_confidence REAL,
    status TEXT NOT NULL DEFAULT 'pending',
    review_note TEXT,
    reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(rule_id, evidence_type, evidence_id, matched_field)
  );
  CREATE TABLE IF NOT EXISTS security_alert_reviews (
    id TEXT PRIMARY KEY,
    alert_id TEXT NOT NULL REFERENCES security_alerts(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    note TEXT,
    reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_security_alerts_status_time ON security_alerts(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_security_alerts_device_time ON security_alerts(device_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_security_keyword_rules_enabled ON security_keyword_rules(enabled, updated_at DESC);
`)

const mapRule = (row) => row ? ({
  id: row.id,
  keyword: row.keyword,
  normalizedKeyword: row.normalized_keyword || String(row.keyword || '').toLowerCase(),
  category: row.category || 'company',
  matchFields: parseJson(row.match_fields, []),
  riskWeight: safeInt(row.risk_weight, 70),
  enabled: Boolean(row.enabled),
  createdBy: row.created_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
}) : null

const mapAlert = (row) => row ? ({
  id: row.id,
  ruleId: row.rule_id,
  keyword: row.keyword,
  ruleCategory: row.rule_category,
  evidenceType: row.evidence_type,
  evidenceId: row.evidence_id,
  deviceId: row.device_id,
  deviceName: row.device_name || '',
  employeeUserId: row.employee_user_id,
  employeeName: row.employee_name || '未绑定员工',
  departmentId: row.department_id || '',
  departmentName: row.department_name || '未分组',
  matchedField: row.matched_field,
  sourceLabel: row.source_label || '',
  occurredAt: row.occurred_at,
  riskScore: safeInt(row.risk_score, 0),
  riskLevel: row.risk_level || 'low',
  modelName: row.model_name || '',
  modelReason: row.model_reason || '',
  modelSuggestion: row.model_suggestion || '',
  modelConfidence: Number(row.model_confidence || 0),
  status: row.status || 'pending',
  reviewNote: row.review_note || '',
  reviewedBy: row.reviewed_by,
  reviewedAt: row.reviewed_at,
  createdAt: row.created_at,
}) : null

export function listSecurityKeywordRules() {
  return db.prepare(`SELECT id, keyword, category, match_fields, risk_weight, enabled, created_by, created_at, updated_at
    FROM security_keyword_rules ORDER BY enabled DESC, updated_at DESC`).all().map(mapRule)
}

export function createSecurityKeywordRule(payload, userId = null) {
  const keyword = normalizeText(payload?.keyword)
  if (keyword.length < 2) throw new Error('关键字至少需要 2 个字符')
  const category = normalizeText(payload?.category, 'company')
  const riskWeight = clamp(payload?.riskWeight, 0, 100)
  const matchFields = Array.isArray(payload?.matchFields) ? payload.matchFields.map(String).slice(0, 20) : []
  const timestamp = now()
  const id = crypto.randomUUID()
  db.prepare(`INSERT INTO security_keyword_rules
    (id, keyword, normalized_keyword, category, match_fields, risk_weight, enabled, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id, keyword, keyword.toLowerCase(), category, JSON.stringify(matchFields), riskWeight, payload?.enabled === false ? 0 : 1, userId, timestamp, timestamp
  )
  return mapRule(db.prepare('SELECT * FROM security_keyword_rules WHERE id = ?').get(id))
}

export function updateSecurityKeywordRule(id, payload) {
  const existing = db.prepare('SELECT * FROM security_keyword_rules WHERE id = ?').get(String(id || ''))
  if (!existing) return null
  const keyword = payload?.keyword !== undefined ? normalizeText(payload.keyword) : existing.keyword
  if (keyword.length < 2) throw new Error('关键字至少需要 2 个字符')
  const category = payload?.category !== undefined ? normalizeText(payload.category, 'company') : existing.category
  const riskWeight = payload?.riskWeight !== undefined ? clamp(payload.riskWeight, 0, 100) : existing.risk_weight
  const matchFields = payload?.matchFields !== undefined ? (Array.isArray(payload.matchFields) ? payload.matchFields.map(String).slice(0, 20) : []) : parseJson(existing.match_fields, [])
  const enabled = payload?.enabled !== undefined ? (payload.enabled ? 1 : 0) : existing.enabled
  const timestamp = now()
  db.prepare(`UPDATE security_keyword_rules SET keyword = ?, normalized_keyword = ?, category = ?, match_fields = ?, risk_weight = ?, enabled = ?, updated_at = ? WHERE id = ?`)
    .run(keyword, keyword.toLowerCase(), category, JSON.stringify(matchFields), riskWeight, enabled, timestamp, existing.id)
  return mapRule(db.prepare('SELECT * FROM security_keyword_rules WHERE id = ?').get(existing.id))
}

export function deleteSecurityKeywordRule(id) {
  const result = db.prepare('DELETE FROM security_keyword_rules WHERE id = ?').run(String(id || ''))
  return Number(result.changes || 0) > 0
}

const FIELD_LABELS = {
  window_title: '窗口标题',
  app_name: '应用名称',
  process_name: '进程名称',
  category: '应用分类',
  target: '审计目标',
  detail: '审计详情',
  rule_type: '规则类型',
  event_type: '事件类型',
  action: '动作',
  file_name: '文件名',
  domain: '域名',
}

const parseDetail = (value) => parseJson(value, {})

const activitySearchableFields = (event) => ({
  window_title: normalizeText(event.windowTitle),
  app_name: normalizeText(event.appName),
  process_name: normalizeText(event.processName),
  category: normalizeText(event.category),
})

const policySearchableFields = (event) => {
  const detail = parseDetail(event.detail)
  const fileName = normalizeText(detail.fileName || detail.filename || detail.name || path.basename(normalizeText(detail.path || event.target || '')))
  let domain = ''
  const rawTarget = normalizeText(event.target)
  if (/^https?:\/\//i.test(rawTarget)) {
    try { domain = new URL(rawTarget).hostname } catch {}
  } else if (rawTarget.includes('@') && !rawTarget.includes(' ')) {
    domain = rawTarget.split('@').pop()
  }
  return {
    target: rawTarget,
    detail: normalizeText(JSON.stringify(detail)),
    file_name: fileName,
    domain,
    rule_type: normalizeText(event.ruleType),
    event_type: normalizeText(event.eventType),
    action: normalizeText(event.action),
  }
}

const matchRule = (rule, fields) => {
  const keyword = normalizeText(rule.normalizedKeyword || rule.keyword).toLowerCase()
  const selectedFields = Array.isArray(rule.matchFields) && rule.matchFields.length ? rule.matchFields : Object.keys(fields)
  for (const field of selectedFields) {
    const value = normalizeText(fields[field]).toLowerCase()
    if (value && value.includes(keyword)) return field
  }
  return ''
}

const targetKindFromPolicy = (event, detail) => {
  const raw = normalizeText(event.target)
  if (/^https?:\/\//i.test(raw)) return 'url'
  if (normalizeText(detail.direction) === 'usb') return 'usb'
  if (normalizeText(detail.fileName || detail.filename || detail.name || detail.path)) return 'file'
  if (normalizeText(event.email || detail.email || detail.recipient || detail.to)) return 'email'
  return 'other'
}

const fileExtension = (value) => {
  const name = normalizeText(value)
  if (!name) return ''
  const ext = path.extname(name).toLowerCase()
  return ext.length <= 12 ? ext : ''
}

const fallbackScore = ({ rule, matchedField, sourceLabel }) => {
  const score = clamp(rule.riskWeight, 0, 100)
  const level = score >= 80 ? 'high' : score >= 50 ? 'medium' : 'low'
  return {
    score,
    level,
    reason: `关键字「${rule.keyword}」命中${FIELD_LABELS[matchedField] || matchedField || '审计元数据'}，来源：${sourceLabel || '审计记录'}。`,
    suggestion: score >= 80 ? '建议管理员优先复核原始审计记录。' : '建议管理员复核原始审计记录。',
    confidence: 0.5,
    model: 'rule',
  }
}

const parseModelJson = (value) => {
  const text = normalizeText(value).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try { return JSON.parse(text.slice(start, end + 1)) } catch { return null }
}

async function scoreAlertWithModel(metadata, fallback) {
  const config = getProviderConfig()
  if (!config.baseUrl || !config.apiKey || !config.model) return fallback
  const endpoint = /\/chat\/completions$/.test(config.baseUrl) ? config.baseUrl : config.baseUrl + '/chat/completions'
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), Math.min(config.timeoutMs || 60000, 30000))
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + config.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: '你是企业数据安全风险评分助手。只能依据输入的审计元数据进行评分，不得推断原文，不得编造事实。只返回合法 JSON。' },
          { role: 'user', content: JSON.stringify({ task: '对以下审计元数据命中风险进行评分', metadata, outputSchema: { score: '0-100整数', level: 'low|medium|high', reason: '中文原因', suggestion: '中文建议', confidence: '0-1小数' } }) },
        ],
        temperature: 0.1,
        max_tokens: 700,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok) throw new Error(payload?.error?.message || payload?.message || ('HTTP ' + response.status))
    const parsed = parseModelJson(payload?.choices?.[0]?.message?.content || '')
    if (!parsed) throw new Error('模型未返回有效 JSON')
    return {
      score: clamp(parsed.score ?? fallback.score, 0, 100),
      level: ['low', 'medium', 'high'].includes(parsed.level) ? parsed.level : fallback.level,
      reason: normalizeText(parsed.reason, fallback.reason).slice(0, 1000),
      suggestion: normalizeText(parsed.suggestion, fallback.suggestion).slice(0, 1000),
      confidence: clamp(parsed.confidence ?? fallback.confidence, 0, 1),
      model: config.model,
    }
  } catch {
    return { ...fallback, reason: fallback.reason + ' 模型评分暂时不可用，已使用规则评分。' }
  } finally {
    clearTimeout(timeout)
  }
}

async function scoreAlert({ rule, matchedField, sourceLabel, metadata }) {
  const fallback = fallbackScore({ rule, matchedField, sourceLabel })
  return scoreAlertWithModel({ ...metadata, matchedKeyword: rule.keyword, matchedField, ruleCategory: rule.category, ruleRiskWeight: rule.riskWeight, sourceLabel }, fallback)
}

export async function scanSecurityAlerts({ hours = null, limit = 5000, maxModelCalls = 20, sources = null, modelEnabled = null } = {}) {
  const config = getSecurityAlertConfig()
  const selectedSources = sources ? normalizeSourceList(sources) : config.sources
  const safeHours = clamp(hours ?? config.lookbackHours, 1, 24 * 30)
  const safeLimit = clamp(limit, 1, 20000)
  const useModel = modelEnabled === null ? config.modelEnabled : Boolean(modelEnabled)
  const since = new Date(Date.now() - safeHours * 60 * 60 * 1000).toISOString()
  const until = now()
  const rules = listSecurityKeywordRules().filter((rule) => rule.enabled)
  if (!rules.length) return { matched: 0, created: 0, scanned: 0, since, until, sources: selectedSources, modelEnabled: useModel }
  const includeActivity = selectedSources.includes('activity')
  const policyRuleTypes = selectedSources.filter((item) => item !== 'activity')
  const activityEvents = includeActivity ? db.prepare(`SELECT a.id, a.device_id AS deviceId, a.app_name AS appName, a.process_name AS processName,
      a.window_title AS windowTitle, a.category, a.started_at AS occurredAt,
      d.name AS deviceName, d.department_id AS departmentId, dep.name AS departmentName,
      dp.user_id AS employeeUserId, u.display_name AS employeeName
    FROM activity_events a
    LEFT JOIN devices d ON d.id = a.device_id
    LEFT JOIN departments dep ON dep.id = d.department_id
    LEFT JOIN device_presence dp ON dp.device_id = a.device_id
    LEFT JOIN users u ON u.id = dp.user_id
    WHERE a.started_at >= ? AND a.started_at <= ?
    ORDER BY a.started_at DESC LIMIT ?`).all(since, until, safeLimit) : []
  const policyEvents = policyRuleTypes.length ? db.prepare(`SELECT e.id, e.device_id AS deviceId, e.rule_type AS ruleType, e.event_type AS eventType,
      e.action, e.target, e.detail, e.created_at AS occurredAt,
      d.name AS deviceName, d.department_id AS departmentId, dep.name AS departmentName,
      dp.user_id AS employeeUserId, u.display_name AS employeeName
    FROM policy_events e
    LEFT JOIN devices d ON d.id = e.device_id
    LEFT JOIN departments dep ON dep.id = d.department_id
    LEFT JOIN device_presence dp ON dp.device_id = e.device_id
    LEFT JOIN users u ON u.id = dp.user_id
    WHERE e.created_at >= ? AND e.created_at <= ? AND e.rule_type IN (${policyRuleTypes.map(() => '?').join(', ')})
    ORDER BY e.created_at DESC LIMIT ?`).all(since, until, ...policyRuleTypes, safeLimit) : []
  const insertAlert = db.prepare(`INSERT OR IGNORE INTO security_alerts
    (id, rule_id, keyword, rule_category, evidence_type, evidence_id, device_id, employee_user_id, employee_name,
      department_id, department_name, matched_field, source_label, occurred_at, risk_score, risk_level, model_name,
      model_reason, model_suggestion, model_confidence, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`)
  let matched = 0
  let created = 0
  let modelCalls = 0

  const handleMatch = async ({ rule, evidenceType, evidenceId, device, employeeUserId, employeeName, departmentId, departmentName, matchedField, sourceLabel, occurredAt, metadata }) => {
    matched += 1
    const existing = db.prepare('SELECT id FROM security_alerts WHERE rule_id = ? AND evidence_type = ? AND evidence_id = ? AND matched_field = ?').get(rule.id, evidenceType, evidenceId, matchedField)
    if (existing) return
    const score = useModel && modelCalls < maxModelCalls ? (modelCalls += 1, await scoreAlert({ rule, matchedField, sourceLabel, metadata })) : fallbackScore({ rule, matchedField, sourceLabel })
    const result = insertAlert.run(
      crypto.randomUUID(), rule.id, rule.keyword, rule.category, evidenceType, evidenceId, device?.id || null,
      employeeUserId || null, employeeName || '', departmentId || '', departmentName || '', matchedField, sourceLabel,
      occurredAt, score.score, score.level, score.model, score.reason, score.suggestion, score.confidence, now()
    )
    if (Number(result.changes || 0) > 0) created += 1
  }

  for (const event of activityEvents) {
    const fields = activitySearchableFields(event)
    for (const rule of rules) {
      const matchedField = matchRule(rule, fields)
      if (!matchedField) continue
      const sourceLabel = (event.appName || '应用') + ' · ' + (event.category || 'other')
      await handleMatch({ rule, evidenceType: 'activity', evidenceId: event.id, device: getDeviceById(event.deviceId), employeeUserId: event.employeeUserId, employeeName: event.employeeName, departmentId: event.departmentId, departmentName: event.departmentName, matchedField, sourceLabel, occurredAt: event.occurredAt, metadata: { sourceType: 'activity', appName: event.appName || '', appCategory: event.category || '', deviceName: event.deviceName || '', departmentName: event.departmentName || '', occurredAt: event.occurredAt } })
    }
  }
  for (const event of policyEvents) {
    const detail = parseDetail(event.detail)
    const fields = policySearchableFields(event)
    for (const rule of rules) {
      const matchedField = matchRule(rule, fields)
      if (!matchedField) continue
      const targetKind = targetKindFromPolicy(event, detail)
      const sourceLabel = [event.ruleType, event.eventType, event.action].filter(Boolean).join(' · ') || '策略审计'
      await handleMatch({ rule, evidenceType: 'policy', evidenceId: event.id, device: getDeviceById(event.deviceId), employeeUserId: event.employeeUserId, employeeName: event.employeeName, departmentId: event.departmentId, departmentName: event.departmentName, matchedField, sourceLabel, occurredAt: event.occurredAt, metadata: { sourceType: 'policy', ruleType: event.ruleType || '', eventType: event.eventType || '', action: event.action || '', targetKind, fileExtension: fileExtension(fields.file_name), deviceName: event.deviceName || '', departmentName: event.departmentName || '', occurredAt: event.occurredAt } })
    }
  }
  return { matched, created, scanned: activityEvents.length + policyEvents.length, since, until, sources: selectedSources, modelEnabled: useModel }
}

export function listSecurityAlerts({ limit = 500, status = 'all', riskLevel = 'all', q = '' } = {}) {
  const safeLimit = clamp(limit, 1, 5000)
  const conditions = []
  const params = []
  if (status && status !== 'all') { conditions.push('a.status = ?'); params.push(status) }
  if (riskLevel && riskLevel !== 'all') { conditions.push('a.risk_level = ?'); params.push(riskLevel) }
  const keyword = normalizeText(q).toLowerCase()
  if (keyword) {
    conditions.push('(LOWER(a.keyword) LIKE ? OR LOWER(a.employee_name) LIKE ? OR LOWER(d.name) LIKE ?)')
    params.push('%' + keyword + '%', '%' + keyword + '%', '%' + keyword + '%')
  }
  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
  return db.prepare(`SELECT a.*, d.name AS device_name FROM security_alerts a LEFT JOIN devices d ON d.id = a.device_id
    ${where} ORDER BY a.created_at DESC LIMIT ?`).all(...params, safeLimit).map(mapAlert)
}

export function getSecurityAlertById(id) {
  return mapAlert(db.prepare(`SELECT a.*, d.name AS device_name FROM security_alerts a LEFT JOIN devices d ON d.id = a.device_id WHERE a.id = ?`).get(String(id || '')))
}

export function listSecurityAlertReviews(alertId) {
  return db.prepare(`SELECT r.id, r.action, r.note, r.reviewed_by AS reviewedBy, r.created_at AS createdAt, u.display_name AS reviewerName
    FROM security_alert_reviews r LEFT JOIN users u ON u.id = r.reviewed_by WHERE r.alert_id = ? ORDER BY r.created_at DESC`).all(String(alertId || ''))
}

function mapStatusAction(action) {
  if (action === 'confirm' || action === 'confirmed') return 'confirmed'
  if (action === 'dismiss' || action === 'dismissed') return 'dismissed'
  if (action === 'escalate' || action === 'escalated') return 'escalated'
  return 'pending'
}

export function reviewSecurityAlert(id, { action, note = '', userId = null } = {}) {
  const alert = db.prepare('SELECT id FROM security_alerts WHERE id = ?').get(String(id || ''))
  if (!alert) return null
  const normalizedAction = normalizeText(action, 'pending')
  const status = mapStatusAction(normalizedAction)
  const timestamp = now()
  db.prepare('UPDATE security_alerts SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?')
    .run(status, normalizeText(note).slice(0, 2000), userId || null, timestamp, alert.id)
  db.prepare('INSERT INTO security_alert_reviews (id, alert_id, action, note, reviewed_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(crypto.randomUUID(), alert.id, normalizedAction, normalizeText(note).slice(0, 2000), userId || null, timestamp)
  return getSecurityAlertById(alert.id)
}

export function getSecurityAlertSummary() {
  const rows = db.prepare(`SELECT status, risk_level AS riskLevel, COUNT(*) AS count FROM security_alerts GROUP BY status, risk_level`).all()
  const summary = { total: 0, pending: 0, high: 0, confirmed: 0, dismissed: 0, today: 0 }
  const today = new Date().toISOString().slice(0, 10)
  for (const row of rows) {
    const count = safeInt(row.count, 0)
    summary.total += count
    if (row.status === 'pending') summary.pending += count
    if (row.status === 'confirmed') summary.confirmed += count
    if (row.status === 'dismissed') summary.dismissed += count
    if (row.riskLevel === 'high') summary.high += count
  }
  summary.today = safeInt(db.prepare("SELECT COUNT(*) AS count FROM security_alerts WHERE substr(created_at, 1, 10) = ?").get(today)?.count, 0)
  return summary
}

export function getSecurityAlertSourceMetadata(id) {
  const alert = getSecurityAlertById(id)
  if (!alert) return null
  if (alert.evidenceType === 'activity') {
    const event = db.prepare('SELECT app_name AS appName, process_name AS processName, category, started_at AS occurredAt, ended_at AS endedAt, duration_seconds AS durationSeconds, idle_seconds AS idleSeconds, active FROM activity_events WHERE id = ?').get(alert.evidenceId)
    if (!event) return null
    return { evidenceType: 'activity', appName: event.appName, processName: event.processName, category: event.category, occurredAt: event.occurredAt, endedAt: event.endedAt, durationSeconds: event.durationSeconds, idleSeconds: event.idleSeconds, active: Boolean(event.active) }
  }
  if (alert.evidenceType === 'policy') {
    const event = db.prepare('SELECT rule_type AS ruleType, event_type AS eventType, action, target, detail, created_at AS occurredAt FROM policy_events WHERE id = ?').get(alert.evidenceId)
    if (!event) return null
    const detail = parseDetail(event.detail)
    return { evidenceType: 'policy', ruleType: event.ruleType, eventType: event.eventType, action: event.action, occurredAt: event.occurredAt, targetKind: targetKindFromPolicy(event, detail), fileExtension: fileExtension(detail.fileName || detail.filename || detail.name || detail.path), detailKeys: Object.keys(detail).slice(0, 30) }
  }
  return null
}

export function startSecurityAlertScheduler({ tickMs = 60000 } = {}) {
  let running = false
  let lastScanAt = 0
  const timer = setInterval(async () => {
    if (running) return
    const config = getSecurityAlertConfig()
    if (!config.autoScanEnabled) return
    if (Date.now() - lastScanAt < config.scanIntervalMinutes * 60000) return
    running = true
    try { await scanSecurityAlerts({ hours: config.lookbackHours, limit: 3000 }); lastScanAt = Date.now() } catch (error) { console.error('[security-alerts] scan failed', error) } finally { running = false }
  }, clamp(tickMs, 15000, 3600000))
  timer.unref()
  return () => clearInterval(timer)
}
