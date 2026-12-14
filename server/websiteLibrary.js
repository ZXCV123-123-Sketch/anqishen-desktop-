import crypto from 'node:crypto'
import { db } from './database.js'

const parseDomains = (value) => { try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : [] } catch { return [] } }
const parseArray = (value) => { try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : [] } catch { return [] } }
const mapRule = (row) => {
  const departmentIds = parseArray(row.department_ids)
  const employeeIds = parseArray(row.employee_ids)
  return { id: row.id, name: row.name, domains: parseDomains(row.domains), category: row.category, action: row.action, enabled: Boolean(row.enabled), note: row.note || '', allEmployees: Boolean(row.all_employees), departmentIds, employeeIds, audienceLabel: row.all_employees ? '全部员工' : departmentIds.length || employeeIds.length ? `${departmentIds.length} 个部门 / ${employeeIds.length} 名员工` : '未设置', createdBy: row.created_by || null, createdAt: row.created_at, updatedAt: row.updated_at }
}

export function listWebsiteLibraryRules() {
  const items = db.prepare('SELECT * FROM website_library_rules ORDER BY updated_at DESC').all().map(mapRule)
  return { items, stats: { total: items.length, allowed: items.filter((item) => item.action === 'allow').length, blocked: items.filter((item) => item.action === 'block').length, audited: items.filter((item) => item.action === 'audit').length, enabled: items.filter((item) => item.enabled).length } }
}

export function getWebsiteLibraryRuleById(id) {
  const row = db.prepare('SELECT * FROM website_library_rules WHERE id = ?').get(id)
  return row ? mapRule(row) : null
}

export function createWebsiteLibraryRule({ name, domains = [], category = 'other', action = 'audit', enabled = true, note = '', allEmployees = true, departmentIds = [], employeeIds = [], createdBy = null }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  db.prepare(`INSERT INTO website_library_rules (id, tenant_id, name, domains, category, action, enabled, note, all_employees, department_ids, employee_ids, created_by, created_at, updated_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, name, JSON.stringify(domains), category, action, enabled ? 1 : 0, note, allEmployees ? 1 : 0, JSON.stringify(departmentIds), JSON.stringify(employeeIds), createdBy, timestamp, timestamp)
  return getWebsiteLibraryRuleById(id)
}

export function updateWebsiteLibraryRule(id, payload) {
  const existing = getWebsiteLibraryRuleById(id)
  if (!existing) return null
  const next = { ...existing, ...payload }
  db.prepare(`UPDATE website_library_rules SET name = ?, domains = ?, category = ?, action = ?, enabled = ?, note = ?, all_employees = ?, department_ids = ?, employee_ids = ?, updated_at = ? WHERE id = ?`)
    .run(next.name, JSON.stringify(next.domains || []), next.category, next.action, next.enabled ? 1 : 0, next.note || '', next.allEmployees ? 1 : 0, JSON.stringify(next.departmentIds || []), JSON.stringify(next.employeeIds || []), new Date().toISOString(), id)
  return getWebsiteLibraryRuleById(id)
}

export function deleteWebsiteLibraryRule(id) {
  const existing = getWebsiteLibraryRuleById(id)
  if (!existing) return null
  db.prepare('DELETE FROM website_library_rules WHERE id = ?').run(id)
  return existing
}
