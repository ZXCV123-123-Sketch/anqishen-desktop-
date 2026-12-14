import crypto from 'node:crypto'
import { db } from './database.js'

const parseSteps = (value) => { try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : [] } catch { return [] } }
const mapTemplate = (row) => {
  const steps = parseSteps(row.steps)
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description || '',
    steps,
    enabled: Boolean(row.enabled),
    stepCount: steps.length,
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listApprovalWorkflowTemplates() {
  const items = db.prepare('SELECT * FROM approval_workflow_templates ORDER BY updated_at DESC').all().map(mapTemplate)
  return {
    items,
    stats: {
      total: items.length,
      enabled: items.filter((item) => item.enabled).length,
      multiStep: items.filter((item) => item.stepCount > 1).length,
      totalSteps: items.reduce((total, item) => total + item.stepCount, 0),
    },
  }
}

export function getApprovalWorkflowTemplateById(id) {
  const row = db.prepare('SELECT * FROM approval_workflow_templates WHERE id = ?').get(id)
  return row ? mapTemplate(row) : null
}

export function createApprovalWorkflowTemplate({ name, category = 'other', description = '', steps = [], enabled = true, createdBy = null }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  db.prepare(`INSERT INTO approval_workflow_templates (id, tenant_id, name, category, description, steps, enabled, created_by, created_at, updated_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, name, category, description, JSON.stringify(steps), enabled ? 1 : 0, createdBy, timestamp, timestamp)
  return getApprovalWorkflowTemplateById(id)
}

export function updateApprovalWorkflowTemplate(id, payload) {
  const existing = getApprovalWorkflowTemplateById(id)
  if (!existing) return null
  const next = { ...existing, ...payload }
  db.prepare(`UPDATE approval_workflow_templates SET name = ?, category = ?, description = ?, steps = ?, enabled = ?, updated_at = ? WHERE id = ?`)
    .run(next.name, next.category, next.description || '', JSON.stringify(next.steps || []), next.enabled ? 1 : 0, new Date().toISOString(), id)
  return getApprovalWorkflowTemplateById(id)
}

export function deleteApprovalWorkflowTemplate(id) {
  const existing = getApprovalWorkflowTemplateById(id)
  if (!existing) return null
  db.prepare('DELETE FROM approval_workflow_templates WHERE id = ?').run(id)
  return existing
}