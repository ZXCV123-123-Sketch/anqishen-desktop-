import crypto from 'node:crypto'
import { db } from './database.js'

const mapTemplate = (row) => ({
  id: row.id,
  name: row.name,
  watermarkType: row.watermark_type,
  content: row.content,
  layout: row.layout,
  color: row.color,
  opacity: Number(row.opacity),
  fontSize: Number(row.font_size),
  rotation: Number(row.rotation),
  density: Number(row.density),
  enabled: Boolean(row.enabled),
  createdBy: row.created_by || null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

export function listWatermarkTemplates() {
  const items = db.prepare('SELECT * FROM watermark_templates ORDER BY updated_at DESC').all().map(mapTemplate)
  return {
    items,
    stats: {
      total: items.length,
      enabled: items.filter((item) => item.enabled).length,
      screen: items.filter((item) => item.watermarkType === 'screen' || item.watermarkType === 'all').length,
      document: items.filter((item) => item.watermarkType === 'document' || item.watermarkType === 'all').length,
      print: items.filter((item) => item.watermarkType === 'print' || item.watermarkType === 'all').length,
    },
  }
}

export function getWatermarkTemplateById(id) {
  const row = db.prepare('SELECT * FROM watermark_templates WHERE id = ?').get(id)
  return row ? mapTemplate(row) : null
}

export function createWatermarkTemplate({ name, watermarkType = 'screen', content, layout = 'diagonal', color = '#6b8eb5', opacity = 18, fontSize = 22, rotation = -28, density = 3, enabled = true, createdBy = null }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  db.prepare(`INSERT INTO watermark_templates (id, tenant_id, name, watermark_type, content, layout, color, opacity, font_size, rotation, density, enabled, created_by, created_at, updated_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, name, watermarkType, content, layout, color, opacity, fontSize, rotation, density, enabled ? 1 : 0, createdBy, timestamp, timestamp)
  return getWatermarkTemplateById(id)
}

export function updateWatermarkTemplate(id, payload) {
  const existing = getWatermarkTemplateById(id)
  if (!existing) return null
  const next = { ...existing, ...payload }
  db.prepare(`UPDATE watermark_templates SET name = ?, watermark_type = ?, content = ?, layout = ?, color = ?, opacity = ?, font_size = ?, rotation = ?, density = ?, enabled = ?, updated_at = ? WHERE id = ?`)
    .run(next.name, next.watermarkType, next.content, next.layout, next.color, next.opacity, next.fontSize, next.rotation, next.density, next.enabled ? 1 : 0, new Date().toISOString(), id)
  return getWatermarkTemplateById(id)
}

export function deleteWatermarkTemplate(id) {
  const existing = getWatermarkTemplateById(id)
  if (!existing) return null
  db.prepare('DELETE FROM watermark_templates WHERE id = ?').run(id)
  return existing
}