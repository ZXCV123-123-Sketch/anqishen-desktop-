import crypto from 'node:crypto'
import { db } from './database.js'

const parseConditions = (value) => { try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : [] } catch { return [] } }
const mapTemplate = (row) => {
  const conditions = parseConditions(row.conditions)
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description || '',
    matchMode: row.match_mode,
    conditions,
    conditionCount: conditions.length,
    enabled: Boolean(row.enabled),
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listConditionLibraryTemplates() {
  const items = db.prepare('SELECT * FROM condition_library_templates ORDER BY updated_at DESC').all().map(mapTemplate)
  return {
    items,
    stats: {
      total: items.length,
      enabled: items.filter((item) => item.enabled).length,
      allMatch: items.filter((item) => item.matchMode === 'all').length,
      anyMatch: items.filter((item) => item.matchMode === 'any').length,
      totalConditions: items.reduce((total, item) => total + item.conditionCount, 0),
    },
  }
}

export function getConditionLibraryTemplateById(id) {
  const row = db.prepare('SELECT * FROM condition_library_templates WHERE id = ?').get(id)
  return row ? mapTemplate(row) : null
}

export function createConditionLibraryTemplate({ name, category = 'other', description = '', matchMode = 'all', conditions = [], enabled = true, createdBy = null }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  db.prepare(`INSERT INTO condition_library_templates (id, tenant_id, name, category, description, match_mode, conditions, enabled, created_by, created_at, updated_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, name, category, description, matchMode, JSON.stringify(conditions), enabled ? 1 : 0, createdBy, timestamp, timestamp)
  return getConditionLibraryTemplateById(id)
}

export function updateConditionLibraryTemplate(id, payload) {
  const existing = getConditionLibraryTemplateById(id)
  if (!existing) return null
  const next = { ...existing, ...payload }
  db.prepare(`UPDATE condition_library_templates SET name = ?, category = ?, description = ?, match_mode = ?, conditions = ?, enabled = ?, updated_at = ? WHERE id = ?`)
    .run(next.name, next.category, next.description || '', next.matchMode, JSON.stringify(next.conditions || []), next.enabled ? 1 : 0, new Date().toISOString(), id)
  return getConditionLibraryTemplateById(id)
}

export function deleteConditionLibraryTemplate(id) {
  const existing = getConditionLibraryTemplateById(id)
  if (!existing) return null
  db.prepare('DELETE FROM condition_library_templates WHERE id = ?').run(id)
  return existing
}